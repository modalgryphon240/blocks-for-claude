// The drawing module: what is on screen, the pointer, the keys and the clock.
import { answer, canPlace, finish, hint, isKey, newGame, newSave, place, readSave, rewind, setDifficulty, undo } from './game/index.js'
import { PUZZLES, pickPuzzle } from './game/puzzles.js'
import { N, SHAPES, drop, linesAt } from './game/rules.js'
import { CELL, makeKit } from './kit.js'
import { isAstir, liveFx, startFx } from './look/index.js'
import { draw, layout } from './screens/index.js'

const FRAME = 16 // ms
const REACH = 0.85 // how far, in cells, a piece is pulled to the nearest place it fits
const TAP = 5 // px: less movement than this is a click, and the piece then follows the pointer
const GLIDE = 620 // ms for a piece to travel in a replay
const PAUSE = 560 // ms between two pieces of a replay
const NO_LINES = { rows: [], cols: [] }
const ENTER = 900 // ms a screen or sheet may take to glide in
const POST_GAP = 40 // ms between two posts: a post replaces one the app has not delivered yet

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const inside = (b, x, y, pad = 0) => b && x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad
const smooth = t => t * t * (3 - 2 * t)

export default function Blocks(props, surface) {
  const app = surface.state?.app ?? boot(props, surface)
  if (props.rev !== app.rev) load(app, props.save, props.rev) // another window played on: take its progress
  const k = makeKit(surface)
  if (!k.W || !k.H) return h(k.Box, {})
  const paint = () => {
    const { ui } = app
    Object.assign(ui, { seat: props.seat, canPopOut: props.canPopOut === true, isStill: surface.isMotionReduced, now: Date.now(), hits: [] })
    ui.geo = layout(k.W, k.H, ui)
    return draw(k, ui, app.act)
  }
  // The app hides the pointer from us over a button, so a clear box on top takes it and press() finds the button below.
  const game = h(k.Box, { width: surface.columns, height: surface.rows, overflow: 'hidden' }, ...safely(app, paint, paint), k.box(0, 0, k.W, k.H, {}))
  return h(k.Box, { width: '100%', justifyContent: 'center' }, game) // the part of a column left over goes to both sides
}

// The app drops a module that throws. So a fault gives up the game at hand and goes Home, with all other progress kept.
function safely(app, run, again) {
  try {
    return run()
  } catch (error) {
    console.error(error)
    const { save, game } = app.ui
    load(app, game ? { ...save, games: { ...save.games, [game.mode]: null } } : save, app.rev)
    app.out = {}
    return again?.()
  }
}

function boot(props, surface) {
  const app = { stop: null, last: Date.now(), posted: 0 }
  app.redraw = () => {
    if (app.out && Date.now() - app.posted >= POST_GAP) {
      surface.post({ save: app.ui.save, ...app.out }) // the whole save every time, so a replaced post loses nothing
      app.posted = Date.now()
      app.out = null
    }
    surface.setState({ app })
  }
  app.wake = () => {
    if (!app.stop) {
      app.last = Date.now()
      app.stop = surface.every(FRAME, () => safely(app, () => tick(app), app.redraw))
    }
    app.redraw()
  }
  app.act = action => {
    safely(app, () => ACTS[action.type](app, action))
    app.wake()
  }
  load(app, props.save, props.rev)
  app.wake()
  surface.onPointer(e => safely(app, () => onPointer(app, e), app.wake))
  surface.onKey(e => safely(app, () => onKey(app, e), app.wake))
  return app
}

function load(app, save, rev) {
  Object.assign(app, { rev, out: null, later: [], replay: null, isSliding: false })
  app.ui = {
    screen: 'home', openedAt: Date.now(), sheet: null, sheetAt: 0, page: 0, now: Date.now(), save: readSave(save), game: null, geo: null,
    asking: null, hits: [], hot: null, pressed: null, drag: null, hover: null, hint: null, note: null, isReplay: false, gain: null, shown: { score: 0, heat: 0 }, fx: [],
  }
}

// ---- the clock: runs only while something moves

