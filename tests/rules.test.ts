import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { fr } from '../src/i18n/fr';
import { bring, check, clash, guided, planFor, recall, store, wishesOf, type Context, type Facts, type Message, type Reply } from '../src/lib/chat';
import { adopt, apply, between, breaks, change, dateOf, GOALS, iso, isDone, isHard, lighten, link, loadPlan, makePlan, moveTo, plus, postpone, review, rhythm, savePlan, slots, total, type Level, type Plan } from '../src/lib/coach';
import { askedIn } from '../src/lib/rules';

const disk = new Map<string, string>();
vi.stubGlobal('document', { documentElement: {} });
vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
afterEach(() => { setLang('fr', false); disk.clear(); });

const ASK = 'Non il faut un jour où je cours et un jour repos', now = new Date('2026-12-24T09:00').getTime(), today = iso(now);
const run = (id: string, days: number, km = 4) => ({ id, at: now - days * 864e5, distance: km * 1000, duration: km * 400, paused: 0, estimated: 0, splits: [], track: [], route: { id } }) as never as Context['runs'][0];
const facts: Facts = { goal: '5k', level: 'some', longest: 3000, pace: 480, days: [0, 1, 2, 3, 4, 5, 6], max: 60, soft: false, limits: '', age: 0 };
const ctx = (x: Partial<Context> = {}): Context => ({ facts, plan: null, runs: [], now, pace: 480, ...x });
const planOf = (r: Reply | null, c: Context): Plan => { expect(r?.card?.type).toBe('plan'); return planFor((r!.card as { wishes: Plan }).wishes, { ...c, facts: { ...c.facts, ...r!.facts } }); };
const gaps = (p: Plan) => p.sessions.slice(1).map((s, i) => between(p.sessions[i].date, s.date));
const strict = (p: Plan) => { expect(p.sessions.length).toBeGreaterThan(8); expect(new Set(gaps(p))).toEqual(new Set([2])); };
const wrongPlan = () => planFor(wishesOf(ctx()).wishes, ctx());

