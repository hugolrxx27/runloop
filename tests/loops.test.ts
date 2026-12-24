import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Engine } from '../src/lib/engine';
import { footprint, overlap } from '../src/lib/signature';
import type { OsmElement } from '../src/lib/osm';
import { Referee } from './check';

const load = (f: string): OsmElement[] => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${f}.json.gz`, import.meta.url))).toString()).elements;
const engine = (elements: OsmElement[]) =>
  new Engine({ load: async () => [], save: async () => {} }, async (bbox, lite) => ({ bbox, lite, elements, at: Date.now() }), 2500);

const cases: [string, number, number, number[]][] = [
  ['utrecht', 52.0907, 5.1214, [2, 3, 4.5, 5, 7]],
  ['utrecht', 52.0842, 5.1322, [3, 5]],
  ['krems', 48.41, 15.61, [2, 5, 8, 10]],
];
for (const [city, lat, lon, kms] of cases) describe(`${city} ${lat},${lon} (données OSM réelles)`, () => {
  const data = load(city), ref = new Referee(data), en = engine(data);
  for (const km of kms) it(`${km} km`, async () => {
    const { loops } = await en.run({ start: { lat, lon }, target: km * 1000, avoid: [], seed: 3 }, () => {});
    expect(loops.length).toBeGreaterThanOrEqual(2);
    for (const l of loops) {
      const c = ref.check(l);
      expect(c.closed).toBe(true);
      expect(c.invented).toBe(0);
      expect(Math.abs(c.length - l.distance)).toBeLessThan(1);
      expect(Math.abs(c.length / (km * 1000) - 1)).toBeLessThanOrEqual(0.01);
      expect(c.twice / c.length).toBeLessThan(0.03);
      expect(c.uturns).toBe(0);
    }
    for (let i = 0; i < loops.length; i++) for (let j = 0; j < i; j++) {
      expect(overlap(loops[i].line, footprint(loops[j].line))).toBeLessThan(0.62);
    }
  });
});

it('évite les boucles déjà proposées', async () => {
  const en = engine(load('utrecht')), req = { start: { lat: 52.0907, lon: 5.1214 }, target: 5000, seed: 1 };
  const first = await en.run({ ...req, avoid: [] }, () => {});
  const seen = first.loops.map((l) => l.line);
  const again = await en.run({ ...req, avoid: seen, seed: 2 }, () => {});
  for (const s of seen) expect(overlap(again.loops[0].line, footprint(s))).toBeLessThan(0.5);
});

it('départ dans une impasse : seule l’impasse est refaite', async () => {
  // Square block of 4 × 500 m with a 100 m dead end.
  const n = (id: number, x: number, y: number): OsmElement => ({ type: 'node', id, lat: y / 111195, lon: x / 111195 });
  const w = (id: number, nodes: number[]): OsmElement => ({ type: 'way', id, nodes, tags: { highway: 'residential', name: `Rue ${id}` } });
  const els = [n(1, 0, 0), n(2, 500, 0), n(3, 500, 500), n(4, 0, 500), n(5, -100, 0), w(1, [1, 2]), w(2, [2, 3]), w(3, [3, 4]), w(4, [4, 1]), w(5, [1, 5])];
  const { loops } = await engine(els).run({ start: { lat: 0, lon: -90 / 111195 }, target: 2200, avoid: [], seed: 1 }, () => {});
  expect(loops[0].stem).toBeCloseTo(90, 0);
  expect(loops[0].distance).toBeGreaterThan(2150);
  expect(new Referee(els).check(loops[0]).twice).toBeCloseTo(90, 0);
});

it('sans aucune boucle possible : aller-retour annoncé comme tel', async () => {
  const n = (id: number, x: number): OsmElement => ({ type: 'node', id, lat: 0, lon: x / 111195 });
  const els: OsmElement[] = [n(1, 0), n(2, 1500), n(3, 4000), { type: 'way', id: 1, nodes: [1, 2, 3], tags: { highway: 'track' } }];
  const { loops } = await engine(els).run({ start: { lat: 0, lon: 0 }, target: 2000, avoid: [], seed: 1 }, () => {});
  expect(loops[0].kind).toBe('aller-retour');
  expect(loops[0].distance).toBeCloseTo(2000, 0);
});

it('signale clairement un endroit sans boucle ou sans réseau', async () => {
  await expect(engine([]).run({ start: { lat: 0, lon: 0 }, target: 5000, avoid: [], seed: 1 }, () => {})).rejects.toMatchObject({ code: 'no-loop' });
  const down = new Engine({ load: async () => [], save: async () => {} }, async () => { throw new Error('x'); });
  await expect(down.run({ start: { lat: 0, lon: 0 }, target: 5000, avoid: [], seed: 1 }, () => {})).rejects.toMatchObject({ code: 'network' });
});

it('télécharge une seule fois le quartier, même si on génère pendant la préparation', async () => {
  const elements = load('utrecht'); let n = 0;
  const en = new Engine({ load: async () => [], save: async () => {} }, async (bbox, lite) => { n++; await new Promise((r) => setTimeout(r, 50)); return { bbox, lite, elements, at: Date.now() }; }, 500);
  const start = { lat: 52.0907, lon: 5.1214 };
  en.prepare(start, 5000); await new Promise((r) => setTimeout(r, 10));
  for (const target of [3000, 5000]) await en.run({ start, target, avoid: [], seed: 1 }, () => {});
  expect(n).toBe(1);
});

it('hors ligne, réutilise les rues mémorisées même à 1,2 km de chez soi', async () => {
  const elements = load('utrecht'); let online = true;
  const en = new Engine({ load: async () => [], save: async () => {} }, async (bbox, lite) => { if (!online) throw new Error('offline'); return { bbox, lite, elements, at: Date.now() }; }, 500);
  await en.run({ start: { lat: 52.0907, lon: 5.1214 }, target: 5000, avoid: [], seed: 1 }, () => {});
  online = false;
  const { loops } = await en.run({ start: { lat: 52.0907, lon: 5.1390 }, target: 5000, avoid: [], seed: 1 }, () => {});
  expect(Math.abs(loops[0].error)).toBeLessThanOrEqual(0.01);
});
