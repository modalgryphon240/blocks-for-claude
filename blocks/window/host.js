// Runs the game's drawing module in a plain page and paints its tree with the same CSS the app's painter uses.
import { CELL } from '../hooks/kit.js'

// The app's `h`: children are the arguments after the props, never a prop.
const flat = kids => kids.flat(Infinity).filter(kid => kid !== null && kid !== undefined && typeof kid !== 'boolean')
const element = type => ({ children = [], ...props } = {}) => {
  const kids = flat([children])
  return { type, props, children: type === 'Button' && !kids.length ? [props.label] : kids }
}
export const h = (type, props, ...children) => (typeof type === 'function' ? type : element(type))({ ...props, children: flat(children) })
globalThis.h = h
globalThis.Fragment = ({ children }) => children

// The browser plays an animation inside an image at 60 frames a second at best, so a picture that moves is drawn in the page, in a shadow root of its own.
const isMoving = v => v.type === 'Svg' && v.props.source.includes('@keyframes')
const TAGS = { Box: 'div', Text: 'span', Button: 'button', Svg: 'img' }
const elements = Object.fromEntries(['Box', 'Text', 'Button'].map(name => [name, element(name)])) // no Svg: the app draws h('Svg', …) but hands no element for it

// ---- the app's CSS for each element

const THEME = {
  text: 'text-primary', inverseText: 'on-primary', inactive: 'text-secondary', subtle: 'text-secondary',
  background: 'bg-accent', selectionBg: 'bg-accent', promptBorder: 'border-strong', promptBorderShimmer: 'border',
  error: 'text-danger', success: 'text-success', warning: 'text-warning', claude: 'fill-brand', claudeShimmer: 'fill-brand-hover',
  permission: 'text-accent', suggestion: 'text-accent', rate_limit_fill: 'fill-accent', rate_limit_empty: 'bg-accent',
  autoAccept: 'text-pro', skill: 'text-pro', merged: 'text-git-merged', planMode: 'text-success',
  userMessageBackground: 'surface-1', userMessageBackgroundHover: 'surface-2', composerSidebarBackground: 'surface-panel', clawd_background: 'surface-0',
}
const RAW = /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(rgb|hsl)a?\([\d\s.,%/]+\))$/i
const isColor = c => c in THEME || RAW.test(c)
const color = c => (c == null ? undefined : THEME[c] ? `var(--cds-${THEME[c]})` : RAW.test(c) ? c : 'currentColor')
const fill = c => (c != null && isColor(c) ? color(c) : undefined)
const dim = c => `color-mix(in srgb,${c} 60%,transparent)`

const set = (name, value) => (value == null ? '' : `${name}:${value};`)
const px = v => `${Math.round(v * 1000) / 1000}px`
const size = (v, cell) => (typeof v === 'number' ? px(v * cell) : v)
const space = (v, kind, cell) => (typeof v === 'string' ? `var(--cds-${kind}-${v})` : size(v, cell))
const edges = (p, name, kind) => {
  const side = (part, axis, cell) => set(`${name}-${part.toLowerCase()}`, space(p[name + part] ?? p[name + axis], kind, cell))
  return (p[name] === undefined ? '' : `${name}:${space(p[name], kind, CELL.h)} ${space(p[name], kind, CELL.w)};`)
    + side('Top', 'Y', CELL.h) + side('Bottom', 'Y', CELL.h) + side('Left', 'X', CELL.w) + side('Right', 'X', CELL.w)
}

const BORDER = {
  round: 'border-radius:calc(var(--cds-radius) + .25rem);', bold: 'border-width:2px;border-radius:var(--cds-radius);',
  double: 'border-style:double;border-width:3px;border-radius:var(--cds-radius);',
}
const borderCss = p => `border:1px solid var(--cds-border);${BORDER[p.borderStyle] ?? 'border-radius:var(--cds-radius);'}`
  + set('border-color', p.borderDimColor ? dim(color(p.borderColor) ?? 'var(--cds-border)') : color(p.borderColor))

