// The still shapes as SVG markup: block colours, tiles, gems, ice, and the tray and wells under a board.
import { GEM, HOLE, ICE, N } from '../game/rules.js'

// Each tone is [lit edge, face, shaded foot]. They differ in lightness as well as hue, for colour-blind players.
export const SHADES = [
  ['#e9a184', '#d97757', '#a94e40'], // clay
  ['#ffedc3', '#f5c664', '#d8914e'], // honey
  ['#b3dcb2', '#8dbf82', '#58976a'], // sage
  ['#619c97', '#1b7c72', '#025151'], // teal
  ['#89b0e6', '#5393d8', '#3e66a9'], // blue
  ['#8f7bc4', '#6a50b4', '#412c86'], // violet
  ['#ffcddb', '#efa2be', '#bc7b9c'], // rose
]
const FROST = ['#f4fcff', '#c1e4f8', '#76b0d6']

const channel = (hex, n) => parseInt(hex.slice(n, n + 2), 16)
const mix = (a, b, t) => `#${[1, 3, 5].map(n => Math.round(channel(a, n) + (channel(b, n) - channel(a, n)) * t).toString(16).padStart(2, '0')).join('')}`
export const num = v => String(Math.round(v * 10) / 10)

// The space between two tiles, and how far a tile sits in from its cell's corner.
export const gapOf = cell => Math.max(1, Math.round(cell / 15))
const inset = cell => gapOf(cell) >> 1
const roundOf = s => s * 0.23
const footOf = s => Math.max(1, Math.round(s / 13))

export const rect = (x, y, w, h, r, look = '') => `<rect x='${num(x)}' y='${num(y)}' width='${num(w)}' height='${num(h)}' rx='${num(r)}' ${look}/>`
// A shape from DEFS in the i-th place of a board whose cells are this wide.
export const use = (id, cell, i, look = '') => `<use href='#${id}' x='${(i % N) * cell + inset(cell)}' y='${Math.floor(i / N) * cell + inset(cell)}'${look}/>`
export const block = (cell, i, tone, mark) => use(`${mark === ICE ? 'i' : 't'}${tone}`, cell, i) + (mark === GEM ? use('g', cell, i) : '')

const stop = (at, color, alpha = 1) => `<stop offset='${at}' stop-color='${color}'${alpha < 1 ? ` stop-opacity='${num(alpha)}'` : ''}/>`
const shade = (id, ...stops) => `<linearGradient id='${id}' x2='0' y2='1'>${stops.join('')}</linearGradient>`

const TINY = 14 // px: a smaller tile is a plain foot and face, all one can see of it, so that a page of small boards stays light

// A block: a shaded foot, a face that catches light from above, and the finish all blocks share.
function tile(id, s, [light, face, foot], finish = 'o') {
  const both = top => `<g id='${id}'>${rect(0, 0, s, s, roundOf(s), `fill='${foot}'`)}${rect(0, 0, s, s - footOf(s), roundOf(s), `fill='${top}'`)}`
  return s < TINY ? `${both(face)}</g>`
    : `${shade(`${id}f`, stop(0, mix(face, light, 0.45)), stop(0.6, face), stop(1, mix(face, foot, 0.16)))}${both(`url(#${id}f)`)}<use href='#${finish}'/></g>`
}

// A shallow dish in the face, once there is room for it, and a bright line along the top edge.
function shine(id, s, rim) {
  const high = s - footOf(s)
  const dish = s < 24 ? '' : shade(`${id}d`, stop(0, '#000', 0.1), stop(1, '#fff', 0.2)) + rect(s * 0.17, s * 0.15, s * 0.66, high - s * 0.3, s * 0.14, `fill='url(#${id}d)'`)
  return shade(`${id}r`, stop(0, '#fff', rim), stop(0.45, '#fff', rim / 6))
    + `<g id='${id}'>${dish}${rect(0.5, 0.5, s - 1, high - 1, roundOf(s) - 0.5, `fill='none' stroke='url(#${id}r)'`)}</g>`
}

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7]
const around = (s, turn, far) => `${num(s / 2 + Math.cos(turn) * far * s)} ${num((s - footOf(s)) / 2 + Math.sin(turn) * far * s)}`

// A cut stone seen from above: eight facets round a table, each as bright as it faces the light.
function gem(id, s) {
  const at = (n, far) => around(s, (n + 0.5) * Math.PI / 4, far)
  const ring = (far, look) => `<path d='M${EIGHT.map(n => at(n, far)).join('L')}Z' ${look}/>`
  if (s < TINY) return ring(0.3, `id='${id}' fill='#fff'`)
  const facet = n => `<path d='M${at(n, 0.31)}L${at(n + 1, 0.31)}L${at(n + 1, 0.17)}L${at(n, 0.17)}Z' fill-opacity='${num(0.52 + 0.42 * Math.cos((n + 1) * Math.PI / 4 + 2.1))}'/>`
  return `<g id='${id}' fill='#fff'>${ring(0.37, "fill='#000' fill-opacity='.24'")}${EIGHT.map(facet).join('')}${ring(0.17, "fill-opacity='.94'")}</g>`
}

