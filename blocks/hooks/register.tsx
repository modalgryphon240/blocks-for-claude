import type { EngineInterface, Register } from 'claude-code'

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
  if (!isOut) await watch($) // a window opened from the desktop may hold newer progress
  await $.ui.open({ id: PANE, title: 'Blocks', focus: true, ...(placement && { placement }) })
  $.ui.invalidate('ui.render') // the button above the prompt closes it now
}

async function isShown($: EngineInterface) {
  return (await $.ui.panes()).some(pane => pane.isShown)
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
    $.ui.invalidate('ui.render') // the button above the prompt opens it again
    return closed
  })

  // A small way in and out. It floats, because a row above the prompt would take the whole width.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const label = (await isShown($)) ? 'CLOSE BLOCKS' : 'BLOCKS'
    const width = label.length + 5
    if (e.surface !== 'desktop' || e.props.floatColumns < width + 2) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    // The app counts from 10 px past the rows above the prompt, and a cell here is 7.8 x 16 px (measured in the app, 2026-12-24).
    // The blank Box takes up those 10 px and leaves 4 below: an offset may be rounded to a whole cell. padding: a border brings
    // 16 px a side of its own, which cut the word.
    return (
      <Box position="absolute" anchor="above" right={0} alignItems="flex-start">
        <Box width={width} padding={0} justifyContent="center" flexShrink={0} borderStyle="round" borderColor="promptBorder" backgroundColor="userMessageBackground">
          <Client key="button" module="./button.js" width={width - 1} height={2} props={{ label }} />
        </Box>
        <Box width={1.28} height={2.38} flexShrink={0} />
      </Box>
    )
  })

  on('ui.message', { component: 'BesidePrompt' }, async $ => {
    if (await isShown($)) await $.ui.close({ id: PANE })
    else await open($)
    $.ui.invalidate('ui.render') // the ui.close hook here does not hear the mod's own close
    return {}
  })
}
