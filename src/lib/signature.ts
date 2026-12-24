import { dist } from './geo';

export type Line = [number, number][];
const CLAT = 0.0003; // ~33 m

/** Evenly spaced samples along a line. */
export function resample(line: Line, step: number): Line {
  if (!line.length) return [];
  const out: Line = [line[0]];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1], [c, d] = line[i];
    const l = dist(a, b, c, d);
    let p = step - carry;
    while (p <= l && l > 0) { out.push([a + ((c - a) * p) / l, b + ((d - b) * p) / l]); p += step; }
    carry = l - (p - step);
  }
  return out;
}
const key = (lat: number, lon: number, clon: number) => Math.floor(lat / CLAT) * 4_000_000 + Math.floor(lon / clon);
// one longitude cell per degree of latitude, so signatures of neighbouring runs are comparable
const clonAt = (lat: number) => CLAT / Math.max(0.05, Math.cos((Math.round(lat) * Math.PI) / 180));

/** The ground covered by a line, dilated by ~12 m so both pavements of a street count as the same place. */
export function footprint(line: Line): Set<number> {
  const s = new Set<number>();
  if (!line.length) return s;
  const clon = clonAt(line[0][0]), dy = CLAT * 0.36, dx = clon * 0.36;
  for (const [a, b] of resample(line, 10)) {
    s.add(key(a, b, clon));
    s.add(key(a + dy, b, clon)); s.add(key(a - dy, b, clon));
    s.add(key(a, b + dx, clon)); s.add(key(a, b - dx, clon));
  }
  return s;
}

/** Share of `line` running over the footprint, ignoring the unavoidable surroundings of the start. */
export function overlap(line: Line, fp: Set<number>, skipRadius = 200): number {
  if (!line.length) return 0;
  const [sa, so] = line[0], clon = clonAt(sa);
  let hit = 0, n = 0;
  for (const [a, b] of resample(line, 10)) {
    if (dist(sa, so, a, b) < skipRadius) continue;
    n++;
    if (fp.has(key(a, b, clon))) hit++;
  }
  return n ? hit / n : 0;
}
