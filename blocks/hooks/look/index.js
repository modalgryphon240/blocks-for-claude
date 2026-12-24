// Draws the board, the hand, the piece in the air and all that flies over them. Each is a picture in a place of its own:
// the app keeps a picture, and lets it play on, for as long as its markup and its place stay the same.
import { GEM, HOLE, ICE, N, SHAPES, canFitAnywhere } from '../game/rules.js'
import { SHADES, block, defsFor, floor, gapOf, num, rect, use } from './art.js'
import { GREY, clamp, driftAt, ease, move, movesFor, noise, reach } from './fx.js'

export { isAstir, liveFx, startFx } from './fx.js'
export const TONES = SHADES.map(([, face]) => face)

const CLAY = '#ba5b3c'
const LIFT = 0.09 // how far a held piece floats above its place, in cells
const rowOf = i => Math.floor(i / N)

// Markup in px from x,y with `room` round it to move in. `since` is when it began to play: it keeps two alike apart,
// as the browser would run them on one clock.
function picture(k, x, y, w, h, cell, body, { room = 0, since = 0, scale = 1 } = {}) {
  if (!body) return k.box(0, 0, 0, 0, {})
  const view = [w + 2 * room, h + 2 * room]
  return k.svg(x - room * scale, y - room * scale, view[0] * scale, view[1] * scale,
    `${movesFor(body)}<defs>${defsFor(body, cell - gapOf(cell))}</defs><g id='t${since}' transform='translate(${room} ${room})'>${body}</g>`, { view })
}

// ---- the board: its floor, the glow of a clear, the blocks, and where a piece will land

export function drawBoard(k, ui) {
  const { game, now, isStill } = ui
  const { x, y, cell, size } = ui.geo.board
  const f = isStill ? undefined : ui.fx.findLast(f => ['intro', 'put', 'lost'].includes(f.kind) && now >= f.t0)
  const scene = { ...ui.geo.board, ...game.board, f }
  const [dx, dy] = shake(f, now, cell)
  const layer = (body, since) => picture(k, x + dx, y + dy, size, size, cell, body, { room: cell, since })
  const isGrey = game.status === 'lost' && (isStill || !ui.fx.some(f => f.kind === 'lost'))
  const isIntro = f?.kind === 'intro'
  return [
    layer(floor(cell, scene.tone, 5, isIntro ? (well, i) => move('pop', introAt(i), well) : undefined), isIntro ? f.t0 : 0),
    layer(f?.lines ? glow(scene) : '', f?.t0),
    layer(isGrey ? `<g ${GREY}>${blocks(scene)}</g>` : blocks(scene), f?.t0),
    layer(preview(scene, ui), ui.hint?.at),
  ]
}

const introAt = i => (rowOf(i) + (i % N)) * 26 // ms: the board puts itself together from corner to corner

function shake(f, now, cell) {
  const t = f?.lines > 2 ? now - f.t0 - 40 : -1
  if (t < 0 || t > 360) return [0, 0]
  const far = cell * 0.05 * Math.min(4, f.lines - 1) * Math.exp(-t / 90)
  return [far * Math.sin(t / 15), far * 0.7 * Math.cos(t / 19)]
}

// Lights that run outward from the piece. Those due at about the same time move as one: each move costs the browser time.
function wave(name, f, cells, after, light) {
  const rings = {}
  for (const i of cells) (rings[Math.round(reach(f, i) / 20) * 20 + after] ??= []).push(light(i))
  return Object.entries(rings).map(([ms, lights]) => move(name, ms, lights.join(''))).join('')
}

// As the blocks go their wells light up. A big clear runs on through the whole board, an emptied one at full strength.
function glow({ f, tone, cell }) {
  const beyond = f.isBoardEmpty ? 0.9 : f.lines > 1 ? 0.1 * Math.min(6, f.lines + 1) : 0
  const gone = new Set(f.cleared.map(c => c.i))
  return wave('glow', f, [...tone.keys()].filter(i => tone[i] !== HOLE && (beyond || gone.has(i))), 30,
    i => use(`c${f.piece.tone}`, cell, i, ` opacity='${num(gone.has(i) ? 0.9 : beyond)}'`))
}

