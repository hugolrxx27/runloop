import { useCallback, useEffect, useRef, useState } from 'react';

export class ErreurApi extends Error { constructor(m, statut) { super(m); this.statut = statut; } }
export async function api(chemin, corps) {
  let r;
  try { r = await fetch('/api' + chemin, corps === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) }); } catch { throw new ErreurApi('Pas de connexion.', 0); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && !['/connexion', '/controle', '/code/renouveler'].includes(chemin) && !chemin.includes('restaurer')) window.dispatchEvent(new Event('deconnecte')); throw new ErreurApi(d.erreur ?? 'Erreur du serveur.', r.status); }
  return d;
}

// Charge une adresse, puis l'actualise tant que l'écran est visible.
export function useDonnees(chemin, periode = 15000) {
  const [etat, poser] = useState({ d: null, erreur: null, quand: 0 });
  const actuel = useRef(chemin);
  const charger = useCallback(async () => {
    try { const d = await api(chemin); if (actuel.current === chemin) poser({ d, erreur: null, quand: Date.now() }); } catch (e) { if (actuel.current === chemin) poser((v) => ({ ...v, erreur: e.message })); }
  }, [chemin]);
  useEffect(() => {
    if (actuel.current !== chemin) { actuel.current = chemin; poser({ d: null, erreur: null, quand: 0 }); }
    charger();
    const m = setInterval(() => document.visibilityState === 'visible' && charger(), periode);
    const v = () => document.visibilityState === 'visible' && charger();
    document.addEventListener('visibilitychange', v);
    return () => { clearInterval(m); document.removeEventListener('visibilitychange', v); };
  }, [charger, periode, chemin]);
  return { ...etat, charger };
}

export const aller = (l) => { if (l !== location.pathname + location.hash) history.pushState(null, '', l); window.dispatchEvent(new Event('route')); scrollTo(0, 0); };
export function useRoute() {
  const [p, poser] = useState(location.pathname);
  useEffect(() => { const f = () => poser(location.pathname); addEventListener('popstate', f); addEventListener('route', f); return () => { removeEventListener('popstate', f); removeEventListener('route', f); }; }, []);
  return p;
}

export const argent = (n, devise = 'EUR', langue = 'fr-FR') => new Intl.NumberFormat(langue, { style: 'currency', currency: devise, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n ?? 0);
export const nombre = (n) => new Intl.NumberFormat('fr-FR').format(n ?? 0);
export const jour = (t) => t ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(t) : '';
export const heure = (t) => t ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(t) : '';
export function depuis(t) {
  if (!t) return 'jamais';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < -30) { const m = Math.ceil(-s / 60); return m < 60 ? `dans ${m} min` : `dans ${Math.round(m / 60)} h`; }
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return `il y a ${Math.floor(s / 86400)} j`;
}
export const ETATS = {
  nouvelle: ['À analyser', 'gris'], retenue: ['Retenue', 'violet'], refusee: ['Refusée', 'gris'], expiree: ['Expirée', 'gris'], candidatee: ['Candidatée', 'violet'], gagnee: ['Gagnée', 'vert'],
  prete: ['Prête', 'violet'], a_revoir: ['À relire', 'ambre'], envoi: ['Envoi en cours', 'ambre'], envoyee: ['Envoyée', 'gris'], perdue: ['Perdue', 'gris'], abandonnee: ['Abandonnée', 'gris'],
  a_confirmer: ['À confirmer', 'ambre'], en_attente: ['Infos manquantes', 'ambre'], en_production: ['En production', 'violet'], a_livrer: ['Prête à livrer', 'vert'], livree: ['Livrée', 'vert'], terminee: ['Terminée', 'gris'], annulee: ['Annulée', 'gris'],
  a_faire: ['En production', 'violet'], a_controler: ['Au contrôle', 'violet'], valide: ['Validé', 'vert'], bloque: ['Bloqué', 'rouge'],
  attente: ['En attente', 'gris'], encours: ['En cours', 'violet'], echec: ['En échec', 'rouge'],
};
export const TACHES = { chasser: 'Recherche de missions', analyser: 'Analyse d\'une mission', rediger: 'Rédaction d\'une candidature', envoyer: 'Envoi d\'un devis', repondre: 'Réponse à un client', relancer: 'Relances', planifier: 'Planification', produire: 'Production d\'un fichier', controler: 'Contrôle qualité', livrer: 'Livraison', bilan: 'Bilan du jour', sante: 'Contrôle de santé', entretien: 'Sauvegarde et nettoyage' };
export async function copier(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }
