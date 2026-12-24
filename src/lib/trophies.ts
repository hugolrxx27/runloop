import type { SavedRun } from './tracker';
import { weekStart } from './stats';

/** Trophies and monthly challenges, all proven by saved outings. Nothing here asks to run faster, or two days in a row. */
type Run = Pick<SavedRun, 'id' | 'at' | 'distance' | 'estimated' | 'completed' | 'route'>;
const DAY = 864e5;
const real = (r: Run) => r.distance - r.estimated;
const weekKey = (at: number) => { const d = new Date(at); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY - ((d.getDay() + 6) % 7)) / 7); };
/** A 5 km loop may measure 4.99 km: GPS and loops are both good to about 1 %. */
export const reached = (metres: number, need: number) => metres >= need * 0.99;

// ---- Goals the runner set. Goals change, so the outing that reached one is written down on the day.
export interface Won { key: string; run: string; at: number }
const KEY = 'runloop.won';
export const loadWon = (): Won[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
export const saveWon = (w: Won[]) => localStorage.setItem(KEY, JSON.stringify(w));
/** Goals this outing has just reached. week: metres per week, 0 = none. */
export function goalsBy(run: Run, all: Run[], week: number, target: { kind: 'far' | 'month'; metres: number } | null, first = 1): Won[] {
  const others = all.filter((r) => r.id !== run.id), out: Won[] = [], add = (key: string) => out.push({ key, run: run.id, at: run.at });
  const sum = (from: number) => others.filter((r) => r.at >= from && r.at <= run.at).reduce((s, r) => s + r.distance, 0);
  if (week > 0) { const from = weekStart(run.at, first), had = sum(from); if (had < week && had + run.distance >= week) add(`week:${from}`); }
  if (target?.kind === 'far' && reached(real(run), target.metres) && !others.some((r) => reached(real(r), target.metres))) add(`far:${target.metres}`);
  if (target?.kind === 'month') { const d = new Date(run.at), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), had = sum(from); if (had < target.metres && had + run.distance >= target.metres) add(`month:${from}:${target.metres}`); }
  return out;
}

// ---- Challenges of a month
export type Task = 'outings' | 'steady' | 'distance' | 'long' | 'loops' | 'finish' | 'again' | 'morning' | 'weekend' | 'days';
export interface Challenge { id: Task; have: number; need: number }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const monthAt = (at: number, n = 0) => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
/** Which challenges, and how far: set by the outings before the month, so they never move during it. */
function pick(before: Run[], from: number): { id: Task; need: number }[] {
  const d = new Date(from), m = d.getFullYear() * 12 + d.getMonth(), past = before.filter((r) => r.at >= monthAt(from, -3));
  const long = clamp(Math.floor((Math.max(0, ...past.map(real)) * 0.8) / 1000) * 1000, 2000, 15000);
  // The first challenges were promised with these figures until the end of 2026: they stay.
  if (from < new Date(2027, 0, 1).getTime()) return [{ id: 'outings', need: 8 }, { id: 'loops', need: 3 }, { id: 'steady', need: 4 }, { id: 'long', need: long }, { id: 'weekend', need: 2 }];
  // About a tenth more than the recent average, never a leap.
  const more = clamp(Math.ceil((past.reduce((s, r) => s + real(r), 0) / 3) * 1.1 / 5000) * 5000, 10000, 200000);
  return [
    m % 2 ? { id: 'steady', need: 4 } : { id: 'outings', need: clamp(Math.round(past.length / 3) + 1, 4, 12) },
    (m >> 1) % 2 ? { id: 'long', need: long } : { id: 'distance', need: more },
    ([{ id: 'loops', need: 3 }, { id: 'finish', need: 3 }, { id: 'again', need: 2 }] as const)[m % 3],
    ([{ id: 'weekend', need: 2 }, { id: 'morning', need: 2 }, { id: 'days', need: 3 }] as const)[(m + Math.floor(m / 3)) % 3],
  ];
}
function count(id: Task, month: Run[], before: Run[]): number {
  const old = new Set(before.map((r) => r.route.id)), uniq = (f: (r: Run) => unknown, l = month) => new Set(l.map(f)).size, on = (r: Run) => new Date(r.at);
  switch (id) {
    case 'outings': return month.length;
    case 'steady': return uniq((r) => weekKey(r.at));
    case 'distance': return month.reduce((s, r) => s + real(r), 0);
    case 'long': return Math.max(0, ...month.map(real));
    case 'loops': return uniq((r) => r.route.id, month.filter((r) => !old.has(r.route.id)));
    case 'finish': return month.filter((r) => r.completed).length;
    case 'again': return month.filter((r) => old.has(r.route.id) || (old.add(r.route.id), false)).length;
    case 'morning': return month.filter((r) => on(r).getHours() >= 4 && on(r).getHours() < 9).length;
    case 'weekend': return uniq((r) => weekKey(r.at), month.filter((r) => on(r).getDay() % 6 === 0));
    case 'days': return uniq((r) => on(r).getDay());
  }
}
const met = (id: Task, have: number, need: number) => (id === 'long' ? reached(have, need) : have >= need);
export function challenges(all: Run[], now: number): Challenge[] {
  const from = monthAt(now), to = monthAt(now, 1), before = all.filter((r) => r.at < from), month = all.filter((r) => r.at >= from && r.at < to).sort((a, b) => a.at - b.at);
  return pick(before, from).map(({ id, need }) => { const have = count(id, month, before); return { id, need, have: met(id, have, need) ? need : have }; });
}
/** Every challenge ever met, with the outing that met it. */
export function completed(all: Run[]): { id: Task; need: number; run: Run }[] {
  const runs = [...all].sort((a, b) => a.at - b.at), out: { id: Task; need: number; run: Run }[] = [];
  for (const from of new Set(runs.map((r) => monthAt(r.at)))) {
    const before = runs.filter((r) => r.at < from), month = runs.filter((r) => r.at >= from && r.at < monthAt(from, 1));
    for (const { id, need } of pick(before, from)) { const i = month.findIndex((_, k) => met(id, count(id, month.slice(0, k + 1), before), need)); if (i >= 0) out.push({ id, need, run: month[i] }); }
  }
  return out.sort((a, b) => a.run.at - b.run.at);
}

