/** Light unless the runner chose otherwise. index.html applies the choice before the first paint; this keeps it up to date. */
export type Theme = 'light' | 'dark' | 'auto';
export type Shade = 'light' | 'dark';
const KEY = 'runloop.theme', night = () => matchMedia('(prefers-color-scheme:dark)');
export const theme = (): Theme => { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'auto' ? v : 'light'; };
export const shade = (): Shade => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
const apply = () => {
  const t = theme(), next: Shade = t === 'auto' ? (night().matches ? 'dark' : 'light') : t;
  if (next === shade()) return;
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', next === 'dark' ? '#15131c' : '#f7f5fb');
  dispatchEvent(new Event('runloop:theme'));
};
/** The whole screen cross-fades in one go, where the browser can. */
const change = () => { if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.startViewTransition(apply); else apply(); };
export const setTheme = (t: Theme) => { localStorage.setItem(KEY, t); change(); };
export const watchTheme = () => { apply(); night().addEventListener('change', change); };
