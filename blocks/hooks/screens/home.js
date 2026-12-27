// Home: a wall of the game's own blocks with one gap in it, and three ways in.
import { heatName, levelAt } from '../game/index.js'
import { pickPuzzle } from '../game/puzzles.js'
import { readBoard } from '../game/rules.js'
import { drawMini } from '../look/index.js'
import { clamp, panel, piece, pictured } from './art.js'
import { pageOf, worldPage } from './lists.js'
import { meter, num, sum } from './parts.js'

// The wall, a piece each: shape, tone, row, column. 29 columns by 5 rows, rising to both sides of the gap.
const WALL = [
  [8, 2, 0, 0], [7, 3, 1, 1], [11, 5, 2, 2], [1, 6, 1, 2], [26, 4, 3, 4], [1, 2, 3, 4], [9, 6, 1, 5], [5, 7, 1, 4], [9, 3, 3, 7], [2, 7, 2, 7],
  [25, 5, 3, 9], [5, 6, 2, 10], [33, 2, 3, 11], [26, 4, 3, 15], [5, 7, 2, 16], [9, 2, 3, 18], [2, 5, 2, 17], [25, 6, 3, 20], [1, 3, 3, 21],
  [9, 4, 1, 20], [5, 2, 1, 22], [11, 7, 2, 23], [1, 5, 1, 23], [7, 3, 1, 25], [11, 4, 2, 26], [1, 6, 1, 26], [8, 2, 0, 28],
]
const COLS = 29
const MISSING = { shape: 29, tone: 1, r: 3, c: 13 }

const GAP = 12
const FOOT = 28

// The wall above the three cards, or beside them in a wide window. In a low one just the cards, side by side.
export function placeHome(W, H) {
  const isWide = W >= 640
  const m = W < 480 ? 10 : 16
  const pad = W < 340 ? 8 : 12
  const w = isWide ? clamp(W / 2, 320, 480) : Math.min(W - 2 * m, 520)
  const around = 6 * pad + 30 + 2 * GAP
  const room = H - 2 * m - FOOT - 8 - around
  if (room < 3 * 64) {
    const w = Math.min(W - 2 * m, 920)
    const x = Math.round((W - w) / 2)
    const cw = (w - 2 * GAP) / 3
    const side = w < 560 ? 68 : 228
    const y = H - m - FOOT
    return {
      kind: 'low', board: null, tray: [], cards: [0, 1, 2].map(n => ({ x: x + n * (cw + GAP), y: m, w: cw, h: y - m - 8 })), pad: 8,
      hero: { x: 0, y: 0, w: W, h: 0 }, foot: { x: x + w - side, y, w: side }, bar: { x: x + 104, y: y + FOOT / 2 - 5, w: Math.min(280, w - 104 - side - 20), h: 10 },
    }
  }
  const s = Math.floor(clamp(room * (isWide ? 0.3 : 0.2), 64, W < 480 ? 80 : 100))
  const high = 3 * s + around
  const side = isWide ? Math.min(W - 2 * m - w - 32, 560) : W
  const x = Math.round(isWide ? (W + side + 32 - w) / 2 : (W - w) / 2)
  let y = Math.round(isWide ? (H - high - FOOT - 8) / 2 : H - m - FOOT - 8 - high)
  const hero = isWide ? { x: x - 32 - side, y: m, w: side, h: H - 2 * m } : { x: 0, y: m, w: W, h: y - m - 14 }
  const foot = { x, y: y + high + 8, w }
  const cards = [0, 1, 2].map(n => {
    const card = { x, y, w, h: s + 2 * pad + (n ? 0 : 30) }
    y += card.h + GAP
    return card
  })
  return {
    kind: isWide ? 'wide' : 'tall', board: null, tray: [], cards, s, pad, hero, foot,
    bar: { x: x + pad + 100, y: cards[0].y + pad + s + 14, w: w - 2 * pad - 106, h: 10 },
  }
}

// The board on the card before there is a game to show.
export const SAMPLE = readBoard('......../.22...../.222..6./.55...66/355.1.76/333.1177/.3344.77/..44....')

export function drawHome(pen, ui) {
  const { save: { games, journey, puzzles, endless }, geo: { bar, foot } } = ui
  meter(pen, bar, endless.difficulty, endless.difficulty) // first, so that its picture keeps its place
  drawHero(pen, ui)
  const page = pageOf(journey.open)
  const next = pickPuzzle(ui.save)
  // A game left part way comes first.
  const go = (mode, words, action, look) => (games[mode] ? ['Continue', { type: 'resume', mode }, look] : [words, action, look])
  drawCard(pen, ui, 0, 'Endless', games.endless?.board ?? SAMPLE,
    [endless.best ? `Best ${num(endless.best)}` : 'Ever harder', games.endless ? `Now ${num(games.endless.score)}` : ''],
    [go('endless', 'Play', { type: 'play', mode: 'endless' }), ...(games.endless ? [['New game', { type: 'play', mode: 'endless' }]] : [])])
  drawCard(pen, ui, 1, 'Journey', games.journey?.board ?? readBoard(levelAt(journey.open).board),
    [worldPage(page).name, `Level ${journey.open}`, `★ ${sum(Object.values(journey.stars))}`],
    [go('journey', 'Play', { type: 'play', mode: 'journey', level: journey.open }), ['Levels', { type: 'go', screen: 'journey', page }]])
  drawCard(pen, ui, 2, 'Puzzles', games.puzzle?.board ?? readBoard(next.board),
    [`Rating ${puzzles.rating}`, `Next ${next.rating}`],
    [go('puzzle', 'Jump in', { type: 'jump' }, 'main'), ['Chapters', { type: 'go', screen: 'puzzles' }]])
  pen.text(bar.x - 98, bar.y - 4, 92, `Starts ${heatName(endless.difficulty).toLowerCase()}`, { size: 'footnote', dimColor: true })
  // By their words where there is room, or else by their icons.
  const wides = [foot.w < 164 ? 32 : 124, foot.w < 228 ? 32 : 100]
  const at = foot.x + (foot.w - sum(wides) - 4) / 2
  pen.tap('help', at, foot.y, wides[0], FOOT, wides[0] > 32 ? 'How to play' : '', { type: 'go', screen: 'help' }, { kind: 'bare', icon: 'help', label: 'How to play' })
  pen.tap('settings', at + wides[0] + 4, foot.y, wides[1], FOOT, wides[1] > 32 ? 'Settings' : '', { type: 'go', screen: 'settings' }, { kind: 'bare', icon: 'settings', label: 'Settings' })
}

