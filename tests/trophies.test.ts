import { describe, expect, it } from 'vitest';
import { challenges, closest, completed, goalsBy, LEVELS, trophies, wins, type Won } from '../src/lib/trophies';

type R = Parameters<typeof trophies>[0][number];
const at = (s: string) => new Date(s).getTime();
const run = (id: string, when: string, km: number, route = id, x: Partial<R> = {}): R => ({ id, at: at(when), distance: km * 1000, estimated: 0, completed: true, route: { id: route } as R['route'], ...x });
const get = (l: R[], w: Won[] = []) => Object.fromEntries(trophies(l, w).map((s) => [s.id, s]));
const two = (n: number) => String(n).padStart(2, '0');
/** n outings of `km`, one every `gap` days. */
const many = (n: number, km: number, gap = 2, from = '2027-01-04T18:00') => Array.from({ length: n }, (_, i) => { const d = new Date(from); d.setDate(d.getDate() + i * gap); return { ...run(`r${i}`, from, km), at: d.getTime() }; });

describe('trophées', () => {
  it('garde tous les anciens badges parmi les paliers', () => {
    expect(LEVELS.far).toEqual(expect.arrayContaining([1000, 5000, 10000, 21097])); expect(LEVELS.runs).toEqual(expect.arrayContaining([10, 50]));
    expect(LEVELS.total).toContain(100000); expect(LEVELS.loops).toContain(5); expect(LEVELS.weeks).toContain(4);
    for (const l of Object.values(LEVELS)) { expect(l).toHaveLength(5); expect([...l].sort((a, b) => a - b)).toEqual(l); }
  });
  it('ne donne rien sans course', () => { for (const s of trophies([])) { expect(s.won).toBe(0); expect(s.have).toBe(0); } expect(closest(trophies([]))).toBeNull(); });
  it('date chaque trophée du jour où il est gagné', () => {
    const f = get([run('a', '2027-03-01T10:00', 3), run('b', '2027-03-08T10:00', 5.2), run('c', '2027-03-15T10:00', 12)]).far;
    expect(f.levels.map((l) => l.run)).toEqual(['a', 'b', 'c', null, null]); expect(f.levels[1].at).toBe(at('2027-03-08T10:00'));
  });
  it('accepte 4,99 km pour 5 km, mais pas 4,9 km', () => { expect(get([run('a', '2027-03-01T10:00', 4.99)]).far.won).toBe(2); expect(get([run('a', '2027-03-01T10:00', 4.9)]).far.won).toBe(1); });
  it('ne compte jamais la distance estimée', () => { const g = get([run('a', '2027-03-01T10:00', 6, 'a', { estimated: 2000 })]); expect(g.far.won).toBe(1); expect(g.total.have).toBe(4000); });
  it('garde la meilleure série de semaines après une pause', () => { const l = [...many(4, 3, 7), run('z', '2027-06-01T10:00', 3)]; expect(get(l).weeks).toMatchObject({ won: 1, have: 4 }); });
  it('compte les boucles différentes, pas les répétitions', () => { expect(get(Array.from({ length: 6 }, (_, i) => run(`${i}`, `2027-03-${two(i + 1)}T10:00`, 3, `b${i % 2}`))).loops.have).toBe(2); });
  it('n’attribue un trophée qu’à la course qui le gagne', () => {
    const l = many(12, 6);
    expect(wins(l[8], l).trophies.map((x) => x.id)).toEqual(['total']); expect(wins(l[9], l).trophies).toContainEqual({ id: 'runs', level: 0, need: 10, next: 25 });
    expect(wins(l[0], l).trophies[0]).toMatchObject({ id: 'far', level: 1 }); expect(wins(l[10], l).trophies).toEqual([]);
  });
  it('retire le trophée si la course est supprimée', () => { const l = many(10, 3); expect(get(l).runs.won).toBe(1); expect(get(l.slice(1)).runs.won).toBe(0); expect(get([], [{ key: 'far:5000', run: 'x', at: 1 }]).goals.won).toBe(0); });
  it('désigne le trophée le plus proche', () => { expect(closest(trophies(many(9, 3)))).toMatchObject({ id: 'runs', need: 10, have: 9 }); });
});

