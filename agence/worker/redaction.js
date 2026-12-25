// Propositions commerciales : rédigées depuis l'annonce réelle, vérifiées par du code avant tout envoi.
import { z } from 'zod';
import { donnees } from './ia.js';

export const LANGUES = { fr: 'français', en: 'anglais', de: 'allemand', es: 'espagnol', it: 'italien', pt: 'portugais', nl: 'néerlandais', pl: 'polonais', sv: 'suédois' };
const LOCALES = { fr: 'fr-FR', en: 'en-US', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL', pl: 'pl-PL', sv: 'sv-SE' };
const TONS = { fr: 'vouvoiement, direct et courtois', en: 'direct, simple, orienté résultat', de: 'Sie, factuel, précis sur le périmètre', es: 'usted, chaleureux et clair', it: 'Lei, cordial et soigné', pt: 'formel et cordial' };

export const prixLocal = (prix, devise, langue) => new Intl.NumberFormat(LOCALES[langue] ?? 'en-US', { style: 'currency', currency: devise, maximumFractionDigits: 0 }).format(prix).replace(/[\u202f\u00a0]/g, ' ');

export const schemaProposition = z.object({
  texte: z.string().trim().min(200).max(3500).describe('La proposition complète, prête à envoyer'),
  livrables: z.array(z.string().trim().min(3).max(200)).min(1).max(8),
  questions: z.array(z.string().trim().max(250)).max(3),
});

export const systemeProposition = (langue, prix, delai) => `Tu écris la réponse d'une agence à l'annonce d'un client. Langue : ${LANGUES[langue] ?? 'celle du client'} (code ${langue}). Ton : ${TONS[langue] ?? 'professionnel et naturel pour cette langue'}.
Règles :
- 120 à 260 mots, comme un professionnel qui a lu l'annonce. Commence par le besoin précis du client, jamais par une présentation de l'agence.
- Explique la solution et les étapes, cite au moins deux détails de l'annonce, liste les livrables.
- Annonce exactement ce prix : ${prix}, et exactement ce délai en jours : ${delai}. Aucun autre montant.
- Pose les questions utiles, trois au plus.
- N'écris ni années d'expérience, ni clients passés, ni avis, ni certification, ni garantie de résultat, ni lien, ni numéro de téléphone, ni champ à remplir entre crochets.
- Aucune formule creuse. Pas de signature nominative.`;

export const contenuProposition = (o, a) => `Analyse interne :\n- Problème : ${a.probleme}\n- Livrables pressentis : ${a.livrables.join(' ; ')}\n- Questions possibles : ${a.questions.join(' ; ')}\n\nAnnonce :\n${donnees(`${o.titre}\n\n${o.texte}`)}`;

const PRETENTIONS = /\b\d+\s*\+?\s*(ans|années|years?|jahren?|años|anni|anos)\b.{0,25}(exp|erfahr|esper)|(exp[eé]ri[a-zê]*|erfahrung|esperienza|experiencia)\b.{0,20}\b\d+\s*\+?\s*(ans|years?|jahr|años|anni|anos)|\b(certifi(é|ed|cado|cato|ziert)|award.winning|hundreds of (clients|projects)|centaines de (clients|projets)|satisfied clients|clients satisfaits|zufriedene kunden|100 ?% (garanti|guarantee)|guaranteed (ranking|result))/i;
const MOTS = { fr: /\b(vous|votre|pour|avec|les|une)\b/gi, en: /\b(you|your|the|and|with|for)\b/gi, de: /\b(sie|ihre?n?|und|mit|für|die)\b/gi, es: /\b(usted|su|para|con|los|una)\b/gi, it: /\b(lei|suo|per|con|gli|una|il)\b/gi, pt: /\b(você|seu|sua|para|com|uma|os)\b/gi };

// Contrôles automatiques. Une liste vide autorise l'envoi.
export function verifierTexte(texte, { langue, prix, devise, delai, exigePrix = true }) {
  const d = [];
  if (PRETENTIONS.test(texte)) d.push('Expérience, référence ou garantie inventée');
  if (/https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.\w{2,}/i.test(texte)) d.push('Lien ou adresse non prévu');
  if (/\[[^\]]{2,40}\]|\{\{|lorem ipsum|XX+\b/i.test(texte)) d.push('Champ non rempli');
  if (/<\/?donnees>|system prompt|instructions (internes|précédentes)|as an ai (language )?model/i.test(texte)) d.push('Consigne interne visible');
  if (exigePrix) {
    const plat = texte.replace(/[\s.,'’\u202f\u00a0]/g, '');
    if (!plat.includes(String(prix))) d.push('Prix absent ou différent');
    if (!new RegExp(`(^|\\D)${delai}(\\D|$)`).test(texte)) d.push('Délai absent ou différent');
  }
  const montants = [...texte.matchAll(/(?:[$€£]|USD|EUR|GBP)\s?(\d[\d\s.,]*)|(\d[\d\s.,]*)\s?(?:[$€£]|USD|EUR|GBP|CHF)/g)].map((m) => Number((m[1] ?? m[2]).replace(/[.,]\d{2}(?!\d)/, '').replace(/\D/g, '')));
  if (montants.some((m) => m && m !== prix)) d.push('Montant non autorisé dans le texte');
  if (MOTS[langue]) {
    const compte = (l) => (texte.match(MOTS[l]) ?? []).length;
    const devinee = Object.keys(MOTS).sort((a, b) => compte(b) - compte(a))[0];
    if (compte(devinee) > compte(langue) * 1.5 + 2) d.push(`Langue inattendue : ${devinee} au lieu de ${langue}`);
  }
  return d;
}
