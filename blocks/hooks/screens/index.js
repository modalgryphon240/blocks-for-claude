// Where everything goes on the screen, and the screens themselves.
import { drawBoard, drawDrag, drawHand, drawOver } from '../look/index.js'
import { drawHelp, drawWidget } from './help.js'
import { drawHome, placeHome } from './home.js'
import { drawJourney, drawPuzzles } from './lists.js'
import { makePen, rise } from './parts.js'
import { drawNote, drawPlay, placePlay } from './play.js'
import { drawSettings } from './settings.js'
import { drawSheet } from './sheets.js'

const SCREENS = { widget: drawWidget, home: drawHome, journey: drawJourney, puzzles: drawPuzzles, help: drawHelp, settings: drawSettings, play: drawPlay }
const screenOf = ui => (ui.seat === 'widget' ? 'widget' : ui.screen === 'play' && !ui.game ? 'home' : ui.screen)

export function layout(W, H, ui) {
  const screen = screenOf(ui)
  if (screen === 'play') return placePlay(W, H, ui)
  if (screen === 'home') return placeHome(W, H)
  return { kind: W > H ? 'wide' : 'tall', board: null, tray: [], bar: null }
}

// Always the same boxes in the same order, empty or not: the app keeps what did not move from one frame to the next.
export function draw(k, ui, act) {
  const screen = screenOf(ui)
  const isPlay = screen === 'play'
  const [under, sheet, note] = [makePen(k, ui, act, ui.sheet !== null), makePen(k, ui, act), makePen(k, ui, act)]
  SCREENS[screen](under, ui)
  if (isPlay && ui.sheet) drawSheet(sheet, ui)
  else if (isPlay) drawNote(note, ui)
  const own = part => k.box(0, 0, 0, 0, {}, ...(isPlay ? part(k, ui) : []))
  const [still, faces, items, words, taps] = under.layers(isPlay ? 0 : rise(ui, ui.openedAt, 14))
  return [still, faces, items, own(drawBoard), own(drawHand), words, taps, own(drawOver), own(drawDrag), ...sheet.layers(rise(ui, ui.sheetAt, 24)), note.layers(0)[2]]
}
