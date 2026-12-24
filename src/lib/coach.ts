/**
 * Training plans from fixed rules and the runner's own data. Nothing leaves the phone, nothing is guessed.
 * - The longest outing never grows by more than 10 % over the longest one so far (injury risk rises beyond: BJSM 2025, 5 205 runners).
 * - Most of the time is easy running; demanding minutes stay under a fifth of the week, and never follow one another.
 * - Beginners alternate running and walking, with a rest day in between.
 * - The plan is never made harder by itself: every change is a proposal the runner accepts or not.
 */
import type { SavedRun } from './tracker';

export const GOALS = ['5k', '10k', 'half', 'marathon', 'endurance', 'speed', 'restart', 'regular'] as const;
export type Goal = (typeof GOALS)[number];
export type Level = 'new' | 'some' | 'steady';
export type Kind = 'walkrun' | 'easy' | 'long' | 'recovery' | 'tempo' | 'intervals' | 'goal';
export type Feel = 'easy' | 'good' | 'hard' | 'pain';
export interface Session {
  id: string; date: string; week: number; kind: Kind;
  /** Seconds. The body is `n` efforts of `on`, separated by `off` of walking or jogging. */
  warm: number; n: number; on: number; off: number; cool: number;
  metres?: number;
  run?: string; manual?: boolean; skipped?: boolean; feel?: Feel; light?: boolean;
}
export interface Wishes { goal: Goal; level: Level; /** 0 = Sunday */ days: number[]; /** longest session possible, minutes */ max: number; /** no demanding sessions */ soft: boolean; /** Minutes the runner says they can run, used until real outings exist */ longest?: number; /** Run/walk weeks already behind */ stage?: number; /** One day running, one day resting, whatever the weekday */ alternate?: boolean; /** Exact number of sessions a week */ perWeek?: number; /** Weekdays the runner can never run */ off?: number[] }
export interface Plan extends Wishes { created: number; sessions: Session[]; /** The time available is too short for the usual preparation. */ short: boolean; dismissed: string[] }
type Run = Pick<SavedRun, 'id' | 'at' | 'distance' | 'duration'>;

const DAY = 864e5, MIN = 60;
export const iso = (at: number | Date) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const dateOf = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const plus = (s: string, days: number) => { const d = dateOf(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)); };
export const between = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / DAY);
export const total = (s: Session) => s.warm + s.n * s.on + (s.n - 1) * s.off + s.cool;
export const isHard = (s: Session) => s.kind === 'tempo' || s.kind === 'intervals';
export const demanding = (s: Session) => isHard(s) || s.kind === 'long' || s.kind === 'goal';
export const isDone = (s: Session) => !!(s.run || s.manual);
export const open = (s: Session) => !isDone(s) && !s.skipped;

/** Seconds per km the runner holds easily: a little slower than the median of recent outings. */
export function easyPace(runs: Run[], now: number, fallback: number): { pace: number; from: number } {
  const v = runs.filter((r) => now - r.at < 60 * DAY && r.distance >= 1500 && r.duration > 0).map((r) => (r.duration / r.distance) * 1000).sort((a, b) => a - b);
  return v.length ? { pace: Math.min(900, v[Math.floor(v.length / 2)] * 1.05), from: v.length } : { pace: fallback, from: 0 };
}
/** What the goal asks for first. A bigger goal comes after this one. */
export function wiser(goal: Goal, level: Level): Goal | null {
  if (level === 'new' && ['10k', 'half', 'marathon', 'speed'].includes(goal)) return '5k';
  return level === 'some' && goal === 'marathon' ? 'half' : null;
}
/** Beginners need a day off between sessions: keeps the most days that leave one. */
export function spaced(days: number[], most = 3): number[] {
  let best: number[] = [];
  const all = [...days].sort((a, b) => a - b);
  for (let mask = 1; mask < 1 << all.length; mask++) {
    const pick = all.filter((_, i) => mask & (1 << i));
    if (pick.length <= most && pick.length > best.length && pick.every((d, i) => (pick[(i + 1) % pick.length] - d + 7) % 7 !== 1 && (pick.length < 2 || (pick[(i + 1) % pick.length] - d + 7) % 7 !== 0))) best = pick;
  }
  return best;
}
/** `n` of the available days, as far apart as they can be, a weekend day first for the long run. */
export function spread(days: number[], n: number): number[] {
  const all = [...days].sort((a, b) => a - b); let best: number[] = all, top = '';
  if (n >= all.length) return all;
  for (let mask = 1; mask < 1 << all.length; mask++) {
    const pick = all.filter((_, i) => mask & (1 << i)); if (pick.length !== n) continue;
    const gaps = pick.map((d, i) => (pick[(i + 1) % n] - d + 7) % 7 || 7).sort((a, b) => a - b), score = gaps.join('') + (pick.includes(0) ? 2 : pick.includes(6) ? 1 : 0);
    if (score > top) { top = score; best = pick; }
  }
  return best;
}
const LADDER = [[8, 60, 90], [6, 90, 120], [6, 120, 120], [5, 180, 120], [4, 300, 120], [3, 480, 120], [2, 720, 120], [2, 900, 60], [1, 1800, 0]];
const METRES: Partial<Record<Goal, number>> = { '5k': 5000, '10k': 10000, half: 21097, marathon: 42195 };

