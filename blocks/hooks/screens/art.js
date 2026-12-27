// Markup for the pictures: the app's own colours, icons in its style, and the game's blocks as the board draws them.
import { N, SHAPES } from '../game/rules.js'
import { block, defsFor, gapOf, rect, use } from '../look/art.js'

export { rect }
const n = v => Math.round(v * 100) / 100
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// The app's colours by class, for light and then for dark. A digit after a name: 1 is under the pointer, 2 is pressed.
export const STYLE = `<style>.line{fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;stroke:#00000099}.card{fill:#00000005;stroke:#00000014}.float{fill:#fff;stroke:#00000014}.shade{fill:#0000001f}.track{fill:#00000012}.faint{fill:#00000026}.dim{fill:#00000099}.main{fill:#191919}.main1{fill:#3c3c3c}.main2{fill:#555}.plain{fill:#0000000d}.plain1{fill:#00000017}.plain2{fill:#00000026}.bare{fill:#0000}.bare1{fill:#0000000d}.bare2{fill:#0000001a}@media(prefers-color-scheme:dark){.line{stroke:#ffffffa6}.card{fill:#ffffff08;stroke:#ffffff12}.float{fill:#242424;stroke:#ffffff1f}.shade{fill:#00000066}.track{fill:#ffffff1a}.faint{fill:#ffffff33}.dim{fill:#ffffff91}.main{fill:#efefef}.main1{fill:#d7d7d7}.main2{fill:#c2c2c2}.plain{fill:#ffffff1f}.plain1{fill:#ffffff30}.plain2{fill:#ffffff42}.bare1{fill:#ffffff13}.bare2{fill:#ffffff24}}</style>`

export const GOLD = '#e8a93a'
export const BLUE = '#257de0' // the app's accent

// A panel whose 1px border falls on whole pixels.
export const panel = (x, y, w, h, r, look = "class='card'") => rect(x + 0.5, y + 0.5, w - 1, h - 1, r - 0.5, look)
export const dot = (x, y, r, look) => `<circle cx='${n(x)}' cy='${n(y)}' r='${n(r)}' ${look}/>`

const STAR = 'M0-9 2.7-3.3 9-2.6 4.3 1.6 5.6 7.8 0 4.7-5.6 7.8-4.3 1.6-9-2.6-2.7-3.3z'
export const star = (x, y, r, isOn, more = '') =>
  `<path d='${STAR}' transform='translate(${n(x)} ${n(y)}) scale(${n(r / 9)})' ${isOn ? `fill='${GOLD}' stroke='${GOLD}'` : "class='faint'"} stroke-width='2' stroke-linejoin='round' ${more}/>`

// Drawn on 20 by 20.
const ICONS = {
  back: 'M12 5l-5 5 5 5',
  on: 'M8 5l5 5-5 5',
  menu: 'M4.5 9.5v1M10 9.5v1M15.5 9.5v1',
  undo: 'M4 8h8a4 4 0 0 1 0 8H8M7.5 4.5L4 8l3.5 3.5',
  hint: 'M8 14.5h4M8.7 17h2.6M8 14.5c0-1.5-3-2.7-3-6a5 5 0 0 1 10 0c0 3.3-3 4.5-3 6',
  rewind: 'M10 5l-5 5 5 5M15.5 5l-5 5 5 5',
  play: 'M7 4.5l8.5 5.5L7 15.5z',
  restart: 'M15.5 10a5.5 5.5 0 1 1-1.8-4.05M14.5 2.8v3.4h-3.4',
  help: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14M8 8.2a2 2 0 1 1 2.8 1.9c-.5.2-.8.6-.8 1.2v.2M10 13.9h.01',
  settings: 'M3.5 7h6M13.5 7h3M3.5 13h3M10.5 13h6M13.5 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10.5 13a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  leave: 'M8.5 4H5v12h3.5M11.5 6.5L15 10l-3.5 3.5M15 10H8',
  clean: 'M6 10.3l2.8 2.7L14 7.3',
  missed: 'M7 7l6 6M13 7l-6 6',
}
export const icon = (name, x, y, { size = 20, more = '' } = {}) =>
  `<path class='line' d='${ICONS[name]}' transform='translate(${n(x - size / 2)} ${n(y - size / 2)}) scale(${n(size / 20)})' ${more}/>`

// Everything `body` refers to, then `body`. Blocks in it stand on cells of 40 px, whatever size the picture is shown at.
export const pictured = body => `${STYLE}<defs>${defsFor(body, 40 - gapOf(40))}</defs>${body}`
export const piece = (r, c, shape, tone, id) => `<g transform='translate(${c * 40} ${r * 40})'>${SHAPES[shape].cells.map(([y, x]) => (id ? use(id, 40, y * N + x) : block(40, y * N + x, tone, 0))).join('')}</g>`
