import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { brief, check, follow, guided, hurts, missing, planFor, read, think, wishesOf, type Context, type Facts, type Field } from '../src/lib/chat';
import { adopt, apply, change, isDone, isHard, iso, total } from '../src/lib/coach';
import { safeShape } from '../src/lib/card';
import { dist } from '../src/lib/geo';
// @ts-expect-error plain JavaScript, run by Cloudflare
import worker, { parse, system } from '../server/coach/src/index.js';

vi.stubGlobal('document', { documentElement: {} });
afterEach(() => setLang('fr', false));
const now = new Date('2026-12-24T09:00').getTime();
const run = (id: string, days: number, km: number, pace = 330) => ({ id, at: now - days * 864e5, distance: km * 1000, duration: km * pace, paused: 0, estimated: 0, completed: true, best: null, route: { id: `r${id}`, line: [[47.2184, -1.5536]] }, splits: [], track: [{ via: 'start', paused: 0, pts: [[47.2184, -1.5536, 0, 0]] }] }) as never as Context['runs'][0];
const ctx = (x: Partial<Context> = {}): Context => ({ facts: {}, plan: null, runs: [], now, pace: 480, ...x });
const full: Facts = { goal: '10k', level: 'some', longest: 4000, pace: 400, days: [2, 4, 0], max: 90, soft: false, limits: '', age: 0 };
const withPlan = (f: Facts = full, runs: Context['runs'] = []) => { const c = ctx({ facts: f, runs }); return { ...c, plan: planFor(wishesOf(c).wishes, c) }; };

describe('discussion avec le coach', () => {
  it('mène l’entretien question par question, dans les deux langues, jusqu’au programme', () => {
    for (const [lang, d, words] of [['fr', fr, ['Premier 5 km', 'Je débute', 'Moins de 1 km', 'Je ne sais pas', 'Mar, Jeu, Dim', '45 min', 'Tranquille, sans fractionné', 'Rien à signaler', 'Je préfère ne pas le dire']], ['en', en, ['First 5K', 'I’m a beginner', 'Less than 1 km', 'I don’t know', 'Tue, Thu, Sun', '45 min', 'Gentle, no intervals', 'Nothing to report', 'I’d rather not say']]] as const) {
      setLang(lang, false); let facts: Facts = {}, ask: Field | undefined = 'goal'; const asked: string[] = [];
      words.forEach((w, i) => { asked.push(ask!); const r = guided(w, ctx({ facts }), ask); expect(r.facts, w).toBeDefined(); facts = { ...facts, ...r.facts }; ask = r.ask; if (i === words.length - 1) { expect(r.card?.type).toBe('plan'); expect(r.text).toContain(d.coach.proposal); } });
      expect(new Set(asked).size).toBe(9); expect(facts).toMatchObject({ goal: '5k', level: 'new', days: [0, 2, 4], max: 45, soft: true, limits: '', age: 0 });
    }
  });
  it('comprend chaque réponse qu’il propose lui-même', () => { for (const [l, d] of [['fr', fr], ['en', en]] as const) { setLang(l, false); for (const [f, chips] of Object.entries(d.coach.chips)) for (const c of chips('km')) expect(read(f as Field, c), `${l} ${c}`).toBeDefined(); } });
  it('comprend des réponses libres', () => {
    expect(read('pace', '6:30')).toEqual({ pace: 390 }); expect(read('pace', '6min30 au km')).toEqual({ pace: 390 }); expect(read('max', '1h30')).toEqual({ max: 90 }); expect(read('days', 'mardi, jeudi et le week-end')).toEqual({ days: [0, 2, 4, 6] });
    expect(read('longest', 'environ 4,5 km')).toEqual({ longest: 4500 }); expect(read('age', '34 ans')).toEqual({ age: 34 }); expect(read('limits', 'un genou fragile')).toEqual({ limits: 'un genou fragile' }); expect(read('goal', 'bof')).toBeUndefined(); expect(read('days', 'merci, un marathon en mon honneur')).toBeUndefined();
  });
  it('ne redemande pas ce que les courses disent déjà', () => { const f = { goal: '10k', level: 'some' } as Facts; expect(missing(f, [])).toBe('longest'); expect(missing(f, [run('a', 2, 5)])).toBe('days'); });
  it('fait passer la douleur avant tout, sans jamais encourager à courir', () => {
    for (const s of ['J’ai mal au genou, je cours quand même ?', 'une douleur au tibia', 'my knee hurts', 'chest pain today']) { expect(hurts(s), s).toBe(true); const r = guided(s, withPlan()); expect(r.text).toBe(fr.coach.say.pain); expect(r.card).toMatchObject({ op: { type: 'postpone' } }); }
    for (const s of ['aucune douleur', 'pas mal ma course', 'no pain', 'Est-ce que je progresse ?']) expect(hurts(s), s).toBe(false);
  });
  it('reste prudent avec une contrainte, un âge avancé ou un mineur', () => {
    for (const x of [{ limits: 'genou fragile' }, { age: 70 }, { age: 15 }]) { const c = ctx({ facts: { ...full, level: 'steady', goal: 'half', ...x } }), w = wishesOf(c).wishes; expect(planFor(w, c).sessions.some(isHard)).toBe(false); }
    expect(wishesOf(ctx({ facts: { ...full, goal: 'marathon', level: 'steady', age: 15 } })).wishes.goal).toBe('10k');
  });
  it('adapte le programme à la personne', () => { const len = (f: Facts, r: Context['runs'] = []) => JSON.stringify(withPlan(f, r).plan.sessions.map(total)); const all = [len(full), len({ ...full, longest: 9000 }), len({ ...full, pace: 300 }), len({ ...full, days: [1, 3, 5, 6] }), len({ ...full, soft: true }), len({ ...full, max: 50 }), len(full, [run('a', 3, 8)])]; expect(new Set(all).size).toBe(all.length); });
  it('répond aux demandes du cahier des charges sans rien modifier', () => {
    const c = withPlan(), before = JSON.stringify(c.plan), type = (s: string, x = c) => { const r = guided(s, x); return r.card?.type === 'change' ? r.card.op.type : r.card?.type ?? (r.ask || r.chips ? 'suite' : 'texte'); };
    expect(type('Quelle séance dois-je faire aujourd’hui ?')).toBe('session'); expect(type('Je suis fatigué, que me conseilles-tu ?')).toBe('lighten'); expect(type('Peux-tu modifier mon programme ?')).toBe('suite'); expect(type('Est-ce que je progresse ?')).toBe('texte'); expect(type('Pourquoi mon allure baisse-t-elle ?')).toBe('texte'); expect(type('Comment reprendre après une semaine sans courir ?')).toBe('lighten');
    expect(type('Je veux passer de 5 à 10 km.')).toBe('plan'); expect(guided('Comment atteindre mon premier 5 km ?', ctx()).facts).toEqual({ goal: '5k' });
    const late = { ...c, now: new Date(`${c.plan.sessions[0].date}T12:00`).getTime() + 864e5 }; expect(type('Je n’ai pas pu faire ma séance hier.', late)).toBe('move');
    expect(JSON.stringify(c.plan)).toBe(before);
    for (const s of fr.coach.modify) expect(guided(s, c).card ?? guided(s, c).ask, s).toBeDefined();
  });
  it('avoue ne pas avoir assez de données', () => { expect(guided('Est-ce que je progresse ?', ctx()).text).toBe(fr.coach.say.tooFew(0)); expect(guided('Est-ce que je progresse ?', ctx({ runs: [run('a', 1, 5), run('b', 3, 5), run('c', 6, 5, 350), run('d', 9, 5, 350)] })).text).toContain('plus\u00a0vite'.replace('\u00a0', ' ')); });
  it('garde les séances faites quand le programme change', () => { const c = withPlan(), a = change(c.plan, c.plan.sessions[0].id, { manual: true }), b = adopt(a, planFor({ ...a, goal: 'endurance' }, c)); expect(b.sessions.filter(isDone).length).toBe(1); expect(new Set(b.sessions.map((s) => s.id)).size).toBe(b.sessions.length); });
});

