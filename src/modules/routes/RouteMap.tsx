import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { unitMetres } from '../../lib/format';
import { dist } from '../../lib/geo';
import type { Line } from '../../lib/signature';
import type { Segment } from '../../lib/tracker';
import { colors } from '../../design/colors';
import { t as text } from '../../i18n';
import { Icon } from '../../design/icons';
import { addBasemap } from './basemap';

interface Props {
  line: Line;
  /** Exact GPS position, joined to the first street by a dashed line when they differ. */
  origin?: { lat: number; lon: number } | null;
  me?: { lat: number; lon: number } | null;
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
const { bg: BG, neon: VIOLET, lite: LITE, ink: INK, dim: DIM } = colors;
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const still = { interactive: false, keyboard: false } as const;
const shape = { lineJoin: 'round', lineCap: 'round', interactive: false } as const;
/** The line grows with the zoom: fine over a town, wide in the street. */
const girth = (z: number) => Math.max(3.5, Math.min(9, 4 + (z - 13.5) * 1.15));

/** Leaflet still ends a running zoom after removal, on a map that is gone. Tell it there is none. */
const close = (m: L.Map) => { (m as unknown as { _animatingZoom: boolean })._animatingZoom = false; m.stop(); m.remove(); };

export function RouteMap({ line, origin, me, follow, done = 0, pad, track, heading, ahead = 150, wide, onWide, others, onPick, label }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), layer = useRef<L.LayerGroup>(null);
  const dot = useRef<L.Marker>(null), past = useRef<L.Polyline>(null), widths = useRef<[L.Polyline, number, number][]>([]);
  const [free, setFree] = useState(false), [tiles, setTiles] = useState(true);
  const top = pad?.top ?? 70, bottom = pad?.bottom ?? 36;

