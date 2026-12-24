import type { Map as GlMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { shade } from '../../design/theme';
import type { Line } from '../../lib/signature';
import { drawing, library } from './basemap';

const W = 360, H = 190, PAD = 30;
/** Pictures already drawn, latest last. One hidden map draws them all, one after the other: a phone cannot keep a live map per card. */
const seen = new Map<string, string>();
let gl: GlMap | null = null, line = Promise.resolve(), rest = 0;
const wait = (g: GlMap) => new Promise<boolean>((ok) => { const x = setTimeout(() => ok(false), 7000); g.once('idle', () => { clearTimeout(x); ok(true); }); });
const drop = () => { const g = gl; gl = null; if (g) { const box = g.getContainer(); g.remove(); box.remove(); } };

async function paint(view: { center: [number, number]; zoom: number }, key: string): Promise<string | null> {
  if (seen.has(key)) return seen.get(key)!;
  if (!document.createElement('canvas').getContext('webgl2')) return null;
  clearTimeout(rest);
  const lib = await library();
  if (!gl) {
    const box = document.createElement('div'); box.className = 'studio'; box.setAttribute('aria-hidden', 'true'); box.style.width = `${W}px`; box.style.height = `${H}px`; document.body.append(box);
    gl = new lib.Map({ container: box, style: drawing(true), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: Math.min(2, devicePixelRatio), canvasContextAttributes: { preserveDrawingBuffer: true }, ...view });
    gl.on('error', () => {});
  } else gl.jumpTo(view);
  const g = gl, ok = await wait(g);
  rest = window.setTimeout(drop, 8000);
  if (!ok || gl !== g) return null;
  const blob = await new Promise<Blob | null>((done) => g.getCanvas().toBlob(done, 'image/webp', 0.86));
  if (!blob) return null;
  const url = URL.createObjectURL(blob); seen.set(key, url);
  if (seen.size > 40) { const [old, u] = seen.entries().next().value!; seen.delete(old); URL.revokeObjectURL(u); }
  return url;
}
const ask = (view: { center: [number, number]; zoom: number }, key: string, still: () => boolean) => { const job = line.then(() => (still() ? paint(view, key) : null)).catch(() => null); line = job.then(() => {}); return job; };
if (typeof addEventListener === 'function') addEventListener('runloop:theme', drop);

/** A real map of the route, small, with its line drawn once when the card comes into view. */
export function MiniMap({ line: path, id }: { line: Line; id: string }) {
  const box = useRef<HTMLSpanElement>(null), [near, setNear] = useState(false), [on, setOn] = useState(false), [src, setSrc] = useState<string>();
  const [tone, setTone] = useState(shade);
  const g = useMemo(() => {
    const x = path.map((p) => (p[1] + 180) / 360), y = path.map((p) => { const s = Math.sin((p[0] * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); });
    const x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const zoom = Math.min(16, Math.log2(Math.min((W - 2 * PAD) / (512 * Math.max(x1 - x0, 1e-9)), (H - 2 * PAD) / (512 * Math.max(y1 - y0, 1e-9))))), k = 512 * 2 ** zoom;
    const pts = path.map((_, i) => `${((x[i] - cx) * k + W / 2).toFixed(1)} ${((y[i] - cy) * k + H / 2).toFixed(1)}`);
    return { d: `M${pts.join('L')}`, first: pts[0].split(' '), view: { center: [cx * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI] as [number, number], zoom } };
  }, [path]);
  useEffect(() => {
    const io = new IntersectionObserver((all) => { for (const e of all) { if (e.isIntersecting) setNear(true); if (e.intersectionRatio > 0.45) { setOn(true); io.disconnect(); } } }, { threshold: [0, 0.5] });
    io.observe(box.current!); const t = () => setTone(shade()); addEventListener('runloop:theme', t);
    return () => { io.disconnect(); removeEventListener('runloop:theme', t); };
  }, []);
  useEffect(() => { if (!near) return; let alive = true; ask(g.view, `${id}:${tone}`, () => alive).then((u) => { if (alive && u) setSrc(u); }); return () => { alive = false; }; }, [near, tone, g, id]);
  return (
    <span ref={box} className={`mini ${on ? 'on' : ''}`} aria-hidden>
      {src && <img src={src} alt="" />}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">{['l-halo', 'l-edge', 'l-body', 'l-core'].map((c) => <path key={c} className={c} d={g.d} pathLength={1} />)}<circle cx={g.first[0]} cy={g.first[1]} r="6" /></svg>
    </span>
  );
}
