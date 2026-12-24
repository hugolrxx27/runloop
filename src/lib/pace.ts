import type { Segment } from './tracker';

export interface PacePoint { metres: number; /** seconds per kilometre */ pace: number }
/** Unbroken stretches of measured running. A pause or a lost signal leaves a hole: nothing is drawn across it. */
export type PaceSeries = PacePoint[][];

/** Pace over the last `span` metres, read along the measured track. Only reads GPS points, never fills in. */
export function paceSeries(segs: Segment[], total: number, count = 160, span = 100): PaceSeries {
  const step = Math.max(25, total / count), out: PaceSeries = [];
  for (const { pts } of segs) {
    const first = pts[0]?.[3], last = pts.at(-1)?.[3];
    if (first === undefined || last === undefined || last - first < span) continue;
    let i = 1, j = 1;
    const at = (x: number, k: number) => { const [, , t0, m0] = pts[k - 1], [, , t1, m1] = pts[k]; return m1 > m0 ? t0 + ((t1 - t0) * (x - m0)) / (m1 - m0) : t1; };
    const piece: PacePoint[] = [];
    const add = (x: number) => {
      while (i < pts.length - 1 && pts[i][3] < x) i++;
      while (j < pts.length - 1 && pts[j][3] < x - span) j++;
      piece.push({ metres: x, pace: ((at(x, i) - at(x - span, j)) / span) * 1000 });
    };
    let x = Math.ceil((first + span) / step) * step;
    for (; x < last; x += step) add(x);
    add(last);
    out.push(piece);
  }
  return out;
}
/** Values the axis must show. Rare extremes (a red light) may leave the frame rather than flatten the rest. */
export function paceRange(series: PaceSeries, unit = 1): [number, number] {
  const v = series.flat().map((p) => p.pace * unit).sort((a, b) => a - b);
  if (!v.length) return [0, 0];
  const q = (f: number) => v[Math.min(v.length - 1, Math.floor(v.length * f))];
  let lo = v[0] - 5, hi = Math.min(v[v.length - 1], q(0.9) * 1.25) + 5;
  if (hi - lo < 60) { const c = (hi + lo) / 2; lo = c - 30; hi = c + 30; }
  return [Math.max(0, lo), hi];
}
export function ticks(lo: number, hi: number, steps: number[], max: number): number[] {
  const s = steps.find((x) => Math.floor(hi / x) - Math.ceil(lo / x) + 1 <= max) ?? steps[steps.length - 1], out: number[] = [];
  for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(v);
  return out;
}
