import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, minifySync } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const logo = JSON.parse(readFileSync('src/design/logo.json', 'utf8')); // the one official drawing
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

/** The opening is written straight into the page: it must run before the app is there. */
const launch = () => readFileSync('src/launch/launch.html', 'utf8').replace('%SCRIPT%', () => minifySync('launch.js', readFileSync('src/launch/launch.js', 'utf8')).code);

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  base: './', // works at a domain root as well as under github.io/<repo>/
  worker: { format: 'es' },
  build: { target: ['es2022', 'safari16'] },
  plugins: [react(), { name: 'logo-in-html', transformIndexHtml: (h) => h.replace(/<!-- %LAUNCH%.*?-->/, () => launch()).replaceAll('%SYMBOL%', logo.symbol.d).replaceAll('%WORD%', logo.word.d) }, VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['apple-touch-icon.png', 'favicon.png', 'favicon.svg'],
    manifest: {
      id: './', name: 'RUNLOOP', short_name: 'RUNLOOP', lang: 'fr', start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
      description: 'Des parcours de course à pied en boucle depuis ta position.', background_color: '#0b0a10', theme_color: '#0b0a10', categories: ['sports', 'health', 'navigation'],
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      maximumFileSizeToCacheInBytes: 3e6,
      globPatterns: ['**/*.{js,mjs,css,html,woff2}', 'icon-*.png'],
      runtimeCaching: [{
        // Dark map: the index names dated tiles, so it is refreshed in the background and the tiles never change.
        urlPattern: ({ url }) => url.href === 'https://tiles.openfreemap.org/planet', handler: 'StaleWhileRevalidate', options: { cacheName: 'map-index' },
      }, {
        urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org', handler: 'CacheFirst',
        options: { cacheName: 'map', expiration: { maxEntries: 600, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } },
      }, {
        // Keep map tiles already seen (no bulk download, as OSM's tile policy requires).
        urlPattern: ({ url }) => url.hostname === 'tile.openstreetmap.org', handler: 'CacheFirst',
        options: { cacheName: 'tiles', expiration: { maxEntries: 500, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
      }],
    },
  })],
});
