import { bestPace, splits, type SavedRun } from './tracker';

/** 1 = Monday … 7 = Sunday, as the runner's country starts its week. */
export function firstDay(locale: string): number {
  try { const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }; return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? (/-US$/.test(locale) ? 7 : 1); } catch { return 1; }
}
export function weekStart(now: number, first = 1): number {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - (first % 7) + 7) % 7));
  return d.getTime();
}
export function weekOf(runs: Pick<SavedRun, 'at' | 'distance'>[], now: number, first = 1) {
  const from = weekStart(now, first), list = runs.filter((r) => r.at >= from);
  return { count: list.length, metres: list.reduce((s, r) => s + r.distance, 0) };
}
/** Splits every `span` metres. Kilometres are stored with the run; other units are computed from its track. */
export function splitsBy(run: Pick<SavedRun, 'track' | 'distance' | 'duration' | 'splits'>, span: number): SavedRun['splits'] {
  if (span === 1000) return run.splits;
  const k = 1000 / span;
  const track = run.track.map((s) => ({ ...s, pts: s.pts.map(([a, b, sec, m]): [number, number, number, number] => [a, b, sec, m * k]) }));
  return splits(track, run.distance * k, run.duration).map((s) => ({ metres: s.metres / k, seconds: s.seconds }));
}

/** Metres run on each day of the current week, first day first. */
export function daysOf(runs: Pick<SavedRun, 'at' | 'distance'>[], now: number, first = 1): number[] {
  const start = new Date(weekStart(now, first)), out = [0, 0, 0, 0, 0, 0, 0];
  const edge = (i: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i).getTime();
  for (const r of runs) for (let i = 0; i < 7; i++) if (r.at >= edge(i) && r.at < edge(i + 1)) out[i] += r.distance;
  return out;
}
/** Metres run in each of the last `n` weeks, oldest first. */
export function weeksOf(runs: Pick<SavedRun, 'at' | 'distance'>[], now: number, first = 1, n = 8): { from: number; metres: number }[] {
  const s = new Date(weekStart(now, first)), at = (i: number) => new Date(s.getFullYear(), s.getMonth(), s.getDate() - 7 * i).getTime();
  return Array.from({ length: n }, (_, k) => { const i = n - 1 - k, from = at(i), to = at(i - 1); return { from, metres: runs.reduce((a, r) => a + (r.at >= from && r.at < to ? r.distance : 0), 0) }; });
}
export interface Best { id: string; at: number; seconds?: number; metres?: number }
/** Records proven by an unbroken stretch of measured GPS track. Pauses and estimated parts never count. */
export function records<R extends SavedRun>(runs: R[], spans: number[]) {
  const over = spans.map((span) => {
    let best: Best | null = null;
    for (const r of runs) { if (r.distance < span) continue; const p = bestPace(r.track, span); if (p && (!best || (p * span) / 1000 < best.seconds!)) best = { id: r.id, at: r.at, seconds: (p * span) / 1000 }; }
    return { span, best };
  });
  const top = (f: (r: R) => number) => runs.reduce<R | null>((a, r) => (!a || f(r) > f(a) ? r : a), null);
  return { over, farthest: top((r) => r.distance - r.estimated), longest: top((r) => r.duration) };
}

/** One calendar month, day by day. back: months before this one. lead: empty cells before the 1st. */
export function monthOf<R extends Pick<SavedRun, 'at' | 'distance'>>(runs: R[], now: number, back = 0, first = 1) {
  const n = new Date(now), y = n.getFullYear(), mo = n.getMonth() - back, from = new Date(y, mo, 1), size = new Date(y, mo + 1, 0).getDate();
  const days = Array.from({ length: size }, (_, i) => { const at = new Date(y, mo, i + 1).getTime(), to = new Date(y, mo, i + 2).getTime(), list = runs.filter((r) => r.at >= at && r.at < to); return { at, runs: list, metres: list.reduce((s, r) => s + r.distance, 0) }; });
  return { from: from.getTime(), lead: (from.getDay() - (first % 7) + 7) % 7, days, count: days.reduce((s, d) => s + d.runs.length, 0), metres: days.reduce((s, d) => s + d.metres, 0) };
}