function drawCard(pen, { geo: { kind: shape, s, pad, cards } }, n, name, board, lines, taps) {
  const { x, y, w, h: high } = cards[n]
  if (shape === 'low') {
    const at = y + high - pad - 62 // the buttons, and above them the words, stand alike on all three
    const mini = Math.floor(Math.min(w - 2 * pad, at - 46 - y - pad))
    pen.art(panel(x, y, w, high, 12))
    if (mini > 24) pen.add(...drawMini(pen.k, x + (w - mini) / 2, y + pad + (at - 46 - y - pad - mini) / 2, mini, mini, board))
    pen.group(x + 4, at - 42, w - 8, 38, { flexDirection: 'column', alignItems: 'center', rowGap: 0.05 },
      [name, { weight: 'semibold' }], [lines[0], { size: 'caption', dimColor: true, tabular: true }])
    return taps.forEach(([words, action, kind], i) => pen.tap(`${name} ${i}`, x + pad, at + i * 34, w - 2 * pad, 28, words, action, { kind, label: `${words}, ${name}` }))
  }
  const side = w < 340 ? 80 : 108
  const mini = clamp(w - 2 * pad - side - 96, 44, s) // a narrow card keeps its room for the words
  const tx = x + pad + mini + (mini < s ? 8 : 12)
  pen.art(panel(x, y, w, high, 12))
  pen.add(...drawMini(pen.k, x + pad, y + pad + (s - mini) / 2, mini, mini, board))
  pen.group(tx, y + pad, x + w - pad - side - 6 - tx, s, { flexDirection: 'column', justifyContent: 'center', rowGap: 0.1 },
    [name, { size: 'heading', weight: 'semibold' }], ...lines.filter(Boolean).slice(0, s < 80 ? 2 : 3).map(line => [line, { size: 'footnote', dimColor: true, tabular: true }]))
  const tall = Math.min(32, (s - 4) / 2)
  taps.forEach(([words, action, kind], i) => pen.tap(`${name} ${i}`, x + w - pad - side, y + pad + (s - taps.length * tall - (taps.length - 1) * 6) / 2 + i * (tall + 6),
    side, tall, words, action, { kind, label: `${words}, ${name}` }))
}

// From edge to edge of its room: a wide wall fades out at its ends. While the screen is new the pieces drop in.
function drawHero(pen, ui) {
  const { k } = pen
  const { x, y, w, h: high } = ui.geo.hero
  const words = high > 170 ? 68 : high > 130 ? 42 : 0
  const cell = Math.floor(Math.min(56, w / 9, (high - words) / 5.4))
  if (cell < 8) return
  const tall = cell * 5.4
  const top = Math.round(y + (high - tall - words) / 2)
  if (words) pen.text(x, top + tall + 14, w, 'Every hand has an answer', { size: w < 300 ? 'heading' : 'title', weight: 'semibold', align: 'center' })
  if (words > 42) pen.text(x, top + tall + 44, w, 'Three blocks, one board. Find the fit.', { dimColor: true, align: 'center' })

  const age = ui.isStill ? 1e9 : ui.now - ui.openedAt
  const isNew = age < 900
  const wall = WALL.map(([shape, tone, r, c]) => {
    const art = piece(r, c, shape, tone)
    return isNew ? `<g class='d' style='animation-delay:${(4 - r) * 90 + Math.abs(c - 14) * 9}ms'>${art}</g>` : art
  }).join('')
  const seen = Math.min(COLS * 40, w / cell * 40)
  const fade = `<linearGradient id='q'><stop stop-color='#fff' stop-opacity='0'/><stop offset='.14' stop-color='#fff'/><stop offset='.86' stop-color='#fff'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></linearGradient><mask id='k'><rect x='${COLS * 20 - seen / 2}' y='-300' width='${seen}' height='600' fill='url(#q)'/></mask>`
  // The time in it keeps two showings apart: the browser would run them on one clock.
  const drop = isNew ? `<style>/*${ui.openedAt}*/@keyframes d{0%{transform:translateY(-220px);opacity:0}70%{transform:translateY(5px);opacity:1}to{transform:none}}.d{animation:d .42s ease-out both}</style>` : ''
  pen.add(
    k.box(x, top, w, tall, { overflow: 'hidden' }, k.svg((w - COLS * cell) / 2, cell * 0.4, COLS * cell, cell * 5,
      pictured(`${fade}${drop}<g mask='url(#k)'>${wall}${piece(MISSING.r, MISSING.c, MISSING.shape, 0, `h${MISSING.tone}`)}</g>`), { view: [COLS * 40, 200] })),
    // The piece that belongs in the gap comes to rest above it.
    k.svg(x + w / 2 - 1.5 * cell, top + Math.round((1 - clamp((age - 420) / 420, 0, 1)) ** 3 * -4 * cell), 3 * cell, 2 * cell,
      pictured(piece(0, 0, MISSING.shape, MISSING.tone)), { view: [120, 80] }))
}
