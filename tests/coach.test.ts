import { describe, expect, it } from 'vitest';
import { accept, between, change, dateOf, demanding, GOALS, isHard, iso, link, makePlan, metresOf, open, plus, postpone, review, slots, spaced, stepAt, steps, total, wiser, type Goal, type Level } from '../src/lib/coach';
import { badges, broken, buckets, challenges, compare, remark } from '../src/lib/insight';

const now = new Date('2026-12-24T09:00').getTime(), D = 864e5;
const run = (id: string, days: number, km: number, pace = 330, extra = {}) => ({ id, at: now - days * D, distance: km * 1000, duration: km * pace, estimated: 0, route: { id: `r-${id}` }, splits: Array.from({ length: Math.floor(km) }, () => ({ metres: 1000, seconds: pace })), track: [{ via: 'start', paused: 0, pts: Array.from({ length: Math.round(km * 100) + 1 }, (_, i) => [0, 0, i * 10 * (pace / 1000), i * 10]) }], ...extra }) as never as Parameters<typeof compare>[0];
const every = (f: (goal: Goal, level: Level, days: number[], max: number, long: number) => void) => { for (const g of GOALS) for (const l of ['new', 'some', 'steady'] as Level[]) for (const d of [[1, 4], [2, 4, 0], [1, 2, 3, 4, 5], [6, 0], [1, 3, 5, 6]]) for (const m of [30, 60, 120, 180]) for (const h of [0, 25, 70]) f(g, l, d, m, h); };
const plan = (goal: Goal, level: Level, days = [2, 4, 0], max = 120, soft = false, runs: ReturnType<typeof run>[] = []) => makePlan({ goal, level, days, max, soft }, runs, now, 480);

describe('programme du coach', () => {
  it('ne dépasse jamais 10 % de plus que la plus longue sortie, ni le temps disponible', () => every((g, l, d, m, h) => {
    const p = makePlan({ goal: g, level: l, days: d, max: m, soft: false }, h ? [run('h', 3, h / 5.5)] : [], now, 480);
    expect(p.sessions.length).toBeGreaterThan(5);
    let top = Infinity;
    for (const s of p.sessions) {
      expect(d).toContain(dateOf(s.date).getDay());
      if (s.kind === 'goal') continue;
      expect(total(s), `${g} ${l} ${m}`).toBeLessThanOrEqual(m * 60);
      expect(s.on).toBeGreaterThan(0);
      if (s.kind === 'long') { if (top !== Infinity) expect(total(s)).toBeLessThanOrEqual(top * 1.1 + 1); top = top === Infinity ? total(s) : Math.max(top, total(s)); }
    }
  }));
  it('garde le dur sous un cinquième de la semaine, sans deux séances exigeantes de suite', () => every((g, l, d, m) => {
    const p = plan(g, l, d, m);
    for (let w = 0; w <= p.sessions.at(-1)!.week; w++) { const s = p.sessions.filter((x) => x.week === w && x.kind !== 'goal'), hard = s.filter(isHard); expect(hard.length).toBeLessThanOrEqual(1); expect(hard.reduce((a, x) => a + x.n * x.on, 0)).toBeLessThanOrEqual(s.reduce((a, x) => a + total(x), 0) * 0.23); }
    const list = p.sessions.filter(demanding); for (let i = 1; i < list.length; i++) expect(between(list[i - 1].date, list[i].date)).toBeGreaterThan(1);
  }));
  it('laisse un jour de repos aux débutants et n’a rien de dur pour eux', () => {
    expect(spaced([1, 2, 3, 4, 5]).length).toBe(3); expect(spaced([6, 0]).length).toBe(1);
    for (const g of GOALS) { const p = plan(g, 'new', [1, 2, 3, 5, 6]); expect(p.sessions.some(isHard)).toBe(false); for (let i = 1; i < p.sessions.length; i++) expect(between(p.sessions[i - 1].date, p.sessions[i].date)).toBeGreaterThan(1); }
  });
  it('conseille un objectif plus accessible', () => { expect(wiser('marathon', 'new')).toBe('5k'); expect(wiser('marathon', 'some')).toBe('half'); expect(wiser('10k', 'some')).toBeNull(); });
  it('se fie aux courses réelles plutôt qu’au niveau déclaré', () => { const f = plan('10k', 'steady', [2, 4, 0], 120, false, [run('a', 4, 4)]).sessions.find((s) => s.kind === 'long')!; expect(total(f)).toBeLessThanOrEqual(24 * 60); });
  it('dit quand le temps disponible ne suffit pas', () => { expect(plan('half', 'steady', [2, 4, 0], 60).short).toBe(true); expect(plan('half', 'steady', [2, 4, 0], 180).short).toBe(false); });
  it('termine par l’objectif', () => { for (const [g, m] of [['5k', 5000], ['10k', 10000], ['half', 21097], ['marathon', 42195]] as const) expect(plan(g, 'steady', [2, 4, 0], 180).sessions.at(-1)!.metres).toBe(m); });
  it('découpe la séance sans perdre une seconde', () => { for (const s of plan('speed', 'steady').sessions) { const l = steps(s); expect(l.reduce((a, x) => a + x.seconds, 0)).toBe(total(s)); expect(stepAt(l, 0)!.i).toBe(0); expect(stepAt(l, total(s))).toBeNull(); expect(metresOf(s, 480)).toBeGreaterThan(900); } });
});

