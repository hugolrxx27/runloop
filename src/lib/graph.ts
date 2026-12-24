import { dist, project, Projection } from './geo';
import { nodeBlocks, wayProfile, type OsmElement } from './osm';

/** Undirected pedestrian graph. Edges run between junctions and keep their full OSM geometry. */
export class Graph {
  lat: number[] = []; lon: number[] = []; x: number[] = []; y: number[] = [];
  adj: number[][] = [];
  a: number[] = []; b: number[] = []; len: number[] = []; cost: number[] = [];
  flags: number[] = []; name: string[] = []; label: string[] = []; geom: number[][] = [];
  dead: boolean[] = [];
  constructor(readonly proj: Projection) {}

  addNode(lat: number, lon: number) {
    this.lat.push(lat); this.lon.push(lon);
    this.x.push(this.proj.x(lon)); this.y.push(this.proj.y(lat));
    this.adj.push([]);
    return this.lat.length - 1;
  }
  addEdge(geom: number[], cost: number, flags: number, name: string, label: string) {
    let len = 0;
    for (let i = 1; i < geom.length; i++) len += dist(this.lat[geom[i - 1]], this.lon[geom[i - 1]], this.lat[geom[i]], this.lon[geom[i]]);
    const e = this.a.length;
    const a = geom[0], b = geom[geom.length - 1];
    this.a.push(a); this.b.push(b); this.len.push(len); this.cost.push(cost); this.flags.push(flags);
    this.name.push(name); this.label.push(label); this.geom.push(geom); this.dead.push(false);
    this.adj[a].push(e);
    if (b !== a) this.adj[b].push(e);
    return e;
  }
  other(e: number, n: number) { return this.a[e] === n ? this.b[e] : this.a[e]; }

