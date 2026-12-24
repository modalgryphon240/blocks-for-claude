// The journey: six worlds of ten made levels, then generated ones without end.
import { N } from './rules.js'
import { dice } from './deal.js'

// from and to are level numbers, both included. hard: the difficulty of a world's first and last level.
export const WORLDS = [
  { name: 'First light', blurb: 'Open boards and gentle blocks.', from: 1, to: 10, hard: [0.05, 0.35], tip: 'Fill a whole row or column and it clears.' },
  { name: 'Glimmer', blurb: 'Gems sit in some blocks. Clear their line to collect them.', from: 11, to: 20, hard: [0.15, 0.45], tip: 'Clear a line through a gem to collect it.' },
  { name: 'Islands', blurb: 'Boards with a shape of their own.', from: 21, to: 30, hard: [0.22, 0.52], tip: 'This board has a shape. Its short lines fill faster.' },
  { name: 'Deep frost', blurb: 'Ice holds on for a second clear.', from: 31, to: 40, hard: [0.3, 0.6], tip: 'Ice takes two clears. The first one only cracks it.' },
  { name: 'Rising tide', blurb: 'New blocks drift in between hands.', from: 41, to: 50, hard: [0.38, 0.68], tip: 'After each hand a few blocks drift in. Leave some room.' },
  { name: 'Wild weather', blurb: 'Gems, ice, islands and drift, all together.', from: 51, to: 60, hard: [0.46, 0.8], tip: 'Everything you have met so far can turn up here.' },
  { name: 'Uncharted', blurb: 'New boards for as long as you like.', from: 61, to: Infinity, hard: [0.5, 0.9], tip: 'From here on nobody has seen these boards before.' },
]

