// What the game posts: at most one a frame.
export type Post = { save?: Save; ask?: 'window' | 'pane' }

// The part of the progress that the mod itself shows. The game reads and repairs all of it (readSave in hooks/game).
export type Save = {
  v: number
  games?: { [mode in 'endless' | 'journey' | 'puzzle']?: { score: number; board: { tone: number[]; mark: number[] } } | null }
  journey?: { open: number }
  puzzles?: { rating: number }
}
