// The puzzles: what each one asks, how hard it is, and which one to open next.
import { DATA } from './puzzle-data.js'

export const PUZZLES = DATA.map(line => {
  const [id, rating, theme, type, need, board, hands, answer] = line.split(' ')
  return {
    id,
    rating: Number(rating),
    theme,
    board,
    hands: hands.split('/').map(hand => hand.split('.').map(Number)),
    goal: { type, need: Number(need) }, // only the very last block can meet it
    answer: answer.match(/.../g).map(([slot, r, c]) => ({ slot: Number(slot), r: Number(r), c: Number(c) })),
  }
})

// Shown once a puzzle is solved. Each is true of every answer it has; make-puzzles.mjs holds the exact rules.
export const THEMES = {
  sweep: { name: 'Clean sweep', blurb: 'Find the lines that hold everything, then fill their gaps.' },
  three: { name: 'Three at once', blurb: 'One block clears three lines or more.' },
  cross: { name: 'Crossroads', blurb: 'One block clears a row and a column together.' },
  chain: { name: 'Chain', blurb: 'Every block clears a line as it lands.' },
  room: { name: 'Make room', blurb: 'A block that fits nowhere gets its place from a clear.' },
  only: { name: 'One way in', blurb: 'Only one first move works.' },
  order: { name: 'Right order', blurb: 'The blocks work in one order and no other.' },
  bait: { name: 'The bait', blurb: 'The biggest clear on offer is the wrong start.' },
  quiet: { name: 'Quiet start', blurb: 'Clear a line at once and you lose. Set it up first.' },
  twice: { name: 'Twice over', blurb: 'One line clears, fills up and clears again.' },
  ahead: { name: 'Look ahead', blurb: 'Most ways to play the first hand fail in a later one.' },
}

export const CHAPTERS = [
  ['First clears', 'Find the gap each block was made for.'],
  ['Making room', 'One clear opens the way for the next block.'],
  ['Second thoughts', 'The first move you see may be the wrong one.'],
  ['Quiet moves', 'Set it up now, clear it later.'],
  ['Two hands', 'Six blocks, all in view. Plan for every one.'],
  ['Narrow paths', 'There is a way through, and it is well hidden.'],
  ['Long thoughts', 'Up to nine blocks to hold in your head.'],
  ['The deep end', 'Take all the time you want.'],
].map(([name, blurb], i, all) => ({
  name, blurb, from: Math.round(i * PUZZLES.length / all.length), to: Math.round((i + 1) * PUZZLES.length / all.length),
}))

export function taskOf({ goal, hands }) {
  const count = ['three', 'six', 'nine'][hands.length - 1]
  if (goal.type === 'place') return `Place all ${count} blocks`
  return `Clear ${goal.type === 'clear' ? 'the board' : `${goal.need} lines`} with these ${count}`
}

// An Elo step: a surprise moves the rating a lot, an expected result hardly at all.
export function rate(player, puzzle, isSolved) {
  const expected = 1 / (1 + 10 ** ((puzzle - player) / 400))
  return Math.min(2800, Math.max(400, Math.round(player + 40 * (isSolved - expected))))
}

// The unsolved puzzle just above the player's rating. `done` keeps the order things were finished in.
export function pickPuzzle({ puzzles: { rating, done } }) {
  const past = Object.keys(done)
  const others = PUZZLES.filter(p => p.id !== past.at(-1))
  const open = others.filter(p => done[p.id] !== 'clean' && done[p.id] !== 'helped')
  if (open.length) return open.find(p => p.rating >= rating) ?? open.at(-1)
  // All solved: of the dozen nearest, the one not seen for longest.
  const near = others.toSorted((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 12)
  return near.reduce((a, b) => (past.indexOf(b.id) < past.indexOf(a.id) ? b : a))
}