function tick(app) {
  const { ui } = app
  const now = Date.now()
  const passed = Math.min(100, now - app.last)
  const isMoving = isAstir(ui.fx, app.last, now)
  app.last = ui.now = now
  ui.fx = liveFx(ui.fx, now)
  const due = app.later.filter(l => l.at <= now)
  app.later = app.later.filter(l => l.at > now)
  for (const l of due) l.run()
  if (app.replay) stepReplay(app, now)
  const isEasing = easeShown(ui, passed) || now - Math.max(ui.openedAt, ui.sheetAt) < ENTER
  if (!ui.fx.length && !app.later.length && !app.replay && !app.out && !isEasing) {
    app.stop()
    app.stop = null
  }
  // The app checks and lays out the whole drawing each time, so it gets one only when something in it has changed.
  if (isMoving || isEasing || due.length || app.replay || app.out) app.redraw()
}

function easeShown(ui, passed) {
  if (!ui.game) return false
  const { score, heat } = ui.game
  const was = ui.shown
  const near = (from, to, ms, snap) =>
    (ui.isStill || Math.abs(to - from) <= snap ? to : from + (to - from) * (1 - Math.exp(-passed / ms)))
  ui.shown = { score: near(ui.shown.score, score, 80, 0.6), heat: near(ui.shown.heat, heat, 120, 0.003) }
  return ui.shown.score !== was.score || ui.shown.heat !== was.heat
}

const later = (app, ms, run) => app.later.push({ at: Date.now() + ms, run })
const effect = (app, what, delay = 0) => { app.ui.fx = startFx(app.ui.fx, what, Date.now() + delay) }

function note(app, text) {
  app.ui.note = text
  later(app, 2600, () => { if (app.ui.note === text) app.ui.note = null })
}

function keep(app) {
  const { ui } = app
  const { game } = ui
  if (game && !ui.isReplay) {
    ui.save = { ...ui.save, games: { ...ui.save.games, [game.mode]: game.status === 'play' ? game : null } }
  }
  app.out ??= {}
}

const openSheet = (app, sheet) => Object.assign(app.ui, { sheet, sheetAt: Date.now(), drag: null })

// ---- what the buttons do

const isPlaying = app => {
  const { ui } = app
  return ui.screen === 'play' && !ui.sheet && !app.replay && ui.game?.status === 'play' && ui.geo.board !== null // a widget shows no board
}

function show(app, game) {
  const { ui } = app
  app.later = []
  app.replay = null
  Object.assign(ui, {
    screen: 'play', openedAt: Date.now(), sheet: null, game, drag: null, hint: null, note: null, isReplay: false, gain: null, fx: [],
    shown: { score: game.score, heat: 0 },
  })
  effect(app, { kind: 'intro' })
  effect(app, { kind: 'deal' }, ui.isStill ? 0 : 420)
}

function start(app, what) {
  show(app, newGame(what, Date.now() >>> 0))
  keep(app)
}

const ACTS = {
  go(app, { screen, page }) {
    const { ui } = app
    app.later = []
    if (app.replay) ui.game = app.replay.back // the game as it was, not the answer half shown
    app.replay = null
    if (screen !== ui.screen) ui.openedAt = Date.now()
    Object.assign(ui, { screen, page: page ?? 0, sheet: null, drag: null, hint: null, note: null, isReplay: false, asking: null, fx: [] })
  },
  play(app, { mode, level, puzzle }) {
    const { save } = app.ui
    if (mode === 'endless') start(app, { mode, difficulty: save.endless.difficulty })
    else if (mode === 'journey') start(app, { mode, level: level ?? save.journey.open })
    else start(app, { mode, puzzle: PUZZLES.find(p => p.id === puzzle) ?? pickPuzzle(save) })
  },
  resume(app, { mode }) {
    const game = app.ui.save.games[mode]
    if (game) show(app, game)
    else ACTS.play(app, { mode })
  },
  jump: app => start(app, { mode: 'puzzle', puzzle: pickPuzzle(app.ui.save) }),
  retry: app => ACTS.play(app, app.ui.game),
  next(app) {
    const { game } = app.ui
    if (game.mode === 'journey') ACTS.play(app, { mode: 'journey', level: game.level + 1 })
    else if (game.mode === 'puzzle') ACTS.jump(app)
    else ACTS.play(app, { mode: 'endless' })
  },
  undo(app) {
    if (!isPlaying(app)) return
    const { ui } = app
    ui.game = undo(ui.game)
    Object.assign(ui, { drag: null, hint: null })
    keep(app)
  },
  rewind(app) {
    const { ui } = app
    app.later = []
    ui.game = rewind(ui.game)
    if (ui.game.status !== 'play') return
    Object.assign(ui, { sheet: null, drag: null, hint: null, gain: null, fx: [] })
    effect(app, { kind: 'deal' })
    keep(app)
  },
  hint(app) {
    if (!isPlaying(app)) return
    const { ui } = app
    const { game, step } = hint(ui.game)
    ui.game = game
    ui.hint = step && { ...step, at: Date.now() }
    if (!step) note(app, ui.game.tools?.hint === 0 ? 'No hints left' : 'No answer from here. Undo a move')
    keep(app)
  },
  answer: app => startReplay(app),
  sheet(app, { sheet }) {
    openSheet(app, sheet)
  },
  difficulty(app, { value }) {
    const { ui } = app
    const difficulty = clamp(value, 0, 1)
    ui.save = { ...ui.save, endless: { ...ui.save.endless, difficulty } }
    if (ui.screen === 'play' && ui.game.mode === 'endless') ui.game = setDifficulty(ui.game, difficulty)
    keep(app)
  },
  window(app) {
    keep(app)
    app.out = { ...app.out, ask: app.ui.seat === 'window' ? 'pane' : 'window' }
  },
  reset(app) {
    app.ui.save = { ...newSave(), keys: app.ui.save.keys } // a setting, not progress
    app.ui.game = null
    keep(app)
  },
  ask(app, { job }) {
    app.ui.asking = app.ui.asking === job ? null : job
  },
  usualKeys(app) {
    app.ui.asking = null
    app.ui.save = { ...app.ui.save, keys: newSave().keys }
    keep(app)
  },
}

