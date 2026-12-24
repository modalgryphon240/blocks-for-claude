// The rules of the board. Play, the solver, the level maker and the tests all use these.

export const N = 8
export const HOLE = -1 // no cell here: the board has a shape
export const GEM = 1
export const ICE = 2 // the first clear only cracks it, the block stays

// Saves and puzzles store a shape by its index: only ever add to the end.
const ART = [
  '1', '11', '111', '1111', '11111', '1/1', '1/1/1', '1/1/1/1', '1/1/1/1/1',
  '11/11', '111/111', '11/11/11', '111/111/111',
  '10/11', '01/11', '11/10', '11/01',
  '100/100/111', '111/100/100', '111/001/001', '001/001/111',
  '10/10/11', '01/01/11', '11/10/10', '11/01/01', '100/111', '001/111', '111/100', '111/001',
  '111/010', '010/111', '10/11/10', '01/11/01',
  '110/011', '011/110', '10/11/01', '01/11/10',
  '10/01', '01/10', '100/010/001', '001/010/100',
]

export const SHAPES = ART.map((art, id) => {
  const rows = art.split('/')
  const cells = rows.flatMap((row, r) => [...row].flatMap((v, c) => (v === '1' ? [[r, c]] : [])))
  return { id, art, w: rows[0].length, h: rows.length, cells, size: cells.length }
})

// A board is { tone: number[64], mark: number[64] }, row by row.
// tone: HOLE, 0 empty, 1..7 a block of that colour. mark: 0, GEM or ICE.
export const emptyBoard = () => ({ tone: Array(N * N).fill(0), mark: Array(N * N).fill(0) })

const LINES = Array.from({ length: 2 * N }, (_, l) =>
  Array.from({ length: N }, (_, k) => (l < N ? l * N + k : k * N + l - N)))

// The cells of each row (0..7) and column (8..15) that can be completed.
// On a shaped board a line with fewer than 3 cells never counts.
export const linesOf = tone => LINES.map(line => {
  const cells = line.filter(i => tone[i] !== HOLE)
  return cells.length < 3 ? [] : cells
})

const fullLines = tone => linesOf(tone).flatMap((cells, l) =>
  cells.length && cells.every(i => tone[i] > 0) ? [{ l, cells }] : [])

export function fits(board, shape, r, c) {
  const s = SHAPES[shape]
  return r >= 0 && c >= 0 && r + s.h <= N && c + s.w <= N &&
    s.cells.every(([y, x]) => board.tone[(r + y) * N + c + x] === 0)
}

export function canFitAnywhere(board, shape) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (fits(board, shape, r, c)) return true
  return false
}

// Places a shape and clears what it completes. `gemAt` lists which of the shape's cells carry a gem.
// A row made only of ice cracks, is still full, and so clears at once: hence the loop.
export function drop(board, shape, r, c, tone, gemAt = []) {
  if (!fits(board, shape, r, c)) throw new Error(`shape ${shape} does not fit at ${r},${c}`)
  const tones = board.tone.slice()
  const marks = board.mark.slice()
  const placed = SHAPES[shape].cells.map(([y, x]) => (r + y) * N + c + x)
  placed.forEach((i, n) => {
    tones[i] = tone
    marks[i] = gemAt.includes(n) ? GEM : 0
  })
  const out = { placed, rows: [], cols: [], cleared: [], cracked: [], gems: 0 }
  for (let full = fullLines(tones); full.length; full = fullLines(tones)) {
    for (const { l } of full) (l < N ? out.rows : out.cols).push(l % N)
    for (const i of new Set(full.flatMap(line => line.cells))) {
      if (marks[i] === ICE) {
        marks[i] = 0
        out.cracked.push(i)
        continue
      }
      if (marks[i] === GEM) out.gems++
      out.cleared.push({ i, tone: tones[i], mark: marks[i] })
      tones[i] = 0
      marks[i] = 0
    }
  }
  return { board: { tone: tones, mark: marks }, ...out }
}

// Which lines a placement would complete, to light them up while dragging.
export function linesAt(board, shape, r, c) {
  if (!fits(board, shape, r, c)) return { rows: [], cols: [] }
  const tones = board.tone.slice()
  for (const [y, x] of SHAPES[shape].cells) tones[(r + y) * N + c + x] = 1
  const full = fullLines(tones).map(f => f.l)
  return { rows: full.filter(l => l < N), cols: full.filter(l => l >= N).map(l => l - N) }
}

// '.' empty, '#' or a tone digit 1-7 filled, 'x' no cell, 'g' gem block, 'i' ice block. Rows split by '/'.
export function readBoard(text) {
  const board = emptyBoard()
  text.split('/').forEach((row, r) => [...row].forEach((ch, c) => {
    const i = r * N + c
    if (ch === '.') return
    if (ch === 'x') board.tone[i] = HOLE
    else {
      board.tone[i] = Number(ch) || 1 + (r + c) % 7
      board.mark[i] = ch === 'g' ? GEM : ch === 'i' ? ICE : 0
    }
  }))
  return board
}
