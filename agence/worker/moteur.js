// Ce que fait chaque tâche. Une tâche est courte, reprenable, et vérifie l'arrêt d'urgence après chaque attente.
import { json, jourParis } from './base.js';
import { Definitif, Report, ajouter, COMMERCIALES } from './file.js';
import { lireReglages, lireValeur } from './reglages.js';
import { CONNECTEURS } from './connecteurs/index.js';
import { autorise } from './connecteurs/freelancer.js';
import { schemaAnalyse, systemeAnalyse, contenuAnalyse, decider, enregistrer, lireMission, probabiliteApprise, TAUX_EUR } from './commerce.js';
import { schemaProposition, systemeProposition, contenuProposition, verifierTexte, prixLocal } from './redaction.js';
import * as cl from './clients.js';
import * as pr from './production.js';
import { controler, deballer, extension } from './controles.js';
import { AGENTS } from './agents.js';

export const OUVERTES = "('a_confirmer','en_attente','en_production','a_livrer')";
const enEur = (prix, devise) => Math.round(prix * (TAUX_EUR[devise] ?? 1) * 100) / 100;

export class Moteur {
  constructor({ db, env, ia, alerter }) { Object.assign(this, { db, env, ia, alerter }); }

  get r() { return lireReglages(this.db); }

  executer(t) {
    const f = this['t_' + t.type];
    if (!f) throw new Definitif('Type de tâche inconnu : ' + t.type);
    this.tache = t;
    return f.call(this, t.charge);
  }

  // À appeler après chaque attente et avant toute écriture ou tout envoi.
  verifier() {
    const mode = lireValeur(this.db, 'mode', 'marche');
    if (mode === 'arret' || (mode === 'pause' && COMMERCIALES.includes(this.tache.type))) throw new Report(mode === 'arret' ? 'Interrompue par l\'arrêt d\'urgence' : 'Suspendue par la pause', this.db.maintenant());
  }

  async penser(usage, options) { const v = await this.ia.demander(usage, options); this.verifier(); return v; }

  // ————— Prospection —————
  async t_chasser({ source, tour = 0 }) {
    const c = CONNECTEURS[source];
    if (!c?.chercher) throw new Definitif('Source sans recherche automatique');
    if (c.autorise && !c.autorise(this.env)) throw new Definitif(c.regle);
    const t = this.db.maintenant();
    this.db.ecrire('INSERT OR IGNORE INTO sources(id) VALUES(?)', source);
    let missions;
    try { missions = await c.chercher(tour, this.env); } catch (e) { this.db.ecrire('UPDATE sources SET erreur=? WHERE id=?', String(e.message).slice(0, 200), source); throw e; }
    this.verifier();
    // Une annonce réservée à d'autres pays est écartée avant de coûter une analyse.
    const zones = this.r.zones.split(',').map((z) => z.trim().toLowerCase()).filter(Boolean);
    const ouvertes = missions.filter((m) => !m.lieu || !zones.length || m.lieu.toLowerCase().split(/[^\p{L}]+/u).some((l) => zones.includes(l)) || zones.some((z) => z.includes(' ') && m.lieu.toLowerCase().includes(z)));
    let n = 0;
    for (const m of ouvertes.sort((a, b) => (b.publie ?? 0) - (a.publie ?? 0))) {
      if (n >= 25) break;
      const id = await enregistrer(this.db, source, m.lieu ? { ...m, texte: `Lieu accepté : ${m.lieu.slice(0, 400)}\n${m.texte}` } : m);
      if (id) { n++; ajouter(this.db, 'analyser', { id }, { cle: 'analyser:' + id }); }
    }
    this.db.ecrire('UPDATE sources SET dernier=?, vues=vues+?, nouvelles=nouvelles+?, erreur=NULL WHERE id=?', t, missions.length, n, source);
    this.db.journal('Prospection', `${c.nom} : ${n} nouvelle${n > 1 ? 's' : ''} mission${n > 1 ? 's' : ''}`, `${missions.length} annonces lues, ${ouvertes.length} ouvertes à ta zone`);
    return `${n} nouvelles sur ${missions.length}`;
  }

