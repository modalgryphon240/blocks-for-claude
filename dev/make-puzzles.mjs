// Finds the puzzles: a bot plays long games, many hands are tried on its boards, the best are kept.
//   node dev/make-puzzles.mjs find <seed> <folder>   one batch, under a minute, so run many at once (used: 0 to 119)
//   node dev/make-puzzles.mjs pick <folder>          writes blocks/hooks/game/puzzle-data.js
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { N, SHAPES, drop, emptyBoard, readBoard } from '../blocks/hooks/game/rules.js'
import { PLACES, pack } from '../blocks/hooks/game/solver.js'

// ---- boards as two 32-bit masks

const bits = x => {
  x -= (x >>> 1) & 0x55555555
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

// Clears the full lines. Answers in LO, HI, ROWS and COLS, without a new array: this runs billions of times.
let LO = 0
let HI = 0
let ROWS = 0
let COLS = 0
const BYTES = Array.from({ length: 16 }, (_, m) => [0, 1, 2, 3].reduce((x, b) => (m >> b & 1 ? x | 255 << 8 * b : x), 0))
const fullBytes = x => ((x & 255) === 255) | ((x >>> 8 & 255) === 255) << 1 | ((x >>> 16 & 255) === 255) << 2 | (x >>> 24 === 255) << 3
function tidy(lo, hi) {
  let cols = lo & hi
  cols &= cols >>> 16
  COLS = cols & cols >>> 8 & 255
  ROWS = fullBytes(lo) | fullBytes(hi) << 4
  const down = COLS * 0x01010101
  LO = lo & ~(BYTES[ROWS & 15] | down)
  HI = hi & ~(BYTES[ROWS >> 4] | down)
}
const cleared = () => bits(ROWS) + bits(COLS)

// Edges between a filled and an empty cell: low for a neat board, about 50 for confetti.
const edges = (lo, hi) =>
  bits((lo ^ lo >>> 1) & 0x7f7f7f7f) + bits((hi ^ hi >>> 1) & 0x7f7f7f7f) + bits(lo ^ (lo >>> 8 | hi << 24)) + bits((hi ^ hi >>> 8) & 0xffffff)

const hasPlace = (lo, hi, shape) => {
  const p = PLACES[shape]
  for (let k = 0; k < p.length; k += 3) if (!(lo & p[k] || hi & p[k + 1])) return true
  return false
}

// To empty a board, some rows and some columns must clear that hold every block between them.
// Returns the fewest cells that still have to be filled. NEEDS[m] becomes the columns to clear when the rows in m are not.
const NEEDS = new Uint8Array(256)
function toFill(lo, hi) {
  let least = 64
  for (let m = 1; m < 256; m++) {
    const r = 31 - Math.clz32(m)
    NEEDS[m] = NEEDS[m ^ 1 << r] | (r < 4 ? lo >>> 8 * r : hi >>> 8 * (r - 4))
    const rows = bits(m)
    least = Math.min(least, 8 * (8 - rows) + bits(NEEDS[m]) * rows)
  }
  return least - bits(lo) - bits(hi)
}

// How much of a block's outline touches a wall or another block, 0..1.
const OUTLINE = SHAPES.map(({ cells }) =>
  4 * cells.length - cells.flatMap(([y, x]) => cells.filter(([v, u]) => Math.abs(v - y) + Math.abs(u - x) === 1)).length)
const snug = (lo, hi, shape, a, b) => (
  bits(a & (lo >>> 1 & 0x7f7f7f7f | 0x80808080)) + bits(b & (hi >>> 1 & 0x7f7f7f7f | 0x80808080)) +
  bits(a & (lo << 1 & 0xfefefefe | 0x01010101)) + bits(b & (hi << 1 & 0xfefefefe | 0x01010101)) +
  bits(a & (lo >>> 8 | hi << 24)) + bits(b & (hi >>> 8 | 0xff000000)) +
  bits(a & (lo << 8 | 0xff)) + bits(b & (hi << 8 | lo >>> 24))) / OUTLINE[shape]

// ---- what a puzzle asks of a person

// The chance to see the whole rest of an answer at once, by the number of blocks left.
const SEEN = [1, 1, 0.1, 0.005]

// Plays through everything that can happen. Returns the facts, or { why } it is no puzzle.
// `luck` is the chance that a casual player gets there: some moves are any that fit, most are drawn to clears and
// snug fits, and what comes later goes unseen unless few blocks are left.
export function study({ board, hands, goal }) {
  const start = pack(readBoard(board))
  const memo = new Map()
  let visits = 0
  const stop = why => { throw { why } }

  const each = (lo, hi, hand, left, visit) => {
    for (let slot = 0; slot < 3; slot++) {
      if (!(left >> slot & 1) || hand.some((s, j) => j < slot && s === hand[slot] && left >> j & 1)) continue
      const p = PLACES[hand[slot]]
      for (let k = 0; k < p.length; k += 3) if (!(lo & p[k] || hi & p[k + 1])) visit(slot, k, lo | p[k], hi | p[k + 1])
    }
  }
  const cells = hands.map((hand, t) => Array.from({ length: 8 }, (_, left) => // still to be played
    [...hand.filter((_, j) => left >> j & 1), ...hands.slice(t + 1).flat()].reduce((sum, s) => sum + SHAPES[s].size, 0)))

  const chance = (lo, hi, turn, left, got) => {
    const isDone = !left && turn === hands.length - 1
    const isMet = goal.type === 'place' ? isDone : goal.type === 'clear' ? !(lo | hi) : got >= goal.need
    if (isDone) return isMet ? 1 : 0
    if (isMet) stop('early') // only the very last block may meet the task, or the others are not needed
    if (!left) {
      turn++
      left = 7
    }
    const hand = hands[turn]
    const isLast = turn === hands.length - 1 && !(left & left - 1)
    if (isLast && goal.type === 'place') return hasPlace(lo, hi, hand[left >> 1]) ? 1 : 0
    const at = turn * 8 + left + got * 32
    let byLo = memo.get(at)
    if (!byLo) memo.set(at, byLo = new Map())
    let byHi = byLo.get(lo)
    if (!byHi) byLo.set(lo, byHi = new Map())
    const known = byHi.get(hi)
    if (known !== undefined) return known
    if (++visits > 4e4) stop('big')
    let value = 0
    const need = goal.type === 'clear' && !isLast ? toFill(lo, hi) : 0
    if (need <= cells[turn][left]) {
      const kids = []
      let works = 0
      each(lo, hi, hand, left, (slot, k, a, b) => {
        tidy(a, b)
        const p = chance(LO, HI, turn, left & ~(1 << slot), got + cleared())
        kids.push(p)
        works += p
      })
      const seen = works ? SEEN[bits(left) + 3 * (hands.length - 1 - turn)] ?? 0 : 0
      if (seen === 1) value = 1
      else if (works) {
        let all = 0
        let n = 0
        each(lo, hi, hand, left, (slot, k, a, b) => {
          tidy(a, b)
          let pull = 1.6 * cleared() + 3 * snug(lo, hi, hand[slot], a & ~lo, b & ~hi)
          if (goal.type === 'clear') pull -= 0.5 * (toFill(LO, HI) + SHAPES[hand[slot]].size - need) // cells wasted
          for (let j = 0; j < 3; j++) if (j !== slot && left >> j & 1 && !hasPlace(LO, HI, hand[j])) pull -= 1
          pull = Math.exp(pull)
          all += pull
          value += pull * kids[n++]
        })
        const stray = goal.type === 'clear' ? 0.2 : 0.4 // the gaps to fill are plain to see there
        value = seen + (1 - seen) * ((1 - stray) * value / all + stray * works / n)
      }
    }
    byHi.set(hi, value)
    return value
  }

  try {
    const luck = chance(start.lo, start.hi, 0, 7, 0)
    if (!luck) stop('none')
    if (luck > 0.9) stop('easy')

    // Every answer, step by step.
    const answers = []
    const path = []
    const walk = (lo, hi, turn, left, got) => {
      if (!left && ++turn === hands.length) {
        if (answers.push({ steps: path.slice(), end: bits(lo) + bits(hi), got }) > 3000) stop('many')
        return
      }
      left ||= 7
      each(lo, hi, hands[turn], left, (slot, k, a, b) => {
        tidy(a, b)
        const [nextLo, nextHi, rows, cols, cut] = [LO, HI, ROWS, COLS, cleared()]
        if (!chance(nextLo, nextHi, turn, left & ~(1 << slot), got + cut)) return
        path.push({ slot, shape: hands[turn][slot], at: PLACES[hands[turn][slot]][k + 2], rows, cols, cut })
        walk(nextLo, nextHi, turn, left & ~(1 << slot), got + cut)
        path.pop()
      })
    }
    walk(start.lo, start.hi, 0, 7, 0)

    // The openings: how many there are, how many work, and the most lines any of them clears.
    let first = 0
    let safe = 0
    let cut = 0
    let safeCut = 0
    each(start.lo, start.hi, hands[0], 7, (slot, k, a, b) => {
      tidy(a, b)
      const now = cleared()
      const isSafe = chance(LO, HI, 0, 7 & ~(1 << slot), now) > 0
      first++
      safe += isSafe
      cut = Math.max(cut, now)
      if (isSafe) safeCut = Math.max(safeCut, now)
    })

    // Every way the first hand can end, and whether the later hands survive it.
    const ends = [...memo].flatMap(([at, byLo]) => ((at & 31) === 15 ? [...byLo.values()].flatMap(byHi => [...byHi.values()]) : []))

    const all = test => answers.every(({ steps }) => test(steps))
    const lines = s => Array.from({ length: 16 }, (_, l) => l).filter(l => (l < 8 ? s.rows >> l : s.cols >> l - 8) & 1)
    const big = ({ steps }) => Math.max(...steps.map(s => s.cut))
    // The one worth watching: big clears, the last of them late, and a clean board.
    const shine = a => 2 * a.got + 2 * big(a) + a.steps.at(-1).cut - a.end / 4
    const show = answers.reduce((best, a) => (shine(a) > shine(best) ? a : best))
    return {
      luck, first, safe, cut, safeCut,
      answers: new Set(answers.map(({ steps }) =>
        hands.map((_, t) => steps.slice(t * 3, t * 3 + 3).map(s => s.shape + '@' + s.at).sort().join()).join('/'))).size,
      orders: new Set(answers.map(a => a.steps.map(s => s.shape).join())).size,
      isStuck: hands[0].some(shape => !hasPlace(start.lo, start.hi, shape)),
      isChain: all(steps => steps.every(s => s.cut)),
      isCross: all(steps => steps.some(s => s.rows && s.cols)),
      isTwice: all(steps => new Set(steps.flatMap(lines)).size < steps.flatMap(lines).length),
      big: Math.min(...answers.map(big)),
      least: Math.min(...answers.map(a => a.got)),
      ahead: ends.length ? ends.filter(Boolean).length / ends.length : 1,
      fill: bits(start.lo) + bits(start.hi),
      edges: edges(start.lo, start.hi),
      end: show.end,
      answer: show.steps.map(s => ({ slot: s.slot, r: s.at >> 3, c: s.at & 7 })),
    }
  } catch (e) {
    if (e.why) return e
    throw e
  }
}

// A newcomer is rated 800, so that is a puzzle a casual player gets half the time. More hands, a block with no place
// yet and a greedy first move that loses each make it harder than luck alone says.
export const ratingOf = ({ hands }, f) => Math.round(Math.min(2400, Math.max(600,
  800 + 300 * Math.log10(1 / f.luck - 1) + 60 * (hands.length - 1) + 40 * f.isStuck + 60 * (f.cut > f.safeCut))))

// The themes, by what has to be true of every answer.
const IDEAS = {
  twice: f => f.isTwice,
  quiet: f => f.cut > 0 && f.safeCut === 0,
  bait: f => f.cut > f.safeCut && f.safeCut > 0,
  order: (f, p) => f.orders === 1 && p.hands.every(h => new Set(h).size === 3),
  room: f => f.isStuck,
  ahead: (f, p) => p.hands.length > 1 && f.ahead <= 0.1,
  three: f => f.big >= 3,
  only: f => f.safe === 1,
  chain: f => f.isChain,
  cross: f => f.isCross,
  sweep: (f, p) => p.goal.type === 'clear',
}
export const ideasOf = (p, f) => Object.keys(IDEAS).filter(id => IDEAS[id](f, p))

export const isDull = (p, f, rating) =>
  f.first < 6 || // nothing to choose
  !f.least || // an answer where nothing clears
  f.answers > (rating < 900 ? 24 : rating < 1200 ? 8 : 4) || // the harder, the fewer ways out
  p.hands.length > 1 && f.ahead > 0.4 || // the first hand hardly matters
  !ideasOf(p, f).length

// How much there is to like: big clears, little left, a trap, one clean answer, a neat full board, real blocks.
const charmOf = (p, f) => {
  const shapes = p.hands.flat()
  return 1.2 * Math.min(f.big, 5) - f.end / 16 + 1.5 * (f.cut > f.safeCut) + 0.8 * (f.orders === 1) + 0.6 * f.isStuck +
    0.8 * f.isTwice + 0.5 * f.isChain - 0.25 * (f.answers - 1) - 0.08 * Math.max(0, f.edges - 26) - 0.15 * Math.max(0, 24 - f.fill) -
    0.8 * shapes.filter(s => SHAPES[s].size < 3).length - 0.4 * (shapes.length - new Set(shapes).size)
}

// ---- boards and hands to try

const random = a => () => {
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const shuffle = (list, rnd) => list.map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1])

