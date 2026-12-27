// What is kept between sittings: reading it back, and what a finished game changes in it.
import { HOLE, N, SHAPES, emptyBoard, linesOf, readBoard } from './rules.js'
import { solve } from './solver.js'
import { levelAt } from './levels.js'
import { canPlace, progress, newGame, put } from './play.js'
import { PUZZLES, rate } from './puzzles.js'

export const newSave = () => ({
  v: 1,
  journey: { open: 1, stars: {} },
  puzzles: { rating: 800, done: {}, streak: 0, best: 0 },
  endless: { best: 0, difficulty: 0.2 },
  games: { endless: null, journey: null, puzzle: null },
  seen: {},
  keys: { up: 'w', left: 'a', down: 's', right: 'd', swap: 'e', place: 'q' },
})

// ---- reading: a person can edit the file, so every value is checked

const RANKS = ['missed', 'helped', 'clean']
const MOST = 1e12
const obj = x => (x && typeof x === 'object' ? x : {})
const isWhole = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi
const whole = (x, lo, hi, other) => (isWhole(x, lo, hi) ? x : other)
const share = (x, other) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : other)
const only = (x, isGood) => Object.fromEntries(Object.entries(obj(x)).filter(([key, value]) => isGood(key, value)))

export function readSave(raw) {
  const { journey, puzzles, endless, games, seen, keys } = obj(raw)
  const blank = newSave()
  const stars = only(obj(journey).stars, (n, s) => /^[1-9]\d{0,3}$/.test(n) && isWhole(s, 1, 3))
  const streak = whole(obj(puzzles).streak, 0, MOST, 0)
  return {
    v: 1,
    journey: { open: Object.keys(stars).reduce((open, n) => Math.max(open, Number(n) + 1), whole(obj(journey).open, 1, 10000, 1)), stars },
    puzzles: {
      rating: whole(obj(puzzles).rating, 400, 2800, blank.puzzles.rating),
      done: only(obj(puzzles).done, (id, how) => RANKS.includes(how) && PUZZLES.some(p => p.id === id)),
      streak, best: Math.max(streak, whole(obj(puzzles).best, 0, MOST, 0)),
    },
    endless: { best: whole(obj(endless).best, 0, MOST, 0), difficulty: share(obj(endless).difficulty, blank.endless.difficulty) },
    games: Object.fromEntries(Object.keys(blank.games).map(mode => [mode, readGame(obj(games)[mode], mode)])),
    seen: only(seen, (_, value) => value === true),
    keys: readKeys(keys, blank.keys),
  }
}

// A key that can be given a job: a character, in small letters, or one of these. Tab goes to the next button and Escape to the prompt.
export const isKey = key => typeof key === 'string' && key === key.toLowerCase() &&
  /^(\S|up|down|left|right|space|return|backspace|delete|home|end|pageup|pagedown)$/u.test(key)

// Each job has one key of its own, or all go back to the usual ones.
function readKeys(raw, usual) {
  const keys = { ...usual, ...only(raw, (job, key) => Object.hasOwn(usual, job) && isKey(key)) }
  return new Set(Object.values(keys)).size === Object.keys(usual).length ? keys : usual
}

// A game left part way is played again from where its hand began. null when anything about it is wrong.
function readGame(raw, mode) {
  const { level, puzzle, rng, past, tools, isHelped, heat, wish, start } = obj(raw)
  const seed = whole(rng, 0, 2 ** 32 - 1, 0)
  let game
  if (mode === 'puzzle') {
    const made = PUZZLES.find(p => p.id === puzzle)
    if (!made) return null
    game = newGame({ mode, puzzle: made }, seed)
  } else {
    if (mode === 'journey' && !isWhole(level, 1, 10000)) return null
    const fresh = newGame({ mode, level: mode === 'journey' ? level : null, difficulty: share(wish, 0) }, seed)
    const begun = readStart(obj(start), mode === 'journey' ? readBoard(levelAt(level).board) : emptyBoard())
    if (!begun) return null
    const left = Object.fromEntries(Object.entries(fresh.tools).map(([tool, most]) => [tool, whole(obj(tools)[tool], 0, most, 0)]))
    game = { ...fresh, ...begun, rng: seed, tools: left, heat: share(heat, 0) }
    game.goal = progress(game)
    game.start = { ...begun, next: [], goal: game.goal, way: follow(game, obj(start).way) ? start.way : [] }
  }
  game = follow(game, past)
  return game?.status === 'play' && game.hand.some(Boolean) ? { ...game, isHelped: isHelped === true } : null
}

