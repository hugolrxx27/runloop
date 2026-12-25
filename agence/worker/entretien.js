// Bilan, contrôle de santé, sauvegardes, nettoyage.
import { json, jourParis } from './base.js';
import { ajouter } from './file.js';
import { Moteur, OUVERTES } from './moteur.js';
import { lireReglages, lireValeur, ecrireValeur, Refus } from './reglages.js';
import { CONNECTEURS, AUTOMATIQUES } from './connecteurs/index.js';

const JOUR = 86400_000;
const TABLES = ['clients', 'opportunites', 'candidatures', 'messages', 'commandes', 'livrables', 'finances', 'bilans'];

// Chiffres réels uniquement : tout ce qui vient de la démonstration est exclu.
export function chiffres(db, depuis = 0) {
  const n = (q, ...p) => db.un(q, ...p).n ?? 0;
  const eur = (type) => Math.round(n('SELECT COALESCE(SUM(montant_eur),0) AS n FROM finances WHERE fictif=0 AND type=? AND cree>=?', type, depuis) * 100) / 100;
  const f = { signe: eur('signe'), encaisse: eur('encaisse'), commission: eur('commission'), depense: eur('depense') };
  return {
    detectees: n('SELECT COUNT(*) AS n FROM opportunites WHERE fictif=0 AND cree>=?', depuis),
    retenues: n("SELECT COUNT(*) AS n FROM opportunites WHERE fictif=0 AND etat IN ('retenue','candidatee','gagnee') AND cree>=?", depuis),
    pretes: n("SELECT COUNT(*) AS n FROM candidatures WHERE fictif=0 AND etat IN ('prete','a_revoir')"),
    envoyees: n('SELECT COUNT(*) AS n FROM candidatures WHERE fictif=0 AND envoyee>=?', Math.max(1, depuis)),
    reponses: n('SELECT COUNT(*) AS n FROM candidatures WHERE fictif=0 AND repondue>=?', Math.max(1, depuis)),
    gagnees: n('SELECT COUNT(*) AS n FROM commandes WHERE fictif=0 AND cree>=?', depuis),
    enCours: n(`SELECT COUNT(*) AS n FROM commandes WHERE fictif=0 AND etat IN ${OUVERTES}`),
    livrees: n("SELECT COUNT(*) AS n FROM commandes WHERE fictif=0 AND etat IN ('livree','terminee') AND cree>=?", depuis),
    ...f, attendu: attendu(db), benefice: Math.round((f.encaisse - f.commission - f.depense) * 100) / 100,
  };
}

export const attendu = (db) => Math.round(db.un("SELECT COALESCE(SUM(MAX(0, s - e)),0) AS n FROM (SELECT SUM(CASE WHEN type='signe' THEN montant_eur ELSE 0 END) AS s, SUM(CASE WHEN type='encaisse' THEN montant_eur ELSE 0 END) AS e FROM finances f WHERE f.fictif=0 AND commande_id IS NOT NULL AND EXISTS(SELECT 1 FROM commandes c WHERE c.id=f.commande_id AND c.etat!='annulee') GROUP BY commande_id)").n * 100) / 100;

export function phraseBilan(c) {
  const p = (n, s, pl) => `${n} ${n > 1 ? pl : s}`;
  return `${p(c.detectees, 'mission détectée', 'missions détectées')}, ${p(c.retenues, 'retenue', 'retenues')}, ${p(c.envoyees, 'candidature envoyée', 'candidatures envoyées')}, ${p(c.reponses, 'réponse', 'réponses')}, ${p(c.gagnees, 'commande gagnée', 'commandes gagnées')}. Encaissé : ${c.encaisse} €. ${c.pretes ? `${p(c.pretes, 'candidature t\'attend', 'candidatures t\'attendent')}.` : 'Rien ne t\'attend.'}`;
}

