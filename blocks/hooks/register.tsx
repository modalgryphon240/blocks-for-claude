import type { EngineInterface, Register } from 'claude-code'

import { drawMini } from './look/index.js'
import { makeKit } from './kit.js'
import { SAMPLE } from './screens/home.js'
import { num } from './screens/parts.js'
import type { Post, Save } from '../types'

const PANE = 'blocks'

let held: { value?: Save; version: number } | null = null // the progress, as this session last saw it
let rev = 0 // one more, and the game starts again from `held`
let isOut = false // it is being played in a window of its own
let isWindows = false
let line: Promise<unknown> = Promise.resolve() // posts are kept one after another

// Takes over the newest progress when another session, or the window, has played on.
async function sync($: EngineInterface) {
  const now = await $.store.get('save', { isVersioned: true })
  if (now.version === held?.version) return
  held = now as typeof held
  rev++
  $.ui.invalidate('ui.render')
}

async function open($: EngineInterface, placement?: 'full') {
  await sync($)
  await $.ui.open({ id: PANE, title: 'Blocks', focus: true, ...(placement && { placement }) })
  $.ui.invalidate('ui.render') // the card on a new session's page goes
}

async function filesOf($: EngineInterface) {
  const { CLAUDE_PLUGIN_DATA: folder = '' } = await $.process.hookEnv()
  return { folder, start: `${folder}/start.json`, now: `${folder}/window.json`, last: `${folder}/last.json` }
}

// The window holds window.json open for as long as it lives. So once that file can be moved, it has closed.
async function isStillOut($: EngineInterface) {
  const { now, last } = await filesOf($)
  const isMine = await $.fs.rename(now, last).then(() => true, () => false)
  if (!isMine && (await $.fs.exists(now))) return true
  if (isMine) {
    try {
      await $.store.set('save', JSON.parse(await $.fs.read(last)).save)
    } catch {} // unreadable: the progress from before it opened stands
  }
  isOut = false
  await sync($)
  $.ui.invalidate('ui.render')
  return false
}

async function watch($: EngineInterface) {
  if (!(await isStillOut($))) return
  isOut = true
  $.ui.invalidate('ui.render')
  const tick = $.clock.every(500, async () => {
    if (!(await isStillOut($))) tick.cancel()
  })
}

async function popOut($: EngineInterface) {
  isOut = true
  $.ui.invalidate('ui.render')
  const { folder, start } = await filesOf($)
  await $.fs.write(start, JSON.stringify({ save: held?.value }))
  const { exitCode } = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', `${$.plugin.root}/window/open.ps1`, folder])
  if (exitCode !== 0) $.ui.toast('Blocks could not open its window. It needs Microsoft Edge.')
  await watch($)
}

async function hear($: EngineInterface, { save, ask }: Post) {
  if (isOut || !held) return
  const { now } = await filesOf($)
  if (await $.fs.exists(now)) return watch($) // another session has it in a window
  if (save && JSON.stringify(save) !== JSON.stringify(held.value)) {
    const { isSet, version } = await $.store.set('save', save, { ifVersion: held.version })
    if (isSet) held = { value: save, version }
  }
  await sync($)
  if (ask === 'window') await popOut($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    isWindows = (await $.env.get('OS')) === 'Windows_NT'
    await $.command.register({ name: 'blocks', description: 'Play Blocks' })
    await sync($)
    await watch($)
    return next(e)
  })

  on('command.run', { command: 'blocks' }, async ($, e) => {
    await open($, e.args.trim() === 'full' ? 'full' : undefined)
    return { text: 'Blocks is open.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !held) return next(e) // the game is made of pictures, which only the desktop app draws
    const { Box, Client, Text } = $.ui.resolve(e)
    const seat = e.props.placement === 'full' || e.props.placement === 'widget' ? e.props.placement : 'pane'
    const high = e.props.scroll.bodyRows // only a named height fills the pane: 100% comes out one row tall
    if (isOut) {
      return (
        <Box width="100%" height={high} flexDirection="column" alignItems="center" justifyContent="center" gap="xs">
          <Text size="heading" weight="semibold">Blocks is in its own window</Text>
          <Text dimColor>Close that window to play here again.</Text>
        </Box>
      )
    }
    return (
      <Box width="100%" height={high} flexDirection="column">
        <Client key="game" module="./app.js" width="100%" flexGrow={1} autoFocus props={{ save: held.value ?? null, rev, seat, canPopOut: isWindows }} />
      </Box>
    )
  })

  on('ui.message', { component: 'Pane', requestId: PANE }, async ($, e) => {
    line = line.then(() => hear($, e.data as Post)).catch(error => $.ui.log(`Blocks: ${error}`)) // the next post holds the whole progress again
    await line
    $.ui.invalidate('ui.render') // a change of height alone does not draw the pane again
    return {}
  })

  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    $.ui.invalidate('ui.render') // the card is back
    return closed
  })

  // A new session's page stays clean: the board as it was left and the way in, until the first message.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !held || e.props.hasSurvey || (await $.ui.panes()).length) return next(e)
    const said = await $.session.messages({ last: 1 })
    if ('deny' in said || said.length) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const { games = {}, journey, puzzles } = held.value ?? ({} as Partial<Save>)
    const game = games.endless ?? games.journey ?? games.puzzle
    const facts = [games.endless && `Endless ${num(games.endless.score)}`, journey && `Level ${journey.open}`, puzzles && `Puzzles ${puzzles.rating}`]
    const size = 56
    return (
      <Box width="100%" borderStyle="round" paddingX="md" paddingY="sm" columnGap="md" alignItems="center">
        <Box width={size / 8.4} height={size / 20} flexShrink={0}>
          {drawMini(makeKit({ elements: { Box, Text, Button }, columns: 0, rows: 0 }), 0, 0, size, size, game?.board ?? SAMPLE)}
        </Box>
        <Box flexDirection="column" flexGrow={1} minWidth={0}>
          <Text weight="semibold">Blocks</Text>
          <Text dimColor size="footnote" wrap="truncate">{facts.filter(Boolean).join(' · ') || 'Three blocks, one board. Find the fit.'}</Text>
        </Box>
        <Button key="play" label={game ? 'Continue' : 'Play'} onPress={() => open($)} />
      </Box>
    )
  })
}