export function makePlan(w: Wishes, runs: Run[], now: number, pace: number, from = iso(now)): Plan {
  const p = easyPace(runs, now, pace).pace, sessions: Session[] = [], cap = w.max * MIN;
  let short = false;
  // Alternating counts days from the start and never restarts with the week: 1, 3, 5, 7, 9...
  const dates = (week: number, days: number[]) => Array.from({ length: 7 }, (_, i) => week * 7 + i).filter((i) => (w.alternate ? i % 2 === 0 : days.includes(dateOf(plus(from, i)).getDay()))).map((i) => plus(from, i));
  const usable = w.alternate ? [0, 1, 2, 3, 4, 5, 6] : w.days.filter((d) => !w.off?.includes(d));
  const goalRun = (date: string, week: number): Session => {
    // Shorter warm-up when that is enough to stay within the time available.
    const on = Math.round((METRES[w.goal]! / 1000) * p), room = Math.floor((cap - on) / 60) * 30, side = room >= 60 ? Math.min(300, room) : 300;
    return { id: `${week}-goal`, date, week, kind: 'goal', warm: side, n: 1, on, off: 0, cool: side, metres: METRES[w.goal] };
  };

  if (w.level === 'new') {
    const days = spaced(usable, Math.min(3, w.perWeek ?? 3)), count = LADDER.length * 3;
    for (let week = 0, k = Math.min(LADDER.length - 1, w.stage ?? 0) * 3; k < count && week < 40; week++) for (const date of dates(week, days)) {
      if (k >= count) break;
      const [reps, on, off] = LADDER[Math.floor(k / 3)], side = cap < 40 * MIN ? 180 : 300;
      let n = reps, run = on;
      while (n > 1 && 2 * side + n * run + (n - 1) * off > cap) { n--; short = true; }
      if (2 * side + run > cap) { run = cap - 2 * side; short = true; }
      sessions.push({ id: `${week}-${k}`, date, week, kind: k === count - 1 && w.goal === '5k' && !short ? 'easy' : on === 1800 ? 'easy' : 'walkrun', warm: side, n, on: run, off, cool: side });
      k++;
    }
    if (w.goal === '5k' && !short) { const last = sessions.at(-1)!, next = [2, 3, 4, 5, 6, 7].map((i) => plus(last.date, i)).find((d) => w.alternate || days.includes(dateOf(d).getDay()))!; sessions.push(goalRun(next, Math.floor(between(from, next) / 7))); }
    return { ...w, created: now, sessions, short, dismissed: [] };
  }

  const recent = runs.filter((r) => now - r.at < 30 * DAY).map((r) => r.duration / MIN), usual = w.level === 'some' ? 30 : 45, seen = recent.length ? Math.max(...recent) : (w.longest ?? 0);
  // Real outings weigh more than what was declared.
  let top = w.goal === 'restart' ? Math.max(20, Math.round(Math.min(usual, seen || usual) * 0.65)) : seen ? Math.max(20, Math.floor(seen)) : usual;
  top = Math.min(top, w.max);
  const k = p / MIN, want = { '5k': Math.max(30, Math.min(50, 5 * k)), '10k': Math.min(90, 10 * k), half: Math.min(150, 18 * k), marathon: 180, endurance: top * 1.4, speed: top, restart: usual, regular: top }[w.goal];
  const target = Math.floor(Math.min(w.max, want)), least = { '5k': 6, '10k': 8, half: 10, marathon: 16, endurance: 8, speed: 8, restart: 4, regular: 8 }[w.goal];
  short = w.max < Math.floor(want);
  const longs: { long: number; calm: boolean }[] = [{ long: Math.min(top, Math.max(target, 20)), calm: true }];
  top = longs[0].long;
  while (longs.length < 26 && (longs.length < least || top < target)) {
    const cut = longs.length % 4 === 3;
    if (!cut) top = Math.max(top, Math.min(target, Math.floor(top * 1.1)));
    longs.push({ long: cut ? Math.round(top * 0.75) : top, calm: cut || longs.length < 2 });
  }
  if (top < target) short = true;
  for (const f of { '5k': [0.7], '10k': [0.65], half: [0.7, 0.5], marathon: [0.7, 0.5] }[w.goal as string] ?? []) longs.push({ long: Math.max(20, Math.round(top * f)), calm: true });

  const days = spread(usable, w.perWeek ?? 7), ring = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
  const longDay = days.includes(0) ? 0 : days.includes(6) ? 6 : days.at(-1)!;
  const hardDay = [...days].filter((d) => ring(d, longDay) >= 2).sort((a, b) => ring(b, longDay) - ring(a, longDay))[0];
  const hards = !w.soft && !['restart', 'regular'].includes(w.goal) && (!!w.alternate || (days.length >= 3 && hardDay !== undefined));
  longs.forEach(({ long, calm }, week) => dates(week, days).forEach((date, i, all) => {
    const d = dateOf(date).getDay(), id = `${week}-${i}`, plain = (kind: Kind, m: number): Session => { const s = Math.max(20, Math.min(w.max, Math.round(m))) * MIN; return { id, date, week, kind, warm: 300, n: 1, on: s - 600, off: 0, cool: 300 }; };
    // Alternating visits every weekday in turn: the place in the week decides, not the weekday.
    const isLong = w.alternate ? i === all.length - 1 : d === longDay, isHardDay = w.alternate ? i === 1 : d === hardDay;
    if (isLong) { sessions.push(plain('long', long)); return; }
    const after = (o: number | undefined) => !w.alternate && o !== undefined && (d - o + 7) % 7 === 1, others = Math.max(20, long * 0.65);
    if (hards && !calm && isHardDay) {
      const kind = w.goal === 'speed' || week % 2 ? 'intervals' : 'tempo', [n0, on, off] = w.level === 'some' ? (kind === 'tempo' ? [2, 360, 120] : [6, 60, 90]) : kind === 'tempo' ? [3, 480, 120] : [5, 180, 120];
      const week20 = (long + others * (all.length - 1)) * MIN * 0.2; let n = n0;
      while (n > 1 && (n * on > week20 || 1200 + n * on + (n - 1) * off > cap)) n--;
      if (n * on <= week20 && 1200 + n * on + (n - 1) * off <= cap) { sessions.push({ id, date, week, kind, warm: 600, n, on, off, cool: 600 }); return; }
    }
    sessions.push(after(longDay) || (hards && !calm && after(hardDay)) ? plain('recovery', long * 0.45) : plain('easy', others));
  }));
  if (METRES[w.goal] && !short) { const last = sessions.at(-1)!; sessions[sessions.length - 1] = goalRun(last.date, last.week); }
  return { ...w, created: now, sessions, short, dismissed: [] };
}