// A game: the bot likes neat boards and clears, and slips now and then. Yields the board before each hand.
function* play(rnd, slip) {
  let board = emptyBoard()
  for (;;) {
    const hand = Array.from({ length: 3 }, () => Math.floor(rnd() * SHAPES.length))
    yield board
    for (let left = 3; left > 0; left--) {
      const { lo, hi } = pack(board)
      let best = null
      hand.forEach((shape, slot) => {
        if (shape === null) return
        const p = PLACES[shape]
        for (let k = 0; k < p.length; k += 3) {
          if (lo & p[k] || hi & p[k + 1]) continue
          tidy(lo | p[k], hi | p[k + 1])
          const value = 3 * cleared() - edges(LO, HI) + slip * rnd()
          if (!best || value > best.value) best = { value, slot, at: p[k + 2] }
        }
      })
      if (!best) return
      board = drop(board, hand[best.slot], best.at >> 3, best.at & 7, 1 + Math.floor(rnd() * 7)).board
      hand[best.slot] = null
    }
  }
}

// Hands for "clear the board": exactly `count` blocks that fill every gap in a set of lines holding all that is there.
const FROM = Array.from({ length: 64 }, () => []) // placements, by their first cell
PLACES.forEach((p, shape) => {
  for (let k = 0; k < p.length; k += 3) FROM[p[k + 2] + SHAPES[shape].cells[0][1]].push([shape, p[k], p[k + 1]])
})
function tile(lo, hi, count, rnd, tries) {
  if (!(lo | hi)) return count ? null : []
  const size = bits(lo) + bits(hi)
  if (size > 9 * count || size < 2 * count || tries.left-- < 0) return null
  const at = lo ? 31 - Math.clz32(lo & -lo) : 63 - Math.clz32(hi & -hi)
  for (const [shape, a, b] of shuffle(FROM[at].filter(([, a, b]) => !(a & ~lo || b & ~hi)), rnd)) {
    const rest = tile(lo & ~a, hi & ~b, count - 1, rnd, tries)
    if (rest) return [shape, ...rest]
  }
  return null
}
function filling(lo, hi, count, rnd) {
  toFill(lo, hi)
  const gaps = [...NEEDS].map((cols, m) => [(BYTES[~m & 15] | cols * 0x01010101) & ~lo, (BYTES[~m >> 4 & 15] | cols * 0x01010101) & ~hi])
    .filter(([a, b]) => bits(a) + bits(b) >= 3 * count && bits(a) + bits(b) <= 6 * count)
  const shapes = gaps.length && tile(...gaps[Math.floor(rnd() * gaps.length)], count, rnd, { left: 300 })
  return shapes && shuffle(shapes, rnd)
}

