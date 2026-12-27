// node blocks/tests/game.test.mjs   (the long runs are shared out over worker threads)
import assert from 'node:assert/strict'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { WORLDS, answer, canPlace, finish, hint, levelAt, newGame, newSave, place, readSave, rewind, setDifficulty, undo } from '../hooks/game/index.js'
import { deal, dice, drift } from '../hooks/game/deal.js'
import { PUZZLES } from '../hooks/game/puzzles.js'
import { GEM, HOLE, ICE, N, SHAPES, canFitAnywhere, drop, emptyBoard, fits, linesOf, readBoard } from '../hooks/game/rules.js'
import { solve } from '../hooks/game/solver.js'

const mean = list => list.reduce((a, b) => a + b, 0) / list.length
const isFull = tone => linesOf(tone).some(line => line.length && line.every(i => tone[i] > 0))
const go = (game, { slot, r, c }) => place(game, slot, r, c).game
const free = game => ({ ...game, tools: game.tools && { undo: 9, hint: 9, rewind: 9 } })
const moves = game => game.hand.flatMap((piece, slot) => (piece ? Array.from({ length: N * N }, (_, i) => ({ slot, r: i >> 3, c: i & 7 })) : []))
  .filter(({ slot, r, c }) => canPlace(game, slot, r, c))

// ---- players

const byHint = game => hint(free(game)).step

// Judges one move at a time by how tidy the board looks after it. A careful one also sees whether the other pieces
// still fit somewhere. Neither knows whether an answer is left.
function byEye(game, roll, { noise, isCareful }) {
  let best = null
  for (const step of moves(game)) {
    const { shape, gems } = game.hand[step.slot]
    const { board, gems: got } = drop(game.board, shape, step.r, step.c, 1, gems)
    const at = (r, c) => r < 0 || c < 0 || r === N || c === N || board.tone[r * N + c] !== 0
    let value = noise * roll() + 10 * got
    for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) value -= (at(r, c) !== at(r - 1, c)) + (at(r, c) !== at(r, c - 1)) + 2 * (r < N && c < N && at(r, c))
    if (isCareful && game.hand.some((p, k) => p && k !== step.slot && !canFitAnywhere(board, p.shape))) value -= 50
    if (!best || value > best.value) best = { value, ...step }
  }
  return best
}
const GOOD = { noise: 2, isCareful: true }
const POOR = { noise: 20, isCareful: false }

// ---- the long runs

// Boards of every kind: any fill, shaped, iced, with gems, and nearly full ones with one gap a line.
function anyBoard(roll) {
  const rnd = n => Math.floor(roll() * n)
  const board = roll() < 0.4 ? readBoard(levelAt(1 + rnd(200)).board) : emptyBoard()
  const fill = roll()
  const ice = roll() < 0.4 ? roll() : 0
  board.tone.forEach((tone, i) => {
    if (tone === HOLE) return
    board.tone[i] = roll() < fill ? 1 + rnd(7) : 0
    board.mark[i] = !board.tone[i] ? 0 : roll() < ice ? ICE : roll() < 0.1 ? GEM : 0
  })
  while (isFull(board.tone)) {
    const line = linesOf(board.tone).find(cells => cells.length && cells.every(i => board.tone[i] > 0))
    const i = line[rnd(line.length)]
    board.tone[i] = board.mark[i] = 0
  }
  return board
}

