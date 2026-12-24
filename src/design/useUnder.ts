import { useLayoutEffect, useState, type RefObject } from 'react';
/** Height of a floating panel, so that the map keeps what matters above it. Small changes are ignored: the map must not twitch. */
export function useUnder(ref: RefObject<HTMLElement | null>): number {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) { setH(0); return; }
    const read = () => setH((v) => (Math.abs(v - el.offsetHeight) > 12 ? el.offsetHeight : v));
    read(); const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, [ref.current]);
  return h;
}
/** Height of the phone's own status area, in pixels: what is drawn under it cannot be read. */
export function notch(): number {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;height:var(--top)'; document.body.append(d);
  const h = d.offsetHeight; d.remove(); return h;
}