// Hands for "place them all": each can be played after only a few of the ways to finish the one before.
function canFinish(lo, hi, hand, left, ends, seen = new Set()) {
  if (!left) {
    ends?.set(lo + ' ' + hi, [lo, hi])
    return true
  }
  const key = left + ' ' + lo + ' ' + hi
  if (seen.has(key)) return false
  seen.add(key)
  let isPlayable = false
  for (let slot = 0; slot < 3; slot++) if (left >> slot & 1) {
    const p = PLACES[hand[slot]]
    for (let k = 0; k < p.length; k += 3) {
      if (lo & p[k] || hi & p[k + 1]) continue
      tidy(lo | p[k], hi | p[k + 1])
      if (canFinish(LO, HI, hand, left & ~(1 << slot), ends, seen)) isPlayable = true
      if (isPlayable && !ends) return true // no need for all the ends
    }
  }
  return isPlayable
}
function narrowing(lo, hi, count, rnd, any) {
  let boards = [[lo, hi]]
  const out = []
  for (let turn = 0; turn < count; turn++) {
    let next = null
    for (let t = 0; t < 40 && !next; t++) {
      const hand = [any(), any(), any()]
      const isLoose = () => Array.from({ length: 10 }, () => canFinish(...boards[Math.floor(rnd() * boards.length)], hand, 7)).filter(Boolean).length > 3
      if (turn && isLoose()) continue
      const open = boards.filter(b => canFinish(...b, hand, 7))
      if (!open.length || turn && open.length > boards.length / 4) continue
      const ends = new Map()
      for (const b of open) canFinish(...b, hand, 7, ends)
      if (turn < count - 1 && (ends.size < 5 || ends.size > 400)) continue
      next = [...ends.values()]
      out.push(...hand)
    }
    if (!next) return null
    boards = next
  }
  return out
}