  async t_analyser({ id, forcer }) {
    const o = lireMission(this.db, id);
    if (!o || (o.etat !== 'nouvelle' && !forcer)) return 'Déjà traitée';
    const t = this.db.maintenant();
    if (o.expire && o.expire < t) { this.db.modifier('opportunites', id, { etat: 'expiree', raison: 'Annonce expirée.', maj: t }); return 'Expirée'; }
    const brut = await this.penser('analyse', { systeme: systemeAnalyse, contenu: contenuAnalyse(o), schema: schemaAnalyse, sortieMax: 1300, agent: 'chef' });
    // Le budget publié par la plateforme fait foi sur ce que l'IA a lu.
    const a = { ...brut, ...(o.budget_max || o.budget_min ? { budget_min: o.budget_min, budget_max: o.budget_max, devise: o.devise ?? brut.devise, budget_type: o.budget_type ?? brut.budget_type } : {}) };
    const passe = this.db.un("SELECT COUNT(*) AS envoyees, COALESCE(SUM(c.etat='gagnee'),0) AS gagnees FROM candidatures c JOIN opportunites o ON o.id=c.opportunite_id WHERE c.envoyee IS NOT NULL AND c.fictif=0 AND o.source=?", o.source);
    a.probabilite = Math.round(probabiliteApprise(a.probabilite, passe) * 100) / 100;
    const d = decider(a, o, this.r, t);
    if (o.client_id) this.db.modifier('clients', o.client_id, { langue: a.langue });
    this.db.modifier('opportunites', id, { analyse: JSON.stringify(a), decision: JSON.stringify(d), etat: d.etat, score: d.score, raison: d.raison, maj: t });
    this.db.journal('Analyse', d.etat === 'retenue' ? 'Mission retenue' : 'Mission refusée', `${o.titre} : ${d.raison}`);
    if (d.etat === 'retenue') ajouter(this.db, 'rediger', { id }, { cle: `rediger:${id}:${t}` });
    else if (o.source === 'vitrine' && o.client_id) {
      this.ecrireClient(o.client_id, cl.phrases(a.langue).transmis);
      this.alerter('attention', 'Demande à traiter toi-même', `${o.titre} : ${d.raison}`, '/clients/' + o.client_id);
    }
    return d.raison;
  }

  async t_rediger({ id }) {
    const o = lireMission(this.db, id), { db } = this;
    if (o?.etat !== 'retenue') return 'Mission plus retenue';
    const t = db.maintenant(), jour = jourParis(t);
    const faites = db.tous('SELECT cree FROM candidatures WHERE fictif=0 AND cree>?', t - 26 * 3600_000).filter((c) => jourParis(c.cree) === jour).length;
    if (!o.fictif && o.source !== 'vitrine' && faites >= this.r.candidaturesParJour) throw new Report('Limite quotidienne de candidatures atteinte', t + 6 * 3600_000);
    const { analyse: a, decision: d } = o, prix = prixLocal(d.prix, d.devise, a.langue);
    const attendu = { langue: a.langue, prix: d.prix, devise: d.devise, delai: d.delai };
    let p, defauts = [];
    for (let i = 0; i < 2; i++) {
      p = await this.penser('redaction', { systeme: systemeProposition(a.langue, prix, d.delai), contenu: contenuProposition(o, a) + (defauts.length ? `\n\nTa première version avait ces défauts, corrige-les : ${defauts.join(' ; ')}.` : ''), schema: schemaProposition, sortieMax: 2200, agent: 'redacteur' });
      defauts = verifierTexte(p.texte, attendu);
      if (!defauts.length) break;
    }
    const etat = defauts.length ? 'a_revoir' : 'prete';
    const ligne = { texte: p.texte, langue: a.langue, livrables: JSON.stringify(p.livrables), questions: JSON.stringify(p.questions), prix: d.prix, devise: d.devise, delai: d.delai, controle: JSON.stringify(defauts), etat, fictif: o.fictif, maj: db.maintenant() };
    const deja = db.un('SELECT id, etat FROM candidatures WHERE opportunite_id=?', id);
    if (deja && !['prete', 'a_revoir', 'abandonnee'].includes(deja.etat)) return 'Candidature déjà envoyée';
    const cid = deja ? (db.modifier('candidatures', deja.id, ligne), deja.id) : db.inserer('candidatures', { opportunite_id: id, cree: ligne.maj, ...ligne });
    db.journal('Rédaction', etat === 'prete' ? 'Candidature prête' : 'Candidature à relire', o.titre);
    const envoiAuto = o.source === 'vitrine' || o.fictif || (o.source === 'freelancer' && autorise(this.env));
    if (etat === 'prete' && envoiAuto) ajouter(db, 'envoyer', { id: cid }, { cle: `envoyer:${cid}:${ligne.maj}` });
    else this.alerter(etat === 'prete' ? 'info' : 'attention', etat === 'prete' ? 'Candidature prête à envoyer' : 'Candidature à relire', `${o.titre} · ${prix}${defauts.length ? ' · ' + defauts.join(', ') : ''}`, '/candidatures/' + cid, 'candidature');
    return etat;
  }

