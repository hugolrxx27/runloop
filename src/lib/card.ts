import { colors as themes } from '../design/colors';
import logo from '../design/logo.json';
import { t, unit } from '../i18n';
import { clock, day, km, paceOf } from './format';
import { dist } from './geo';
import type { StoredRun } from './db';
/** Shared pictures keep one look, whatever the theme of the phone. */
const colors = themes.dark;

export type Format = 'story' | 'square' | 'portrait';
export const SIZES: Record<Format, [number, number]> = { story: [1080, 1920], square: [1080, 1080], portrait: [1080, 1350] };
/** Radius hidden around every start, finish and break of the outing. */
export const HIDE = 300;

/** The shape of the outing without its ends: nobody can read where it began or finished. null when too little is left. */
export function safeShape(run: Pick<StoredRun, 'id' | 'track' | 'route'>): [number, number][][] | null {
  const segs = run.track.filter((s) => s.pts.length > 1), first = segs[0]?.pts[0], last = segs.at(-1)?.pts.at(-1);
  if (!first || !last) return null;
  // The hidden circle is shifted, so that its centre does not give the place away either.
  const n = [...run.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7), a0 = ((n % 360) * Math.PI) / 180, dy = (120 * Math.sin(a0)) / 111195, dx = (120 * Math.cos(a0)) / (111195 * Math.cos((first[0] * Math.PI) / 180));
  const ends = [first, last, run.route.line[0]].filter(Boolean).map((e) => [e[0] + dy, e[1] + dx]), out: [number, number][][] = []; let all = 0, kept = 0;
  for (const { pts } of segs) {
    all += pts.length; let piece: [number, number][] = [];
    for (const [a, b] of pts) if (ends.some((e) => dist(a, b, e[0], e[1]) < HIDE)) { if (piece.length > 1) out.push(piece); piece = []; } else { piece.push([a, b]); kept++; }
    if (piece.length > 1) out.push(piece);
  }
  return kept > 20 && kept / all > 0.35 ? out : null;
}

export async function drawCard(canvas: HTMLCanvasElement, run: StoredRun, format: Format, route: boolean) {
  const [W, H] = SIZES[format], c = canvas.getContext('2d')!, M = 84;
  canvas.width = W; canvas.height = H;
  await Promise.all(["800 italic 100px 'Barlow Condensed'", "600 40px 'Barlow Condensed'"].map((f) => document.fonts.load(f).catch(() => {})));
  c.fillStyle = colors.bg; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * 0.75, H * 0.2, 0, W * 0.75, H * 0.2, W);
  glow.addColorStop(0, `${colors.neon}2e`); glow.addColorStop(1, `${colors.neon}00`); c.fillStyle = glow; c.fillRect(0, 0, W, H);
  const mark = (x: number, y: number, h: number, d: string, color: string) => { c.save(); c.translate(x, y); c.scale(h / 100, h / 100); c.fillStyle = color; c.fill(new Path2D(d)); c.restore(); };
  const top = format === 'story' ? 210 : M, foot = format === 'story' ? 260 : M, h = 58;
  mark(M, top, h, logo.symbol.d, colors.neon); mark(M + ((logo.symbol.w + 24) * h) / 100, top, h, logo.word.d, colors.ink);
  const text = (s: string, x: number, y: number, font: string, color: string = colors.ink, align: CanvasTextAlign = 'left') => { c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); return c.measureText(s).width; };
  const cond = "'Barlow Condensed',sans-serif";
  text(day(run.at, run.tz), W - M, top + h - 12, `600 40px ${cond}`, colors.dim, 'right');

  const y2 = H - foot, big = format === 'square' ? 230 : 300, figures = 190, box = { x: M + 20, y: top + h + 70, w: W - 2 * M - 40, h: 0 };
  box.h = y2 - figures - big * 0.8 - 70 - box.y;
  const shape = route ? safeShape(run) : null;
  if (shape) {
    const pts = shape.flat(), k = Math.cos((pts[0][0] * Math.PI) / 180), xs = pts.map((p) => p[1] * k), ys = pts.map((p) => -p[0]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1e-9, hh = Math.max(...ys) - y0 || 1e-9, s = Math.min(box.w / w, box.h / hh), ox = box.x + (box.w - w * s) / 2, oy = box.y + (box.h - hh * s) / 2;
    c.lineJoin = c.lineCap = 'round';
    for (const [width, color] of [[34, `${colors.neon}33`], [13, colors.neon]] as const) for (const line of shape) { c.beginPath(); line.forEach(([a, b], i) => { const x = ox + (b * k - x0) * s, y = oy + (-a - y0) * s; if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
  } else { const s = Math.min(box.h, 560); c.globalAlpha = 0.16; mark(W / 2 - (logo.symbol.w * s) / 200, box.y + (box.h - s) / 2, s, logo.symbol.d, colors.neon); c.globalAlpha = 1; }

  const w = text(km(run.distance), M - 8, y2 - figures, `800 italic ${big}px ${cond}`);
  text(unit, M + w + 14, y2 - figures, `600 80px ${cond}`, colors.dim);
  const cell = (x: number, label: string, value: string) => { text(value, x, y2 - 56, `800 italic 92px ${cond}`); text(label, x, y2, `600 38px ${cond}`, colors.dim); };
  cell(M, t.recap.time, clock(run.duration)); cell(W / 2 + 10, `${t.recap.avgPace} /${unit}`, paceOf(run.duration ? run.distance / run.duration : null));
}
export const pngOf = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('png'))), 'image/png'));