function put(app, slot, r, c) {
  const { ui } = app
  const { game, events } = place(ui.game, slot, r, c)
  effect(app, { ...events, x: ui.drag.x, y: ui.drag.y })
  Object.assign(ui, { game, drag: null, hint: null, note: null })
  const isBig = events.cleared.length > 0 || events.cracked.length > 0
  if (events.isDealt) effect(app, { kind: 'deal' }, isBig && !ui.isStill ? 90 : 30)
  if (game.status !== 'play') end(app, isBig)
  keep(app)
}

function end(app, isBig) {
  const { ui } = app
  const { status } = ui.game
  const { save, gain } = finish(ui.save, ui.game)
  Object.assign(ui, { save, gain })
  const wait = ui.isStill ? 0 : isBig ? 420 : 120
  effect(app, { kind: status }, wait)
  later(app, wait + (ui.isStill ? 300 : 1000), () => openSheet(app, status))
}

// ---- watching the answer

function startReplay(app) {
  if (app.replay) return
  const { ui } = app
  const { game, steps } = answer(ui.game)
  if (!steps?.length) return
  app.later = []
  app.replay = { back: ui.game, steps, k: 0, at: Date.now() + PAUSE }
  Object.assign(ui, { game: { ...game, status: 'play' }, sheet: null, drag: null, hint: null, note: null, isReplay: true, fx: [] })
  effect(app, { kind: 'deal' })
}

function stepReplay(app, now) {
  const { ui, replay } = app
  const step = replay.steps[replay.k]
  if (!step) {
    if (now > replay.at + PAUSE) stopReplay(app)
    return
  }
  const { board, tray } = ui.geo
  if (!board) return stopReplay(app)
  const piece = ui.game.hand[step.slot]
  const s = SHAPES[piece.shape]
  const t = ui.isStill ? 1 : (now - replay.at) / GLIDE
  if (now < replay.at) return
  if (t < 1) {
    const from = tray[step.slot]
    const e = smooth(t)
    const mix = (a, b) => a + (b - a) * e
    ui.drag = {
      slot: step.slot, by: 'pointer', at: replay.at, r: step.r, c: step.c, isOk: t > 0.5,
      x: mix(from.x + (from.w - s.w * board.cell) / 2, board.x + step.c * board.cell),
      y: mix(from.y + (from.h - s.h * board.cell) / 2, board.y + step.r * board.cell),
      lit: t > 0.5 ? linesAt(ui.game.board, piece.shape, step.r, step.c) : NO_LINES,
    }
    return
  }
  const d = drop(ui.game.board, piece.shape, step.r, step.c, piece.tone, piece.gems)
  const events = {
    ...d, slot: step.slot, piece, r: step.r, c: step.c, points: 0, streak: 0, drift: [], isDealt: false, status: 'play',
    isBoardEmpty: d.board.tone.every(v => v <= 0),
  }
  const hand = ui.game.hand.with(step.slot, null)
  const isDone = hand.every(p => p === null) && ui.game.next.length > 0
  ui.game = { ...ui.game, board: d.board, hand: isDone ? ui.game.next[0] : hand, next: isDone ? ui.game.next.slice(1) : ui.game.next }
  effect(app, { ...events, x: ui.drag?.x, y: ui.drag?.y })
  ui.drag = null
  if (isDone) effect(app, { kind: 'deal' }, 200)
  replay.k++
  replay.at = now + PAUSE
}

