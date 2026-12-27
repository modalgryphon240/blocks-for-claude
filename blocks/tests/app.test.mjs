// Plays the real game without a screen: node blocks/tests/app.test.mjs
import assert from 'node:assert/strict'

globalThis.h = (type, props, ...children) =>
  ({ type, props: props ?? {}, children: children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== true) })
let clock = 1_000_000
Date.now = () => clock

const { default: Blocks } = await import('../hooks/app.js')
const { answer, canPlace } = await import('../hooks/game/index.js')
const { PUZZLES } = await import('../hooks/game/puzzles.js')
const { N, SHAPES } = await import('../hooks/game/rules.js')
const { CELL } = await import('../hooks/kit.js')

function open({ w = 420, h = 680, save = null, isStill = false, seat = 'dock' } = {}) {
  let state
  let tree
  let isDue = true
  let loops = 0
  let send = {}
  const timers = new Set()
  const posts = []
  const surface = {
    elements: { Box: 'Box', Text: 'Text', Button: 'Button' },
    get state() { return state },
    columns: Math.floor(w / CELL.w), rows: Math.floor(h / CELL.h), isMotionReduced: isStill, isWindowFocused: true, beneath: [],
    setState(next) { state = next; isDue = true },
    every(ms, fn) { const t = { ms, fn, at: clock + ms }; timers.add(t); return () => timers.delete(t) },
    onPointer(fn) { send.pointer = fn; return () => {} },
    onKey(fn) { send.key = fn; return () => {} },
    post(data) { posts.push(JSON.parse(JSON.stringify(data))) },
  }
  const draw = () => {
    for (loops = 0; isDue; loops++) {
      assert.ok(loops < 3, 'the app would stop a module that keeps setting its state while drawing')
      isDue = false
      tree = Blocks(Object.freeze({ save, seat, canPopOut: true, rev: 0 }), surface)
    }
  }
  draw()
  const game = {
    posts, surface,
    get ui() { return state.app.ui },
    get tree() { return tree },
    fresh: () => Blocks({ save, seat, canPopOut: true, rev: 0 }, surface),
    get isResting() { return timers.size === 0 },
    act(action) { state.app.act(action); draw() },
    run(ms) {
      for (const end = clock + ms; clock < end;) {
        clock += 16
        for (const t of [...timers]) if (timers.has(t) && clock >= t.at) { t.at = clock + t.ms; t.fn() }
        draw()
      }
      return game
    },
    pointer(type, x, y) {
      const fine = { x: x / CELL.w, y: y / CELL.h }
      send.pointer({ type, x: Math.floor(fine.x), y: Math.floor(fine.y), fine, button: 'left' })
      draw()
    },
    key(key, held) { send.key({ key, ...held }); draw() },
  }
  return game
}

const middle = t => [t.x + t.w / 2, t.y + t.h / 2]
// Where to let go so that a piece held by its middle lands on r,c.
const target = ({ ui }, slot, r, c) => {
  const s = SHAPES[ui.game.hand[slot].shape]
  const { board } = ui.geo
  return [board.x + (c + s.w / 2) * board.cell, board.y + (r + s.h / 2) * board.cell]
}
const drag = (g, slot, r, c) => {
  const to = target(g, slot, r, c)
  g.pointer('down', ...middle(g.ui.geo.tray[slot]))
  g.pointer('move', ...to)
  assert.deepEqual([g.ui.drag.r, g.ui.drag.c, g.ui.drag.isOk], [r, c, true], 'the piece aims at the cell under it')
  g.pointer('up', ...to)
}
const places = game => game.hand.flatMap((p, slot) => (p
  ? Array.from({ length: N * N }, (_, i) => [slot, Math.floor(i / N), i % N]).filter(([s, r, c]) => canPlace(game, s, r, c)) : []))

