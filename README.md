# Blocks

A block puzzle that lives inside the Claude desktop app. Play it in the side panel while Claude works, or pop it out into a window of its own.

**[Play it in your browser](https://modalgryphon240.github.io/blocks-for-claude/)**

![Blocks in light and dark](pictures/game.png)

- **Every hand has an answer.** The game deals only blocks it has already found a place for.
- **Endless** gets harder as your score climbs. You choose where it starts on the difficulty bar.
- **Journey** has 60 levels in six worlds, then new boards for as long as you like.
- **Puzzles** are 160 set boards, rated from 607 to 2400 the way chess puzzles are.
- It follows Claude's light or dark theme, can be played with one hand on the keyboard, and respects reduced motion.
- Your progress stays on your computer.

## Install

In the Claude desktop app: in the Code tab, click + next to the prompt box, then Plugins. Choose Add marketplace and enter `modalgryphon240/blocks-for-claude`, then choose Add plugin and pick Blocks.

From a shell:

```
claude plugin install blocks --marketplace modalgryphon240/blocks-for-claude
```

At the prompt of a terminal session:

```
/plugin install blocks --marketplace modalgryphon240/blocks-for-claude
```

Then start a new session in the desktop app and send a message. A small **BLOCKS** button shows above the prompt box, at the right: it opens the game, and closes it again. Typing `/blocks` opens it too. The terminal cannot draw the game.

Opening the game in its own window needs Windows and Microsoft Edge. The mod was made and tested on Windows 11.

## Keys

One hand can do it all: E switches between your blocks, W, A, S and D move the one you have, and Q or Space places it. To use other keys for these, open Settings on the first screen or in the menu of a game.

| Key | What it does |
| --- | --- |
| E | Pick up the next block |
| 1, 2, 3 | Pick up a certain block |
| W, A, S, D or the arrow keys | Move it |
| Q, Space or Enter | Place it |
| Backspace | Put it back |
| U | Undo |
| H | Hint |

## Working on it

There is nothing to build and nothing to install. The rules are in `blocks/hooks/game`, the drawing is in `blocks/hooks/look` and `blocks/hooks/screens`, and `blocks/window` holds the separate window.

```
node blocks/tests/rules.test.mjs
node blocks/tests/game.test.mjs
node blocks/tests/puzzles.test.mjs
node blocks/tests/app.test.mjs
claude plugin test blocks
```

## Licence

[MIT](LICENSE). Blocks is a fan project. It is not made, endorsed or supported by Anthropic, and Claude is Anthropic's trademark.
