// The parts every screen is made of. Shapes go into a few pictures, words stay Text, and what can be pressed is a
// clear Button over its drawn face.
import { heatName } from '../game/index.js'
import { CELL } from '../kit.js'
import { STYLE, clamp, dot, icon, pictured, rect } from './art.js'

const HIGH = { caption: 17, footnote: 17, body: 20, heading: 20, title: 28 } // px, the app's line heights
const FLEX = { left: 'flex-start', center: 'center', right: 'flex-end' }
const CLEAR = '#00000000'
const OFF = '#80808099' // words of a control that has nothing to do

export const num = v => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ',')
export const sum = list => list.reduce((a, b) => a + b, 0)

// Px below its place while a screen or sheet that opened at `since` glides in.
export const rise = (ui, since, far) => (ui.isStill ? 0 : Math.round((1 - clamp((ui.now - since) / 320, 0, 1)) ** 3 * far))

// What a screen draws with. Everything lands in one of five layers, always in the same places of the tree: nothing
// that comes and goes shifts a Button, and a picture that did not change is kept.
export function makePen(k, ui, act, isUnder = false) {
  const [still, faces, items, words, taps] = [[], [], [], [], []]
  const picture = (parts, dy) => (parts.length ? k.svg(0, dy, k.W, k.H, pictured(parts.join(''))) : k.box(0, 0, 0, 0, {}))

  const button = (key, x, y, w, high, label, action, flex, ...kids) => {
    const press = () => act(action)
    taps.push(k.box(x, y, w, high, {}, h(k.Button, { key, label, onPress: press },
      h(k.Box, { ...flex, width: w / CELL.w, height: high / CELL.h, backgroundColor: CLEAR }, ...kids))))
    return press
  }

  return {
    k,
    act,
    layers: dy => [picture(still, dy), picture(faces, dy), ...[items, words, taps].map(kids => k.box(0, dy, 0, 0, {}, ...kids))],
    art: (...markup) => still.push(...markup),
    add: (...elements) => items.push(...elements),
    text: (x, y, w, text, props) => words.push(k.label(x, y, w, HIGH[props?.size ?? 'body'], text, props)),
    // Words that may take several lines.
    para: (x, y, w, h_, text, { align = 'left', ...props } = {}) =>
      words.push(k.box(x, y, w, h_, { overflow: 'hidden', justifyContent: FLEX[align] }, h(k.Text, props, text))),
    // Short words side by side, or under one another: each [text, props].
    group: (x, y, w, high, props, ...list) =>
      words.push(k.box(x, y, w, high, props, ...list.map(([text, look]) => h(k.Text, { wrap: 'truncate', ...look }, text)))),

    // A button. `kind`: main, plain or bare. `isOff`: the same face with nothing to press. Under a sheet all are faces.
    tap(key, x, y, w, high, text, action, { kind = 'plain', icon: name, align = name ? 'left' : 'center', label = text, isOff = false, uses = null } = {}) {
      const isDead = isOff || isUnder
      const state = isDead || ui.hot !== key ? '' : ui.pressed === key ? 2 : 1
      const edge = kind === 'bare' ? 8 : 12
      faces.push(rect(x, y, w, high, 8, `class='${kind}${state}'`))
      if (name) faces.push(icon(name, text ? x + edge + 8 : x + w / 2, y + high / 2 - (uses && !text ? 3 : 0), { more: isOff ? "opacity='.45'" : '' }))
      if (uses) for (let n = 0; n < uses.most; n++) {
        const at = text ? x + w - 13 - (uses.most - 1 - n) * 7 : x + w / 2 + (n - (uses.most - 1) / 2) * 6
        faces.push(dot(at, text ? y + high / 2 : y + high - 6.5, text ? 2 : 1.6, `class='${n < uses.left ? 'dim' : 'faint'}'`))
      }
      const ink = isOff ? { color: OFF } : kind === 'main' ? { color: 'inverseText' } : { dimColor: kind === 'bare' && !state }
      const side = name ? edge + 22 : align === 'center' ? 0 : edge
      const flex = { alignItems: 'center', justifyContent: FLEX[align], [align === 'right' ? 'paddingRight' : 'paddingLeft']: side / CELL.w }
      const kids = text ? [h(k.Text, { wrap: 'truncate', weight: kind === 'bare' ? 'regular' : 'medium', ...ink }, text)] : []
      if (isDead) return taps.push(k.box(x, y, w, high, flex, ...kids))
      ui.hits.push({ key, x, y, w, h: high, press: button(key, x, y, w, high, label, action, flex, ...kids) })
    },
    // A button for the keyboard alone, where the pointer does something finer.
    keys: (...what) => isUnder || button(...what),
    // Buttons down a column that are only their words, which stand at `at`, each for w by high px drawn elsewhere:
    // one element each.
    column(x, y, w, high, pitch, list, at) {
      const kids = list.map(({ key, text, label, action }, n) => {
        const press = () => act(action)
        ui.hits.push({ key, x, y: y + n * pitch, w, h: high, press })
        return h(k.Button, { key, label, onPress: press }, text)
      })
      taps.push(k.box(at.x, at.y, at.w, 20, { flexDirection: 'column', rowGap: Math.max(0, pitch - 20) / CELL.h }, ...kids))
    },
  }
}

