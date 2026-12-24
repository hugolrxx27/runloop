import { dist, pathLength } from './geo';
import type { Graph } from './graph';
import { MAJOR, STEPS } from './osm';
import { Search } from './search';
import { footprint, overlap, type Line } from './signature';

export interface Step { at: number; lat: number; lon: number; turn: Turn; street: string }
export type Turn = 'start' | 'straight' | 'slight-left' | 'left' | 'slight-right' | 'right' | 'uturn' | 'finish';
export interface Loop {
  line: Line;
  distance: number;
  /** Relative gap to the requested distance. */
  error: number;
  /** Share of the run spent on a street already used by the same run. */
  repeated: number;
  /** Dead-end metres between the start and the road network, walked twice. */
  stem: number;
  major: number;
  /** 'aller-retour' only where the road network offers no loop near this distance. */
  kind: 'boucle' | 'aller-retour';
  streets: { name: string; metres: number }[];
  steps: Step[];
}
export interface Options {
  target: number;
  avoid?: Line[];
  seed?: number;
  count?: number;
  budgetMs?: number;
  minCandidates?: number;
  maxCandidates?: number;
  onProgress?: (p: number) => void;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CELL = 25;
const NEAR = 18; // two parallel ways closer than this are the same street (pavements, cycle track…)
const SAMPLE = 15;

/** Finds edges running alongside a given edge: the opposite pavement must not count as "another street". */
class Parallels {
  private cells = new Map<number, number[]>();
  private sx: number[] = []; private sy: number[] = []; private sh: number[] = []; private se: number[] = [];
  readonly first: number[] = []; readonly n: number[] = [];
  private cache = new Map<number, [number, number][]>();
  constructor(private g: Graph, allowed: Uint8Array) {
    for (let e = 0; e < g.a.length; e++) {
      this.first.push(this.sx.length);
      let cnt = 0;
      if (allowed[e]) {
        const geo = g.geom[e];
        let next = Math.min(SAMPLE / 2, g.len[e] / 2), at = 0;
        for (let i = 1; i < geo.length; i++) {
          const ax = g.x[geo[i - 1]], ay = g.y[geo[i - 1]], dx = g.x[geo[i]] - ax, dy = g.y[geo[i]] - ay;
          const l = Math.hypot(dx, dy);
          while (l > 0 && next <= at + l) {
            const t = (next - at) / l, x = ax + dx * t, y = ay + dy * t, k = this.key(x, y);
            const id = this.sx.length;
            this.sx.push(x); this.sy.push(y); this.sh.push(Math.atan2(dy, dx)); this.se.push(e);
            const c = this.cells.get(k);
            if (c) c.push(id); else this.cells.set(k, [id]);
            cnt++; next += SAMPLE;
          }
          at += l;
        }
      }
      this.n.push(cnt);
    }
  }
  private key(x: number, y: number) { return Math.floor(x / CELL) * 100003 + Math.floor(y / CELL); }
  /** [edge, share of that edge lying alongside e] */
  of(e: number): [number, number][] {
    const hit = this.cache.get(e);
    if (hit) return hit;
    const seen = new Set<number>(), count = new Map<number, number>();
    for (let s = this.first[e]; s < this.first[e] + this.n[e]; s++) {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const t of this.cells.get(this.key(this.sx[s] + i * CELL, this.sy[s] + j * CELL)) ?? []) {
          const f = this.se[t];
          if (f === e || seen.has(t)) continue;
          if (Math.hypot(this.sx[t] - this.sx[s], this.sy[t] - this.sy[s]) > NEAR) continue;
          if (Math.abs(Math.cos(this.sh[t] - this.sh[s])) < 0.88) continue;
          seen.add(t); count.set(f, (count.get(f) ?? 0) + 1);
        }
      }
    }
    const out: [number, number][] = [...count].map(([f, c]) => [f, c / this.n[f]]);
    this.cache.set(e, out);
    return out;
  }
}

interface Cand { path: number[]; len: number; score: number; rep: number; major: number }