// name | goal, how much | blocks drifting in, chance of a gem on a dealt piece | hands for 3 stars, for 2 | board
const MADE = [
  'Doorway | clear | 0 0 | 2 3 | ......../......../......../222..222/222..222/......../......../........',
  'Window | lines 4 | 0 0 | 3 5 | ......../.44..44./.44..44./......../......../.44..44./.44..44./........',
  'Sunrise | lines 5 | 0 0 | 3 5 | ......../......../...22.../..2222../.222222./111..111/......../........',
  'Stepping stones | lines 6 | 0 0 | 4 6 | 77....../77....../..77..../..77..../....77../....77../......77/......77',
  'Hourglass | clear | 0 0 | 4 6 | ......../.222222./..2222../...11.../...11.../..2222../.222222./........',
  'Tulips | score 3000 | 0 0 | 5 8 | .6....6./666..666/666..666/.3....3./33....33/.3....3./......../........',
  'Crossroads | lines 8 | 0 0 | 4 6 | ...11.../...11.../......../11....11/11....11/......../...11.../...11...',
  'Kite | lines 9 | 0 0 | 5 8 | ...66.../..6116../.661166./.661166./..6116../...66.../...22.../..2..2..',
  'Butterfly | score 5000 | 0 0 | 7 11 | ..5..5../66.55.66/62.55.26/.665566./..6556../.62..26./.6....6./........',
  'Morning star | lines 12 | 0 0 | 7 11 | ...22.../.2.22.2./..2112../221..122/221..122/..2112../.2.22.2./...22...',
  'Fireflies | gems 4 | 0 0 | 1 2 | ......../......../33g..g33/......../......../33g..g33/......../........',
  'Gold ring | gems 6 | 0 0.35 | 3 5 | ..2222../.2....2./2......2/2..gg..2/2..gg..2/2......2/.2....2./..2222..',
  'Necklace | gems 8 | 0 0.4 | 4 6 | g......g/.6....6./.6....6./..6..6../..6..6../...gg.../...gg.../........',
  'Crown | gems 9 | 0 0.4 | 4 6 | ......../.g.gg.g./.2.22.2./.222222./.2g22g2./.222222./......../........',
  'Constellation | gems 8 | 0 0 | 7 11 | .g....g./...55.../5......5/..g..g../..g..g../5......5/...55.../.g....g.',
  'Lantern | gems 12 | 0 0.4 | 5 8 | ...22.../..1111../.1.gg.1./.1g..g1./.1g..g1./.1.gg.1./..1111../...22...',
  'Treasure chest | gems 10 | 0 0.5 | 5 8 | ......../..1111../.1....1./.1gggg1./.111111./.1.22.1./.111111./........',
  'Peacock | gems 14 | 0 0.4 | 7 11 | g..44..g/..4774../.47..74./4..gg..4/4..gg..4/.47..74./..4774../g..44..g',
  'Rose window | gems 16 | 0 0.4 | 8 12 | ...66.../..6gg6../.6.55.6./6g5..5g6/6g5..5g6/.6.55.6./..6gg6../...66...',
  'Dragon\'s eye | gems 18 | 0 0.5 | 9 14 | ......../..3333../.3.gg.3./3.g55g.3/3.g55g.3/.3.gg.3./..3333../........',
  'Cove | lines 6 | 0 0 | 4 6 | xx....xx/x......x/..7..7../...77.../...77.../..7..7../x......x/xx....xx',
  'Raft | lines 8 | 0 0 | 6 9 | xxxxxxxx/x......x/x.1..1.x/x..22..x/x..22..x/x.1..1.x/x......x/xxxxxxxx',
  'Lagoon | lines 8 | 0 0 | 7 11 | ......../.3....3./..3..3../...xx.../...xx.../..3..3../.3....3./........',
  'Two shores | score 4000 | 0 0 | 6 9 | ...xx.../4..xx..4/44.xx.44/...xx.../...xx.../44.xx.44/4..xx..4/...xx...',
  'Heart | clear | 0 0 | 3 5 | x..xx..x/......../.66..66./.666666./x.6666.x/x..66..x/xx....xx/xx....xx',
  'The narrows | lines 10 | 0 0 | 5 8 | 5......5/.5....5./xx....xx/xx.55.xx/xx.55.xx/xx....xx/.5....5./5......5',
  'Diamond | lines 11 | 0 0 | 6 9 | xx....xx/x..11..x/..1..1../.1.22.1./.1.22.1./..1..1../x..11..x/xx....xx',
  'Clover | score 8000 | 0 0 | 9 14 | ...xx.../.33..33./.33..33./x..22..x/x..22..x/.33..33./.33..33./...xx...',
  'Archipelago | lines 13 | 0 0 | 9 14 | ......../.x....x./..7777../.7.xx.7./.7.xx.7./..7777../.x....x./........',
  'Castle | lines 14 | 0 0 | 9 14 | ..x..x../.1.11.1./.111111./.1.11.1./.11..11./.1....1./.1.xx.1./...xx...',
  'First frost | lines 5 | 0 0 | 4 6 | ......../.44..44./.4i..i4./......../......../.4i..i4./.44..44./........',
  'Snowflake | lines 7 | 0 0 | 5 8 | ...ii.../.i.44.i./..4..4../i4....4i/i4....4i/..4..4../.i.44.i./...ii...',
  'Icicles | lines 8 | 0 0 | 4 6 | ii.ii.ii/4i.ii.i4/.i.44.i./.4....4./......../......../......../........',
  'Frozen pond | clear | 0 0 | 4 6 | ......../......../..7777../..7ii7../..7ii7../..7777../......../........',
  'Igloo | score 5000 | 0 0 | 6 9 | ......../...44.../..4444../.44..44./.4i..i4./44i..i44/44i..i44/........',
  'Fir tree | lines 10 | 0 0 | 6 9 | ......../...ii.../..3333../.i3333i./..3333../.333333./i3.33.3i/...11...',
  'Glacier | lines 11 | 0 0 | 6 9 | ii....../4ii...../.4ii..../..4ii.../...4ii../....4ii./.....4ii/......4i',
  'Ice rink | score 8000 | 0 0 | 8 12 | ..iiii../.i....i./i..77..i/i.7..7.i/i.7..7.i/i..77..i/.i....i./..iiii..',
  'Ice palace | lines 13 | 0 0 | 8 12 | ......../i..ii..i/4..44..4/44.44.44/4.4444.4/44.ii.44/44....44/........',
  'Polar star | lines 15 | 0 0 | 10 15 | i..55..i/.i.55.i./..i..i../55....55/55....55/..i..i../.i.55.i./i..55..i',
  'Driftwood | lines 6 | 1 0 | 4 6 | ......../......../.11...../..11..../....11../.....11./......../........',
  'Ripples | lines 8 | 1 0 | 6 9 | ......../..4444../.4....4./.4.77.4./.4.77.4./.4....4./..4444../........',
  'Paper boat | score 4000 | 1 0 | 6 9 | ...22.../..2222../.222222./......../11....11/.111111./..1111../........',
  'Starfish | lines 9 | 2 0 | 5 8 | ...11.../...11.../.112211./..1221../..1111../.11..11./.1....1./........',
  'Bottle post | clear | 1 0 | 14 21 | ...33.../...33.../..3..3../.3....3./.3.22.3./.3.22.3./.3....3./..3333..',
  'Nets | lines 11 | 2 0 | 7 11 | 4..77..4/.44..44./.77..77./4..44..4/4..44..4/.77..77./.44..44./4..77..4',
  'Jellyfish | score 8000 | 2 0 | 9 14 | ..5555../.555555./.5.55.5./.5.55.5./..5..5../.5....5./..5..5../........',
  'Whirlpool | lines 12 | 2 0 | 7 11 | .44444../.......4/.777...4/4...7..4/4..7...4/4...777./4......./..44444.',
  'Lighthouse | lines 14 | 3 0 | 8 12 | ...22.../..2222../...11.../..1..1../...11.../..1111../..1..1../.111111.',
  'High tide | lines 16 | 3 0 | 9 14 | ......../......../..4..4../.44..44./444..444/7.7777.7/77.77.77/.777777.',
  'Carnival | gems 12 | 0 0.4 | 5 8 | x..gg..x/.1....1./..2..2../g..33..g/g..33..g/..2..2../.1....1./x..gg..x',
  'Frozen treasure | gems 12 | 0 0.3 | 7 11 | ......../.i4444i./.4.gg.4./.4g..g4./.4g..g4./.4.gg.4./.i4444i./........',
  'Volcano | score 6000 | 2 0 | 7 11 | .2....2./...22.../..1xx1../..1221../.112211./111..111/......../........',
  'Clockwork | lines 12 | 1 0 | 7 11 | x.1..1.x/.11..11./1..22..1/..2xx2../..2xx2../1..22..1/.11..11./x.1..1.x',
  'Owl | gems 14 | 1 0.5 | 8 12 | .1....1./.111111./1.g11g.1/1.g..g.1/.1.22.1./.11..11./..1111../..2..2..',
  'Eclipse | clear | 0 0 | 5 8 | xx....xx/x.2222.x/.2....2./.2.xx.2./.2.xx.2./.2....2./x.2222.x/xx....xx',
  'Labyrinth | lines 14 | 2 0 | 8 12 | 5.5555.5/5......5/..5555../5.5..5.5/5.5..5.5/..5..5../5......5/5.5555.5',
  'Stained glass | gems 18 | 1 0.5 | 9 14 | i.1221.i/.4.gg.4./1.6..6.1/2g....g2/2g....g2/1.6..6.1/.4.gg.4./i.1221.i',
  'Storm | score 15000 | 3 0 | 12 18 | x..44..x/.444444./444..444/...22.../..22..../...22.../..22..../x......x',
  'Aurora | gems 22 | 2 0.5 | 12 18 | x..33..x/.3g..g3./3g.77.g3/..7ii7../..7ii7../5g.77.g5/.5g..g5./x..55..x',
].map(line => line.split(' | '))