describe('objectifs atteints', () => {
  const a = run('a', '2027-03-01T10:00', 6), b = run('b', '2027-03-03T10:00', 5), c = run('c', '2027-03-05T10:00', 5);
  it('note la course qui atteint l’objectif de la semaine, une seule fois', () => { expect(goalsBy(a, [], 10000, null)).toEqual([]); expect(goalsBy(b, [a], 10000, null)).toMatchObject([{ run: 'b' }]); expect(goalsBy(c, [a, b], 10000, null)).toEqual([]); expect(goalsBy(b, [a], 0, null)).toEqual([]); });
  it('note l’objectif personnel', () => {
    expect(goalsBy(b, [], 0, { kind: 'far', metres: 5000 })).toHaveLength(1); expect(goalsBy(b, [a], 0, { kind: 'far', metres: 5000 })).toEqual([]);
    expect(goalsBy(c, [a, b], 0, { kind: 'month', metres: 15000 })).toHaveLength(1); expect(goalsBy(c, [run('o', '2027-02-27T10:00', 9), b], 0, { kind: 'month', metres: 15000 })).toEqual([]);
  });
  it('donne le premier trophée d’objectif', () => { const w = goalsBy(b, [a], 10000, null); expect(wins(b, [a, b], w).trophies.map((x) => x.id)).toContain('goals'); });
});

describe('défis du mois', () => {
  it('garde les défis promis en 2026', () => { expect(challenges([], at('2026-12-24T10:00')).slice(0, 3)).toMatchObject([{ id: 'outings', need: 8 }, { id: 'loops', need: 3 }, { id: 'steady', need: 4 }]); });
  it('change chaque mois en 2027, sans doublon', () => {
    const sets = Array.from({ length: 12 }, (_, m) => challenges([], new Date(2027, m, 15).getTime()).map((c) => c.id));
    for (const [i, s] of sets.entries()) { expect(new Set(s).size).toBe(4); if (i) expect(s).not.toEqual(sets[i - 1]); }
    expect(new Set(sets.flat()).size).toBe(10);
  });
  it('ne bouge pas en cours de mois', () => { const l = many(40, 6); const need = (d: string, r: R[]) => challenges(r, at(d)).map((c) => `${c.id}${c.need}`); expect(need('2027-03-02T10:00', l.filter((r) => r.at < at('2027-03-02T10:00')))).toEqual(need('2027-03-30T10:00', l)); });
  it('reste raisonnable : au plus un dixième de plus que la moyenne récente, arrondi à 5 km', () => {
    for (const km of [2, 5, 10, 20]) { const l = many(45, km, 2), before = l.filter((r) => r.at < at('2027-04-01T00:00')), mean = before.reduce((s, r) => s + r.distance, 0) / 3;
      for (let m = 3; m < 5; m++) for (const c of challenges(l, new Date(2027, m, 10).getTime())) { if (c.id === 'distance') expect(c.need).toBeLessThanOrEqual(Math.max(10000, mean * 1.1 + 5000)); if (c.id === 'long') expect(c.need).toBeLessThanOrEqual(Math.max(2000, km * 1000)); if (c.id === 'outings') expect(c.need).toBeLessThanOrEqual(12); } }
  });
  it('est faisable en courant un jour sur deux', () => { for (let m = 0; m < 24; m++) for (const c of challenges([], new Date(2027, m, 15).getTime())) if (['outings', 'morning', 'weekend', 'days', 'finish', 'again'].includes(c.id)) expect(c.need).toBeLessThanOrEqual(12); });
  it('retient la course qui réussit le défi, une fois', () => {
    const l = [1, 3, 5, 7].map((d) => run(`${d}`, `2026-12-${two(d)}T10:00`, 3)), c = completed(l).filter((x) => x.id === 'loops');
    expect(c).toHaveLength(1); expect(c[0].run.id).toBe('5'); expect(wins(l[2], l).tasks.map((x) => x.id)).toContain('loops'); expect(get(l).tasks.won).toBe(1);
  });
  it('reste rapide avec mille courses', () => { const l = many(1000, 5, 1), t = performance.now(); trophies(l); expect(performance.now() - t).toBeLessThan(300); });
});