const poor = (l: Loop | undefined) => !l || Math.abs(l.error) > 0.01 || l.repeated > 0.25;

export function generateLoops(g: Graph, start: number, opt: Options): Loop[] {
  let loops = search(g, start, opt, 1.3);
  if (poor(loops[0])) {
    // The start may sit in a small pocket (island of streets): accept a short way in to a larger network.
    const wider = search(g, start, { ...opt, budgetMs: (opt.budgetMs ?? 5000) / 2 }, 6);
    const v = (l: Loop | undefined) => (l ? Math.max(0, Math.abs(l.error) - 0.01) * 4 + l.repeated : Infinity);
    if (v(wider[0]) < v(loops[0]) - 0.02) loops = wider;
  }
  if (!loops.length || Math.abs(loops[0].error) > 0.15) {
    const line = thereAndBack(g, start, opt.target);
    if (line) loops = [...loops, line];
  }
  return loops;
}

/** Last resort: the calmest route out, turning exactly at half distance. */
function thereAndBack(g: Graph, start: number, target: number): Loop | null {
  const s = new Search(g), half = target / 2;
  s.run(start, -1, half, () => 1);
  let best = -1, edge = -1, bv = Infinity;
  for (const n of s.touched) for (const e of g.adj[n]) {
    if (g.dead[e] || e === s.prev[n] || s.len[n] + g.len[e] < half) continue;
    const v = s.g[n] + (half - s.len[n]) * g.cost[e];
    if (v < bv) { bv = v; best = n; edge = e; }
  }
  if (best < 0) return null;
  const path = s.path(best), out: Line = [];
  const add = (n: number) => { out.push([g.lat[n], g.lon[n]]); };
  add(start);
  for (const d of path) { const geo = d & 1 ? [...g.geom[d >> 1]].reverse() : g.geom[d >> 1]; geo.slice(1).forEach(add); }
  let left = half - s.len[best];
  const geo = g.a[edge] === best ? g.geom[edge] : [...g.geom[edge]].reverse();
  for (let i = 1; i < geo.length && left > 0; i++) {
    const [a, b] = [geo[i - 1], geo[i]], l = dist(g.lat[a], g.lon[a], g.lat[b], g.lon[b]);
    if (l <= left) add(b);
    else out.push([g.lat[a] + ((g.lat[b] - g.lat[a]) * left) / l, g.lon[a] + ((g.lon[b] - g.lon[a]) * left) / l]);
    left -= l;
  }
  const line: Line = [...out, ...out.slice(0, -1).reverse()], turn = out[out.length - 1];
  const full = [...path, edge * 2 + (g.a[edge] === best ? 0 : 1)];
  const info = describe(g, new Parallels(g, new Uint8Array(g.a.length)), full);
  const steps = info.steps.slice(0, -1);
  steps.push({ at: half, lat: turn[0], lon: turn[1], turn: 'uturn', street: 'Reviens par le même chemin' });
  steps.push({ at: target, lat: line[0][0], lon: line[0][1], turn: 'finish', street: '' });
  const distance = pathLength(line);
  return { line, distance, error: (distance - target) / target, repeated: 1, stem: 0, major: 0, kind: 'aller-retour', streets: info.streets, steps };
}

