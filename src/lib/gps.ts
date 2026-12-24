import { useCallback, useEffect, useRef, useState } from 'react';

export interface Fix { lat: number; lon: number; accuracy: number; at: number }
export type GpsStatus = 'searching' | 'ok' | 'denied' | 'unavailable' | 'insecure';
const LAST = 'runloop.position';
const GOOD = 25, WAIT = 12000;

export function lastFix(): Fix | null {
  try { return JSON.parse(localStorage.getItem(LAST) ?? 'null'); } catch { return null; }
}

/** iOS often answers first with a rough position: keep listening until it is precise, or time is up. */
export function locate(onRough?: (f: Fix) => void): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) return reject('insecure' satisfies GpsStatus);
    if (!navigator.geolocation) return reject('unavailable' satisfies GpsStatus);
    let best: Fix | null = null, over = false;
    const end = (why?: GpsStatus) => {
      if (over) return;
      over = true; navigator.geolocation.clearWatch(id); clearTimeout(t);
      if (best && why !== 'denied') { try { localStorage.setItem(LAST, JSON.stringify(best)); } catch { /* private mode */ } resolve(best); }
      else reject(why ?? 'unavailable');
    };
    let t: ReturnType<typeof setTimeout>;
    const id = navigator.geolocation.watchPosition((p) => {
      const f = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() };
      if (!best) { clearTimeout(t); t = setTimeout(() => end(), 6000); }
      if (!best || f.accuracy < best.accuracy) { best = f; onRough?.(f); }
      if (f.accuracy <= GOOD) end();
    }, (e) => { if (e.code === e.PERMISSION_DENIED) end('denied'); else if (!best) end('unavailable'); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: WAIT });
    // Runs while the permission prompt is open too, hence generous.
    t = setTimeout(() => end('unavailable'), 45000);
  });
}

export function useGps() {
  const [status, setStatus] = useState<GpsStatus>('searching');
  const [fix, setFix] = useState<Fix | null>(null);
  const pending = useRef<Promise<Fix> | null>(null);
  const refresh = useCallback(() => {
    if (pending.current) return pending.current;
    setStatus('searching');
    const p = locate(setFix).then((f) => { setFix(f); setStatus('ok'); return f; }, (why: GpsStatus) => { setFix(null); setStatus(why); throw why; });
    pending.current = p;
    const clear = () => { pending.current = null; };
    p.then(clear, clear);
    return p;
  }, []);
  useEffect(() => { refresh().catch(() => {}); }, [refresh]);
  return { status, fix, refresh };
}