const RUNS = {
  // Every hand has an answer: found by the solver, then played out by the plain rules.
  deals(seed) {
    const { roll } = dice(seed)
    const out = { hands: 0, answered: 0, lastResort: 0 }
    for (let n = 0; n < 2500; n++) {
      const count = Math.floor(roll() * 5)
      const { board, cells } = drift(anyBoard(roll), count, roll)
      assert.ok(cells.length <= count && !isFull(board.tone))
      const wish = roll()
      const last = [0, 0, 0].map(() => Math.floor(roll() * SHAPES.length))
      const { hand, heat } = deal(board, wish, roll, last)
      const steps = solve(board, hand)
      const end = steps?.reduce((b, s) => drop(b, hand[s.slot], s.r, s.c, 1).board, board)
      out.hands++
      out.answered += !!end && new Set(steps.map(s => s.slot)).size === 3
      assert.ok(heat >= 0 && heat <= 1)
      if (hand.join() === '0,0,0') out.lastResort++
      else {
        assert.notEqual([...hand].sort().join(), [...last].sort().join())
        assert.ok(new Set(hand).size > 1 && hand.filter(s => s === 0).length <= (wish < 0.5 ? 1 : 2))
      }
    }
    return out
  },

  // Following the hints wins the level.
  level(n) {
    const out = { n, hands: [] }
    for (let seed = 1; seed <= 4; seed++) {
      let game = newGame({ mode: 'journey', level: n }, seed * 101)
      while (game.status === 'play' && game.hands < 60) game = go(game, byHint(game))
      out.hands.push(game.status === 'won' ? game.hands : null)
    }
    return out
  },

  // Endless with the wish held still: how hot the hands are. Played by the hints, so that every game is as long.
  heat(wish) {
    const heats = []
    for (let seed = 0; seed < 8; seed++) {
      let game = newGame({ mode: 'endless', difficulty: wish }, seed)
      while (game.hands < 60) {
        if (!game.past.length) heats.push(game.heat)
        game = setDifficulty(go(game, byHint(game)), wish)
      }
    }
    return { wish, heat: mean(heats), low: Math.min(...heats), high: Math.max(...heats) }
  },

  // Endless as it is: how many hands a player lasts.
  player({ who, difficulty, seed }) {
    const { roll } = dice(seed)
    let game = newGame({ mode: 'endless', difficulty }, seed)
    while (game.status === 'play' && game.hands < 300) game = go(game, who === 'hints' ? byHint(game) : byEye(game, roll, who === 'good' ? GOOD : POOR))
    return { who, difficulty, hands: game.hands, score: game.score }
  },
}

if (!isMainThread) {
  parentPort.on('message', ([run, arg]) => parentPort.postMessage(RUNS[run](arg)))
} else {
  const slowest = shortRuns()
  await longRuns()
  console.log(slowest)
  process.exit()
}

async function longRuns() {
  const range = (n, f) => Array.from({ length: n }, (_, k) => f(k))
  const jobs = [
    ...range(16, k => ['deals', k * 7 + 1]),
    ...range(120, k => ['level', k + 1]),
    ...[0, 0.25, 0.5, 0.75, 1].map(wish => ['heat', wish]),
    ...['good', 'poor', 'hints'].flatMap(who => [0, 0.5, 1].flatMap(difficulty => range(who === 'hints' ? 2 : 30, seed => ['player', { who, difficulty, seed }]))),
  ]
  const done = { deals: [], level: [], heat: [], player: [] }
  await Promise.all(range(Math.max(2, availableParallelism() - 4), () => new Promise((ok, fail) => {
    const worker = new Worker(new URL(import.meta.url))
    let job
    const next = () => ((job = jobs.shift()) ? worker.postMessage(job) : ok(worker.terminate()))
    worker.on('message', result => { done[job[0]].push(result); next() })
    worker.on('error', fail)
    next()
  })))

  const [hands, answered, lastResort] = ['hands', 'answered', 'lastResort'].map(key => done.deals.reduce((sum, d) => sum + d[key], 0))
  assert.equal(answered, hands)
  console.log(`${answered} of ${hands} hands proven to have an answer (${lastResort} of them the last resort)`)

  const lost = done.level.filter(l => l.hands.includes(null)).map(l => l.n)
  assert.deepEqual(lost, [], 'levels the hints did not win')
  console.log(`levels 1 to ${done.level.length} won in every game, in ${mean(done.level.flatMap(l => l.hands)).toFixed(1)} hands on average`)

  const heats = done.heat.sort((a, b) => a.wish - b.wish)
  heats.slice(1).forEach((h, k) => assert.ok(h.heat > heats[k].heat + 0.05, 'heat rises with the wish'))
  assert.ok(heats[0].heat < 0.1 && heats.at(-1).high > 0.95 && heats.at(-1).low < 0.2)
  console.log(`average heat by wish: ${heats.map(h => `${h.wish} → ${h.heat.toFixed(2)}`).join(', ')}`)

  const lasts = (who, difficulty) => mean(done.player.filter(p => p.who === who && p.difficulty === difficulty).map(p => p.hands))
  for (const who of ['good', 'poor', 'hints']) console.log(`${who}: hands lasted at difficulty 0, 0.5, 1: ${[0, 0.5, 1].map(d => Math.round(lasts(who, d))).join(', ')}`)
  assert.ok(lasts('good', 0) > lasts('good', 0.5) && lasts('good', 0.5) > lasts('good', 1))
  assert.ok([0, 0.5, 1].every(d => lasts('good', d) > lasts('poor', d) && lasts('hints', d) === 300))
}