describe('IA', () => {
  it('n’envoie jamais de position', () => { const s = JSON.stringify(brief({ ...withPlan(full, [run('a', 2, 5), run('b', 4, 5)]) })); expect(s).not.toMatch(/47\.2|-1\.55|line|track|street|lat|lon"/); expect(s.length).toBeLessThan(6000); });
  it('refuse ce qui sort du cadre', () => {
    const c = withPlan(); expect(check({ reply: '' }, c)).toBeNull(); expect(check('x', c)).toBeNull();
    expect(check({ reply: 'ok', facts: { goal: 'ultra', days: [9, 2, 'x'], maxMinutes: 9999, age: -4, level: 'pro' } }, c, 'le mardi')!.facts).toEqual({ days: [2] });
    expect(check({ reply: 'ok', action: { type: 'move', from: c.plan.sessions[0].date, to: '2020-01-01' } }, c)!.card).toBeUndefined(); expect(check({ reply: 'ok', action: { type: 'postpone', days: 900 } }, c)!.card).toMatchObject({ op: { days: 7 } });
    expect(check({ reply: 'ok', action: { type: 'plan' } }, ctx({ facts: { goal: '10k' } }))!.card).toBeUndefined(); expect(check({ reply: 'ok', action: { type: 'plan' } }, c)!.card?.type).toBe('plan');
  });
  it('nettoie le texte et ne confie jamais une douleur à l’IA', async () => {
    const r = check({ reply: '## Super\n**Bravo** !\n* un\n- deux', chips: ['Oui', 'Une suggestion bien trop longue pour tenir dans un bouton'] }, ctx(), '')!; expect(r.text).toBe('Super\nBravo !\n• un\n• deux'); expect(r.chips).toEqual(['Oui']);
    const call = vi.fn(), real = globalThis.fetch; vi.stubGlobal('fetch', call); const p = await think([{ id: '1', at: 0, from: 'me', text: 'J’ai mal au tibia' }], ctx()); vi.stubGlobal('fetch', real);
    expect(call).not.toHaveBeenCalled(); expect(p).toMatchObject({ text: fr.coach.say.pain, facts: { limits: 'J’ai mal au tibia' } }); expect(p.ai).toBeUndefined();
  });
  it('ne retient pas ce que l’IA invente', () => {
    const kept = ctx({ facts: { goal: '5k', level: 'new' } });
    expect(check({ reply: 'ok', facts: { goal: 'regular', limits: '', age: 34 } }, kept, 'plutôt tranquille et rien à signaler côté santé, j’ai 34 ans')!.facts).toEqual({ limits: '', age: 34 });
    expect(check({ reply: 'ok', facts: { limits: '' } }, kept, 'aucune idée de mon allure')!.facts).toEqual({}); expect(check({ reply: 'ok', facts: { goal: '10k' } }, kept, 'Je veux passer de 5 à 10 km')!.facts).toEqual({ goal: '10k' });
    expect(check({ reply: 'ok', facts: { paceSecondsPerKm: 0, age: 0 } }, kept, 'aucune idée de mon allure')!.facts).toEqual({ pace: 0 }); expect(check({ reply: 'ok', facts: { age: 0 } }, kept, 'je préfère ne pas le dire')!.facts).toEqual({ age: 0 });
    const early = check({ reply: 'Quels jours ?', action: { type: 'plan' } }, kept)!; expect(early.text).toBe('Quels jours ?'); expect(early.card).toBeUndefined();
    const made = { reply: 'ok', facts: { goal: '5k', level: 'new', longestKm: 5, paceSecondsPerKm: 300, days: [1, 3], maxMinutes: 60, gentleOnly: true, limits: 'genou', age: 30 } };
    expect(check(made, ctx({ facts: { goal: '10k', level: 'some' } }), 'Merci, à bientôt')!.facts).toEqual({});
    expect(check(made, ctx(), 'Je veux courir mon premier 5 km')!.facts).toEqual({ goal: '5k', level: 'new' }); expect(check(made, ctx(), 'j’ai 30 ans, le lundi et le jeudi')!.facts).toMatchObject({ age: 30, days: [1, 4] });
    expect(check({ reply: 'ok', action: { type: 'plan' } }, ctx({ facts: { goal: '10k', level: 'some', max: 60 } }))!.text).toContain(fr.coach.ask.days);
  });
  const env = (run: () => unknown) => ({ ORIGINS: 'https://hugolrxx27.github.io', MODEL: 'm', AI: { run: vi.fn(async () => run()) } }), post = (body: unknown, origin = 'https://hugolrxx27.github.io') => new Request('https://x.dev', { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), good = { lang: 'fr', messages: [{ role: 'user', content: 'salut' }], context: {} };
  it('le serveur filtre, répond et signale sa limite', async () => {
    const ok = env(() => ({ choices: [{ message: { content: '{"reply":"Salut"}' } }] }));
    expect(await (await worker.fetch(post(good), ok)).json()).toEqual({ reply: 'Salut' }); expect((await worker.fetch(post(good, 'https://autre.fr'), ok)).status).toBe(403); expect((await worker.fetch(post({ messages: [] }), ok)).status).toBe(400); expect((await worker.fetch(post({ ...good, x: 'a'.repeat(40000) }), ok)).status).toBe(413);
    expect((await worker.fetch(post(good), env(() => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); }))).status).toBe(429); expect((await worker.fetch(post(good), env(() => ({ response: 'nul' })))).status).toBe(502);
    expect(parse({ response: { reply: 'a' } })).toEqual({ reply: 'a' }); expect(system('fr', {})).toContain('French');
  });
});

describe('image à partager', () => {
  it('masque les abords du départ et de l’arrivée', () => {
    const lat = 47.2184, lon = -1.5536, pts = Array.from({ length: 721 }, (_, i) => { const a = (i / 720) * 2 * Math.PI; return [lat + 0.006 * (1 - Math.cos(a)), lon + 0.009 * Math.sin(a), i, i * 6]; }), r = { id: 'abc', route: { line: [[lat, lon]] }, track: [{ via: 'start', paused: 0, pts }] } as never as Parameters<typeof safeShape>[0];
    const s = safeShape(r)!.flat(); expect(s.length).toBeGreaterThan(300); for (const [a, b] of s) expect(dist(a, b, lat, lon)).toBeGreaterThan(170);
    expect(safeShape({ ...r, track: [{ via: 'start', paused: 0, pts: pts.map(([a, b, c, d]) => [lat + (a - lat) / 8, lon + (b - lon) / 8, c, d]) }] } as never)).toBeNull();
  });
});
void [follow, apply, iso];
