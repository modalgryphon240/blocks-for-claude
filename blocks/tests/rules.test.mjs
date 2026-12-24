// node blocks/tests/rules.test.mjs
import assert from 'node:assert/strict'
import { GEM, ICE, N, SHAPES, canFitAnywhere, drop, emptyBoard, fits, linesAt, readBoard } from '../hooks/game/rules.js'
import { measure, pack, settle, solve } from '../hooks/game/solver.js'

// A small seeded generator, so a failure repeats.
let seed = 7
const rnd = n => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return Math.floor(seed / 4294967296 * n)
}

// One row to go: the last cell clears it and collects its gem.
{
  const b = readBoard('1111111./......../......../......../......../......../......../........')
  b.mark[0] = GEM
  assert.deepEqual(linesAt(b, 0, 0, 7), { rows: [0], cols: [] })
  const d = drop(b, 0, 0, 7, 3)
  assert.deepEqual([d.rows, d.cols, d.gems, d.cleared.length], [[0], [], 1, 8])
  assert.ok(d.board.tone.every(t => t === 0))
}

// Ice cracks first and stays; a row that is all ice cracks and then clears at once.
{
  const b = readBoard('i111111./......../......../......../......../......../......../........')
  const d = drop(b, 0, 0, 7, 3)
  assert.deepEqual([d.cracked, d.board.tone[0] > 0, d.board.mark[0], d.cleared.length], [[0], true, 0, 7])
  const all = readBoard('iiiiiii./......../......../......../......../......../......../........')
  all.mark[7] = 0
  const e = drop(all, 0, 0, 7, 3)
  assert.equal(e.cracked.length, 7)
}

// On a shaped board a line is only the cells that exist.
{
  const b = readBoard('xx1111.x/......../......../......../......../......../......../........')
  assert.deepEqual(drop(b, 0, 0, 6, 2).rows, [0])
}

// The masks and the plain rules agree, on random boards with ice and holes.
for (let t = 0; t < 4000; t++) {
  const b = emptyBoard()
  for (let i = 0; i < N * N; i++) {
    const v = rnd(100)
    if (v < 4) b.tone[i] = -1
    else if (v < 62) {
      b.tone[i] = 1 + rnd(7)
      b.mark[i] = rnd(10) === 0 ? ICE : 0
    }
  }
  const shape = rnd(SHAPES.length)
  const r = rnd(N)
  const c = rnd(N)
  if (!fits(b, shape, r, c)) continue
  const after = drop(b, shape, r, c, 1).board
  const p = pack(b)
  const put = pack({ tone: b.tone.map((v, i) => (SHAPES[shape].cells.some(([y, x]) => (r + y) * N + c + x === i) ? 1 : v)), mark: b.mark })
  const q = pack(after)
  assert.deepEqual(settle(p, put.lo, put.hi, p.iceLo, p.iceHi), [q.lo, q.hi, q.iceLo, q.iceHi])
}

// An answer really plays out, and "no answer" is right: checked against a plain search over every order and place.
const slow = (b, hand) => hand.length === 0 || hand.some((s, k) => {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (fits(b, s, r, c) && slow(drop(b, s, r, c, 1).board, hand.filter((_, j) => j !== k))) return true
  }
  return false
})
let solved = 0
let unsolved = 0
for (let t = 0; t < 400; t++) {
  const b = emptyBoard()
  for (let i = 0; i < N * N; i++) if (rnd(100) < 66) b.tone[i] = 1 + rnd(7)
  const hand = [rnd(SHAPES.length), rnd(SHAPES.length), rnd(SHAPES.length)]
  const steps = solve(b, hand)
  if (steps) {
    solved++
    let at = b
    for (const s of steps) at = drop(at, hand[s.slot], s.r, s.c, 1).board
    assert.equal(new Set(steps.map(s => s.slot)).size, 3)
  } else {
    unsolved++
    assert.equal(slow(b, hand), false)
  }
  const m = measure(b, hand)
  assert.equal(m.safe > 0, steps !== null)
  assert.ok(m.safe <= m.first)
}
assert.ok(solved > 20 && unsolved > 20, `${solved} solved, ${unsolved} unsolved`)
assert.equal(canFitAnywhere(emptyBoard(), 12), true)

const t0 = performance.now()
for (let t = 0; t < 200; t++) measure(readBoard('12.4..7./1..45.71/.23...1./4.6.12../..34..71/5.71.3../.2..56.1/71..4.6.'), [t % 41, (t * 7) % 41, (t * 13) % 41])
console.log(`rules ok: ${solved} solved, ${unsolved} unsolved, measure ${((performance.now() - t0) / 200).toFixed(2)} ms a hand`)
