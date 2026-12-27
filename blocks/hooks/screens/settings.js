// The settings: the key for each thing you do with a block.
import { newSave } from '../game/index.js'
import { clamp, panel } from './art.js'
import { HOMEWARD, frame } from './lists.js'
import { header } from './parts.js'

const JOBS = [['up', 'Move up'], ['left', 'Move left'], ['down', 'Move down'], ['right', 'Move right'], ['swap', 'Swap block'], ['place', 'Place block']]
const NAMES = { return: 'Enter', up: 'Up arrow', down: 'Down arrow', left: 'Left arrow', right: 'Right arrow', pageup: 'Page up', pagedown: 'Page down' }
const big = word => word[0].toUpperCase() + word.slice(1)
const nameOf = key => NAMES[key] ?? big(key)

export function drawSettings(pen, ui) {
  const { m, x, w, end } = frame(pen.k)
  const { asking, save: { keys } } = ui
  // Opened from a game (page 1) the way back is to it.
  const isInGame = ui.page === 1 && ui.game !== null
  header(pen, { x, y: m - 4, w, h: 32 }, isInGame ? { text: 'Game', action: { type: 'resume', mode: ui.game.mode } } : HOMEWARD, 'Settings')
  const wide = Math.min(w, 420)
  const left = x + (w - wide) / 2
  const isSlim = wide < 240
  const [about, foot] = [isSlim ? 85 : 34, 32]
  const free = end - m - 40
  const high = Math.floor(clamp((free - about - foot - 24) / JOBS.length, 30, 48))
  let y = Math.round(m + 40 + Math.max(0, free - JOBS.length * high - about - foot - 24) * 0.3)
  pen.art(panel(left, y, wide, JOBS.length * high, 12))
  const cap = isSlim ? 88 : 116
  for (const [job, words] of JOBS) {
    const isAsked = asking === job
    pen.text(left + 14, y + (high - 20) / 2, wide - cap - 26, isSlim ? big(job) : words)
    pen.tap(`key ${job}`, left + wide - cap - 6, y + 4, cap, high - 8, isAsked ? 'Press a key' : nameOf(keys[job]), { type: 'ask', job },
      { kind: isAsked ? 'main' : 'plain', label: `${words}: ${nameOf(keys[job])}. Press to change` })
    y += high
  }
  pen.para(left + 14, y + 10, wide - 28, about, asking ? 'Press the key you want. If it already has a job here, the two trade places.'
    : 'The arrow keys, Space and Enter work too, unless you give them another job here.', { size: 'footnote', dimColor: true })
  const usual = newSave().keys
  pen.tap('usual', left + (wide - 124) / 2, y + about + 20, 124, foot, 'Reset keys', { type: 'usualKeys' }, { isOff: JOBS.every(([job]) => keys[job] === usual[job]) })
}
