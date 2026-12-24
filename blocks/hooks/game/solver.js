// Finds out whether a hand has an answer. Same rules as `drop` in rules.js, on two 32-bit masks.
import { HOLE, ICE, N, SHAPES, linesOf } from './rules.js'

// Every placement of every shape on an open board: mask low, mask high, top-left cell.
export const PLACES = SHAPES.map(s => {
  const out = []
  for (let r = 0; r + s.h <= N; r++) for (let c = 0; c + s.w <= N; c++) {
    let lo = 0
    let hi = 0
    for (const [y, x] of s.cells) {
      const i = (r + y) * N + c + x
      if (i < 32) lo |= 1 << i
      else hi |= 1 << (i - 32)
    }
    out.push(lo, hi, r * N + c)
  }
  return Int32Array.from(out)
})

const maskOf = cells => {
  let lo = 0
  let hi = 0
  for (const i of cells) {
    if (i < 32) lo |= 1 << i
    else hi |= 1 << (i - 32)
  }
  return [lo, hi]
}

// Holes count as filled; the line masks leave them out, so no clear ever opens one.
export function pack(board) {
  const all = [...board.tone.keys()]
  const [lo, hi] = maskOf(all.filter(i => board.tone[i] !== 0))
  const [iceLo, iceHi] = maskOf(all.filter(i => board.mark[i] === ICE && board.tone[i] !== HOLE))
  const lines = linesOf(board.tone).filter(cells => cells.length).map(maskOf)
  return { lo, hi, iceLo, iceHi, lineLo: lines.map(l => l[0]), lineHi: lines.map(l => l[1]) }
}

// The state after a placement: filled masks and ice masks, with completed lines cleared.
export function settle(p, lo, hi, iceLo, iceHi) {
  for (;;) {
    let cutLo = 0
    let cutHi = 0
    for (let k = 0; k < p.lineLo.length; k++) {
      const a = p.lineLo[k]
      const b = p.lineHi[k]
      if ((lo & a) === a && (hi & b) === b) {
        cutLo |= a
        cutHi |= b
      }
    }
    if (!(cutLo | cutHi)) return [lo, hi, iceLo, iceHi]
    lo &= ~(cutLo & ~iceLo)
    hi &= ~(cutHi & ~iceHi)
    iceLo &= ~cutLo
    iceHi &= ~cutHi
  }
}

// Depth first over every order and place. Returns the steps still to play, last step first, or null.
function search(p, lo, hi, iceLo, iceHi, hand) {
  for (let slot = 0; slot < hand.length; slot++) {
    if (hand[slot] === null || hand.indexOf(hand[slot]) < slot) continue // the same shape twice: one try is enough
    const places = PLACES[hand[slot]]
    const rest = hand.slice()
    rest[slot] = null
    const isLast = rest.every(s => s === null)
    for (let k = 0; k < places.length; k += 3) {
      if (lo & places[k] || hi & places[k + 1]) continue
      const step = { slot, r: places[k + 2] >> 3, c: places[k + 2] & 7 }
      if (isLast) return [step]
      const after = search(p, ...settle(p, lo | places[k], hi | places[k + 1], iceLo, iceHi), rest)
      if (after) return [...after, step]
    }
  }
  return null
}

// hand: up to 3 shape indexes, null for a slot already played.
// Returns the steps [{ slot, r, c }] in playing order, [] for an empty hand, null when there is no answer.
export function solve(board, hand) {
  if (hand.every(s => s === null)) return []
  const p = pack(board)
  return search(p, p.lo, p.hi, p.iceLo, p.iceHi, hand)?.reverse() ?? null
}

// How hard a hand is to get right: `first` legal opening moves, `safe` of them still leave an answer.
export function measure(board, hand) {
  const p = pack(board)
  let first = 0
  let safe = 0
  for (let slot = 0; slot < hand.length; slot++) {
    if (hand[slot] === null || hand.indexOf(hand[slot]) < slot) continue
    const places = PLACES[hand[slot]]
    const rest = hand.slice()
    rest[slot] = null
    const isLast = rest.every(s => s === null)
    for (let k = 0; k < places.length; k += 3) {
      if (p.lo & places[k] || p.hi & places[k + 1]) continue
      first++
      if (isLast || search(p, ...settle(p, p.lo | places[k], p.hi | places[k + 1], p.iceLo, p.iceHi), rest)) safe++
    }
  }
  return { first, safe }
}
