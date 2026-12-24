import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  base: './', // works at a domain root as well as under github.io/<repo>/
  worker: { format: 'es' },
  build: { target: ['es2022', 'safari16'] },
  plugins: [react(), VitePWA({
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
      globPatterns: ['**/*.{js,css,html,woff2}', 'icon-*.png'],
      runtimeCaching: [{
        // Keep map tiles already seen (no bulk download, as OSM's tile policy requires).
        urlPattern: ({ url }) => url.hostname === 'tile.openstreetmap.org', handler: 'CacheFirst',
        options: { cacheName: 'tiles', expiration: { maxEntries: 500, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
      }],
    },
  })],
});
