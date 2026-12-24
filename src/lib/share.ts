import type { Loop } from './loops';
import { pathLength } from './geo';
import { t, unit } from '../i18n';
import { far, km } from './format';
import type { SavedRun } from './tracker';
import type { Line } from './signature';

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1 track: the format running watches and GPS apps follow as-is, without rerouting. */
export function toGpx(r: Pick<Loop, 'line' | 'distance'>, at = Date.now()): string {
  const name = `RUNLOOP ${far(r.distance)}`;
  const pts = r.line.map(([a, b]) => `      <trkpt lat="${a.toFixed(6)}" lon="${b.toFixed(6)}"></trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RUNLOOP" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${esc(name)}</name>
    <copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright>
    <time>${new Date(at).toISOString()}</time>
  </metadata>
  <trk>
    <name>${esc(name)}</name>
    <type>running</type>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

/** The outing as recorded, with times: Strava, Garmin Connect and others import it as an activity. Lost stretches stay blank. */
export function toRunGpx(r: Pick<SavedRun, 'at' | 'track' | 'distance'>): string {
  const segs = r.track.filter((s) => s.pts.length > 1).map((s) => `    <trkseg>
${s.pts.map((p) => `      <trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}"><time>${new Date(r.at + p[2] * 1000).toISOString()}</time></trkpt>`).join('\n')}
    </trkseg>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RUNLOOP" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><time>${new Date(r.at).toISOString()}</time></metadata>
  <trk>
    <name>${t.recap.gpxName} ${far(r.distance)}</name>
    <type>running</type>
${segs}
  </trk>
</gpx>
`;
}

export type ShareOutcome = 'shared' | 'saved' | 'cancelled';

/** iOS share sheet when files are accepted, otherwise a plain download. */
export const shareGpx = (r: Pick<Loop, 'line' | 'distance'>) => shareFile(toGpx(r), `runloop-${km(r.distance).replace(',', '-')}${unit}.gpx`);
export const shareRun = (r: SavedRun) => shareFile(toRunGpx(r), `course-${new Date(r.at).toISOString().slice(0, 10)}-${km(r.distance).replace(',', '-')}${unit}.gpx`);

export async function shareFile(text: string | Blob, name: string, type = 'application/gpx+xml'): Promise<ShareOutcome> {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'saved';
}

export async function shareLink(r: Pick<Loop, 'line' | 'distance'>): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = `${location.origin}${location.pathname}#r=${encodeURIComponent(encode(r.line))}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'RUNLOOP', text: t.result.shareText(far(r.distance)), url }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch { return 'failed'; }
}

/** Google Maps accepts few stops and reroutes between them, so it only approximates the loop. */
export function googleMapsUrl(line: Line): string {
  const total = pathLength(line), at = (f: number) => {
    let d = total * f;
    for (let i = 1; i < line.length; i++) { const l = pathLength([line[i - 1], line[i]]); if (d <= l) return line[i]; d -= l; }
    return line[line.length - 1];
  };
  const p = (q: [number, number]) => `${q[0].toFixed(6)},${q[1].toFixed(6)}`;
  const q = new URLSearchParams({ api: '1', origin: p(line[0]), destination: p(line[0]), travelmode: 'walking', waypoints: [0.25, 0.5, 0.75].map((f) => p(at(f))).join('|') });
  return `https://www.google.com/maps/dir/?${q}`;
}

/** Google "encoded polyline" format, precision 5. */
export function encode(line: Line): string {
  let out = '', pa = 0, pb = 0;
  const put = (v: number) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
  for (const [a, b] of line) { const x = Math.round(a * 1e5), y = Math.round(b * 1e5); put(x - pa); put(y - pb); pa = x; pb = y; }
  return out;
}
export function decode(s: string): Line | null {
  const out: Line = [];
  let i = 0, a = 0, b = 0;
  const get = () => { let r = 0, sh = 0, c; do { c = s.charCodeAt(i++) - 63; if (!(c >= 0 && c < 64) || sh > 30) throw 0; r |= (c & 31) << sh; sh += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  try { while (i < s.length) { a += get(); b += get(); if (Math.abs(a) > 9e6 || Math.abs(b) > 18e6) return null; out.push([a / 1e5, b / 1e5]); } } catch { return null; }
  return out.length > 2 && out.length < 20000 ? out : null;
}