Object.assign(Moteur.prototype, {
  t_bilan() {
    const { db } = this, t = db.maintenant(), c = chiffres(db, t - JOUR);
    db.ecrire('INSERT OR REPLACE INTO bilans(jour,contenu,cree) VALUES(?,?,?)', jourParis(t), JSON.stringify(c), t);
    this.alerter('info', 'Bilan du jour', phraseBilan(c), '/statistiques');
    return 'Bilan enregistré';
  },
  t_sante() {
    const { db } = this, t = db.maintenant(), dernier = lireValeur(db, 'sante', 0);
    const echecs = db.un("SELECT COUNT(*) AS n FROM taches WHERE etat='echec' AND maj>=?", dernier).n;
    if (echecs) this.alerter('erreur', `${echecs} tâche${echecs > 1 ? 's' : ''} en échec`, 'À relancer ou à examiner dans Sécurité.', '/securite');
    const part = this.ia.consommes() / lireReglages(db).neuronesParJour;
    if (part > 0.9) this.alerter('attention', 'Budget IA presque épuisé', 'Les nouvelles analyses reprendront après minuit UTC.', '/parametres', 'budget');
    for (const s of db.tous('SELECT * FROM sources WHERE erreur IS NOT NULL')) if (t - (s.dernier ?? 0) > 2 * JOUR) this.alerter('attention', `${CONNECTEURS[s.id]?.nom ?? s.id} ne répond plus`, s.erreur, '/parametres', 'source:' + s.id, JOUR);
    ecrireValeur(db, 'sante', t);
    return 'Contrôle fait';
  },
  t_entretien() {
    const { db } = this, t = db.maintenant();
    sauvegarder(db, 'quotidienne');
    db.ecrire("UPDATE opportunites SET etat='expiree', raison='Annonce expirée.', maj=? WHERE etat IN ('nouvelle','retenue') AND expire<?", t, t);
    db.ecrire("UPDATE candidatures SET etat='abandonnee', maj=? WHERE etat IN ('prete','a_revoir') AND (cree<? OR opportunite_id IN (SELECT id FROM opportunites WHERE etat='expiree'))", t, t - 21 * JOUR);
    db.ecrire("UPDATE candidatures SET etat='perdue', maj=? WHERE etat='envoyee' AND envoyee<?", t, t - 45 * JOUR);
    db.ecrire("DELETE FROM taches WHERE etat='faite' AND maj<?", t - 7 * JOUR);
    db.ecrire("DELETE FROM taches WHERE etat='echec' AND maj<?", t - 30 * JOUR);
    db.ecrire("DELETE FROM opportunites WHERE etat IN ('refusee','expiree') AND maj<? AND id NOT IN (SELECT opportunite_id FROM candidatures)", t - 60 * JOUR);
    for (const [table, jours] of [['journal', 90], ['alertes', 60], ['cache_ia', 30]]) db.ecrire(`DELETE FROM ${table} WHERE cree<?`, t - jours * JOUR);
    db.ecrire('DELETE FROM sessions WHERE expire<?', t);
    return 'Nettoyage et sauvegarde faits';
  },
});

export function exporter(db) {
  return { version: 1, date: new Date(db.maintenant()).toISOString(), reglages: lireReglages(db), tables: Object.fromEntries(TABLES.map((n) => [n, db.tous(n === 'opportunites' ? "SELECT * FROM opportunites WHERE etat NOT IN ('refusee','expiree','nouvelle')" : `SELECT * FROM ${n}`)])) };
}

export function sauvegarder(db, motif) {
  const e = exporter(db);
  let contenu = JSON.stringify(e);
  // Une ligne SQLite est limitée à 8 Mo ici : au-delà, les fichiers livrés sortent de la copie et restent dans la base.
  if (contenu.length > 3_500_000) { e.tables.livrables = e.tables.livrables.map((l) => ({ ...l, contenu: null })); e.partielle = true; contenu = JSON.stringify(e); }
  const id = db.inserer('sauvegardes', { motif, contenu, cree: db.maintenant() });
  db.ecrire('DELETE FROM sauvegardes WHERE id NOT IN (SELECT id FROM sauvegardes ORDER BY id DESC LIMIT 10)');
  return id;
}

export function restaurer(db, id) {
  const s = json(db.un('SELECT contenu FROM sauvegardes WHERE id=?', id)?.contenu);
  if (s?.version !== 1) throw new Refus('Sauvegarde introuvable ou illisible.');
  if (s.partielle) throw new Refus('Cette sauvegarde ne contient pas les fichiers livrés : la restaurer les effacerait.');
  sauvegarder(db, 'avant restauration');
  for (const n of TABLES) {
    const colonnes = new Set(db.tous(`SELECT name FROM pragma_table_info('${n}')`).map((c) => c.name));
    db.ecrire(n === 'opportunites' ? "DELETE FROM opportunites WHERE etat NOT IN ('refusee','expiree','nouvelle')" : `DELETE FROM ${n}`);
    for (const l of s.tables[n]) {
      const cles = Object.keys(l).filter((c) => colonnes.has(c));
      db.ecrire(`INSERT OR REPLACE INTO ${n}(${cles.join(',')}) VALUES(${cles.map(() => '?').join(',')})`, ...cles.map((c) => l[c]));
    }
  }
  // Les tâches parlaient de l'état d'avant : seules celles qui restent valables repartent.
  db.ecrire("DELETE FROM taches WHERE etat IN ('attente','encours')");
  for (const c of db.tous("SELECT id FROM commandes WHERE etat='en_production'")) relancerProduction(db, c.id);
}

export function relancerProduction(db, id) {
  const t = db.maintenant(), l = db.tous("SELECT id, version, etat FROM livrables WHERE commande_id=? AND etat!='valide'", id);
  if (!db.un('SELECT id FROM livrables WHERE commande_id=?', id)) ajouter(db, 'planifier', { id }, { cle: `planifier:${id}:${t}` });
  for (const x of l) {
    if (x.etat === 'a_controler') { ajouter(db, 'controler', { id: x.id }, { cle: `controler:${x.id}:${t}` }); continue; }
    if (x.etat === 'bloque') db.modifier('livrables', x.id, { etat: 'a_faire', maj: t });
    ajouter(db, 'produire', { id: x.id }, { cle: `produire:${x.id}:${t}` });
  }
}

export { AUTOMATIQUES };
