// The game's own window: the same module as in the pane, painted by host.js. open.ps1 serves it and keeps what it posts.
const dark = matchMedia('(prefers-color-scheme: dark)')
const dress = () => { document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light' }
dress()
dark.addEventListener('change', dress)
addEventListener('contextmenu', e => e.preventDefault()) // a right click puts a block back

let waiting = null
let isSending = false

// One post at a time, ending with the newest. The window closes when the game asks for the pane, or when nothing keeps its progress any more.
async function send(post) {
  waiting = { ...waiting, ...post }
  if (isSending) return
  isSending = true
  for (let fails = 0; waiting;) {
    const now = waiting
    const isKept = await fetch('/save', { method: 'POST', body: JSON.stringify(now) }).then(r => r.ok, () => false)
    if (isKept && waiting === now) waiting = null
    if (isKept ? now.ask : ++fails > 5) return close()
    if (!isKept) await new Promise(done => setTimeout(done, 1000))
  }
  isSending = false
}

addEventListener('DOMContentLoaded', async () => {
  const [{ mount }, game, { save }] = await Promise.all([import('./host.js'), import('../hooks/app.js'), fetch('/save').then(r => r.json())])
  const root = document.getElementById('game')
  mount(root, game.default, { save, seat: 'window', canPopOut: true, rev: 0 }, send)
  root.focus()
})
