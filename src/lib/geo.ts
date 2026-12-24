export interface LatLon { lat: number; lon: number }
const R = 6371008.8;
const rad = Math.PI / 180;

export function dist(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const s1 = Math.sin(((bLat - aLat) * rad) / 2);
  const s2 = Math.sin(((bLon - aLon) * rad) / 2);
  const h = s1 * s1 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(line: [number, number][]): number {
  let d = 0;
  for (let i = 1; i < line.length; i++) d += dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]);
  return d;
}

/** Local metric projection, accurate at the scale of a run. */
export class Projection {
  readonly kx: number;
  readonly ky = R * rad;
  constructor(readonly lat0: number, readonly lon0: number) {
    this.kx = R * rad * Math.cos(lat0 * rad);
  }
  x(lon: number) { return (lon - this.lon0) * this.kx; }
  y(lat: number) { return (lat - this.lat0) * this.ky; }
  lat(y: number) { return this.lat0 + y / this.ky; }
  lon(x: number) { return this.lon0 + x / this.kx; }
}

/** Closest point on segment AB to P; t in [0,1]. */
export function project(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const x = ax + t * dx, y = ay + t * dy;
  return { t, x, y, d: Math.hypot(px - x, py - y) };
}
