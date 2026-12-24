// claude plugin test blocks   (runs the mod, and the game in it, under the app's own rules)
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { newSave } from '../hooks/game/index.js'

const PANE = {
  plugin: 'blocks', surface: 'desktop', component: 'Pane', requestId: 'blocks',
  props: { title: 'Blocks', isFocused: false, bodyColumns: 37, placement: 'dock', scroll: { offset: 0, bodyRows: 33 }, view: {} },
} as const
const BAND = {
  plugin: 'blocks', surface: 'desktop', component: 'AbovePrompt', requestId: 'above-prompt-draft',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 1 }, view: {} },
} as const
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const nameOf = (path: string) => path.split(/[\\/]/).pop()! // the app writes paths its own way
const best = (points: number) => ({ ...newSave(), endless: { best: points, difficulty: 0.2 } })

// What the mod stands on: stored progress with its version, a few files, panes, and a window that holds window.json while it is open.
function computer(on: On) {
  const pc = { save: undefined as unknown, version: 0, files: {} as Record<string, string>, isWindowOpen: false, panes: [] as unknown[], said: [] as unknown[], clock: mock.clock(on) }
  mock.env(on, { OS: 'Windows_NT' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'blocks' } }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('store.get', () => ({ value: pc.save, version: pc.version }))
  on('store.set', (_, e) => {
    const isSet = e.ifVersion === undefined || e.ifVersion === pc.version
    if (isSet) Object.assign(pc, { save: e.value, version: pc.version + 1 })
    return { value: { isSet, version: pc.version } }
  })
  on('fs.exists', (_, e) => ({ value: nameOf(e.path) in pc.files }))
  on('fs.read', (_, e) => ({ value: pc.files[nameOf(e.path)]! }))
  on('fs.write', (_, e) => {
    pc.files[nameOf(e.path)] = e.text
    return { value: undefined }
  })
  on('fs.rename', (_, e) => {
    if (pc.isWindowOpen || !(nameOf(e.from) in pc.files)) return { deny: 'held or missing' }
    pc.files[nameOf(e.to)] = pc.files[nameOf(e.from)]!
    delete pc.files[nameOf(e.from)]
    return { value: undefined }
  })
  on('process.run', () => {
    pc.isWindowOpen = true
    pc.files['window.json'] = pc.files['start.json']!
    return { value: { exitCode: 0, stdout: '', stderr: '' } as never }
  })
  on('ui.open', (_, e) => {
    pc.panes = [{ id: e.id, title: 'Blocks', isShown: true, isFocused: true, isPlaced: true }]
    return { value: { isPlaced: true, requestId: e.id } }
  })
  on('ui.panes', () => ({ value: pc.panes as never }))
  on('session.messages', () => ({ value: pc.said as never }))
  return pc
}

test('progress is kept, and never over what another session played since', async ($, on) => {
  const pc = computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANE)
  await ui.post({ save: best(100) })
  expect(pc.save).toEqual(best(100))

  Object.assign(pc, { save: best(900), version: pc.version + 1 })
  await ui.post({ save: best(120) })
  expect(pc.save).toEqual(best(900))
  expect((await ui.find({ key: 'game' }))?.props.props).toMatchObject({ save: best(900), rev: 2 })
  await ui.unmount()
})

test('it goes to a window of its own and comes back with what was played there', async ($, on) => {
  const pc = computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANE)
  await ui.post({ save: best(100), ask: 'window' })
  expect(JSON.parse(pc.files['start.json']!)).toEqual({ save: best(100) })
  await pc.clock.advance(2000)
  expect((await ui.find({ type: 'Text', text: /own window/ })) !== undefined).toBe(true)
  expect(await ui.find({ key: 'game' })).toBe(undefined)

  pc.files['window.json'] = JSON.stringify({ save: best(4000), ask: 'pane' })
  pc.isWindowOpen = false
  await pc.clock.advance(1000)
  expect(pc.save).toEqual(best(4000))
  expect((await ui.find({ key: 'game' }))?.props.props).toMatchObject({ save: best(4000) })
  await ui.unmount()
})

test('a new session shows the way in, until there is a message or the game is open', async ($, on) => {
  const pc = computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'play' }))?.props.label).toBe('Play')
  expect(JSON.stringify(await ui.drawn()).length).toBeLessThan(65536) // the New session page leaves out the pictures of a longer one

  await ui.press({ key: 'play' })
  expect(pc.panes.length).toBe(1)
  expect(await ui.find({ key: 'play' })).toBe(undefined)

  pc.panes = []
  await ui.redraw()
  expect((await ui.find({ key: 'play' })) !== undefined).toBe(true)
  pc.said = [{ role: 'user', text: 'hello' }]
  await ui.redraw()
  expect(await ui.find({ key: 'play' })).toBe(undefined)
  await ui.unmount()
})

test('every screen is one the app draws, and a light one', { timeoutMs: 30000 }, async ($, on) => {
  computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANE)
  for (const [columns, rows] of [[37, 33], [60, 40], [130, 40], [24, 22]] as const) {
    await ui.resize({ columns, rows, in: 'game' })
    for (const way of [[], ['help'], ['Journey 1'], ['Puzzles 1'], ['Puzzles 0'], ['Endless 0'], ['Journey 0']]) {
      for (const key of way) await ui.press({ key })
      await ui.advance(1500)
      const drawn = JSON.stringify(await ui.drawn({ in: 'game' }))
      const boxes = drawn.match(/"type":/g)!.length
      expect(drawn.length, `${columns}x${rows} ${way}: characters`).toBeLessThan(60000)
      expect(boxes, `${columns}x${rows} ${way}: elements`).toBeLessThan(200)
      while (await ui.find({ key: 'back', in: 'game' })) await ui.press({ key: 'back' }) // Home is one or two steps away
    }
  }
  await ui.unmount()
})