function blocks({ f, tone, mark, cell, x, y }) {
  const cells = tone.map((t, i) => (t > 0 ? block(cell, i, t, mark[i]) : ''))
  if (!f) return cells.join('')
  if (f.kind === 'intro') return cells.map((c, i) => c && move('pop', introAt(i) + 40, c)).join('')
  if (f.kind === 'lost') return cells.map((c, i) => c && move('grey', (N - 1 - rowOf(i)) * 65 + (i % N) * 12, c)).join('')
  f.drift.forEach((i, n) => { cells[i] = move('pop', driftAt(f, n), cells[i]) })
  const burst = (i, shape) => move('burst', reach(f, i), shape)
  const piece = f.placed.filter(i => !f.cleared.some(c => c.i === i))
  const landed = piece.map(i => cells[i]).join('') + move('flash', 45, piece.map(i => use('w', cell, i, " opacity='.45'")).join(''))
  for (const i of piece) cells[i] = ''
  const [mine, others] = [true, false].map(isMine => f.cleared.filter(c => f.placed.includes(c.i) === isMine)
    .map(c => burst(c.i, use(`l${f.piece.tone}`, cell, c.i) + (c.mark === GEM ? use('g', cell, c.i) : ''))).join(''))
  // It flies the last few px from where it was let go.
  const from = f.x === undefined ? [0, -cell / 2] : [f.x - x - f.c * cell, f.y - y - (f.r + LIFT) * cell]
  return cells.join('') + f.cracked.map(i => burst(i, block(cell, i, Math.max(1, tone[i]), ICE))).join('') + others
    + move('land', 0, landed + mine, `;--x:${num(from[0])}px;--y:${num(from[1])}px`)
    + wave('flash', f, [...f.cleared.map(c => c.i), ...f.cracked], 0, i => use('w', cell, i))
}

// Where the held or hinted piece will land. The lines it would clear light up in its colour.
function preview({ tone, mark, cell, size }, { drag, hint, game }) {
  const aim = drag ?? hint
  const piece = aim && game.hand[aim.slot]
  if (!piece || (drag && !drag.isOk)) return ''
  const { rows, cols } = drag?.lit ?? { rows: [], cols: [] }
  const isLit = i => rows.includes(rowOf(i)) || cols.includes(i % N)
  const own = new Map(SHAPES[piece.shape].cells.map(([r, c], n) => [(aim.r + r) * N + aim.c + c, piece.gems.includes(n) ? GEM : 0]))
  const ghost = [...own.keys()].filter(i => !isLit(i)).map(i => use(`h${piece.tone}`, cell, i)).join('')
  if (!drag) return move('breathe', 0, ghost)
  const lit = [...tone.keys()].filter(i => isLit(i) && tone[i] !== HOLE)
  const blocks = lit.map(i => (mark[i] === ICE ? block(cell, i, tone[i], ICE) : use(`l${piece.tone}`, cell, i) + ((own.get(i) ?? mark[i]) === GEM ? use('g', cell, i) : ''))).join('')
  return (lit.length ? `<filter id='blur' filterUnits='userSpaceOnUse' x='${-cell}' y='${-cell}' width='${size + 2 * cell}' height='${size + 2 * cell}'><feGaussianBlur stdDeviation='${num(cell / 5)}'/></filter>`
    + `<g filter='url(#blur)'>${lit.map(i => use(`c${piece.tone}`, cell, i)).join('')}</g>` : '') + blocks + ghost
}

// ---- pieces

const pieceArt = (piece, cell) => SHAPES[piece.shape].cells.map(([r, c], n) => block(cell, r * N + c, piece.tone, piece.gems?.includes(n) ? GEM : 0)).join('')

