import L from 'leaflet';
import { dist } from '../../lib/geo';
import type { Line } from '../../lib/signature';

export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const smooth = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);

/** A light runs the real line and draws it behind itself; each mark appears as the light reaches it. Returns what stops it, everything shown. */
export function trace(m: L.Map, paths: L.Polyline[], lines: Line[], marks: [at: number, el?: HTMLElement | null][], ms: number, delay: number) {
  const el = paths.map((p) => p.getElement() as SVGPathElement | undefined).filter((e): e is SVGPathElement => !!e), pts: [number, number, number][] = [];
  let total = 0;
  for (const line of lines) line.forEach((p, i) => { if (i) total += dist(...line[i - 1], ...p); pts.push([p[0], p[1], total]); });
  let over = false, frame = 0, head: L.Marker | null = null, k = 0;
  const end = () => {
    if (over) return; over = true; cancelAnimationFrame(frame); clearTimeout(late);
    for (const e of el) { e.removeAttribute('pathLength'); e.style.strokeDasharray = ''; e.style.strokeDashoffset = ''; }
    for (const [, e] of marks) e?.classList.remove('wait');
    head?.remove();
  };
  // Whatever happens to the animation, the route ends up on screen.
  const late = setTimeout(end, delay + ms + 1500);
  if (calm() || !el.length || pts.length < 2 || !total) { end(); return end; }
  for (const e of el) { e.setAttribute('pathLength', '1'); e.style.strokeDasharray = '1 2'; e.style.strokeDashoffset = '1'; }
  for (const [, e] of marks) e?.classList.add('wait');
  head = L.marker(lines[0][0], { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: 'lamp', iconSize: [14, 14], html: '<i></i>' }) }).addTo(m);
  const from = performance.now() + delay;
  const step = (now: number) => {
    if (over) return;
    const x = Math.min(1, Math.max(0, (now - from) / ms)), f = smooth(x), d = f * total;
    for (const e of el) e.style.strokeDashoffset = String(1 - f);
    while (k < pts.length - 2 && pts[k + 1][2] < d) k++;
    const a = pts[k], b = pts[k + 1], r = b[2] > a[2] ? Math.min(1, Math.max(0, (d - a[2]) / (b[2] - a[2]))) : 0;
    head?.setLatLng([a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]);
    for (const [at, e] of marks) if (d >= at) e?.classList.remove('wait');
    if (x >= 1) end(); else frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return end;
}
