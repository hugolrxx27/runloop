/**
 * The coach's conversation. Two voices share it:
 * - an AI, when a server is configured and the runner agreed to send it their figures;
 * - guided answers from fixed rules otherwise, always labelled as such.
 * Whoever speaks, plans come from coach.ts and nothing changes without the runner's tap.
 */
import { t, unit } from '../i18n';
import { apply, between, breaks, canLighten, dateOf, easyPace, GOALS, iso, isDone, makePlan, nextOf, open, plus, progressOf, review, rhythm, slots, spaced, stageOf, total, wait, wiser, type Goal, type Level, type Op, type Plan, type Wishes } from './coach';
import { buckets, paceKm } from './insight';
import { far, lapse, pace as showPace, unitMetres } from './format';
import { askedIn, asking, daysIn, EVERY, norm, tooMany, type Asked } from './rules';
import type { SavedRun } from './tracker';

export interface Facts { goal?: Goal; level?: Level; /** metres run without stopping */ longest?: number; /** s/km, 0 = unknown to the runner */ pace?: number; days?: number[]; max?: number; soft?: boolean; /** what the runner declared, '' = nothing */ limits?: string; /** 0 = kept private */ age?: number; /** One day running, one day resting */ alternate?: boolean; perWeek?: number; /** weekdays never available */ off?: number[] }
export type Field = Exclude<keyof Facts, 'alternate' | 'perWeek' | 'off'>;
/** `old`: a later request replaced this proposal. */
export type State = 'yes' | 'no' | 'old';
export type Card = { type: 'plan'; wishes: Wishes; state?: State } | { type: 'change'; op: Op; state?: State } | { type: 'session'; id: string };
export interface Message { id: string; at: number; from: 'me' | 'coach'; text: string; ai?: boolean; card?: Card; chips?: string[]; ask?: Field }
export interface Reply { text: string; facts?: Facts; card?: Card; chips?: string[]; ask?: Field; ai?: boolean }
export interface Context { facts: Facts; plan: Plan | null; runs: SavedRun[]; now: number; pace: number }

const ORDER: Field[] = ['goal', 'level', 'longest', 'pace', 'days', 'max', 'soft', 'limits', 'age'];
/** What is still unknown. Real outings answer for distance and pace: never ask twice. */
export function missing(f: Facts, runs: SavedRun[], plan: Plan | null = null): Field | null {
  const known = runs.some((r) => r.distance >= 1500);
  return ORDER.find((k) => f[k] === undefined && !(k === 'days' && (f.alternate ?? plan?.alternate)) && !(known && (k === 'longest' || k === 'pace'))) ?? null;
}
const has = (s: string, ...w: string[]) => new RegExp(`(^|[^a-z])(${w.join('|')})`).test(s);
export const hurts = (text: string) => { const s = norm(text); return has(s, 'mal (a|au|aux) ', 'j ai mal', 'douleur', 'douloureu', 'bless', 'malaise', 'vertige', 'essouffle anorm', 'poitrine', 'pain', 'hurt', 'injur', 'dizzy', 'chest', 'sore (knee|ankle|foot|hip|shin|back)') && !has(s, 'pas de douleur', 'aucune douleur', 'sans douleur', 'no pain', 'plus mal', 'no injur', 'pas bless', 'aucune bless'); };

function goalIn(s: string): Goal | undefined {
  if (has(s, 'semi', 'half')) return 'half';
  if (has(s, 'marathon')) return 'marathon';
  if (/(^|\D)10 ?(k|km|kilo)/.test(s) || /(a|to|de) 10($|\D)/.test(s)) return '10k';
  if (/(^|\D)5 ?(k|km|kilo)/.test(s)) return '5k';
  if (has(s, 'endurance', 'longtemps', 'longer', 'plus loin', 'further')) return 'endurance';
  if (has(s, 'vite', 'faster', 'speed', 'rapid', 'quick')) return 'speed';
  if (has(s, 'repren', 'reprise', 'revenir', 'restart', 'get back', 'comeback', 'recommenc')) return 'restart';
  if (has(s, 'regul', 'habit', 'forme', 'sante', 'consistent', 'fit', 'health')) return 'regular';
  return undefined;
}
const number = (s: string) => { const m = s.match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : null; };
const no = (s: string) => /^(non|no|aucun|rien|none|nothing|nope|nan|pas de|ras)/.test(s);
const dunno = (s: string) => has(s, 'sais pas', 'aucune idee', 'don t know', 'no idea', 'not sure', 'passer', 'skip', 'prefere (ne )?pas', 'rather not');

