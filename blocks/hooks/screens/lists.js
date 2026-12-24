// The two lists: the journey's worlds, each a path of small pictures, and the puzzles by chapter.
import { WORLDS, levelAt } from '../game/index.js'
import { CHAPTERS, PUZZLES, pickPuzzle } from '../game/puzzles.js'
import { readBoard } from '../game/rules.js'
import { TONES, drawMini } from '../look/index.js'
import { BLUE, clamp, icon, panel, rect, star } from './art.js'
import { header, sum } from './parts.js'

const LAST = WORLDS.length - 1

// A page of the journey: a made world, or the next ten levels past the last of them.
export function worldPage(page) {
  const world = WORLDS[Math.min(page, LAST)]
  const from = world.from + Math.max(0, page - LAST) * 10
  return { ...world, from, to: from + 9 }
}
export const pageOf = level => Math.floor((level - 1) / 10)

const dim = { size: 'footnote', dimColor: true, tabular: true }
export const HOMEWARD = { text: 'Home', action: { type: 'go', screen: 'home' } }
export const frame = ({ W, H }) => {
  const m = W < 480 ? 10 : 16
  const w = Math.min(W - 2 * m, 920)
  return { m, w, x: Math.round((W - w) / 2), end: H - m }
}

// The name of a page between its two arrows, and under it what it is about. Returns where that ends.
function pageHead(pen, screen, { x, w }, y, page, count, { name, blurb }) {
  const arrow = (key, at, by, label) => pen.tap(key, at, y, 32, 32, '', { type: 'go', screen, page: page + by },
    { kind: 'bare', icon: by < 0 ? 'back' : 'on', label, isOff: page + by < 0 || page + by >= count })
  const wide = Math.min(w, 420)
  const left = x + (w - wide) / 2
  arrow('before', left, -1, 'The page before')
  arrow('after', left + wide - 32, 1, 'The next page')
  pen.text(left + 36, y + 2, wide - 72, name, { size: 'title', weight: 'semibold', align: 'center' })
  // Text knows no centring of its own, so two lines are two Texts.
  const half = blurb.lastIndexOf(' ', blurb.length / 2 + 4)
  const lines = blurb.length * 6.4 > w ? [blurb.slice(0, half), blurb.slice(half + 1)] : [blurb]
  pen.group(x, y + 34, w, 17 * lines.length, { flexDirection: 'column', alignItems: 'center' }, ...lines.map(line => [line, dim]))
  return y + 34 + 17 * lines.length
}

function mainTap(pen, { x, w, end }, words, action) {
  const wide = Math.min(w, 280)
  pen.tap('main', x + (w - wide) / 2, end - 36, wide, 36, words, action, { kind: 'main' })
}

export function drawJourney(pen, ui) {
  const { open, stars } = ui.save.journey
  const at = frame(pen.k)
  const { m, x, w, end } = at
  const count = Math.max(WORLDS.length, pageOf(open) + 1)
  const page = clamp(ui.page, 0, count - 1)
  const world = worldPage(page)
  const levels = Array.from({ length: 10 }, (_, i) => world.from + i)
  header(pen, { x, y: m - 4, w, h: 32 }, HOMEWARD, 'Journey')
  pen.text(x + w - 80, m + 3.5, 80, `★ ${sum(levels.map(n => stars[n] ?? 0))} of 30`, { ...dim, align: 'right' })
  const y = pageHead(pen, 'journey', at, m + 34, page, count, world) + 8
  mainTap(pen, at, `Play level ${open}`, { type: 'play', mode: 'journey', level: open })

  // Back and forth across the room there is, with as many to a row as leaves the pictures largest.
  const high = end - 36 - 10 - y
  const sizeOf = cols => Math.min(w / cols * 0.7, high / Math.ceil(10 / cols) - 34)
  const cols = [2, 3, 4, 5, 10].reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a))
  const rows = Math.ceil(10 / cols)
  const s = Math.floor(clamp(sizeOf(cols), 30, 128))
  const px = Math.min(w / cols, s * 1.8)
  const py = Math.min(high / rows, s * 1.8 + 24)
  const spots = levels.map((_, i) => {
    const r = Math.floor(i / cols)
    const along = i % cols + Math.max(0, (r + 1) * cols - 10) / 2 // a last row that is not full stands in the middle
    const c = r % 2 ? cols - 1 - along : along
    const sway = (i % 2 ? 1 : -1) * Math.min(8, (py - s - 28) / 2)
    return [Math.round(x + (w - px * cols) / 2 + (c + 0.5) * px), Math.round(y + (high - py * rows) / 2 + (r + 0.5) * py - 10 + sway)]
  })
  const tone = TONES[[2, 7, 3, 5, 4, 6, 1][Math.min(page, LAST)] - 1]
  pen.art(path(spots, s, clamp(open - world.from, 0, 9), tone))
  spots.forEach(([cx, cy], i) => drawLevel(pen, ui, levels[i], cx - s / 2, cy - s / 2, s))
}

// A smooth line through the stops: solid as far as one has come, dotted from there. On its way down it starts under
// the number and the stars, which every level so far has.
function path(spots, s, done, tone) {
  const line = (from, to) => spots.slice(from, to).map(([px, py], i) => {
    const [x, y] = spots[from + i + 1]
    const mx = (px + x) / 2
    if (Math.abs(y - py) <= Math.abs(x - px)) return `M${px} ${py}C${mx} ${py} ${mx} ${y} ${x} ${y}`
    const top = py + (from + i > done ? 0 : Math.min(s / 2 + 28, y - py - s / 2))
    const my = (top + y - s / 2) / 2
    return `M${px} ${top}C${px} ${my} ${x} ${my} ${x} ${y}`
  }).join('')
  return `<g fill='none' stroke-width='5' stroke-linecap='round'><path d='${line(done, 9)}' stroke='#80808073' stroke-dasharray='0 11'/><path d='${line(0, done)}' stroke='${tone}'/></g>`
}