function search(g: Graph, start: number, opt: Options, room: number): Loop[] {
  const { target, seed = 1, count = 3, budgetMs = 5000, minCandidates = 24, maxCandidates = 240 } = opt;
  const rand = rng(seed);
  const { comp, size } = g.loopComponents();
  const ahead = new Search(g), back = new Search(g);
  const clean = () => 1;

  // 1. Reach the looping part of the network (only needed when starting inside a dead end).
  let core = comp[start], stem: number[] = [], hub = start;
  const enough = target * room;
  if (size[core] < enough) {
    ahead.run(start, -1, target * 0.45, clean);
    let best = -1, bestV = -Infinity;
    for (const n of ahead.touched) {
      const v = Math.min(size[comp[n]], enough) * 1e3 - ahead.g[n];
      if (v > bestV) { bestV = v; best = n; }
    }
    if (best >= 0 && comp[best] !== core) { hub = best; core = comp[best]; stem = ahead.path(best); }
  }
  const lenOf = (p: number[]) => { let l = 0; for (const d of p) l += g.len[d >> 1]; return l; };
  const stemLen = lenOf(stem);
  const goal = target - 2 * stemLen;

  const allowed = new Uint8Array(g.a.length);
  const nodes: number[] = [];
  for (let e = 0; e < g.a.length; e++) if (!g.dead[e] && comp[g.a[e]] === core && comp[g.b[e]] === core) allowed[e] = 1;
  const grid = new Map<number, number[]>();
  const GC = 120, gk = (x: number, y: number) => Math.floor(x / GC) * 100003 + Math.floor(y / GC);
  for (let n = 0; n < g.adj.length; n++) {
    if (comp[n] !== core || !g.adj[n].some((e) => allowed[e] && g.cost[e] < 3)) continue;
    nodes.push(n);
    const k = gk(g.x[n], g.y[n]), c = grid.get(k);
    if (c) c.push(n); else grid.set(k, [n]);
  }
  if (nodes.length < 2 || goal < 200) return [];
  const nearest = (x: number, y: number) => {
    let best = -1, bd = Infinity;
    for (let r = 0; r < 12; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const n of grid.get(gk(x + i * GC, y + j * GC)) ?? []) {
          const d = Math.hypot(g.x[n] - x, g.y[n] - y);
          if (d < bd) { bd = d; best = n; }
        }
      }
      if (best >= 0 && bd <= r * GC) break;
    }
    return best;
  };

  // 2. Penalties: streets used by this candidate, their parallels, and past routes.
  const par = new Parallels(g, allowed);
  const used = new Uint8Array(g.a.length);
  const near = new Float32Array(g.a.length);
  const marked: number[] = [];
  const mark = (p: number[]) => {
    for (const d of p) {
      const e = d >> 1;
      if (!used[e]) marked.push(e);
      used[e] = 1;
      for (const [f, s] of par.of(e)) { if (!near[f]) marked.push(f); near[f] += s; }
    }
  };
  const unmark = () => { for (const e of marked) { used[e] = 0; near[e] = 0; } marked.length = 0; };

  const oldPrints = (opt.avoid ?? []).map(footprint);
  const familiar = new Float32Array(g.a.length);
  if (oldPrints.length) {
    for (let e = 0; e < familiar.length; e++) {
      if (!allowed[e]) continue;
      const line: Line = g.geom[e].map((n) => [g.lat[n], g.lon[n]]);
      let h = 0;
      for (const fp of oldPrints) h += overlap(line, fp, 0) > 0.6 ? 1 : 0;
      familiar[e] = Math.min(1, h * 0.5);
    }
  }
  const soft = (e: number) => (!allowed[e] ? Infinity : (used[e] ? 12 : 1 + 5 * Math.min(1, near[e])) * (1 + familiar[e] * 0.8));
  const hard = (e: number) => (!allowed[e] || used[e] ? Infinity : (1 + 5 * Math.min(1, near[e])) * (1 + familiar[e] * 0.8));

  const stripSpurs = (p: number[]) => {
    const out: number[] = [];
    for (const d of p) { if (out.length && out[out.length - 1] === (d ^ 1)) out.pop(); else out.push(d); }
    return out;
  };

  const evaluate = (path: number[]): Cand => {
    const len = lenOf(path);
    let cost = 0, major = 0, steps = 0, rep = 0, turns = 0;
    const cum: number[] = [];
    let c = 0;
    const visits = new Map<number, number[]>();
    path.forEach((d, i) => {
      const e = d >> 1;
      cum.push(c + g.len[e] / 2); c += g.len[e];
      cost += g.len[e] * g.cost[e];
      if (g.flags[e] & MAJOR) major += g.len[e];
      if (g.flags[e] & STEPS) steps += g.len[e];
      const v = visits.get(e);
      if (v) v.push(i); else visits.set(e, [i]);
    });
    const apart = (i: number, j: number) => { const d = Math.abs(cum[i] - cum[j]); return Math.min(d, len - d); };
    path.forEach((d, i) => {
      const e = d >> 1;
      if (visits.get(e)!.length > 1) { rep += g.len[e]; return; }
      let share = 0;
      for (const [f, s] of par.of(e)) {
        const v = visits.get(f);
        if (v && v.some((j) => apart(i, j) > 60 + (g.len[e] + g.len[f]) / 2)) share += (s * g.len[f]) / g.len[e];
      }
      rep += g.len[e] * Math.min(1, share);
    });
    for (let i = 1; i < path.length; i++) if (Math.abs(turnAngle(g, path[i - 1], path[i])) > 50) turns++;
    // How round the loop is: 1 for a circle, 0 for a there-and-back.
    let area = 0;
    for (const d of path) { const a = d & 1 ? g.b[d >> 1] : g.a[d >> 1], b = g.other(d >> 1, a); area += g.x[a] * g.y[b] - g.x[b] * g.y[a]; }
    const round = Math.min(1, (2 * Math.PI * Math.abs(area)) / (len * len));
    const err = Math.abs(len - goal) / target;
    const score = (err > 0.01 ? 1.5 + err * 50 : err * 12) + 16 * (rep / len) + 1.6 * (cost / len - 1) + 4 * (major / len)
      + 0.15 * (turns / (len / 1000)) + 3 * (steps / len) + 1.2 * Math.max(0, 0.45 - round);
    return { path, len, score, rep, major };
  };

  const nodeAt = (p: number[], i: number) => (i >= p.length ? hub : p[i] & 1 ? g.b[p[i] >> 1] : g.a[p[i] >> 1]);

  /** Replaces one section of the loop so that the total lands on the requested distance. */
  const tune = (path: number[], centre: number, width: number): Cand | null => {
    const len = lenOf(path);
    let i0 = -1, i1 = -1, c = 0;
    for (let i = 0; i < path.length; i++) {
      if (i0 < 0 && c >= len * (centre - width / 2)) i0 = i;
      if (c <= len * (centre + width / 2)) i1 = i;
      c += g.len[path[i] >> 1];
    }
    if (i0 < 0 || i1 <= i0) return null;
    const head = path.slice(0, i0), tail = path.slice(i1);
    const keep = lenOf(head) + lenOf(tail), need = goal - keep;
    const A = nodeAt(path, i0), B = nodeAt(path, i1);
    if (need < 50 || A === B) return null;
    unmark(); mark(head); mark(tail);
    ahead.run(A, -1, need, hard);
    back.run(B, -1, need, hard);
    const tol = target * 0.0045;
    const picks: { n: number; v: number }[] = [];
    for (const n of ahead.touched) {
      if (!back.has(n)) continue;
      const gap = Math.abs(ahead.len[n] + back.len[n] - need);
      if (gap > tol) continue;
      picks.push({ n, v: ahead.g[n] + back.g[n] + gap });
    }
    picks.sort((p, q) => p.v - q.v);
    let best: Cand | null = null;
    // Neighbouring nodes of one shortest path give the same detour: look at distinct costs only.
    let tried = 0, last = -1;
    for (const { n, v } of picks) {
      if (Math.abs(v - last) < 0.5) continue;
      last = v;
      if (++tried > 14) break;
      const there = ahead.path(n), home = back.path(n).reverse().map((d) => d ^ 1);
      const set = new Set(there.map((d) => d >> 1));
      if (home.some((d) => set.has(d >> 1))) continue;
      const cand = evaluate([...head, ...there, ...home, ...tail]);
      if (!best || cand.score < best.score) best = cand;
    }
    unmark();
    return best;
  };

  // 3. Many different shapes, each scaled, routed, then tuned.
  const cands: Cand[] = [];
  const t0 = Date.now();
  const hx = g.x[hub], hy = g.y[hub];
  let ratio = 1.3; // real street length / geometric perimeter, learned from previous candidates
  const phase = rand() * Math.PI * 2;
  for (let k = 0; k < maxCandidates; k++) {
    const spent = Date.now() - t0;
    if (k >= minCandidates && spent > budgetMs) break;
    if (spent > budgetMs * 4) break;
    if (k % 4 === 0) opt.onProgress?.(Math.min(0.98, Math.max(spent / budgetMs, k / maxCandidates)));
    const dir = phase + k * 2.39996; // golden angle: covers every direction evenly
    const n = rand() < 0.5 ? 3 : 4, aspect = 0.6 + rand() * 0.9, cw = rand() < 0.5 ? 1 : -1;
    const jit = Array.from({ length: n }, () => [(rand() - 0.5) * 0.35, 0.85 + rand() * 0.3]);
    let r = goal / (2 * Math.PI * ratio), best: number[] | null = null, bestGap = Infinity;
    for (let it = 0; it < 4; it++) {
      const wp: number[] = [];
      for (let i = 1; i <= n; i++) {
        const a = Math.PI + cw * ((2 * Math.PI * i) / (n + 1) + jit[i - 1][0]);
        const u = (r + r * Math.cos(a) * jit[i - 1][1]) * aspect, v = (r * Math.sin(a) * jit[i - 1][1]) / aspect;
        const w = nearest(hx + u * Math.cos(dir) - v * Math.sin(dir), hy + u * Math.sin(dir) + v * Math.cos(dir));
        if (w >= 0 && w !== hub && w !== wp[wp.length - 1]) wp.push(w);
      }
      if (wp.length < 2) break;
      unmark();
      let path: number[] = [], from = hub, ok = true;
      for (const to of [...wp, hub]) {
        if (!ahead.run(from, to, Infinity, soft)) { ok = false; break; }
        const leg = ahead.path(to);
        mark(leg); path.push(...leg); from = to;
      }
      unmark();
      if (!ok) break;
      path = stripSpurs(path);
      const len = lenOf(path);
      if (len < goal * 0.05) break;
      const gap = Math.abs(len - goal) / goal;
      if (gap < bestGap) { bestGap = gap; best = path; }
      if (gap < 0.1) { ratio = ratio * 0.9 + 0.1 * (len / (2 * Math.PI * r)); break; }
      r *= Math.max(0.6, Math.min(1.6, goal / len));
    }
    if (!best) continue;
    cands.push(evaluate(best));
    if (bestGap < 0.45) {
      for (const centre of [0.3 + rand() * 0.15, 0.55 + rand() * 0.15]) {
        const t = tune(best, centre, 0.32);
        if (t) cands.push(t);
      }
    }
  }
  opt.onProgress?.(1);

  // 4. Best first, then only routes that genuinely go elsewhere.
  const toLine = (p: number[]): Line => {
    const full = [...stem, ...p, ...stem.map((d) => d ^ 1).reverse()];
    const out: Line = [];
    for (const d of full) {
      const geo = d & 1 ? [...g.geom[d >> 1]].reverse() : g.geom[d >> 1];
      for (let i = out.length ? 1 : 0; i < geo.length; i++) out.push([g.lat[geo[i]], g.lon[geo[i]]]);
    }
    return out;
  };
  const pool = cands.sort((a, b) => a.score - b.score).slice(0, 90).map((c) => {
    const line = toLine(c.path);
    const old = oldPrints.length ? oldPrints.map((fp) => overlap(line, fp)) : [0];
    return { c, line, score: c.score + 4 * Math.max(...old) + (Math.max(...old) > 0.6 ? 3 : 0) };
  }).sort((a, b) => a.score - b.score);

  const chosen: { c: Cand; line: Line; fp: Set<number> }[] = [];
  for (const limit of [0.3, 0.45, 0.6]) {
    for (const p of pool) {
      if (chosen.length >= count) break;
      // An alternative must be good in its own right, not just different.
      if (chosen.length && p.score > pool[0].score + 2.5) continue;
      if (chosen.some((q) => overlap(p.line, q.fp) > limit || q.line === p.line)) continue;
      chosen.push({ c: p.c, line: p.line, fp: footprint(p.line) });
    }
  }
  return chosen.map(({ c, line }) => {
    const full = [...stem, ...c.path, ...stem.map((d) => d ^ 1).reverse()];
    const distance = c.len + 2 * stemLen;
    return {
      line, distance, error: (distance - target) / target,
      repeated: (c.rep + 2 * stemLen) / distance, stem: stemLen, major: c.major / distance, kind: 'boucle' as const,
      ...describe(g, par, full),
    };
  });
}

