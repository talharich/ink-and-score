# Ink and Score

A task list with two sides. One is a plain ruled notebook page, the other is a stadium scoreboard. Both show the same tasks.

CS344 Web Engineering, Lab 14 (open ended lab), NUST SEECS, BESE 15B.

| Focus | Arcade |
|---|---|
| ![Focus mode](docs/screenshots/focus-desktop.png) | ![Arcade mode](docs/screenshots/arcade-desktop.png) |

## The idea

The lab gives two sets of requirements that contradict each other. One wants a light, minimal, fast page. The other wants a dark, animated page with games and plenty of controls.

- **Focus** is the default. It is light, quiet and small.
- **Arcade** adds points, levels, streaks, badges, sorting and sound to the same list. Its files are only downloaded when you turn the page.
- Points are counted in both modes. In Focus the only sign is the red margin line, which fills up as the next level gets closer. Turn the page and the scoreboard counts up everything you earned.

## Run it

Open `index.html` in a browser. There is nothing to install.

To run it from a local server in PowerShell:

```powershell
python -m http.server 8000
```

Then go to http://localhost:8000.

## Files

| File | What it does |
|---|---|
| `index.html` | The page, plus a few lines that pick the right side before the first paint |
| `css/base.css` | Shared layout and the Focus look |
| `css/arcade.css` | The Arcade look, loaded on demand |
| `js/game.js` | Scoring rules |
| `js/store.js` | Saving to and reading from localStorage |
| `js/app.js` | The task list and the page turn |
| `js/arcade.js` | The scoreboard, loaded on demand |
| `tests/rules.test.js` | Tests for the rules and the storage checks |
| `docs/` | Description document, wireframes and screenshots |

## Tests

Needs Node 18 or newer.

```powershell
node --test tests/rules.test.js
```

## Scoring

| | |
|---|---|
| Finish a task | 10 XP |
| Finish a priority task | 20 XP |
| Untick a task | Gives back what it paid |
| Level 2, 3, 4, 5 | 50, 150, 300, 500 XP |
| Daily goal | 3 tasks |

## Credits

The scoreboard uses [Barlow Condensed](https://github.com/jpt/barlow) under the SIL Open Font License (`fonts/OFL.txt`).
