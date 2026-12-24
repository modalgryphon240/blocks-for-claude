// How to play, and the card of a minimized pane.
import { pickPuzzle } from '../game/puzzles.js'
import { readBoard } from '../game/rules.js'
import { drawMini } from '../look/index.js'
import { panel, piece, pictured, rect } from './art.js'
import { HOMEWARD, frame } from './lists.js'
import { header, num, sum } from './parts.js'

// Blocks by tone, '.' an empty place. `lifted` is the block above it: shape, tone, and the row and column it goes to.
const RULES = [
  { name: 'Place all three', words: 'Drag them onto the board as they are. Then three more come.', art: ['.....', '....3', '...33'], lifted: [9, 5, 1, 1] },
  { name: 'Fill a line', words: 'A full row or column clears. Clear on every hand for a streak.', art: ['..2..', '44.77', '.22..'], lifted: [0, 1, 1, 2] },
  { name: 'Always an answer', words: 'Every hand fits. No room for a block? Try another order.', art: ['66.33', '6...3', '66.33'], lifted: [29, 1, 1, 1] },
]

export function drawHelp(pen, ui) {
  const { k } = pen
  const { m, x, w, end } = frame(k)
  const isWide = k.W >= 640
  // Opened from a game (page 1) the way back is to it. Page 2 asks once more before everything is cleared.
  const isInGame = ui.page === 1 && ui.game !== null
  header(pen, { x, y: m - 4, w, h: 32 }, isInGame ? { text: 'Game', action: { type: 'resume', mode: ui.game.mode } } : HOMEWARD, 'How to play')
  const gap = 10
  const high = end - m - 78
  const each = (high - 2 * gap) / 3
  const bw = isWide ? Math.floor((w - 2 * gap) / 3) : w
  const cell = Math.floor(isWide ? Math.min((bw - 40) / 5, (high - 120) / 3.4) : Math.min(bw * 0.085, (bw - 156) / 5, (each - 16) / 3.9))
  const bh = Math.floor(isWide ? 120 + 3.4 * cell : Math.min(170, each))
  const top = Math.round(m + 36 + (high - (isWide ? bh : 3 * bh + 2 * gap)) * 0.3)
  RULES.forEach(({ name, words, art, lifted: [shape, tone, r, c] }, n) => {
    const bx = isWide ? x + n * (bw + gap) : x
    const by = isWide ? top : top + n * (bh + gap)
    const ax = isWide ? bx + (bw - 5 * cell) / 2 : bx + 12
    const ay = by + (isWide ? 16 : (bh - 3.4 * cell) / 2) + 0.4 * cell
    const cells = art.flatMap((row, y) => [...row].map((ch, x) => rect(x * 40 + 1, y * 40 + 1, 37, 37, 8, "class='track'") + (ch === '.' ? '' : piece(y, x, 0, Number(ch))))).join('')
    pen.art(panel(bx, by, bw, bh, 12))
    pen.add(k.svg(ax, ay - 0.4 * cell, 5 * cell, 3.4 * cell, pictured(
      `<g transform='translate(0 16)'>${cells}${piece(r, c, shape, tone, `h${tone}`)}${piece(r - 1.3, c + 0.3, shape, tone)}</g>`), { view: [200, 136] }))
    const tx = isWide ? bx + 14 : ax + 5 * cell + 14
    const ty = isWide ? ay + 3 * cell + 14 : by + Math.max(6, (bh - 73) / 2)
    pen.text(tx, ty, bx + bw - 10 - tx, name, { weight: 'semibold' })
    pen.para(tx, ty + 22, bx + bw - 10 - tx, by + bh - ty - 26, words, { size: bw < 420 ? 'caption' : 'footnote', dimColor: true })
  })
  if (isInGame) return
  const isAsking = ui.page === 2
  const list = isAsking ? [['clear', 'Clear all progress', { type: 'reset' }], ['keep', 'Keep it', { type: 'go', screen: 'help' }]] : [
    ['over', 'Start over', { type: 'go', screen: 'help', page: 2 }],
    ...(ui.canPopOut ? [['window', ui.seat === 'window' ? 'Back into Claude' : 'Open in a window', { type: 'window' }]] : []),
  ]
  // Longer words get more of the row.
  const wides = list.map(([, words]) => Math.max(13, words.length + 2) * Math.min(9.5, (w - 8) / 33))
  let at = x + (w - sum(wides) - 8 * (list.length - 1)) / 2
  list.forEach(([key, words, action], n) => {
    pen.tap(key, at, end - 32, wides[n], 32, words, action)
    at += wides[n] + 8
  })
}

// Nothing here can be pressed: a board and a number, to read at a glance.
export function drawWidget(pen, ui) {
  const { W, H } = pen.k
  const { games, puzzles } = ui.save
  const game = ui.game ?? games.endless ?? games.journey ?? games.puzzle
  const isWide = W > H * 1.35
  const s = Math.floor(Math.max(20, isWide ? Math.min(H - 16, W * 0.6) : Math.min(H - 44, W - 16)))
  const x = Math.round(isWide ? 10 : (W - s) / 2)
  pen.add(...drawMini(pen.k, x, Math.round(isWide ? (H - s) / 2 : 8), s, s, game?.board ?? readBoard(pickPuzzle(ui.save).board)))
  const figure = game && game.mode !== 'puzzle' ? num(game.score) : String(puzzles.rating)
  pen.text(isWide ? x + s + 14 : 0, isWide ? H / 2 - 14 : (H + s + 8) / 2 - 14, isWide ? W - x - s - 18 : W, figure, { size: 'title', weight: 'semibold', align: isWide ? 'left' : 'center', tabular: true })
}