  const resize = () => {
    const m = map.current; if (!m) return;
    const g = girth(m.getZoom());
    for (const [p, k, plus] of widths.current) p.setStyle({ weight: g * k + plus });
    box.current!.dataset.near = m.getZoom() >= 13.75 ? '1' : '';
  };
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, center: line[0], zoom: 15 });
    L.control.attribution({ prefix: false, position: 'topright' }).addTo(m);
    map.current = m;
    addBasemap(m, () => map.current === m, setTiles);
    m.on('dragstart', () => setFree(true)); m.on('zoomend', resize);
    // A pinch or a wheel turn is the runner's own zoom: automatic framing waits for the recentre button.
    const own = (e: Event) => { if (e.type === 'wheel' || (e as TouchEvent).touches.length > 1) setFree(true); };
    box.current!.addEventListener('touchstart', own, { passive: true }); box.current!.addEventListener('wheel', own, { passive: true });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); close(m); map.current = null; layer.current = null; dot.current = null; past.current = null; widths.current = []; };
  }, []);

  const zoom = ahead < 80 ? 17.75 : ahead < 250 ? 17 : 16.25;
  const fit = (animate = false) => map.current?.fitBounds(L.latLngBounds([...line, ...(track ?? []).flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))]), { paddingTopLeft: [34, top], paddingBottomRight: [34, bottom], animate: animate && !calm() });

  const first = useRef(true);
  useEffect(() => {
    const m = map.current!;
    layer.current?.remove(); widths.current = [];
    const g = L.layerGroup().addTo(m), z = girth(m.getZoom());
    layer.current = g;
    const put = (pts: Line | Line[], color: string, k: number, plus = 0, more: L.PolylineOptions = {}) => { const p = L.polyline(pts, { ...shape, color, weight: z * k + plus, ...more }).addTo(g); widths.current.push([p, k, plus]); return p; };
    /** Soft halo, dark edge, violet body, light core: one tube of light. */
    const glow = (pts: Line | Line[]) => { put(pts, VIOLET, 2.4, 4, { opacity: 0.16 }); put(pts, BG, 1, 4, { opacity: 0.75 }); return [put(pts, VIOLET, 1), put(pts, LITE, 0.32, 0, { opacity: 0.9 })]; };
    if (track) {
      put(line, DIM, 0.6, 0, { opacity: 0.4 });
      const real = track.map((x) => x.pts.map((p): [number, number] => [p[0], p[1]]));
      glow(real);
      for (const x of track) if (x.bridge) L.polyline(x.bridge, { ...shape, color: INK, weight: 4, dashArray: '1 8' }).addTo(g);
      const ends = [real[0]?.[0], real.at(-1)?.at(-1)];
      // A closed loop starts and ends at one place: the start becomes a green ring around the finish.
      const both = ends[0] && ends[1] && dist(...ends[0], ...ends[1]) < 60;
      if (both) ends[0] = ends[1];
      ends.forEach((p, i) => p && L.marker(p, { ...still, icon: L.divIcon({ className: `end ${i ? 'stop' : ''}`, iconSize: both && !i ? [36, 36] : [26, 26], html: i ? FLAG : GO }) }).addTo(g));
      m.invalidateSize(); fit(); setFree(false); resize();
      return;
    }
    for (const [i, o] of (others ?? []).entries()) {
      if (o === line) continue;
      put(o, LITE, 0.5, 0, { opacity: 0.38 });
      // Wide invisible twin, easy to touch.
      if (onPick) L.polyline(o, { weight: 30, opacity: 0, bubblingMouseEvents: false }).on('click', () => onPick(i)).addTo(g);
    }
    const body = glow(line);
    past.current = put([], DIM, 1);
    if (origin && dist(origin.lat, origin.lon, line[0][0], line[0][1]) > 4) L.polyline([[origin.lat, origin.lon], line[0]], { ...shape, color: INK, weight: 3, dashArray: '1 7' }).addTo(g);
    // Direction arrows and distance marks
    let total = 0;
    for (let i = 1; i < line.length; i++) total += dist(...line[i - 1], ...line[i]);
    const u = unitMetres(), every = total > 12 * u ? 2 : 1, gap = Math.max(260, total / 14);
    let d = 0, arrow = gap / 2, mark = every;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1], [c, e] = line[i], l = dist(a, b, c, e);
      const at = (x: number): [number, number] => [a + ((c - a) * (x - d)) / l, b + ((e - b) * (x - d)) / l];
      while (l && arrow <= d + l) {
        const deg = (Math.atan2((e - b) * Math.cos((a * Math.PI) / 180), c - a) * 180) / Math.PI, toMark = Math.abs(arrow / u - Math.round(arrow / u / every) * every) * u;
        // An arrow never sits under a distance mark or the start.
        if (toMark > gap * 0.28 && total - arrow > gap * 0.28) L.marker(at(arrow), { ...still, icon: L.divIcon({ className: 'arrow', iconSize: [18, 18], html: `<svg viewBox="0 0 18 18" style="transform:rotate(${deg}deg)">${CHEVRON}</svg>` }) }).addTo(g);
        arrow += gap;
      }
      while (l && mark * u <= d + l) {
        if (total - mark * u > 250) L.marker(at(mark * u), { ...still, icon: L.divIcon({ className: 'kmark', iconSize: [22, 22], html: String(mark) }) }).addTo(g);
        mark += every;
      }
      d += l;
    }
    const home = origin ? ([origin.lat, origin.lon] as [number, number]) : line[0];
    L.marker(home, { ...still, zIndexOffset: 500, icon: L.divIcon({ className: 'home-pin', iconSize: [30, 30], html: FLAG + (label ? `<b>${label}</b>` : '') }) }).addTo(g);
    // Until the first GPS fix, a run shows the whole loop.
    if (!follow || !me) { m.invalidateSize(); fit(!first.current); setFree(false); }
    resize();
    // The chosen loop draws itself once, in the direction it will be run.
    if (!follow && !calm()) for (const p of body) {
      const el = p.getElement() as SVGPathElement | undefined, n = el?.getTotalLength?.();
      if (el && n) el.animate([{ strokeDasharray: `${n} ${n}`, strokeDashoffset: n }, { strokeDasharray: `${n} ${n}`, strokeDashoffset: 0 }], { duration: 850, delay: first.current ? 150 : 260, fill: 'backwards', easing: 'cubic-bezier(.45,0,.2,1)' });
    }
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
  }, [done, line]);

  useEffect(() => {
    const m = map.current;
    if (!me || !m) return;
    if (!dot.current) dot.current = L.marker([me.lat, me.lon], { ...still, zIndexOffset: 1000, icon: L.divIcon({ className: 'me', iconSize: [26, 26], html: '<i></i>' }) }).addTo(m);
    dot.current.setLatLng([me.lat, me.lon]);
    const arrow = dot.current.getElement()?.querySelector('i');
    if (arrow) { arrow.hidden = heading == null; arrow.style.transform = `rotate(${heading ?? 0}deg)`; }
    // The runner stays in the middle of the map that is really visible, between the instruction and the figures.
    if (follow && !free) m.setView(m.unproject(m.project([me.lat, me.lon], zoom).add([0, (bottom - top) / 2]), zoom), zoom, { animate: !calm() });
  }, [me?.lat, me?.lon, follow, free, zoom, heading, top, bottom]);
  useEffect(() => { if ((follow && me) || !map.current) return; map.current.invalidateSize(); fit(true); setFree(false); }, [wide, top, bottom]);

  return (
    <div className="map" style={{ '--under': `${bottom}px` } as CSSProperties}>
      <div ref={box} className="map-box" role="application" aria-label={text.map.label} />
      {!tiles && <p className="map-note">{text.map.offline}</p>}
      {onWide && <button className="round widen" aria-label={wide ? text.map.shrink : text.map.expand} onClick={onWide}><Icon name={wide ? 'shrink' : 'expand'} /></button>}
      {free && <button className="round recenter" aria-label={text.map.center} onClick={() => { setFree(false); if (!follow) fit(true); }}><Icon name="center" /></button>}
    </div>
  );
}

