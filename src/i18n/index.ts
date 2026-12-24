import { en } from './en';
import { fr, type Dict } from './fr';

/** To add a language: create its file with the same shape and list it here. */
export const LANGS = { fr, en };
export type Lang = keyof typeof LANGS;
export type Unit = 'km' | 'mi';

// Live bindings: components read the current values each time they render.
export let t: Dict = fr;
export let unit: Unit = 'km';
/** Dates follow the phone's own region when it speaks the chosen language. */
export let locale = fr.locale;

const MILES = ['US', 'GB', 'LR', 'MM'];
const phone = () => (typeof navigator === 'undefined' ? 'fr-FR' : navigator.language || 'fr-FR');
export function setLang(l: Lang, save = true) {
  t = LANGS[l]; locale = phone().startsWith(l) ? phone() : t.locale;
  if (save) localStorage.setItem('runloop.lang', l);
  document.documentElement.lang = l;
}
export function setUnit(u: Unit, save = true) { unit = u; if (save) localStorage.setItem('runloop.unit', u); }
/** First launch: follow the phone. Later: what the runner chose. */
export function initPrefs() {
  const l = localStorage.getItem('runloop.lang') ?? phone().slice(0, 2).toLowerCase(), u = localStorage.getItem('runloop.unit');
  setLang(l in LANGS ? (l as Lang) : 'en', false);
  setUnit(u === 'km' || u === 'mi' ? u : MILES.includes(phone().split('-').at(-1)!.toUpperCase()) ? 'mi' : 'km', false);
}
/** Names given by the loop engine to unnamed ways. */
export const place = (name: string) => t.places[name] ?? name;
