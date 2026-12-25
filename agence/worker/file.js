// File de tâches persistante : priorités, délais progressifs, file d'échec, reprise après coupure.
import { json } from './base.js';

export const ESSAIS_MAX = 5;
export const COMMERCIALES = ['chasser', 'analyser', 'rediger', 'envoyer', 'repondre', 'relancer'];
const PRIORITES = { repondre: 1, envoyer: 2, planifier: 2, produire: 3, controler: 3, livrer: 2, rediger: 4, analyser: 5, chasser: 5, relancer: 6, bilan: 6, entretien: 7, sante: 1 };

// Levée quand une limite temporaire (quota, pause) empêche la tâche : elle est reportée sans compter d'essai.
export class Report extends Error { constructor(message, jusqua) { super(message); this.jusqua = jusqua; } }
// Levée quand recommencer ne servirait à rien : la tâche part directement en file d'échec.
export class Definitif extends Error {}

export function ajouter(db, type, charge = {}, { cle = null, apres = 0 } = {}) {
  const t = db.maintenant();
  return db.ecrire('INSERT OR IGNORE INTO taches(type,charge,priorite,apres,cle,cree,maj) VALUES(?,?,?,?,?,?,?)', type, JSON.stringify(charge), PRIORITES[type] ?? 5, apres || t, cle, t, t) > 0;
}

export function prendre(db, mode) {
  if (mode === 'arret') return null;
  const exclues = mode === 'pause' ? COMMERCIALES : [];
  const l = db.un(`UPDATE taches SET etat='encours', essais=essais+1, maj=? WHERE id=(SELECT id FROM taches WHERE etat='attente' AND apres<=? ${exclues.length ? `AND type NOT IN (${exclues.map(() => '?').join(',')})` : ''} ORDER BY priorite, id LIMIT 1) RETURNING *`, db.maintenant(), db.maintenant(), ...exclues);
  return l && { ...l, charge: json(l.charge, {}) };
}

export function terminer(db, tache, resultat = '') {
  db.ecrire("UPDATE taches SET etat='faite', erreur=NULL, resultat=?, maj=? WHERE id=?", String(resultat).slice(0, 300), db.maintenant(), tache.id);
}

// Renvoie vrai si la tâche est abandonnée en file d'échec.
export function echouer(db, tache, erreur) {
  const t = db.maintenant(), texte = String(erreur?.message ?? erreur).slice(0, 400);
  if (erreur instanceof Report) {
    db.ecrire("UPDATE taches SET etat='attente', essais=MAX(0,essais-1), apres=?, erreur=?, maj=? WHERE id=?", erreur.jusqua ?? t, texte, t, tache.id);
    return false;
  }
  const fin = erreur instanceof Definitif || tache.essais >= ESSAIS_MAX;
  // 1, 4, 16 puis 64 minutes.
  db.ecrire('UPDATE taches SET etat=?, apres=?, erreur=?, maj=? WHERE id=?', fin ? 'echec' : 'attente', t + 60_000 * 4 ** (tache.essais - 1), texte, t, tache.id);
  return fin;
}

// Une seule boucle exécute les tâches : au réveil, toute tâche « en cours » a été coupée net.
export function reprendreCoupees(db) {
  const t = db.maintenant();
  db.ecrire("UPDATE taches SET etat='echec', erreur='Interrompue à chaque essai', maj=? WHERE etat='encours' AND essais>=?", t, ESSAIS_MAX);
  return db.ecrire("UPDATE taches SET etat='attente', apres=?, erreur='Reprise après une coupure', maj=? WHERE etat='encours'", t, t);
}

export function relancer(db, id) {
  const t = db.maintenant();
  return db.ecrire("UPDATE taches SET etat='attente', essais=0, apres=?, maj=? WHERE id=? AND etat='echec'", t, t, id) > 0;
}

export function prochaine(db, mode) {
  if (mode === 'arret') return null;
  const exclues = mode === 'pause' ? COMMERCIALES : [];
  return db.un(`SELECT MIN(apres) AS t FROM taches WHERE etat='attente' ${exclues.length ? `AND type NOT IN (${exclues.map(() => '?').join(',')})` : ''}`, ...exclues)?.t ?? null;
}