function stopReplay(app) {
  const { ui } = app
  const { back } = app.replay
  app.replay = null
  Object.assign(ui, { game: back, isReplay: false, fx: [] })
  openSheet(app, back.status === 'play' ? null : back.status)
}

// ---- the pointer

function onPointer(app, e) {
  const { ui } = app
  if (!ui.geo) return
  if (e.type === 'enter') {
    app.out ??= {} // a post makes the pane measure its height again
    return app.wake()
  }
  if (e.type === 'leave') return hover(app, null)
  const x = (e.fine?.x ?? e.x + 0.5) * CELL.w
  const y = (e.fine?.y ?? e.y + 0.5) * CELL.h
  if (e.type === 'down') down(app, x, y, e.button)
  else if (e.type === 'up') up(app, x, y)
  else if (app.isSliding) slide(app, x)
  else if (ui.drag?.by === 'pointer' && !app.replay) {
    aim(app, x, y)
    app.redraw()
  } else hover(app, x, y)
}

const hitAt = (ui, x, y) => ui.hits.findLast(b => inside(b, x, y))

function hover(app, x, y) {
  const { ui } = app
  const hot = x === null ? null : hitAt(ui, x, y)?.key ?? null
  const slot = x === null || hot !== null || !isPlaying(app) ? -1 : ui.geo.tray.findIndex((t, k) => ui.game.hand[k] && inside(t, x, y))
  const next = slot < 0 ? null : slot
  if (next === ui.hover && hot === ui.hot) return
  Object.assign(ui, { hover: next, hot })
  app.redraw()
}

function down(app, x, y, button) {
  const { ui } = app
  app.isSliding = false // the release before may never have reached us
  ui.pressed = null
  if (button && button !== 'left') return putBack(app)
  if (app.replay && !hitAt(ui, x, y)) {
    stopReplay(app)
    return app.wake()
  }
  if (ui.drag?.isHeld) return letGo(app)
  const hit = hitAt(ui, x, y)
  if (hit) {
    ui.pressed = hit.key
    return app.redraw()
  }
  const canSlide = (ui.screen === 'home' || (ui.screen === 'play' && ui.game.mode === 'endless')) && !ui.sheet
  if (canSlide && inside(ui.geo.bar, x, y, 10)) {
    app.isSliding = true
    return slide(app, x)
  }
  if (!isPlaying(app)) return
  const slot = ui.geo.tray.findIndex((t, k) => ui.game.hand[k] && inside(t, x, y))
  if (slot < 0) return
  const t = ui.geo.tray[slot]
  const s = SHAPES[ui.game.hand[slot].shape]
  const part = (at, size, from, room) => clamp((at - from - (room - size) / 2) / size, 0, 1)
  ui.drag = {
    slot, by: 'pointer', at: Date.now(), isHeld: false, from: [x, y],
    grip: [part(x, s.w * t.cell, t.x, t.w), part(y, s.h * t.cell, t.y, t.h)],
  }
  ui.hover = null
  aim(app, x, y)
  app.wake()
}

// Follows the pointer and finds the nearest place within reach where the piece fits.
function aim(app, x, y) {
  const { ui } = app
  const { drag, geo: { board } } = ui
  const s = SHAPES[ui.game.hand[drag.slot].shape]
  const px = x - drag.grip[0] * s.w * board.cell
  const py = y - drag.grip[1] * s.h * board.cell
  const row = (py - board.y) / board.cell
  const col = (px - board.x) / board.cell
  let best = null
  for (let r = Math.floor(row); r <= Math.ceil(row); r++) for (let c = Math.floor(col); c <= Math.ceil(col); c++) {
    const far = Math.hypot(row - r, col - c)
    if (far <= REACH && (!best || far < best.far) && canPlace(ui.game, drag.slot, r, c)) best = { r, c, far }
  }
  ui.drag = {
    ...drag, x: px, y: py, r: best?.r ?? null, c: best?.c ?? null, isOk: best !== null,
    hasMoved: drag.hasMoved || Math.hypot(x - drag.from[0], y - drag.from[1]) > TAP,
    lit: best ? linesAt(ui.game.board, ui.game.hand[drag.slot].shape, best.r, best.c) : NO_LINES,
  }
}

