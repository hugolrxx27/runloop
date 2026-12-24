import { splits, type SavedRun } from './tracker';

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
