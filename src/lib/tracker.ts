import { dist } from './geo';
import type { SavedRoute } from './db';
import { Navigator, type NavState } from './nav';
import type { Line } from './signature';

/** [lat, lon, seconds since the start (wall clock), metres so far] */
export type TrackPoint = [number, number, number, number];
export interface Segment {
  /** Why a new piece begins: first fix, end of a pause, or return of a lost signal. */
  via: 'start' | 'pause' | 'gap';
  /** Seconds already spent paused when this piece begins. */
  paused: number;
  pts: TrackPoint[];
  /** Presumed way covered while the signal was lost. Never presented as measured. */
  bridge?: Line;
}
export interface SavedRun {
  id: string; at: number; route: SavedRoute;
  /** Seconds, pauses excluded */
  duration: number; paused: number;
  distance: number; estimated: number;
  completed: boolean;
  best: { pace: number; span: number } | null;
  splits: { metres: number; seconds: number }[];
  track: Segment[];
}
export interface Snapshot { started: number | null; pausedMs: number; pausedAt: number | null; metres: number; estimated: number; along: number; done: boolean; last: number | null; segs: Segment[] }

const GAP = 15; // seconds without a usable fix before the signal counts as lost
const TOP = 9; // m/s: faster than this is a GPS jump, not a runner
const USABLE = 60; // metres of accuracy

/** Turns raw GPS fixes into a run. Pure logic: time is always passed in. */
export class Tracker {
  readonly nav: Navigator;
  private s: Snapshot;
  state: NavState;
  /** Set when a lost stretch has just been bridged, for the screen to report. */
  bridged: { seconds: number; metres: number } | null = null;

  private jumps = 0;

  constructor(private route: Pick<SavedRoute, 'line'>, snap?: Snapshot | null) {
    this.s = snap ?? { started: null, pausedMs: 0, pausedAt: null, metres: 0, estimated: 0, along: 0, done: false, last: null, segs: [] };
    this.nav = new Navigator(route.line, this.s.along);
    this.state = { along: this.s.along, gap: 0, off: false, done: false };
  }
  get started() { return this.s.started; }
  get paused() { return this.s.pausedAt !== null; }
  get metres() { return this.s.metres; }
  get estimated() { return this.s.estimated; }
  get segments() { return this.s.segs; }
  get remaining() { return Math.max(0, this.nav.total - this.state.along); }
  snapshot(): Snapshot { return { ...this.s, along: this.state.along }; }

  /** Seconds of running, pauses excluded. */
  active(now: number): number {
    if (this.s.started === null) return 0;
    return Math.max(0, ((this.s.pausedAt ?? now) - this.s.started - this.s.pausedMs) / 1000);
  }
  pause(now: number) { if (!this.paused && this.s.started !== null) this.s.pausedAt = now; }
  resume(now: number) {
    if (this.s.pausedAt === null) return;
    this.s.pausedMs += now - this.s.pausedAt; this.s.pausedAt = null; this.s.last = null;
  }

  /** Returns false when the fix was ignored. */
  fix(lat: number, lon: number, accuracy: number, at: number): boolean {
    if (this.paused || accuracy > USABLE) return false;
    const s = this.s;
    s.started ??= at;
    const t = (at - s.started) / 1000;
    const open = (via: Segment['via'], bridge?: Line) => { s.segs.push({ via, paused: s.pausedMs / 1000, pts: [[lat, lon, t, s.metres]], bridge }); };
    const seg = s.segs[s.segs.length - 1];
    if (!seg || s.last === null) {
      open(seg ? 'pause' : 'start');
      // The runner may have walked on during the pause.
      this.state = this.nav.update(lat, lon, accuracy, seg ? 60 : 0);
      s.last = at;
      return true;
    }
    const prev = seg.pts[seg.pts.length - 1], d = dist(prev[0], prev[1], lat, lon);
    const silence = (at - s.last) / 1000;
    if (d / Math.max(1, t - prev[2]) > TOP) {
      if (++this.jumps < 5) return false;
      // The new place keeps being confirmed: accept it, but nobody ran that distance.
      this.jumps = 0; s.last = at;
      open('gap');
      this.state = this.nav.update(lat, lon, accuracy);
      return true;
    }
    this.jumps = 0;
    s.last = at;
    const from = this.state.along;
    this.state = this.nav.update(lat, lon, accuracy, silence > GAP ? silence : 0);
    if (silence > GAP) {
      const ahead = this.state.along - from;
      // Back on the planned loop: the runner most likely followed it, bends included.
      const onLoop = !this.state.off && this.state.gap < 40 && ahead >= d * 0.9 && ahead / silence < 6.5;
      const add = onLoop ? ahead : d;
      if (add > 15) {
        s.metres += add; s.estimated += add;
        open('gap', onLoop ? slice(this.route.line, from, this.state.along) : [[prev[0], prev[1]], [lat, lon]]);
        this.bridged = { seconds: silence, metres: add };
      }
      return true;
    }
    // Below this, movement cannot be told from GPS noise.
    if (d > Math.max(8, Math.min(accuracy, 25))) { s.metres += d; seg.pts.push([lat, lon, t, s.metres]); }
    return true;
  }

