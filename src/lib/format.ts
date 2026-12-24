import type { Turn } from './loops';
export const km = (m: number, digits = 2) => (m / 1000).toFixed(digits).replace('.', ',');
export const metres = (m: number) => (m >= 1000 ? `${km(m, 1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);
export const kmLabel = (m: number) => km(m).replace(/,?0+$/, '');
export const duration = (s: number) => {
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};
export const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60), p = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
};
export const pace = (secPerKm: number) => (isFinite(secPerKm) && secPerKm < 3600 ? `${Math.floor(secPerKm / 60)}:${String(Math.floor(secPerKm % 60)).padStart(2, '0')}` : '–:––');
export const speed = (mps: number | null) => (mps === null ? '–' : (mps * 3.6).toFixed(1).replace('.', ','));
export const paceOf = (mps: number | null) => (mps && mps > 0.4 ? pace(1000 / mps) : '–:––');
export const day = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
export const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const parseKm = (s: string): number | null => {
  const v = Number(s.trim().replace(',', '.').replace(/\s*km$/i, ''));
  return s.trim() && isFinite(v) ? v : null;
};
export const turnText: Record<Turn, string> = {
  start: 'Départ', straight: 'Continue tout droit', 'slight-left': 'Serre à gauche', left: 'Tourne à gauche',
  'slight-right': 'Serre à droite', right: 'Tourne à droite', uturn: 'Fais demi-tour', finish: 'Arrivée',
};