  async t_envoyer({ id }) {
    const { db } = this;
    const c = db.un('SELECT * FROM candidatures WHERE id=?', id), o = c && lireMission(db, c.opportunite_id);
    if (c?.etat === 'envoi') { this.alerter('attention', 'Envoi à vérifier', `${o.titre} : l'envoi a été coupé. Vérifie sur la plateforme avant de recommencer.`, '/candidatures/' + id); throw new Definitif('Envoi interrompu, état inconnu : jamais renvoyé automatiquement'); }
    if (c?.etat !== 'prete') return 'Rien à envoyer';
    if (enEur(c.prix, c.devise) > this.r.engagementMax && !c.fictif) {
      db.modifier('candidatures', id, { etat: 'a_revoir', controle: JSON.stringify([`Au-dessus de ta limite d'engagement de ${this.r.engagementMax} €`]), maj: db.maintenant() });
      this.alerter('attention', 'Devis à valider', `${o.titre} dépasse ta limite d'engagement.`, '/candidatures/' + id);
      return 'Soumis au responsable';
    }
    this.verifier();
    if (o.source === 'freelancer') {
      // Marqué avant l'appel : une coupure ne peut jamais produire deux offres.
      db.modifier('candidatures', id, { etat: 'envoi', maj: db.maintenant() });
      try { await CONNECTEURS.freelancer.candidater(this.env, o, c); } catch (e) { db.modifier('candidatures', id, { etat: 'a_revoir', controle: JSON.stringify([String(e.message)]), maj: db.maintenant() }); throw new Definitif(e.message); }
    } else if (o.client_id) this.ecrireClient(o.client_id, c.texte);
    this.marquerEnvoyee(id);
    if (o.fictif) await this.accepterDevis(id);
    return 'Envoyée';
  }

  marquerEnvoyee(id) {
    const t = this.db.maintenant();
    this.db.modifier('candidatures', id, { etat: 'envoyee', envoyee: t, maj: t });
    const c = this.db.un('SELECT opportunite_id FROM candidatures WHERE id=?', id);
    this.db.modifier('opportunites', c.opportunite_id, { etat: 'candidatee', maj: t });
    this.db.journal('Commercial', 'Candidature envoyée', lireMission(this.db, c.opportunite_id).titre);
  }

  // Crée la commande une seule fois, que l'accord vienne du client ou de toi.
  async accepterDevis(id, { prix, nom } = {}) {
    const { db } = this, r = this.r;
    const c = db.un('SELECT * FROM candidatures WHERE id=?', id), o = lireMission(db, c.opportunite_id), t = db.maintenant();
    const deja = db.un('SELECT id FROM commandes WHERE opportunite_id=?', o.id);
    if (deja) return deja.id;
    const montant = prix ?? c.prix, eur = enEur(montant, c.devise);
    const clientId = o.client_id ?? db.inserer('clients', { nom: nom || o.client || 'Client ' + CONNECTEURS[o.source].nom, langue: c.langue, source: o.source, fictif: o.fictif, cree: t, maj: t });
    const enCours = db.un(`SELECT COUNT(*) AS n FROM commandes WHERE fictif=0 AND etat IN ${OUVERTES}`).n;
    const retenir = o.fictif ? null : eur > r.engagementMax ? 'montant au-dessus de ta limite d\'engagement' : enCours >= r.commandesMax ? 'nombre maximum de commandes en cours atteint' : o.analyse?.mode !== 'ia' ? 'mission à produire avec ton aide' : !r.productionAuto ? 'production automatique désactivée' : null;
    const brief = `${o.texte}\n\nLivrables convenus :\n${json(c.livrables, []).map((l) => '- ' + l).join('\n')}`;
    const commande = db.inserer('commandes', { client_id: clientId, opportunite_id: o.id, titre: o.titre, brief, langue: c.langue, prix: montant, devise: c.devise, etat: retenir ? 'a_confirmer' : 'en_production', echeance: t + c.delai * 86400_000, fictif: o.fictif, cree: t, maj: t });
    db.modifier('candidatures', id, { etat: 'gagnee', prix: montant, repondue: c.repondue ?? t, maj: t });
    db.modifier('opportunites', o.id, { etat: 'gagnee', client_id: clientId, maj: t });
    db.inserer('finances', { commande_id: commande, type: 'signe', montant_eur: eur, note: `${montant} ${c.devise}`, fictif: o.fictif, cree: t });
    db.journal('Commercial', 'Commande gagnée', o.titre);
    this.alerter(retenir ? 'attention' : 'succes', retenir ? 'Commande à confirmer' : 'Commande gagnée', `${o.titre} · ${prixLocal(montant, c.devise, 'fr')}${retenir ? ' · ' + retenir : ''}`, '/commandes/' + commande);
    if (!retenir) ajouter(db, 'planifier', { id: commande }, { cle: 'planifier:' + commande });
    return commande;
  }

