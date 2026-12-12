# Games (`games.davidrayfu.com`)

A lightweight, ad-free collection of daily browser puzzles — built as a companion to [tabs.davidrayfu.com](https://tabs.davidrayfu.com) with Vite, TypeScript, and vanilla CSS.

Every puzzle is deterministic once-per-day from just its answer (with an answer space between 1k and 10k entries), plus Unlimited practice mode, daily stats/streaks, and spoiler-free shareable scores.

## Routes

- `/` — Index listing all games with search, category filter, and live daily progress badges
- `/wordle` — 5-letter word deduction (2,244 solutions)
- `/gradie` — 5-round color memory challenge: 5s flash → 1 guess, scored out of 500 (4,096 colors)
- `/sumi` — 4-digit distinct code + digit sum & parity (5,040 codes)
- `/addie` — 7-character arithmetic equations (3,378 equations)
- `/plink` — 4-note C Major melody ear training with Web Audio synth (4,088 motifs)
- `/divvy` — 4-digit number theory with GCD shared-factor clues (9,000 integers)
- `/scoot` — Alphabetical distance & direction word triangulation (2,244 words)
- `/blip` — 50×50 coordinate trilateration with SVG range rings (2,500 points)
- `/dayzie` — 2016–2025 calendar & weekday deduction (3,653 dates)
- `/bitty` — 4×3 binary switch matrix with row/column match counts (4,096 grids)
- `/pips` — 3-card hand deduction from a 32-card 7–A deck (4,960 hands)

## Development

```bash
npm install
npm run dev
npm run build
npm run preview
```

## Deployment (GitHub Pages)

Push to `main` to trigger `.github/workflows/deploy.yml`, deploying `dist/` to `https://games.davidrayfu.com`.