  static build(elements: OsmElement[], proj: Projection): Graph {
    const g = new Graph(proj);
    const pos = new Map<number, { lat: number; lon: number; block: boolean }>();
    for (const el of elements) if (el.type === 'node') pos.set(el.id, { lat: el.lat, lon: el.lon, block: nodeBlocks(el.tags) });
    const ways: { nodes: number[]; p: NonNullable<ReturnType<typeof wayProfile>>; name: string }[] = [];
    const uses = new Map<number, number>();
    const seen = new Set<number>();
    for (const el of elements) {
      if (el.type !== 'way' || seen.has(el.id)) continue;
      seen.add(el.id);
      const t = el.tags ?? {};
      const p = wayProfile(t);
      if (!p) continue;
      const nodes = el.nodes.filter((n, i) => i === 0 || n !== el.nodes[i - 1]);
      if (nodes.length < 2) continue;
      ways.push({ nodes, p, name: t.name || t['name:fr'] || t.ref || '' });
      nodes.forEach((n, i) => uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === nodes.length - 1 ? 2 : 1)));
    }
    const idx = new Map<number, number>();
    const at = (id: number) => {
      let i = idx.get(id);
      if (i === undefined) { const p = pos.get(id)!; i = g.addNode(p.lat, p.lon); idx.set(id, i); }
      return i;
    };
    for (const w of ways) {
      let seg: number[] = [];
      const flush = () => { if (seg.length > 1) g.addEdge(seg, w.p.cost, w.p.flags, w.name, w.p.label); };
      const inSeg = new Set<number>();
      for (const id of w.nodes) {
        const p = pos.get(id);
        if (!p || p.block) { flush(); seg = []; inSeg.clear(); continue; }
        const n = at(id);
        seg.push(n);
        if (seg.length > 1 && (uses.get(id)! > 1 || inSeg.has(n))) { flush(); seg = [n]; inSeg.clear(); }
        inSeg.add(n);
      }
      flush();
    }
    return g;
  }

  /** Connected component id per node, plus total edge length per component. */
  components() {
    const comp = new Int32Array(this.adj.length).fill(-1);
    const size: number[] = [];
    for (let s = 0; s < comp.length; s++) {
      if (comp[s] >= 0) continue;
      const c = size.length; let total = 0;
      const stack = [s]; comp[s] = c;
      while (stack.length) {
        const n = stack.pop()!;
        for (const e of this.adj[n]) {
          if (this.dead[e]) continue;
          total += this.len[e] / 2;
          const m = this.other(e, n);
          if (comp[m] < 0) { comp[m] = c; stack.push(m); }
        }
      }
      size.push(total);
    }
    return { comp, size };
  }

  /**
   * Splits the nearest usable edge at the runner's position so that the loop starts there.
   * undo() restores the graph so it can be reused for another start.
   */
  insertStart(lat: number, lon: number) {
    const { comp, size } = this.components();
    const biggest = size.reduce((m, s) => Math.max(m, s), 0);
    const px = this.proj.x(lon), py = this.proj.y(lat);
    let best: { e: number; i: number; t: number; d: number; x: number; y: number } | null = null;
    for (let e = 0; e < this.a.length; e++) {
      if (this.dead[e] || size[comp[this.a[e]]] < biggest * 0.25) continue;
      const g = this.geom[e];
      for (let i = 1; i < g.length; i++) {
        const p = project(px, py, this.x[g[i - 1]], this.y[g[i - 1]], this.x[g[i]], this.y[g[i]]);
        if (!best || p.d < best.d) best = { e, i, t: p.t, d: p.d, x: p.x, y: p.y };
      }
    }
    if (!best) return null;
    const { e, i } = best;
    const g = this.geom[e];
    const da = Math.hypot(best.x - this.x[g[0]], best.y - this.y[g[0]]);
    const db = Math.hypot(best.x - this.x[g[g.length - 1]], best.y - this.y[g[g.length - 1]]);
    if ((i === 1 && da < 1) || (i === g.length - 1 && db < 1)) {
      return { node: i === 1 && da < 1 ? g[0] : g[g.length - 1], offset: best.d, undo: () => {} };
    }
    const n = this.addNode(this.proj.lat(best.y), this.proj.lon(best.x));
    const e1 = this.addEdge([...g.slice(0, i), n], this.cost[e], this.flags[e], this.name[e], this.label[e]);
    const e2 = this.addEdge([n, ...g.slice(i)], this.cost[e], this.flags[e], this.name[e], this.label[e]);
    this.dead[e] = true;
    const undo = () => {
      this.dead[e] = false;
      const drop = (v: number) => { this.adj[v] = this.adj[v].filter((k) => k !== e1 && k !== e2); };
      drop(g[0]); drop(g[g.length - 1]);
      for (const arr of [this.a, this.b, this.len, this.cost, this.flags, this.name, this.label, this.geom, this.dead]) arr.length = e1;
      for (const arr of [this.lat, this.lon, this.x, this.y, this.adj]) arr.length = n;
    };
    return { node: n, offset: best.d, undo };
  }

  /**
   * 2-edge-connected components: a loop without repeats can only live inside one of them.
   * Crossing a bridge edge (dead end, single access road) always means coming back over it.
   */
  loopComponents() {
    const N = this.adj.length;
    const disc = new Int32Array(N), low = new Int32Array(N), ptr = new Int32Array(N), via = new Int32Array(N).fill(-1);
    const bridge = new Uint8Array(this.a.length);
    let time = 0;
    for (let s = 0; s < N; s++) {
      if (disc[s]) continue;
      disc[s] = low[s] = ++time;
      const stack = [s];
      while (stack.length) {
        const n = stack[stack.length - 1];
        if (ptr[n] < this.adj[n].length) {
          const e = this.adj[n][ptr[n]++];
          if (this.dead[e] || e === via[n]) continue;
          const m = this.other(e, n);
          if (disc[m]) low[n] = Math.min(low[n], disc[m]);
          else { disc[m] = low[m] = ++time; via[m] = e; stack.push(m); }
        } else {
          stack.pop();
          if (stack.length) {
            const p = stack[stack.length - 1];
            low[p] = Math.min(low[p], low[n]);
            if (low[n] > disc[p]) bridge[via[n]] = 1;
          }
        }
      }
    }
    const comp = new Int32Array(N).fill(-1);
    const size: number[] = [];
    for (let s = 0; s < N; s++) {
      if (comp[s] >= 0) continue;
      const c = size.length; let total = 0;
      const stack = [s]; comp[s] = c;
      while (stack.length) {
        const n = stack.pop()!;
        for (const e of this.adj[n]) {
          if (this.dead[e] || bridge[e]) continue;
          total += this.len[e] / 2;
          const m = this.other(e, n);
          if (comp[m] < 0) { comp[m] = c; stack.push(m); }
        }
      }
      size.push(total);
    }
    return { comp, size, bridge };
  }
}
