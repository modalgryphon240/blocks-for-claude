// Deals hands of three that always have an answer.
import { N, SHAPES, canFitAnywhere, linesOf } from './rules.js'
import { PLACES, measure, pack, settle } from './solver.js'

// A seeded generator: roll() gives 0 <= x < 1, state() is what to keep for next time.
export function dice(seed) {
  let s = seed >>> 0
  return {
    roll() {
      s = (s + 0x6d2b79f5) >>> 0
      let t = Math.imul(s ^ (s >>> 15), s | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    state: () => s,
  }
}

export const heatName = heat => ['Calm', 'Steady', 'Tricky', 'Sharp', 'Brutal'][Math.min(4, Math.floor(heat * 5))]

// 0 when there are plenty of openings and all are fine, near 1 when a single one is right.
const heatOf = ({ first, safe }) => 1 - (safe / first) * Math.min(1, Math.log(1 + safe) / Math.log(61))

// Shapes, how often they come when easy, how often when hard.
const WEIGHTS = []
for (const [ids, easy, hard] of [
  [[0], 1, 0.3], [[1, 5], 4, 1], [[2, 6], 6, 2], [[3, 7], 6, 3], [[4, 8], 5, 5],
  [[9], 5, 2], [[10, 11], 6, 3], [[12], 2, 4],
  [[13, 14, 15, 16], 5, 4], [[17, 18, 19, 20], 3, 7], [[21, 22, 23, 24, 25, 26, 27, 28], 6, 7],
  [[29, 30, 31, 32], 2, 5], [[33, 34, 35, 36], 1, 7], [[37, 38], 0.5, 5], [[39, 40], 0.1, 5],
]) for (const id of ids) WEIGHTS[id] = [easy / ids.length, hard / ids.length]

// A shape that fits nowhere yet still comes now and then: a clear can make room for it.
const weigh = (board, wish) =>
  WEIGHTS.map(([easy, hard], shape) => (easy + (hard - easy) * wish) * (canFitAnywhere(board, shape) ? 1 : 0.1))

function pick(weights, roll) {
  let at = roll() * weights.reduce((a, b) => a + b)
  return weights.findIndex(w => (at -= w) < 0)
}

// ---- filling lines exactly, on the solver's two 32-bit masks

const LINE = Array.from({ length: 2 * N }, (_, l) =>
  (l >= N ? [0x01010101 << (l - N), 0x01010101 << (l - N)] : l < 4 ? [255 << (8 * l), 0] : [0, 255 << (8 * l - 32)]))
const join = lines => lines.reduce(([lo, hi], l) => [lo | LINE[l][0], hi | LINE[l][1]], [0, 0])

// Two or three neighbouring rows, or columns.
const BANDS = LINE.flatMap((_, l) => [2, 3].filter(wide => l % N + wide <= N).map(wide => join([l, l + 1, l + wide - 1])))

// For every cell, the placements that start there: [shape, mask low, mask high].
const FROM = Array.from({ length: N * N }, () => [])
PLACES.forEach((places, shape) => {
  for (let k = 0; k < places.length; k += 3) FROM[places[k + 2] + SHAPES[shape].cells[0][1]].push([shape, places[k], places[k + 1]])
})

function popcount(x) {
  x -= (x >>> 1) & 0x55555555
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}
const count = (lo, hi) => popcount(lo) + popcount(hi)

// How many separate patches these cells make, touching corners counting as together.
function patches(lo, hi) {
  let n = 0
  for (; lo | hi; n++) {
    let a = lo & -lo
    let b = a ? 0 : hi & -hi
    for (let size = 0; size !== count(a, b);) {
      size = count(a, b)
      const l = a | (a & 0x7f7f7f7f) << 1 | (a >>> 1) & 0x7f7f7f7f
      const h = b | (b & 0x7f7f7f7f) << 1 | (b >>> 1) & 0x7f7f7f7f
      a = (l | l << 8 | l >>> 8 | h << 24) & lo
      b = (h | h << 8 | h >>> 8 | l >>> 24) & hi
    }
    lo &= ~a
    hi &= ~b
  }
  return n
}

// A piece fills 9 cells at most, and never two patches.
const canFill = (lo, hi, left) => count(lo, hi) <= 9 * left && patches(lo, hi) <= left

// Placements that fill these gaps exactly, `left` of them or fewer (never fewer when isExact), or null.
// The first gap is always filled next.
function fill(lo, hi, left, weights, roll, isExact = false) {
  if (!lo && !hi) return isExact && left ? null : []
  if (!canFill(lo, hi, left)) return null
  const i = lo ? 31 - Math.clz32(lo & -lo) : 63 - Math.clz32(hi & -hi)
  const fit = FROM[i].filter(([, a, b]) => !(a & ~lo) && !(b & ~hi))
  if (left === 1) {
    const last = fit.find(([, a, b]) => a === lo && b === hi)
    return last ? [last] : null
  }
  const order = fit.map(one => [Math.log(roll()) / weights[one[0]], one]).sort((x, y) => y[0] - x[0])
  for (const [, one] of order) {
    const rest = fill(lo & ~one[1], hi & ~one[2], left - 1, weights, roll, isExact)
    if (rest) return [one].concat(rest)
  }
  return null
}

const ALL = Array.from({ length: N }, (_, l) => l)
const ROWS = Array.from({ length: 256 }, (_, set) => join(ALL.filter(r => set >> r & 1)))
const FEW = LINE.flatMap((_, a) => LINE.flatMap((_, b) => LINE.flatMap((_, c) => (a <= b && b <= c ? [join([a, b, c])] : []))))
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]

// Every way to cover some blocks with lines: any rows, and each column that still has a block then.
const covers = (blockLo, blockHi) => ROWS.map(([lo, hi]) => {
  let rest = (blockLo & ~lo) | (blockHi & ~hi)
  rest |= rest >>> 16
  const cols = Math.imul((rest | rest >>> 8) & 255, 0x01010101)
  return [lo | cols, hi | cols]
})

// For a level that asks for an empty board: placements, in playing order, that empty it, or else leave a board that
// is quick to empty next: the fewest cells to fill, and little ice. [] when it finds nothing.
export function sweep(board, wish, roll, last = []) {
  const p = pack(board)
  const { lo: blockLo, hi: blockHi } = pack({ ...board, tone: board.tone.map(t => Math.max(t, 0)) })
  const holeLo = p.lo & ~blockLo
  const holeHi = p.hi & ~blockHi
  const farFromEmpty = (lo, hi) => {
    let least = 64
    for (const [a, b] of covers(lo, hi)) least = Math.min(least, count(a & ~lo & ~holeLo, b & ~hi & ~holeHi))
    return least
  }
  const ways = [...covers(blockLo, blockHi), ...FEW].map(([lo, hi]) => ({
    lo: lo & ~p.lo, hi: hi & ~p.hi, // the gaps to fill
    restLo: blockLo & ~lo | p.iceLo & lo, restHi: blockHi & ~hi | p.iceHi & hi, // what stays: other blocks, and cracked ice
    ice: count(p.iceLo & ~lo, p.iceHi & ~hi),
  })).filter(way => canFill(way.lo, way.hi, 3))
    .sort((a, b) => count(a.restLo, a.restHi) + a.ice - count(b.restLo, b.restHi) - b.ice).slice(0, 250)
  const farOf = (lo, hi, ice) => (lo | hi ? 1 + 2 * ice + farFromEmpty(lo, hi) : 0)
  for (const way of ways) way.far = farOf(way.restLo, way.restHi, way.ice)
  ways.sort((a, b) => a.far - b.far || count(a.lo, a.hi) - count(b.lo, b.hi))
  const far = farOf(blockLo, blockHi, count(p.iceLo, p.iceHi))
  const weights = weigh(board, wish)
  for (const isExact of [true, false]) for (const way of ways) { // three pieces if possible: a spare one only adds clutter
    if (way.far >= far) break
    const found = fill(way.lo, way.hi, 3, weights, roll, isExact && way.far > 0)
    const order = found && ORDERS.map(o => o.filter(k => found[k])).find(o => {
      const [lo, hi] = o.reduce((at, k) => settle(p, at[0] | found[k][1], at[1] | found[k][2], at[2], at[3]), [p.lo, p.hi, p.iceLo, p.iceHi])
      return !(lo & ~(way.restLo | holeLo)) && !(hi & ~(way.restHi | holeHi))
    })
    if (order && !isDull(order.map(k => found[k][0]), wish, last)) return order.map(k => found[k])
  }
  return []
}

// ---- dealing

const TRIES = 40
const NEAR = 0.04 // of the wish: nobody can tell, and it saves most of the tries, which hold up the drop before the deal

// The three shapes of the hand before, three alike, or too many single cells.
function isDull(hand, wish, last) {
  const nameOf = shapes => [...shapes].sort((a, b) => a - b).join()
  return nameOf(hand) === nameOf(last) || (hand.length === 3 && new Set(hand).size === 1) || hand.filter(s => s === 0).length > (wish < 0.5 ? 1 : 2)
}

// The hand, of those tried, whose heat is nearest the wish.
// `last`: the shapes of the hand before, never dealt twice running. `given`: shapes the hand must hold.
export function deal(board, wish, roll, last = [], given = []) {
  const p = pack(board)
  const weights = weigh(board, wish)
  let best = null
  for (let t = 0; t < TRIES && !(Math.abs(best?.heat - wish) <= NEAR); t++) {
    const hand = [...given]
    if (!given.length && roll() < 0.6 * (1 - wish) ** 2) { // a gift: shapes that together complete two or three lines
      const [lo, hi] = BANDS[Math.floor(roll() * BANDS.length)]
      hand.push(...(fill(lo & ~p.lo, hi & ~p.hi, 3, weights, roll) ?? []).map(([shape]) => shape))
    }
    while (hand.length < 3) hand.push(pick(weights, roll))
    if (isDull(hand, wish, last)) continue
    const found = measure(board, hand)
    if (!found.safe) continue
    const heat = heatOf(found)
    if (!best || Math.abs(heat - wish) < Math.abs(best.heat - wish)) best = { hand, heat }
    if (given.length === 3) break
  }
  // Three single cells always go: a full line never stays, so every line has a gap, and filling the last one clears it.
  return best ?? { hand: [0, 0, 0], heat: heatOf(measure(board, [0, 0, 0])) }
}

// Up to `count` new blocks on empty cells, never completing a line.
export function drift(board, count, roll) {
  const tone = board.tone.slice()
  const cells = []
  const lines = linesOf(tone).filter(line => line.length)
  for (let t = 0; t < 40 && cells.length < count; t++) {
    const i = Math.floor(roll() * N * N)
    if (tone[i] !== 0 || lines.some(line => line.includes(i) && line.every(k => k === i || tone[k] > 0))) continue
    tone[i] = 1 + Math.floor(roll() * 7)
    cells.push(i)
  }
  return { board: { tone, mark: board.mark }, cells }
}
