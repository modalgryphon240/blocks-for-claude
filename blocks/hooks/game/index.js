// Everything about how the game works. Every function is pure and returns new data.
export { newGame, canPlace, place, undo, rewind, hint, answer, setDifficulty } from './play.js'
export { heatName } from './deal.js'
export { WORLDS, levelAt } from './levels.js'
export { newSave, readSave, isKey, finish } from './save.js'