// ---- the two commands

// What to search, by seed: task, hands, how full the board is, tries a board, games.
const KINDS = [
  ['place', 1, 30, 50, 30, 700],
  ['lines', 1, 22, 46, 4, 600],
  ['clear', 1, 20, 50, 6, 13000],
  ['place', 2, 38, 54, 2, 2000],
  ['lines', 2, 32, 48, 1, 160],
  ['clear', 2, 28, 50, 6, 1000],
  ['place', 3, 40, 56, 2, 2000],
]

function find(seed, folder) {
  const [type, count, low, high, tries, games] = KINDS[seed % KINDS.length]
  const rnd = random(seed)
  // Small blocks come up less, and where everything has to be placed the big ones come up more.
  const bag = SHAPES.flatMap(s => Array(type === 'place' ? s.size : Math.min(s.size, 3)).fill(s.id))
  const any = () => bag[Math.floor(rnd() * bag.length)]
  const bands = {}
  for (let g = 0; g < games; g++) for (const board of play(rnd, 8 * rnd())) {
    const { lo, hi } = pack(board)
    const fill = bits(lo) + bits(hi)
    if (fill < low || fill > high || edges(lo, hi) > 40) continue
    for (let t = 0; t < tries; t++) {
      const shapes = type === 'clear' ? filling(lo, hi, 3 * count, rnd)
        : type === 'place' && count > 1 ? narrowing(lo, hi, count, rnd, any)
        : Array.from({ length: 3 * count }, any)
      if (!shapes) continue
      const p = {
        board: Array.from({ length: N }, (_, r) => board.tone.slice(r * N, r * N + N).map(tone => tone || '.').join('')).join('/'),
        hands: Array.from({ length: count }, (_, t) => shapes.slice(t * 3, t * 3 + 3)),
        goal: { type, need: type === 'place' ? 3 * count : 1 },
      }
      let f
      if (type === 'lines') { // as many as can be done at all
        for (let need = 4 * count + 2; need > count; need--) {
          p.goal = { type, need }
          f = study(p)
          if (f.why !== 'none') break
        }
      } else f = study(p)
      if (f.why) continue
      const rating = ratingOf(p, f)
      if (!isDull(p, f, rating)) (bands[Math.floor(rating / 50)] ??= []).push({ ...p, game: `${seed}.${g}`, f, charm: charmOf(p, f) })
    }
  }
  const best = Object.values(bands).flatMap(list => list.sort((a, b) => b.charm - a.charm).slice(0, 12))
  writeFileSync(`${folder}/${seed}.txt`, best.map(p => JSON.stringify(p) + '\n').join(''))
  console.log(seed, type, count, 'kept', best.length)
}