const isAfloat = v => v.type === 'Box' && v.props.position === 'absolute'
const boxCss = ({ props: p, children }) => `display:flex;box-sizing:border-box;flex-direction:${p.flexDirection ?? 'row'};`
  + (p.position === 'absolute'
    ? `position:absolute;${set('top', size(p.top, CELL.h))}${set('bottom', size(p.bottom, CELL.h))}${set('left', size(p.left, CELL.w))}${set('right', size(p.right, CELL.w))}`
    : children.some(isAfloat) ? 'position:relative;' : '')
  + set('flex-grow', p.flexGrow) + set('flex-shrink', p.flexShrink) + set('flex-wrap', p.flexWrap)
  + set('align-items', p.alignItems) + set('align-self', p.alignSelf) + set('justify-content', p.justifyContent)
  + (p.gap === undefined ? '' : `gap:${space(p.gap, 'gap', CELL.h)} ${space(p.gap, 'gap', CELL.w)};`)
  + set('column-gap', space(p.columnGap, 'gap', CELL.w)) + set('row-gap', space(p.rowGap, 'gap', CELL.h))
  + set('width', size(p.width, CELL.w)) + set('height', size(p.height, CELL.h))
  + set('min-width', size(p.minWidth, CELL.w)) + set('min-height', size(p.minHeight, CELL.h))
  + edges(p, 'margin', 'gap') + (p.borderStyle ? 'padding:var(--cds-pad-md) var(--cds-pad-lg);' : '') + edges(p, 'padding', 'pad')
  + (p.borderStyle ? borderCss(p) : '') + set('background-color', fill(p.backgroundColor)) + set('overflow', p.overflow)
  + (p.blur > 0 && p.blur <= 4 ? `filter:blur(${px(p.blur * CELL.w)});` : '') + (p.display === 'none' ? 'display:none;' : '')

const isCard = v => v?.type === 'Button' && v.children.some(kid => kid.type === 'Box')
const textCss = (p, isNested) => (p.inverse
  ? `color:${fill(p.backgroundColor) ?? 'var(--cds-surface-0)'};background-color:${fill(p.color) ?? 'var(--cds-text-primary)'};${p.dimColor ? 'opacity:.6;' : ''}`
  : set('color', p.dimColor ? (fill(p.color) ? dim(fill(p.color)) : 'var(--dim-ink,var(--cds-text-secondary))') : color(p.color))
    + (fill(p.color) ? `--dim-ink:${dim(fill(p.color))};` : '') + set('background-color', fill(p.backgroundColor)))
  + (p.size ? `font-size:var(--cds-font-size-${p.size});line-height:var(--cds-leading-${p.size});` : '')
  + (p.size === 'title' ? 'font-family:var(--cds-font-sans-display);' : '')
  + (p.weight || p.bold ? `font-weight:var(--cds-font-weight-${p.weight ?? 'semibold'});` : '')
  + (p.tabular ? 'font-variant-numeric:tabular-nums;' : '') + (p.italic ? 'font-style:italic;' : '') + (p.underline ? 'text-decoration:underline;' : '')
  + (isNested ? '' : p.wrap === undefined || p.wrap === 'wrap' ? 'white-space:pre-wrap;overflow-wrap:anywhere;'
    : `display:inline-block;max-width:100%;white-space:pre;overflow:hidden;min-width:0;${p.wrap === 'clip' ? '' : 'text-overflow:ellipsis;'}`)

const CARD = 'display:flex;flex-direction:column;max-width:100%;overflow:clip;text-align:start;overflow-wrap:break-word;outline-offset:-2px;'
const cssOf = (v, parent) => {
  if (v.type === 'Button') return `${isCard(v) ? CARD : ''}white-space:pre-wrap`
  if (v.type === 'Svg') return `display:block;flex-shrink:0;max-width:100%;border:0;${set('width', size(v.props.width, 1))}${set('height', size(v.props.height, 1))}`
  const own = v.type === 'Box' ? boxCss(v) : textCss(v.props, parent?.type === 'Text' || (parent?.type === 'Button' && !isCard(parent)))
  return isCard(parent) ? `max-width:100%;${parent.children.length === 1 ? 'flex-grow:1;' : ''}${own}` : own
}

// What the app's page gives everything inside a game, buttons included: they have no look of their own.
const SHEET = new CSSStyleSheet()
SHEET.replaceSync(`
[data-game] { display: flex; flex-direction: column; min-width: 0; outline: none; touch-action: none; user-select: none; contain: layout paint;
  font: var(--cds-font-weight-regular) var(--cds-font-size-body)/var(--cds-leading-body) var(--cds-font-sans); color: var(--cds-text-primary) }
[data-game] * { box-sizing: border-box; margin: 0; padding: 0; border: 0 solid }
[data-game] button { font: inherit; letter-spacing: inherit; color: inherit; background: none }
[data-game] :where(button):focus-visible { outline: 2px solid var(--cds-fill-accent) }
[data-game] :where(button) { outline-offset: 2px }`)

// ---- painting: children are matched by place and kind, as the app does, and only what changed is written

const isWords = v => typeof v !== 'object'
const PICTURE = ['source', 'alt', 'width', 'height']
const isSame = (a, b) => (isWords(a) || isWords(b) ? isWords(a) === isWords(b)
  : a.type === b.type && (a.type === 'Button' ? a.props.key === b.props.key : a.type !== 'Svg' || PICTURE.every(k => a.props[k] === b.props[k])))