const hardness = ({ hard: [from, to] }, step) => from + (to - from) * step / 9

const made = new Map() // the screens ask for the same levels every frame

export function levelAt(n) {
  if (!made.has(n)) made.set(n, make(n))
  return made.get(n)
}

function make(n) {
  const world = WORLDS.findIndex(w => n <= w.to)
  const step = (n - 1) % 10
  const base = { n, world, difficulty: hardness(WORLDS[world], step), tip: n === WORLDS[world].from ? WORLDS[world].tip : null }
  if (n > MADE.length) return { ...base, ...drawn(n, step) }
  const [name, goal, more, par, board] = MADE[n - 1]
  const [type, need] = goal.split(' ')
  const [drift, gemRate] = more.split(' ').map(Number)
  return { ...base, name, goal: goalOf(type, Number(need), board), board, drift, gemRate, par: par.split(' ').map(Number) }
}

// To clear a board is to clear every block on it.
const goalOf = (type, need, board) => ({ type, need: type === 'clear' ? board.replace(/[^1-7gi#]/g, '').length : need })

// ---- generated levels: a pattern on a few kinds of cell, repeated by turning and mirroring the board

const FIRST = ['Quiet', 'Amber', 'Hidden', 'Silver', 'Drifting', 'Paper', 'Hollow', 'Velvet', 'Distant', 'Copper', 'Sleeping', 'Painted', 'Northern', 'Folded', 'Salt', 'Echo']
const LAST = ['harbour', 'garden', 'staircase', 'mosaic', 'orchard', 'compass', 'lantern', 'courtyard', 'canyon', 'mirror', 'carousel', 'archive', 'meadow', 'signal', 'quarry', 'tapestry']
const TONES = ['47', '12', '56', '32', '61', '73', '54', '26']
const fold = x => Math.min(x, N - 1 - x)
// Which kind a cell is: mirrored both ways and along the diagonal, mirrored both ways, or turned by quarters.
const KINDS = [
  (r, c) => [fold(r), fold(c)].sort().join(''),
  (r, c) => `${fold(r)}${fold(c)}`,
  (r, c) => [[r, c], [c, N - 1 - r], [N - 1 - r, N - 1 - c], [N - 1 - c, r]].map(p => p.join('')).sort()[0],
]
const HOLES = ['', '00', '33', '00 01 10', '11', '00 33', '03 30', '22'] // of the first quarter; all others follow

function drawn(n, step) {
  const { roll } = dice(n * 7919)
  const one = list => list[Math.floor(roll() * list.length)]
  const type = one(['lines', 'lines', 'gems', 'gems', 'score', 'clear'])
  const name = `${one(FIRST)} ${one(LAST)}`
  for (;;) {
    const kindOf = one(KINDS)
    const holes = one(HOLES).split(' ')
    const tones = one(TONES)
    const ink = 0.3 + 0.2 * roll()
    const has = { g: type === 'gems' ? 0.35 : 0, i: roll() < 0.5 ? 0 : 0.25 }
    const kinds = {}
    const draw = () => (roll() > ink ? '.' : roll() < has.g ? 'g' : roll() < has.i ? 'i' : one([...tones]))
    const rows = Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) =>
      (holes.includes(`${fold(r)}${fold(c)}`) ? 'x' : kinds[kindOf(r, c)] ??= draw())))
    const lines = [...rows, ...rows.map((_, c) => rows.map(row => row[c]))]
    const board = rows.map(row => row.join('')).join('/')
    const blocks = board.replace(/[x./]/g, '').length
    if (blocks < 14 || blocks > 30 || lines.some(line => !line.includes('.'))) continue
    const isBlock = (r, c) => !'x.'.includes(rows[r]?.[c] ?? '.')
    const alone = rows.flatMap((row, r) => row.filter((_, c) =>
      isBlock(r, c) && !isBlock(r - 1, c) && !isBlock(r + 1, c) && !isBlock(r, c - 1) && !isBlock(r, c + 1)))
    if (alone.length > blocks / 4) continue // scattered blocks look like noise
    const gems = board.split('g').length - 1
    if (type === 'gems' && !gems) continue
    const need = { lines: 9 + step, gems: gems + 4 + step, score: 5000 + 1000 * step, clear: 0 }[type]
    // fitted to simulated games: about what a good player needs
    const three = Math.ceil({ lines: need * 0.55 + 0.5, gems: (need - gems) * 0.7 + 1.5, score: need / 1250 + 1.6, clear: blocks / 4 + 2 }[type])
    return {
      name, goal: goalOf(type, need, board), board, par: [three, Math.ceil(three * 1.5)],
      drift: type === 'clear' ? 0 : Math.floor(roll() * 4), gemRate: type === 'gems' ? 0.5 : 0,
    }
  }
}
