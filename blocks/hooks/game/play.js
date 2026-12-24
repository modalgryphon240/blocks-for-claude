// One game: placing, scoring, the next hand, and the tools.
import { HOLE, N, SHAPES, canFitAnywhere, drop, emptyBoard, fits, readBoard } from './rules.js'
import { PLACES, pack, settle, solve } from './solver.js'
import { deal, dice, drift, sweep } from './deal.js'
import { levelAt } from './levels.js'
import { PUZZLES } from './puzzles.js'

const TOP_STREAK = 8 // a longer streak pays no more
const SWEEP = 500 // points for emptying the board
const WAVE = [0, 0.1, -0.1, 0.15, -0.15] // hands breathe around the wish, so a hard one is followed by an easier one

const clamp = x => Math.max(0, Math.min(1, x))
const shapes = hand => hand.map(piece => piece && piece.shape)
const blocks = board => board.tone.reduce((n, t) => n + (t > 0), 0)

// What placing changes. `start` holds these as they were when the hand was dealt; in a puzzle, when it began.
const keep = ({ board, hand, next, score, streak, isWarm, lines, gems, hands, moves, goal }) =>
  ({ board, hand, next, score, streak, isWarm, lines, gems, hands, moves, goal })

export function newGame({ mode, difficulty = 0, level = null, puzzle = null }, seed) {
  const made = level && levelAt(level)
  const board = made || puzzle ? readBoard((made || puzzle).board) : emptyBoard()
  const goal = made?.goal ?? puzzle?.goal ?? null
  const { roll } = dice(seed)
  const [hand = [], ...next] = puzzle ? puzzle.hands.map(ids => paint(ids, roll)) : []
  const need = goal && ({ clear: blocks(board), place: puzzle?.hands.flat().length }[goal.type] ?? goal.need)
  const game = {
    v: 1, mode, level, puzzle: puzzle?.id ?? null, rng: seed, board, hand, next, start: null, past: [],
    tools: puzzle ? null : { undo: 3, hint: 3, rewind: 1 },
    score: 0, streak: 0, isWarm: false, lines: 0, gems: 0, hands: 1, moves: 0, // hands counts the one in play
    goal: goal && { type: goal.type, need, have: 0 },
    heat: 0, wish: made?.difficulty ?? difficulty, status: 'play', isHelped: false,
  }
  return puzzle ? { ...game, heat: heatOfPuzzle(puzzle), start: keep(game) } : dealt(game).game
}

// Where a puzzle stands between the easiest and the hardest.
const heatOfPuzzle = ({ rating }) => clamp((rating - PUZZLES[0].rating + 50) / (PUZZLES.at(-1).rating - PUZZLES[0].rating + 100))

// Three shapes become three pieces, each its own colour.
function paint(ids, roll, gemRate = 0) {
  const tones = [1, 2, 3, 4, 5, 6, 7]
  return ids.map(shape => ({
    shape, tone: tones.splice(Math.floor(roll() * tones.length), 1)[0],
    gems: roll() < gemRate ? [Math.floor(roll() * SHAPES[shape].size)] : [],
  }))
}

// How many blocks drift in: in a level what it says, in Endless enough that a hard game never gets an open board.
const driftOf = (game, level) => (game.moves === 0 ? 0 : level ? level.drift : Math.max(0, Math.min(4, Math.ceil((60 * (game.wish - 0.4) - blocks(game.board)) / 4))))

