// Intelligence commerciale : l'IA comprend l'annonce, le code décide et calcule. Aucun prix ne sort de l'IA.
import { z } from 'zod';
import { json } from './base.js';
import { donnees } from './ia.js';
import { CAPACITES } from './agents.js';

const texte = (max) => z.string().transform((t) => t.trim().slice(0, max));
const liste = (n, max = 200) => z.array(texte(max)).transform((l) => l.filter(Boolean).slice(0, n));

export const schemaAnalyse = z.object({
  langue: z.string().regex(/^[a-z]{2}$/).describe('Langue du client, code à deux lettres'),
  categorie: texte(60).describe('Catégorie de prestation, en français'),
  resume: texte(400).describe('Résumé en français, deux phrases'),
  probleme: texte(300).describe('Problème réel du client, en français'),
  livrables: liste(8),
  competences: liste(10, 60),
  mode: z.enum(['ia', 'assiste', 'impossible']).describe('ia : toute la mission tient dans les capacités listées. assiste : faisable avec l\'aide d\'un humain ou d\'un outil externe. impossible : hors de portée'),
  explication: texte(400).describe('Pourquoi ce mode, en français'),
  heures: z.number().min(0.5).max(2000).describe('Heures de travail d\'un freelance expérimenté'),
  complexite: z.number().int().min(1).max(5),
  salariat: z.boolean().describe('Vrai si c\'est un poste salarié, à temps plein ou de longue durée, et non une mission'),
  presence: z.boolean().describe('Vrai si une présence physique, une nationalité ou un lieu précis est exigé'),
  interdit: z.boolean().describe('Vrai si la mission est illégale, trompeuse, dangereuse ou contourne les règles d\'un service'),
  budget_min: z.number().nonnegative().nullable(),
  budget_max: z.number().nonnegative().nullable(),
  devise: z.string().regex(/^[A-Z]{3}$/).nullable(),
  budget_type: z.enum(['forfait', 'horaire', 'mensuel', 'annuel', 'inconnu']),
  risques: liste(6),
  arnaque: z.boolean().describe('Vrai si l\'annonce présente des signes d\'arnaque : paiement anticipé, travail gratuit, contact hors plateforme, coordonnées bancaires'),
  probabilite: z.number().min(0).max(1).describe('Chance estimée d\'être choisi pour une agence nouvelle, sans avis client'),
  questions: liste(3),
});

export const systemeAnalyse = `Tu qualifies des demandes de clients pour une agence dont voici les capacités de production :
${CAPACITES}
Une mission inhabituelle n'est pas un motif de refus : juge seulement si elle est réalisable. Ne recopie un budget que s'il est écrit dans l'annonce, sinon mets null. Sois prudent sur les heures et la probabilité.`;

export const contenuAnalyse = (o) => donnees(`Titre : ${o.titre}\nPlateforme : ${o.source}\nBudget affiché : ${o.budget_min ?? '?'} à ${o.budget_max ?? '?'} ${o.devise ?? ''} ${o.budget_type ?? ''}\n\n${o.texte}`);

// Taux indicatifs pour comparer des budgets. Les revenus réels sont toujours saisis en euros encaissés.
export const TAUX_EUR = { EUR: 1, USD: 0.86, GBP: 1.15, CHF: 1.07, CAD: 0.62, AUD: 0.57, INR: 0.0097, BRL: 0.16, MXN: 0.047, PLN: 0.235, SEK: 0.091, NOK: 0.085, DKK: 0.134, JPY: 0.0055, SGD: 0.66, NZD: 0.5 };
export const COMMISSIONS = { vitrine: 0, freelancer: 10, upwork: 10, fiverr: 20, comeup: 20, peopleperhour: 20, malt: 10, guru: 9 };
const DEVISE_LANGUE = { en: 'USD', fr: 'EUR', de: 'EUR', es: 'EUR', it: 'EUR', pt: 'EUR' };

const arrondir = (n) => (n >= 1000 ? Math.round(n / 50) * 50 : n >= 100 ? Math.round(n / 10) * 10 : Math.round(n / 5) * 5);

