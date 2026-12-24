// node blocks/tests/puzzles.test.mjs
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { CHAPTERS, PUZZLES, THEMES, pickPuzzle, rate, taskOf } from '../hooks/game/puzzles.js'
import { drop, linesOf, readBoard } from '../hooks/game/rules.js'
import { measure } from '../hooks/game/solver.js'
import { idOf, ideasOf, isDull, ratingOf, study } from '../../dev/make-puzzles.mjs'

for (const p of PUZZLES) {
  const start = readBoard(p.board)
  assert.match(p.board, /^[.1-7]{8}(\/[.1-7]{8}){7}$/, p.id)
  assert.ok(!linesOf(start.tone).some(cells => cells.every(i => start.tone[i])), `${p.id} starts with a full line`)

  // The stored answer plays out by the real rules, uses every block once, and meets the task with the last one only.
  let board = start
  let lines = 0
  p.answer.forEach(({ slot, r, c }, n) => {
    const did = drop(board, p.hands[Math.floor(n / 3)][slot], r, c, 1)
    board = did.board
    lines += did.rows.length + did.cols.length
    const isMet = { place: n + 1 === p.goal.need, clear: board.tone.every(t => !t), lines: lines >= p.goal.need }[p.goal.type]
    assert.equal(isMet, n + 1 === p.hands.length * 3, `${p.id} step ${n + 1}`)
  })
  p.hands.forEach((_, t) => assert.equal(new Set(p.answer.slice(t * 3, t * 3 + 3).map(s => s.slot)).size, 3, p.id))

  // Every line of play again: the first moves, the number of answers, the theme and the rating are as stored.
  const facts = study(p)
  assert.ok(!facts.why, `${p.id}: ${facts.why}`)
  assert.equal(ratingOf(p, facts), p.rating, p.id)
  assert.ok(!isDull(p, facts, p.rating), `${p.id}: ${facts.safe} of ${facts.first} first moves, ${facts.answers} answers`)
  assert.ok(ideasOf(p, facts).includes(p.theme) && THEMES[p.theme], `${p.id} is not ${p.theme}`)
  if (p.goal.type === 'place' && p.hands.length === 1) {
    assert.deepEqual(measure(start, p.hands[0]), { first: facts.first, safe: facts.safe }, p.id)
  }
}

// Sorted, spread evenly, all different, and small.
const ratings = PUZZLES.map(p => p.rating)
const ids = PUZZLES.map(p => p.id)
assert.ok(PUZZLES.length >= 150 && ratings[0] < 630 && ratings.at(-1) > 2370)
ratings.slice(1).forEach((r, i) => assert.ok(r >= ratings[i] && r - ratings[i] < 40, `a gap at ${r}`))
assert.deepEqual(ids, PUZZLES.map(idOf))
assert.equal(new Set(ids).size, ids.length)
assert.equal(new Set(PUZZLES.map(p => p.hands.flat().sort().join())).size, ids.length)
const tones = PUZZLES.map(p => readBoard(p.board).tone)
tones.forEach((a, i) => tones.slice(0, i).forEach((b, j) =>
  assert.ok(a.filter((t, k) => !t !== !b[k]).length >= 14, `${ids[i]} looks like ${ids[j]}`)))
for (const key of [p => p.goal.type, p => p.theme]) for (const all of Object.values(Object.groupBy(PUZZLES, key))) assert.ok(all.length >= 5)
assert.ok(statSync(new URL('../hooks/game/puzzle-data.js', import.meta.url)).size < 60000)

assert.deepEqual(CHAPTERS.flatMap(c => PUZZLES.slice(c.from, c.to)), PUZZLES)
assert.equal(taskOf({ goal: { type: 'lines', need: 4 }, hands: [[0, 0, 0]] }), 'Clear 4 lines with these three')
assert.deepEqual([rate(800, 800, true), rate(800, 800, false), rate(2800, 2400, true), rate(400, 600, false)], [820, 780, 2800, 400])

// Players of every strength, through all the puzzles and on: the pick follows their rating and never repeats at once.
for (const skill of [500, 900, 1500, 2100, 3000]) {
  const puzzles = { rating: 800, done: {} }
  let last = null
  for (let n = 0; n < 900; n++) {
    const p = pickPuzzle({ puzzles })
    assert.ok(PUZZLES.includes(p) && p.id !== last, `${skill}, game ${n}: ${p?.id} again`)
    const open = PUZZLES.filter(q => q.id !== last && puzzles.done[q.id] !== 'clean')
    if (open.length) assert.equal(p, open.find(q => q.rating >= puzzles.rating) ?? open.at(-1))
    const isSolved = p.rating < skill + 300 * Math.sin(n * n)
    delete puzzles.done[p.id]
    puzzles.done[p.id] = isSolved ? 'clean' : 'missed'
    puzzles.rating = rate(puzzles.rating, p.rating, isSolved)
    last = p.id
  }
}
const isDone = Object.fromEntries(ids.map(id => [id, 'clean']))
for (const rating of [700, 1500, 2300]) assert.ok(Math.abs(pickPuzzle({ puzzles: { rating, done: isDone } }).rating - rating) < 100)

console.log(`puzzles ok: ${PUZZLES.length}, rated ${ratings[0]} to ${ratings.at(-1)}`)
