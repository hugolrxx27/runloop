import { describe, expect, it } from 'vitest';
import { paceRange, paceSeries, ticks } from '../src/lib/pace';
import type { Segment, TrackPoint } from '../src/lib/tracker';

const seg = (m0: number, m1: number, pace: number, t0 = 0, via: Segment['via'] = 'start'): Segment => ({ via, paused: 0, pts: Array.from({ length: Math.floor((m1 - m0) / 9) + 1 }, (_, i): TrackPoint => [0, 0, t0 + (i * 9 * pace) / 1000, m0 + i * 9]) });

describe('graphique d’allure', () => {
  it('retrouve exactement une allure constante', () => { for (const p of paceSeries([seg(0, 3000, 330)], 3000).flat()) expect(p.pace).toBeCloseTo(330, 5); });
  it('montre un changement d’allure au bon endroit', () => {
    const a = seg(0, 1000, 300), last = a.pts.at(-1)!, b = seg(last[3], 2000, 400, last[2]);
    const s = paceSeries([{ ...a, pts: [...a.pts, ...b.pts.slice(1)] }], 2000).flat();
    expect(s.find((p) => p.metres > 900)!.pace).toBeCloseTo(300); expect(s.find((p) => p.metres > 1100)!.pace).toBeCloseTo(400);
  });
  it('laisse un trou pour une pause ou un signal perdu, sans rien relier', () => {
    const s = paceSeries([seg(0, 1000, 300), seg(1600, 2600, 300, 900, 'gap')], 2600);
    expect(s).toHaveLength(2); expect(s[0].at(-1)!.metres).toBeLessThan(1001); expect(s[1][0].metres).toBeGreaterThanOrEqual(1700);
  });
  it('n’affiche rien avant 100 m mesurés', () => { expect(paceSeries([seg(0, 90, 300)], 90)).toEqual([]); expect(paceSeries([], 0)).toEqual([]); });
  it('reste instantané sur un marathon', () => { const m = [seg(0, 42195, 330)], t = performance.now(); for (let i = 0; i < 20; i++) paceSeries(m, 42195); expect((performance.now() - t) / 20).toBeLessThan(10); });
  it('garde une échelle lisible malgré un arrêt', () => {
    const flat = Array.from({ length: 100 }, (_, i) => ({ metres: i * 25, pace: 300 + (i % 10) })); flat[50].pace = 3000;
    const [lo, hi] = paceRange([flat]); expect(lo).toBeLessThan(300); expect(hi).toBeGreaterThan(310); expect(hi).toBeLessThan(420);
    expect(ticks(290, 400, [15, 30, 60], 5)).toEqual([300, 330, 360, 390]);
  });
});
