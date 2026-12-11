import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Mirrors GitHub Pages clean-URL behavior in `vite dev` and `vite preview`
 * so `/wordle` resolves directly to `wordle/index.html` without requiring a trailing slash.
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

export default defineConfig({
  base: '/',
  appType: 'mpa',
  plugins: [cleanMpaUrls()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        wordle: resolve(__dirname, 'wordle/index.html'),
        notFound: resolve(__dirname, '404.html'),
      },
    },
  },
});
