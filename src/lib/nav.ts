import { dist, project, Projection } from './geo';
import type { Step } from './loops';
import type { Line } from './signature';

export interface NavState { along: number; gap: number; off: boolean; done: boolean }

/** Distance really covered, from noisy fixes: ignores standing jitter and jumps no runner could make. */
export class Odometer {
  private prev: { lat: number; lon: number; at: number } | null = null;
  constructor(public metres = 0) {}
  add(lat: number, lon: number, accuracy: number, at: number) {
    if (accuracy > 60) return this.metres;
    if (!this.prev) this.prev = { lat, lon, at };
    const d = dist(this.prev.lat, this.prev.lon, lat, lon);
    if (d > Math.max(8, Math.min(accuracy, 25))) {
      if (d / Math.max(1, (at - this.prev.at) / 1000) < 9) this.metres += d;
      this.prev = { lat, lon, at };
    }
    return this.metres;
  }
}

/** Follows a runner along a loop from raw GPS fixes. */
export class Navigator {
  private proj: Projection; private xs: number[]; private ys: number[]; private cum: number[] = [0];
  along = 0; off = false; done = false; private misses = 0;
  readonly total: number;
  constructor(line: Line, along = 0) {
    this.proj = new Projection(line[0][0], line[0][1]);
    this.xs = line.map((p) => this.proj.x(p[1])); this.ys = line.map((p) => this.proj.y(p[0]));
    for (let i = 1; i < line.length; i++) this.cum.push(this.cum[i - 1] + dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]));
    this.total = this.cum[this.cum.length - 1];
    this.along = along;
  }
  private match(x: number, y: number, from: number, to: number) {
    let gap = Infinity, along = this.along;
    for (let i = 1; i < this.xs.length; i++) {
      if (this.cum[i] < from || this.cum[i - 1] > to) continue;
      const p = project(x, y, this.xs[i - 1], this.ys[i - 1], this.xs[i], this.ys[i]);
      const at = this.cum[i - 1] + p.t * (this.cum[i] - this.cum[i - 1]);
      if (at < from || at > to) continue;
      // Where the loop crosses itself, prefer the pass closest to where the runner already is.
      if (p.d < gap - 0.5) { gap = p.d; along = at; }
    }
    return { gap, along };
  }
  update(lat: number, lon: number, accuracy = 10): NavState {
    const x = this.proj.x(lon), y = this.proj.y(lat), tol = Math.max(35, Math.min(accuracy * 1.5, 70));
    let m = this.match(x, y, this.along - 40, this.along + 150);
    if (m.gap > tol) {
      this.misses++;
      if (this.misses >= 3) {
        this.off = true;
        // Rejoining further on is fine, but the finish may not be claimed from the start line.
        const ahead = this.match(x, y, this.along, Math.min(this.total - 60, this.along + this.total * 0.6));
        if (ahead.gap <= tol) m = ahead;
      }
    }
    if (m.gap <= tol) { this.misses = 0; this.off = false; this.along = Math.max(this.along, m.along); }
    if (this.along >= this.total - 20) this.done = true;
    return { along: this.along, gap: m.gap, off: this.off, done: this.done };
  }
  next(steps: Step[]): Step | undefined { return steps.find((s) => s.turn !== 'start' && s.at > this.along + 6); }
}
