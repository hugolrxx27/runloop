import { describe, expect, it } from 'vitest';
import { Tracker, slice, type Snapshot } from '../src/lib/tracker';
import { toRunGpx } from '../src/lib/share';
import { pathLength } from '../src/lib/geo';
import { resample, type Line } from '../src/lib/signature';
import type { SavedRoute } from '../src/lib/db';

const m = 1 / 111195, T0 = 1_700_000_000_000;
const square: Line = [[0, 0], [0, 500 * m], [500 * m, 500 * m], [500 * m, 0], [0, 0]];
const route = { line: square, distance: 2000, target: 2000 } as SavedRoute;
const noise = (amp: number, seed = 7) => { let r = seed; return () => { r = (r * 16807) % 2147483647; return (r / 2147483647 - 0.5) * 2 * amp * m; }; };
/** One fix per second at 3 m/s; `skip` drops fixes, as a lock screen does. */
function run(t: Tracker, { amp = 3, from = 0, to = 2000, skip = (_: number) => false, at = T0, v = 3 } = {}) {
  const n = noise(amp), pts = resample(square, v);
  for (let i = Math.round(from / v); i <= Math.min(pts.length - 1, Math.round(to / v)); i++) {
    if (!skip(i * v)) t.fix(pts[i][0] + n(), pts[i][1] + n(), 6, at + (i - from / v) * 1000);
  }
  return at + ((Math.min(to, 2000) - from) / v) * 1000;
}

describe('suivi de course', () => {
  it('mesure distance, durée, allure et boucle terminée', () => {
    const t = new Tracker(route), end = run(t), r = t.finish('x', route, end);
    expect(Math.abs(r.distance / 2000 - 1)).toBeLessThan(0.03);
    expect(r.duration).toBeCloseTo(2000 / 3, -1);
    expect(r.completed).toBe(true); expect(r.estimated).toBe(0);
    expect(t.speed(end)! * 1).toBeGreaterThan(2.6); expect(t.speed(end)!).toBeLessThan(3.4);
    expect(r.best!.span).toBe(500); expect(r.best!.pace).toBeGreaterThan(300); expect(r.best!.pace).toBeLessThan(345);
    expect(r.splits.length).toBeGreaterThanOrEqual(1);
    expect(r.splits.reduce((s, x) => s + x.seconds, 0)).toBeLessThanOrEqual(r.duration + 0.01);
  });
  it('ne compte rien à l’arrêt', () => {
    const t = new Tracker(route), n = noise(3);
    for (let i = 0; i < 300; i++) t.fix(n(), n(), 6, T0 + i * 1000);
    expect(t.metres).toBeLessThan(10); expect(t.speed(T0 + 299000)).toBe(0);
  });
  it('pause : ni temps ni distance, même en marchant', () => {
    const t = new Tracker(route);
    let now = run(t, { to: 600 }); const d = t.metres, a = t.active(now);
    t.pause(now);
    for (let i = 0; i < 120; i++) t.fix(100 * m, (500 - i) * m, 6, now + i * 1000);
    expect(t.metres).toBe(d); expect(t.active(now + 120000)).toBe(a); expect(t.speed(now + 5000)).toBeNull();
    now += 120000; t.resume(now);
    const end = run(t, { from: 600, at: now }), r = t.finish('x', route, end);
    expect(r.paused).toBeCloseTo(120, 0); expect(r.duration).toBeCloseTo(667, -1);
    expect(Math.abs(r.distance / 2000 - 1)).toBeLessThan(0.03); expect(r.completed).toBe(true);
    expect(r.track.map((s) => s.via)).toEqual(['start', 'pause']);
  });
  it('écran verrouillé 3 min : distance estimée le long du tracé, et signalée', () => {
    const t = new Tracker(route), end = run(t, { skip: (d) => d > 300 && d < 840 }), r = t.finish('x', route, end);
    expect(Math.abs(r.distance / 2000 - 1)).toBeLessThan(0.03);
    expect(r.estimated).toBeGreaterThan(500); expect(r.estimated).toBeLessThan(580);
    expect(t.bridged!.seconds).toBeGreaterThan(170);
    expect(pathLength(r.track[1].bridge!)).toBeCloseTo(r.estimated, 0);
    expect(r.completed).toBe(true);
    expect(toRunGpx(r).match(/<trkseg>/g)).toHaveLength(2);
  });
  it('ignore les sauts GPS impossibles', () => {
    const t = new Tracker(route); run(t, { to: 300 }); const d = t.metres;
    expect(t.fix(800 * m, 800 * m, 10, T0 + 101000)).toBe(false);
    expect(t.fix(0, 306 * m, 90, T0 + 102000)).toBe(false);
    expect(t.metres).toBe(d);
  });
  it('position confirmée ailleurs : suivie, sans distance fictive', () => {
    const t = new Tracker(route); run(t, { to: 300 }); const d = t.metres;
    for (let i = 1; i <= 8; i++) t.fix(-400 * m, 300 * m, 6, T0 + (100 + i) * 1000);
    expect(t.metres).toBe(d); expect(t.state.off).toBe(true); expect(t.state.gap).toBeCloseTo(400, -1);
  });
  it('sortie de parcours : distance au tracé et retour', () => {
    const t = new Tracker(route); let now = run(t, { to: 250 });
    for (let i = 1; i <= 40; i++) t.fix(-i * 3 * m, 250 * m, 6, (now += 1000));
    expect(t.state.off).toBe(true); expect(t.state.gap).toBeCloseTo(120, -1);
    for (let i = 39; i >= 0; i--) t.fix(-i * 3 * m, 250 * m, 6, (now += 1000));
    expect(t.state.off).toBe(false);
  });
  it('reprend après fermeture de l’app', () => {
    const a = new Tracker(route); run(a, { to: 900 });
    const snap: Snapshot = JSON.parse(JSON.stringify(a.snapshot()));
    const b = new Tracker(route, snap); expect(b.metres).toBe(a.metres); expect(b.lastSeen).toBe(T0 + 300000);
    const end = run(b, { from: 1200, at: T0 + 400000 }), r = b.finish('x', route, end);
    expect(Math.abs(r.distance / 2000 - 1)).toBeLessThan(0.04); expect(r.estimated).toBeGreaterThan(250); expect(r.completed).toBe(true);
  });
  it('meilleure allure : trouve la portion rapide', () => {
    const t = new Tracker(route); let now = run(t, { to: 900, v: 2.5, amp: 0 });
    now = run(t, { from: 900, to: 1500, v: 4, at: now, amp: 0 });
    const r = t.finish('x', route, now);
    expect(r.best!.pace).toBeCloseTo(250, -1);
  });
});
it('découpe un tracé', () => { expect(pathLength(slice(square, 300, 1200))).toBeCloseTo(900, 0); });
