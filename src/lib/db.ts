import type { Loop } from './loops';
import type { Area } from './overpass';
import type { AreaStore } from './engine';
import type { SavedRun } from './tracker';

export interface SavedRoute extends Loop { id: string; at: number; target: number; favorite: boolean; runs: number; /** Received from someone else */ shared?: boolean }

/** The outing plus the time zone it was run in, so its date reads the same after a journey. */
export type StoredRun = SavedRun & { tz?: string };

let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('runloop', 2);
    r.onupgradeneeded = () => {
      // Only ever add: routes saved by earlier versions must survive.
      for (const [name, keyPath] of [['routes', 'id'], ['areas', 'at'], ['runs', 'id']]) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath });
    };
    r.onsuccess = () => { const drop = () => { opened = null; };
      r.result.onclose = drop; r.result.onversionchange = () => { r.result.close(); drop(); }; resolve(r.result); };
    r.onerror = () => reject(r.error);
  }).catch((e) => { opened = null; throw e; });
  return opened;
}
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), r = f(t.objectStore(store));
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

const HISTORY_MAX = 60;
export const routes = {
  all: async () => (await tx<SavedRoute[]>('routes', 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at),
  put: (r: SavedRoute) => tx('routes', 'readwrite', (s) => s.put(r)),
  remove: (id: string) => tx('routes', 'readwrite', (s) => s.delete(id)),
  /** Favourites are kept forever; plain history is capped. */
  trim: async () => {
    const extra = (await routes.all()).filter((r) => !r.favorite).slice(HISTORY_MAX);
    for (const r of extra) await routes.remove(r.id);
  },
};

/** Real outings: never trimmed automatically. */
export const runs = {
  all: async () => (await tx<StoredRun[]>('runs', 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at),
  put: (r: StoredRun) => tx('runs', 'readwrite', (s) => s.put(r)),
  remove: (id: string) => tx('runs', 'readwrite', (s) => s.delete(id)),
};

export const areaStore: AreaStore = {
  load: async () => (await tx<Area[]>('areas', 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at),
  save: async (a) => {
    await tx('areas', 'readwrite', (s) => s.put(a));
    const keys = (await tx('areas', 'readonly', (s) => s.getAllKeys())) as number[];
    for (const k of keys.sort((x, y) => y - x).slice(4)) await tx('areas', 'readwrite', (s) => s.delete(k));
  },
};