describe('un jour de course, un jour de repos', () => {
  it('le bug : sans la consigne, tous les jours disponibles étaient remplis', () => { const p = wrongPlan(); expect(rhythm(p)).toEqual([7, 7]); expect(p.sessions.some((s) => s.kind === 'recovery')).toBe(true); expect(breaks({ ...p, alternate: true })).toContain('alternate'); });
  it('cas 1 et 5 : alternance stricte sur toute la durée, sans repartir à chaque semaine, quel que soit l’objectif, le niveau ou le jour de départ', () => {
    const c = ctx(); strict(planOf(guided(ASK, c), c));
    for (const goal of GOALS) for (const level of ['new', 'some', 'steady'] as Level[]) for (let d = 0; d < 7; d++) for (const max of [30, 60, 180]) {
      const p = makePlan({ goal, level, days: [1], max, soft: false, alternate: true }, [], now + d * 864e5, 480); strict(p); expect(breaks(p, true), `${goal} ${level} ${max}`).toEqual([]);
      const hard = p.sessions.filter(isHard); for (let i = 1; i < hard.length; i++) expect(between(hard[i - 1].date, hard[i].date)).toBeGreaterThan(3);
    }
  });
  it('garde une progression raisonnable : jamais plus de 10 % sur la sortie la plus longue', () => { for (const goal of GOALS) for (const level of ['some', 'steady'] as Level[]) { let top = Infinity; for (const s of makePlan({ goal, level, days: [], max: 180, soft: false, alternate: true }, [], now, 480).sessions.filter((x) => x.kind === 'long')) { if (top !== Infinity) expect(total(s)).toBeLessThanOrEqual(top * 1.1 + 1); top = top === Infinity ? total(s) : Math.max(top, total(s)); } } });
  it('cas 2 : aucune séance un jour de repos', () => { const c = ctx(), p = planOf(guided(ASK, c), c), days = new Set(p.sessions.map((s) => s.date)); expect(days.size).toBe(p.sessions.length); for (const s of p.sessions) { expect(days.has(plus(s.date, 1))).toBe(false); expect(days.has(plus(s.date, -1))).toBe(false); } });
  it('cas 3 : la récupération active est une séance, jamais un repos', () => {
    const c = ctx(), p = planOf(guided(ASK, c), c); expect(p.sessions.some((s) => s.kind === 'recovery')).toBe(false);
    const cheat = { ...p, sessions: [...p.sessions, { ...p.sessions[0], id: 'r', kind: 'recovery' as const, date: plus(p.sessions[0].date, 1) }] }; expect(breaks(cheat)).toContain('alternate');
  });
  it('cas 4 : compte les séances sur le vrai calendrier et l’annonce telle quelle', () => {
    const c = ctx(), r = guided(ASK, c), p = planOf(r, c), count = (w: number) => p.sessions.filter((s) => { const d = between(p.sessions[0].date, s.date); return d >= w * 7 && d < w * 7 + 7; }).length;
    expect([0, 1, 2, 3].map(count)).toEqual([4, 3, 4, 3]); expect(rhythm(p)).toEqual([3, 4]); expect(r.text).toContain(`${p.sessions.length} séances, 3 à 4 par semaine`); expect(fr.coach.card.perWeek(3, 4)).toBe('3 à 4 séances par semaine'); expect(r.text).not.toMatch(/7 séances/);
  });
  it('cas 6 : la consigne survit à la fermeture de l’app', () => {
    const c = ctx(), r = guided(ASK, c); store.keep([], { ...facts, ...r.facts }); savePlan(planOf(r, c));
    expect(store.facts().alternate).toBe(true); expect(loadPlan()!.alternate).toBe(true); strict(loadPlan()!);
    const again = guided('Changer d’objectif', { ...c, facts: store.facts(), plan: loadPlan() }); expect(again.ask).toBe('goal');
    // Even with the conversation cleared, the plan still knows its rule.
    expect(wishesOf(ctx({ plan: loadPlan() })).wishes.alternate).toBe(true);
  });
  it('cas 7 : aucune modification ne perd la consigne', () => {
    const c = ctx(), p = planOf(guided(ASK, c), c), at = (d: string) => dateOf(d).getTime() + 43e6;
    const same = (q: Plan) => { expect(q.alternate).toBe(true); expect(breaks(q)).toEqual([]); expect(q.sessions.length).toBe(p.sessions.length); };
    same(lighten(p, today)); for (const n of [1, 3, 7, 14]) same(postpone(p, today, n));
    for (const x of slots(p, p.sessions[2], today)) { const q = moveTo(p, p.sessions[2].id, x.date); same(q); expect(q.sessions.find((s) => s.id === p.sessions[2].id)!.date).toBe(x.date); }
    const done = change(p, p.sessions[0].id, { manual: true });
    for (const later of [5, 9, 20]) { const t = at(plus(today, later)), a = review(done, [], t)!; expect(a, String(later)).toBeTruthy(); same(apply(done, { type: 'advice', advice: a }, t)); }
    const f = { ...facts, alternate: true };
    for (const say of ['Je veux courir 10 km', 'pas de fractionné', '45 min maximum']) { const x = { ...c, facts: f, plan: p }, q = planOf(guided(say, x), x); strict(q); if (say.startsWith('pas')) expect(q.sessions.some(isHard)).toBe(false); if (say.startsWith('45')) expect(breaks(q)).toEqual([]); }
  });
  it('compte la course de la veille comme un jour de course', () => { const w = { ...wishesOf(ctx()).wishes, alternate: true }; expect(planFor(w, ctx({ runs: [run('a', 0)] })).sessions[0].date).toBe(plus(today, 2)); expect(planFor(w, ctx({ runs: [run('a', 1)] })).sessions[0].date).toBe(plus(today, 1)); expect(planFor(w, ctx({ runs: [run('a', 2)] })).sessions[0].date).toBe(today); });
  it('propose de décaler si une course tombe la veille d’une séance, sans le faire seul', () => { const c = ctx(), p = planOf(guided(ASK, c), c), t = now + 864e5, r = [{ ...run('x', 0), at: t }], a = review(p, r, t)!; expect(a.why).toBe('rhythm'); const q = apply(p, { type: 'advice', advice: a }, t); expect(q.sessions.filter((s) => s.date > iso(t))[0].date).toBe(plus(iso(t), 2)); });
});