  // ————— Clients —————
  ecrireClient(clientId, texte, { etat = 'envoye', commande = null, auteur = 'agence' } = {}) {
    return this.db.inserer('messages', { client_id: clientId, commande_id: commande, auteur, texte, etat, cree: this.db.maintenant() });
  }

  async t_repondre({ client }) {
    const { db } = this, r = this.r;
    const historique = db.tous("SELECT * FROM (SELECT * FROM messages WHERE client_id=? AND etat!='brouillon' ORDER BY id DESC LIMIT 14) ORDER BY id", client);
    const dernier = historique.at(-1);
    if (dernier?.auteur !== 'client' || dernier.etat !== 'a_traiter') return 'Rien à répondre';
    const c = db.un('SELECT * FROM clients WHERE id=?', client);
    const cand = db.un("SELECT c.*, o.decision, o.titre FROM candidatures c JOIN opportunites o ON o.id=c.opportunite_id WHERE o.client_id=? ORDER BY c.id DESC LIMIT 1", client);
    const cmd = db.un('SELECT * FROM commandes WHERE client_id=? ORDER BY id DESC LIMIT 1', client);
    const langue = c.langue ?? 'fr', decision = json(cand?.decision);
    const etats = { a_confirmer: 'commande reçue, à confirmer par le responsable', en_attente: 'commande en attente d\'informations', en_production: 'en production', a_livrer: 'production finie, dernière relecture avant livraison', livree: 'livrée', terminee: 'terminée', annulee: 'annulée' };
    const situation = cmd ? `Commande « ${cmd.titre} », prix convenu ${cmd.prix} ${cmd.devise}, état : ${etats[cmd.etat]}.${cmd.echeance ? ` Date prévue : ${new Date(cmd.echeance).toISOString().slice(0, 10)}.` : ''}`
      : cand?.etat === 'envoyee' ? `Devis envoyé pour « ${cand.titre} » : ${cand.prix} ${cand.devise}, ${cand.delai} jours. Livrables : ${json(cand.livrables, []).join(' ; ')}. Pour accepter, le client appuie sur « Valider le devis » sur cette page.` : 'Demande reçue, devis en préparation.';
    const m = await this.penser('client', { systeme: cl.systemeMessage({ langue, situation }), contenu: cl.contenuMessage(historique), schema: cl.schemaMessage, sortieMax: 900, agent: 'chef' });
    let texte = m.reponse, alerte = null;
    if (m.intention === 'negociation' && cand?.etat === 'envoyee' && !cmd) {
      const tours = db.un("SELECT COUNT(*) AS n FROM messages WHERE client_id=? AND intention='negociation' AND id<?", client, dernier.id).n;
      const n = cl.negocier({ prix: cand.prix, plancher: Math.min(cand.prix, decision?.plancher ?? cand.prix), demande: m.prix_demande, tours });
      db.modifier('candidatures', cand.id, { prix: n.prix, maj: db.maintenant() });
      db.journal('Négociation', n.accord ? 'Prix accepté' : 'Contre-proposition', `${cand.titre} : ${n.prix} ${cand.devise}`);
      texte = cl.phraseNegociation(n, langue, cand.devise);
    } else if (m.intention === 'modification' && cmd?.etat === 'livree') {
      if (cmd.revisions >= 2) alerte = 'Troisième demande de modification';
      else { this.reviser(cmd, dernier.texte); texte = cl.phrases(langue).modif; }
    } else if (m.intention === 'refus' && cand?.etat === 'envoyee' && !cmd) {
      db.modifier('candidatures', cand.id, { etat: 'perdue', maj: db.maintenant() });
    } else if (cl.SENSIBLES.includes(m.intention) || !m.certain) alerte = m.certain ? 'Demande sensible : ' + m.intention : 'Question sans réponse sûre';
    if (!alerte && texte === m.reponse) {
      const defauts = cl.reponseSure(texte, { langue, prix: cmd?.prix ?? cand?.prix ?? 0 });
      if (defauts.length) alerte = 'Réponse écartée : ' + defauts.join(', ');
    }
    if (cand && !cand.repondue) db.modifier('candidatures', cand.id, { repondue: db.maintenant() });
    db.modifier('messages', dernier.id, { etat: alerte ? 'attention' : 'traite', intention: m.intention });
    if (alerte) {
      this.ecrireClient(client, cl.phrases(langue).transmis);
      this.ecrireClient(client, m.reponse, { etat: 'brouillon' });
      this.alerter('attention', alerte, `${c.nom} : ${dernier.texte.slice(0, 140)}`, '/clients/' + client);
    } else this.ecrireClient(client, texte, { etat: r.reponseAuto ? 'envoye' : 'brouillon', commande: cmd?.id ?? null });
    return m.intention;
  }

