import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { unitMetres } from '../../lib/format';
import { dist } from '../../lib/geo';
import type { Line } from '../../lib/signature';
import type { Segment } from '../../lib/tracker';
import { t as text } from '../../i18n';
import { Icon } from '../../design/icons';
import { notch } from '../../design/useUnder';
import { addBasemap } from './basemap';
import { calm, trace } from './trace';

interface Props {
  line: Line;
  /** Exact GPS position, joined to the first street by a dashed line when they differ. */
  origin?: { lat: number; lon: number } | null;
  me?: { lat: number; lon: number; accuracy?: number } | null;
  follow?: boolean;
  done?: number;
  /** Direction of travel in degrees, when the GPS knows it. */
  heading?: number | null;
  /** Metres to the next turn: the map closes in on it, and widens on long straights. */
  ahead?: number;
  /** Full-screen map, on the screens that offer it. */
  wide?: boolean; onWide?: () => void;
  /** A finished run: the way really covered is drawn over the planned loop. */
  track?: Segment[];
  /** The other loops on offer, faint, and what to do when one is touched. */
  others?: Line[]; onPick?: (i: number) => void;
  /** Words beside the start marker. */
  label?: string;
  /** Parts of the map hidden under floating panels. */
  pad?: { top: number; bottom: number };
}
const GO = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 6v12l9-6z"/></svg>', FLAG = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 20V5h9l-2 3.500 2 3.500H8"/></svg>';
const CHEVRON = '<path d="M5 11 9 7l4 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>';
const still = { interactive: false, keyboard: false } as const;
/** Colours are CSS classes, so that every line follows the theme. */
const shape = { lineJoin: 'round', lineCap: 'round', interactive: false, noClip: true } as const;
/** The line grows with the zoom: fine over a town, wide in the street. */
const girth = (z: number) => Math.max(3.5, Math.min(9, 4 + (z - 13.5) * 1.15));

/** Leaflet still ends a running zoom after removal, on a map that is gone. Tell it there is none. */
const close = (m: L.Map) => { (m as unknown as { _animatingZoom: boolean })._animatingZoom = false; m.stop(); m.remove(); };

