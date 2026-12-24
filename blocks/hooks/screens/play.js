// Play: the board as large as it can be, and everything else around it.
import { heatName, levelAt } from '../game/index.js'
import { PUZZLES, taskOf } from '../game/puzzles.js'
import { SHAPES } from '../game/rules.js'
import { drawPieceIn } from '../look/index.js'
import { BLUE, clamp, rect, star } from './art.js'
import { header, meter, num, sum } from './parts.js'

const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`
export const GOALS = {
  lines: { ask: n => `Clear ${plural(n, 'line')}`, unit: 'lines' },
  gems: { ask: n => `Collect ${plural(n, 'gem')}`, unit: 'gems' },
  score: { ask: n => `Score ${num(n)}`, unit: 'points' },
  clear: { ask: () => 'Clear the board', unit: 'blocks' },
  place: { ask: n => `Place all ${n}`, unit: 'placed' },
}
export const doneOf = ({ goal }) => `${num(goal.have)} of ${num(goal.need)}`
export const puzzleOf = game => PUZZLES.find(p => p.id === game.puzzle)
export const placeName = game => (game.mode === 'endless' ? 'Endless' : game.mode === 'journey' ? `Level ${game.level}` : `Rated ${puzzleOf(game).rating}`)
export const BACK = { endless: ['Home', 'home'], journey: ['Journey', 'journey'], puzzle: ['Puzzles', 'puzzles'] }

// ---- where things go

// Three ways to stack a tall window, roomiest first, and one with everything beside the board. A tighter way is taken
// only when it buys a clearly larger board.
export function placePlay(W, H, ui) {
  const { game } = ui
  const tall = [0, 1, 2].map(level => placeTall(W, H, game, level))
  const best = tall.find(t => t.board.cell >= Math.min(72, tall[2].board.cell * 0.97))
  const wide = placeWide(W, H, game)
  return wide.board.cell >= best.board.cell ? wide : best
}

// Three places for the hand, side by side or one above the other, all drawn to one scale. They are sized for the
// largest block of the hand as dealt, so nothing changes size when one is played.
function placeHand(game, cell, { x, y, w, h: high }) {
  const isRow = high <= w
  const shapes = [...(game.start?.hand ?? []), ...game.hand].filter(Boolean).map(p => SHAPES[p.shape])
  const sw = isRow ? w / 3 : w
  const sh = isRow ? high : high / 3
  const by = Math.floor(Math.min(cell * 0.62, (sw - 14) / Math.max(3, ...shapes.map(s => s.w)), (sh - 12) / Math.max(3, ...shapes.map(s => s.h))))
  return [0, 1, 2].map(n => ({ x: x + (isRow ? n * sw : 0), y: y + (isRow ? 0 : n * sh), w: sw, h: sh, cell: by }))
}

// Rows from the top down with the same gap between them; a row of no height takes no gap.
function stack(rows, x, y, w, gap) {
  const out = {}
  for (const [name, high] of Object.entries(rows)) {
    if (!high) continue
    out[name] = { x, y, w, h: high }
    y += high + gap
  }
  return out
}

// The bar under its words when there is room, else beside them.
const barIn = (row, level) => (level === 0 ? { x: row.x, y: row.y + 22, w: row.w, h: 10 } : { x: row.x + 54, y: row.y + 5, w: row.w - 54, h: 10 })

function placeTall(W, H, game, level) {
  const m = W < 480 ? 10 : 16
  const gap = [12, 9, 6][level]
  const isPuzzle = game.mode === 'puzzle'
  const rows = {
    head: 32, info: [game.goal ? 46 : 28, 28, isPuzzle ? 20 : 0][level], meter: [32, 20, 20][level],
    board: 0, hand: 0, next: game.next.length ? [36, 30, 26][level] : 0, tools: [32, 32, 0][level],
  }
  const top = m - 4
  const count = Object.values(rows).filter(Boolean).length + 1
  const room = H - top - m - sum(Object.values(rows)) - count * gap
  const handOf = cell => clamp(cell * 1.95, 58, 124)
  let cell = Math.floor((W - 2 * m) / 8)
  while (cell > 1 && 8 * cell + handOf(cell) > room) cell--
  rows.board = cell * 8
  rows.hand = Math.round(Math.min(room - rows.board, handOf(cell) * 1.8))
  const w = Math.min(W - 2 * m, Math.max(rows.board, 300))
  // Room to spare goes between the rows first, then above the score and under the hand.
  const spare = room - rows.board - rows.hand
  const wider = Math.floor(Math.min(8, spare / count))
  const at = stack(rows, Math.round((W - w) / 2), top, w, gap + wider)
  const rest = spare - wider * count
  for (const name of ['info', 'meter', 'board', 'hand']) if (at[name]) at[name].y += Math.round(rest * 0.45)
  for (const name of ['next', 'tools']) if (at[name]) at[name].y += Math.floor(rest)
  const under = at.head.y + at.head.h + 6
  const bar = barIn(at.meter, level)
  if (level === 2 && game.mode === 'journey') bar.w -= 84 // the goal's count stands after it
  return {
    ...at, kind: 'tall', level, board: { x: Math.round((W - rows.board) / 2), y: at.board.y, cell, size: rows.board },
    tray: placeHand(game, cell, at.hand), bar, sheet: { x: m, y: under, w: W - 2 * m, h: H - under - m },
  }
}

function placeWide(W, H, game) {
  const m = H < 460 ? 12 : 20
  const gutter = W < 640 ? 18 : 28
  const cell = Math.floor(Math.min((H - 2 * m) / 8, (W - 2 * m - gutter - clamp(W * 0.28, 148, 220)) / 8))
  const size = cell * 8
  const w = Math.min(340, W - 2 * m - gutter - size)
  const left = Math.round((W - size - gutter - w) / 2)
  const high = Math.max(size, Math.min(H - 2 * m, 480))
  const place = level => {
    const gap = [14, 9][level]
    const rows = {
      head: 32, info: { endless: [46, 28], journey: [66, 28], puzzle: [68, 60] }[game.mode][level], meter: [32, 20][level],
      hand: 0, next: game.next.length * [38, 28][level], tools: 32,
    }
    const count = Object.values(rows).filter(Boolean).length
    rows.hand = Math.floor(high - sum(Object.values(rows)) - count * gap)
    return { level, at: stack(rows, left + size + gutter, Math.round((H - high) / 2), w, gap) }
  }
  const { level, at } = [0, 1].map(place).find(p => p.level === 1 || p.at.hand?.h >= 240)
  return {
    ...at, kind: 'wide', level, board: { x: left, y: Math.round((H - size) / 2), cell, size },
    tray: placeHand(game, cell, at.hand), bar: barIn(at.meter, level), sheet: { x: left, y: m, w: size, h: H - 2 * m },
  }
}

// ---- what is drawn there

export function drawPlay(pen, ui) {
  const { game, geo } = ui
  const [text, screen] = BACK[game.mode]
  const back = { text, action: { type: 'go', screen } }
  const menu = { key: 'menu', icon: 'menu', label: 'Menu', action: { type: 'sheet', sheet: 'menu' } }
  const isTight = geo.kind === 'tall' && geo.level === 2
  drawMeter(pen, ui) // first, so that its picture keeps its place
  if (isTight) drawTightHead(pen, ui, back, menu)
  else header(pen, geo.head, back, placeName(game), menu)
  if (geo.info) drawInfo(pen, ui, geo.info)
  if (geo.next) drawNext(pen, ui)
  if (!isTight) drawTools(pen, ui, geo.tools)
}

// The score, and beside it the streak that multiplies it.
function drawScore(pen, { game: { streak }, shown }, x, y, w) {
  const list = [[num(shown.score), { size: 'title', weight: 'semibold', tabular: true }]]
  if (streak > 1) list.push([w < 150 ? `×${streak}` : `Streak ${streak}`, { size: 'footnote', weight: 'semibold', color: '#d0694a' }])
  pen.group(x, y, w, 28, { alignItems: 'center', columnGap: 1 }, ...list)
}

function drawTightHead(pen, ui, back, menu) {
  const { game, geo: { head: { x, y, w, h: high } } } = ui
  pen.tap('back', x - 6, y, 30, high, '', back.action, { kind: 'bare', icon: 'back', label: `Back to ${back.text}` })
  pen.tap(menu.key, x + w - 26, y, 32, high, '', menu.action, { kind: 'bare', icon: 'menu', label: menu.label })
  const tools = clamp(w * 0.42, 108, 132)
  drawTools(pen, ui, { x: x + w - 32 - tools, y, w: tools, h: high })
  const room = w - 30 - 38 - tools
  if (game.mode === 'puzzle') pen.text(x + 28, y + 6, room, placeName(game), { weight: 'semibold' })
  else drawScore(pen, ui, x + 28, y + 2, room)
}

const small = { size: 'footnote', dimColor: true, tabular: true }
const bar = (pen, x, y, w, { have, need }) => pen.art(rect(x, y, w, 6, 3, "class='track'"), have > 0 ? rect(x, y, Math.max(6, w * have / need), 6, 3, `fill='${BLUE}'`) : '')

function drawInfo(pen, ui, { x, y, w, h: high }) {
  const { game, geo, save } = ui
  const { goal, mode } = game
  const isWide = geo.kind === 'wide'
  if (mode === 'puzzle') {
    const task = taskOf(puzzleOf(game))
    if (high < 40) {
      pen.text(x, y + (high - 20) / 2, w - 52, task, { weight: 'medium' })
      return pen.text(x + w - 50, y + (high - 17) / 2, 50, doneOf(game), { ...small, align: 'right' })
    }
    pen.para(x, y, w, isWide ? 40 : 20, task, { size: 'heading', weight: 'semibold' })
    pen.text(x + w - 90, y + high - 17, 90, `${doneOf(game)} ${GOALS[goal.type].unit}`, { ...small, align: 'right' })
    return bar(pen, x, y + high - 11, w - 100, goal)
  }
  drawScore(pen, ui, x, y, goal && !isWide ? w * 0.46 : w - (isWide ? 0 : 110))
  if (mode === 'endless') {
    const best = `Best ${num(Math.max(save.endless.best, game.score))}`
    return isWide && high > 40 ? pen.text(x, y + 28, w, best, small) : pen.text(x + w - 110, y + 6, 110, best, { ...small, align: 'right' })
  }
  const ask = GOALS[goal.type].ask(goal.need)
  if (high < 40) return pen.text(x + w * 0.46, y + 4, w * 0.54, w < 260 ? doneOf(game) : `${ask}, ${num(goal.have)} done`, { ...small, align: 'right' })
  // Which stars are still to be had, and the hand it is.
  const { par } = levelAt(game.level)
  const open = game.hands <= par[0] ? 3 : game.hands <= par[1] ? 2 : 1
  pen.art(...[0, 1, 2].map(n => star((isWide ? x + w - 39 : x + 7) + n * 16, isWide ? y + 15 : y + 37, 6, n < open)))
  if (!isWide) pen.text(x + 52, y + 29, 90, `Hand ${game.hands}`, small)
  const gx = isWide ? x : x + w * 0.48
  const gw = isWide ? w : w * 0.52
  const gy = isWide ? y + 34 : y + 4
  pen.text(gx, gy, gw, ask, { weight: 'medium' })
  if (goal.type === 'score') return bar(pen, gx, gy + 30, gw, goal) // the score itself is in view
  pen.text(gx + gw - 60, gy + 24.5, 60, doneOf(game), { ...small, align: 'right' })
  bar(pen, gx, gy + 30, gw - 66, goal)
}

function drawMeter(pen, ui) {
  const { game, geo, shown } = ui
  const { meter: row, bar: at, level } = geo
  const isEndless = game.mode === 'endless'
  meter(pen, at, shown.heat, isEndless && !ui.isReplay ? game.wish : null)
  pen.text(row.x, row.y + (level ? 1.5 : 0), level ? 50 : row.w / 2, heatName(shown.heat), { size: 'footnote', weight: 'semibold' })
  if (level === 0) pen.text(row.x + row.w / 2, row.y, row.w / 2, isEndless ? `Aiming for ${heatName(game.wish).toLowerCase()}` : 'Difficulty', { ...small, align: 'right' })
  const rest = row.x + row.w - at.x - at.w
  if (rest > 40) pen.text(row.x + row.w - rest + 6, row.y + 1.5, rest - 6, `${doneOf(game)} ${GOALS[game.goal.type].unit}`, { ...small, align: 'right' })
}

// The hands still to come, small.
function drawNext(pen, { game, geo }) {
  const { x, y, w, h: high } = geo.next
  const isWide = geo.kind === 'wide'
  const tall = isWide ? high / game.next.length : high
  const span = isWide ? w : w / 2
  game.next.forEach((hand, n) => {
    const hx = isWide ? x : x + n * span
    const hy = isWide ? y + n * tall : y
    pen.text(hx, hy + tall / 2 - 8.5, 36, n ? 'Then' : 'Next', small)
    const pitch = Math.min(tall + 12, (span - 36) / 3)
    hand.forEach((p, i) => pen.add(...drawPieceIn(pen.k, hx + 36 + i * pitch, hy, pitch - 6, tall, p.shape, p.tone)))
  })
}

function drawTools(pen, ui, { x, y, w, h: high }) {
  const { tools, past } = ui.game
  if (ui.isReplay) return pen.text(x, y + 7, w, w < 220 ? 'Click to stop' : 'Playing the answer. Click to stop', { ...small, align: 'center' })
  const gap = w < 200 ? 4 : 8
  const wide = (w - 2 * gap) / 3
  for (const [type, words, most, isIdle] of [['undo', 'Undo', 3, !past.length], ['hint', 'Hint', 3, false], ['rewind', 'Rewind', 1, !past.length]]) {
    const left = tools?.[type]
    pen.tap(type, x, y, wide, high, wide < 84 ? '' : words, { type }, {
      kind: w < 140 ? 'bare' : 'plain', icon: wide < 84 || wide >= 112 ? type : undefined, align: 'left', isOff: isIdle || left === 0, uses: tools && { most, left }, label: tools ? `${words}, ${left} left` : words,
    })
    x += wide + gap
  }
}

// A few words that pass, or a new level's tip until the first block is down: over the foot of the board, so that
// nothing has to move for them.
export function drawNote(pen, { note, game, isReplay, geo: { board } }) {
  const words = note ?? (game.mode === 'journey' && game.moves === 0 && !isReplay ? levelAt(game.level).tip : null)
  if (!words) return
  const { k } = pen
  pen.add(k.box(board.x, board.y + board.size - 62, board.size, 54, { alignItems: 'flex-end', justifyContent: 'center' },
    h(k.Box, { backgroundColor: 'text', borderStyle: 'round', borderColor: 'text', padding: 0, paddingX: 1.7, paddingY: 0.3 },
      h(k.Text, { color: 'inverseText', size: 'footnote', weight: 'medium' }, words))))
}