export function drawHand(k, ui) {
  const { game, geo, drag, hint, now, isStill } = ui
  const deal = isStill ? undefined : ui.fx.find(f => f.kind === 'deal')
  return game.hand.map((piece, slot) => {
    if (!piece || drag?.slot === slot || now < deal?.t0) return picture(k)
    const t = geo.tray[slot]
    const shape = SHAPES[piece.shape]
    const [w, h] = [shape.w * t.cell, shape.h * t.cell]
    let scale = ui.hover === slot ? 1.07 : 1
    let mid = [t.x + t.w / 2, t.y + t.h / 2]
    let art = pieceArt(piece, t.cell)
    const back = isStill ? undefined : ui.fx.find(f => f.kind === 'back' && f.slot === slot)
    if (back) { // from where it was let go, at the board's size, to its place
      const p = ease((now - back.t0) / back.ms)
      const big = geo.board.cell / t.cell
      const from = [back.x + (w * big) / 2, back.y + (h * big) / 2]
      scale = big + (1 - big) * p
      mid = mid.map((v, n) => from[n] + (v - from[n]) * p)
    } else if (!canFitAnywhere(game.board, piece.shape)) art = `<g style='filter:grayscale(.45) opacity(.4)'>${art}</g>`
    if (hint?.slot === slot) art = rect(-8, -8, w + 16, h + 16, 12, `fill='${CLAY}' fill-opacity='.1' stroke='${CLAY}' stroke-width='1.5'`) + art
    if (deal) art = move('rise', slot * 40, art, `;--y:${t.cell}px`)
    return picture(k, Math.round(mid[0] - (w * scale) / 2), Math.round(mid[1] - (h * scale) / 2), w, h, t.cell, art, { room: Math.max(12, t.cell), since: deal?.t0, scale })
  })
}

export function drawDrag(k, { drag, geo, game, isStill }) {
  const piece = drag && game.hand[drag.slot]
  if (!piece) return [picture(k)]
  const { cell } = geo.board
  const { w, h } = SHAPES[piece.shape]
  const isByKeys = drag.by === 'keys'
  const look = isByKeys && !drag.isOk ? 'opacity(.5)' : `drop-shadow(0 ${num(cell * 0.17)}px ${num(cell * 0.13)}px #0000004d)`
  const art = `<g style='filter:${look}'>${pieceArt(piece, cell)}</g>`
  const grip = (drag.grip ?? [0.5, 0.5]).map(v => `${num(v * 100)}%`).join(' ')
  // It grows from its size in the hand, round the point where it is held. The keys then move it a cell at a time.
  const lifted = isStill ? art : drag.step ? move('slide', 0, art, `;--x:${num(drag.step[0] * cell)}px;--y:${num(drag.step[1] * cell)}px`) : move('lift', 0, art, `;--y:${num(cell * LIFT)}px;--s:${(geo.tray[drag.slot].cell / cell).toFixed(2)};transform-origin:${grip}`)
  return [picture(k, Math.round(drag.x), Math.round(drag.y - cell * LIFT), w * cell, h * cell, cell, lifted, { room: cell, since: drag.at })]
}

// A small still piece. All up to 3 by 3 share a scale, as they stand side by side as a hand.
export function drawPieceIn(k, x, y, w, h, shape, tone) {
  const s = SHAPES[shape]
  const cell = Math.floor(Math.min(w / Math.max(3, s.w), h / Math.max(3, s.h)))
  return [picture(k, Math.round(x + (w - s.w * cell) / 2), Math.round(y + (h - s.h * cell) / 2), s.w * cell, s.h * cell, cell, pieceArt({ shape, tone }, cell))]
}

// A small still board, for lists and cards.
export function drawMini(k, x, y, w, h, { tone, mark }) {
  const pad = Math.min(w, h) < 100 ? 2 : 5
  const cell = Math.floor((Math.min(w, h) - 2 * pad - 2) / N)
  const size = N * cell
  return [picture(k, Math.round(x + (w - size) / 2), Math.round(y + (h - size) / 2), size, size, cell,
    floor(cell, tone, pad, (well, i) => (tone[i] ? block(cell, i, tone[i], mark[i]) : well)), { room: pad + 1 })]
}

// ---- what flies over everything: shards, confetti and words

export function drawOver(k, ui) {
  const { x, y, cell, size } = ui.geo.board
  const begun = kind => (ui.isStill ? undefined : ui.fx.find(f => f.kind === kind && ui.now >= f.t0))
  const [put, won] = [begun('put'), begun('won')]
  const words = ui.fx.filter(f => f.lines).slice(-2)
  return [
    picture(k, x, y, size, size, cell, put && shards(put, cell), { room: 2 * cell, since: put?.t0 }),
    picture(k, 0, 0, k.W, k.H, 42, won && confetti(k, won), { since: won?.t0 }),
    ...[0, 1].map(n => k.box(0, 0, 0, 0, {}, ...(words[n] ? wordsOf(k, words[n], ui) : []))),
  ]
}

