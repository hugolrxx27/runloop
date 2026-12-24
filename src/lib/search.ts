import type { Graph } from './graph';

/** Reusable A* / Dijkstra workspace (typed arrays, cleared in O(touched) with a stamp). */
export class Search {
  g: Float64Array; len: Float64Array; prev: Int32Array; stamp: Int32Array; done: Int32Array;
  touched: number[] = [];
  private s = 0;
  private hk: number[] = []; private hv: number[] = [];
  constructor(private graph: Graph) {
    const n = graph.adj.length;
    this.g = new Float64Array(n); this.len = new Float64Array(n);
    this.prev = new Int32Array(n); this.stamp = new Int32Array(n); this.done = new Int32Array(n);
  }
  private push(k: number, v: number) {
    const { hk, hv } = this;
    let i = hk.length; hk.push(k); hv.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hk[i] = hk[p]; hv[i] = hv[p]; i = p;
    }
    hk[i] = k; hv[i] = v;
  }
  private pop() {
    const { hk, hv } = this;
    const v = hv[0], k = hk.pop()!, w = hv.pop()!;
    const n = hk.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && hk[c + 1] < hk[c]) c++;
        if (hk[c] >= k) break;
        hk[i] = hk[c]; hv[i] = hv[c]; i = c;
      }
      hk[i] = k; hv[i] = w;
    }
    return v;
  }
  has(n: number) { return this.stamp[n] === this.s; }

  /**
   * factor(e) returns the penalty of an edge, or Infinity when forbidden.
   * dst = -1 explores everything reachable within maxLen metres.
   */
  run(src: number, dst: number, maxLen: number, factor: (e: number) => number): boolean {
    const G = this.graph, s = ++this.s;
    this.hk.length = this.hv.length = this.touched.length = 0;
    const tx = dst >= 0 ? G.x[dst] : 0, ty = dst >= 0 ? G.y[dst] : 0;
    // 0.995 keeps the planar heuristic admissible against great-circle lengths
    const h = (n: number) => (dst >= 0 ? Math.hypot(G.x[n] - tx, G.y[n] - ty) * 0.995 : 0);
    this.stamp[src] = s; this.g[src] = 0; this.len[src] = 0; this.prev[src] = -1; this.touched.push(src);
    this.push(h(src), src);
    while (this.hk.length) {
      const n = this.pop();
      if (this.done[n] === s) continue;
      this.done[n] = s;
      if (n === dst) return true;
      for (const e of G.adj[n]) {
        if (G.dead[e]) continue;
        const f = factor(e);
        if (f === Infinity) continue;
        const m = G.other(e, n);
        if (this.done[m] === s) continue;
        const l = this.len[n] + G.len[e];
        if (l > maxLen) continue;
        const c = this.g[n] + G.len[e] * G.cost[e] * f;
        if (this.stamp[m] !== s) { this.stamp[m] = s; this.touched.push(m); }
        else if (c >= this.g[m]) continue;
        this.g[m] = c; this.len[m] = l; this.prev[m] = e;
        this.push(c + h(m), m);
      }
    }
    return dst < 0;
  }
  /** Directed edges (edge*2 + reversed) from the source to n. */
  path(n: number): number[] {
    const out: number[] = [];
    let e = this.prev[n];
    while (e >= 0) {
      const from = this.graph.other(e, n);
      out.push(e * 2 + (this.graph.a[e] === from ? 0 : 1));
      n = from; e = this.prev[n];
    }
    return out.reverse();
  }
}
