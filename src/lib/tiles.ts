/**
 * Streets read from the vector tiles already used to draw the map (real OpenStreetMap ways, served by a fast CDN).
 * Overpass knows more (pavements, speed limits, locked gates) but is often busy; this keeps the app usable when it is.
 * Tiles carry geometry without node ids, so junctions are found again from the coordinates, on the same level only.
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { wayProfile, type OsmElement, type Tags } from './osm';
import type { Area, BBox } from './overpass';

const INDEX = 'https://tiles.openfreemap.org/planet', Z = 14, E = 4096, N = 2 ** Z, CELL = 64;
/** Tile coordinates are rounded and lightly simplified (about 0.4 m per unit): an end this close to a street is on it. */
const NEAR = 2.2;
const LITE_NO = new Set(['service', 'steps']);
type P = [number, number];
interface Way { pts: P[]; tags: Tags; level: string; flat: boolean; at: { id: number; t: number }[][] }

/** Tile vocabulary back to OSM tags. Anything unknown is left out, never guessed. */
export function tagsOf(p: Record<string, unknown>): Tags | null {
  const c = String(p.class), sub = String(p.subclass ?? '');
  const highway = c === 'minor' ? 'unclassified' : c === 'path' ? sub : ['primary', 'secondary', 'tertiary', 'service', 'track'].includes(c) ? c : '';
  if (!highway || p.indoor || p.level !== undefined) return null;
  const t: Tags = { highway };
  for (const k of ['foot', 'access', 'service', 'surface'] as const) if (p[k] !== undefined) t[k] = String(p[k]);
  if (p.brunnel) t[String(p.brunnel)] = 'yes';
  return t;
}

/** Cuts a line to its own tile, so that neighbours meet at the border without overlapping. */
function clip(line: P[]): P[][] {
  const out: P[][] = []; let cur: P[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, ax], [dx, E - ax], [-dy, ay], [dy, E - ay]]) { if (p === 0) { if (q < 0) t0 = 2; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); }
    // A street running along the right or bottom border belongs to the neighbour.
    if (t0 >= t1 || (ax === E && bx === E) || (ay === E && by === E)) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const at = (t: number): P => [Math.round(ax + dx * t), Math.round(ay + dy * t)];
    if (!cur.length || t0 > 0) { if (cur.length > 1) out.push(cur); cur = [at(t0)]; }
    cur.push(at(t1));
    if (t1 < 1) { out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

class Grid<T> {
  private m = new Map<number, T[]>();
  add(a: P, b: P, v: T) { for (let x = Math.floor((Math.min(a[0], b[0]) - 4) / CELL); x <= (Math.max(a[0], b[0]) + 4) / CELL; x++) for (let y = Math.floor((Math.min(a[1], b[1]) - 4) / CELL); y <= (Math.max(a[1], b[1]) + 4) / CELL; y++) { const k = x * 2 ** 22 + y, l = this.m.get(k); if (l) l.push(v); else this.m.set(k, [v]); } }
  near(p: P): T[] { return this.m.get(Math.floor(p[0] / CELL) * 2 ** 22 + Math.floor(p[1] / CELL)) ?? []; }
  cells() { return this.m.values(); }
}
/** Place of p on segment ab, and its distance to it. */
function onto(p: P, a: P, b: P): { t: number; d: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) };
}

