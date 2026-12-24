import { Projection, type LatLon } from './geo';
import { Graph } from './graph';
import { generateLoops, type Loop } from './loops';
import type { Line } from './signature';
import { type BBox, bboxAround, contains, fetchArea, isLite, radiusFor, type Area } from './overpass';

export type FailCode = 'network' | 'no-roads' | 'no-loop';
export class EngineError extends Error { constructor(readonly code: FailCode) { super(code); } }
export interface Request { start: LatLon; target: number; avoid: Line[]; seed: number }
export interface Result { loops: Loop[]; offset: number }
export interface Progress { stage: 'map' | 'loops'; value: number }
export interface AreaStore { load(): Promise<Area[]>; save(a: Area): Promise<void> }

const MAX_AGE = 45 * 864e5;

export class Engine {
  private areas: Area[] | null = null;
  private pending: { bbox: BBox; lite: boolean; job: Promise<Area> }[] = [];
  private graphs = new WeakMap<Area, Graph>();
  constructor(private store: AreaStore, private fetcher: typeof fetchArea = fetchArea, private budgetMs = 4500) {}

  private async area(start: LatLon, radius: number, lite: boolean): Promise<Area> {
    this.areas ??= await this.store.load().catch(() => []);
    const covers = (r: number) => this.areas!.filter((a) => contains(a.bbox, bboxAround(start, r)) && (lite || !a.lite));
    // The radius is generous: 80 % of it still leaves plenty of loops, and saves a download.
    const hits = covers(radius * 0.8);
    const fresh = hits.find((a) => Date.now() - a.at < MAX_AGE);
    if (fresh) return fresh;
    try {
      // Join a background download already covering this place rather than starting a second one.
      const same = this.pending.find((p) => contains(p.bbox, bboxAround(start, radius * 0.8)) && (lite || !p.lite));
      return await (same?.job ?? this.download(bboxAround(start, radius + 250), lite));
    } catch {
      const saved = [0.6, 0.45, 0.25].flatMap((k) => this.areas!.filter((a) => contains(a.bbox, bboxAround(start, radius * k))))[0];
      if (saved) return saved; // an old or smaller map beats no run
      throw new EngineError('network');
    }
  }

  private download(bbox: BBox, lite: boolean): Promise<Area> {
    const job = this.fetcher(bbox, lite).then((a) => {
      this.areas = [a, ...this.areas!.filter((o) => !contains(a.bbox, o.bbox) || (a.lite && !o.lite))].slice(0, 4);
      this.store.save(a).catch(() => {});
      return a;
    });
    const entry = { bbox, lite, job };
    this.pending.push(entry);
    const clear = () => { this.pending = this.pending.filter((p) => p !== entry); };
    job.then(clear, clear);
    return job;
  }

  /** Quietly fetches the streets while the runner is still choosing a distance. */
  async prepare(start: LatLon, target: number): Promise<void> {
    await this.area(start, radiusFor(target), isLite(target)).catch(() => {});
  }

  async run(req: Request, onProgress: (p: Progress) => void): Promise<Result> {
    const lite = isLite(req.target);
    let radius = radiusFor(req.target), best: Result | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      onProgress({ stage: 'map', value: 0 });
      let area: Area;
      try { area = await this.area(req.start, radius, lite); } catch (e) { if (best) return best; throw e; }
      let g = this.graphs.get(area);
      if (!g) {
        g = Graph.build(area.elements, new Projection(req.start.lat, req.start.lon));
        this.graphs.set(area, g);
      }
      const s = g.insertStart(req.start.lat, req.start.lon);
      if (s && s.offset < 1500) {
        try {
          const loops = generateLoops(g, s.node, {
            target: req.target, avoid: req.avoid, seed: req.seed + attempt, budgetMs: this.budgetMs,
            onProgress: (value) => onProgress({ stage: 'loops', value }),
          });
          const v = (l: Loop) => Math.abs(l.error) * 2 + l.repeated;
          if (loops.length && (!best || v(loops[0]) < v(best.loops[0]))) best = { loops, offset: s.offset };
        } finally { s.undo(); }
      }
      // Sparse countryside: look further away once before settling for a compromise.
      if (best && best.loops[0].kind === 'boucle' && Math.abs(best.loops[0].error) <= 0.01 && best.loops[0].repeated < 0.3) return best;
      radius *= 1.6;
    }
    if (!best) throw new EngineError('no-loop');
    return best;
  }
}
