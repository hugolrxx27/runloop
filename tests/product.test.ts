import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { colors } from '../src/design/colors';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { place, setLang, setUnit } from '../src/i18n';
import { far, kmLabel, metres, pace, parseKm, speed } from '../src/lib/format';
import { daysOf, firstDay, records, splitsBy, weekOf, weekStart, weeksOf } from '../src/lib/stats';

vi.stubGlobal('document', { documentElement: {} });
afterEach(() => { setLang('fr', false); setUnit('km', false); });
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : [`${d}/${f.name}`]));

describe('système de design', () => {
  it('ne laisse aucune couleur, taille de texte ou arrondi en dur hors des jetons', () => {
    const css = readFileSync('src/design/style.css', 'utf8');
    expect(css.match(/#[0-9a-f]{3,8}\b/gi)).toBeNull();
    expect(css.match(/border-radius:[^;}]*\dpx/g)).toBeNull();
    expect(css.match(/font(-size)?:(?!clamp)[^;}]*\dpx/g)).toBeNull();
    const known = new Set([...readFileSync('src/design/tokens.css', 'utf8').matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) expect(known, m[1]).toContain(m[1]);
  });
  it('garde la carte aux couleurs des jetons', () => {
    const css = readFileSync('src/design/tokens.css', 'utf8');
    for (const [k, v] of Object.entries(colors)) expect(css).toContain(`--${k}:${v}`);
  });
});

describe('langues et unités', () => {
  const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (k === 'places' ? [] : typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}:${typeof v}`]));
  it('traduit chaque texte, sans oubli ni texte vide', () => { expect(keys(en).sort()).toEqual(keys(fr).sort()); });
  it('traduit tous les noms de voies que donne le moteur', () => {
    const src = readFileSync('src/lib/osm.ts', 'utf8') + readFileSync('src/lib/loops.ts', 'utf8');
    const names = [...src.matchAll(/label = '([^']+)'|\? '([A-ZÀ-Ý][^']+)'|: '([A-Z][^']+)'|name: '([^']+)'|street: '([^']+)'/g)].map((m) => m.slice(1).find(Boolean)!);
    expect(names.length).toBeGreaterThan(10);
    setLang('en', false);
    for (const n of names) expect(place(n), n).not.toBe(n);
    expect(place('Rue de la Paix')).toBe('Rue de la Paix');
  });
  it('n’oublie aucun texte français dans les écrans', () => {
    for (const f of [...files('src/modules'), 'src/App.tsx']) expect(readFileSync(f, 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').match(/[éèêàçùîôÉ]\w*/g), f).toBeNull();
  });
  it('convertit en miles', () => {
    setLang('en', false); setUnit('mi', false);
    expect(far(5000)).toBe('3.11 mi'); expect(pace(300)).toBe('8:02'); expect(speed(1609.344 / 480)).toBe('7.5'); expect(metres(100)).toBe('330 ft'); expect(metres(805)).toBe('0.5 mi');
    expect(kmLabel(3 * 1609.344)).toBe('3'); expect(parseKm('6.2 mi')).toBe(6.2);
  });
});

describe('statistiques', () => {
  const at = (s: string) => new Date(s).getTime();
  it('commence la semaine le bon jour', () => {
    expect(weekStart(at('2026-12-24T10:00'), 1)).toBe(at('2026-12-21T00:00')); expect(weekStart(at('2026-12-24T10:00'), 7)).toBe(at('2026-12-20T00:00'));
    expect(weekStart(at('2026-12-27T23:00'), 1)).toBe(at('2026-12-21T00:00')); expect(weekStart(at('2026-12-21T00:00'), 1)).toBe(at('2026-12-21T00:00'));
    expect(firstDay('fr-FR')).toBe(1); expect(firstDay('en-US')).toBe(7);
  });
  it('n’additionne que les courses de la semaine', () => {
    expect(weekOf([{ at: at('2026-12-22T08:00'), distance: 5000 }, { at: at('2026-12-20T23:59'), distance: 9000 }], at('2026-12-24T10:00'), 1)).toEqual({ count: 1, metres: 5000 });
  });
  it('recalcule les temps par mile depuis le tracé, sans rien inventer', () => {
    const pts = Array.from({ length: 401 }, (_, i): [number, number, number, number] => [0, 0, i * 3, i * 10]);
    const s = splitsBy({ track: [{ via: 'start', paused: 0, pts }], distance: 4000, duration: 1200, splits: [] }, 1609.344);
    expect(s).toHaveLength(3); expect(s[0].metres).toBeCloseTo(1609.344); expect(s[0].seconds).toBeCloseTo(482.8, 0); expect(s.reduce((a, x) => a + x.seconds, 0)).toBeCloseTo(1200, 0);
  });
  it('range chaque course dans son jour et sa semaine, même au changement d’heure', () => {
    const r = [{ at: at('2026-12-21T00:00'), distance: 3000 }, { at: at('2026-12-24T23:59'), distance: 5000 }, { at: at('2026-12-20T23:59'), distance: 7000 }];
    expect(daysOf(r, at('2026-12-24T12:00'), 1)).toEqual([3000, 0, 0, 5000, 0, 0, 0]);
    expect(weeksOf(r, at('2026-12-24T12:00'), 1, 3).map((w) => w.metres)).toEqual([0, 7000, 8000]);
    expect(weeksOf(r, at('2026-10-28T12:00'), 1, 2).map((w) => new Date(w.from).getHours())).toEqual([0, 0]);
  });
  it('n’accorde un record que sur une distance mesurée d’une traite', () => {
    const run = (id: string, cuts: number, pace: number) => { const per = Math.ceil(700 / cuts); return { id, at: 1, route: {}, duration: 6300 * pace, paused: 0, distance: 6300, estimated: 0, completed: true, best: null, splits: [], track: Array.from({ length: cuts }, (_, c) => ({ via: 'start', paused: 0, pts: Array.from({ length: per }, (_, i) => [0, 0, (c * per + i) * 9 * pace, (c * per + i) * 9]) })) } as never; };
    const { over } = records([run('continue', 1, 0.36), run('coupee', 4, 0.3)], [1000, 5000, 10000]);
    expect(over[0].best).toMatchObject({ id: 'coupee' }); expect(over[0].best!.seconds).toBeCloseTo(300, 0);
    expect(over[1].best).toMatchObject({ id: 'continue' }); expect(over[1].best!.seconds).toBeCloseTo(1800, 0);
    expect(over[2].best).toBeNull();
  });
});