  async t_relancer() {
    const { db } = this, t = db.maintenant();
    const l = db.tous("SELECT c.id, o.client_id, c.langue FROM candidatures c JOIN opportunites o ON o.id=c.opportunite_id WHERE o.source='vitrine' AND c.etat='envoyee' AND c.fictif=0 AND c.repondue IS NULL AND c.envoyee BETWEEN ? AND ?", t - 10 * 86400_000, t - 3 * 86400_000);
    let n = 0;
    for (const c of l) {
      const texte = cl.phrases(c.langue).relance;
      if (db.un('SELECT id FROM messages WHERE client_id=? AND texte=?', c.client_id, texte)) continue;
      this.ecrireClient(c.client_id, texte); n++;
    }
    return `${n} relances`;
  }

  // ————— Production —————
  async t_planifier({ id }) {
    const { db } = this, c = db.un('SELECT * FROM commandes WHERE id=?', id);
    if (c?.etat !== 'en_production') return 'Commande plus en production';
    if (db.un('SELECT id FROM livrables WHERE commande_id=?', id)) return 'Déjà planifiée';
    const p = await this.penser('plan', { systeme: pr.systemePlan, contenu: pr.contenuPlan(c), schema: pr.schemaPlan, sortieMax: 3500, agent: 'chef' });
    const t = db.maintenant();
    db.modifier('commandes', id, { plan: JSON.stringify(p), etat: p.manques.length ? 'en_attente' : 'en_production', maj: t });
    for (const l of p.livrables) {
      const lid = db.inserer('livrables', { commande_id: id, agent: l.agent, titre: l.titre, fichier: l.fichier, consigne: l.consigne, criteres: JSON.stringify(l.criteres), maj: t });
      if (!p.manques.length) ajouter(db, 'produire', { id: lid }, { cle: `produire:${lid}:0` });
    }
    db.journal(AGENTS.chef.nom, 'Production planifiée', `${c.titre} : ${p.livrables.length} fichiers`);
    if (p.manques.length) this.alerter('attention', 'Informations manquantes', `${c.titre} : ${p.manques.join(' ; ')}`, '/commandes/' + id);
    return `${p.livrables.length} livrables`;
  }

  lireLivrable(id) {
    const l = this.db.un('SELECT * FROM livrables WHERE id=?', id);
    return l && [{ ...l, criteres: json(l.criteres, []), controle: json(l.controle) }, this.db.un('SELECT * FROM commandes WHERE id=?', l.commande_id)];
  }

  async t_produire({ id, defauts = [] }) {
    const [l, c] = this.lireLivrable(id) ?? [], { db } = this;
    if (!l || c.etat !== 'en_production' || l.etat === 'valide') return 'Plus nécessaire';
    const autres = db.tous('SELECT fichier, titre FROM livrables WHERE commande_id=? AND id!=?', c.id, id);
    const ext = extension(l.fichier);
    const contenu = deballer(await this.penser('production', { systeme: pr.systemeProduire(l, c.langue), contenu: pr.contenuProduire(c, l, autres, defauts), sortieMax: ext === 'html' ? 14000 : 7000, agent: l.agent }), ext);
    const version = l.version + 1, vus = controler(l.fichier, contenu);
    db.modifier('livrables', id, { contenu, version, etat: 'a_controler', controle: JSON.stringify({ mecanique: vus }), maj: db.maintenant() });
    db.journal(AGENTS[l.agent].nom, `Version ${version} produite`, `${c.titre} : ${l.fichier}`);
    if (vus.length) this.refaire(id, vus);
    else ajouter(db, 'controler', { id }, { cle: `controler:${id}:${version}` });
    return `Version ${version}${vus.length ? ', ' + vus.length + ' défauts' : ''}`;
  }

