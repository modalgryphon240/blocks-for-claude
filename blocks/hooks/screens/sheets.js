// What opens over play: the menu under its button, and a card when a game ends.
import { levelAt } from '../game/index.js'
import { THEMES } from '../game/puzzles.js'
import { panel, rect, star } from './art.js'
import { BACK, GOALS, doneOf, placeName, puzzleOf } from './play.js'
import { num, sum } from './parts.js'

export function drawSheet(pen, ui) {
  if (ui.sheet === 'menu') drawMenu(pen, ui)
  else drawCard(pen, ui, (ui.sheet === 'won' ? won : lost)(pen, ui))
}

// The app's own soft shadow under a floating panel.
const floating = (x, y, w, h, r) => [
  "<defs><filter id='f' x='-30%' y='-30%' width='160%' height='170%'><feGaussianBlur stdDeviation='12'/></filter></defs>",
  rect(x, y + 8, w, h, r, "class='shade' filter='url(#f)'"), rect(x, y + 2, w, h, r, "class='shade' opacity='.5'"), panel(x, y, w, h, r, "class='float'"),
]

function drawMenu(pen, ui) {
  const { game, geo: { head } } = ui
  const [text, screen] = BACK[game.mode]
  const list = [
    ['resume', 'Resume', 'play', { type: 'sheet', sheet: null }],
    ['restart', game.mode === 'endless' ? 'New game' : 'Restart', 'restart', { type: 'retry' }],
    ['help', 'How to play', 'help', { type: 'go', screen: 'help', page: 1 }],
    ['settings', 'Settings', 'settings', { type: 'go', screen: 'settings', page: 1 }],
    ['leave', `Leave to ${text}`, 'leave', { type: 'go', screen }],
  ]
  const w = 208
  const x = Math.round(head.x + head.w - w + 6)
  const y = Math.round(head.y + head.h + 4)
  // A click beside the menu closes it, as with the app's own.
  ui.hits.push({ key: 'beside', x: 0, y: 0, w: pen.k.W, h: pen.k.H, press: () => pen.act({ type: 'sheet', sheet: null }) })
  pen.art(...floating(x, y, w, list.length * 34 + 12, 12))
  list.forEach(([key, words, icon, action], n) => pen.tap(`menu ${key}`, x + 6, y + 6 + n * 34, w - 12, 34, words, action, { kind: 'bare', icon }))
}

// A card is a list of rows: [height, draw(x, y, w), goes first when the window is small].
function drawCard(pen, ui, rows) {
  const { sheet: area } = ui.geo
  const pad = area.w < 300 ? 14 : 20
  const gap = 16
  const highOf = list => sum(list.map(r => r[0])) + gap * (list.length - 1) + 2 * pad
  while (highOf(rows) > area.h && rows.some(r => r[2])) rows = rows.toSpliced(rows.findLastIndex(r => r[2]), 1)
  const w = Math.min(344, area.w)
  const high = highOf(rows)
  const x = Math.round(area.x + (area.w - w) / 2)
  let y = Math.round(area.y + Math.max(0, (area.h - high) / 2))
  pen.art(...floating(x, y, w, high, 16))
  y += pad
  for (const [rowHigh, drawRow] of rows) {
    drawRow(x + pad, y, w - 2 * pad)
    y += rowHigh + gap
  }
}

