import { Engine, EngineError, type Progress, type Request, type Result } from './engine';
import type { LatLon } from './geo';
import { areaStore } from './db';

export type FromWorker = { id: number } & ({ progress: Progress } | { result: Result } | { error: string });
const engine = new Engine(areaStore);
let queue = Promise.resolve();
self.onmessage = (ev: MessageEvent<{ id: number; req: Request } | { prepare: LatLon; target: number }>) => {
  if ('prepare' in ev.data) { engine.prepare(ev.data.prepare, ev.data.target); return; }
  const { id, req } = ev.data;
  const post = (m: object) => (self as unknown as Worker).postMessage({ id, ...m });
  // One at a time: a generation temporarily modifies the shared graph.
  queue = queue.then(() => engine.run(req, (progress) => post({ progress })).then(
    (result) => post({ result }),
    (e) => { if (!(e instanceof EngineError)) console.error(e); post({ error: e instanceof EngineError ? e.code : 'crash' }); },
  ));
};
