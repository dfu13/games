# Games (`games.davidrayfu.com`)

A lightweight, ad-free collection of daily browser puzzles — built as a companion to [tabs.davidrayfu.com](https://tabs.davidrayfu.com) with Vite, TypeScript, and vanilla CSS.

Every puzzle is deterministic once-per-day from just its answer (with an answer space between 1k and 10k entries), plus Unlimited practice mode, daily stats/streaks, and spoiler-free shareable scores.

## Routes

- `/` — Index listing all games with search, category filter, and live daily progress badges
- `/gradie` — 5-round color memory challenge: 5s flash → 1 guess, scored out of 500 (4,096 colors)
- `/sumi` — 4-digit distinct code + digit sum & parity (5,040 codes)
- `/addie` — 7-character arithmetic equations (3,378 equations)
- `/scoot` — Alphabetical distance & direction word triangulation (2,244 words)
- `/bitty` — 4×3 binary switch matrix with row/column match counts (4,096 grids)
- `/pands` — 3-card poker showdown deduction with rank/suit counts, category match, and win/lose/tie (4,960 hands)

## Development

```bash
npm install
npm run dev
npm run build
npm run preview
```

## Deployment (GitHub Pages)

Push to `main` to trigger `.github/workflows/deploy.yml`, deploying `dist/` to `https://games.davidrayfu.com`.