// Bits of every block that went and of the ice that cracked, thrown outward, up a little and down.
function shards(f, cell) {
  const many = Math.max(1, Math.min(2 + f.lines, Math.floor(56 / f.cleared.length)))
  const from = [...f.cleared, ...f.cracked.map(i => ({ i, tone: 0 }))]
  return from.map(({ i, tone }) => Array.from({ length: many }, (_, n) => {
    const roll = q => noise(i * 13.7 + n * 5.3 + q * 91.7 + (f.t0 % 1000))
    const turn = Math.atan2(rowOf(i) - f.from[0], (i % N) - f.from[1]) + (roll(1) - 0.5) * 2.6
    const far = cell * (0.6 + 1.9 * roll(2)) * (1 + 0.14 * f.lines)
    const up = Math.sin(turn) * far * 0.5 - cell * (0.35 + 0.5 * roll(3))
    const at = reach(f, i) + 30
    return move('toss', at, move('shard', at, use(`k${tone}`, cell, i)),
      `;--x:${num(Math.cos(turn) * far)}px;--u:${num(up)}px;--y:${num(up + cell * (1.4 + 1.3 * roll(4)))}px;--r:${Math.round(400 * roll(5) - 200)}deg;--s:${num(0.55 + 0.75 * roll(6))}`)
  }).join('')).join('')
}

// Two bursts from the lower corners that flutter down over the whole window.
const confetti = ({ W, H }, f) => Array.from({ length: 84 }, (_, n) => {
  const roll = q => noise(n * 7.1 + q * 51.3 + (f.t0 % 1000))
  const isLeft = n % 2 === 0
  const up = -H * (0.25 + 0.5 * roll(1))
  const at = 260 * roll(2)
  return move('flutter', at, move('confetti', at, `<use href='#k${1 + (n % 7)}' x='${isLeft ? -20 : Math.round(W) - 22}' y='${Math.round(H * 0.78)}'/>`),
    `;--l:${Math.round(1700 + 1000 * roll(3))}ms;--x:${Math.round((isLeft ? 1 : -1) * W * (0.08 + 0.85 * roll(4)))}px;--u:${Math.round(up)}px;--y:${Math.round(up + H * (0.5 + 0.6 * roll(5)))}px;--r:${Math.round(900 * roll(6) - 450)}deg`)
}).join('')

const WORDS = ['', '', 'Double', 'Triple', 'Four lines', 'Five lines', 'Six lines']

// The points, and for a big clear the word, over the cells that went. Real text in moving boxes: a picture has no app font.
function wordsOf(k, f, { now, isStill, geo: { board: { x, y, cell, size } } }) {
  const age = isStill ? 400 : now - f.t0 - 120
  const p = age / 860
  const word = f.isBoardEmpty ? 'All clear' : WORDS[Math.min(6, f.lines)]
  if (p <= 0 || p >= 1 || !(word || f.points)) return []
  const mean = part => f.cleared.reduce((sum, { i }) => sum + part(i), 0) / Math.max(1, f.cleared.length)
  const cx = x + Math.min(size - 70, Math.max(70, (mean(i => i % N) + 0.5) * cell))
  const cy = y + Math.min(size - 20, Math.max(20, (mean(rowOf) + 0.5) * cell)) - (isStill ? 0 : (word ? 16 : 5) * ease(age / 300))
  const alpha = Math.round(255 * (isStill ? 1 : 1 - clamp((p - 0.8) / 0.2))).toString(16).padStart(2, '0')
  const line = (dy, tall, color, ...kids) => k.box(cx - 150, cy + dy - tall / 2, 300, tall, { justifyContent: 'center', alignItems: 'center' },
    h(k.Box, { height: tall / 20, backgroundColor: color + alpha, borderStyle: 'round', borderColor: color + alpha, padding: 0, paddingX: 'md', alignItems: 'center', columnGap: 'xs' }, ...kids))
  // It arrives by growing through the type sizes, the only sizes there are.
  const text = (words, size) => h(k.Text, { size: age < 40 ? 'caption' : age < 80 ? 'heading' : size, weight: 'semibold', color: `#ffffff${alpha}`, tabular: true, wrap: 'truncate' }, words)
  return [
    line(0, word ? 36 : 26, CLAY, ...(word ? [text(word, 'title')] : []), ...(f.points ? [text(`+${String(f.points).replace(/\B(?=(\d{3})+$)/g, ',')}`, 'heading')] : [])),
    ...(f.streak > 1 ? [line(word ? 32 : 26, 22, TONES[0], text(`Streak ${f.streak}`, 'caption'))] : []),
  ]
}