describe('cas 8 : ne jamais confirmer une règle que le programme n’applique pas', () => {
  const lying = { reply: 'C’est noté : un jour de course, un jour de repos. Ton programme a 7 séances par semaine.', facts: {}, action: { type: 'none' }, chips: [] };
  it('même si l’IA dit « c’est noté » sans rien transmettre, la consigne est appliquée et vérifiée', () => {
    const c = ctx(), r = check(lying, c, ASK)!; strict(planOf(r, c)); expect(r.facts!.alternate).toBe(true); expect(r.text).not.toMatch(/7 séances/); expect(r.text).toContain('Vérifié sur tout le calendrier'); expect(r.ai).toBeUndefined();
  });
  it('si la phrase n’a pas été comprise, la confirmation de l’IA est remplacée par une question', () => { const r = check(lying, ctx(), 'fais comme on a dit')!; expect(r.text).toBe(fr.coach.rules.unsure); expect(r.card).toBeUndefined(); for (const s of fr.coach.rules.unsureChips) expect(askedIn(s)).toBeTruthy(); });
  it('si on parle de repos et que le calendrier garde des jours consécutifs, demande au lieu de proposer', () => { const go = { ...lying, action: { type: 'plan' } }; const r = check({ ...go, reply: 'D’accord, je prévois du repos comme tu veux.' }, ctx(), 'je veux plus de repos entre')!; expect(r.card).toBeUndefined(); expect(r.text).toBe(fr.coach.rules.unsure); expect(check({ ...go, reply: 'Voici ton programme.' }, ctx({ facts: { ...facts, days: [2, 4, 0] } }), 'vas-y')!.card?.type).toBe('plan'); });
  it('répond à une simple question sans imposer un programme', () => { const x = check({ reply: 'Oui, quelques minutes de mouvements doux.', action: { type: 'plan' } }, ctx(), 'Est-ce que je dois m’étirer après ?')!; expect(x.card).toBeUndefined(); expect(x.text).toContain('mouvements doux'); });
  it('n’affiche jamais un nombre de séances inventé par l’IA', () => {
    for (const type of ['plan', 'none']) for (const words of ['mets-moi moins de séances', '7 séances c’est trop, laisse-moi respirer', 'd’accord']) { const r = check({ ...lying, reply: 'C’est noté. On passe à 5 séances cette semaine.', action: { type } }, ctx(), words)!; expect(r.text, words).not.toContain('5 séances'); }
    expect(guided('7 séances c’est trop', ctx()).text).toBe(fr.coach.rules.unsure);
  });
  it('laisse l’IA parler du rythme quand il est vraiment en place', () => { const c = ctx({ facts: { ...facts, alternate: true } }); expect(check({ ...lying, reply: 'C’est noté, on garde un jour sur deux.' }, c, 'merci')!.ai).toBe(true); });
  it('annonce chaque règle seulement si le calendrier la suit', () => {
    for (const say of [ASK, '3 séances par semaine', 'pas le lundi', 'sans fractionné', '40 min maximum', '3 fois par semaine, jamais le dimanche']) { const c = ctx(), r = guided(say, c), p = planOf(r, c); expect(breaks(p, true), say).toEqual([]); expect(r.text).toContain('C’est enregistré'); }
  });
  it('signale deux consignes incompatibles, propose une issue, et chaque réponse débloque', () => {
    for (const [f, say] of [[{ days: [2, 4, 0] }, ASK], [{ perWeek: 5 }, ASK], [{ days: [1, 3] }, '5 séances par semaine'], [{ level: 'new' }, '6 séances par semaine'], [{ off: [1] }, 'un jour sur deux']] as [Facts, string][]) {
      const c = ctx({ facts: { ...facts, ...f } }), r = guided(say, c); expect(r.card, say).toBeUndefined(); expect(r.text).toMatch(/Que préfères-tu/); expect(r.text).not.toContain('enregistré');
      for (const chip of r.chips!) { const d = { ...c, facts: { ...c.facts, ...r.facts } }, x = guided(chip, d); if (x.ask) continue; const p = planOf(x, d); expect(breaks(p, true), chip).toEqual([]); expect(clash({ ...d, facts: { ...d.facts, ...x.facts } })).toBeNull(); }
    }
  });
});