// Endless: follow the answer of every hand by dragging, for twenty hands.
{
  const g = open()
  g.run(200)
  assert.equal(g.ui.screen, 'home')
  g.act({ type: 'play', mode: 'endless' })
  g.run(1500)
  assert.ok(g.isResting, 'the clock stops when nothing moves')
  for (let hand = 0; hand < 20; hand++) {
    const { steps } = answer(g.ui.game)
    assert.equal(steps.length, 3, 'every dealt hand has an answer')
    for (const s of steps) {
      drag(g, s.slot, s.r, s.c)
      g.run(700)
    }
    assert.equal(g.ui.game.hands, hand + 2, 'the next hand is dealt')
    assert.equal(g.ui.game.status, 'play')
  }
  g.run(3000)
  assert.ok(g.isResting)
  assert.equal(Math.round(g.ui.shown.score), g.ui.game.score, 'the shown score catches up')
  assert.deepEqual(g.posts.at(-1).save, JSON.parse(JSON.stringify(g.ui.save)), 'the last post holds the newest save')
  assert.ok(g.posts.every(p => p.save), 'every post holds a save')
  assert.ok(JSON.stringify(g.posts.at(-1)).length < 40000)

  // A window opened on that save goes on where it was.
  const again = open({ save: g.posts.at(-1).save })
  again.act({ type: 'resume', mode: 'endless' })
  assert.deepEqual(again.ui.game.board, g.ui.game.board)
  assert.equal(again.ui.game.score, g.ui.game.score)
}

// The clock draws only when the drawing changes. So nothing on screen may be out of date, and most of a drop needs no drawing.
{
  const g = open()
  g.act({ type: 'play', mode: 'endless' })
  g.run(1500)
  let drawn = 0
  let ticks = 0
  let cleared = 0
  for (let hand = 0; hand < 6; hand++) for (const s of answer(g.ui.game).steps) {
    const { lines } = g.ui.game
    drag(g, s.slot, s.r, s.c)
    for (let n = 0; n < 75; n++, ticks++) {
      const before = g.tree
      g.run(16)
      drawn += g.tree !== before
      assert.equal(JSON.stringify(g.tree), JSON.stringify(g.fresh()), `${n * 16} ms after a drop`)
    }
    cleared += g.ui.game.lines > lines
  }
  assert.ok(cleared > 2, 'some of the drops clear a line')
  assert.ok(drawn < ticks / 2, `${drawn} drawings in ${ticks} ticks`)
}

// A click picks a piece up, the next one drops it; a refused drop changes nothing; the keys do it all.
{
  const g = open({ w: 900, h: 600 })
  g.act({ type: 'play', mode: 'endless' })
  g.run(1500)
  const [slot, r, c] = places(g.ui.game)[0]
  const at = middle(g.ui.geo.tray[slot])
  g.pointer('down', ...at)
  g.pointer('up', ...at)
  assert.ok(g.ui.drag.isHeld)
  const to = target(g, slot, r, c)
  for (const type of ['move', 'down', 'up']) g.pointer(type, ...to)
  assert.equal(g.ui.game.moves, 1)
  g.run(900)

  const before = g.ui.game
  const other = before.hand.findIndex(Boolean)
  g.pointer('down', ...middle(g.ui.geo.tray[other]))
  g.pointer('move', 3, 3)
  g.pointer('up', 3, 3)
  assert.equal(g.ui.drag, null)
  assert.equal(g.ui.game, before)
  g.run(900)

  g.key(String(other + 1))
  assert.equal(g.ui.drag.by, 'keys')
  const [, kr, kc] = places(g.ui.game).find(p => p[0] === other)
  for (let n = 0; n < 20 && g.ui.drag.r !== kr; n++) g.key(g.ui.drag.r > kr ? 'up' : 'down')
  for (let n = 0; n < 20 && g.ui.drag.c !== kc; n++) g.key(g.ui.drag.c > kc ? 'left' : 'right')
  g.key('space')
  assert.equal(g.ui.game.moves, 2)
  g.run(900)
  g.act({ type: 'undo' })
  assert.equal(g.ui.game.hand.filter(Boolean).length, 2)
}