function dealt(game) {
  const { roll, state } = dice(game.rng)
  const level = game.level && levelAt(game.level)
  const { board, cells } = drift(game.board, driftOf(game, level), roll)
  const wish = clamp(game.wish + WAVE[game.hands % WAVE.length])
  const last = game.start ? shapes(game.start.hand) : []
  const isClear = game.goal?.type === 'clear'
  const way = isClear ? sweep(board, wish, roll, last) : []
  const aim = isClear ? (way.length ? wish : 0) : wish * Math.min(1, blocks(board) / 20) // an open board is never hard
  const { hand, heat } = deal(board, aim, roll, last, way.map(([shape]) => shape))
  const seats = [0, 1, 2].map(k => [roll(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k) // so the order gives nothing away
  const next = {
    ...game, board, heat: isClear ? Math.max(heat, wish) : heat, // to empty a board takes more than finding room
    hand: paint(seats.map(k => hand[k]), roll, level?.gemRate), past: [], rng: state(),
  }
  const isHeld = way.every(([shape], k) => shape === hand[k]) // not when the last resort was dealt instead
  const steps = isHeld ? way.map(([shape, lo, hi], k) => stepOf(seats.indexOf(k), shape, lo, hi)) : []
  const after = steps.reduce((g, s) => put(g, s.slot, s.r, s.c).game, next)
  const isSound = after.status === 'won' || solve(after.board, shapes(after.hand)) // a spare piece must still fit
  return { game: { ...next, start: { ...keep(next), way: isSound ? steps : [] } }, drifted: cells }
}

// A placement given as masks, as a step.
function stepOf(slot, shape, lo, hi) {
  const places = PLACES[shape]
  let k = 0
  while (places[k] !== lo || places[k + 1] !== hi) k += 3
  return { slot, r: places[k + 2] >> 3, c: places[k + 2] & 7 }
}

export const canPlace = (game, slot, r, c) =>
  game.status === 'play' && !!game.hand[slot] && fits(game.board, game.hand[slot].shape, r, c)

const HAVE = {
  lines: g => g.lines,
  gems: g => g.gems,
  score: g => g.score,
  place: g => g.moves,
  clear: g => g.goal.need - blocks(g.board),
}

// The goal, with how much of it is done.
export const progress = game => game.goal && { ...game.goal, have: Math.max(0, Math.min(game.goal.need, HAVE[game.goal.type](game))) }

// One placement, and in a puzzle the hand after it. Dealing is left to `place`.
export function put(game, slot, r, c) {
  const piece = game.hand[slot]
  const { board, ...did } = drop(game.board, piece.shape, r, c, piece.tone, piece.gems)
  const lines = did.rows.length + did.cols.length
  const isWarm = game.isWarm || lines > 0
  const hand = game.hand.map((p, k) => (k === slot ? null : p))
  const isSpent = !hand.some(Boolean)
  const streak = isSpent && !isWarm ? 0 : game.streak + (lines > 0)
  const isBoardEmpty = lines > 0 && blocks(board) === 0
  const points = SHAPES[piece.shape].size + 50 * lines * (lines + 1) * Math.min(streak, TOP_STREAK) + (isBoardEmpty ? SWEEP : 0)
  const isDealt = isSpent && game.next.length > 0
  const next = {
    ...game, board, streak, hand, isWarm,
    score: game.score + points, lines: game.lines + lines, gems: game.gems + did.gems, moves: game.moves + 1,
    past: [...game.past, { slot, r, c }],
  }
  if (isSpent) next.isWarm = false
  next.goal = progress(next)
  if (next.goal && next.goal.have === next.goal.need) next.status = 'won'
  else {
    if (isDealt) Object.assign(next, { hand: game.next[0], next: game.next.slice(1), hands: game.hands + 1 })
    const isStuck = !next.hand.some(p => p && canFitAnywhere(board, p.shape))
    if (isStuck && (game.mode === 'puzzle' || !isSpent)) next.status = 'lost'
  }
  return { game: next, events: { slot, piece, r, c, ...did, points, streak, isBoardEmpty, drift: [], isDealt, status: next.status } }
}

export function place(game, slot, r, c) {
  if (!canPlace(game, slot, r, c)) throw new Error(`cannot place ${slot} at ${r},${c}`)
  const did = put(game, slot, r, c)
  const after = did.game
  if (after.status !== 'play' || after.hand.some(Boolean)) return did
  const wish = game.mode === 'endless' ? 1 - (1 - game.wish) * 0.99 ** (1 + (after.score - game.start.score) / 1000) : game.wish
  const { game: next, drifted } = dealt({ ...after, wish, hands: game.hands + 1 })
  return { game: next, events: { ...did.events, drift: drifted, isDealt: true } }
}

// ---- the tools

const replay = (game, steps) =>
  steps.reduce((g, s) => put(g, s.slot, s.r, s.c).game, { ...game, ...keep(game.start), past: [], status: 'play' })

const canUse = (game, tool) => game.status !== 'won' && (!game.tools || game.tools[tool] > 0)

// In a puzzle there is no limit, but any help shows. Elsewhere only a hint does.
const use = (game, tool) => (game.tools
  ? { ...game, tools: { ...game.tools, [tool]: game.tools[tool] - 1 }, isHelped: game.isHelped || tool === 'hint' }
  : { ...game, isHelped: true })

export const undo = game => (game.past.length && canUse(game, 'undo') ? use(replay(game, game.past.slice(0, -1)), 'undo') : game)
export const rewind = game => (game.past.length && canUse(game, 'rewind') ? use(replay(game, []), 'rewind') : game)

export function hint(game) {
  const find = game.mode === 'puzzle' ? search : plan
  const step = canUse(game, 'hint') ? ahead(game)[0] ?? find(game)[0] : null
  return step ? { game: use(game, 'hint'), step } : { game, step: null }
}

export function answer(game) {
  const steps = known(game)
  return { game: replay(game, []), steps: steps.concat(plan(replay(game, steps))) }
}

export const setDifficulty = (game, wish) => ({ ...game, wish: clamp(wish) })

// ---- finding good moves

// How rough a board is: neighbours of which only one is filled. Walls and holes count as filled.
function edges({ tone }) {
  const isFull = (r, c) => r < 0 || c < 0 || r === N || c === N || tone[r * N + c] !== 0
  let n = 0
  for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) {
    n += (isFull(r, c) !== isFull(r - 1, c)) + (isFull(r, c) !== isFull(r, c - 1))
  }
  return n
}

const worth = game => (game.status === 'won' ? 1e6 : game.score / 100 + 10 * game.gems - edges(game.board) - 2 * blocks(game.board))

// A good way to play out the hand: [] when it has no answer. Keeps the best few boards after each piece, and only
// those that `solve` can still finish.
function plan(game) {
  let best = [{ game, steps: [] }]
  while (best[0]?.game.status === 'play' && best[0].game.hand.some(Boolean)) {
    const all = best.flatMap(({ game: g, steps }) => shapes(g.hand).flatMap((shape, slot, ids) => {
      if (shape === null || ids.indexOf(shape) < slot) return []
      const out = []
      for (let k = 2; k < PLACES[shape].length; k += 3) {
        const step = { slot, r: PLACES[shape][k] >> 3, c: PLACES[shape][k] & 7 }
        if (!fits(g.board, shape, step.r, step.c)) continue
        const after = put(g, slot, step.r, step.c).game
        out.push({ game: after, steps: [...steps, step], worth: worth(after) })
      }
      return out
    })).sort((a, b) => b.worth - a.worth)
    best = []
    const seen = new Set()
    for (const one of all) {
      const key = one.game.board.tone.map(t => +(t > 0)).join('') + shapes(one.game.hand)
      if (seen.has(key)) continue
      seen.add(key)
      if (one.game.status === 'won' || solve(one.game.board, shapes(one.game.hand))) best.push(one)
      if (best.length === 16) break
    }
  }
  return best[0]?.steps ?? []
}

// Steps that lead to the goal: a puzzle's own answer, or the way to empty the board that a hand was dealt for.
const known = game => (game.mode === 'puzzle' ? PUZZLES.find(p => p.id === game.puzzle).answer : game.start.way)

// What is left of them, as long as the board still looks the way they make it look.
function ahead(game) {
  const steps = known(game)
  const looks = g => JSON.stringify([g.board.tone.map(t => t > 0), shapes(g.hand)])
  return looks(replay(game, steps.slice(0, game.past.length))) === looks(game) ? steps.slice(game.past.length) : []
}

const BUDGET = 400000 // placements tried, about 100 ms

// Depth first through every hand still to come. [] when there is no way, or none was found in time.
function search({ board, hand, next, goal }) {
  const p = pack(board)
  const bare = pack({ ...board, tone: board.tone.map(t => (t === HOLE ? HOLE : 0)) })
  const hands = [hand, ...next].map(shapes)
  const seen = new Set()
  let tried = 0
  function go(lo, hi, iceLo, iceHi, h, ids, need) {
    if (ids.every(s => s === null)) {
      if (h + 1 === hands.length) return goal.type === 'place' ? [] : null
      return go(lo, hi, iceLo, iceHi, h + 1, hands[h + 1], need)
    }
    const key = [lo, hi, iceLo, iceHi, h, ids, need].join()
    if (seen.has(key)) return null
    seen.add(key)
    for (let slot = 0; slot < ids.length; slot++) {
      if (ids[slot] === null || ids.indexOf(ids[slot]) < slot) continue
      const places = PLACES[ids[slot]]
      const rest = ids.with(slot, null)
      for (let k = 0; k < places.length; k += 3) {
        if (lo & places[k] || hi & places[k + 1]) continue
        if (tried++ > BUDGET) return null
        const a = lo | places[k]
        const b = hi | places[k + 1]
        const cut = goal.type === 'lines' ? p.lineLo.filter((line, l) => (a & line) === line && (b & p.lineHi[l]) === p.lineHi[l]).length : 0
        const to = settle(p, a, b, iceLo, iceHi)
        const isMet = goal.type === 'lines' ? need <= cut : goal.type === 'clear' && to[0] === bare.lo && to[1] === bare.hi
        const steps = isMet ? [] : go(...to, h, rest, need - cut)
        if (steps) return [{ slot, r: places[k + 2] >> 3, c: places[k + 2] & 7 }, ...steps]
      }
    }
    return null
  }
  return go(p.lo, p.hi, p.iceLo, p.iceHi, 0, hands[0], goal.need - goal.have) ?? []
}