function paint(node, v, old, parent) {
  if (isWords(v)) {
    if (v !== old) node.data = v
    return
  }
  if (v.type === 'Svg' && old) return
  v.css = cssOf(v, parent)
  if (v.css !== old?.css) node.style.cssText = v.css
  if (v.type === 'Button') {
    const { key, label, onPress } = v.props
    if (!old) {
      node.type = 'button'
      node.dataset.key = key
    }
    if (label !== old?.props.label) node.ariaLabel = label
    node.onclick = () => onPress?.()
  }
  if (v.type === 'Svg') {
    const { source, alt } = v.props
    if (IS_PREVIEW && isBadPicture(source)) complain(`the picture "${alt}", it would show its alt text instead: ${source.slice(0, 200)}`)
    if (isMoving(v)) {
      if (alt) Object.assign(node, { role: 'img', ariaLabel: alt })
      node.attachShadow({ mode: 'open' }).innerHTML = `<style>svg{display:block;width:100%;height:100%}</style>${source}`
      return
    }
    node.draggable = false
    node.alt = alt
    node.src = `data:image/svg+xml,${encodeURIComponent(source)}`
    return
  }
  paintKids(node, v, old)
}

function paintKids(node, v, old) {
  const before = old?.children ?? []
  v.children.forEach((kid, n) => {
    const was = before[n]
    if (was !== undefined && isSame(was, kid)) return paint(node.childNodes[n], kid, was, v)
    const made = isWords(kid) ? document.createTextNode('') : document.createElement(isMoving(kid) ? 'div' : TAGS[kid.type])
    paint(made, kid, undefined, v)
    if (was === undefined) node.append(made)
    else node.childNodes[n].replaceWith(made)
  })
  for (let n = before.length; n > v.children.length; n--) node.lastChild.remove()
}

// ---- what the app refuses, said in the console so that a preview shows it

const said = new Set()
function complain(text) {
  if (!said.has(text)) console.error(`The app would refuse this: ${text}`)
  said.add(text)
}

// Not well-formed, or holding what the app keeps out of pictures.
const isBadPicture = source => /data:/i.test(source)
  || new DOMParser().parseFromString(source, 'image/svg+xml').querySelector('parsererror,font,style>*') !== null
const isLength = v => v === undefined || (v > 0 && v <= 4096)

const OFFSETS = ['top', 'left', 'right', 'bottom']

function check(tree) {
  const keys = new Set()
  let count = 0
  let blurs = 0
  let bare = 0
  const walk = (v, depth, isInBlur, isInButton) => {
    if (isWords(v)) return
    const { type, props: p, children } = v
    const isBlurred = type === 'Box' && p.blur !== undefined
    count++
    if (!children.length) bare++
    if (depth > 32) complain('more than 32 elements deep')
    if (!TAGS[type]) complain(`<${type}>, only Box, Text, Button and Svg are drawn`)
    if (type === 'Svg') {
      if (typeof p.alt !== 'string' || !p.source || p.source.length > 131072) complain(`the picture "${p.alt}" needs an alt and 1 to 131,072 characters of source`)
      if (!isLength(p.width) || !isLength(p.height)) complain(`the picture "${p.alt}" is ${p.width} by ${p.height}, a side goes from over 0 to 4096`)
      if (isInButton) complain(`the picture "${p.alt}" is inside a Button`)
    }
    if (type === 'Button') {
      if (!p.key || !p.label || !p.onPress) complain(`a Button needs a key, a label and onPress (key "${p.key}", label "${p.label}")`)
      if (keys.has(p.key)) complain(`two Buttons with the key "${p.key}"`)
      if (isInBlur || isInButton) complain(`the Button "${p.key}" is inside a ${isInBlur ? 'blurred box' : 'Button'}`)
      keys.add(p.key)
    }
    if (isInButton && type === 'Box' && (isBlurred || isAfloat(v) || OFFSETS.some(k => p[k] !== undefined) || Object.values(p).some(n => n < 0))) {
      complain('a box inside a Button that is blurred, placed (position, top, left, right, bottom) or has a negative number')
    }
    if (isInBlur && (isBlurred || p.overflow === 'hidden')) complain(`${isBlurred ? 'a second blur' : "overflow: 'hidden'"} inside a blurred box`)
    if (isBlurred && ++blurs > 4) complain('more than 4 blurred boxes')
    if (isBlurred && !(p.blur >= 0 && p.blur <= 4)) complain(`blur ${p.blur}, it goes from 0 to 4`)
    if (isBlurred && !isAfloat(v) && !children.some(isAfloat)) complain("a blurred box that is not position: 'absolute' and holds none that is")
    for (const c of [p.color, p.backgroundColor, p.borderColor]) if (c != null && !isColor(c)) complain(`the colour "${c}"`)
    for (const kid of children) walk(kid, depth + 1, isInBlur || isBlurred, isInButton || type === 'Button')
  }
  walk(tree, 1, false, false)
  if (count > 20000) complain(`${count} elements, over 20,000`)
  const length = JSON.stringify(tree).length - bare * ',"children":[]'.length // the app leaves empty lists out
  if (length > 100000) complain(`a drawing of ${length} characters, over 100,000`)
}

