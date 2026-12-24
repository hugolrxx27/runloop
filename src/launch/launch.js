(function () {
  var box = document.getElementById('launch'), now = Date.now(), last = 0, live = null, over = false;
  try { last = +localStorage.getItem('runloop.launch') || 0; live = localStorage.getItem('runloop.live.snap'); localStorage.setItem('runloop.launch', String(now)); } catch (e) { /* private browsing */ }
  // Never between a runner and a run in progress, a shared route, or an app just left.
  if (live || location.hash || now - last < 6e5) { box.remove(); return; }
  var $ = function (s) { return box.querySelector(s); }, canvas = $('canvas'), mark = $('.mark'), word = $('.word'), sign = $('p');
  var calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // The drawing is 400 units wide, centred on the screen.
  var W = innerWidth, H = innerHeight, S = Math.min(W, H * 0.6, 440) / 400, place = function (el, x, y, w, h) { el.style.left = W / 2 + (x - 200) * S + 'px'; el.style.top = H / 2 + (y - 200) * S + 'px'; el.style.width = w * S + 'px'; el.style.height = h * S + 'px'; };
  place(mark, 139, 108, 121.7, 128); place(word, 97.6, 268, 204.8, 45.55); sign.style.top = H / 2 + 134 * S + 'px';

  /** The scene, self-contained: it runs in a worker, so that loading the app never makes it stutter. Light adds up at night; by day it tints. */
  function scene(canvas, o) {
    var g = canvas.getContext('2d'), W = o.w, H = o.h, S = o.s, A = o.a, B = o.b, N = A.length - 1, dpr = Math.min(o.dpr, 2), day = o.day, light = day ? 'source-over' : 'lighter', lite = false, frames = 0, spent = 0, before = 0;
    var size = function () { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }; size();
    var P = day ? { base: '#f7f5fb', veil: 'rgba(247,245,251,', tones: ['#ffffff', '#f8f5fd', '#f0ebf8'], wall: '#d6cce6', rim: '#d5cbe4', main: '#cfc4e1', street: '#e0d8ec', river: '#b9d8f4', park: '#c3e4c4' } : { base: '#15131c', veil: 'rgba(21,19,28,', tones: ['#232030', '#292637', '#2f2b3f'], wall: '#191622', rim: '#403b52', main: '#443e56', street: '#312d3f', river: '#20365a', park: '#21382f' };
    var C = Math.cos(0.21), Z = Math.sin(0.21), at = function (u, v) { return [200 + u * C - v * Z, 200 + u * Z + v * C]; };
    var part = function (t, a, b) { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = function (a, b, k) { return a + (b - a) * k; };
    var U = o.u, V = o.v, blocks = [], i, j;
    for (i = 0; i < U.length - 1; i++) for (j = 0; j < V.length - 1; j++) {
      if (U[i] === 214) continue; // the river
      var seed = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1, park = (U[i] === -28 || U[i] === 34) && V[j] === -40 || U[i] === -200 && V[j] === 74 || U[i] === 92 && V[j] === 196 || U[i] === -136 && V[j] === -272, cut = 5;
      var q = [at(U[i] + cut, V[j] + cut), at(U[i + 1] - cut, V[j] + cut), at(U[i + 1] - cut, V[j + 1] - cut), at(U[i] + cut, V[j + 1] - cut)];
      blocks.push({ q: q, z: park ? 0 : 5 + seed * 17, park: park, tone: P.tones[Math.floor(seed * 2.99)], x: (q[0][0] + q[2][0]) / 2, y: (q[0][1] + q[2][1]) / 2 });
    }
    // One soft violet light, drawn once and reused.
    var lamp = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(128, 128) : Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), lg = lamp.getContext('2d'), r = lg.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(199,122,255,.9)'); r.addColorStop(0.25, 'rgba(170,75,250,.42)'); r.addColorStop(1, 'rgba(170,75,250,0)'); lg.fillStyle = r; lg.fillRect(0, 0, 128, 128);

    var draw = function (t) {
      var run = part(t, 130, 1330), rise = part(t, 420, 1400), turn = part(t, 1400, 1800), town = part(t, 0, 320) * (1 - part(t, 1330, 1700)), f = run * N, n = Math.min(N, Math.floor(f)), k = f - n;
      var tip = n < N ? [mix(A[n][0], A[n + 1][0], k), mix(A[n][1], A[n + 1][1], k)] : A[N];
      // Camera: low behind the light, then up and straight down on the closed loop.
      var pitch = mix(1.06, 0, rise), yaw = mix(-0.62, 0, rise), zoom = mix(2.3, 1, rise), tx = mix(tip[0], 200, rise), ty = mix(tip[1], 200, rise), F = 520, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), midY = H / 2 + H * 0.1 * (1 - rise);
      var see = function (x, y, z) { var a = (x - tx) * cy - (y - ty) * sy, b = (x - tx) * sy + (y - ty) * cy, d = F - (b * sp + z * cp) * zoom, m = (F / Math.max(d, 70)) * zoom * S; return [W / 2 + a * m, midY + (b * cp - z * sp) * m, m, d]; };
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.lineJoin = 'round'; g.lineCap = 'round';
      var poly = function (p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); };
      var head = see(tip[0], tip[1], 0);

      if (town > 0.01) {
        // Streets, main ones wider; far points beyond the camera are left out.
        var street = function (a, b, main) { var p = [], i; for (i = 0; i <= 10; i++) { var c = see(mix(a[0], b[0], i / 10), mix(a[1], b[1], i / 10), 0); if (c[2] && c[1] < H * 1.6) p.push(c); } for (i = 1; i < p.length; i++) { g.beginPath(); g.moveTo(p[i - 1][0], p[i - 1][1]); g.lineTo(p[i][0], p[i][1]); g.lineWidth = (main ? 5.5 : 2.6) * (p[i][2] + p[i - 1][2]) / 2; g.stroke(); } };
        g.lineCap = 'butt';
        for (var i = 0; i < U.length; i++) { g.strokeStyle = i % 4 === 1 ? P.main : P.street; street(at(U[i], V[0]), at(U[i], V[V.length - 1]), i % 4 === 1); }
        for (i = 0; i < V.length; i++) { g.strokeStyle = i % 4 === 2 ? P.main : P.street; street(at(U[0], V[i]), at(U[U.length - 1], V[i]), i % 4 === 2); }
        var bank = [[], []]; for (i = 0; i <= 26; i++) [-1, 1].forEach(function (e, k) { bank[k].push(see.apply(null, at(248 + Math.sin(i * 0.5) * 9 + e * 17, mix(V[0] - 900, V[V.length - 1] + 100, i / 26)).concat(0))); }); poly(bank[0].concat(bank[1].reverse())); g.fillStyle = P.river; g.fill();
        // The runner's light on the ground, under the buildings.
        g.globalCompositeOperation = light; g.globalAlpha = day ? 0.55 : 0.8; var pool = 150 * head[2]; g.drawImage(lamp, head[0] - pool, head[1] - pool * Math.max(0.42, cp), pool * 2, pool * 2 * Math.max(0.42, cp)); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        // Blocks, far ones first, their edges lit as the light goes by.
        blocks.forEach(function (b) { b.d = see(b.x, b.y, 0)[3]; }); blocks.sort(function (a, b) { return b.d - a.d; });
        blocks.forEach(function (b) {
          if (b.d < 60 || b.d > 1500) return;
          var top = b.q.map(function (c) { return see(c[0], c[1], b.z * (1 - rise * 0.6)); }); if (top.every(function (p) { return p[0] < -20 || p[0] > W + 20 || p[1] < -20 || p[1] > H + 20; })) return;
          var near = Math.max(0, 1 - Math.hypot(b.x - tip[0], b.y - tip[1]) / 120) * (1 - turn);
          if (b.z && !lite && pitch > 0.03) { var low = b.q.map(function (c) { return see(c[0], c[1], 0); }); for (var i = 0; i < 4; i++) { var e = (i + 1) % 4; if ((top[e][0] - top[i][0]) * (low[i][1] - top[i][1]) - (top[e][1] - top[i][1]) * (low[i][0] - top[i][0]) > 0) continue; poly([top[i], top[e], low[e], low[i]]); g.fillStyle = P.wall; g.fill(); if (near) { g.fillStyle = 'rgba(170,75,250,' + near * 0.4 + ')'; g.fill(); } } }
          poly(top); g.closePath(); g.fillStyle = b.park ? P.park : b.tone; g.fill(); g.lineWidth = 0.8; g.strokeStyle = near > 0.02 ? 'rgba(199,122,255,' + (0.12 + near * 0.75) + ')' : P.rim; if (!b.park) g.stroke();
        });
        // Night closes in at the horizon and on the edges.
        g.globalAlpha = 1; var fog = g.createLinearGradient(0, 0, 0, H), dark = mix(0.42, 0.05, rise); fog.addColorStop(0, P.base); fog.addColorStop(dark * 0.55, P.veil + '' + mix(0.9, 0, rise) + ')'); fog.addColorStop(Math.max(0.12, dark), P.veil + '0)'); fog.addColorStop(0.82, P.veil + '0)'); fog.addColorStop(1, P.base); g.fillStyle = fog; g.fillRect(0, 0, W, H);
        var R = Math.max(W, 380 * S) * 0.8, edge = g.createRadialGradient(W / 2, H / 2, R * 0.45, W / 2, H / 2, R * 1.25); edge.addColorStop(0, P.veil + '0)'); edge.addColorStop(1, P.veil + '' + rise * 0.8 + ')'); g.fillStyle = edge; g.fillRect(0, 0, W, H);
        // The glow of the town over the horizon, gone once seen from above.
        if (rise < 1) { var hy = midY - H * 0.24; g.globalCompositeOperation = light; g.globalAlpha = (day ? 0.2 : 0.34) * (1 - rise); g.drawImage(lamp, -W * 0.5, hy - H * 0.13, W * 2, H * 0.26); g.globalCompositeOperation = 'source-over'; }
        g.globalAlpha = 1 - town; g.fillStyle = P.base; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      }
      if (t < 130) return;

      // The line. On the way: thicker close to the eye, whiter just behind the light. Then one stroke that turns into the symbol.
      var bit = function (i, color, w) { g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.strokeStyle = color; g.lineWidth = w * (pts[i][2] + pts[i - 1][2]) / 2; g.stroke(); };
      var pts = [], w0 = mix(6, 26, turn), i2;
      if (turn > 0) for (i2 = 0; i2 <= N; i2++) pts.push(see(mix(A[i2][0], B[i2][0], turn), mix(A[i2][1], B[i2][1], turn), 0));
      else { for (i2 = 0; i2 <= n; i2++) pts.push(see(A[i2][0], A[i2][1], 0)); pts.push(head); pts = pts.filter(function (p) { return p[2]; }); }
      if (pts.length < 2) return;
      g.lineCap = 'round';
      g.globalCompositeOperation = light; poly(pts); g.strokeStyle = day ? '#8a35ee' : '#aa4bfa'; g.globalAlpha = 0.13 * (1 - turn); g.lineWidth = 24 * head[2]; g.stroke(); g.globalAlpha = 0.2 * (1 - turn); g.lineWidth = 13 * head[2]; g.stroke(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      if (turn > 0) { poly(pts); g.lineCap = turn > 0.6 ? 'butt' : 'round'; g.lineWidth = w0 * S; g.strokeStyle = '#aa4bfa'; g.stroke(); if (turn < 1) { g.globalAlpha = 0.85 * (1 - turn); g.lineWidth = 1.8 * S; g.strokeStyle = '#e6ccff'; g.stroke(); } }
      else for (i2 = 1; i2 < pts.length; i2++) {  bit(i2, day ? '#8a35ee' : '#aa4bfa', 6); }
      if (!turn) for (i2 = 1; i2 < pts.length; i2++) { var tail = Math.max(0, 1 - (pts.length - i2) / 30); bit(i2, tail > 0.66 ? '#ffffff' : tail > 0.33 ? '#f0e0ff' : tail > 0 ? '#e3c4ff' : '#d49bff', 1.8 + tail * 1.7); }

      g.globalCompositeOperation = light;
      // A little dust lifted by the light.
      if (!lite) for (i2 = 0; i2 < 34; i2++) { var born = i2 / 34, age = (run - born) * 2.6, s1 = Math.sin(i2 * 91.7), s2 = Math.cos(i2 * 47.3); if (age <= 0 || age >= 1) continue; var a0 = A[Math.floor(born * N)], p = see(a0[0] + s1 * 16 * age + s1 * 3, a0[1] + s2 * 16 * age + s2 * 3, 4 + age * (18 + 16 * Math.abs(s1))); if (!p[2]) continue; g.globalAlpha = Math.sin(age * Math.PI) * 0.8 * (1 - turn); g.fillStyle = i2 % 3 ? (day ? '#8a35ee' : '#c77aff') : day ? '#c77aff' : '#f6f3fa'; g.beginPath(); g.arc(p[0], p[1], Math.max(0.6, 0.75 * p[2]), 0, 7); g.fill(); }
      // The light itself, then one ring when the loop closes.
      var on = part(t, 130, 260) * (1 - part(t, 1380, 1560)); if (on > 0) { var h2 = 26 * head[2]; g.globalAlpha = on; g.drawImage(lamp, head[0] - h2, head[1] - h2, h2 * 2, h2 * 2); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(head[0], head[1], 3.6 * head[2], 0, 7); g.fill(); }
      var ring = part(t, 1310, 1640); if (ring > 0 && ring < 1) { g.globalAlpha = 0.6 * (1 - ring); g.strokeStyle = '#c77aff'; g.lineWidth = 2 * S * (1 - ring) + 0.5; g.beginPath(); g.arc(head[0], head[1], 105 * ring * S, 0, 7); g.stroke(); }
    };
    var next = self.requestAnimationFrame ? function (f) { self.requestAnimationFrame(f); } : function (f) { setTimeout(f, 16); };
    var loop = function () {
      var clock = Date.now(), t = clock - o.t0; if (t > 1900) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); return; }
      // A slow phone gets a simpler town, not a jerky one.
      if (before && !lite) { spent += clock - before; if (++frames === 9 && spent / frames > 27) { lite = true; dpr = 1; size(); } } before = clock;
      draw(t); next(loop);
    };
    loop();
  }

  var ready = function () { return document.getElementById('root').childElementCount; }, begun = Date.now(), leave = function (fly) {
    if (over) return; over = true; box.style.pointerEvents = 'none';
    var home = document.querySelector('.home'), logo = home && home.querySelector('.logo'), ends = logo && [logo.children[0], logo.children[1]].map(function (e) { return e.getBoundingClientRect(); });
    if (home) home.classList.add('enter');
    dispatchEvent(new Event('runloop:open'));
    if (!fly || !ends || !ends[0].width) { box.style.opacity = 0; setTimeout(function () { box.remove(); }, 300); return; }
    // The logo goes to its own place in the header, where the real one takes over.
    home.classList.add('landing'); box.style.backgroundColor = 'transparent';
    var ease = 'cubic-bezier(.6,0,.15,1)', to = function (el, r, ms) { var b = el.getBoundingClientRect(), p = el.querySelector(':scope>path').getBoundingClientRect(), k = r.width / p.width; return el.animate([{ transform: 'none' }, { transform: 'translate(' + (r.left - b.left - k * (p.left - b.left)) + 'px,' + (r.top - b.top - k * (p.top - b.top)) + 'px) scale(' + k + ')' }], { duration: ms, easing: ease, fill: 'forwards' }); };
    sign.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    to(mark, ends[0], 400); to(word, ends[1], 520);
    // A timer rather than an event: the header logo must come back whatever happens.
    setTimeout(function () { home.classList.remove('landing'); box.remove(); }, 530);
  };
  box.addEventListener('pointerdown', function () { leave(false); }); // a touch goes straight to the app

  var show = function (el, frames, delay, duration, easing) { return el.animate(frames, { delay: calm ? 0 : delay, duration: calm ? 200 : duration, easing: easing || 'ease-out', fill: 'both' }); };
  show(mark, [{ opacity: 0 }, { opacity: 1 }], 1790, 70, 'linear');
  show(word, [{ opacity: 0, transform: 'translateY(10px)', clipPath: 'inset(-10% 100% -10% -5%)' }, { opacity: 1, transform: 'none', clipPath: 'inset(-10% -5% -10% -5%)' }], 1640, 460, 'cubic-bezier(.2,.8,.2,1)');
  show(sign, [{ opacity: 0, letterSpacing: '.42em' }, { opacity: 1, letterSpacing: '.3em' }], 1820, 420, 'cubic-bezier(.2,.8,.2,1)');
  if (!calm) {
    $('.light').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(200px)' }], { delay: 1860, duration: 480, easing: 'ease-in-out', fill: 'both' });
    // The loop follows the streets of the grid, corners softened. Centre line of the official symbol for its last shape.
    var U = [-460, -394, -330, -262, -200, -136, -84, -28, 34, 92, 150, 214, 282, 346, 410], V = [-600, -536, -470, -404, -340, -272, -210, -150, -96, -40, 20, 74, 132, 196, 262, 330, 394, 458];
    var turns = [[-28, 132], [-84, 132], [-84, 74], [-136, 74], [-136, -40], [-84, -40], [-84, -96], [34, -96], [34, -150], [92, -150], [92, -40], [150, -40], [150, 74], [34, 74], [34, 132], [-28, 132]], way = [turns[0]], N = 150, A = [], B = [], i, k;
    for (i = 1; i < turns.length - 1; i++) { var p = turns[i - 1], c = turns[i], q = turns[i + 1], near = function (a) { var l = Math.hypot(a[0] - c[0], a[1] - c[1]); return [c[0] + (a[0] - c[0]) * 9 / l, c[1] + (a[1] - c[1]) * 9 / l]; }, s = near(p), e = near(q); for (k = 0; k <= 4; k++) { var x = k / 4, y = 1 - x; way.push([y * y * s[0] + 2 * x * y * c[0] + x * x * e[0], y * y * s[1] + 2 * x * y * c[1] + x * x * e[1]]); } }
    way.push(turns[turns.length - 1]);
    var cut = [0], C = Math.cos(0.21), Z = Math.sin(0.21); for (i = 1; i < way.length; i++) cut.push(cut[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
    var probe = document.createElementNS('http://www.w3.org/2000/svg', 'path'); probe.setAttribute('d', 'M10.500 100L23.700 38C28 22 42 10.500 59 10.500H66.300C78 10.500 86 21 83.700 35.500C81 50 69 60.200 55.600 60.200H46C43 60.200 42 62.500 43 66L56.500 100');
    var full = probe.getTotalLength(), len = cut[cut.length - 1];
    for (k = 0, i = 1; k <= N; k++) { var d = len * k / N; while (i < cut.length - 1 && cut[i] < d) i++; var r = (d - cut[i - 1]) / (cut[i] - cut[i - 1] || 1), u = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * r, v = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * r, b = probe.getPointAtLength(full * k / N); A.push([200 + u * C - v * Z, 200 + u * Z + v * C]); B.push([139 + b.x * 1.28, 108 + b.y * 1.28]); }
    var o = { w: W, h: H, s: S, a: A, b: B, u: U, v: V, dpr: devicePixelRatio || 1, day: document.documentElement.dataset.theme !== 'dark', t0: begun };
    try {
      if (!canvas.transferControlToOffscreen) throw 0;
      var url = URL.createObjectURL(new Blob(['onmessage=function(e){(' + scene + ')(e.data.c,e.data.o)}'], { type: 'text/javascript' })), worker = new Worker(url), off = canvas.transferControlToOffscreen();
      worker.postMessage({ c: off, o: o }, [off]); setTimeout(function () { worker.terminate(); URL.revokeObjectURL(url); }, 2400);
    } catch (e) { if (canvas.isConnected && !worker) scene(canvas, o); }
  }
  // The app is ready underneath: leave. If it is not, the logo simply stays, six seconds at the very most.
  (function wait() { if (over) return; var t = Date.now() - begun; if (t > (calm ? 700 : 2380) && (ready() || t > 6000)) return leave(!calm); setTimeout(wait, 30); })();
})();
