import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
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
  pad?: { top: number; bottom: number };
}
const GO = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 6v12l9-6z"/></svg>', FLAG = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 20V5h9l-2 3.500 2 3.500H8"/></svg>';
const { bg: BG, neon: VIOLET, ink: INK, dim: DIM } = colors;

export function RouteMap({ line, origin, me, follow, done = 0, pad, track, heading, ahead = 150, wide, onWide }: Props) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), layer = useRef<L.LayerGroup>(null);
  const dot = useRef<L.Marker>(null), past = useRef<L.Polyline>(null);
  const [free, setFree] = useState(false), [tiles, setTiles] = useState(true);

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, center: line[0], zoom: 15 });
    L.control.attribution({ prefix: false, position: 'topright' }).addTo(m);
    map.current = m;
    addBasemap(m, () => map.current === m, setTiles);
    m.on('dragstart', () => setFree(true));
    // A pinch or a wheel turn is the runner's own zoom: automatic framing waits for the recentre button.
    const own = (e: Event) => { if (e.type === 'wheel' || (e as TouchEvent).touches.length > 1) setFree(true); };
    box.current!.addEventListener('touchstart', own, { passive: true }); box.current!.addEventListener('wheel', own, { passive: true });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; layer.current = null; dot.current = null; past.current = null; };
  }, []);

  const zoom = ahead < 80 ? 17.75 : ahead < 250 ? 17 : 16.25;

  const fit = (animate = false) => map.current?.fitBounds(L.latLngBounds([...line, ...(track ?? []).flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))]), { paddingTopLeft: [28, pad?.top ?? 60], paddingBottomRight: [28, pad?.bottom ?? 36], animate });

  useEffect(() => {
    const m = map.current!;
    layer.current?.remove();
    const g = L.layerGroup().addTo(m);
    layer.current = g;
    const s = { lineJoin: 'round', lineCap: 'round', interactive: false } as const;
    if (track) {
      L.polyline(line, { ...s, color: DIM, weight: 4, opacity: 0.55 }).addTo(g);
      const real = track.map((x) => x.pts.map((p): [number, number] => [p[0], p[1]]));
      L.polyline(real, { ...s, color: VIOLET, weight: 16, opacity: 0.28 }).addTo(g);
      L.polyline(real, { ...s, color: BG, weight: 8, opacity: 0.9 }).addTo(g);
      L.polyline(real, { ...s, color: VIOLET, weight: 5 }).addTo(g);
      for (const x of track) if (x.bridge) L.polyline(x.bridge, { ...s, color: INK, weight: 4, dashArray: '1 8' }).addTo(g);
      const ends = [real[0]?.[0], real.at(-1)?.at(-1)];
      // A closed loop starts and ends at one place: the start becomes a green ring around the finish.
      const both = ends[0] && ends[1] && dist(...ends[0], ...ends[1]) < 60;
      if (both) ends[0] = ends[1];
      ends.forEach((p, i) => p && L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: `end ${i ? 'stop' : ''}`, iconSize: both && !i ? [38, 38] : [26, 26], html: i ? FLAG : GO }) }).addTo(g));
      m.invalidateSize(); fit(); setFree(false);
      return;
    }
    L.polyline(line, { ...s, color: VIOLET, weight: 16, opacity: 0.28 }).addTo(g);
    L.polyline(line, { ...s, color: BG, weight: 8, opacity: 0.9 }).addTo(g);
    L.polyline(line, { ...s, color: VIOLET, weight: 5 }).addTo(g);
    past.current = L.polyline([], { ...s, color: DIM, weight: 5 }).addTo(g);
    if (origin && dist(origin.lat, origin.lon, line[0][0], line[0][1]) > 4) {
      L.polyline([[origin.lat, origin.lon], line[0]], { ...s, color: INK, weight: 3, dashArray: '1 7' }).addTo(g);
    }
    // Direction arrows and kilometre marks
    let total = 0;
    for (let i = 1; i < line.length; i++) total += dist(...line[i - 1], ...line[i]);
    const gap = Math.max(350, total / 9);
    let d = 0, arrow = gap / 2, mark = 1000;
    const kmEvery = total > 12000 ? 2000 : 1000;
    if (kmEvery === 2000) mark = 2000;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1], [c, e] = line[i], l = dist(a, b, c, e);
      const at = (x: number): [number, number] => [a + ((c - a) * (x - d)) / l, b + ((e - b) * (x - d)) / l];
      while (l && arrow <= d + l) {
        const deg = (Math.atan2((e - b) * Math.cos((a * Math.PI) / 180), c - a) * 180) / Math.PI;
        L.marker(at(arrow), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'arrow', iconSize: [18, 18], html: `<svg viewBox="0 0 18 18" style="transform:rotate(${deg}deg)"><path d="M4 12 9 6l5 6" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/></svg>` }) }).addTo(g);
        arrow += gap;
      }
      while (l && mark <= d + l) {
        if (total - mark > 250) L.marker(at(mark), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'kmark', iconSize: [24, 24], html: String(mark / 1000) }) }).addTo(g);
        mark += kmEvery;
      }
      d += l;
    }
    const home = origin ? ([origin.lat, origin.lon] as [number, number]) : line[0];
    L.marker(home, { interactive: false, keyboard: false, zIndexOffset: 500, icon: L.divIcon({ className: 'home-pin', iconSize: [34, 34], html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><path d="M5 11.500 12 6l7 5.500V19H5z"/></svg>' }) }).addTo(g);
    if (!follow) { m.invalidateSize(); fit(); setFree(false); }
  }, [line, track, origin?.lat, origin?.lon]);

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
    if (!me || !map.current) return;
    if (!dot.current) dot.current = L.marker([me.lat, me.lon], { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: 'me', iconSize: [26, 26], html: '<i></i>' }) }).addTo(map.current);
    dot.current.setLatLng([me.lat, me.lon]);
    const arrow = dot.current.getElement()?.querySelector('i');
    if (arrow) { arrow.hidden = heading == null; arrow.style.transform = `rotate(${heading ?? 0}deg)`; }
    if (follow && !free) map.current.setView([me.lat, me.lon], zoom, { animate: true });
  }, [me?.lat, me?.lon, follow, free, zoom, heading]);
  useEffect(() => { if (follow || !map.current) return; map.current.invalidateSize(); fit(); setFree(false); }, [wide]);

  return (
    <div className="map">
      <div ref={box} className="map-box" role="application" aria-label={text.map.label} />
      {!tiles && <p className="map-note">{text.map.offline}</p>}
      {onWide && <button className="round widen" aria-label={wide ? text.map.shrink : text.map.expand} onClick={onWide}><Icon name={wide ? 'shrink' : 'expand'} /></button>}
      {free && <button className="round recenter" aria-label={text.map.center} onClick={() => { setFree(false); if (!follow) fit(true); }}><Icon name="center" /></button>}
    </div>
  );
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