function drawLevel(pen, ui, level, x, y, s) {
  const { open, stars } = ui.save.journey
  if (level > open) {
    pen.art(panel(x + 6, y + 6, s - 12, s - 12, 10, "class='float'"))
    return pen.text(x, y + s / 2 - 10, s, String(level), { align: 'center', dimColor: true, tabular: true })
  }
  const isNext = level === open
  const won = stars[level] ?? 0
  const wide = String(level).length * 9
  const pitch = Math.min(11, (s - wide - 3) / 2.8) // of the stars, in the room beside the number
  pen.add(...drawMini(pen.k, x, y, s, s, readBoard(levelAt(level).board)))
  if (isNext) pen.art(rect(x - 4, y - 4, s + 8, s + 8, 12, `fill='none' stroke='${BLUE}' stroke-width='2.5'`))
  else pen.art(...[0, 1, 2].map(i => star(x + s - (2.4 - i) * pitch, y + s + 13, pitch * 0.4, i < won)))
  // The Button holds the number under the picture; the pointer may press all of it.
  pen.column(x - 2, y - 2, s + 4, s + 28, 0, [{
    key: `level ${level}`, text: isNext ? 'Next' : String(level), label: isNext ? `Play level ${level}` : `Level ${level}, ${won} of 3 stars`,
    action: { type: 'play', mode: 'journey', level },
  }], { x, y: y + s + (isNext ? 6 : 3), w: isNext ? s : wide })
}

// How a puzzle went: its sign and its colour.
const MARKS = { clean: ['solved', 'clean', '#4fa35a'], helped: ['solved with help', 'hint', '#d9952b'], missed: ['missed', 'missed', '#d4605c'] }

export function drawPuzzles(pen, ui) {
  const { rating, done } = ui.save.puzzles
  const at = frame(pen.k)
  const { m, x, w, end } = at
  const page = clamp(ui.page, 0, CHAPTERS.length - 1)
  const { from, to } = CHAPTERS[page]
  const list = PUZZLES.slice(from, to)
  const next = pickPuzzle(ui.save)
  const solved = Object.values(done).filter(how => how !== 'missed').length
  header(pen, { x, y: m - 4, w, h: 32 }, HOMEWARD, 'Puzzles')
  const isLow = end < 410
  if (isLow) pen.text(x + w - 92, m + 3.5, 92, `Rating ${rating}`, { ...dim, align: 'right' })
  else {
    pen.text(x, m + 34, w, `Rating ${rating}`, { size: 'title', weight: 'semibold', align: 'center', tabular: true })
    pen.text(x, m + 63, w, `${solved} of ${PUZZLES.length} solved`, { ...dim, align: 'center' })
  }
  const y = pageHead(pen, 'puzzles', at, m + (isLow ? 34 : 92), page, CHAPTERS.length, CHAPTERS[page]) + 12
  mainTap(pen, at, 'Jump in', { type: 'jump' })

  const gap = 6
  const high = end - 36 - 12 - y
  const cols = (w < 480 ? [4, 5] : [5, 7, 10]).find((c, i, all) => i === all.length - 1 || Math.ceil(list.length / c) * (28 + gap) - gap <= high) // a chapter has twenty
  const cw = Math.min(150, Math.floor((w - gap * (cols - 1)) / cols))
  const rows = Math.ceil(list.length / cols)
  const ch = Math.floor(clamp((high + gap) / rows - gap, 28, 64))
  const left = Math.round(x + (w - cols * (cw + gap) + gap) / 2)
  const top = Math.round(y + Math.max(0, high - rows * (ch + gap)) * 0.3)
  const columns = Array.from({ length: cols }, () => [])
  list.forEach((p, i) => {
    const cx = left + i % cols * (cw + gap)
    const cy = top + Math.floor(i / cols) * (ch + gap)
    const [how, sign, color] = MARKS[done[p.id]] ?? []
    const key = `puzzle ${p.id}`
    pen.art(panel(cx, cy, cw, ch, 8, color && `fill='${color}1f' stroke='${color}66'`))
    if (p === next) pen.art(rect(cx - 1, cy - 1, cw + 2, ch + 2, 9, `fill='none' stroke='${BLUE}' stroke-width='2'`))
    if (sign) pen.art(icon(sign, cx + cw - 10, cy + ch / 2, { size: 12, more: `style='stroke:${color};stroke-width:2.4'` }))
    if (ui.hot === key) pen.art(rect(cx, cy, cw, ch, 8, `class='bare${ui.pressed === key ? 2 : 1}'`))
    columns[i % cols].push({ key, text: String(p.rating), label: `Puzzle rated ${p.rating}${how ? `, ${how}` : ''}`, action: { type: 'play', mode: 'puzzle', puzzle: p.id } })
  })
  // On a narrow chip the words make way for the sign.
  columns.forEach((column, c) => pen.column(left + c * (cw + gap), top, cw, ch, ch + gap, column, { x: left + c * (cw + gap) + 2, y: top + (ch - 20) / 2, w: cw - (cw < 68 ? 16 : 4) }))
}