function up(app, x, y) {
  const { ui } = app
  if (ui.pressed !== null) {
    const hit = hitAt(ui, x, y)
    const isSame = hit?.key === ui.pressed
    ui.pressed = null
    if (isSame) hit.press()
    return app.redraw()
  }
  if (app.isSliding) {
    app.isSliding = false
    return
  }
  if (ui.drag?.by !== 'pointer' || app.replay || ui.drag.isHeld) return
  if (!ui.drag.hasMoved) {
    ui.drag = { ...ui.drag, isHeld: true }
    return
  }
  letGo(app)
}

function letGo(app) {
  const { ui } = app
  const { drag } = ui
  if (!drag) return
  if (!drag.isOk) return putBack(app)
  put(app, drag.slot, drag.r, drag.c)
  app.wake()
}

function putBack(app) {
  const { ui } = app
  const { drag } = ui
  if (!drag) return
  ui.drag = null
  if (drag.by === 'pointer') effect(app, { kind: 'back', slot: drag.slot, piece: ui.game.hand[drag.slot], x: drag.x, y: drag.y })
  app.wake()
}

function slide(app, x) {
  const { bar } = app.ui.geo
  if (bar) app.act({ type: 'difficulty', value: (x - bar.x) / bar.w }) // the screen may have changed under the pointer
}

// ---- the keys: the person's own (at first WASD moves, E takes the next block, Q places) come before the ones that are always there:
// the arrows move, Space or Enter places, 1 2 3 takes a certain block, Backspace puts it back, U undoes, H hints

const MOVES = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }
const ALWAYS = { up: 'up', down: 'down', left: 'left', right: 'right', space: 'place', return: 'place' }
const ownJob = (keys, key) => Object.keys(keys).find(job => keys[job] === key)

// The key pressed on the settings screen goes to the job that asked. One that has a job already trades places with it.
function giveKey(app, key) {
  const { ui } = app
  const { keys } = ui.save
  const other = ownJob(keys, key)
  ui.save = { ...ui.save, keys: { ...keys, ...(other && { [other]: keys[ui.asking] }), [ui.asking]: key } }
  ui.asking = null
  keep(app)
  app.wake()
}

function onKey(app, e) {
  const key = e.key.toLowerCase() // Caps Lock may be on
  if (app.ui.screen === 'settings' && app.ui.asking) {
    if (!e.ctrl && !e.meta && isKey(key)) giveKey(app, key) // Ctrl and the like are for the app's own shortcuts
    return
  }
  if (app.replay) {
    stopReplay(app)
    return app.wake()
  }
  if (!isPlaying(app)) return
  const { ui } = app
  const { drag, game } = ui
  const isHolding = drag?.by === 'keys'
  const job = ownJob(ui.save.keys, key) ?? ALWAYS[key]
  if (job === 'swap') {
    const from = isHolding ? drag.slot : -1
    const next = [1, 2, 3].map(i => (from + i) % 3).find(slot => game.hand[slot])
    return point(app, next, drag?.r ?? 3, drag?.c ?? 3)
  }
  if (MOVES[job]) {
    if (!isHolding) return point(app, game.hand.findIndex(Boolean), 3, 3)
    return point(app, drag.slot, drag.r + MOVES[job][0], drag.c + MOVES[job][1])
  }
  if (job === 'place') {
    if (!isHolding || !drag.isOk) return
    put(app, drag.slot, drag.r, drag.c)
    return app.wake()
  }
  if (key === 'u') return app.act({ type: 'undo' })
  if (key === 'h') return app.act({ type: 'hint' })
  if (key >= '1' && key <= '3' && game.hand[key - 1]) return point(app, key - 1, drag?.r ?? 3, drag?.c ?? 3)
  if (key === 'backspace' && isHolding) putBack(app)
}

function point(app, slot, r, c) {
  const { ui } = app
  const { shape } = ui.game.hand[slot]
  const { board } = ui.geo
  const row = clamp(r, 0, N - SHAPES[shape].h)
  const col = clamp(c, 0, N - SHAPES[shape].w)
  const isOk = canPlace(ui.game, slot, row, col)
  const was = ui.drag?.by === 'keys' && ui.drag.slot === slot ? ui.drag : null
  ui.drag = {
    slot, by: 'keys', at: Date.now(), step: was && [was.c - col, was.r - row], r: row, c: col, isOk, x: board.x + col * board.cell, y: board.y + row * board.cell,
    lit: isOk ? linesAt(ui.game.board, shape, row, col) : NO_LINES,
  }
  app.wake()
}
