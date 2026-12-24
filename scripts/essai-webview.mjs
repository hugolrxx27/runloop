// Asks the running app what works inside the native shell, then generates a loop from the simulated position.
const [page] = await (await fetch('http://localhost:9222/json')).json();
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok));
let n = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result); };
const run = (expression) => new Promise((ok) => { wait.set(++n, (r) => ok(r.result?.value ?? r.exceptionDetails?.text)); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
console.log(await run(`(async()=>JSON.stringify({adresse:location.origin,agent:navigator.userAgent,natif:window.Capacitor?.getPlatform?.(),gps:document.querySelector('.gps')?.innerText,voix:'speechSynthesis' in window,partage:!!navigator.share,partageFichier:!!navigator.canShare?.({files:[new File(['x'],'a.gpx')]}),ecranAllume:await(navigator.wakeLock?.request('screen').then(()=>true,e=>String(e))??false),indexedDB:!!indexedDB,moduleGps:!!window.Capacitor?.isPluginAvailable?.('BackgroundGeolocation')},null,1))()`));
await run(`document.querySelector('.maker .primary').click()`);
for (let i = 0; i < 45; i++) { await new Promise((r) => setTimeout(r, 2000)); const s = await run(`document.querySelector('.head')?.innerText || document.querySelector('.sheet h2')?.innerText || ''`); if (s) { console.log('GENERATION:', s.replace(/\n+/g, ' | ')); break; } }
await new Promise((r) => setTimeout(r, 3000)); ws.close();