export type Rule = 'alternate' | 'perWeek' | 'off' | 'soft' | 'max';
/** What the calendar really does against what was asked. The coach may only confirm a rule missing from this list. */
export function breaks(p: Plan, strict = false): Rule[] {
  const list = p.sessions.filter((s) => !isDone(s)).sort((a, b) => a.date.localeCompare(b.date)), out: Rule[] = [], count = new Map<number, number>();
  for (const s of list) count.set(s.week, (count.get(s.week) ?? 0) + 1);
  const last = Math.max(...count.keys()), had = p.sessions.filter(isDone).at(-1)?.date;
  if (p.alternate && (list.some((s, i) => i && (between(list[i - 1].date, s.date) < 2 || (strict && between(list[i - 1].date, s.date) !== 2))) || (had && list[0] && between(had, list[0].date) < 2))) out.push('alternate');
  if (p.perWeek && [...count].some(([w, n]) => n > p.perWeek! || (strict && w !== last && n < p.perWeek!))) out.push('perWeek');
  if (!p.alternate && p.off?.length && list.some((s) => p.off!.includes(dateOf(s.date).getDay()))) out.push('off');
  if (p.soft && list.some(isHard)) out.push('soft');
  if (list.some((s) => s.kind !== 'goal' && total(s) > p.max * MIN)) out.push('max');
  return out;
}
/** Real sessions per 7 days, fewest and most, counted on the calendar. The unfinished last week is left out. */
export function rhythm(p: Plan): [number, number] {
  const list = p.sessions.filter((s) => !isDone(s)), weeks = [...new Set(list.map((s) => s.week))].sort((a, b) => a - b), full = weeks.length > 1 ? weeks.slice(0, -1) : weeks, n = full.map((w) => list.filter((s) => s.week === w).length);
  return [Math.min(...n), Math.max(...n)];
}