// ---- the module's surface

const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', PageUp: 'pageup', PageDown: 'pagedown', Home: 'home', End: 'end',
  Enter: 'return', Backspace: 'backspace', Delete: 'delete', ' ': 'space',
}
const BUTTONS = ['left', 'middle', 'right']
const HELD = { 1: 'left', 4: 'middle', 2: 'right' }
const CHECK_EVERY = 30 // drawings
const IS_PREVIEW = location.pathname.startsWith('/dev/') // who plays has no use for the checks, and they slow a drop

// Draws `Module` (the game's default export) inside `root`. Returns { setProps }.
export function mount(root, Module, props, onPost = () => {}) {
  let state
  let tree
  let frame
  let drawn = 0
  let last = { x: 0, y: 0 }
  let pointer = () => {}
  let key = () => {}
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const surface = {
    elements, beneath: [], columns: 0, rows: 0,
    get state() { return state },
    get isWindowFocused() { return document.hasFocus() },
    get isMotionReduced() { return still.matches },
    setState(next) { state = next; draw() },
    every(ms, fn) { const id = setInterval(fn, Math.max(16, ms)); return () => clearInterval(id) },
    onPointer(fn) { pointer = fn; return () => { pointer = () => {} } },
    onKey(fn) { key = fn; return () => { key = () => {} } },
    post(data) {
      const { length } = JSON.stringify(data)
      if (length > 100000) complain(`a post of ${length} characters, over 100,000`)
      onPost(data)
    },
  }

  function draw() {
    frame ??= requestAnimationFrame(() => {
      frame = undefined
      const next = Module(props, surface)
      if (IS_PREVIEW && drawn++ % CHECK_EVERY === 0) check(next)
      const focused = document.activeElement?.closest('[data-game] button')?.dataset.key
      const now = { children: [next] }
      paintKids(root, now, tree)
      tree = now
      if (focused && !root.contains(document.activeElement)) {
        (root.querySelector(`button[data-key="${CSS.escape(focused)}"]`) ?? root).focus({ preventScroll: true }) // a pressed button may be gone: the game takes the keys
      }
    })
  }

  const isOnButton = e => e.target.closest('button') !== null
  const send = (type, e, button) => {
    let fine
    if (type !== 'enter' && type !== 'leave') {
      const r = root.getBoundingClientRect()
      fine = { x: (e.clientX - r.left - root.clientLeft) / CELL.w, y: (e.clientY - r.top - root.clientTop) / CELL.h }
      last = { x: Math.floor(fine.x), y: Math.floor(fine.y) }
    }
    pointer({
      type, ...last, ...(fine && { fine }), ...(button && { button }),
      ...(e.shiftKey && { shift: true }), ...(e.altKey && { alt: true }), ...(e.ctrlKey && { ctrl: true }),
    })
  }
  root.addEventListener('pointerdown', e => {
    if (isOnButton(e)) return
    e.preventDefault()
    root.focus({ preventScroll: true })
    try { root.setPointerCapture(e.pointerId) } catch {} // an event made up by a test has no pointer
    send('down', e, BUTTONS[e.button])
  })
  root.addEventListener('pointermove', e => {
    if (!isOnButton(e) || root.hasPointerCapture(e.pointerId)) send('move', e, HELD[e.buttons])
  })
  root.addEventListener('pointerup', e => {
    if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId)
    else if (isOnButton(e)) return
    send('up', e, BUTTONS[e.button])
  })
  root.addEventListener('pointerenter', e => send('enter', e))
  root.addEventListener('pointerleave', e => send('leave', e))
  root.addEventListener('keydown', e => {
    const name = KEYS[e.key] ?? (e.key.length === 1 ? e.key : null)
    if (e.target !== root || !name) return
    e.preventDefault()
    key({ key: name, ...(e.ctrlKey && { ctrl: true }), ...(e.shiftKey && { shift: true }), ...((e.metaKey || e.altKey) && { meta: true }) })
  })
  root.tabIndex = 0
  root.dataset.game = ''
  if (!document.adoptedStyleSheets.includes(SHEET)) document.adoptedStyleSheets.push(SHEET)
  still.addEventListener('change', draw)
  addEventListener('focus', draw)
  addEventListener('blur', draw)
  new ResizeObserver(([{ contentRect: r }]) => {
    surface.columns = Math.floor((r.width + 1 / 64) / CELL.w)
    surface.rows = Math.floor((r.height + 1 / 64) / CELL.h)
    draw()
  }).observe(root)
  return { setProps(next) { props = next; draw() } }
}
