import { useLayoutEffect, useRef } from 'react';
/** Where each screen was left. Opening a card and coming back must not lose the runner's place. */
const places = new Map<string, number>();
export function useScroll<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.scrollTop = places.get(key) ?? 0;
    const keep = () => places.set(key, el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [key]);
  return ref;
}