const COUNT = 160

function pick(folder) {
  const all = readdirSync(folder).sort().flatMap(f => readFileSync(`${folder}/${f}`, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)))
  for (const p of all) {
    p.at = pack(readBoard(p.board))
    p.rating = ratingOf(p, p.f)
    p.ideas = ideasOf(p, p.f)
    p.kind = p.goal.type + p.hands.length
    p.shapes = p.hands.flat()
    p.set = p.shapes.toSorted((a, b) => a - b).join()
  }
  const chosen = []
  const times = {}
  const used = id => times[id] ?? 0
  const recent = (test, n) => chosen.slice(-n).filter(test).length
  for (let i = 0; i < COUNT; i++) {
    const want = 600 + (i + 0.5) * 1800 / COUNT
    let best = null
    for (const p of all) {
      if (Math.abs(p.rating - want) > 14) continue
      const theme = p.ideas.reduce((a, b) => (used(b) < used(a) ? b : a))
      const value = p.charm - Math.abs(p.rating - want) / 14 -
        1.5 * recent(q => q.goal.type === p.goal.type, 2) - recent(q => q.kind === p.kind, 4) - 0.15 * used(p.goal.type) -
        recent(q => q.theme === theme, 6) - 0.1 * used(theme) -
        0.4 * p.shapes.reduce((sum, s) => sum + recent(q => q.shapes.includes(s), 5), 0) / p.hands.length
      if (best && value <= best.value) continue
      const isNear = q => q.set === p.set || q.game === p.game || bits(q.at.lo ^ p.at.lo) + bits(q.at.hi ^ p.at.hi) < 14
      if (!chosen.some(isNear)) best = { value, p, theme }
    }
    if (!best) throw new Error(`nothing rated near ${want}: search more seeds`)
    best.p.theme = best.theme
    chosen.push(best.p)
    for (const id of [best.theme, best.p.goal.type]) times[id] = used(id) + 1
  }
  chosen.sort((a, b) => a.rating - b.rating)
  const lines = chosen.map(p => [
    idOf(p), p.rating, p.theme, p.goal.type, p.goal.need, p.board, p.hands.map(hand => hand.join('.')).join('/'),
    p.f.answer.map(s => `${s.slot}${s.r}${s.c}`).join(''),
  ].join(' '))
  writeFileSync(new URL('../blocks/hooks/game/puzzle-data.js', import.meta.url),
    `// Made by dev/make-puzzles.mjs. A puzzle a line: id rating theme goal need board hands answer.
export const DATA = [\n${lines.map(line => `  '${line}',\n`).join('')}]\n`)
  console.log(all.length, 'found,', chosen.length, 'kept', times)
}

// Made from what the puzzle is, so it survives a new search. Never a plain number: `done` in a save keeps the order
// things were finished in, and number-like keys would jump the queue.
export const idOf = ({ board, hands, goal }) => {
  let hash = 0x811c9dc5
  for (const ch of JSON.stringify([board, hands, goal])) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193)
  return 'p' + (hash >>> 0).toString(36).slice(-5)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , what, ...rest] = process.argv
  if (what === 'find') find(Number(rest[0]), rest[1])
  if (what === 'pick') pick(rest[0])
}