function won(pen, ui) {
  const { game, gain } = ui
  if (game.mode === 'puzzle') {
    const theme = THEMES[puzzleOf(game).theme]
    return [
      title(pen, game.isHelped ? 'Solved with help' : 'Solved'),
      rating(pen, gain),
      theme && [84, (x, y, w) => {
        pen.art(panel(x, y, w, 84, 10))
        pen.text(x + 12, y + 9, w - 24, theme.name, { weight: 'semibold' })
        pen.para(x + 12, y + 30, w - 24, 51, theme.blurb, { size: 'footnote', dimColor: true })
      }, true],
      choices(pen, ['next', 'Next puzzle', { type: 'next' }], ['again', 'Play again', { type: 'retry' }], ['list', 'All puzzles', { type: 'go', screen: 'puzzles' }]),
    ].filter(Boolean)
  }
  const { par, name } = levelAt(game.level)
  return [
    [48, (x, y, w) => pen.art(...[0, 1, 2].map(n => star(x + w / 2 + (n - 1) * 54, y + (n === 1 ? 22 : 28), n === 1 ? 22 : 18, n < gain.stars)))],
    title(pen, ['Done', 'Done', 'Nicely done', 'Beautifully done'][gain.stars], `Level ${game.level}, ${name}`),
    facts(pen, ['Score', num(game.score)], ['Hands', String(game.hands)], ['For 3 stars', String(par[0])]),
    choices(pen, ['next', 'Next level', { type: 'next' }], ['again', 'Play again', { type: 'retry' }], ['list', 'All levels', { type: 'go', screen: 'journey' }]),
  ]
}

const KIND = {
  journey: ['No room left', 'There was a way through.'],
  puzzle: ['Not quite', 'It has an answer. Look again.'],
  endless: ['No room left', 'A good run. On to the next.'],
}

function lost(pen, ui) {
  const { game, gain, save } = ui
  const { mode, goal, tools } = game
  const [words, kind] = KIND[mode]
  const again = ['again', mode === 'endless' ? 'New game' : 'Try again', { type: 'retry' }]
  const rewind = ['rewind', 'Rewind this hand', { type: 'rewind' }]
  const watch = ['answer', 'See the answer', { type: 'answer' }]
  return [
    title(pen, gain?.isBest ? 'A new best' : words, kind),
    mode === 'puzzle' ? rating(pen, gain)
      : mode === 'endless' ? facts(pen, ['Score', num(game.score)], ['Best', num(save.endless.best)], ['Lines', num(game.lines)])
      : facts(pen, ['Score', num(game.score)], [GOALS[goal.type].ask(goal.need), doneOf(game)]),
    choices(pen, ...(tools?.rewind > 0 ? [rewind, watch, again] : [again, watch])),
  ]
}

const title = (pen, words, under) => [under ? 49 : 28, (x, y, w) => {
  pen.text(x, y, w, words, { size: 'title', weight: 'semibold', align: 'center' })
  if (under) pen.text(x, y + 32, w, under, { size: 'footnote', dimColor: true, align: 'center' })
}]

// Figures side by side, each over what it is.
const facts = (pen, ...list) => [40, (x, y, w) => list.forEach(([name, value], n) => {
  const wide = w / list.length
  pen.group(x + n * wide, y, wide, 40, { flexDirection: 'column', alignItems: 'center', rowGap: 0.1 },
    [value, { size: 'heading', weight: 'semibold', tabular: true }], [name, { size: 'caption', dimColor: true }])
}), true]

const rating = (pen, { ratingFrom, ratingTo }) => [48, (x, y, w) => {
  const by = ratingTo - ratingFrom
  pen.text(x, y, w, String(ratingTo), { size: 'title', weight: 'semibold', align: 'center', tabular: true })
  pen.text(x, y + 30, w, by ? `Your rating, ${by > 0 ? 'up' : 'down'} ${Math.abs(by)}` : 'Your rating, unchanged',
    { size: 'footnote', align: 'center', ...(by > 0 ? { color: 'success' } : { dimColor: true }) })
}]

// The main choice across the card, the others side by side under it, with more room for longer words.
const choices = (pen, [mainKey, mainWords, mainAction], ...rest) => [80, (x, y, w) => {
  pen.tap(`sheet ${mainKey}`, x, y, w, 36, mainWords, mainAction, { kind: 'main' })
  const shares = rest.map(([, words]) => Math.max(13, words.length + 2))
  rest.forEach(([key, words, action], n) => {
    const wide = (w - 8 * (rest.length - 1)) * shares[n] / sum(shares)
    pen.tap(`sheet ${key}`, x, y + 44, wide, 36, words, action)
    x += wide + 8
  })
}]
