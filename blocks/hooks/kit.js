// The whole game is laid out in px. The app counts in text cells, so this turns one into the other.

// px per column and per row in the app's pane: the width of a "0" in its 14 px body font (measured), and that font's line height.
export const CELL = { w: 8.4, h: 20 }

// Three decimals, as the app writes them: it keeps a tree short.
const cells = (px, unit) => Math.round((px / unit) * 1000) / 1000
const FLEX = { left: 'flex-start', center: 'center', right: 'flex-end' }

export function makeKit(surface) {
  const { Box, Text, Button } = surface.elements
  const at = (x, y, w, h) => ({
    position: 'absolute',
    left: cells(x, CELL.w),
    top: cells(y, CELL.h),
    width: cells(Math.max(0, w), CELL.w),
    height: cells(Math.max(0, h), CELL.h),
  })
  const box = (x, y, w, h, props, ...children) => h_(Box, { ...at(x, y, w, h), ...props }, ...children)
  return {
    W: surface.columns * CELL.w,
    H: surface.rows * CELL.h,
    Box,
    Text,
    Button,
    // A box at x,y (px, from the parent box's corner).
    box,
    // A filled rectangle with square corners.
    rect: (x, y, w, h, color) => box(x, y, w, h, { backgroundColor: color }),
    // A filled rectangle with the app's own corners: 'round' is the larger radius, 'single' the smaller.
    panel: (x, y, w, h, color, { border = color, corner = 'round' } = {}, ...children) =>
      box(x, y, w, h, { backgroundColor: color, borderStyle: corner, borderColor: border, padding: 0 }, ...children),
    // A picture: the body is SVG markup in px from its own corner, the view is the size it was drawn at when that is not w by h.
    // While markup and size stay the same the app keeps the picture, so moving one costs next to nothing.
    svg: (x, y, w, h, body, { alt = '', view = [w, h], ...props } = {}) =>
      box(x, y, w, h, props, h_('Svg', {
        alt, width: w, height: h,
        source: `<svg xmlns='http://www.w3.org/2000/svg' width='${view[0]}' height='${view[1]}' viewBox='0 0 ${view[0]} ${view[1]}'>${body}</svg>`,
      })),
    // One line of text, centred on the box's height.
    label: (x, y, w, h, text, { align = 'left', ...props } = {}) =>
      box(x, y, w, h, { alignItems: 'center', justifyContent: FLEX[align] }, h_(Text, { wrap: 'truncate', ...props }, text)),
  }
}

// `h` is a global of the app's; the parameter names above would hide it.
const h_ = (...args) => globalThis.h(...args)