// The game after these steps, or null when one of them cannot be played.
const follow = (game, steps) => (Array.isArray(steps) ? steps : [null]).reduce((g, step) => {
  const { slot, r, c } = obj(step)
  return g && [slot, r, c].every(x => isWhole(x, 0, N - 1)) && canPlace(g, slot, r, c) ? put(g, slot, r, c).game : null
}, game)

// How things stood when a hand was dealt, or null: a board of this shape without a full line, and a hand with an answer.
function readStart({ board, hand, isWarm, ...counts }, { tone: shape }) {
  const { tone, mark } = obj(board)
  const isList = (list, size, isGood) => Array.isArray(list) && list.length === size && list.every(isGood)
  const isPiece = piece => isWhole(obj(piece).shape, 0, SHAPES.length - 1) && isWhole(piece.tone, 1, 7) &&
    Array.isArray(piece.gems) && piece.gems.every(at => isWhole(at, 0, SHAPES[piece.shape].size - 1))
  const names = ['score', 'streak', 'lines', 'gems', 'hands', 'moves']
  if (!isList(tone, N * N, (t, i) => isWhole(t, HOLE, 7) && (t === HOLE) === (shape[i] === HOLE)) || !isList(mark, N * N, m => isWhole(m, 0, 2))) return null
  if (linesOf(tone).some(line => line.length && line.every(i => tone[i] > 0))) return null
  if (!isList(hand, 3, isPiece) || !names.every(name => isWhole(counts[name], 0, MOST))) return null
  const clean = { tone, mark: mark.map((m, i) => (tone[i] > 0 ? m : 0)) }
  if (!solve(clean, hand.map(piece => piece.shape))) return null
  return { board: clean, hand, isWarm: false, ...Object.fromEntries(names.map(name => [name, counts[name]])) }
}

// ---- finishing

export function finish(save, game) {
  const { journey, puzzles, endless } = save
  const out = { ...save, games: { ...save.games, [game.mode]: null } }
  const gain = { stars: 0, ratingFrom: puzzles.rating, ratingTo: puzzles.rating, isBest: false }
  if (game.mode === 'endless') {
    gain.isBest = game.score > endless.best
    out.endless = { ...endless, best: Math.max(endless.best, game.score) }
  } else if (game.mode === 'journey' && game.status === 'won') {
    const { par } = levelAt(game.level)
    const was = journey.stars[game.level] ?? 0
    gain.stars = game.hands > par[1] ? 1 : game.hands > par[0] || game.isHelped ? 2 : 3
    gain.isBest = gain.stars > was
    out.journey = { open: Math.max(journey.open, game.level + 1), stars: { ...journey.stars, [game.level]: Math.max(was, gain.stars) } }
  } else if (game.mode === 'puzzle' && game.status !== 'play') {
    const { [game.puzzle]: was, ...done } = puzzles.done // the one just played goes last, so it is not picked next
    const how = game.status === 'lost' ? 'missed' : game.isHelped ? 'helped' : 'clean'
    let { streak } = puzzles
    if (!was && how !== 'helped') { // the first try counts, once, and only without help
      gain.ratingTo = rate(puzzles.rating, PUZZLES.find(p => p.id === game.puzzle).rating, how === 'clean')
      streak = how === 'clean' ? streak + 1 : 0
    }
    const best = RANKS[Math.max(RANKS.indexOf(was), RANKS.indexOf(how))]
    out.puzzles = { rating: gain.ratingTo, done: { ...done, [game.puzzle]: best }, streak, best: Math.max(puzzles.best, streak) }
  }
  return { save: out, gain }
}