  /** Metres per second over the last ~20 s; null while unknown, 0 when standing still. */
  speed(now: number): number | null {
    const seg = this.s.segs[this.s.segs.length - 1];
    if (this.paused || !seg || this.s.started === null) return null;
    const p = seg.pts, last = p[p.length - 1], t = (now - this.s.started) / 1000;
    if (t - last[2] > 14) return this.s.last !== null && (now - this.s.last) / 1000 > GAP ? null : 0;
    let i = p.length - 1;
    while (i > 0 && last[2] - p[i][2] < 20) i--;
    const dt = last[2] - p[i][2];
    return dt >= 6 ? (last[3] - p[i][3]) / dt : null;
  }

  finish(id: string, route: SavedRoute, now: number): SavedRun {
    const at = this.s.started ?? now, segs = this.s.segs;
    const paused = (this.s.pausedMs + (this.s.pausedAt !== null ? now - this.s.pausedAt : 0)) / 1000;
    const duration = this.active(now), distance = this.s.metres;
    const spans = distance >= 1000 ? [500, 200] : [200];
    let best: SavedRun['best'] = null;
    for (const span of spans) { const pace = bestPace(segs, span); if (pace) { best = { pace, span }; break; } }
    return { id, at, route, duration, paused, distance, estimated: this.s.estimated, completed: this.state.done, best, splits: splits(segs, distance, duration), track: segs };
  }
  /** Time of the last usable fix, to close a run the app never saw the end of. */
  get lastSeen(): number {
    const p = this.s.segs.at(-1)?.pts.at(-1);
    return this.s.pausedAt ?? this.s.last ?? (p && this.s.started !== null ? this.s.started + p[2] * 1000 : Date.now());
  }
}

/** Fastest measured stretch of `span` metres, in s/km. Pauses and lost stretches never count. */
export function bestPace(segs: Segment[], span: number): number | null {
  let best = Infinity;
  for (const { pts } of segs) {
    let i = 0;
    for (let j = 1; j < pts.length; j++) {
      while (pts[j][3] - pts[i + 1][3] >= span) i++;
      const d = pts[j][3] - pts[i][3];
      if (d >= span) best = Math.min(best, ((pts[j][2] - pts[i][2]) / d) * 1000);
    }
  }
  return isFinite(best) ? best : null;
}

export function splits(segs: Segment[], distance: number, duration: number): SavedRun['splits'] {
  const out: SavedRun['splits'] = [];
  let mark = 1000, before = 0, pm = 0, pt = 0;
  for (const s of segs) for (const p of s.pts) {
    const t = p[2] - s.paused;
    while (p[3] >= mark) {
      const at = pt + ((t - pt) * (mark - pm)) / Math.max(1e-6, p[3] - pm);
      out.push({ metres: 1000, seconds: at - before }); before = at; mark += 1000;
    }
    pm = p[3]; pt = t;
  }
  const rest = distance - (mark - 1000);
  if (out.length && rest > 100) out.push({ metres: rest, seconds: duration - before });
  return out;
}

/** The part of a line between two distances from its start. */
export function slice(line: Line, from: number, to: number): Line {
  const out: Line = [];
  let d = 0;
  for (let i = 1; i < line.length && d < to; i++) {
    const [a, b] = line[i - 1], [c, e] = line[i], l = dist(a, b, c, e);
    if (l && d + l > from) {
      const at = (x: number): [number, number] => { const f = Math.max(0, Math.min(1, (x - d) / l)); return [a + (c - a) * f, b + (e - b) * f]; };
      if (!out.length) out.push(at(from));
      out.push(at(to));
    }
    d += l;
  }
  return out;
}