// One hand on the keyboard is enough: E or 1 2 3 picks, WASD moves, Caps Lock or not, and Q or Space places.
{
  const g = open()
  g.act({ type: 'play', mode: 'endless' })
  g.run(1500)
  g.key('e')
  assert.equal(g.ui.drag.step, null)
  g.key('s')
  assert.deepEqual(g.ui.drag.step, [0, -1]) // it glides down from the cell above
  g.key('backspace')
  for (let hand = 0; hand < 5; hand++) for (const { slot, r, c } of answer(g.ui.game).steps) {
    const { moves } = g.ui.game
    if (hand % 2) g.key(String(slot + 1))
    else for (let n = 0; n < 3 && g.ui.drag?.slot !== slot; n++) g.key('e')
    assert.equal(g.ui.drag.slot, slot)
    for (let n = 0; n < N && g.ui.drag.r !== r; n++) g.key(g.ui.drag.r > r ? 'w' : 's')
    for (let n = 0; n < N && g.ui.drag.c !== c; n++) g.key(g.ui.drag.c > c ? 'A' : 'D')
    g.key(hand % 2 ? 'space' : 'q')
    assert.equal(g.ui.game.moves, moves + 1)
    g.run(900)
  }
}

// Keys of your own: a taken one trades places, the arrows and Space stay unless they get another job, and all of it is kept.
{
  const g = open()
  const give = (job, key, held) => { g.act({ type: 'ask', job }); g.key(key, held) }
  g.act({ type: 'go', screen: 'settings' })
  const usual = { up: 'w', left: 'a', down: 's', right: 'd', swap: 'e', place: 'q' }
  give('swap', 'Tab')
  g.key('x', { ctrl: true })
  g.key('shift')
  assert.deepEqual([g.ui.asking, g.ui.save.keys], ['swap', usual], 'these cannot be given, and it goes on asking')
  g.act({ type: 'ask', job: 'swap' })
  g.key('x')
  assert.deepEqual([g.ui.asking, g.ui.save.keys], [null, usual], 'a second press of the button calls it off')
  for (const [job, key] of [['up', 'I'], ['left', 'j'], ['down', 'k'], ['right', 'l'], ['swap', 'space'], ['place', 'h']]) give(job, key)
  assert.deepEqual(g.ui.save.keys, { up: 'i', left: 'j', down: 'k', right: 'l', swap: 'space', place: 'h' })
  give('place', 'space')
  assert.deepEqual([g.ui.save.keys.place, g.ui.save.keys.swap], ['space', 'h'])
  give('place', 'space')
  assert.equal(g.ui.save.keys.place, 'space')
  give('swap', 'u')
  g.run(200)

  const again = open({ save: g.posts.at(-1).save })
  again.act({ type: 'play', mode: 'endless' })
  again.run(1500)
  for (const { slot, r, c } of answer(again.ui.game).steps) {
    const { moves } = again.ui.game
    again.key('w')
    assert.equal(again.ui.drag, null, 'a key given up does nothing')
    for (let n = 0; n < 3 && again.ui.drag?.slot !== slot; n++) again.key('u')
    for (let n = 0; n < N && again.ui.drag.r !== r; n++) again.key(again.ui.drag.r > r ? 'i' : 'down')
    for (let n = 0; n < N && again.ui.drag.c !== c; n++) again.key(again.ui.drag.c > c ? 'left' : 'l')
    again.key('space')
    assert.equal(again.ui.game.moves, moves + 1)
    again.run(900)
  }
  again.act({ type: 'reset' })
  assert.equal(again.ui.save.keys.up, 'i', 'clearing the progress leaves the keys')
  again.act({ type: 'usualKeys' })
  assert.equal(again.ui.save.keys.up, 'w')
}

// Puzzles: solve one by hand, watch the answer of another, and lose one.
{
  const g = open()
  const p = PUZZLES[0]
  g.act({ type: 'play', mode: 'puzzle', puzzle: p.id })
  g.run(1500)
  for (const s of p.answer) {
    if (g.ui.game.status !== 'play') break
    drag(g, s.slot, s.r, s.c)
    g.run(900)
  }
  assert.equal(g.ui.game.status, 'won')
  g.run(3000)
  assert.equal(g.ui.sheet, 'won')
  assert.equal(g.ui.save.puzzles.done[p.id], 'clean')
  assert.equal(g.ui.save.games.puzzle, null)

  g.act({ type: 'play', mode: 'puzzle', puzzle: PUZZLES[1].id })
  g.run(1500)
  const before = g.ui.game
  g.act({ type: 'answer' })
  g.run(500)
  assert.ok(g.ui.isReplay)
  g.run(1300 * PUZZLES[1].answer.length + 2500)
  assert.ok(!g.ui.isReplay && g.isResting)
  assert.deepEqual(g.ui.game.board, before.board, 'watching leaves the game where it was')
  g.act({ type: 'answer' })
  g.run(2500)
  g.act({ type: 'go', screen: 'home' })
  g.act({ type: 'difficulty', value: 0.5 })
  assert.deepEqual(g.ui.save.games.puzzle, before, 'so does leaving part way, whatever is saved next')
  g.act({ type: 'next' })
  assert.notEqual(g.ui.game.puzzle, p.id)
}

