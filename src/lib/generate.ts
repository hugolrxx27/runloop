import type { Progress, Request, Result } from './engine';
import type { LatLon } from './geo';
import type { FromWorker } from './worker';

let worker: Worker | null = null, seq = 0;
const get = () => (worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));

export const prepare = (start: LatLon, target: number) => get().postMessage({ prepare: { lat: start.lat, lon: start.lon }, target });

export function generate(req: Request, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Result> {
  const w = get(), id = ++seq;
  return new Promise((resolve, reject) => {
    const end = () => { w.removeEventListener('message', msg); w.removeEventListener('error', crash); signal.removeEventListener('abort', abort); };
    const msg = ({ data }: MessageEvent<FromWorker>) => {
      if (data.id !== id) return;
      if ('progress' in data) onProgress(data.progress);
      else if ('result' in data) { end(); resolve(data.result); }
      else { end(); reject(new Error(data.error)); }
    };
    const drop = () => { w.terminate(); if (worker === w) worker = null; };
    const crash = () => { end(); drop(); reject(new Error('crash')); };
    const abort = () => { end(); drop(); reject(new Error('cancelled')); };
    w.addEventListener('message', msg); w.addEventListener('error', crash); signal.addEventListener('abort', abort);
    w.postMessage({ id, req });
  });
}
