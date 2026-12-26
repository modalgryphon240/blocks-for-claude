// The small button that floats above the prompt. The app takes none of its own Buttons there, so this is a word that hears the pointer.
export default function OpenButton({ label }, surface) {
  const { Box, Text } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'move') return
    if (e.type === 'up' && surface.state?.isDown) surface.post({ isPressed: true })
    surface.setState({ isOver: e.type !== 'leave', isDown: e.type === 'down' && e.button === 'left' })
  })
  return h(Box, { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }, h(Text, { color: '#d97757', weight: 'medium', underline: !!surface.state?.isOver }, label))
}