// Prix, coût et marge. Le budget du client borne le prix, le plancher protège la marge.
export function chiffrer(a, source, r) {
  const devise = a.devise in TAUX_EUR ? a.devise : DEVISE_LANGUE[a.langue] ?? 'USD';
  const taux = TAUX_EUR[devise];
  const commission = COMMISSIONS[source] ?? 0;
  // L'agence produit en mode IA : le coût retenu est le temps de contrôle humain, estimé à 15 % des heures, ou 60 % en mode assisté.
  const coutEur = a.heures * r.tarifHoraire * (a.mode === 'ia' ? 0.15 : 0.6);
  const viseEur = Math.max(r.prixMinimum, a.heures * r.tarifHoraire);
  const plancherEur = Math.max(r.prixMinimum, coutEur / (1 - r.margeMin / 100) / (1 - commission / 100));
  const facteur = a.budget_type === 'horaire' ? a.heures : a.budget_type === 'forfait' || a.budget_type === 'inconnu' ? 1 : null;
  const max = a.budget_max ?? a.budget_min, min = a.budget_min;
  const budgetEur = facteur && max ? max * facteur * taux : null;
  const basEur = facteur && min ? min * facteur * taux : null;
  let prixEur = viseEur;
  if (budgetEur) prixEur = Math.min(Math.max(prixEur, basEur ?? 0), budgetEur);
  prixEur = Math.max(prixEur, Math.min(plancherEur, budgetEur ?? plancherEur));
  let prix = arrondir(prixEur / taux);
  if (budgetEur && prix * taux > budgetEur) prix = Math.floor(budgetEur / taux);
  prixEur = prix * taux;
  const net = prixEur * (1 - commission / 100);
  const delai = Math.max(1, Math.ceil(a.heures / r.heuresParJour) + 1);
  return { prix, devise, prixEur: Math.round(prixEur), budgetEur: budgetEur && Math.round(budgetEur), coutEur: Math.round(coutEur), commission, netEur: Math.round(net), margeEur: Math.round(net - coutEur), marge: net > 0 ? Math.round((net - coutEur) / net * 100) : 0, plancher: Math.ceil(Math.max(plancherEur, prixEur * (1 - r.remiseMax / 100)) / taux), delai };
}

// Amélioration continue : l'estimation de l'IA pèse comme dix candidatures, puis les résultats réels prennent le dessus.
export const probabiliteApprise = (p, { envoyees = 0, gagnees = 0 } = {}) => (p * 10 + gagnees) / (10 + envoyees);

export function decider(a, o, r, maintenant) {
  const c = chiffrer(a, o.source, r);
  const refus = (raison) => ({ etat: 'refusee', raison, score: 0, ...c });
  if (o.expire && o.expire < maintenant) return refus('Annonce expirée.');
  if (a.interdit) return refus('Mission illégale, trompeuse ou contraire aux règles d\'un service.');
  if (a.arnaque) return refus('Signes d\'arnaque : ' + (a.risques[0] ?? 'annonce suspecte') + '.');
  if (a.salariat) return refus('Poste salarié ou de longue durée, pas une mission.');
  if (a.presence) return refus('Présence physique, nationalité ou lieu précis exigé.');
  if (a.mode === 'impossible') return refus('Hors de portée des outils disponibles : ' + a.explication);
  if (c.budgetEur && c.budgetEur < r.prixMinimum) return refus(`Budget trop bas : environ ${c.budgetEur} € pour un minimum de ${r.prixMinimum} €.`);
  if (c.marge < r.margeMin) return refus(`Marge estimée de ${c.marge} %, sous ton minimum de ${r.margeMin} %.`);
  const score = Math.round(100 * (0.35 * a.probabilite + 0.25 * (a.mode === 'ia' ? 1 : 0.4) + 0.2 * Math.min(1, c.margeEur / 400) + 0.1 * (1 - (a.complexite - 1) / 4) + 0.1 * (c.budgetEur ? 1 : 0.4)) - Math.min(15, a.risques.length * 3));
  return { etat: 'retenue', raison: a.mode === 'ia' ? 'Réalisable par l\'équipe IA.' : 'Réalisable avec ton aide : ' + a.explication, score: Math.max(1, Math.min(100, score)), ...c };
}

// Même mission publiée deux fois, ou sur deux plateformes : même empreinte.
export async function empreinteMission(o) {
  const base = (o.titre + '|' + o.texte.slice(0, 600)).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base)))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function enregistrer(db, source, m, fictif = 0) {
  const t = db.maintenant();
  if (!m?.titre || !m.texte || (m.expire && m.expire < t) || (m.publie && m.publie < t - 45 * 86400_000)) return null;
  const empreinte = (fictif ? 'fictif' + t : '') + await empreinteMission(m);
  if (db.un('SELECT id FROM opportunites WHERE empreinte=? OR (url IS NOT NULL AND url=?)', empreinte, m.url ?? '')) return null;
  const url = /^https:\/\//.test(m.url ?? '') ? m.url : null;
  return db.inserer('opportunites', { source, url, titre: m.titre.slice(0, 200), texte: m.texte.slice(0, 7000), client: m.client?.slice(0, 100) ?? null, client_id: m.client_id ?? null, budget_min: m.budget_min ?? null, budget_max: m.budget_max ?? null, devise: m.devise ?? null, budget_type: m.budget_type ?? null, publie: m.publie ?? null, expire: m.expire ?? null, empreinte, fictif, cree: t, maj: t });
}

export const lireMission = (db, id) => {
  const o = db.un('SELECT * FROM opportunites WHERE id=?', id);
  return o && { ...o, analyse: json(o.analyse), decision: json(o.decision) };
};
