// Effects: what happened and when it began, as plain data, and the keyframes that play it inside a picture.
import { N } from '../game/rules.js'

export const clamp = t => Math.min(1, Math.max(0, t))
export const ease = t => 1 - (1 - clamp(t)) ** 3
export const noise = n => {
  const v = Math.sin(n * 127.1 + 3.7) * 43758.5453
  return v - Math.floor(v)
}

// ms after a drop at which its clear reaches a cell: it runs outward from the piece.
export const reach = ({ from }, i) => 20 + 14 * Math.hypot(Math.floor(i / N) - from[0], (i % N) - from[1])
// ms after a drop at which the nth drifted block appears: once the clear is over.
export const driftAt = ({ lines }, n) => (lines ? 260 : 90) + n * 50

const SPAN = { intro: 800, deal: 400, back: 160, won: 3100, lost: 1800 } // lost outlasts the drop before it, which would otherwise play again

export function startFx(fx, what, now) {
  if (what.kind) {
    const t0 = what.kind === 'lost' ? Math.max(now, 450 + (fx.findLast(f => f.lines)?.t0 ?? 0)) : now // the last clear plays to its end first
    return [...(what.kind === 'intro' ? [] : fx.filter(f => f.kind !== what.kind)), { ...what, t0, ms: SPAN[what.kind] }]
  }
  const { placed, rows, cols, drift } = what
  const mean = part => placed.reduce((sum, i) => sum + part(i), 0) / placed.length
  const lines = rows.length + cols.length
  const f = { ...what, kind: 'put', t0: now, lines, from: [mean(i => Math.floor(i / N)), mean(i => i % N)] }
  f.ms = Math.max(lines ? 1000 : 260, driftAt(f, drift.length) + 320)
  // A new drop ends the one before it, all but its words.
  return [...fx.map(o => (o.kind === 'put' ? { ...o, kind: 'words' } : o)), f]
}

export const liveFx = (fx, now) => fx.filter(f => now < f.t0 + f.ms)

// Whether a drawing at `now` differs from the one at `last`: an effect began or ended, or moves boxes. All else plays inside its picture.
// The shake and the words of a clear move at its beginning, and the words again as they go.
export const isAstir = (fx, last, now) => fx.some(({ kind, lines, t0, ms }) =>
  kind === 'back' || (lines && (now < t0 + 450 || now > t0 + 800)) || [t0, t0 + ms].some(t => t > last && t <= now))

// The animations that make each move: how they run, and their keyframes. --x, --y and the like come from the element.
const MOVES = {
  pop: [['.38s cubic-bezier(.3,1.6,.5,1)', 'from{scale:0;opacity:0}35%{opacity:1}']],
  lift: [['.12s cubic-bezier(.3,1.5,.5,1)', 'from{translate:0 var(--y);scale:var(--s)}']],
  slide: [['.08s cubic-bezier(.2,.7,.3,1)', 'from{translate:var(--x) var(--y)}']],
  land: [['.17s', 'from{translate:var(--x) var(--y);animation-timing-function:cubic-bezier(.4,0,.9,.6)}30%{translate:0 0;scale:.92;animation-timing-function:cubic-bezier(.3,1.9,.5,1)}']], // falls, is squashed, springs back
  flash: [['.16s ease-out', 'from,to{opacity:0}12%{opacity:1}']],
  burst: [['.24s', '26%{scale:1.12;animation-timing-function:cubic-bezier(.6,0,.9,.6)}to{scale:0;rotate:14deg}']],
  glow: [['.42s ease-out', 'from,to{opacity:0}16%{opacity:1}']],
  // Up and down is a move of its own round the rest: in a page, Edge and Chrome drop the others from an element that also animates its transform.
  toss: [['.55s', 'from{animation-timing-function:cubic-bezier(.2,.7,.6,1)}30%{translate:0 var(--u);animation-timing-function:cubic-bezier(.5,0,.85,.6)}to{translate:0 var(--y)}']],
  shard: [
    ['.55s cubic-bezier(.12,.62,.4,1)', 'to{translate:var(--x) 0}'],
    ['.55s ease-in', 'from{scale:0}1%{scale:var(--s)}to{scale:0;rotate:var(--r)}'],
  ],
  flutter: [['var(--l)', 'from{animation-timing-function:cubic-bezier(.1,.7,.5,1)}30%{translate:0 var(--u);animation-timing-function:cubic-bezier(.4,.1,.8,.7)}to{translate:0 var(--y)}']],
  confetti: [
    ['var(--l) cubic-bezier(.08,.7,.3,1)', 'to{translate:var(--x) 0}'],
    ['var(--l) linear', 'from,to{opacity:0}2%,80%{opacity:1}to{rotate:var(--r)}'],
    ['.34s ease-in-out infinite alternate', 'to{scale:1 .15}'],
  ],
  rise: [['.28s cubic-bezier(.25,1.5,.45,1)', 'from{translate:0 var(--y);scale:.6;opacity:0}30%{opacity:1}']],
  breathe: [['1.4s ease-in-out 4', '50%{opacity:.35}']],
  grey: [['.5s ease-out', 'to{filter:grayscale(.92) opacity(.58)}']],
}
export const GREY = "style='filter:grayscale(.92) opacity(.58)'" // where `grey` ends

// Something that moves, `ms` after its picture was made.
export const move = (name, ms, inside, vars = '') => `<g class='${name}' style='--d:${Math.round(ms)}ms${vars}'>${inside}</g>`

// The rules for just the moves some markup makes.
export function movesFor(body) {
  const rules = Object.entries(MOVES).filter(([name]) => body.includes(`class='${name}'`)).map(([name, parts]) =>
    `.${name}{animation:${parts.map(([how], n) => `${name}${n} ${how} both`)}}${parts.map(([, frames], n) => `@keyframes ${name}${n}{${frames}}`).join('')}`)
  return rules.length ? `<style>*{transform-box:fill-box;transform-origin:center}${rules.join('')}[style]{animation-delay:var(--d)}</style>` : ''
}
