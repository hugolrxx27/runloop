import type { LatLon } from './geo';
import type { OsmElement } from './osm';
import { fetchTiles } from './tiles';

export interface BBox { s: number; w: number; n: number; e: number }
export interface Area { bbox: BBox; lite: boolean; elements: OsmElement[]; at: number }

/** Public, free, keyless Overpass instances. They often refuse work for a few seconds when busy. */
export const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const HEDGE_MS = 6000, TIMEOUT_MS = 45000;
/** Head start of Overpass, which knows more, over the map tiles, which always answer fast. */
const SPARE_MS = 3000;
/** Pauses between tries on one server: patient enough to get through a busy spell, without hammering it. */
const BACKOFF_MS = [1500, 3000, 6000, 10000, 15000];

/** How far a loop of this length can reach. Loops are round-ish, so ~0.28 × distance is ample. */
export const radiusFor = (metres: number) => Math.max(700, Math.min(metres * 0.28, 1500 + metres * 0.12) + 150);
/** Above this, pavements and service ways are skipped to keep the download small on a phone. */
export const isLite = (metres: number) => metres > 11000;

export function bboxAround(c: LatLon, r: number): BBox {
  const dy = r / 111195, dx = dy / Math.cos((c.lat * Math.PI) / 180);
  return { s: c.lat - dy, n: c.lat + dy, w: c.lon - dx, e: c.lon + dx };
}
export const contains = (o: BBox, i: BBox) => o.s <= i.s && o.w <= i.w && o.n >= i.n && o.e >= i.e;

export function query(b: BBox, lite: boolean): string {
  const no = 'motorway|motorway_link|trunk|trunk_link|construction|proposed|raceway|bus_guideway|busway|corridor|elevator|platform|abandoned|razed|rest_area|services' + (lite ? '|service|steps' : '');
  const box = [b.s, b.w, b.n, b.e].map((v) => v.toFixed(5)).join(',');
  return `[out:json][timeout:45];way["highway"]["highway"!~"^(${no})$"]["area"!="yes"]${lite ? '["footway"!~"^(sidewalk|traffic_island)$"]' : ''}(${box});out body qt;>;out body qt;`;
}

export class NetError extends Error {}

async function ask(url: string, q: string, signal: AbortSignal): Promise<OsmElement[]> {
  const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const j = await r.json();
  // Overpass reports a server-side timeout as a 200 with a remark and partial data.
  if (!Array.isArray(j.elements) || /error|timed out/i.test(j.remark ?? '')) throw new Error(`${url} ${j.remark}`);
  return j.elements;
}

/** First good answer wins. The next server joins in when the previous ones are slow or refuse. */
export function fetchArea(bbox: BBox, lite: boolean, servers = SERVERS, hedge = HEDGE_MS, backoff = BACKOFF_MS, spare = fetchTiles, wait = SPARE_MS): Promise<Area> {
  // No point in retrying without a connection: let the caller use its saved streets at once.
  if (globalThis.navigator?.onLine === false) return Promise.reject(new NetError('offline'));
  const q = query(bbox, lite);
  return new Promise((resolve, reject) => {
    const all = new AbortController();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let joined = 0, alive = servers.length + 1, over = false, called = false;
    const later = (f: () => void, ms: number) => { const t = setTimeout(() => { timers.delete(t); if (!over) f(); }, ms); timers.add(t); };
    const finish = (r: Area | Error) => {
      if (over) return;
      over = true; timers.forEach(clearTimeout); all.abort();
      if (r instanceof Error) reject(r); else resolve(r);
    };
    const lost = () => { alive--; if (alive === 1 && !called) call(); else if (!alive) finish(new NetError('unreachable')); };
    const call = () => { if (called) return; called = true; spare(bbox, lite, all.signal).then(finish, lost); };
    const attempt = (url: string, n: number) => {
      ask(url, q, all.signal).then(
        (elements) => finish({ bbox, lite, elements, at: Date.now() }),
        () => {
          if (over) return;
          if (n === 0) join();
          if (n < backoff.length) later(() => attempt(url, n + 1), backoff[n]);
          else lost();
        },
      );
    };
    const join = () => {
      if (over || joined >= servers.length) return;
      const mine = ++joined;
      attempt(servers[mine - 1], 0);
      later(() => { if (joined === mine) join(); }, hedge);
    };
    later(() => finish(new NetError('timeout')), TIMEOUT_MS);
    join();
    later(call, wait);
  });
}