// ---- Trophies: seven series, five levels each
export type Series = 'far' | 'total' | 'runs' | 'weeks' | 'loops' | 'tasks' | 'goals';
export const LEVELS: Record<Series, number[]> = {
  far: [1000, 5000, 10000, 21097, 42195], total: [50000, 100000, 250000, 500000, 1000000], runs: [10, 25, 50, 100, 250],
  weeks: [4, 8, 12, 26, 52], loops: [5, 10, 25, 50, 100], tasks: [1, 5, 10, 20, 40], goals: [1, 5, 10, 20, 40],
};
export interface Level { need: number; at: number | null; run: string | null }
export interface Trophies { id: Series; have: number; levels: Level[]; /** how many levels are won */ won: number }
export function trophies(all: Run[], won: Won[] = []): Trophies[] {
  const runs = [...all].sort((a, b) => a.at - b.at), ids = new Set(runs.map((r) => r.id));
  const serie = <T>(id: Series, list: T[], who: (x: T) => { id: string; at: number }, step: (x: T, v: number) => number): Trophies => {
    const levels: Level[] = LEVELS[id].map((need) => ({ need, at: null, run: null })); let v = 0, have = 0;
    for (const x of list) { v = step(x, v); have = Math.max(have, v); for (const l of levels) if (l.at === null && (id === 'far' ? reached(v, l.need) : v >= l.need)) { l.at = who(x).at; l.run = who(x).id; } }
    return { id, have, levels, won: levels.filter((l) => l.at !== null).length };
  };
  const me = (r: Run) => r, seen = new Set<string>(); let last = -9;
  return [
    serie('far', runs, me, (r) => real(r)), serie('total', runs, me, (r, v) => v + real(r)), serie('runs', runs, me, (_, v) => v + 1),
    serie('weeks', runs, me, (r, v) => { const w = weekKey(r.at), n = w === last ? v : w === last + 1 ? v + 1 : 1; last = w; return n; }),
    serie('loops', runs, me, (r) => seen.add(r.route.id).size), serie('tasks', completed(runs), (x) => x.run, (_, v) => v + 1),
    serie('goals', won.filter((w) => ids.has(w.run)).sort((a, b) => a.at - b.at), (w) => ({ id: w.run, at: w.at }), (_, v) => v + 1),
  ];
}
/** What one outing brought. Highest level first. */
export function wins(run: Run, all: Run[], won: Won[] = []) {
  const list = all.some((r) => r.id === run.id) ? all : [run, ...all];
  return {
    trophies: trophies(list, won).flatMap((s) => s.levels.flatMap((l, i) => (l.run === run.id ? [{ id: s.id, level: i, need: l.need, next: s.levels[i + 1]?.need ?? null }] : []))).sort((a, b) => b.level - a.level),
    tasks: completed(list).filter((m) => m.run.id === run.id).map(({ id, need }) => ({ id, need })),
  };
}
/** The locked trophy closest to being won. */
export function closest(all: Trophies[]) {
  return all.filter((s) => s.won < s.levels.length && s.have > 0).map((s) => ({ id: s.id, level: s.won, need: s.levels[s.won].need, have: s.have })).sort((a, b) => b.have / b.need - a.have / a.need)[0] ?? null;
}