export function readTiles(tiles: { x: number; y: number; data: Uint8Array }[], lite: boolean): OsmElement[] {
  const ways: Way[] = [], names = new Grid<{ a: P; b: P; name: string }>();
  for (const { x, y, data } of tiles) {
    const layers = new VectorTile(new PbfReader(data)).layers, big = (l: P[]): P[] => l.map(([u, v]) => [x * E + u, y * E + v]);
    const lines = (name: string, f: (p: Record<string, unknown>, l: P[]) => void) => {
      const layer = layers[name]; if (!layer) return;
      const k = E / layer.extent;
      for (let i = 0; i < layer.length; i++) { const q = layer.feature(i); if (q.type === 2) for (const l of q.loadGeometry()) f(q.properties, l.map((c) => [c.x * k, c.y * k])); }
    };
    lines('transportation', (p, l) => {
      const tags = tagsOf(p);
      if (!tags || !wayProfile(tags) || (lite && LITE_NO.has(tags.highway))) return;
      for (const c of clip(l)) { const pts = big(c).filter((q, i, a) => !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]); if (pts.length > 1) ways.push({ pts, tags, level: `${p.layer ?? 0}${p.brunnel ?? ''}`, flat: !p.brunnel, at: pts.slice(1).map(() => []) }); }
    });
    lines('transportation_name', (p, l) => { const name = String(p.name ?? p.ref ?? ''), b = big(l); if (name) for (let i = 1; i < b.length; i++) names.add(b[i - 1], b[i], { a: b[i - 1], b: b[i], name }); });
  }

  // One node per place and level; `up` then joins those that are the same junction.
  const xy: P[] = [], up: number[] = [], ids = new Map<string, number>();
  const node = (p: P, level: string) => { const k = `${p[0]},${p[1]},${level}`; let i = ids.get(k); if (i === undefined) { i = xy.push(p) - 1; up.push(i); ids.set(k, i); } return i; };
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const same = (a: number, b: number) => { const p = root(a), q = root(b); if (p !== q) up[q] = p; };
  const nodes = ways.map((w) => w.pts.map((p) => node(p, w.level)));
  const segs = new Grid<[number, number]>();
  ways.forEach((w, i) => { for (let s = 1; s < w.pts.length; s++) segs.add(w.pts[s - 1], w.pts[s], [i, s - 1]); });

  ways.forEach((w, i) => {
    for (const end of [0, w.pts.length - 1]) {
      const p = w.pts[end], me = nodes[i][end];
      for (const [j, s] of segs.near(p)) {
        if (j === i) continue;
        const o = ways[j], { t, d } = onto(p, o.pts[s], o.pts[s + 1]);
        if (d > NEAR) continue;
        const da = Math.hypot(p[0] - o.pts[s][0], p[1] - o.pts[s][1]), db = Math.hypot(p[0] - o.pts[s + 1][0], p[1] - o.pts[s + 1][1]);
        const v = da <= NEAR && da <= db ? s : db <= NEAR ? s + 1 : -1;
        // From one level to another only end to end, as where a bridge meets the ground: never from under it.
        if (o.level !== w.level && v !== 0 && v !== o.pts.length - 1) continue;
        if (v >= 0) same(nodes[j][v], me); else o.at[s].push({ id: me, t });
      }
    }
  });
  // Two streets on the ground that cross do meet, even when the tile dropped the shared point.
  const met = new Set<string>();
  for (const cell of segs.cells()) for (let m = 0; m < cell.length; m++) for (let n = m + 1; n < cell.length; n++) {
    const [i, s] = cell[m], [j, r] = cell[n], v = ways[i], w = ways[j];
    if (i === j || !v.flat || !w.flat || v.level !== w.level) continue;
    const [a, b, c, d] = [v.pts[s], v.pts[s + 1], w.pts[r], w.pts[r + 1]];
    const ux = b[0] - a[0], uy = b[1] - a[1], wx = d[0] - c[0], wy = d[1] - c[1], q = ux * wy - uy * wx;
    if (!q) continue;
    const t = ((c[0] - a[0]) * wy - (c[1] - a[1]) * wx) / q, z = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / q;
    if (t <= 0 || t >= 1 || z <= 0 || z >= 1) continue;
    const key = `${i},${s},${j},${r}`; if (met.has(key)) continue; met.add(key);
    const id = node([a[0] + ux * t, a[1] + uy * t], v.level);
    v.at[s].push({ id, t }); w.at[r].push({ id, t: z });
  }

  const out: OsmElement[] = [], used = new Set<number>();
  ways.forEach((w, i) => {
    const list = [root(nodes[i][0])];
    w.at.forEach((x, s) => { for (const c of x.sort((a, b) => a.t - b.t)) list.push(root(c.id)); list.push(root(nodes[i][s + 1])); });
    const clean = list.filter((n, k) => !k || n !== list[k - 1]);
    if (clean.length < 2) return;
    clean.forEach((n) => used.add(n));
    const s = Math.floor((w.pts.length - 1) / 2), a = w.pts[s], b = w.pts[s + 1], mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let name = '', best = 3;
    for (const l of names.near(mid)) {
      const { d } = onto(mid, l.a, l.b), dot = ((b[0] - a[0]) * (l.b[0] - l.a[0]) + (b[1] - a[1]) * (l.b[1] - l.a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) || 1);
      if (d < best && Math.abs(dot) > 0.94) { best = d; name = l.name; }
    }
    out.push({ type: 'way', id: i + 1, nodes: clean, tags: name ? { ...w.tags, name } : w.tags });
  });
  for (const n of used) out.push({ type: 'node', id: n, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * xy[n][1]) / (N * E)))) * 180) / Math.PI, lon: (xy[n][0] / (N * E)) * 360 - 180 });
  return out;
}

export async function fetchTiles(bbox: BBox, lite: boolean, signal: AbortSignal): Promise<Area> {
  const get = async (url: string) => { for (let n = 0; ; n++) try { const r = await fetch(url, { signal }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; } catch (e) { if (n || signal.aborted) throw e; } };
  const url: string = (await (await get(INDEX)).json()).tiles[0];
  const X = (lon: number) => Math.floor(((lon + 180) / 360) * N), Y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N);
  const want: { x: number; y: number }[] = [];
  for (let x = X(bbox.w); x <= X(bbox.e); x++) for (let y = Y(bbox.n); y <= Y(bbox.s); y++) want.push({ x, y });
  const tiles: { x: number; y: number; data: Uint8Array }[] = [];
  const pull = async () => { for (let q = want.pop(); q; q = want.pop()) tiles.push({ ...q, data: new Uint8Array(await (await get(url.replace('{z}', String(Z)).replace('{x}', String(q.x)).replace('{y}', String(q.y)))).arrayBuffer()) }); };
  await Promise.all(Array.from({ length: 6 }, pull));
  const elements = readTiles(tiles, lite);
  if (!elements.length) throw new Error('no street in tiles');
  // Dated so that it is kept, yet asked again from Overpass after a day (streets normally last 45).
  return { bbox, lite, elements, at: Date.now() - 44 * 864e5 };
}