// Play badly until it is lost, then rewind and go on.
{
  const g = open({ isStill: true })
  g.act({ type: 'play', mode: 'endless' })
  let n = 0
  for (; g.ui.game.status === 'play' && n < 3000; n++) {
    const all = places(g.ui.game)
    drag(g, ...all[(n * 7919) % all.length])
    g.run(64)
  }
  assert.equal(g.ui.game.status, 'lost', 'careless play ends')
  g.run(1500)
  assert.equal(g.ui.sheet, 'lost')
  g.act({ type: 'answer' })
  g.run(6000)
  assert.equal(g.ui.sheet, 'lost')
  if (g.ui.game.tools.rewind > 0) {
    g.act({ type: 'rewind' })
    assert.equal(g.ui.game.status, 'play')
    assert.equal(g.ui.sheet, null)
    assert.equal(g.ui.game.hand.filter(Boolean).length, 3)
  }
  assert.ok(g.ui.save.endless.best > 0)
  console.log(`app ok: careless play lost after ${n} blocks with ${g.ui.game.score} points`)
}

// Anything at all, in any order, at any size: it never throws and never loses the best score.
{
  const faults = []
  console.error = error => faults.push(error)
  let seed = 7
  const roll = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n }
  const pick = list => list[roll(list.length)]
  const actions = () => pick([
    { type: 'go', screen: pick(['home', 'journey', 'puzzles', 'help', 'settings', 'settings']), page: roll(8) },
    { type: 'ask', job: pick(['up', 'left', 'down', 'right', 'swap', 'place']) }, { type: 'usualKeys' },
    { type: 'play', mode: 'endless' }, { type: 'play', mode: 'journey', level: 1 + roll(80) }, { type: 'play', mode: 'puzzle', puzzle: pick(PUZZLES).id },
    { type: 'resume', mode: pick(['endless', 'journey', 'puzzle']) }, { type: 'jump' }, { type: 'difficulty', value: roll(11) / 10 },
  ])
  const inPlay = () => pick(['undo', 'hint', 'rewind', 'answer', 'retry', 'undo', 'hint'])
  for (let n = 0; n < 60 && !faults.length; n++) {
    const [w, h] = [280 + roll(1300), 380 + roll(620)]
    const g = open({ w, h, isStill: roll(4) === 0, seat: pick(['dock', 'full', 'window', 'widget']) })
    let best = 0
    for (let k = 0; k < 160 && !faults.length; k++) {
      const what = roll(12)
      if (what === 0) g.act(actions())
      else if (what === 1 && g.ui.screen === 'play') g.act({ type: inPlay() })
      else if (what === 2 && g.ui.screen === 'play') g.act({ type: 'sheet', sheet: pick([null, 'menu']) })
      else if (what === 3 && g.ui.sheet === 'won') g.act({ type: 'next' })
      else if (what === 4) g.key(pick(['1', '2', '3', 'up', 'down', 'left', 'right', 'w', 'a', 's', 'd', 'e', 'q', 'return', 'space', 'backspace', 'u', 'h', 'z']))
      else if (what < 9 && g.ui.screen === 'play' && g.ui.game.status === 'play' && !g.ui.sheet && !g.ui.isReplay && !g.ui.drag && g.ui.geo.board && places(g.ui.game).length) drag(g, ...pick(places(g.ui.game)))
      else g.pointer(pick(['down', 'move', 'up', 'move', 'enter', 'leave']), roll(w + 100) - 50, roll(h + 100) - 50)
      g.run(pick([16, 32, 200, 1200]))
      assert.ok(g.ui.save.endless.best >= best)
      best = g.ui.save.endless.best
    }
  }
  assert.deepEqual(faults, [])
  console.log('app ok: 9600 random moves without a fault')
}
