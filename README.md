# Games (`games.davidrayfu.com`)

A lightweight, ad-free collection of small browser games — built as a companion to [tabs.davidrayfu.com](https://tabs.davidrayfu.com) with Vite, TypeScript, and vanilla CSS.

## Routes

- `/` — Index listing all available games with live progress badges
- `/wordle` — Daily & Unlimited Wordle (hard mode, high-contrast mode, stats, and shareable results)

## Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Adding a New Game

1. Create a new HTML entry point at `<slug>/index.html`.
2. Add the entry to `build.rollupOptions.input` in `vite.config.ts`.
3. Put the game's TypeScript and CSS under `src/games/<slug>/` (importing `../../shared/tokens.css` and `../../shared/theme`).
4. Register the game in `src/games/catalog.ts` so it automatically appears on the index page.

## Deployment (GitHub Pages)

Push to `main` to trigger `.github/workflows/deploy.yml`, which builds `dist/` (including `public/CNAME` for `games.davidrayfu.com`) and deploys to GitHub Pages.
Point a `CNAME` DNS record for `games.davidrayfu.com` to `<github-username>.github.io`.
