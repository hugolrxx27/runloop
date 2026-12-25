// Coquille hors ligne et notifications. Les données de l'API ne sont jamais mises en cache.
const CACHE = 'agence-1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/icone.svg', '/icone-192.png']))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put('/', c)); } return r; }).catch(() => caches.match('/'))); return; }
  if (u.pathname.startsWith('/assets/')) e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })));
});
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let a = { titre: 'Agence', texte: 'Du nouveau dans l\'agence.', lien: '/' };
  try { const l = await (await fetch('/api/alertes', { credentials: 'same-origin' })).json(); a = l.find((x) => !x.lue) ?? l[0] ?? a; } catch { /* Session expirée : message neutre. */ }
  await self.registration.showNotification(a.titre, { body: a.texte, icon: '/icone-192.png', tag: 'agence-' + (a.id ?? 0), data: a.lien });
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil((async () => { const l = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); const lien = e.notification.data || '/'; if (l[0]) { await l[0].focus(); l[0].postMessage({ aller: lien }); } else await self.clients.openWindow(lien); })()); });
