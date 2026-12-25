// Doublures de test. L'IA simulée n'existe qu'ici : l'application n'en contient aucune.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { Noyau } from '../worker/noyau.js';

export const CODE = 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE';
const PAGE = (extra = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Atelier de poterie</title></head><body><h1>Cours du samedi</h1><p>Trois niveaux, une séance à 35 €.</p>${extra}<script>document.title='Atelier';</script></body></html>`;

export const ANALYSE = { langue: 'fr', categorie: 'Site web', resume: 'Page vitrine.', probleme: 'Pas de présence en ligne.', livrables: ['Une page HTML'], competences: ['HTML'], mode: 'ia', explication: 'Page statique.', heures: 4, complexite: 2, salariat: false, presence: false, interdit: false, budget_min: 100, budget_max: 200, devise: 'EUR', budget_type: 'forfait', risques: [], arnaque: false, probabilite: 0.3, questions: [] };

export function repondreIa(systeme, contenu, surcharge = {}) {
  if (systeme.includes('Tu qualifies')) return { ...ANALYSE, ...surcharge.analyse };
  if (systeme.includes('Tu écris la réponse')) {
    const prix = systeme.match(/exactement ce prix : (.+?), et/)[1], delai = systeme.match(/délai en jours : (\d+)/)[1];
    return { texte: surcharge.proposition ?? `Vous avez besoin d'une page claire pour votre atelier, avec vos cours du samedi et vos tarifs. Je vous propose une page unique, lisible sur téléphone, avec les trois niveaux de cours et les questions fréquentes. Elle sera livrée en un fichier prêt à mettre en ligne. Le prix est de ${prix} et le délai de ${delai} jours. Avez-vous déjà des photos de votre atelier pour illustrer la page ?`, livrables: ['Une page HTML'], questions: ['Avez-vous des photos ?'] };
  }
  if (systeme.includes('Tu découpes')) return { livrables: [{ agent: 'web', titre: 'Page vitrine', fichier: 'index.html', consigne: 'Créer la page de présentation complète.', criteres: ['Les tarifs sont affichés'] }], manques: [], ...surcharge.plan };
  if (systeme.includes('Tu produis un seul fichier')) return surcharge.production?.(contenu) ?? PAGE();
  if (systeme.includes('Tu contrôles')) return surcharge.controle?.(contenu) ?? { note: 9, criteres_remplis: true, inventions: [], defauts: [] };
  if (systeme.includes('Tu réponds aux clients')) return { intention: 'question', prix_demande: null, reponse: 'Oui, la page est lisible sur téléphone.', certain: true, ...surcharge.message };
  if (systeme.includes('Tu traduis l\'ordre')) return { action: 'inconnu', recherche: '', ...surcharge.commande };
  throw new Error('Consigne non prévue par le test');
}
export { PAGE };

export function creer(surcharge = {}, env = {}) {
  const base = new DatabaseSync(':memory:');
  const sql = { exec: (q, ...p) => ({ toArray: () => base.prepare(q).all(...p).map((l) => ({ ...l })) }) };
  const temps = { t: Date.UTC(2026, 11, 25, 9, 0) }, reveil = { t: null };
  const appels = [];
  const noyau = new Noyau({
    sql, horloge: () => temps.t,
    env: { CODE_INITIAL_SHA256: createHash('sha256').update(CODE.replace(/-/g, '')).digest('hex'), AI: { async run(modele, { messages }) {
      appels.push({ modele, messages });
      if (surcharge.panne) throw new Error(surcharge.panne);
      await surcharge.pendant?.(messages);
      const r = repondreIa(messages[0].content, messages[1].content, surcharge);
      return { choices: [{ message: { content: typeof r === 'string' ? r : JSON.stringify(r) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 500 } };
    } }, ...env },
    reveil: { lire: async () => reveil.t, poser: async (t) => { reveil.t = t; }, retirer: async () => { reveil.t = null; } },
  });
  const n = { noyau, db: noyau.db, temps, reveil, appels, surcharge, cookie: '' };
  // Coupe les sources réelles : les tests ne touchent jamais Internet.
  noyau.db.ecrire("INSERT INTO reglages(cle,valeur) VALUES('r.sourcesCoupees',?)", JSON.stringify(['himalayas', 'jobicy', 'remotive', 'remoteok', 'hackernews']));
  n.appel = async (methode, chemin, corps) => {
    const r = await noyau.repondre(new Request('https://agence.test/api' + chemin, { method: methode, headers: { cookie: n.cookie, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : methode === 'POST' ? '{}' : undefined }));
    const c = r.headers.get('set-cookie');
    if (c) n.cookie = c.split(';')[0];
    const type = r.headers.get('content-type') ?? '';
    return { statut: r.status, entetes: r.headers, corps: type.includes('json') ? await r.json() : await r.text() };
  };
  n.connecter = () => n.appel('POST', '/connexion', { code: CODE });
  n.tourner = async (tours = 12) => { for (let i = 0; i < tours; i++) { await noyau.travailler(); temps.t += 2000; } };
  n.ouvrirVitrine = () => n.appel('POST', '/reglages', { vitrine: true, nomAgence: 'Test', responsable: 'R', siret: '1', adresse: 'A', email: 'a@b.fr' });
  return n;
}