function heading(g: Graph, d: number, end: boolean): number {
  const geo = g.geom[d >> 1], rev = (d & 1) === 1, L = geo.length;
  // Look ~12 m into the edge so that small kinks at the junction do not distort the turn.
  const order = (i: number) => geo[rev !== end ? L - 1 - i : i];
  const o = order(0);
  let i = 1;
  while (i < L - 1 && Math.hypot(g.x[order(i)] - g.x[o], g.y[order(i)] - g.y[o]) < 12) i++;
  const p = order(i), s = end ? -1 : 1;
  return Math.atan2(s * (g.y[p] - g.y[o]), s * (g.x[p] - g.x[o]));
}
/** Degrees, positive = left. */
function turnAngle(g: Graph, d1: number, d2: number): number {
  let a = ((heading(g, d2, false) - heading(g, d1, true)) * 180) / Math.PI;
  while (a > 180) a -= 360;
  while (a <= -180) a += 360;
  return a;
}

function describe(g: Graph, par: Parallels, path: number[]) {
  const named = path.map((d) => {
    const e = d >> 1;
    if (g.name[e]) return { name: g.name[e], real: true };
    // An unnamed pavement belongs to the street it runs along.
    let best = '', bs = 0.4;
    if (g.label[e] === 'Trottoir') for (const [f] of par.of(e)) {
      if (!g.name[f]) continue;
      const s = par.of(f).find(([k]) => k === e)?.[1] ?? 0;
      if (s > bs) { bs = s; best = g.name[f]; }
    }
    return best ? { name: best, real: true } : { name: g.label[e], real: false };
  });
  const totals = new Map<string, number>();
  path.forEach((d, i) => { if (named[i].real) totals.set(named[i].name, (totals.get(named[i].name) ?? 0) + g.len[d >> 1]); });
  const other = path.reduce((s, d, i) => s + (named[i].real ? 0 : g.len[d >> 1]), 0);
  const streets = [...totals].map(([name, metres]) => ({ name, metres }));
  if (other > 20) streets.push({ name: 'Chemins et voies sans nom', metres: other });

  const pt = (d: number) => { const n = d & 1 ? g.b[d >> 1] : g.a[d >> 1]; return { lat: g.lat[n], lon: g.lon[n] }; };
  const steps: Step[] = [{ at: 0, ...pt(path[0]), turn: 'start', street: named[0].name }];
  let at = 0;
  for (let i = 1; i < path.length; i++) {
    at += g.len[path[i - 1] >> 1];
    const d = path[i], n = d & 1 ? g.b[d >> 1] : g.a[d >> 1];
    if (g.adj[n].filter((e) => !g.dead[e]).length < 3) continue;
    const a = turnAngle(g, path[i - 1], d), abs = Math.abs(a);
    const prev = steps[steps.length - 1];
    const renamed = named[i].real && named[i].name !== prev.street;
    if (abs < 35 && !renamed) continue;
    const side = a > 0 ? 'left' : 'right';
    const turn: Turn = abs < 25 ? 'straight' : abs < 50 ? `slight-${side}` : abs < 160 ? side : 'uturn';
    if (turn === 'straight' && at - prev.at < 40) { prev.street = named[i].name; continue; }
    steps.push({ at, ...pt(d), turn, street: named[i].name });
  }
  steps.push({ at: at + g.len[path[path.length - 1] >> 1], ...pt(path[0]), turn: 'finish', street: '' });
  return { streets, steps };
}