export type Phase = 'warm' | 'run' | 'walk' | 'hard' | 'jog' | 'cool';
export interface Step { phase: Phase; seconds: number }
export function steps(s: Session): Step[] {
  const on: Phase = isHard(s) ? 'hard' : 'run', off: Phase = isHard(s) ? 'jog' : 'walk', out: Step[] = [{ phase: 'warm', seconds: s.warm }];
  for (let i = 0; i < s.n; i++) { if (i) out.push({ phase: off, seconds: s.off }); out.push({ phase: on, seconds: s.on }); }
  return [...out, { phase: 'cool', seconds: s.cool }];
}
/** The step under way after `sec` seconds of running, pauses excluded. */
export function stepAt(list: Step[], sec: number): { i: number; left: number } | null {
  for (let i = 0; i < list.length; i++) { if (sec < list[i].seconds) return { i, left: list[i].seconds - sec }; sec -= list[i].seconds; }
  return null;
}
/** Length of the loop that takes about as long as the session. */
export function metresOf(s: Session, pace: number): number {
  if (s.metres) return s.metres;
  const walking = s.kind === 'walkrun' ? s.warm + s.cool + (s.n - 1) * s.off : 0, WALK = 660;
  return Math.max(1000, Math.round(((total(s) - walking) / pace + walking / Math.max(WALK, pace)) * 10) * 100);
}

// ---- Life of the plan
const edit = (p: Plan, id: string, x: Partial<Session>): Plan => ({ ...p, sessions: p.sessions.map((s) => (s.id === id ? { ...s, ...x } : s)).sort((a, b) => a.date.localeCompare(b.date)) });
export const change = edit;
/** A real outing counts for the session of the day when it covers most of it. */
export function link(p: Plan, run: Run, id?: string): Plan {
  const day = iso(run.at), s = id ? p.sessions.find((x) => x.id === id && !isDone(x)) : p.sessions.find((x) => x.date === day && open(x) && run.duration >= total(x) * 0.7);
  return s && run.duration >= total(s) * 0.5 ? edit(p, s.id, { run: run.id, skipped: false, date: day }) : p;
}
export const unlink = (p: Plan, run: string): Plan => ({ ...p, sessions: p.sessions.map((s) => (s.run === run ? { ...s, run: undefined, feel: undefined } : s)) });

