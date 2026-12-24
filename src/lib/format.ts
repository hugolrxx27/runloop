// Everything is stored in metres and seconds; units and language only exist here, at display time.
import { locale, t, unit } from '../i18n';
export const unitMetres = () => (unit === 'mi' ? 1609.344 : 1000);
const num = (v: number, digits: number) => v.toFixed(digits).replace('.', t.decimal);

/** Distance as a bare number, in the runner's unit. */
export const km = (m: number, digits = 2) => num(m / unitMetres(), digits);
export const kmLabel = (m: number) => km(m).replace(/[.,]?0+$/, '');
/** Distance with its unit. */
export const far = (m: number, digits = 2) => `${km(m, digits)} ${unit}`;
export const farLabel = (m: number) => `${kmLabel(m)} ${unit}`;
export const metres = (m: number) => (m >= (unit === 'mi' ? 300 : 1000) ? far(m, 1) : unit === 'mi' ? `${Math.max(10, Math.round(m * 0.328084) * 10)} ft` : `${Math.max(10, Math.round(m / 10) * 10)} m`);
export const duration = (s: number) => {
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};
export const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60), p = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
};
/** A difference of time, read as a gap rather than a clock. */
export const lapse = (s: number) => { const v = Math.round(s); return v < 60 ? `${v} s` : `${Math.floor(v / 60)} min ${String(v % 60).padStart(2, '0')}`; };
export const pace = (secPerKm: number) => { const s = (secPerKm * unitMetres()) / 1000; return isFinite(s) && s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––'; };
export const paceOf = (mps: number | null) => (mps && mps > 0.4 ? pace(1000 / mps) : '–:––');
export const speed = (mps: number | null) => (mps === null ? '–' : num((mps * 3600) / unitMetres(), 1));
export const speedUnit = () => (unit === 'mi' ? 'mph' : 'km/h');
/** French says « 1er avril ». */
export const first = (s: string) => (locale.startsWith('fr') ? s.replace(/(^|\s)1(?=\s)/, '$11er') : s);
export const day = (at: number, timeZone?: string) => first(new Date(at).toLocaleDateString(locale, { day: 'numeric', month: 'long', timeZone }));
export const time = (at: number, timeZone?: string) => new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone });
export const parseKm = (s: string): number | null => {
  const v = Number(s.trim().replace(',', '.').replace(/\s*(km|mi)$/i, ''));
  return s.trim() && isFinite(v) ? v : null;
};