describe('adaptation', () => {
  const p = plan('10k', 'some'), at = (d: string) => dateOf(d).getTime() + 12 * 36e5, len = (q: typeof p, a: string, b: string) => q.sessions.filter((s) => s.date >= a && s.date < b && open(s)).reduce((x, s) => x + total(s), 0);
  it('ne propose rien quand tout va bien', () => { let q = p; for (const s of p.sessions.slice(0, 5)) q = change(q, s.id, { manual: true, feel: 'good' }); expect(review(q, [], at(p.sessions[4].date))).toBeNull(); });
  it('n’augmente jamais la charge, quel que soit le conseil accepté', () => {
    for (const feels of [['hard', 'hard', 'hard'], ['good', 'pain'], ['easy', 'easy', 'easy']] as const) {
      let q = p; feels.forEach((feel, i) => { q = change(q, p.sessions[i].id, { manual: true, feel }); });
      const t = at(p.sessions[feels.length - 1].date), day = iso(t), a = review(q, [], t);
      if (feels[0] === 'easy') { expect(a).toBeNull(); continue; }
      const r = accept(q, a!, t);
      expect(len(r, day, plus(day, 7))).toBeLessThan(len(q, day, plus(day, 7)));
      expect(r.sessions.length).toBe(q.sessions.length); expect(review(r, [], t)?.key).not.toBe(a!.key);
    }
  });
  it('décale après des séances manquées, sans rattrapage', () => {
    const t = at(plus(p.sessions[2].date, 1)), a = review(p, [], t)!; expect(a.why).toBe('missed');
    const r = accept(p, a, t); expect(r.sessions[0].date >= iso(t)).toBe(true); expect(new Set(r.sessions.map((s) => s.date)).size).toBe(r.sessions.length);
  });
  it('reprend en douceur après deux semaines d’arrêt', () => { const t = at(plus(p.sessions[0].date, 20)), a = review(p, [], t)!; expect(a.why).toBe('away'); const r = accept(p, a, t), next = r.sessions.filter((s) => open(s) && s.date >= iso(t)); expect(next.length).toBe(p.sessions.length); expect(next.slice(0, 3).some((s) => s.light)).toBe(true); });
  it('rattache la course du jour à la séance, et pas un simple trottinement', () => {
    const s = p.sessions[0], r = { id: 'z', at: at(s.date), distance: 4000, duration: total(s) };
    expect(link(p, r).sessions[0].run).toBe('z'); expect(link(p, { ...r, duration: 200 }).sessions[0].run).toBeUndefined();
  });
  it('déplace sans doubler un jour, et décale une semaine d’absence', () => { const s = p.sessions[1]; for (const x of slots(p, s, p.sessions[0].date)) expect(p.sessions.some((o) => o.id !== s.id && o.date === x.date)).toBe(false); expect(postpone(p, p.sessions[0].date).sessions[0].date).toBe(plus(p.sessions[0].date, 7)); });
});

describe('résumé et progression', () => {
  it('compare au même parcours, sinon à une distance proche', () => {
    const old = [run('a', 9, 5, 340), run('b', 5, 5.2, 330), run('c', 3, 10, 400)], c = compare(run('n', 0, 5, 320), old)!;
    expect(c.same).toBe(false); expect(c.count).toBe(2); expect(c.gap).toBeCloseTo(-15); expect(compare(run('n', 0, 5, 320, { route: { id: 'r-a' } }), old)!.count).toBe(1);
    expect(compare(run('n', 0, 5, 320, { estimated: 900 }), old)).toBeNull();
  });
  it('ne félicite que si un chiffre le prouve', () => {
    const spans = [1000, 5000], old = [run('a', 9, 5, 300), run('b', 5, 5, 300)];
    expect(remark(run('n', 0, 5, 300), [], spans)).toBe('first'); expect(remark(run('n', 0, 5, 290), old, spans)).toBe('record'); expect(remark(run('n', 0, 6, 320), old, spans)).toBe('farthest');
    expect(remark(run('n', 0, 5, 340), old, spans)).toBe('even'); expect(remark(run('n', 0, 5, 340, { splits: [300, 380, 340, 330, 350].map((seconds) => ({ metres: 1000, seconds })) }), old, spans)).toBeNull();
    expect(broken(run('n', 0, 5, 290), old, spans).spans.map((s) => Math.round(s.gain!))).toEqual([10, 50]);
  });
  it('range chaque course dans une seule tranche', () => { const all = [0, 1, 6, 8, 29, 31, 80, 200, 340].map((d, i) => run(String(i), d, 5)); for (const [r, n, size] of [['7d', 3, 7], ['30d', 5, 30], ['3m', 7, 13], ['12m', 9, 12]] as const) { const b = buckets(all, r, now); expect(b.now.length).toBe(size); expect(b.now.reduce((s, x) => s + x.runs, 0), r).toBe(n); } });
  it('date les badges au jour où ils sont gagnés', () => { const b = Object.fromEntries(badges([run('a', 21, 5), run('b', 14, 3), run('c', 7, 3), run('d', 0, 3)]).map((x) => [x.id, x])); expect(b.km5.at).toBe(now - 21 * D); expect(b.km10.at).toBeNull(); expect(b.weeks4.at).toBe(now); expect(b.total100.have).toBe(14000); expect(challenges([run('a', 2, 5)], now)[0].have).toBe(1); });
});
