// Renders the app icons and the iOS launch screens. Run once: node scripts/assets.mjs
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire('/')('playwright');
const LOOP = 'M150 122C96 122 52 118 38 88 22 54 58 22 104 26c28 2 40 18 66 14 34-5 66-24 90 0 26 26 12 70-22 78-26 6-54 4-88 4z';
const mark = (w) => `<svg width="${w}" viewBox="10 4 280 140" style="overflow:visible"><path d="${LOOP}" fill="none" stroke="#b45cff" stroke-width="22" stroke-linejoin="round"/><circle cx="150" cy="122" r="21" fill="#fff"/></svg>`;
const page = (body, bg = '#0b0b0f') => `<body style="margin:0;height:100vh;background:${bg};display:grid;place-content:center;justify-items:center;gap:7vw">${body}</body>`;
mkdirSync('public/splash', { recursive: true });
const b = await chromium.launch();
const shot = async (w, h, dpr, html, path) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); await p.setContent(html); await p.screenshot({ path }); await p.close(); };
await shot(180, 180, 1, page(mark(140)), 'public/apple-touch-icon.png');
await shot(192, 192, 1, page(mark(148)), 'public/icon-192.png');
await shot(512, 512, 1, page(mark(394)), 'public/icon-512.png');
await shot(512, 512, 1, page(mark(300)), 'public/icon-maskable.png');
await shot(48, 48, 1, page(mark(42)), 'public/favicon.png');
const phones = [[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3]];
let links = '';
for (const [w, h, d] of phones) {
  await shot(w, h, d, page(mark(w * 0.42) + '<b style="font:italic 800 44px Avenir Next Condensed,Liberation Sans Narrow,Arial Narrow,sans-serif;color:#f4f2f8">RUNLOOP</b>'), `public/splash/${w}x${h}@${d}.png`);
  links += `    <link rel="apple-touch-startup-image" media="(device-width:${w}px) and (device-height:${h}px) and (-webkit-device-pixel-ratio:${d}) and (orientation:portrait)" href="./splash/${w}x${h}@${d}.png" />\n`;
}
await b.close();
writeFileSync('index.html', `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>RUNLOOP</title>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
    <meta name="description" content="Génère des parcours de course à pied en boucle depuis ta position." />
    <meta name="theme-color" content="#0b0b0f" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="RUNLOOP" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
    <link rel="icon" type="image/png" href="./favicon.png" />
${links}  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`);
