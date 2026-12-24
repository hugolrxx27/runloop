import { dist } from '../src/lib/geo';
import type { Loop } from '../src/lib/loops';
import type { OsmElement, OsmNode, OsmWay } from '../src/lib/osm';

const FORBIDDEN = /^(motorway|motorway_link|trunk|trunk_link|construction|proposed|raceway|corridor)$/;
const k = (a: number, b: number) => `${a.toFixed(7)},${b.toFixed(7)}`;

/**
 * Independent referee: knows nothing about the engine's graph. It re-derives everything from the
 * raw OSM elements, so an engine bug cannot hide itself.
 */
export class Referee {
  private segs = new Map<string, OsmWay>();
  private at = new Map<string, string[]>();
  constructor(elements: OsmElement[]) {
    const n = new Map<number, OsmNode>();
    for (const e of elements) if (e.type === 'node') n.set(e.id, e);
    for (const w of elements) if (w.type === 'way') {
      const t = w.tags ?? {}, foot = ['yes', 'designated', 'permissive', 'official'].includes(t.foot);
      if (FORBIDDEN.test(t.highway) || t.foot === 'no' || t.foot === 'private') continue;
      if (!foot && (t.access === 'private' || t.access === 'no')) continue;
      for (let i = 1; i < w.nodes.length; i++) {
        const a = n.get(w.nodes[i - 1]), b = n.get(w.nodes[i]);
        if (!a || !b) continue;
        const ka = k(a.lat, a.lon), kb = k(b.lat, b.lon);
        this.segs.set(ka + '|' + kb, w); this.segs.set(kb + '|' + ka, w);
        this.at.set(ka, [...(this.at.get(ka) ?? []), kb]);
        this.at.set(kb, [...(this.at.get(kb) ?? []), ka]);
      }
    }
  }
  check(loop: Loop) {
    const L = loop.line, keys = L.map((p) => k(p[0], p[1]));
    let length = 0, invented = 0, where = '', twice = 0, uturns = 0;
    const seen = new Set<string>();
    for (let i = 1; i < L.length; i++) {
      const d = dist(L[i - 1][0], L[i - 1][1], L[i][0], L[i][1]);
      length += d;
      if (!this.segs.has(keys[i - 1] + '|' + keys[i])) {
        // Only the start and the turning point of an aller-retour may lie inside an OSM segment:
        // that point must then sit exactly on a segment leaving the other end.
        const end = !this.at.has(keys[i]) ? i : !this.at.has(keys[i - 1]) ? i - 1 : -1;
        const other = end === i ? i - 1 : i;
        const onSeg = end >= 0 && (this.at.get(keys[other]) ?? []).some((q) => {
          const [a, b] = q.split(',').map(Number);
          const S = L[end], O = L[other];
          return Math.abs(dist(a, b, S[0], S[1]) + d - dist(a, b, O[0], O[1])) < 0.05;
        });
        if (!onSeg) { invented += d; where = `${i}/${L.length} ${keys[i - 1]} ${keys[i]}`; }
      }
      const u = [keys[i - 1], keys[i]].sort().join('|');
      if (seen.has(u)) twice += d;
      seen.add(u);
      if (i > 1 && keys[i] === keys[i - 2]) uturns++;
    }
    const first = L[0], last = L[L.length - 1];
    return { length, invented, where, twice, uturns, closed: first[0] === last[0] && first[1] === last[1] };
  }
}