function shortRuns() {
  const { roll } = dice(42)
  const any = list => list[Math.floor(roll() * list.length)]

  // Scoring: cells, 100, 300, 600 for lines at once, times the streak, and a bonus for an empty board.
  {
    const base = newGame({ mode: 'endless', difficulty: 0 }, 1)
    const piece = { shape: 9, tone: 1, gems: [] } // two by two
    const at = (text, streak = 0, hand = [piece, piece, null]) => {
      const game = { ...base, board: readBoard(text), hand, streak, score: 0 }
      return { ...game, start: { ...base.start, board: game.board, hand, streak } }
    }
    const two = '111111../111111../......../......../......../......../......../.......'
    const won = place(at(`${two}1`), 0, 0, 6)
    assert.deepEqual([won.events.points, won.events.streak, won.events.rows, won.events.isBoardEmpty], [304, 1, [0, 1], false])
    assert.equal(place(at(`${two}1`, 2), 0, 0, 6).events.points, 904)
    assert.equal(place(at(`${two}.`), 0, 0, 6).events.points, 804)
    // A whole hand without a clear ends the streak, and nothing else does.
    assert.equal(place(at(`${two}1`, 2), 0, 3, 0).game.streak, 2)
    const cold = place(at(`${two}1`, 2, [piece, null, null]), 0, 3, 0)
    assert.deepEqual([cold.game.streak, cold.events.isDealt, cold.game.hands], [0, true, 2])
  }

  // Undo and rewind bring back exactly what was, also over clears; a use is spent, and a hint keeps an answer.
  let clears = 0
  let dead = 0
  for (let seed = 0; seed < 30; seed++) {
    let game = newGame(seed % 2 ? { mode: 'endless', difficulty: 0.6 } : { mode: 'journey', level: 1 + seed * 4 }, seed)
    const state = ({ tools, isHelped, ...rest }) => rest
    let dealt = game
    while (game.status === 'play' && game.hands < 12) {
      const { slot, r, c } = roll() < 0.4 ? any(moves(game)) : byEye(game, roll, GOOD) // some wild moves, for dead ends
      const { game: next, events } = place(game, slot, r, c)
      if (events.isDealt) dealt = next
      else if (next.status !== 'won') {
        clears += events.cleared.length > 0
        assert.deepEqual(state(undo(next)), state(game))
        assert.deepEqual(state(rewind(next)), state(dealt))
        assert.deepEqual([undo(next).tools.undo, rewind(next).tools.rewind, undo(next).isHelped], [2, 0, false])
        const { step, game: helped } = hint(next)
        if (step) {
          assert.ok(solve(drop(next.board, next.hand[step.slot].shape, step.r, step.c, 1).board, next.hand.map((p, k) => (p && k !== step.slot ? p.shape : null))))
          assert.deepEqual([helped.tools.hint, helped.isHelped], [2, true])
        } else {
          dead++
          assert.equal(helped, next) // nothing found, nothing spent
          assert.equal(solve(next.board, next.hand.map(p => p && p.shape)), null)
        }
      }
      const { game: fresh, steps } = answer(next)
      assert.deepEqual(state(fresh), state(dealt))
      const end = steps.reduce((g, s) => (g.status === 'play' ? go(g, s) : g), fresh)
      assert.ok(end.status === 'won' || end.hands === fresh.hands + 1)
      game = next
    }
    const spent = { ...game, tools: { undo: 0, hint: 0, rewind: 0 } }
    assert.deepEqual([undo(spent), rewind(spent), hint(spent).game, hint(spent).step], [spent, spent, spent, null])
  }
  assert.ok(clears > 30 && dead > 10, `${clears} clears, ${dead} dead ends`)

  // Puzzles: the tools work on the whole puzzle, and an answer is one that meets the goal.
  const found = [] // hands in the puzzles where one led to a win
  for (const puzzle of PUZZLES) {
    const start = newGame({ mode: 'puzzle', puzzle }, 3)
    let game = start
    for (const step of puzzle.answer) { // the hints follow the stored answer to a win
      const { step: next, game: helped } = hint(game)
      assert.deepEqual(next, step)
      assert.ok(helped.isHelped)
      const before = game
      game = go(game, step)
      if (game.status === 'won') break
      assert.deepEqual(undo(game), { ...before, isHelped: true }) // also back into the hand before
      assert.deepEqual(rewind(game), { ...start, isHelped: true })
    }
    assert.equal(game.status, 'won')
    assert.deepEqual([undo(game), rewind(game)], [game, game])
    // From a first move of their own: a hint leads to a win, or says there is none.
    let own = go(start, any(moves(start).filter(step => JSON.stringify(step) !== JSON.stringify(puzzle.answer[0]))))
    assert.deepEqual(answer(own), { game: start, steps: puzzle.answer })
    if (own.status !== 'play' || !hint(own).step) continue
    while (own.status === 'play') own = go(own, hint(own).step)
    assert.equal(own.status, 'won')
    found.push(puzzle.hands.length)
  }
  assert.ok(found.length > 5 && found.some(hands => hands > 1), `ways found: ${found}`)

  // Levels: a saw of difficulty, boards by the rules, a tip where a world begins.
  assert.equal(levelAt(5), levelAt(5))
  for (let n = 1; n <= 300; n++) {
    const { board, goal, par, tip, world, difficulty, name } = levelAt(n)
    const { tone } = readBoard(board)
    const cells = [...Array(2 * N).keys()].map(l => tone.filter((t, i) => t !== HOLE && (l < N ? i >> 3 : (i & 7) + N) === l).length)
    assert.ok(cells.every(count => count === 0 || count >= 3) && !isFull(tone), `level ${n} board`)
    assert.ok(name && goal.need > 0 && par[0] < par[1] && difficulty >= 0 && difficulty <= 1, `level ${n}`)
    assert.equal(tip !== null, n === WORLDS[world].from)
    if (n > 1 && (n - 1) % 10 === 0) assert.ok(difficulty < levelAt(n - 1).difficulty)
    else if (n > 1) assert.ok(difficulty > levelAt(n - 1).difficulty)
  }

  // Finishing: stars and the next level, the best score, and a rating that moves once a puzzle.
  {
    const won = { ...newGame({ mode: 'journey', level: 3 }, 1), status: 'won' }
    const [three, two] = levelAt(3).par
    const stars = change => finish(newSave(), { ...won, ...change }).gain.stars
    assert.deepEqual([stars({ hands: three }), stars({ hands: two }), stars({ hands: two + 1 }), stars({ hands: 1, isHelped: true })], [3, 2, 1, 2])
    const { save } = finish({ ...newSave(), games: { endless: null, journey: won, puzzle: null } }, won)
    assert.deepEqual([save.journey, save.games.journey], [{ open: 4, stars: { 3: 3 } }, null])
    assert.deepEqual(finish(save, { ...won, hands: 99 }).save.journey, save.journey)
    assert.deepEqual(finish(save, { ...won, status: 'lost' }).save.journey, save.journey)
    const over = finish(save, { ...newGame({ mode: 'endless', difficulty: 0 }, 1), status: 'lost', score: 70 })
    assert.deepEqual([over.save.endless.best, over.gain.isBest, finish(over.save, { mode: 'endless', score: 60 }).save.endless.best], [70, true, 70])
    const game = newGame({ mode: 'puzzle', puzzle: PUZZLES[9] }, 1)
    const id = PUZZLES[9].id
    const end = (from, status, isHelped = false) => finish(from, { ...game, status, isHelped })
    const clean = end(newSave(), 'won')
    assert.deepEqual([clean.save.puzzles.done[id], clean.save.puzzles.streak, clean.gain.ratingTo > 800], ['clean', 1, true])
    assert.deepEqual(end(clean.save, 'lost').save.puzzles, clean.save.puzzles)
    const missed = end(newSave(), 'lost')
    assert.deepEqual([missed.save.puzzles.done[id], missed.gain.ratingTo < 800], ['missed', true])
    const later = end(missed.save, 'won', true)
    assert.deepEqual([later.save.puzzles.done[id], later.gain.ratingTo], ['helped', missed.gain.ratingTo])
    assert.equal(end(newSave(), 'won', true).save.puzzles.rating, 800)
    const other = finish(missed.save, { ...game, puzzle: PUZZLES[3].id, status: 'won' })
    assert.deepEqual(Object.keys(end(other.save, 'won').save.puzzles.done), [PUZZLES[3].id, id]) // the last one played is last
  }

  // Saves: a real one comes back the same, junk is repaired, a broken game is dropped, and nothing throws.
  {
    const partWay = (what, seed, count) => {
      let game = newGame(what, seed)
      for (let k = 0; k < count; k++) game = go(game, byHint(game))
      return game
    }
    const save = {
      ...newSave(),
      journey: { open: 61, stars: Object.fromEntries(Array.from({ length: 60 }, (_, k) => [k + 1, 1 + k % 3])) },
      puzzles: { rating: 1234, done: Object.fromEntries(PUZZLES.map(p => [p.id, 'missed'])), streak: 3, best: 9 },
      games: {
        endless: partWay({ mode: 'endless', difficulty: 0.9 }, 3, 50), journey: partWay({ mode: 'journey', level: 45 }, 4, 2),
        puzzle: partWay({ mode: 'puzzle', puzzle: PUZZLES.findLast(p => p.hands.length > 1) }, 5, 4),
      },
      seen: { ice: true },
      keys: { up: 'i', left: 'j', down: 'k', right: 'l', swap: 'space', place: ';' },
    }
    const text = JSON.stringify(save)
    assert.ok(text.length < 20000, `${text.length} characters`)
    assert.deepEqual(readSave(JSON.parse(text)), save)
    const junk = [undefined, null, 0, -1, 1.5, NaN, 1e99, '', 'x', true, [], {}, [1], { v: 9 }, Array(64).fill(1), Array(64).fill(-1), { shape: 99 }]
    for (const value of junk) assert.deepEqual(readSave(value), newSave())
    for (const keys of [{ up: 'q' }, { up: 'tab' }, { up: 'shift' }, { up: 'W' }, { up: '' }, { toString: 'x' }]) assert.deepEqual(readSave({ keys }), newSave())
    let dropped = 0
    for (let t = 0; t < 3000; t++) {
      const bad = JSON.parse(text)
      let at = bad
      for (;;) { // walk to a random place and spoil it
        const key = any(Object.keys(at))
        if (at[key] && typeof at[key] === 'object' && Object.keys(at[key]).length && roll() < 0.85) at = at[key]
        else {
          at[key] = any(junk)
          break
        }
      }
      const read = readSave(bad)
      assert.deepEqual(readSave(JSON.parse(JSON.stringify(read))), read)
      for (const game of Object.values(read.games)) {
        if (!game) dropped++
        else if (t % 20 === 0) assert.ok(moves(game).length && answer(game).steps.length)
      }
    }
    assert.ok(dropped > 100)
  }

  // Time to deal, on boards from play and in the levels that plan their hands; and to look for a way out of a puzzle.
  const times = { deal: [], hint: [] }
  const timed = (list, run) => {
    const from = performance.now()
    const out = run()
    list.push(performance.now() - from)
    return out
  }
  for (const what of [{ mode: 'endless', difficulty: 0.2 }, { mode: 'endless', difficulty: 1 }, ...[5, 25, 34, 45, 56, 60].map(level => ({ mode: 'journey', level }))]) {
    for (let seed = 0; seed < 12; seed++) {
      let game = newGame(what, seed)
      while (game.status === 'play' && game.hands < 25) {
        const step = byEye(game, roll, GOOD)
        const isLast = game.hand.filter(Boolean).length === 1
        game = isLast ? timed(times.deal, () => go(game, step)) : go(game, step)
      }
    }
  }
  for (const puzzle of PUZZLES) {
    const start = newGame({ mode: 'puzzle', puzzle }, 3)
    const own = go(start, any(moves(start)))
    timed(times.hint, () => hint(own))
  }
  const slow = Object.fromEntries(Object.entries(times).map(([name, list]) => [name, { mean: mean(list), most: Math.max(...list) }]))
  assert.ok(slow.deal.mean < 40 && slow.deal.most < 120, `deal ${slow.deal.mean} ms, at most ${slow.deal.most}`)
  return `deal: ${slow.deal.mean.toFixed(1)} ms on average, ${slow.deal.most.toFixed(0)} ms at most (${times.deal.length} hands); puzzle hint: ${slow.hint.mean.toFixed(1)} ms, ${slow.hint.most.toFixed(0)} ms at most`
}
