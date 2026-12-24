import { describe, expect, it, vi } from 'vitest';
import { Navigator } from '../src/lib/nav';
import { decode, encode, toGpx, googleMapsUrl } from '../src/lib/share';
import { nodeBlocks, wayProfile } from '../src/lib/osm';
import { fetchArea } from '../src/lib/overpass';
import { tagsOf } from '../src/lib/tiles';
import { parseKm, kmLabel } from '../src/lib/format';
import { resample, type Line } from '../src/lib/signature';
import { pathLength } from '../src/lib/geo';

const m = 1 / 111195;
const square: Line = [[0, 0], [0, 500 * m], [500 * m, 500 * m], [500 * m, 0], [0, 0]];

describe('navigation', () => {
  it('suit une boucle complète avec un GPS bruité sans finir trop tôt', () => {
    const n = new Navigator(square); let r = 7, prev = 0;
    const noise = () => { r = (r * 16807) % 2147483647; return ((r / 2147483647) - 0.5) * 16 * m; };
    const pts = resample(square, 8);
    pts.forEach(([a, b], i) => {
      const s = n.update(a + noise(), b + noise());
      expect(s.along).toBeGreaterThanOrEqual(prev); prev = s.along;
      expect(s.off).toBe(false);
      if (i < pts.length * 0.95) expect(s.done).toBe(false);
    });
    n.update(0, 0);
    expect(n.done).toBe(true);
  });
  it('détecte une sortie de parcours puis le retour', () => {
    const n = new Navigator(square);
    n.update(0, 100 * m);
    for (let i = 0; i < 3; i++) n.update(-200 * m, 120 * m);
    expect(n.off).toBe(true);
    expect(n.update(0, 200 * m).off).toBe(false);
  });
});

it('exporte un GPX bien formé et fidèle', () => {
  const g = toGpx({ line: square, distance: 2000 }, 0);
  expect(g.match(/<trkpt /g)).toHaveLength(5);
  expect(g).toContain('<gpx version="1.1"');
  const pts = [...g.matchAll(/lat="([-\d.]+)" lon="([-\d.]+)"/g)].map((x) => [+x[1], +x[2]] as [number, number]);
  expect(Math.abs(pathLength(pts) - pathLength(square))).toBeLessThan(1);
});
it('encode et décode un lien de partage', () => {
  const back = decode(encode(square))!;
  back.forEach((p, i) => { expect(p[0]).toBeCloseTo(square[i][0], 4); expect(p[1]).toBeCloseTo(square[i][1], 4); });
  expect(decode('<script>')).toBeNull();
  expect(googleMapsUrl(square)).toContain('travelmode=walking');
});
it('exclut les voies privées, interdites et dangereuses', () => {
  for (const t of [{ highway: 'motorway' }, { highway: 'trunk' }, { highway: 'residential', access: 'private' }, { highway: 'path', foot: 'no' }, { highway: 'cycleway' }, { highway: 'service', service: 'driveway' }, { highway: 'construction' }, { highway: 'primary', motorroad: 'yes' }])
    expect(wayProfile(t as any)).toBeNull();
  expect(wayProfile({ highway: 'track', access: 'private', foot: 'yes' })).not.toBeNull();
  expect(wayProfile({ highway: 'primary' })!.cost).toBeGreaterThan(5 * wayProfile({ highway: 'residential' })!.cost);
  expect(nodeBlocks({ barrier: 'gate', access: 'private' })).toBe(true);
  expect(nodeBlocks({ barrier: 'gate' })).toBe(false);
});
it('bascule sur un serveur de secours', async () => {
  const old = globalThis.fetch, calls: string[] = [];
  globalThis.fetch = (async (u: string) => { calls.push(u); return u === 'a' ? new Response('busy', { status: 429 }) : u === 'b' ? Response.json({ elements: [], remark: 'runtime error: Query timed out' }) : Response.json({ elements: [] }); }) as any;
  try {
    const box = { s: 0, w: 0, n: 1, e: 1 };
    expect((await fetchArea(box, false, ['a', 'b', 'c'], 5000, [5, 5])).elements).toEqual([]);
    expect(calls.slice(0, 3)).toEqual(['a', 'b', 'c']);
    // busy once, then fine: the same server must be tried again
    let n = 0;
    globalThis.fetch = (async () => (n++ ? Response.json({ elements: [] }) : new Response('busy', { status: 504 }))) as any;
    expect((await fetchArea(box, false, ['a'], 5000, [5])).elements).toEqual([]);
    globalThis.fetch = (async () => new Response('busy', { status: 504 })) as any;
    await expect(fetchArea(box, false, ['a', 'b'], 5000, [5, 5])).rejects.toThrow();
  } finally { globalThis.fetch = old; }
});
it('lit les distances à la française', () => {
  expect(parseKm('4,5')).toBe(4.5); expect(parseKm('8 km')).toBe(8); expect(parseKm('')).toBeNull(); expect(parseKm('abc')).toBeNull();
  expect(kmLabel(5000)).toBe('5'); expect(kmLabel(4500)).toBe('4,5'); expect(kmLabel(10000)).toBe('10');
});

describe('rues de secours', () => {
  const box = { s: 0, w: 0, n: 1, e: 1 }, area = { bbox: box, lite: false, elements: [], at: 7 }, down = () => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 504 })));
  it('prend les tuiles quand les serveurs de rues sont saturés', async () => { down(); expect((await fetchArea(box, false, ['a', 'b'], 5000, [5000], async () => area, 20)).at).toBe(7); vi.unstubAllGlobals(); });
  it('les appelle sans attendre si tous les serveurs ont renoncé', async () => { down(); expect((await fetchArea(box, false, ['a'], 5000, [], async () => area, 60000)).at).toBe(7); vi.unstubAllGlobals(); });
  it('annonce l’échec quand rien ne répond', async () => { down(); await expect(fetchArea(box, false, ['a'], 5000, [], async () => { throw new Error('x'); }, 5)).rejects.toThrow(); vi.unstubAllGlobals(); });
  it('n’invente aucun droit de passage', () => {
    expect(tagsOf({ class: 'rail' })).toBeNull(); expect(tagsOf({ class: 'motorway' })).toBeNull(); expect(tagsOf({ class: 'path_construction', subclass: 'footway' })).toBeNull();
    expect(wayProfile(tagsOf({ class: 'service', access: 'no' })!)).toBeNull(); expect(wayProfile(tagsOf({ class: 'path', subclass: 'cycleway' })!)).toBeNull();
    expect(wayProfile(tagsOf({ class: 'path', subclass: 'footway', foot: 'private' })!)).toBeNull(); expect(wayProfile(tagsOf({ class: 'minor' })!)).not.toBeNull();
  });
});
