// claude plugin test blocks   (runs the mod, and the game in it, under the app's own rules)
import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { newSave } from '../hooks/game/index.js'

const PANE = {
  plugin: 'blocks', surface: 'desktop', component: 'Pane', requestId: 'blocks',
  props: { title: 'Blocks', isFocused: false, bodyColumns: 37, placement: 'dock', scroll: { offset: 0, bodyRows: 33 }, view: {} },
} as const
const BESIDE = {
  plugin: 'blocks', surface: 'desktop', component: 'BesidePrompt', requestId: 'beside-prompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 80, isWorking: false, view: {} },
} as const
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const nameOf = (path: string) => path.split(/[\\/]/).pop()! // the app writes paths its own way
const best = (points: number) => ({ ...newSave(), endless: { best: points, difficulty: 0.2 } })

// What the mod stands on: stored progress with its version, a few files, panes, and a window that holds window.json while it is open.
function computer(on: On) {
  const pc = { save: undefined as unknown, version: 0, files: {} as Record<string, string>, isWindowOpen: false, panes: [] as unknown[], clock: mock.clock(on) }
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
  on('ui.close', () => {
    pc.panes = []
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: pc.panes as never }))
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

test('a button above the prompt, as wide as its word, opens the game and closes it', async ($, on) => {
  const pc = computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(BESIDE)
  const says = async (label: string) => {
    expect((await ui.find({ key: 'button' }))?.props.props).toEqual({ label })
    expect(JSON.stringify(await ui.drawn())).toContain(`"width":${label.length + 5},`)
    expect(await ui.find({ type: 'Text', text: label, in: 'button' })).toMatchObject({ props: { color: '#d97757' } })
  }
  const click = async () => {
    await ui.pointer({ type: 'down', x: 2, y: 0, button: 'left', in: 'button' })
    await ui.pointer({ type: 'up', x: 2, y: 0, button: 'left', in: 'button' })
  }
  await says('BLOCKS')
  await click()
  expect(pc.panes.length).toBe(1)
  await says('CLOSE BLOCKS')
  await click()
  expect(pc.panes.length).toBe(0)
  await says('BLOCKS')
  await ui.unmount()
})

test('it takes over what was played in a window opened from the desktop', async ($, on) => {
  const pc = computer(on)
  await $.session.start(START)
  const beside = await $.ui.mount(BESIDE)
  const press = async () => {
    await beside.pointer({ type: 'down', x: 2, y: 0, button: 'left', in: 'button' })
    await beside.pointer({ type: 'up', x: 2, y: 0, button: 'left', in: 'button' })
  }
  Object.assign(pc, { isWindowOpen: true, files: { 'window.json': JSON.stringify({ save: best(700) }) } })
  await press()
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'game' })).toBeUndefined()
  pc.isWindowOpen = false
  await pc.clock.advance(1000)
  expect(pc.save).toEqual(best(700))
  expect((await ui.find({ key: 'game' }))?.props.props).toMatchObject({ save: best(700) })

  await press()
  pc.files['window.json'] = JSON.stringify({ save: best(800) })
  await press()
  expect(pc.save).toEqual(best(800))
  await ui.unmount()
  await beside.unmount()
})

test('every screen is one the app draws, and a light one', { timeoutMs: 30000 }, async ($, on) => {
  computer(on)
  await $.session.start(START)
  const ui = await $.ui.mount(PANE)
  for (const [columns, rows] of [[37, 33], [60, 40], [130, 40], [24, 22]] as const) {
    await ui.resize({ columns, rows, in: 'game' })
    for (const way of [[], ['help'], ['settings', 'key swap'], ['Journey 1'], ['Puzzles 1'], ['Puzzles 0'], ['Endless 0'], ['Journey 0']]) {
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