// Two glints and a snowflake over a frosted block.
function ice(id, s, tone) {
  if (s < TINY) return tile(id, s, FROST)
  const arm = n => {
    const at = (far, by = 0) => around(s, (n + 0.5) * Math.PI / 3 + by, far)
    return `M${at(0)}L${at(0.25)}` + (s < 26 ? '' : `M${at(0.23, 0.42)}L${at(0.14)}L${at(0.23, -0.42)}`)
  }
  const glint = (a, b) => `<path d='M${num(s * a)} ${num(s * 0.07)}H${num(s * b)}L${num(s * 0.07)} ${num(s * b)}V${num(s * a)}Z' fill='#fff' fill-opacity='.6'/>`
  return `<g id='${id}'><use href='#f${tone}'/>${glint(0.3, 0.48)}${glint(0.56, 0.62)}<path d='${[0, 1, 2, 3, 4, 5].map(arm).join('')}' fill='none' stroke='#4a90c2' stroke-width='${num(Math.max(1, s * 0.045))}' stroke-linecap='round' stroke-linejoin='round'/></g>`
}

const flat = (id, s, color) => rect(0, 0, s, s, roundOf(s), `id='${id}' fill='${color}'`)
// By first letter; the digit after it is the tone.
const DEFS = {
  t: (id, s, tone) => tile(id, s, SHADES[tone - 1]), // a block
  l: (id, s, tone) => tile(id, s, SHADES[tone - 1].map(c => mix(c, '#ffffff', 0.24)), 'O'), // the same, lit up
  f: (id, s, tone) => tile(id, s, FROST.map((c, n) => mix(c, SHADES[tone - 1][n], 0.16)), 'O'), // the same, frosted
  i: ice,
  g: gem,
  h: (id, s, tone) => rect(0.75, 0.75, s - 1.5, s - 1.5, roundOf(s) - 0.75, `id='${id}' fill='${SHADES[tone - 1][1]}' fill-opacity='.3' stroke='${SHADES[tone - 1][1]}' stroke-opacity='.85' stroke-width='1.5'`), // where one will land
  c: (id, s, tone) => flat(id, s, SHADES[tone - 1][1]), // its plain colour
  k: (id, s, tone) => rect(s * 0.38, s * 0.38, s * 0.24, s * 0.24, s * 0.06, `id='${id}' fill='${SHADES[tone - 1]?.[1] ?? FROST[1]}'`), // a shard of it, or of ice when the tone is 0
  w: (id, s) => flat(id, s, '#fff'),
  e: (id, s) => `<g id='${id}'>${rect(0, 0, s, s, roundOf(s), "class='s'")}${rect(0, 1, s, s - 1, roundOf(s), "class='w'")}</g>`, // an empty well
  o: (id, s) => shine(id, s, 0.6),
  O: (id, s) => shine(id, s, 1),
}
// Every shape the markup refers to, for tiles s px wide.
export function defsFor(body, s) {
  const out = {}
  const find = markup => {
    for (const [, id] of markup.matchAll(/href='#(\w+)'/g)) if (!(id in out)) find(out[id] = DEFS[id[0]](id, s, Number(id.slice(1))))
  }
  find(body)
  return Object.values(out).join('')
}

// Every unbroken run of cells, along the rows and down the columns: [row, column, rows, columns].
function runs(tone) {
  const out = []
  for (const isRow of [true, false]) for (let a = 0; a < N; a++) for (let b = 0, len; b < N; b += len + 1) {
    len = 0
    while (b + len < N && tone[isRow ? a * N + b + len : (b + len) * N + a] !== HOLE) len++
    if (len) out.push(isRow ? [a, b, 1, len] : [b, a, len, 1])
  }
  return out
}

// The app's own surfaces, in both of its themes: the tray's edge and floor, a well and the shadow along its top.
const SURFACES = '<style>.e,.b{stroke-linejoin:round}.e{fill:none;stroke:#00000014}.b{fill:#f9f9f9;stroke:#f9f9f9}.s{fill:#dfdfdf}.w{fill:#ececec}'
  + '@media(prefers-color-scheme:dark){.e{stroke:#ffffff0f}.b{fill:#0b0b0b;stroke:#0b0b0b}.s{fill:#121212}.w{fill:#1c1c1c}}</style>'

// What the blocks rest on, in the board's own shape: one path of its runs, whose thick round-cornered line makes the edge.
export function floor(cell, tone, pad, show = well => well) {
  const r = roundOf(cell)
  const from = n => num(n * cell + inset(cell) + r)
  const long = n => num(n * cell - gapOf(cell) - 2 * r)
  const path = (tone.includes(HOLE) ? runs(tone) : [[0, 0, N, N]]).map(([row, col, rows, cols]) => `M${from(col)} ${from(row)}h${long(cols)}v${long(rows)}h-${long(cols)}z`).join('')
  const slab = (name, wide) => `<path class='${name}' stroke-width='${num(2 * (r + pad) + wide)}' d='${path}'/>`
  return `${SURFACES}${slab('e', 2)}${slab('b', 0)}${tone.map((t, i) => (t === HOLE ? '' : show(use('e', cell, i), i))).join('')}`
}