/** Quiet map around the runner, behind the home screen. */
/** The runner sits in the clear part of the picture, above the title. */
const above = (m: L.Map | null, at: { lat: number; lon: number }) => { m?.setView([at.lat, at.lon], m.getZoom(), { animate: false }).panBy([0, m.getSize().y * 0.13], { animate: false }); };

/** The runner's own last loop is drawn once per opening, as the opening scene leaves. */
let drawn = false;
export function Around({ at, line }: { at: { lat: number; lon: number }; line?: Line }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), dot = useRef<L.Marker>(null);
  useEffect(() => {
    let off = () => {};
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, center: [at.lat, at.lon], zoom: 14.5, zoomSnap: 0.25 });
    L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(m);
    map.current = m; addBasemap(m, () => map.current === m, () => {});
    if (!line) above(m, at);
    if (line) {
      // The loop stays above the words, where the screen is tall enough for both.
      const h = m.getSize().y, words = document.querySelector<HTMLElement>('.home>.gps')?.offsetTop ?? 0;
      m.fitBounds(L.latLngBounds(line), { paddingTopLeft: [30, words > 170 ? 84 : 96], paddingBottomRight: [30, words > 170 ? Math.max(h * 0.45, h - words + 22) : h * 0.45], animate: false });
      const lines: L.Polyline[] = [];
      for (const [color, weight, opacity] of [[VIOLET, 14, 0.16], [BG, 8, 0.75], [VIOLET, 4, 1], [LITE, 1.3, 0.9]] as const) lines.push(L.polyline(line, { ...shape, color, weight, opacity }).addTo(m));
      const trace = () => { drawn = true; if (!calm()) for (const p of lines) { const el = p.getElement() as SVGPathElement | undefined, n = el?.getTotalLength?.(); if (el && n) el.animate([{ strokeDasharray: `${n} ${n}`, strokeDashoffset: n }, { strokeDasharray: `${n} ${n}`, strokeDashoffset: 0 }], { duration: 1300, delay: 200, fill: 'backwards', easing: 'cubic-bezier(.45,0,.2,1)' }); } };
      if (!drawn) { if (document.getElementById('launch')) { window.addEventListener('runloop:open', trace, { once: true }); off = () => window.removeEventListener('runloop:open', trace); } else trace(); }
    }
    dot.current = L.marker([at.lat, at.lon], { ...still, icon: L.divIcon({ className: 'me', iconSize: [22, 22], html: '' }) }).addTo(m);
    return () => { off(); close(m); map.current = null; };
  }, []);
  useEffect(() => { if (!line) above(map.current, at); dot.current?.setLatLng([at.lat, at.lon]); }, [at.lat, at.lon]);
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