/** Reads the answer to one question. undefined = not understood, so the coach asks again. */
export function read(field: Field, text: string): Facts | undefined {
  const s = norm(text), n = number(s), k = unitMetres() / 1000;
  switch (field) {
    case 'goal': { const goal = goalIn(s); return goal && { goal }; }
    case 'level': return has(s, 'debut', 'jamais', 'commence', 'zero', 'new to', 'beginner', 'never', 'just start') ? { level: 'new' } : has(s, 'chaque semaine', 'regul', 'souvent', 'toutes les semaines', 'every week', 'weekly', 'often', 'regular') ? { level: 'steady' } : has(s, 'temps en temps', 'parfois', 'un peu', 'rarement', 'occasion', 'sometimes', 'now and then', 'a little', 'rarely') ? { level: 'some' } : undefined;
    case 'longest': return n !== null ? (n <= 60 ? { longest: Math.round((has(s, 'moins', 'less') ? n * 0.5 : n) * unitMetres()) } : undefined) : dunno(s) || no(s) ? { longest: 0 } : undefined;
    case 'pace': { const m = s.match(/(\d{1,2}) ?(?::|min|m|h|')? ?(\d{2})?/); if (m) { const v = (Number(m[1]) * 60 + Number(m[2] ?? 0)) / k; return v >= 150 && v <= 900 ? { pace: Math.round(v) } : undefined; } return dunno(s) || no(s) ? { pace: 0 } : undefined; }
    case 'days': { const days = daysIn(text); return days && { days }; }
    case 'max': { const h = s.match(/(\d+) ?h(?:eures?|ours?|r)? ?(\d{2})?/), v = h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : n; return v && v >= 15 && v <= 300 ? { max: Math.max(20, v) } : undefined; }
    case 'soft': return askedIn(text)?.soft || has(s, 'douce', 'tranquille', 'facile', 'cool', 'gentle', 'easy', 'calm') ? { soft: true } : has(s, 'vari', 'fractionn', 'rythme', 'interval', 'mix', 'peu importe', 'egal', 'either', 'fine', 'oui', 'yes') ? { soft: false } : undefined;
    case 'limits': return no(s) || has(s, 'rien', 'aucun', 'nothing', 'all good', 'tout va bien') || dunno(s) ? { limits: '' } : { limits: text.trim().slice(0, 200) };
    case 'age': return n && n >= 10 && n <= 100 ? { age: Math.round(n) } : dunno(s) || no(s) ? { age: 0 } : undefined;
  }
}

/** The plan request behind the facts, kept careful where the runner declared something. */
export function wishesOf(c: Context): { wishes: Wishes; toned: Goal | null } {
  const f = c.facts, ran = Math.max(0, ...c.runs.filter((r) => c.now - r.at < 45 * 864e5).map((r) => r.duration));
  let level = f.level!;
  if (level === 'new' && (ran >= 1800 || stageOf(c.plan) >= 8)) level = 'some';
  if (level !== 'new' && !c.runs.length && f.longest !== undefined && f.longest < 2000) level = 'new';
  const young = !!f.age && f.age < 18, careful = !!f.limits || (f.age ?? 0) >= 65;
  let goal = wiser(f.goal!, level) ?? f.goal!;
  if (young && (goal === 'half' || goal === 'marathon')) goal = '10k';
  const alternate = f.alternate ?? c.plan?.alternate, perWeek = f.perWeek ?? c.plan?.perWeek, off = f.off ?? c.plan?.off;
  let days = alternate ? EVERY : f.days!; if (level === 'new' && !spaced(days).length) days = [2, 4, 0];
  const speed = f.pace || easyPace(c.runs, c.now, c.pace).pace;
  return { toned: goal === f.goal ? null : goal, wishes: { goal, level, days, max: Math.max(20, f.max!), soft: !!f.soft || careful || young, longest: c.runs.length ? undefined : Math.round(((f.longest ?? 0) / 1000) * (speed / 60)) || undefined, stage: level === 'new' ? stageOf(c.plan) : undefined, ...(alternate ? { alternate } : {}), ...(perWeek ? { perWeek } : {}), ...(off?.length ? { off } : {}) } };
}
export function planFor(w: Wishes, c: Pick<Context, 'runs' | 'now' | 'pace' | 'facts'> & { plan?: Plan | null }): Plan {
  const today = iso(c.now), speed = c.facts.pace || c.pace;
  if (!w.alternate) return makePlan(w, c.runs, c.now, speed, c.runs.some((r) => iso(r.at) === today) ? plus(today, 1) : undefined);
  // The day after an outing is already a rest day.
  const last = [...c.runs.map((r) => iso(r.at)), ...(c.plan?.sessions.filter(isDone).map((x) => x.date) ?? [])].filter((d) => d <= today).sort().at(-1), first = last && plus(last, 2);
  return makePlan(w, c.runs, c.now, speed, first && first > today ? first : today);
}

const names = (d: number[]) => new Intl.ListFormat(t.locale, { type: 'conjunction' }).format([1, 2, 3, 4, 5, 6, 0].filter((x) => d.includes(x)).map((x) => new Date(2024, 0, 7 + x).toLocaleDateString(t.locale, { weekday: 'long' })));
/** The runner's rules, in words. */
export const terms = (w: Asked): string[] => { const x = t.coach.rules; return [w.alternate && x.alternate, w.perWeek && x.perWeek(w.perWeek), !w.alternate && w.off?.length && x.off(names(w.off)), w.soft && x.soft, w.max && x.max(w.max)].filter((v): v is string => !!v); };
/** Two requests that cannot both hold: said plainly, with a way out, before any plan is built. */
export function clash(c: Context): Reply | null {
  const { facts: f, plan } = c, x = t.coach.rules, alternate = f.alternate ?? plan?.alternate, n = f.perWeek ?? plan?.perWeek, off = f.off ?? plan?.off ?? [], free = (f.days ?? EVERY).filter((d) => !off.includes(d));
  if (alternate && free.length < 7) return { text: x.clashDays(names(free)), chips: [x.pickAlternate, x.pickDays] };
  if (alternate && n) return { text: x.clashCount(n), chips: [x.pickAlternate, x.pickCount(n)] };
  if (alternate || !f.days) return null;
  if (!free.length) return { text: x.clashNone, ask: 'days', chips: t.coach.chips.days(unit) };
  if (n && n > free.length) return { text: x.clashFew(n, free.length), chips: [x.pickCount(free.length), t.coach.modify[1]] };
  const most = f.level ? (wishesOf({ ...c, facts: { ...f, goal: f.goal ?? 'regular', max: f.max ?? 60 } }).wishes.level === 'new' ? spaced(free).length : 7) : 7;
  return n && n > most ? { text: x.clashNew(n, most), chips: [x.pickCount(most), x.pickAlternate] } : null;
}

const ask = (field: Field, before = ''): Reply => ({ text: [before, t.coach.ask[field]].filter(Boolean).join('\n\n'), ask: field, chips: t.coach.chips[field](unit) });
function propose(c: Context, before = ''): Reply {
  const { wishes, toned } = wishesOf(c), p = planFor(wishes, c), g = t.coach.goals, x = t.coach.rules, wrong = breaks(p, true), kept = terms({ alternate: wishes.alternate, perWeek: wishes.perWeek, off: wishes.off }), day = p.sessions.at(-1)!;
  // Read back from the calendar itself: a rule it does not follow is never announced as followed.
  if (wrong.length) return { text: x.cannot(terms(Object.fromEntries(wrong.map((k) => [k, wishes[k]])) as Asked)), chips: t.coach.modify.slice(0, 3) };
  return { text: [before, toned && t.coach.toned(g[c.facts.goal!], g[toned]), c.facts.limits ? t.coach.careful : '', t.coach.proposal, kept.length ? x.checked(kept, p.sessions.length, ...rhythm(p)) : '', p.short ? t.coach.short : '', day.kind === 'goal' && total(day) > wishes.max * 60 ? x.goalLonger(clockMin(total(day))) : ''].filter(Boolean).join('\n\n'), card: { type: 'plan', wishes } };
}
/** Next question, or the plan once everything needed is known. */
export const follow = (c: Context, before = ''): Reply => { const no = clash(c); if (no) return no; const f = missing(c.facts, c.runs, c.plan); return f ? ask(f, before) : propose(c, before); };
/** A standing request: kept, then answered by the next question, a contradiction to settle, or the plan that applies it. */
function settle(got: Asked, c: Context, facts: Facts): Reply {
  const f: Facts = { ...facts, ...got };
  if (got.days && !got.off && f.off) f.off = f.off.filter((d) => !got.days!.includes(d));
  if (got.off && !got.alternate && got.off.length) f.off = [...new Set([...(c.facts.off ?? c.plan?.off ?? []), ...got.off])].sort();
  const all = { ...c, facts: { ...c.facts, ...f } }, said = terms({ ...got, off: got.off?.length ? got.off : undefined });
  return { ...follow(all, said.length ? t.coach.rules.kept(said) : ''), facts: f };
}

const mean = (r: SavedRun[]) => (r.length ? r.reduce((s, x) => s + x.duration, 0) / r.reduce((s, x) => s + x.distance, 0) * 1000 : 0);
function trend(runs: SavedRun[]) { const v = runs.filter((r) => r.distance >= 1000 && r.estimated <= r.distance * 0.05); return v.length >= 4 ? { now: v.slice(0, Math.min(3, v.length >> 1)), before: v.slice(Math.min(3, v.length >> 1), Math.min(3, v.length >> 1) + 5) } : null; }

/** One guided turn. `field` is the question the runner is answering, if any. */
export function guided(text: string, c: Context, field?: Field): Reply {
  const s = norm(text), x = t.coach.say, today = iso(c.now), plan = c.plan, next = nextOf(plan, today), light = !!plan && canLighten(plan, c.now);
  const card = (op: Op): Card | undefined => (plan ? { type: 'change', op } : undefined);
  if (hurts(text) && field !== 'limits') return { text: x.pain, card: next && card({ type: 'postpone', days: 7 }), facts: !plan && c.facts.limits === undefined ? { limits: text.slice(0, 120) } : undefined };
  const rule = askedIn(text);
  if (rule) {
    // The same message may also answer the question; numbers and refusals in it are left alone.
    const more = field && ['goal', 'level', 'days', 'soft'].includes(field) && !(field === 'level' && rule.off) ? read(field, text) : undefined;
    return settle(rule, c, more ?? {});
  }
  if (tooMany(text)) return { text: t.coach.rules.unsure, chips: t.coach.rules.unsureChips };
  if (field) {
    const got = read(field, text);
    if (got) { const facts = { ...c.facts, ...got }; return { ...follow({ ...c, facts }, field === 'limits' && facts.limits ? x.noted : ''), facts: got }; }
    if (!/\?/.test(text) && s.length < 40) return ask(field, t.coach.again);
  }
  if (has(s, 'fatigue', 'creve', 'epuise', 'dur cette', 'tired', 'exhaust', 'worn')) return { text: light ? x.tired : x.tiredFree, card: light ? card({ type: 'lighten' }) : undefined };
  if (has(s, 'pas pu', 'rate', 'manque', 'loupe', 'missed', 'couldn t', 'skipped')) {
    const miss = plan?.sessions.filter((q) => open(q) && q.date < today && between(q.date, today) <= 7).at(-1), to = miss && slots(plan!, miss, today).find((q) => !q.tight);
    return miss && to ? { text: x.missed(t.coach.kinds[miss.kind].name, dayName(to.date)), card: card({ type: 'move', id: miss.id, to: to.date }) } : { text: x.missedNone };
  }
  if (has(s, 'allure baisse', 'ralenti', 'plus lent', 'moins vite', 'slower', 'slowing', 'pace drop', 'pace is drop', 'allure (se )?degrad')) return { text: slower(c) };
  if (has(s, 'progress', 'ameliore', 'improv', 'bilan', 'getting better', 'mes stats', 'my stats')) return { text: progress(c) };
  if (has(s, 'jours', 'my days', 'change days', 'training days') && has(s, 'chang', 'modif', 'autres')) return { ...ask('days'), facts: { days: undefined, off: undefined } };
  if (has(s, 'duree', 'temps disponible', 'session length', 'available time') && has(s, 'chang', 'modif', 'duree')) return { ...ask('max'), facts: { max: undefined } };
  if (has(s, 'chang\\w* (d |mon |of |my )?(objectif|goal)', 'autre objectif', 'nouvel objectif', 'new goal')) return { ...ask('goal'), facts: { goal: undefined } };
  if (has(s, 'allege', 'plus leger', 'lighter', 'moins dur')) return plan ? light ? { text: x.lighten, card: card({ type: 'lighten' }) } : { text: x.lightest } : follow(c);
  if (has(s, 'indispo', 'vacances', 'absent', 'decale', 'pause d une', 'unavailable', 'holiday', 'vacation', 'postpone', 'away')) return plan ? { text: x.away, card: card({ type: 'postpone', days: 7 }) } : follow(c);
  if (has(s, 'modif', 'adapt', 'chang') && has(s, 'programme', 'plan', 'program', 'seance', 'session')) return plan ? { text: x.modify, chips: t.coach.modify } : follow(c);
  if (has(s, 'aujourd', 'today', 'quelle seance', 'which session', 'prochaine', 'next session', 'dois-je courir', 'should i run')) {
    if (!plan) return follow(c, x.noPlan);
    const now = plan.sessions.find((q) => q.date === today && !q.skipped);
    if (now && isDone(now)) return { text: x.doneToday };
    if (now) return { text: x.today(t.coach.kinds[now.kind].name, clockMin(total(now))), card: { type: 'session', id: now.id } };
    return next ? { text: x.rest(dayName(next.date), t.coach.kinds[next.kind].name), card: { type: 'session', id: next.id } } : { text: x.over, chips: t.coach.modify.slice(0, 1) };
  }
  if (has(s, 'repren', 'reprise', 'sans courir', 'after a (week|break)', 'without running', 'get back')) {
    const last = c.runs[0], d = last ? Math.floor((c.now - last.at) / 864e5) : null;
    return { text: x.comeback(d), card: light ? card({ type: 'lighten' }) : undefined, chips: plan ? undefined : t.coach.start };
  }
  const goal = goalIn(s);
  if (goal) { const facts = { ...c.facts, goal }; return { ...follow({ ...c, facts }, x.goal(t.coach.goals[goal])), facts: { goal } }; }
  if (/^(merci|thanks|thank you|ok|super|parfait|great|cool)\b/.test(s)) return { text: x.thanks };
  if (/^(salut|bonjour|hello|hi|hey|coucou)\b/.test(s) && !plan) return follow(c);
  return { text: x.lost, chips: t.coach.ideas };
}
export const dayName = (d: string) => dateOf(d).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long' });
const clockMin = (sec: number) => `${Math.round(sec / 60)} min`;
export function progress({ runs, now }: Pick<Context, 'runs' | 'now'>): string {
  const x = t.coach.say, b = buckets(runs, '30d', now), cur = b.now.reduce((a, q) => ({ metres: a.metres + q.metres, runs: a.runs + q.runs }), { metres: 0, runs: 0 }), tr = trend(runs);
  if (runs.length < 2) return x.tooFew(runs.length);
  const gap = tr ? mean(tr.now) - mean(tr.before) : null;
  return [x.volume(far(cur.metres, 1), cur.runs, b.before.runs ? far(b.before.metres, 1) : null), gap === null ? x.noTrend : Math.abs(gap) < 5 ? x.steady : x.pace(showPace(mean(tr!.now)), lapse(Math.abs(gap) * unitMetres() / 1000), gap < 0)].join('\n\n');
}
function slower({ runs }: Context): string {
  const x = t.coach.say, tr = trend(runs); if (!tr) return x.noTrend;
  const gap = mean(tr.now) - mean(tr.before); if (gap < 5) return x.notSlower(showPace(mean(tr.now)));
  const d = (r: SavedRun[]) => r.reduce((s, q) => s + q.distance, 0) / r.length, week = (from: number) => runs.filter((r) => runs[0].at - r.at >= from * 864e5 && runs[0].at - r.at < (from + 7) * 864e5).reduce((s, r) => s + r.distance, 0);
  const why = [d(tr.now) > d(tr.before) * 1.15 && x.longer, week(7) > 0 && week(0) > week(7) * 1.3 && x.more].filter(Boolean);
  return [x.slower(lapse(gap * unitMetres() / 1000)), ...(why.length ? why : [x.unknown]), x.easyFine].join('\n\n');
}
/** Requests written before the coach knew how to keep them are read again from the conversation. */
export function recall(seen: Message[], f: Facts): Facts {
  if (f.alternate !== undefined || f.perWeek !== undefined || f.off !== undefined) return f;
  let out = f;
  for (const m of seen) { const got = m.from === 'me' && askedIn(m.text); if (got) { const { alternate, perWeek, off, soft } = { ...out, ...got }; out = { ...out, alternate, perWeek, off, soft }; } }
  return out;
}
/** The plan under way against what the runner asked: a corrected one is offered, never put in place alone. */
function mend(c: Context, seen: Message[]): Reply | null {
  const p = c.plan, f = c.facts; if (!p || !nextOf(p, iso(c.now))) return null;
  const rules = { alternate: f.alternate, perWeek: f.perWeek, off: f.off }, key = (x: Asked) => JSON.stringify([!!x.alternate, x.perWeek ?? 0, x.off ?? []]);
  if (key(rules) === key(p) || !(f.alternate || f.perWeek || f.off?.length) || !breaks({ ...p, ...rules }).length) return null;
  if (seen.some((m) => m.card?.type === 'plan' && m.card.state !== 'old' && key(m.card.wishes) === key(rules))) return null;
  const known: Facts = { ...f, goal: p.goal, level: p.level, days: f.days ?? p.days, max: p.max, soft: p.soft || f.soft, limits: f.limits ?? '' }, no = clash({ ...c, facts: known });
  if (no) return seen.at(-1)?.text === no.text ? null : no;
  const w = { ...wishesOf({ ...c, facts: known }).wishes, goal: p.goal, longest: p.longest }, q = planFor(w, c);
  return breaks(q, true).length ? null : { text: t.coach.rules.mend(terms(rules), t.coach.goals[p.goal], rhythm(p)[1], q.sessions.length, ...rhythm(q)), card: { type: 'plan', wishes: w } };
}
/** What the coach brings up by itself: one proposal at most, never twice. */
export function bring(c: Context, seen: Message[]): Reply | null {
  const fix = mend(c, seen); if (fix) return fix;
  const a = c.plan && review(c.plan, c.runs, c.now);
  if (!a || seen.some((m) => m.card?.type === 'change' && m.card.op.type === 'advice' && m.card.op.advice.key === a.key)) return null;
  return { text: c.plan!.alternate && a.why === 'missed' ? t.coach.rules.resume : t.coach.why[a.why](a.n), card: { type: 'change', op: { type: 'advice', advice: a } } };
}

// ---- AI
export const AI_URL: string = import.meta.env?.VITE_COACH_URL ?? '';
/** Everything the AI may know. No position, no street, no track: only dates and figures. */
export function brief(c: Context) {
  const today = iso(c.now), p = c.plan, r1 = (v: number) => Math.round(v * 10) / 10;
  return { today, weekday: dateOf(today).toLocaleDateString('en', { weekday: 'long' }), unit, runner: c.facts, rulesOfThePlan: p ? terms({ alternate: p.alternate, perWeek: p.perWeek, off: p.off }) : [], stillUnknown: ORDER.filter((k) => c.facts[k] === undefined && !(k === 'days' && (c.facts.alternate ?? p?.alternate)) && !(c.runs.some((r) => r.distance >= 1500) && (k === 'longest' || k === 'pace'))),
    runs: c.runs.slice(0, 12).map((r, i) => ({ date: iso(r.at), km: r1(r.distance / 1000), minutes: r1(r.duration / 60), pacePerKm: showPace(paceKm(r) / (unitMetres() / 1000)), ...(i < 2 ? { splits: r.splits.map((q) => Math.round(q.seconds)) } : {}) })),
    last30Days: (({ now: b }) => ({ km: r1(b.reduce((s, q) => s + q.metres, 0) / 1000), outings: b.reduce((s, q) => s + q.runs, 0) }))(buckets(c.runs, '30d', c.now)),
    plan: p && { goal: p.goal, ...progressOf(p), sessions: p.sessions.filter((s) => between(s.date, today) <= 7 && between(today, s.date) <= 14).map((s) => ({ date: s.date, kind: s.kind, minutes: Math.round(total(s) / 60), state: isDone(s) ? 'done' : s.skipped ? 'skipped' : s.date < today ? 'missed' : 'planned', felt: s.feel })) } };
}
/** The chat shows text, not markup. */
const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/^#+ */gm, '').replace(/^\s*[*-] +/gm, '• ').trim();
/** Models invent: a fact only counts when the runner's own words carry it. */
function grounded(f: Facts, words: string, known: Facts): Facts {
  const s = norm(words), nums = [...s.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.'))), out: Facts = {}, said = (v: number) => nums.some((n) => Math.abs(n - v) < 0.06);
  if (f.goal && (!known.goal || (goalIn(s) === f.goal && has(s, 'objectif', 'prefere', 'plutot (un|le|preparer|viser|courir)', 'veux', 'voudrais', 'aimerais', 'changer', 'preparer', 'viser', 'passer', 'goal', 'want', 'like to', 'prepare', 'train', 'switch')))) out.goal = goalIn(s) ?? f.goal;
  if (f.level && (read('level', words) || !known.level)) out.level = read('level', words)?.level ?? f.level;
  const race = { '5k': 5, '10k': 10, half: 21, marathon: 42 }[goalIn(s) as string] ?? 0; // naming a goal is not having run it
  if (f.longest !== undefined && (!race || Math.abs(f.longest / 1000 - race) > 1.2) && (said(f.longest / 1000) || said(f.longest / 1609.344))) out.longest = f.longest;
  if (f.pace !== undefined && (f.pace ? /\d ?(:|min|m|h|')/.test(s) : dunno(s) || no(s))) out.pace = f.pace;
  const d = daysIn(words); if (f.days && d) out.days = d;
  if (f.max !== undefined && (said(f.max) || /\d ?h/.test(s) || has(s, 'heure', 'hour'))) out.max = f.max;
  if (f.soft !== undefined && read('soft', words)) out.soft = f.soft;
  if (f.limits !== undefined && (f.limits ? norm(f.limits).split(' ').some((w) => w.length > 3 && s.includes(w)) : (no(s) && s.length < 25) || /(rien|aucun|aucune|pas de|pas d|sans|nothing|no|not any|zero|ras)[^.,;]{0,24}(signal|douleur|bless|probleme|souci|contrainte|gene|sante|report|pain|injur|issue|problem|limit)/.test(s) || /rien a signaler|\bras\b/.test(s))) out.limits = f.limits;
  if (f.age !== undefined && (f.age ? said(f.age) : dunno(s) && !Object.keys(out).length)) out.age = f.age;
  return out;
}
/** The AI only suggests; every value is checked here before the app shows it. */
export function check(raw: unknown, c: Context, words = ''): Reply | null {
  const o = raw as { reply?: unknown; facts?: Record<string, unknown>; action?: { type?: string; days?: unknown; from?: unknown; to?: unknown }; chips?: unknown };
  if (typeof o?.reply !== 'string' || !o.reply.trim()) return null;
  const f = o.facts ?? {}; let facts: Facts = {}; const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
  if (GOALS.includes(f.goal as Goal)) facts.goal = f.goal as Goal;
  if (['new', 'some', 'steady'].includes(f.level as string)) facts.level = f.level as Level;
  const longest = n(f.longestKm, 0, 100), speed = n(f.paceSecondsPerKm, 150, 900) ?? (f.paceSecondsPerKm === 0 ? 0 : undefined), max = n(f.maxMinutes, 15, 300), age = n(f.age, 10, 100) ?? (f.age === 0 ? 0 : undefined);
  if (longest !== undefined) facts.longest = longest * 1000;
  if (speed !== undefined) facts.pace = speed; if (max !== undefined) facts.max = Math.max(20, max); if (age !== undefined) facts.age = age;
  if (Array.isArray(f.days)) { const d = [...new Set(f.days.filter((v): v is number => Number.isInteger(v) && v >= 0 && v <= 6))].sort(); if (d.length) facts.days = d; }
  // Fixed rules read the request first; the AI only adds what the runner's words carry.
  const s = norm(words), asked: Asked = {}, heard = askedIn(words), dayOff = Array.isArray(f.daysOff) ? f.daysOff.filter((v): v is number => Number.isInteger(v) && v >= 0 && v <= 6 && !!daysIn(words)?.includes(v)) : [];
  if (!/\?/.test(words)) {
    if (f.everyOtherDay === true && /(repos|rest|lendemain|day off)/.test(s) && /(cour|run|chaque|every|each)/.test(s)) asked.alternate = true;
    const n7 = n(f.sessionsPerWeek, 1, 7); if (n7 && Number.isInteger(n7) && new RegExp(`(^|\\D)${n7}(\\D|$)`).test(s) && /(semaine|week)/.test(s) && /(veux|voudrais|faut|prefere|want|need|prefer|like)/.test(s)) asked.perWeek = n7;
    if (dayOff.length && /(pas|jamais|sauf|impossible|indispo|travail|not|never|can t|except|busy|work)/.test(s)) asked.off = dayOff;
  }
  const rule = heard || Object.keys(asked).length ? { ...asked, ...heard } : null;
  if (typeof f.gentleOnly === 'boolean') facts.soft = f.gentleOnly;
  if (typeof f.limits === 'string') facts.limits = f.limits.slice(0, 200);
  facts = grounded(facts, words, c.facts);
  if (rule?.off) delete facts.days;
  const doubt = { text: t.coach.rules.unsure, chips: t.coach.rules.unsureChips };
  // Never "noted" on trust: what the coach confirms is what the calendar does.
  if (rule) return settle(rule, c, facts);
  if (tooMany(words)) return { ...doubt, facts };
  const told = norm(o.reply).match(/(?:on passe|je passe|passons|je prevois|c est note|j ai mis|we go|switching|i set|noted)[^?]{0,40}?(\d) (?:seances|sorties|sessions|runs)/), real = c.plan ? rhythm(c.plan) : [];
  if (told && ![(c.facts.perWeek ?? c.plan?.perWeek), ...real].includes(Number(told[1]))) return { ...doubt, facts };
  const claim = askedIn(o.reply.replace(/\?/g, '.')), kept = { ...(c.plan ?? {}), ...c.facts };
  if (claim && /(note|compris|entendu|d accord|c est (bon|fait)|noted|got it|understood|done)/.test(norm(o.reply)) && ((claim.alternate && !kept.alternate) || (claim.perWeek && claim.perWeek !== kept.perWeek) || claim.off?.some((d) => !kept.off?.includes(d)))) return { ...doubt, facts };
  const all = { ...c, facts: { ...c.facts, ...facts } }, a = o.action?.type === 'plan' && asking(words) ? undefined : o.action, against = a?.type === 'plan' ? clash(all) : null, out: Reply = { ai: true, text: plain(o.reply).slice(0, 2500), facts, chips: Array.isArray(o.chips) ? o.chips.filter((v): v is string => typeof v === 'string' && !!v.trim() && v.length <= 34).slice(0, 4) : undefined };
  const today = iso(c.now), p = c.plan, day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
  if (against) return { ...against, facts };
  if (a?.type === 'plan') { const need = (['goal', 'level', 'days', 'max', 'limits'] as const).find((k) => all.facts[k] === undefined && !(k === 'days' && (all.facts.alternate ?? c.plan?.alternate))); if (need) { if (!out.text.includes('?')) { out.text += `\n\n${t.coach.ask[need]}`; out.chips = t.coach.chips[need](unit); } } else {
    // With a plan on the table the words come from its calendar, never from the AI, which miscounts sessions.
    const offer = propose({ ...all, facts: { soft: false, limits: '', ...all.facts } }), list = offer.card?.type === 'plan' ? planFor(offer.card.wishes, all).sessions : [];
    // Rest was mentioned and the calendar still runs two days in a row: ask rather than guess.
    if (/(repos|rest day|day off|rest after|respirer|recuper)/.test(s) && !/(^|\D)7(\D|$)|tous les jours|every day/.test(s) && list.some((q, i) => i && between(list[i - 1].date, q.date) < 2)) return { ...doubt, facts };
    return { ...offer, facts };
  } }
  else if (p && a?.type === 'lighten' && canLighten(p, c.now)) out.card = { type: 'change', op: { type: 'lighten' } };
  else if (p && a?.type === 'postpone') out.card = { type: 'change', op: { type: 'postpone', days: Math.round(n(a.days, 1, 28) ?? 7) } };
  else if (p && a?.type === 'move') { const s = p.sessions.find((q) => q.date === day(a.from) && !isDone(q)); if (s && slots(p, s, today).some((q) => q.date === day(a.to) && !q.tight)) out.card = { type: 'change', op: { type: 'move', id: s.id, to: day(a.to) } }; }
  else if (p && a?.type === 'session') { const s = nextOf(p, today); if (s) out.card = { type: 'session', id: s.id }; }
  return out;
}
export async function think(history: Message[], c: Context, signal?: AbortSignal): Promise<Reply> {
  // Pain is never left to the AI: models name injuries. The fixed, careful answer is used instead.
  const last = history.at(-1);
  if (last && hurts(last.text)) return guided(last.text, c);
  const messages = history.slice(-14).map((m) => ({ role: m.from === 'me' ? 'user' : 'assistant', content: m.text.slice(0, 1200) }));
  const r = await fetch(AI_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: t.code, messages, context: brief(c) }), signal: signal ?? AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error(r.status === 429 ? 'busy' : 'down');
  const out = check(await r.json(), c, history.at(-1)?.text);
  if (!out) throw new Error('down');
  return out;
}
export const opText = (p: Plan, op: Op): string => { const o = t.coach.ops; if (op.type === 'move') { const s = p.sessions.find((q) => q.id === op.id); return s ? (p.alternate ? o.moveAll : o.move)(t.coach.kinds[s.kind].name, dayName(s.date), dayName(op.to)) : ''; } return op.type === 'postpone' ? o.postpone(wait(p, op.days)) : op.type === 'lighten' ? o.lighten : p.alternate && op.advice.why === 'missed' ? o.rhythm : o[op.advice.why]; };
export { apply, plus };

const load = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };
export const store = {
  messages: () => load<Message[]>('runloop.chat', []), facts: () => load<Facts>('runloop.coach', {}),
  keep: (m: Message[], f: Facts) => { try { localStorage.setItem('runloop.chat', JSON.stringify(m.slice(-300))); localStorage.setItem('runloop.coach', JSON.stringify(f)); } catch { /* full: the conversation stays on screen */ } },
};
