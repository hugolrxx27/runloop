// Writes the brand files, app icons and iOS launch screens from src/design/logo.json. Run once: node scripts/assets.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire('/')('playwright');
const { symbol, word } = JSON.parse(readFileSync('src/design/logo.json', 'utf8'));
const BG = '#0b0a10', VIOLET = '#aa4bfa', INK = '#f6f3fa', NS = 'xmlns="http://www.w3.org/2000/svg"', GAP = 24;
const full = symbol.w + GAP + word.w;
const lock = (a, b, size = '') => `<svg ${NS} ${size} viewBox="0 0 ${full.toFixed(1)} 100"><title>RUNLOOP</title><path fill="${a}" d="${symbol.d}"/><path fill="${b}" transform="translate(${symbol.w + GAP})" d="${word.d}"/></svg>`;
const mark = (c, size = '') => `<svg ${NS} ${size} viewBox="0 0 ${symbol.w} 100"><title>RUNLOOP</title><path fill="${c}" d="${symbol.d}"/></svg>`;
/** Square icon; the symbol sits slightly left because its slant leans right. */
const icon = (part, bg = BG, fg = VIOLET, r = 0) => { const k = (512 * part) / 100, x = (512 - symbol.w * k) / 2 - 6, y = (512 - 100 * k) / 2; return `<svg ${NS} viewBox="0 0 512 512"><rect width="512" height="512" rx="${r}" fill="${bg}"/><path fill="${fg}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})" d="${symbol.d}"/></svg>`; };
mkdirSync('brand', { recursive: true });
const brand = {
  'logo-sombre': lock(VIOLET, INK), 'logo-clair': lock(VIOLET, BG), 'logo-mono-noir': lock(BG, BG), 'logo-mono-blanc': lock(INK, INK),
  symbole: mark(VIOLET), 'symbole-noir': mark(BG), 'symbole-blanc': mark(INK), 'icone-app': icon(0.56), 'icone-app-violette': icon(0.56, VIOLET, BG), favicon: icon(0.7, BG, VIOLET, 112),
};
for (const [n, svg] of Object.entries(brand)) writeFileSync(`brand/${n}.svg`, svg + '\n');
writeFileSync('public/favicon.svg', brand.favicon + '\n');
const page = (body, bg = BG) => `<body style="margin:0;height:100vh;background:${bg};display:grid;place-content:center;justify-items:center">${body}</body>`;
const fill = (svg) => `<body style="margin:0">${svg.replace('<svg', '<svg style="display:block;width:100vw;height:100vh"')}</body>`;
mkdirSync('public/splash', { recursive: true });
const b = await chromium.launch();
const shot = async (w, h, dpr, html, path) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); await p.setContent(html); await p.screenshot({ path }); await p.close(); };
await shot(180, 180, 1, fill(icon(0.56)), 'public/apple-touch-icon.png');
await shot(192, 192, 1, fill(icon(0.56)), 'public/icon-192.png');
await shot(512, 512, 1, fill(icon(0.56)), 'public/icon-512.png');
await shot(512, 512, 1, fill(icon(0.46)), 'public/icon-maskable.png');
await shot(48, 48, 1, fill(icon(0.7)), 'public/favicon.png');
for (const n of ['logo-sombre', 'logo-clair']) await shot(1200, 400, 1, page(brand[n].replace('<svg', '<svg width="880"'), n === 'logo-clair' ? INK : BG), `brand/${n}.png`);
await shot(1024, 1024, 1, fill(brand['icone-app']), 'brand/icone-app-1024.png');
const phones = [[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3]];
let links = '';
for (const [w, h, d] of phones) {
  await shot(w, h, d, page(lock(VIOLET, INK, `width="${Math.round(w * 0.62)}"`)), `public/splash/${w}x${h}@${d}.png`);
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
    <meta name="theme-color" content="#0b0a10" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="RUNLOOP" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
    <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="alternate icon" type="image/png" href="./favicon.png" />
${links}  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`);