/** Days a session can move to. `tight`: next to another demanding one, or no rest day for a beginner. */
export function slots(p: Plan, s: Session, today: string): { date: string; tight: boolean }[] {
  if (p.alternate) {
    // What follows moves along, so any day works once the previous outing is two days old.
    const prev = p.sessions.filter((x) => x.id !== s.id && !x.skipped && (isDone(x) || (x.date >= today && x.date < s.date))).at(-1), first = prev && plus(prev.date, 2) > today ? plus(prev.date, 2) : today;
    return Array.from({ length: 10 }, (_, i) => plus(today, i)).filter((d) => d >= first && d !== s.date).map((date) => ({ date, tight: false }));
  }
  const others = p.sessions.filter((x) => x.id !== s.id && !x.skipped), out: { date: string; tight: boolean }[] = [];
  for (let i = 0; i < 10; i++) {
    const date = plus(today, i);
    if (p.off?.includes(dateOf(date).getDay())) continue;
    if (date === s.date || others.some((x) => x.date === date)) continue;
    const near = others.filter((x) => Math.abs(between(x.date, date)) === 1);
    out.push({ date, tight: near.some((x) => p.level === 'new' || (demanding(x) && demanding(s))) });
  }
  return out;
}
const shift = (p: Plan, from: string, days: number): Plan => ({ ...p, sessions: p.sessions.map((s) => (open(s) && s.date >= from ? { ...s, date: plus(s.date, days) } : s)).sort((a, b) => a.date.localeCompare(b.date)) });
/** Sessions left from `start` on, one day out of two beginning on `first`. */
function lay(p: Plan, start: string, first: string): Plan {
  let d = first;
  return { ...p, sessions: p.sessions.map((s) => { if (isDone(s) || s.date < start) return s; const date = d; d = plus(d, 2); return { ...s, date }; }).sort((a, b) => a.date.localeCompare(b.date)) };
}
const resume = (p: Plan, today: string, last = p.sessions.filter(isDone).at(-1)?.date) => (last && plus(last, 2) > today ? plus(last, 2) : today);
/** Moves one session. When alternating, what follows moves along so that no rest day is lost. */
export const moveTo = (p: Plan, id: string, date: string): Plan => { const s = p.sessions.find((x) => x.id === id); return !s ? p : p.alternate ? lay(edit(p, id, { skipped: false }), s.date, date) : edit(p, id, { date, skipped: false }); };
/** Plans built on weekdays wait whole weeks, or sessions would land on days the runner did not choose. */
export const wait = (p: Plan, days: number) => (!p.alternate && (p.days.length < 7 || p.off?.length || p.perWeek) ? Math.ceil(days / 7) * 7 : days);
/** Away for a while: everything left waits, nothing is squeezed in. */
export const postpone = (p: Plan, today: string, days = 7) => shift(p, today, wait(p, days));
export function lighten(p: Plan, today: string): Plan {
  return { ...p, sessions: p.sessions.map((s) => {
    if (!open(s) || s.kind === 'goal' || s.light || s.date < today || between(today, s.date) >= 7) return s;
    if (total(s) <= 1200) return s;
    if (s.n > 1 && !isHard(s)) return { ...s, n: Math.max(1, Math.round(s.n * 0.7)), light: true };
    const t = Math.max(1200, Math.round((total(s) * 0.75) / 60) * 60);
    return { ...s, kind: isHard(s) ? 'easy' : s.kind, warm: 300, n: 1, on: t - 600, off: 0, cool: 300, light: true };
  }) };
}

/** False when the coming week is already as short as it gets. */
export const canLighten = (p: Plan, now: number) => lighten(p, iso(now)).sessions.some((s, i) => s !== p.sessions[i]);

