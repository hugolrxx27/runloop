// Commandes en langage naturel. Des règles simples d'abord ; l'IA ne fait que choisir une action dans une liste fermée.
import { z } from 'zod';
import { donnees } from './ia.js';

export const ACTIONS = {
  chasser: 'Chercher de nouvelles missions maintenant',
  pause: 'Mettre en pause les candidatures et les actions commerciales',
  reprendre: 'Reprendre les opérations',
  arret: 'Arrêt d\'urgence : tout interrompre',
  rentables: 'Montrer les missions les plus rentables',
  bilan: 'Faire le bilan de la journée',
  pourquoi_refus: 'Expliquer pourquoi une mission a été refusée',
  etat: 'Donner l\'état du système',
  erreurs: 'Montrer les tâches en erreur',
  finances: 'Résumer les finances',
  commandes: 'Résumer les commandes en cours',
  inconnu: 'Aucune action ne correspond',
};
// Demandent une confirmation dans l'app avant d'être exécutées.
export const A_CONFIRMER = ['reprendre'];

const REGLES = [
  [/pourquoi.*(refus|rejet|écart|ecart)/, 'pourquoi_refus'],
  [/(arr[eê]te|stoppe|coupe).*(tout|toutes)|arr[eê]t d.urgence|emergency|^stop$/, 'arret'],
  [/\bpause\b|suspen/, 'pause'],
  [/repren|relance (tout|l.agence|les op)|resume/, 'reprendre'],
  [/(analyse|cherche|trouve|scanne|lance).*(mission|annonce|opportunit|client)/, 'chasser'],
  [/rentable|meilleure/, 'rentables'],
  [/bilan|r[ée]sum[ée] (de la|du) jour/, 'bilan'],
  [/erreur|[ée]chec|bloqu/, 'erreurs'],
  [/financ|b[ée]n[ée]fice|revenu|gagn[ée] combien|argent/, 'finances'],
  [/commande|production/, 'commandes'],
  [/[ée]tat|[çc]a tourne|fonctionne/, 'etat'],
];

export const parRegle = (t) => {
  const p = t.toLowerCase().trim();
  // Une négation change le sens : on laisse l'IA trancher.
  if (/\bne\b|\bn'|\bpas\b|\bsans\b/.test(p)) return null;
  return REGLES.find(([r]) => r.test(p))?.[1] ?? null;
};
export const schemaCommande = z.object({ action: z.enum(Object.keys(ACTIONS)), recherche: z.string().max(80).describe('Mots qui désignent une mission précise, sinon vide') });
export const systemeCommande = `Tu traduis l'ordre du propriétaire de l'agence en une seule action de cette liste :\n${Object.entries(ACTIONS).map(([k, v]) => `- ${k} : ${v}`).join('\n')}\nEn cas de doute, choisis inconnu.`;
export const contenuCommande = (t) => donnees(t, 300);