export function RouteMap({ line, origin, me, follow, done = 0, pad, track, heading, ahead = 150, wide, onWide, others, onPick, label }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), layer = useRef<L.LayerGroup>(null);
  const posts = useRef<[number, HTMLElement][]>([]), dot = useRef<L.Marker>(null), ring = useRef<L.Circle>(null), past = useRef<L.Polyline>(null), widths = useRef<[L.Polyline, number, number][]>([]);
  const [free, setFree] = useState(false), [tiles, setTiles] = useState(true);
  const [safe] = useState(notch), top = (pad?.top ?? 70) + safe, bottom = pad?.bottom ?? 36;

  const resize = () => {
    const m = map.current; if (!m) return;
    const g = girth(m.getZoom());
    for (const [p, k, plus] of widths.current) p.setStyle({ weight: g * k + plus });
    box.current!.dataset.near = m.getZoom() >= 13.75 ? '1' : '';
  };
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, center: line[0], zoom: 15, maxZoom: 19 });
    L.control.attribution({ prefix: false, position: 'topright' }).addTo(m);
    map.current = m;
    addBasemap(m, () => map.current === m, setTiles);
    m.on('dragstart', () => setFree(true)); m.on('zoomend', resize);
    // A pinch or a wheel turn is the runner's own zoom: automatic framing waits for the recentre button.
    const own = (e: Event) => { if (e.type === 'wheel' || (e as TouchEvent).touches.length > 1) setFree(true); };
    box.current!.addEventListener('touchstart', own, { passive: true }); box.current!.addEventListener('wheel', own, { passive: true });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); halt.current(); close(m); map.current = null; layer.current = null; dot.current = null; ring.current = null; past.current = null; widths.current = []; };
  }, []);

  const zoom = ahead < 80 ? 17.75 : ahead < 250 ? 17 : 16.25;
  const halt = useRef(() => {});
  /** glide: seconds the camera takes to frame the route. */
  const fit = (glide = 0) => {
    const m = map.current; if (!m) return;
    const all = L.latLngBounds([...line, ...(track ?? []).flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))]), pad = { paddingTopLeft: [34, top], paddingBottomRight: [34, bottom] } as L.FitBoundsOptions;
    // No flight over a map that is hidden or smaller than its margins: there is no zoom to reach.
    const room = m.getSize().y - top - bottom > 40 && m.getSize().x > 80;
    if (glide && room && !calm()) m.flyToBounds(all, { ...pad, duration: glide, easeLinearity: 0.4 }); else m.fitBounds(all, { ...pad, animate: false });
  };

  const first = useRef(true), born = useRef(Date.now());
  useEffect(() => {
    const m = map.current!;
    halt.current(); layer.current?.remove(); widths.current = []; box.current!.classList.remove('flow');
    const opening = first.current, marks: [number, HTMLElement?][] = [];
    posts.current = [];
    const g = L.layerGroup().addTo(m), z = girth(m.getZoom());
    layer.current = g;
    const put = (pts: Line | Line[], className: string, k: number, plus = 0) => { const p = L.polyline(pts, { ...shape, className, weight: z * k + plus }).addTo(g); widths.current.push([p, k, plus]); return p; };
    /** Soft halo, clear edge, violet body, light core: one tube of light. */
    const glow = (pts: Line | Line[]) => [put(pts, 'l-halo', 2.5, 5), put(pts, 'l-edge', 1, 4.5), put(pts, 'l-body', 1), put(pts, 'l-core', 0.3)];
    const mark = (at: [number, number], d: number, html: string, size: number, zIndexOffset = 0) => marks.push([d, L.marker(at, { ...still, zIndexOffset, icon: L.divIcon({ className: 'mark', iconSize: [size, size], html }) }).addTo(g).getElement()]);
    if (track) {
      put(line, 'l-plan', 0.6);
      const real = track.map((x) => x.pts.map((p): [number, number] => [p[0], p[1]]));
      const body = glow(real), length = real.reduce((a, x) => a + x.reduce((n, p, i) => (i ? n + dist(...x[i - 1], ...p) : 0), 0), 0);
      for (const x of track) if (x.bridge) L.polyline(x.bridge, { ...shape, className: 'l-ink', weight: 4, dashArray: '1 8' }).addTo(g);
      const ends = [real[0]?.[0], real.at(-1)?.at(-1)];
      // A closed loop starts and ends at one place: the start becomes a green ring around the finish.
      const both = ends[0] && ends[1] && dist(...ends[0], ...ends[1]) < 60;
      if (both) ends[0] = ends[1];
      ends.forEach((p, i) => p && mark(p, i ? length : 0, `<span class="end ${i ? 'stop' : ''}">${i ? FLAG : GO}</span>`, both && !i ? 36 : 26));
      m.invalidateSize(); fit(); setFree(false); resize(); first.current = false;
      if (opening) halt.current = trace(m, body, real, marks, 1500, 350);
      return;
    }
    for (const [i, o] of (others ?? []).entries()) {
      if (o === line) continue;
      put(o, 'l-other', 0.5);
      // Wide invisible twin, easy to touch.
      if (onPick) L.polyline(o, { weight: 30, opacity: 0, bubblingMouseEvents: false }).on('click', () => onPick(i)).addTo(g);
    }
    put(line, 'l-ghost', 0.6);
    const body = glow(line);
    past.current = put([], 'l-past', 1);
    if (origin && dist(origin.lat, origin.lon, line[0][0], line[0][1]) > 4) L.polyline([[origin.lat, origin.lon], line[0]], { ...shape, className: 'l-ink', weight: 3, dashArray: '1 7' }).addTo(g);
    // Direction arrows and distance marks
    let total = 0;
    for (let i = 1; i < line.length; i++) total += dist(...line[i - 1], ...line[i]);
    const u = unitMetres(), every = total > 12 * u ? 2 : 1, gap = Math.max(260, total / 14);
    let d = 0, arrow = gap / 2, next = every, n = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1], [c, e] = line[i], l = dist(a, b, c, e);
      const at = (x: number): [number, number] => [a + ((c - a) * (x - d)) / l, b + ((e - b) * (x - d)) / l];
      while (l && arrow <= d + l) {
        const deg = (Math.atan2((e - b) * Math.cos((a * Math.PI) / 180), c - a) * 180) / Math.PI, toMark = Math.abs(arrow / u - Math.round(arrow / u / every) * every) * u;
        // An arrow never sits under a distance mark or the start.
        if (toMark > gap * 0.28 && total - arrow > gap * 0.28) marks.push([arrow, L.marker(at(arrow), { ...still, icon: L.divIcon({ className: 'arrow', iconSize: [18, 18], html: `<svg viewBox="-1 0 20 20" style="--n:${n++};transform:rotate(${deg}deg)">${CHEVRON}</svg>` }) }).addTo(g).getElement()]);
        arrow += gap;
      }
      while (l && next * u <= d + l) {
        if (total - next * u > 250) { mark(at(next * u), next * u, `<span class="kmark">${next}</span>`, 24); const el = marks.at(-1)![1]; if (el) posts.current.push([next * u, el]); }
        next += every;
      }
      d += l;
    }
    const home = origin ? ([origin.lat, origin.lon] as [number, number]) : line[0];
    mark(home, 0, `<span class="home-pin">${FLAG}${label ? `<b>${label}</b>` : ''}</span>`, 32, 500);
    // Until the first GPS fix, a run shows the whole loop.
    if (!follow || !me) {
      m.invalidateSize(); setFree(false);
      // First view: the camera starts at the runner's door and rises until the whole loop is in the frame.
      if (opening && !follow && !calm()) { m.setView(home, Math.min(17, m.getBoundsZoom(L.latLngBounds(line)) + 2), { animate: false }); fit(1); } else fit(opening ? 0 : 0.6);
    }
    resize();
    // The chosen loop draws itself once, in the direction it will be run; then its arrows light up in turn.
    if (!follow) { halt.current = trace(m, body, [line], marks, opening ? 1700 : 1100, opening ? 450 : 200); box.current!.classList.add('flow'); }
    first.current = false;
  }, [line, track, origin?.lat, origin?.lon, label]);

  useEffect(() => {
    if (!past.current) return;
    const pts: Line = [line[0]];
    let d = 0;
    for (let i = 1; i < line.length && d < done; i++) {
      const [a, b] = line[i - 1], [c, e] = line[i], l = dist(a, b, c, e), f = l ? Math.min(1, (done - d) / l) : 1;
      pts.push([a + (c - a) * f, b + (e - b) * f]); d += l;
    }
    past.current.setLatLngs(done > 0 ? pts : []);
    for (const [at, el] of posts.current) el.classList.toggle('behind', done >= at);
  }, [done, line]);

  useEffect(() => {
    const m = map.current;
    if (!me || !m) return;
    if (me.accuracy && me.accuracy < 200) { ring.current ??= L.circle([me.lat, me.lon], { radius: me.accuracy, className: 'l-accuracy', weight: 1, interactive: false }).addTo(m); ring.current.setLatLng([me.lat, me.lon]).setRadius(me.accuracy); }
    if (!dot.current) dot.current = L.marker([me.lat, me.lon], { ...still, zIndexOffset: 1000, icon: L.divIcon({ className: 'me', iconSize: [26, 26], html: '<i></i>' }) }).addTo(m);
    dot.current.setLatLng([me.lat, me.lon]);
    const arrow = dot.current.getElement()?.querySelector('i');
    if (arrow) { arrow.hidden = heading == null; arrow.style.transform = `rotate(${heading ?? 0}deg)`; }
    // The runner stays in the middle of the map that is really visible, between the instruction and the figures.
    if (follow && !free) m.setView(m.unproject(m.project([me.lat, me.lon], zoom).add([0, (bottom - top) / 2]), zoom), zoom, { animate: !calm() });
  }, [me?.lat, me?.lon, follow, free, zoom, heading, top, bottom]);
  useEffect(() => { if ((follow && me) || !map.current) return; map.current.invalidateSize(); fit(Date.now() - born.current < 500 ? 1 : 0.5); setFree(false); }, [wide, top, bottom]);

  return (
    <div className="map" style={{ '--under': `${bottom}px` } as CSSProperties}>
      <div ref={box} className="map-box" role="application" aria-label={text.map.label} />
      {!tiles && <p className="map-note">{text.map.offline}</p>}
      {onWide && <button className="round widen" aria-label={wide ? text.map.shrink : text.map.expand} onClick={onWide}><Icon name={wide ? 'shrink' : 'expand'} /></button>}
      {free && <button className="round recenter" aria-label={text.map.center} onClick={() => { setFree(false); if (!follow) fit(0.6); }}><Icon name="center" /></button>}
    </div>
  );
}

/** The runner sits in the clear part of the picture, above the title. */
const above = (m: L.Map | null, at: { lat: number; lon: number }, y: number) => { m?.setView([at.lat, at.lon], m.getZoom(), { animate: false }).panBy([0, m.getSize().y / 2 - y], { animate: false }); };

/** The runner's own last loop is drawn once per opening, as the opening scene leaves. */
let drawn = false;
export function Around({ at, line }: { at: { lat: number; lon: number; accuracy?: number }; line?: Line }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), dot = useRef<L.Marker>(null), eye = useRef(0);
  useEffect(() => {
    let off = () => {}, stop = () => {};
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, center: [at.lat, at.lon], zoom: 14.5, zoomSnap: 0.25, maxZoom: 19 });
    L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(m);
    map.current = m; addBasemap(m, () => map.current === m, () => {});
    // The clear strip of the picture: under the header, over the credit and the position line.
    const h = m.getSize().y, foot = (document.querySelector<HTMLElement>('.home>.gps')?.offsetTop ?? h * 0.62) - 24, head = notch() + 70, room = foot - head;
    eye.current = Math.max(notch() + 30, (head + foot) / 2); box.current!.style.setProperty('--foot', `${foot}px`);
    if (!line || room < 90) above(m, at, eye.current);
    else {
      m.fitBounds(L.latLngBounds(line), { paddingTopLeft: [34, head + 12], paddingBottomRight: [34, h - foot + 12], animate: false });
      const lines: L.Polyline[] = [];
      for (const [className, weight] of [['l-halo', 15], ['l-edge', 9], ['l-body', 4.5], ['l-core', 1.4]] as const) lines.push(L.polyline(line, { ...shape, className, weight }).addTo(m));
      const show = () => { drawn = true; stop = trace(m, lines, [line], [], 1500, 250); };
      if (!drawn) { if (document.getElementById('launch')) { window.addEventListener('runloop:open', show, { once: true }); off = () => window.removeEventListener('runloop:open', show); } else show(); }
    }
    dot.current = L.marker([at.lat, at.lon], { ...still, icon: L.divIcon({ className: 'me', iconSize: [22, 22], html: '' }) }).addTo(m);
    return () => { off(); stop(); close(m); map.current = null; };
  }, []);
  useEffect(() => { if (!line) above(map.current, at, eye.current); dot.current?.setLatLng([at.lat, at.lon]); }, [at.lat, at.lon]);
  return <div className="around" aria-hidden><div ref={box} className="map-box" /></div>;
}

/** Lightweight outline for lists: no tiles to download. */
export function Thumb({ line }: { line: Line }) {
  if (!line.length) return <svg className="thumb" viewBox="0 0 76 76" aria-hidden />;
  const c = Math.cos((line[0][0] * Math.PI) / 180);
  const xs = line.map((p) => p[1] * c), ys = line.map((p) => -p[0]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = 60 / Math.max(w, h, 1e-9);
  const pt = (i: number) => `${(8 + (60 - w * s) / 2 + (xs[i] - x0) * s).toFixed(1)} ${(8 + (60 - h * s) / 2 + (ys[i] - y0) * s).toFixed(1)}`;
  const [sx, sy] = pt(0).split(' ');
  return <svg className="thumb" viewBox="0 0 76 76" aria-hidden><path d={'M' + line.map((_, i) => pt(i)).join('L')} /><circle cx={sx} cy={sy} r="4" /></svg>;
}