describe('programme déjà enregistré', () => {
  const said = (text: string): Message => ({ id: text, at: now, from: 'me', text }), old = [said('Premier 5 km'), said(ASK)];
  it('retrouve la consigne dans la discussion et propose une version corrigée, sans rien remplacer', () => {
    const bad = change(wrongPlan(), wrongPlan().sessions[0].id, { manual: true }), before = JSON.stringify(bad), f = recall(old, facts), c = ctx({ facts: f, plan: bad }), r = bring(c, old)!;
    expect(f.alternate).toBe(true); expect(r.text).toContain('ne respecte pas'); const fixed = planOf(r, c); strict(fixed); expect(fixed.goal).toBe('5k'); expect(fixed.level).toBe(bad.level); expect(JSON.stringify(bad)).toBe(before);
    const after = adopt(bad, fixed); expect(after.sessions.filter(isDone).length).toBe(1); expect(breaks(after)).toEqual([]);
    expect(bring({ ...c, plan: after }, old)).toBeNull(); // once accepted, nothing more to say
    const shown: Message[] = [...old, { id: 'p', at: now, from: 'coach', text: r.text, card: { ...r.card!, state: 'no' } as Message['card'] }]; expect(bring(c, shown)?.card?.type).not.toBe('plan'); // refused once: not asked again
  });
  it('ne touche pas un programme conforme ni un coureur qui n’a rien demandé', () => { const p = wrongPlan(); expect(bring(ctx({ plan: p }), [said('Premier 5 km')])).toBeNull(); });
});

describe('comprendre les consignes', () => {
  it('reconnaît l’alternance dite de bien des façons', () => {
    for (const s of [ASK, 'je voudrais me reposer le lendemain de chaque sortie', 'du repos après chaque séance', 'je ne veux jamais courir deux jours de suite', 'après chaque course je veux un jour de repos', 'une journée de course puis une journée de repos', 'un jour sur deux', '1 jour sur 2 stp', 'Un jour de course, un jour de repos', 'un jour je cours, un jour je me repose', 'je veux courir tous les deux jours', 'une journée... non : un jour course un jour repos', 'je veux un jour de repos entre chaque séance', 'un jour de repos et un jour de course', 'il faut alterner course et repos']) expect(askedIn(s)?.alternate, s).toBe(true);
    setLang('en', false); for (const s of ['every other day please', 'one day running, one day rest', 'I want a rest day between each run', 'one day on, one day off', 'I want a day of running then a day of rest']) expect(askedIn(s)?.alternate, s).toBe(true);
  });
  it('ne l’invente pas', () => { for (const s of ['je suis fatigué, un jour de repos ?', 'je me repose aujourd’hui', 'Quelle séance dois-je faire aujourd’hui ?', 'je cours 3 fois par semaine en ce moment', 'c’est bien de courir un jour sur deux ?', 'mardi, jeudi et dimanche', 'Je n’ai pas pu faire ma séance hier', 'merci', '30 min', 'pas dispo lundi prochain']) expect(askedIn(s), s).toBeNull(); expect(askedIn('je ne veux plus un jour sur deux')?.alternate).toBe(false); });
  it('lit nombre, jours refusés, intensité et durée', () => {
    expect(askedIn('trois sorties par semaine')).toEqual({ perWeek: 3 }); expect(askedIn('je veux 4 séances par semaine de 30 minutes maximum')).toEqual({ perWeek: 4, max: 30 }); expect(askedIn('pas de fractionné')).toEqual({ soft: true }); expect(askedIn('je préfère les sorties tranquilles')).toEqual({ soft: true });
    expect(askedIn('je ne peux pas le lundi et le mercredi')).toEqual({ off: [1, 3] }); expect(askedIn('tous les jours sauf le dimanche')).toEqual({ off: [0], days: [0, 1, 2, 3, 4, 5, 6] }); expect(askedIn('pas plus d’1h15')).toEqual({ max: 75 });
    setLang('en', false); expect(askedIn('3 times a week, never on Mondays')).toEqual({ perWeek: 3, off: [1] }); expect(askedIn('no intervals')).toEqual({ soft: true });
  });
  it('répartit les séances demandées et respecte les jours refusés', () => {
    const c = ctx({ facts: { ...facts, off: [1] } }), p = planOf(guided('3 séances par semaine', c), c); expect(rhythm(p)).toEqual([3, 3]); expect(p.sessions.some((s) => dateOf(s.date).getDay() === 1)).toBe(false); expect(Math.min(...gaps(p))).toBeGreaterThan(1);
    const q = postpone(p, today, 3); expect(breaks(q)).toEqual([]);
  });
  it('n’oublie pas une course faite en retard', () => { const c = ctx(), p = planOf(guided(ASK, c), c), s = p.sessions[0], t = now + 864e5, r = { id: 'z', at: t, distance: 5000, duration: total(s) }, q = link(p, r, s.id); expect(review(q, [{ ...run('z', 0), at: t }], t)?.why).toBe('rhythm'); });
});