export type Advice = { key: string; why: 'pain' | 'hard' | 'away' | 'missed' | 'much' | 'rhythm'; n: number };
/** At most one proposal at a time, the most cautious first. None ever asks for more. */
export function review(p: Plan, runs: Run[], now: number): Advice | null {
  const today = iso(now), past = p.sessions.filter((s) => s.date <= today), left = p.sessions.some((s) => open(s) && s.date >= today);
  if (!left) return null;
  const say = (why: Advice['why'], mark: string, n = 0): Advice | null => { const key = `${why}:${mark}`; return p.dismissed.includes(key) ? null : { key, why, n }; };
  const felt = past.filter((s) => isDone(s) && s.feel), last = felt.at(-1);
  if (last?.feel === 'pain' && between(last.date, today) < 7) { const a = say('pain', last.id); if (a) return a; }
  if (p.alternate) {
    const ran = [...runs.filter((r) => r.at > p.created).map((r) => iso(r.at)), ...past.filter(isDone).map((s) => s.date)].sort().at(-1), next = nextOf(p, today);
    if (ran && next && between(ran, next.date) < 2) { const a = say('rhythm', ran); if (a) return a; }
  }
  const missed = past.filter((s) => open(s) && s.date < today && between(s.date, today) <= 7), lastRun = Math.max(p.created, ...runs.map((r) => r.at), ...past.filter((s) => s.manual).map((s) => dateOf(s.date).getTime()));
  if (now - lastRun >= 14 * DAY && past.some((s) => open(s))) return say('away', iso(lastRun), Math.floor((now - lastRun) / DAY));
  const hard = felt.slice(-3).filter((s) => s.feel === 'hard');
  if (hard.length >= 2 && between(hard.at(-1)!.date, today) < 7 && canLighten(p, now)) { const a = say('hard', hard.at(-1)!.id, hard.length); if (a) return a; }
  const week = past.filter((s) => between(s.date, today) <= 7 && s.date < today && !s.skipped);
  if (missed.length >= 2 && missed.length * 2 >= week.length) { const a = say('missed', missed[0].id, missed.length); if (a) return a; }
  const did = runs.filter((r) => now - r.at < 7 * DAY && r.at > p.created).reduce((s, r) => s + r.duration, 0), planned = past.filter((s) => between(s.date, today) < 7).reduce((s, x) => s + total(x), 0);
  if (planned && did > planned * 1.4 && did - planned > 1800 && canLighten(p, now)) return say('much', iso(now - (new Date(now).getDay() * DAY)), Math.round((did / planned - 1) * 100));
  return null;
}
export function accept(p: Plan, a: Advice, now: number): Plan {
  const today = iso(now), q = { ...p, dismissed: [...p.dismissed, a.key] };
  if (a.why === 'pain') return postpone(q, today);
  if (a.why === 'rhythm') return lay(q, today, resume(q, today, a.key.slice(7)));
  if (a.why === 'missed') return p.alternate ? lay(q, plus(today, -7), resume(q, today)) : shift(q, plus(today, -7), 7);
  if (a.why === 'away') {
    // Pick up where the plan was left, starting softly.
    const first = q.sessions.find((s) => open(s))!, at = first.date;
    if (p.alternate) return lighten(lay(q, at, resume(q, today)), today);
    const back = Math.ceil(Math.max(0, between(first.date, today)) / 7) * 7;
    return lighten(shift(q, first.date, back), today);
  }
  return lighten(q, today);
}
export const refuse = (p: Plan, a: Advice): Plan => ({ ...p, dismissed: [...p.dismissed, a.key] });

/** Run/walk weeks already completed: a new plan carries on from there instead of starting again. */
export const stageOf = (p: Plan | null) => (p?.level === 'new' ? Math.min(LADDER.length - 1, Math.floor(((p.stage ?? 0) * 3 + p.sessions.filter((s) => isDone(s) && s.kind !== 'goal').length) / 3)) : 0);
/** Replaces a plan without losing the sessions already done. */
export function adopt(old: Plan | null, next: Plan): Plan {
  const kept = old?.sessions.filter(isDone) ?? [], days = new Set(kept.map((s) => s.date)), tag = next.created.toString(36);
  return { ...next, sessions: [...kept, ...next.sessions.filter((s) => !days.has(s.date)).map((s) => ({ ...s, id: `${tag}-${s.id}` }))].sort((a, b) => a.date.localeCompare(b.date)) };
}
export type Op = { type: 'lighten' } | { type: 'postpone'; days: number } | { type: 'move'; id: string; to: string } | { type: 'advice'; advice: Advice };
export function apply(p: Plan, op: Op, now: number): Plan {
  const today = iso(now);
  return op.type === 'lighten' ? lighten(p, today) : op.type === 'postpone' ? postpone(p, today, op.days) : op.type === 'move' ? moveTo(p, op.id, op.to) : accept(p, op.advice, now);
}
export const nextOf = (p: Plan | null, today: string) => p?.sessions.find((s) => open(s) && s.date >= today);
export const progressOf = (p: Plan) => { const d = p.sessions.filter(isDone).length; return { done: d, all: p.sessions.length, weeks: Math.floor(between(p.sessions[0].date, p.sessions.at(-1)!.date) / 7) + 1 }; };

const KEY = 'runloop.plan';
export const loadPlan = (): Plan | null => { try { const p = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return p && Array.isArray(p.sessions) ? p : null; } catch { return null; } };
export const savePlan = (p: Plan | null) => { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); };