  async t_controler({ id }) {
    const [l, c] = this.lireLivrable(id) ?? [], { db } = this;
    if (l?.etat !== 'a_controler' || c.etat !== 'en_production') return 'Plus nécessaire';
    const q = await this.penser('controle', { systeme: pr.systemeControle, contenu: pr.contenuControle(c, l), schema: pr.schemaControle, sortieMax: 900, agent: 'qualite' });
    const ok = pr.accepte(q);
    db.modifier('livrables', id, { controle: JSON.stringify({ mecanique: [], ...q }), etat: ok ? 'valide' : 'a_controler', maj: db.maintenant() });
    db.journal(AGENTS.qualite.nom, ok ? 'Livrable validé' : 'Livrable refusé', `${l.fichier} : ${q.note}/10`);
    if (!ok) this.refaire(id, [...q.inventions.map((x) => 'Inventé, à retirer : ' + x), ...q.defauts, ...(q.criteres_remplis ? [] : ['Tous les critères ne sont pas remplis'])]);
    else this.finirProduction(c.id);
    return `${q.note}/10`;
  }

  refaire(id, defauts) {
    const [l, c] = this.lireLivrable(id), { db } = this;
    if (l.version % pr.VERSIONS_MAX !== 0) { ajouter(db, 'produire', { id, defauts }, { cle: `produire:${id}:${l.version}` }); return; }
    db.modifier('livrables', id, { etat: 'bloque', maj: db.maintenant() });
    this.alerter('attention', 'Livrable bloqué au contrôle', `${c.titre} · ${l.fichier} : ${defauts.slice(0, 3).join(' ; ')}`, '/commandes/' + c.id);
  }

  finirProduction(cid) {
    const { db } = this;
    const reste = db.un("SELECT COUNT(*) AS n FROM livrables WHERE commande_id=? AND etat!='valide'", cid).n;
    const c = db.un('SELECT * FROM commandes WHERE id=?', cid);
    if (reste || c.etat !== 'en_production') return false;
    db.modifier('commandes', cid, { etat: 'a_livrer', maj: db.maintenant() });
    if (this.r.livraisonAuto || c.fictif) ajouter(db, 'livrer', { id: cid }, { cle: `livrer:${cid}:${c.revisions}` });
    else this.alerter('succes', 'Prêt à livrer', `${c.titre} : tous les contrôles sont passés, il manque ton accord.`, '/commandes/' + cid);
    return true;
  }

  t_livrer({ id }) {
    const { db } = this, c = db.un('SELECT * FROM commandes WHERE id=?', id);
    if (c?.etat !== 'a_livrer') return 'Rien à livrer';
    if (db.un("SELECT COUNT(*) AS n FROM livrables WHERE commande_id=? AND etat!='valide'", id).n) throw new Definitif('Un livrable n\'est pas validé');
    db.modifier('commandes', id, { etat: 'livree', maj: db.maintenant() });
    this.ecrireClient(c.client_id, cl.phrases(c.langue).livre, { commande: id });
    db.journal(AGENTS.chef.nom, 'Commande livrée', c.titre);
    this.alerter('succes', 'Commande livrée', c.titre, '/commandes/' + id);
    return 'Livrée';
  }

  reviser(c, demande) {
    const { db } = this, t = db.maintenant();
    db.modifier('commandes', c.id, { etat: 'en_production', revisions: c.revisions + 1, maj: t });
    for (const l of db.tous('SELECT id, version FROM livrables WHERE commande_id=?', c.id)) {
      // Nouvelle série de versions pour redonner toutes ses chances à la correction.
      const version = Math.ceil(l.version / pr.VERSIONS_MAX) * pr.VERSIONS_MAX;
      db.modifier('livrables', l.id, { etat: 'a_faire', version, maj: t });
      ajouter(db, 'produire', { id: l.id, defauts: ['Demande du client, à appliquer seulement si elle concerne ce fichier : ' + demande.slice(0, 1200)] }, { cle: `produire:${l.id}:r${c.revisions + 1}` });
    }
  }
}
