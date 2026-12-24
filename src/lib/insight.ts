import { bestPace, type SavedRun } from './tracker';

type Run = Pick<SavedRun, 'id' | 'at' | 'distance' | 'duration' | 'estimated' | 'track' | 'splits' | 'route'>;
const DAY = 864e5;
const sure = (r: Run) => r.duration > 0 && r.estimated <= r.distance * 0.05;
export const paceKm = (r: Pick<Run, 'distance' | 'duration'>) => (r.duration / r.distance) * 1000;

export interface Compared { same: boolean; count: number; /** seconds per km, negative = faster than usual */ gap: number; list: { id: string; at: number; pace: number }[] }
/** This outing against earlier ones: the same route if already run, otherwise a close distance over six months. */
export function compare(run: Run, all: Run[]): Compared | null {
  if (!sure(run) || run.distance < 1000) return null;
  const before = all.filter((r) => r.id !== run.id && r.at < run.at && sure(r) && r.distance >= 1000 && Math.abs(r.distance / run.distance - 1) <= 0.15);
  const again = before.filter((r) => r.route.id === run.route.id), pool = again.length ? again : before.filter((r) => run.at - r.at < 180 * DAY);
  if (!pool.length) return null;
  const list = [...pool].sort((a, b) => b.at - a.at).slice(0, 5), mean = list.reduce((s, r) => s + paceKm(r), 0) / list.length;
  return { same: again.length > 0, count: list.length, gap: paceKm(run) - mean, list: [{ id: run.id, at: run.at, pace: paceKm(run) }, ...list.map((r) => ({ id: r.id, at: r.at, pace: paceKm(r) }))].reverse() };
}
/** Records this outing broke on its day. A first time at a distance is a first, not a record. */
export function broken(run: Run, all: Run[], spans: number[]) {
  const before = all.filter((r) => r.id !== run.id && r.at < run.at), out: { span: number; seconds: number; gain: number | null }[] = [];
  for (const span of spans) {
    if (run.distance < span) continue;
    const p = bestPace(run.track, span); if (!p) continue;
    const old = before.filter((r) => r.distance >= span).map((r) => bestPace(r.track, span)).filter((v): v is number => !!v);
    const top = Math.min(...old);
    if (!old.length || p < top - 0.05) out.push({ span, seconds: (p * span) / 1000, gain: old.length ? ((top - p) * span) / 1000 : null });
  }
  const m = (r: Run) => r.distance - r.estimated, far = Math.max(0, ...before.map(m));
  return { spans: out, farthest: before.length > 0 && m(run) > far + 10 ? m(run) - far : 0 };
}
export type Remark = 'first' | 'record' | 'farthest' | 'faster' | 'even' | 'finish';
/** One sentence at most, and only when a figure backs it. */
export function remark(run: Run, all: Run[], spans: number[]): Remark | null {
  if (run.distance < 1000) return null;
  if (!all.some((r) => r.id !== run.id && r.at < run.at)) return 'first';
  const b = broken(run, all, spans), c = compare(run, all), full = run.splits.filter((s) => s.metres > 990);
  if (b.spans.some((s) => s.gain)) return 'record';
  if (b.farthest > 100) return 'farthest';
  if (c && c.count >= 2 && c.gap <= -5) return 'faster';
  if (!sure(run) || full.length < 3) return null;
  const v = full.map((s) => (s.seconds / s.metres) * 1000), mean = v.reduce((a, x) => a + x, 0) / v.length;
  if (v.every((x) => Math.abs(x / mean - 1) < 0.03)) return 'even';
  return v.at(-1)! < mean * 0.97 && v.at(-1)! === Math.min(...v) ? 'finish' : null;
}

// ---- Progress over a period
export type Range = '7d' | '30d' | '3m' | '12m';
export interface Bucket { from: number; to: number; metres: number; seconds: number; runs: number }
export function buckets(runs: Pick<Run, 'at' | 'distance' | 'duration'>[], range: Range, now: number): { now: Bucket[]; before: Bucket } {
  const d = new Date(now), at = (days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - days).getTime(), month = (n: number) => new Date(d.getFullYear(), d.getMonth() - n, 1).getTime();
  const edges = range === '12m' ? Array.from({ length: 13 }, (_, i) => month(11 - i)) : range === '3m' ? Array.from({ length: 14 }, (_, i) => at(90 - i * 7)) : Array.from({ length: (range === '7d' ? 7 : 30) + 1 }, (_, i) => at((range === '7d' ? 6 : 29) - i));
  const sum = (from: number, to: number): Bucket => { const l = runs.filter((r) => r.at >= from && r.at < to); return { from, to, metres: l.reduce((s, r) => s + r.distance, 0), seconds: l.reduce((s, r) => s + r.duration, 0), runs: l.length }; };
  const first = edges[0], back = range === '12m' ? month(23) : at({ '7d': 13, '30d': 59, '3m': 181 }[range]);
  return { now: edges.slice(1).map((e, i) => sum(edges[i], e)), before: sum(back, first) };
}

// ---- Badges and challenges, all proven by saved outings
export type Badge = { id: string; at: number | null; have: number; need: number };
const weekKey = (at: number) => { const d = new Date(at); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY - ((d.getDay() + 6) % 7)) / 7); };
export function badges(all: Run[]): Badge[] {
  const runs = [...all].sort((a, b) => a.at - b.at), real = (r: Run) => r.distance - r.estimated, out: Badge[] = [];
  const once = (id: string, need: number) => { const r = runs.find((x) => real(x) >= need); out.push({ id, at: r?.at ?? null, have: Math.min(need, Math.max(0, ...runs.map(real))), need }); };
  once('km1', 1000); once('km5', 5000); once('km10', 10000); once('half', 21097);
  const run = (id: string, need: number, step: (r: Run, sofar: number) => number) => { let v = 0, at: number | null = null, top = 0; for (const r of runs) { v = step(r, v); top = Math.max(top, v); if (at === null && v >= need) at = r.at; } out.push({ id, at, have: Math.min(need, top), need }); };
  run('runs10', 10, (_, v) => v + 1); run('runs50', 50, (_, v) => v + 1); run('total100', 100000, (r, v) => v + real(r));
  const seen = new Set<string>(); run('loops5', 5, (r) => seen.add(r.route.id).size);
  let last = -9; run('weeks4', 4, (r, v) => { const w = weekKey(r.at), n = w === last ? v : w === last + 1 ? v + 1 : 1; last = w; return n; });
  return out;
}
export interface Challenge { id: 'outings' | 'loops' | 'steady'; have: number; need: number }
/** This month's challenges. None of them asks to run faster, or on two days in a row. */
export function challenges(all: Run[], now: number): Challenge[] {
  const d = new Date(now), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), month = all.filter((r) => r.at >= from), old = new Set(all.filter((r) => r.at < from).map((r) => r.route.id));
  return [
    { id: 'outings', have: Math.min(8, month.length), need: 8 },
    { id: 'loops', have: Math.min(3, new Set(month.map((r) => r.route.id).filter((i) => !old.has(i))).size), need: 3 },
    { id: 'steady', have: Math.min(4, new Set(month.map((r) => weekKey(r.at))).size), need: 4 },
  ];
}
