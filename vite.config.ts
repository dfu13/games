import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const GAME_SLUGS = [
  'wordle',
  'chromle',
  'sumlock',
  'equate',
  'chordle',
  'factorle',
  'shiftle',
  'radarle',
  'chronle',
  'bitgrid',
  'deckle',
] as const;

/**
 * Mirrors GitHub Pages clean-URL behavior in `vite dev` and `vite preview`
 * so `/<game>` resolves directly to `<game>/index.html` without requiring a trailing slash.
 */
function cleanMpaUrls(): Plugin {
  const middleware =
    (baseDir: string) =>
    (req: { url?: string }, _res: unknown, next: () => void) => {
      const url = req.url;
      if (url && !url.endsWith('/') && !url.includes('.')) {
        const [pathname, query] = url.split('?');
        const candidate = resolve(baseDir, pathname.replace(/^\/+/, ''), 'index.html');
        if (existsSync(candidate)) {
          req.url = `${pathname}/index.html${query ? `?${query}` : ''}`;
        }
      }
      next();
    };

  return {
    name: 'clean-mpa-urls',
    configureServer(server) {
      server.middlewares.use(middleware(server.config.root));
    },
    configurePreviewServer(server) {
      server.middlewares.use(
        middleware(resolve(server.config.root, server.config.build.outDir))
      );
    },
  };
}

const gameInputs = Object.fromEntries(
  GAME_SLUGS.map((slug) => [slug, resolve(__dirname, `${slug}/index.html`)])
);

export default defineConfig({
  base: '/',
  appType: 'mpa',
  plugins: [cleanMpaUrls()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        notFound: resolve(__dirname, '404.html'),
        ...gameInputs,
      },
    },
  },
});
