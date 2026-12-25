import { z } from 'zod';
import { json } from './base.js';

const nombre = (min, max) => z.coerce.number().min(min).max(max);
const texte = (max) => z.string().trim().max(max);

export const schemaReglages = z.object({
  // Prix et engagements
  tarifHoraire: nombre(5, 300).default(25),
  prixMinimum: nombre(5, 5000).default(30),
  remiseMax: nombre(0, 50).default(15),
  margeMin: nombre(0, 90).default(30),
  engagementMax: nombre(10, 20000).default(500),
  commandesMax: nombre(1, 30).default(3),
  heuresParJour: nombre(1, 16).default(4),
  candidaturesParJour: nombre(1, 100).default(20),
  // Automatismes
  productionAuto: z.boolean().default(true),
  livraisonAuto: z.boolean().default(false),
  reponseAuto: z.boolean().default(true),
  zones: texte(300).default('France, Europe, EU, EMEA, Worldwide, Anywhere, Global, Remote'),
  sourcesCoupees: z.array(z.string().max(30)).max(20).default([]),
  // IA
  neuronesParJour: nombre(100, 10000).default(7500),
  modeleSimple: texte(100).default('@cf/zai-org/glm-4.7-flash'),
  modeleAvance: texte(100).default('@cf/openai/gpt-oss-120b'),
  // Identité : obligatoire avant d'ouvrir la vitrine publique
  nomAgence: texte(60).default(''),
  presentation: texte(600).default(''),
  responsable: texte(100).default(''),
  siret: texte(20).default(''),
  adresse: texte(200).default(''),
  email: texte(120).default(''),
  vitrine: z.boolean().default(false),
});

export function lireReglages(db) {
  const brut = Object.fromEntries(db.tous("SELECT cle, valeur FROM reglages WHERE cle LIKE 'r.%'").map((l) => [l.cle.slice(2), json(l.valeur)]));
  return schemaReglages.parse(brut);
}

export function ecrireReglages(db, changements) {
  const connus = Object.fromEntries(Object.entries(changements).filter(([c]) => c in schemaReglages.shape));
  const suivant = schemaReglages.parse({ ...lireReglages(db), ...connus });
  if (suivant.vitrine) {
    const manque = ['nomAgence', 'responsable', 'siret', 'adresse', 'email'].filter((c) => !suivant[c]);
    if (manque.length) throw new Refus(`Pour ouvrir la vitrine, il manque : ${manque.join(', ')}. Ces mentions sont obligatoires pour vendre en France.`);
  }
  for (const cle of Object.keys(connus)) ecrireValeur(db, 'r.' + cle, suivant[cle]);
  return suivant;
}

export const lireValeur = (db, cle, defaut = null) => json(db.un('SELECT valeur FROM reglages WHERE cle=?', cle)?.valeur, defaut);
export const ecrireValeur = (db, cle, v) => db.ecrire('INSERT INTO reglages(cle,valeur) VALUES(?,?) ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur', cle, JSON.stringify(v));

// Erreur destinée à l'utilisateur : son texte est affiché tel quel.
export class Refus extends Error { constructor(message, statut = 400) { super(message); this.statut = statut; } }