// The slim row at the top of a screen: the way back, where you are, and one more thing at the right.
export function header(pen, { x, y, w, h: high }, back, title, more) {
  const isShort = w < 250
  const side = isShort ? 32 : 92
  pen.tap('back', x - 8, y, side, high, isShort ? '' : back.text, back.action, { kind: 'bare', icon: 'back', label: `Back to ${back.text}` })
  if (more) pen.tap(more.key, x + w - 24, y, 32, high, '', more.action, { kind: 'bare', icon: more.icon, label: more.label })
  pen.text(x + side - 6, y + (high - 20) / 2, w - 2 * side + 12, title, { align: 'center', size: 'heading', weight: 'semibold' })
}

// Cool to hot, a colour for each word of the difficulty bar.
const RAMP = ['#2f9c95', '#83ba74', '#f2be52', '#e07a4d', '#c93f45']
const channel = (hex, at) => parseInt(hex.slice(at, at + 2), 16)
export function warmth(t) {
  const at = clamp(t, 0, 1) * (RAMP.length - 1)
  const n = Math.min(RAMP.length - 2, Math.floor(at))
  return `#${[1, 3, 5].map(c => Math.round(channel(RAMP[n], c) + (channel(RAMP[n + 1], c) - channel(RAMP[n], c)) * (at - n)).toString(16).padStart(2, '0')).join('')}`
}

// The difficulty bar, a picture of its own since it moves. `wish` is where the handle sits, null when nothing can be dragged.
export function meter(pen, { x, y, w, h: high }, heat, wish = null) {
  const pad = 14
  const mid = pad + high / 2
  const full = Math.max(high, w * clamp(heat, 0, 1))
  const at = pad + clamp(wish ?? 0, 0, 1) * w
  pen.add(pen.k.svg(x - pad, y - pad, w + 2 * pad, high + 2 * pad, [
    STYLE,
    `<defs><linearGradient id='w' gradientUnits='userSpaceOnUse' x1='${pad}' x2='${pad + w}'>${RAMP.map((c, i) => `<stop offset='${i / 4}' stop-color='${c}'/>`).join('')}</linearGradient>`,
    "<filter id='s' x='-20%' y='-200%' width='140%' height='500%'><feGaussianBlur stdDeviation='4'/></filter></defs>",
    rect(pad, pad, w, high, high / 2, "class='track'"),
    rect(pad, pad + 2, full, high, high / 2, "fill='url(#w)' filter='url(#s)' opacity='.55'"),
    rect(pad, pad, full, high, high / 2, "fill='url(#w)'"),
    rect(pad + 3, pad + 1.5, full - 6, high * 0.3, high * 0.15, "fill='#ffffff70'"),
    ...[1, 2, 3, 4].map(i => dot(pad + w * i / 5, mid, 1.3, w * i / 5 < full ? "fill='#ffffffa0'" : "class='faint'")),
    ...(wish === null ? [] : [
      dot(at, mid + 1.5, high / 2 + 5, "fill='#00000059' filter='url(#s)'"),
      dot(at, mid, high / 2 + 4.5, "fill='#fff' stroke='#0000001f'"),
      dot(at, mid, 3.5, `fill='${warmth(wish)}'`),
    ]),
  ].join('')))
  // The pointer slides the handle. A press of the button takes it to the next word, and from the last to the first.
  if (wish !== null) pen.keys('difficulty', x - 6, y + high / 2 - 14, w + 12, 28, `Difficulty: ${heatName(wish)}. Press for the next`,
    { type: 'difficulty', value: ((Math.min(4, Math.floor(wish * 5)) + 1) % 5) / 5 + 0.1 })
}
