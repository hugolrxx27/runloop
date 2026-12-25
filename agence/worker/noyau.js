// Boucle de travail, rythmes, alertes et API. Indépendant de Cloudflare pour pouvoir être testé.
import { z } from 'zod';
import { ouvrir, json, jourParis, jourUTC, heureParis } from './base.js';
import * as file from './file.js';
import { Ia, MODELES } from './ia.js';
import { Moteur } from './moteur.js';
import { chiffres, phraseBilan, exporter, sauvegarder, restaurer, relancerProduction } from './entretien.js';
import { lireReglages, ecrireReglages, lireValeur, ecrireValeur, Refus } from './reglages.js';
import { CONNECTEURS, AUTOMATIQUES } from './connecteurs/index.js';
import { enregistrer, lireMission, COMMISSIONS } from './commerce.js';
import { AGENTS } from './agents.js';
import { dossier } from './production.js';
import { extension } from './controles.js';
import { phrases } from './clients.js';
import * as securite from './securite.js';
import { adressePush, clePush, pousser } from './push.js';
import * as cmd from './commandes.js';

const MINUTE = 60_000, HEURE = 3600_000, JOUR = 86400_000;
const MIME = { html: 'text/html', css: 'text/css', js: 'text/javascript', gs: 'text/plain', json: 'application/json', md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', svg: 'image/svg+xml', py: 'text/plain' };
const ok = (v = { ok: true }, entetes = {}) => Response.json(v, { headers: { 'cache-control': 'no-store', ...entetes } });
const court = (max, min = 1) => z.string().trim().min(min).max(max);

const DEMO = { titre: '[FICTIF] Page de présentation pour un atelier de poterie', client: 'Atelier fictif', texte: 'Mission de démonstration, client fictif.\n\nBonjour, je tiens un petit atelier de poterie et j\'ai besoin d\'une page web simple pour présenter mes cours du samedi. Il me faut : un titre accrocheur, trois paragraphes sur les cours (débutants, enfants, perfectionnement), les tarifs (35 € la séance, 120 € les quatre) et une section questions fréquentes avec trois questions. Couleurs chaudes, lisible sur téléphone. Un seul fichier HTML me convient. Budget : 80 € au forfait.', budget_min: 80, budget_max: 80, devise: 'EUR', budget_type: 'forfait' };

export class Noyau {
  constructor({ sql, env, reveil, transaction = (f) => f(), taille = () => 0, horloge = Date.now }) {
    this.env = env; this.reveil = reveil; this.transaction = transaction; this.taille = taille;
    this.db = ouvrir(sql, horloge);
    this.ia = new Ia(this.db, env, () => lireReglages(this.db));
    this.moteur = new Moteur({ db: this.db, env, ia: this.ia, alerter: (...a) => this.alerter(...a) });
    this.tourne = false;
  }

  get mode() { return lireValeur(this.db, 'mode', 'marche'); }

  // ————— Boucle —————
  planifierRythmes() {
    const { db } = this, t = db.maintenant(), r = lireReglages(db);
    for (const s of AUTOMATIQUES) {
      const c = CONNECTEURS[s];
      if (r.sourcesCoupees.includes(s) || (c.autorise && !c.autorise(this.env))) continue;
      const tour = Math.floor(t / c.periode);
      file.ajouter(db, 'chasser', { source: s, tour }, { cle: `chasser:${s}:${tour}` });
    }
    file.ajouter(db, 'sante', {}, { cle: 'sante:' + Math.floor(t / (30 * MINUTE)) });
    const jour = jourParis(t), h = heureParis(t);
    if (h >= 3) file.ajouter(db, 'entretien', {}, { cle: 'entretien:' + jour });
    if (h >= 10) file.ajouter(db, 'relancer', {}, { cle: 'relancer:' + jour });
    if (h >= 20) file.ajouter(db, 'bilan', {}, { cle: 'bilan:' + jour });
  }

  async travailler() {
    if (this.tourne) return;
    this.tourne = true;
    const { db } = this, debut = db.maintenant();
    try {
      ecrireValeur(db, 'battement', debut);
      if (this.mode === 'arret') return;
      const reprises = file.reprendreCoupees(db);
      if (reprises) db.journal('Moteur', 'Reprise après coupure', `${reprises} tâches`);
      this.planifierRythmes();
      for (let i = 0; i < 6 && db.maintenant() - debut < 4 * MINUTE; i++) {
        const t = file.prendre(db, this.mode);
        if (!t) break;
        try { file.terminer(db, t, await this.moteur.executer(t)); } catch (e) {
          const abandon = file.echouer(db, t, e);
          if (!(e instanceof file.Report)) db.journal('Moteur', abandon ? 'Tâche en échec' : 'Nouvel essai prévu', `${t.type} : ${e.message}`);
        }
      }
      if (this.aPousser) { this.aPousser = false; await pousser(db); }
    } finally {
      this.tourne = false;
      await this.programmer();
    }
  }

  async programmer() {
    if (this.mode === 'arret') return this.reveil.retirer();
    const t = this.db.maintenant(), p = file.prochaine(this.db, this.mode);
    await this.reveil.poser(Math.max(t + 1000, Math.min(p ?? Infinity, t + 5 * MINUTE)));
  }

  // Appelé toutes les 5 minutes par Cloudflare, au cas où le réveil interne aurait disparu.
  async chienDeGarde() {
    if (this.mode === 'arret' || this.tourne) return;
    const a = await this.reveil.lire();
    if (a && a > this.db.maintenant() - 2 * MINUTE) return;
    if (lireValeur(this.db, 'battement')) this.db.journal('Moteur', 'Relancé par le chien de garde');
    await this.reveil.poser(this.db.maintenant() + 100);
  }

  // « groupe » évite de sonner plusieurs fois pour la même chose.
  alerter(niveau, titre, texte, lien = '/', groupe = null, delai = HEURE) {
    const { db } = this, t = db.maintenant();
    if (groupe && groupe !== 'candidature') { const cle = 'alerte:' + groupe; if (t - lireValeur(db, cle, 0) < delai) return; ecrireValeur(db, cle, t); }
    db.inserer('alertes', { niveau, titre, texte: String(texte).slice(0, 500), lien, cree: t });
    if (groupe === 'candidature') { if (t - lireValeur(db, 'alerte:candidature', 0) < delai) return; ecrireValeur(db, 'alerte:candidature', t); }
    this.aPousser = true;
  }

  // ————— Pilotage —————
  async changerMode(action) {
    const { db } = this;
    const mode = { pause: 'pause', arret: 'arret', reprendre: 'marche' }[action];
    let verifications = [];
    if (action === 'reprendre') {
      verifications = [
        { nom: 'Base de données', ok: db.un('SELECT 1 AS n').n === 1 },
        { nom: 'Moteur IA', ok: Boolean(this.ia.fournisseur) },
        { nom: 'Budget IA du jour', ok: this.ia.consommes() < lireReglages(db).neuronesParJour },
        { nom: 'Aucune tâche en échec', ok: db.un("SELECT COUNT(*) AS n FROM taches WHERE etat='echec'").n === 0 },
      ];
      if (!verifications[0].ok || !verifications[1].ok) throw new Refus('Reprise impossible : ' + verifications.filter((v) => !v.ok).map((v) => v.nom).join(', '), 409);
    }
    ecrireValeur(db, 'mode', mode);
    db.journal('Toi', { pause: 'Pause', arret: 'Arrêt d\'urgence', marche: 'Reprise' }[mode]);
    await this.programmer();
    return { mode, verifications };
  }

  async commandeTexte(texte) {
    const { db } = this;
    let action = cmd.parRegle(texte), recherche = '';
    if (!action) {
      if (this.mode === 'arret') return { reponse: 'L\'agence est à l\'arrêt et l\'IA avec elle. Dis « reprends » ou utilise les boutons.' };
      try {
        ({ action, recherche } = await this.ia.demander('commande', { systeme: cmd.systemeCommande, contenu: cmd.contenuCommande(texte), schema: cmd.schemaCommande, sortieMax: 200, agent: 'chef' }));
      } catch (e) { return { reponse: `Je n'ai pas pu interpréter cet ordre : ${e.message}.` }; }
    }
    db.journal('Toi', 'Commande : ' + action, texte);
    if (cmd.A_CONFIRMER.includes(action)) return { reponse: 'Je relance toutes les opérations ?', confirmer: action };
    const c = chiffres(db, db.maintenant() - JOUR);
    switch (action) {
      case 'pause': await this.changerMode('pause'); return { reponse: 'Candidatures et actions commerciales en pause. La production en cours continue.' };
      case 'arret': await this.changerMode('arret'); return { reponse: 'Tout est arrêté. Les tâches sont conservées ; la reprise demandera ton code.' };
      case 'chasser': return { reponse: this.mode === 'marche' ? `Recherche lancée sur ${await this.chasserMaintenant()} sources. Les résultats arrivent dans Opportunités.` : 'La prospection est suspendue. Reprends d\'abord les opérations.', lien: '/opportunites' };
      case 'rentables': { const l = db.tous("SELECT id, titre, decision FROM opportunites WHERE etat='retenue' OR etat='candidatee'").map((o) => ({ ...o, d: json(o.decision) })).sort((a, b) => (b.d?.margeEur ?? 0) - (a.d?.margeEur ?? 0)).slice(0, 5); return { reponse: l.length ? 'Les plus rentables, marge estimée :' : 'Aucune mission retenue pour l\'instant.', liste: l.map((o) => ({ texte: `${o.titre} · ${o.d.margeEur} €`, lien: '/opportunites/' + o.id })) }; }
      case 'bilan': return { reponse: 'Sur 24 heures : ' + phraseBilan(c), lien: '/statistiques' };
      case 'pourquoi_refus': {
        const mots = recherche.toLowerCase().split(/\s+/).filter((m) => m.length > 3);
        const l = db.tous("SELECT id, titre, raison FROM opportunites WHERE etat='refusee' ORDER BY maj DESC LIMIT 200").filter((o) => !mots.length || mots.some((m) => o.titre.toLowerCase().includes(m))).slice(0, 5);
        return { reponse: l.length ? 'Voici les derniers refus et leur raison :' : 'Aucune mission refusée ne correspond.', liste: l.map((o) => ({ texte: `${o.titre} : ${o.raison}`, lien: '/opportunites/' + o.id })) };
      }
      case 'erreurs': { const l = db.tous("SELECT type, erreur FROM taches WHERE etat='echec' ORDER BY maj DESC LIMIT 5"); return { reponse: l.length ? 'Tâches en échec :' : 'Aucune tâche en échec.', liste: l.map((t) => ({ texte: `${t.type} : ${t.erreur}`, lien: '/securite' })) }; }
      case 'finances': { const f = chiffres(db); return { reponse: `Signé : ${f.signe} €. En attente de paiement : ${f.attendu} €. Encaissé : ${f.encaisse} €. Bénéfice net : ${f.benefice} €.`, lien: '/finances' }; }
      case 'commandes': return { reponse: `${c.enCours} commande${c.enCours > 1 ? 's' : ''} en cours.`, lien: '/commandes' };
      case 'etat': { const e = this.etat(); return { reponse: `${{ marche: 'L\'agence tourne', pause: 'L\'agence est en pause', arret: 'L\'agence est à l\'arrêt' }[e.mode]}. ${e.taches.attente} tâches en attente, ${e.taches.echec} en échec. IA : ${Math.round(e.ia.neurones / e.ia.plafond * 100)} % du budget du jour.` }; }
      default: return { reponse: 'Je n\'ai pas reconnu d\'action. Essaie par exemple « Fais le bilan de la journée » ou « Mets les candidatures en pause ».' };
    }
  }

  async chasserMaintenant() {
    const t = this.db.maintenant(), r = lireReglages(this.db);
    let n = 0;
    for (const s of AUTOMATIQUES) {
      const c = CONNECTEURS[s], vu = this.db.un('SELECT dernier FROM sources WHERE id=?', s)?.dernier ?? 0;
      // Jamais plus d'un passage par heure (deux pour Remotive), pour respecter les sources.
      if (r.sourcesCoupees.includes(s) || (c.autorise && !c.autorise(this.env)) || t - vu < (s === 'remotive' ? 6 : 1) * HEURE) continue;
      if (file.ajouter(this.db, 'chasser', { source: s, tour: Math.floor(t / MINUTE) }, { cle: `chasser:${s}:${Math.floor(t / (10 * MINUTE))}:m` })) n++;
    }
    await this.programmer();
    return n;
  }

  etat() {
    const { db } = this, t = db.maintenant(), r = lireReglages(db);
    const taches = Object.fromEntries(['attente', 'encours', 'echec'].map((e) => [e, db.un('SELECT COUNT(*) AS n FROM taches WHERE etat=?', e).n]));
    const active = db.un("SELECT type, charge FROM taches WHERE etat='encours'");
    const battement = lireValeur(db, 'battement', 0);
    return {
      date: t, mode: this.mode, battement, vivant: t - battement < 12 * MINUTE, taches, active: active?.type ?? null,
      prochaine: file.prochaine(db, this.mode),
      ia: { fournisseur: this.ia.fournisseur, neurones: Math.round(this.ia.consommes()), plafond: r.neuronesParJour },
      jour: chiffres(db, t - JOUR), total: chiffres(db),
      alertes: db.un('SELECT COUNT(*) AS n FROM alertes WHERE lue=0').n,
      aFaire: {
        candidatures: db.un("SELECT COUNT(*) AS n FROM candidatures WHERE etat IN ('prete','a_revoir')").n,
        messages: db.un("SELECT COUNT(DISTINCT client_id) AS n FROM messages WHERE etat IN ('attention','brouillon')").n,
        commandes: db.un("SELECT COUNT(*) AS n FROM commandes WHERE etat IN ('a_confirmer','en_attente','a_livrer') OR id IN (SELECT commande_id FROM livrables WHERE etat='bloque')").n,
      },
      journal: db.tous('SELECT acteur, action, detail, cree FROM journal ORDER BY id DESC LIMIT 6'),
      identite: Boolean(r.nomAgence), vitrine: r.vitrine, push: db.un('SELECT COUNT(*) AS n FROM abonnements').n > 0,
    };
  }

  // ————— API —————
  async repondre(req) {
    const url = new URL(req.url), chemin = url.pathname.replace(/^\/api/, '');
    try {
      const corps = req.method === 'POST' ? await req.json().catch(() => { throw new Refus('Requête illisible.'); }) : {};
      if (chemin.startsWith('/public/')) return await this.publique(req.method, chemin.slice(7), corps, url);
      if (req.method === 'POST' && chemin === '/connexion') {
        await securite.verifierCode(this.db, this.env, corps.code);
        ecrireValeur(this.db, 'origine', url.origin);
        const cookie = await securite.ouvrirSession(this.db, req.headers.get('user-agent'));
        this.db.journal('Toi', 'Connexion');
        if (this.mode !== 'arret' && !(await this.reveil.lire())) await this.programmer();
        return ok({ ok: true }, { 'set-cookie': cookie });
      }
      const s = await securite.session(this.db, req);
      if (!s) throw new Refus('Connexion requise.', 401);
      for (const [methode, motif, action] of ROUTES) {
        const m = req.method === methode && chemin.match(motif);
        if (!m) continue;
        const r = await action.call(this, { id: Number(m[1]) || null, verbe: m[2], corps, q: url.searchParams, session: s });
        return r instanceof Response ? r : ok(r);
      }
      throw new Refus('Adresse inconnue.', 404);
    } catch (e) {
      if (e instanceof Refus) return Response.json({ erreur: e.message }, { status: e.statut });
      if (e instanceof z.ZodError) return Response.json({ erreur: 'Valeur refusée : ' + e.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ') }, { status: 400 });
      console.error('api', chemin.replace(/[0-9a-f]{40,}/g, '…'), e.message);
      return Response.json({ erreur: 'Erreur interne.' }, { status: 500 });
    }
  }

  fichier(l, voir) {
    const ext = extension(l.fichier);
    // Origine opaque et aucun réseau : un livrable ne peut ni lire ta session ni appeler l'extérieur.
    const csp = "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:";
    return new Response(l.contenu, { headers: { 'content-type': `${MIME[ext] ?? 'text/plain'}; charset=utf-8`, 'content-disposition': `${voir ? 'inline' : 'attachment'}; filename="${l.fichier}"`, 'content-security-policy': csp, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }

  // Vitrine et espace client : seul le jeton secret du lien donne accès à une discussion.
  async publique(methode, chemin, corps, url) {
    const { db } = this, r = lireReglages(db);
    const suivi = chemin.match(/^\/suivi\/([0-9a-f]{48})(?:\/(message|accepter|fichier)(?:\/(\d+))?)?$/);
    if (suivi) {
      const c = db.un('SELECT * FROM clients WHERE jeton=?', suivi[1]);
      if (!c) throw new Refus('Lien inconnu ou expiré.', 404);
      const cand = db.un("SELECT c.id, c.livrables, c.prix, c.devise, c.delai, c.etat, o.titre FROM candidatures c JOIN opportunites o ON o.id=c.opportunite_id WHERE o.client_id=? AND c.etat IN ('envoyee','gagnee') ORDER BY c.id DESC LIMIT 1", c.id);
      const commande = db.un('SELECT * FROM commandes WHERE client_id=? ORDER BY id DESC LIMIT 1', c.id);
      if (suivi[2] === 'fichier' && methode === 'GET') {
        const l = db.un("SELECT l.* FROM livrables l JOIN commandes k ON k.id=l.commande_id WHERE l.id=? AND k.client_id=? AND k.etat IN ('livree','terminee')", Number(suivi[3]), c.id);
        if (!l) throw new Refus('Fichier introuvable.', 404);
        return this.fichier(l, url.searchParams.has('voir'));
      }
      if (methode === 'POST' && suivi[2] === 'message') {
        const texte = court(3000).parse(corps.texte);
        if (db.un("SELECT COUNT(*) AS n FROM messages WHERE client_id=? AND auteur='client' AND cree>?", c.id, db.maintenant() - HEURE).n >= 20) throw new Refus('Trop de messages en une heure. Réessayez plus tard.', 429);
        const id = this.moteur.ecrireClient(c.id, texte, { auteur: 'client', etat: 'a_traiter', commande: commande?.id ?? null });
        file.ajouter(db, 'repondre', { client: c.id }, { cle: 'repondre:' + id });
        await this.programmer();
        return ok();
      }
      if (methode === 'POST' && suivi[2] === 'accepter') {
        if (cand?.etat !== 'envoyee') throw new Refus('Ce devis n\'est plus à valider.', 409);
        if (this.mode === 'arret') throw new Refus('Validation momentanément indisponible. Réessayez plus tard.', 503);
        // Le prix affiché doit être celui que le client valide.
        if (Number(corps.prix) !== cand.prix) throw new Refus('Le devis a changé. Rechargez la page pour voir la dernière version.', 409);
        await this.moteur.accepterDevis(cand.id);
        const cree = db.un('SELECT etat FROM commandes WHERE client_id=? ORDER BY id DESC LIMIT 1', c.id);
        this.moteur.ecrireClient(c.id, phrases(c.langue)[cree?.etat === 'en_production' ? 'debut' : 'transmis']);
        await this.programmer();
        return ok();
      }
      if (methode !== 'GET') throw new Refus('Action inconnue.', 404);
      return ok({
        agence: r.nomAgence, langue: c.langue, client: c.nom,
        devis: cand && { titre: cand.titre, livrables: json(cand.livrables, []), prix: cand.prix, devise: cand.devise, delai: cand.delai, accepte: cand.etat === 'gagnee' },
        commande: commande && { etat: commande.etat, echeance: commande.echeance, fichiers: ['livree', 'terminee'].includes(commande.etat) ? db.tous('SELECT id, titre, fichier FROM livrables WHERE commande_id=?', commande.id) : [] },
        messages: db.tous("SELECT auteur, texte, cree FROM messages WHERE client_id=? AND etat!='brouillon' ORDER BY id", c.id),
        attente: Boolean(db.un("SELECT id FROM messages WHERE client_id=? AND etat='a_traiter'", c.id)) || !cand,
      });
    }
    if (chemin === '/vitrine' && methode === 'GET') return ok(r.vitrine ? { ouverte: true, nom: r.nomAgence, presentation: r.presentation, mentions: { responsable: r.responsable, siret: r.siret, adresse: r.adresse, email: r.email } } : { ouverte: false });
    if (chemin === '/demande' && methode === 'POST') {
      if (!r.vitrine || this.mode === 'arret') throw new Refus('L\'agence ne prend pas de demande en ce moment.', 503);
      // Champ invisible : rempli uniquement par les robots.
      if (corps.site) return ok({ suivi: null });
      const d = z.object({ nom: court(80, 2), email: z.email().max(120), besoin: court(5000, 40), budget: z.coerce.number().min(0).max(1e6).optional().catch(undefined), devise: z.enum(['EUR', 'USD', 'GBP', 'CHF']).catch('EUR'), accord: z.literal(true) }).parse(corps);
      const t = db.maintenant();
      if (db.un("SELECT COUNT(*) AS n FROM opportunites WHERE source='vitrine' AND cree>?", t - JOUR).n >= 40) throw new Refus('Trop de demandes aujourd\'hui. Réessayez demain.', 429);
      const jeton = securite.jetonAleatoire();
      const client = db.inserer('clients', { nom: d.nom, contact: d.email, source: 'vitrine', jeton, cree: t, maj: t });
      const titre = d.besoin.split(/[\n.!?]/)[0].slice(0, 110);
      this.moteur.ecrireClient(client, d.besoin, { auteur: 'client', etat: 'traite' });
      // Le client compte dans l'empreinte : deux personnes peuvent écrire la même demande.
      const id = await enregistrer(db, 'vitrine', { titre, client: d.nom, client_id: client, texte: `${d.besoin}\n\n(Demande n° ${client})`, budget_min: d.budget || null, budget_max: d.budget || null, devise: d.budget ? d.devise : null, budget_type: d.budget ? 'forfait' : null, publie: t });
      file.ajouter(db, 'analyser', { id }, { cle: 'analyser:' + id });
      this.alerter('succes', 'Nouvelle demande de client', titre, '/opportunites/' + id);
      await this.programmer();
      return ok({ suivi: jeton });
    }
    throw new Refus('Adresse inconnue.', 404);
  }
}

const trouver = (db, table, id) => { const l = db.un(`SELECT * FROM ${table} WHERE id=?`, id); if (!l) throw new Refus('Introuvable.', 404); return l; };
const candidature = (l) => ({ ...l, livrables: json(l.livrables, []), questions: json(l.questions, []), controle: json(l.controle, []) });

// [méthode, chemin, action]. Toutes exigent une session.
const ROUTES = [
  ['POST', /^\/deconnexion$/, function ({ session }) { this.db.ecrire('DELETE FROM sessions WHERE jeton=?', session.jeton); return ok({ ok: true }, { 'set-cookie': 'agence=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' }); }],
  ['GET', /^\/etat$/, function () { return this.etat(); }],
  ['POST', /^\/controle$/, async function ({ corps }) {
    const action = z.enum(['pause', 'reprendre', 'arret']).parse(corps.action);
    if (action === 'reprendre' && this.mode === 'arret') await securite.verifierCode(this.db, this.env, corps.code);
    return this.changerMode(action);
  }],
  ['POST', /^\/commande-texte$/, function ({ corps }) { return this.commandeTexte(court(300).parse(corps.texte)); }],

  ['GET', /^\/opportunites$/, function ({ q }) {
    const e = q.get('etat') || 'retenue', ordre = q.get('tri') === 'date' ? 'cree DESC' : 'COALESCE(score,0) DESC, cree DESC';
    return { liste: this.db.tous(`SELECT id, source, titre, client, etat, score, raison, decision, fictif, publie, cree FROM opportunites WHERE etat=? ORDER BY ${ordre} LIMIT 100`, e).map((o) => ({ ...o, decision: json(o.decision) })), comptes: Object.fromEntries(this.db.tous('SELECT etat, COUNT(*) AS n FROM opportunites GROUP BY etat').map((l) => [l.etat, l.n])) };
  }],
  ['POST', /^\/opportunites\/importer$/, async function ({ corps }) {
    const d = z.object({ texte: court(7000, 40), url: z.url({ protocol: /^https$/ }).max(500).or(z.literal('')).optional(), source: z.enum(Object.keys(CONNECTEURS)).default('autre') }).parse(corps);
    const titre = d.texte.split('\n').find((l) => l.trim().length > 5)?.trim().slice(0, 140) ?? 'Mission importée';
    const id = await enregistrer(this.db, d.source === 'vitrine' ? 'autre' : d.source, { titre, texte: d.texte, url: d.url || null });
    if (!id) throw new Refus('Cette annonce est déjà enregistrée.', 409);
    file.ajouter(this.db, 'analyser', { id }, { cle: 'analyser:' + id });
    await this.programmer();
    return { id };
  }],
  ['GET', /^\/opportunites\/(\d+)$/, function ({ id }) { trouver(this.db, 'opportunites', id); const o = lireMission(this.db, id), c = this.db.un('SELECT id, etat FROM candidatures WHERE opportunite_id=?', id); return { ...o, plateforme: CONNECTEURS[o.source]?.nom ?? o.source, candidature: c, travail: Boolean(this.db.un("SELECT id FROM taches WHERE etat IN ('attente','encours') AND type IN ('analyser','rediger') AND json_extract(charge,'$.id')=?", id)) }; }],
  ['POST', /^\/opportunites\/(\d+)\/(retenir|refuser|reanalyser)$/, async function ({ id, verbe }) {
    const { db } = this, o = trouver(db, 'opportunites', id), t = db.maintenant();
    if (['candidatee', 'gagnee'].includes(o.etat)) throw new Refus('Candidature déjà envoyée pour cette mission.', 409);
    if (verbe === 'refuser') { db.modifier('opportunites', id, { etat: 'refusee', raison: 'Refusée par toi.', maj: t }); db.ecrire("UPDATE candidatures SET etat='abandonnee', maj=? WHERE opportunite_id=?", t, id); } else if (verbe === 'retenir') {
      if (!o.analyse) throw new Refus('Analyse d\'abord cette mission.', 409);
      db.modifier('opportunites', id, { etat: 'retenue', raison: 'Retenue par toi.', maj: t });
      file.ajouter(db, 'rediger', { id }, { cle: `rediger:${id}:${t}` });
    } else { db.modifier('opportunites', id, { etat: 'nouvelle', maj: t }); file.ajouter(db, 'analyser', { id, forcer: true }, { cle: `analyser:${id}:${t}` }); }
    db.journal('Toi', { retenir: 'Mission retenue', refuser: 'Mission refusée', reanalyser: 'Nouvelle analyse demandée' }[verbe], o.titre);
    await this.programmer();
    return { ok: true };
  }],

  ['GET', /^\/candidatures$/, function () { return this.db.tous("SELECT c.id, c.etat, c.prix, c.devise, c.delai, c.controle, c.envoyee, c.fictif, c.maj, o.titre, o.source, o.score FROM candidatures c JOIN opportunites o ON o.id=c.opportunite_id ORDER BY CASE c.etat WHEN 'a_revoir' THEN 0 WHEN 'prete' THEN 1 WHEN 'envoyee' THEN 2 WHEN 'gagnee' THEN 3 ELSE 4 END, COALESCE(o.score,0) DESC LIMIT 200").map((c) => ({ ...c, controle: json(c.controle, []) })); }],
  ['GET', /^\/candidatures\/(\d+)$/, function ({ id }) { const c = candidature(trouver(this.db, 'candidatures', id)), o = lireMission(this.db, c.opportunite_id); return { ...c, mission: { id: o.id, titre: o.titre, url: o.url, source: o.source, plateforme: CONNECTEURS[o.source]?.nom, contact: CONNECTEURS[o.source]?.candidature } }; }],
  ['POST', /^\/candidatures\/(\d+)$/, function ({ id, corps }) {
    const c = trouver(this.db, 'candidatures', id);
    if (!['prete', 'a_revoir'].includes(c.etat)) throw new Refus('Cette candidature est déjà partie.', 409);
    const d = z.object({ texte: court(5000, 20), prix: z.coerce.number().positive().max(1e6), delai: z.coerce.number().int().min(1).max(365) }).parse(corps);
    this.db.modifier('candidatures', id, { ...d, etat: 'prete', controle: '[]', maj: this.db.maintenant() });
    this.db.journal('Toi', 'Candidature modifiée', '');
    return { ok: true };
  }],
  ['POST', /^\/candidatures\/(\d+)\/(envoyee|envoyer|gagnee|perdue|repondue|refaire)$/, async function ({ id, verbe, corps }) {
    const { db } = this, c = trouver(db, 'candidatures', id), o = trouver(db, 'opportunites', c.opportunite_id), t = db.maintenant();
    if (['gagnee'].includes(c.etat)) throw new Refus('Cette candidature est déjà gagnée.', 409);
    if (verbe === 'envoyee') { if (!['prete', 'a_revoir', 'envoi'].includes(c.etat)) throw new Refus('Déjà envoyée.', 409); this.moteur.marquerEnvoyee(id); }
    // Envoi décidé par toi sur ton propre canal : il passe au-dessus de la limite d'engagement.
    if (verbe === 'envoyer') { if (o.source !== 'vitrine' || !['prete', 'a_revoir'].includes(c.etat)) throw new Refus('Cette candidature s\'envoie depuis la plateforme.', 409); this.moteur.ecrireClient(o.client_id, c.texte); this.moteur.marquerEnvoyee(id); }
    if (verbe === 'repondue') db.modifier('candidatures', id, { repondue: c.repondue ?? t, maj: t });
    if (verbe === 'perdue') { db.modifier('candidatures', id, { etat: 'perdue', maj: t }); db.journal('Toi', 'Candidature perdue', o.titre); }
    if (verbe === 'refaire') { if (!['prete', 'a_revoir', 'abandonnee'].includes(c.etat)) throw new Refus('Déjà envoyée.', 409); db.modifier('opportunites', o.id, { etat: 'retenue', maj: t }); file.ajouter(db, 'rediger', { id: o.id }, { cle: `rediger:${o.id}:${t}` }); await this.programmer(); }
    if (verbe === 'gagnee') {
      const d = z.object({ prix: z.coerce.number().positive().max(1e6), nom: court(80).optional() }).parse(corps);
      if (!c.envoyee) this.moteur.marquerEnvoyee(id);
      const commande = await this.moteur.accepterDevis(id, d);
      await this.programmer();
      return { commande };
    }
    return { ok: true };
  }],

  ['GET', /^\/clients$/, function () { return this.db.tous("SELECT c.id, c.nom, c.langue, c.source, c.fictif, c.maj, (SELECT texte FROM messages m WHERE m.client_id=c.id AND m.etat!='brouillon' ORDER BY id DESC LIMIT 1) AS dernier, (SELECT cree FROM messages m WHERE m.client_id=c.id ORDER BY id DESC LIMIT 1) AS quand, (SELECT COUNT(*) FROM messages m WHERE m.client_id=c.id AND m.etat IN ('attention','brouillon')) AS attention, (SELECT COUNT(*) FROM commandes k WHERE k.client_id=c.id) AS commandes FROM clients c ORDER BY attention DESC, COALESCE(quand, c.maj) DESC LIMIT 200"); }],
  ['GET', /^\/clients\/(\d+)$/, function ({ id }) { const c = trouver(this.db, 'clients', id); return { ...c, messages: this.db.tous('SELECT * FROM messages WHERE client_id=? ORDER BY id', id), commandes: this.db.tous('SELECT id, titre, etat, prix, devise FROM commandes WHERE client_id=? ORDER BY id DESC', id) }; }],
  ['POST', /^\/clients\/(\d+)\/(message|recu|note|effacer)$/, async function ({ id, verbe, corps }) {
    const { db } = this, c = trouver(db, 'clients', id);
    if (verbe === 'message') {
      this.moteur.ecrireClient(id, court(4000).parse(corps.texte), { auteur: 'agence' });
      db.ecrire("DELETE FROM messages WHERE client_id=? AND etat='brouillon'", id);
      db.ecrire("UPDATE messages SET etat='traite' WHERE client_id=? AND etat IN ('attention','a_traiter')", id);
      db.journal('Toi', 'Message au client', c.nom);
    }
    // Message reçu ailleurs (plateforme, e-mail) : l'agence prépare la réponse.
    if (verbe === 'recu') { const m = this.moteur.ecrireClient(id, court(4000).parse(corps.texte), { auteur: 'client', etat: 'a_traiter' }); file.ajouter(db, 'repondre', { client: id }, { cle: 'repondre:' + m }); await this.programmer(); }
    if (verbe === 'note') db.modifier('clients', id, { note: z.string().max(2000).parse(corps.note), maj: db.maintenant() });
    if (verbe === 'effacer') {
      if (db.un("SELECT id FROM commandes WHERE client_id=? AND etat NOT IN ('livree','terminee','annulee')", id)) throw new Refus('Ce client a une commande en cours.', 409);
      db.ecrire('DELETE FROM messages WHERE client_id=?', id);
      db.modifier('clients', id, { nom: 'Client effacé', contact: null, jeton: null, note: null, maj: db.maintenant() });
      db.ecrire("UPDATE opportunites SET texte='(effacé)', client=NULL, titre='Demande effacée' WHERE client_id=?", id);
      db.ecrire("UPDATE commandes SET brief='(effacé)' WHERE client_id=?", id);
      db.ecrire("DELETE FROM sauvegardes");
      db.journal('Toi', 'Données d\'un client effacées', '');
    }
    return { ok: true };
  }],

  ['GET', /^\/commandes$/, function () { return this.db.tous("SELECT k.id, k.titre, k.etat, k.prix, k.devise, k.echeance, k.fictif, k.maj, c.nom AS client, (SELECT COUNT(*) FROM livrables l WHERE l.commande_id=k.id) AS total, (SELECT COUNT(*) FROM livrables l WHERE l.commande_id=k.id AND l.etat='valide') AS valides, (SELECT COUNT(*) FROM livrables l WHERE l.commande_id=k.id AND l.etat='bloque') AS bloques FROM commandes k JOIN clients c ON c.id=k.client_id ORDER BY k.etat IN ('terminee','annulee'), k.id DESC LIMIT 200"); }],
  ['GET', /^\/commandes\/(\d+)$/, function ({ id }) {
    const c = trouver(this.db, 'commandes', id), l = this.db.tous('SELECT id, agent, titre, fichier, criteres, version, controle, etat, length(contenu) AS taille FROM livrables WHERE commande_id=?', id).map((x) => ({ ...x, criteres: json(x.criteres, []), controle: json(x.controle), agentNom: AGENTS[x.agent]?.nom }));
    return { ...c, plan: json(c.plan), client: this.db.un('SELECT id, nom FROM clients WHERE id=?', c.client_id), livrables: l, finances: this.db.tous('SELECT * FROM finances WHERE commande_id=? ORDER BY id', id), dossier: dossier(c, l) };
  }],
  ['POST', /^\/commandes\/(\d+)\/(produire|livrer|terminer|annuler|modifier|completer)$/, async function ({ id, verbe, corps }) {
    const { db } = this, c = trouver(db, 'commandes', id), t = db.maintenant();
    const exiger = (...etats) => { if (!etats.includes(c.etat)) throw new Refus('Action impossible dans l\'état actuel de la commande.', 409); };
    if (verbe === 'completer' || verbe === 'produire') {
      exiger('a_confirmer', 'en_attente', 'en_production');
      if (verbe === 'completer') { db.modifier('commandes', id, { brief: `${c.brief}\n\nPrécisions :\n${court(4000).parse(corps.texte)}` }); db.ecrire("DELETE FROM livrables WHERE commande_id=? AND contenu IS NULL", id); }
      db.modifier('commandes', id, { etat: 'en_production', maj: t });
      relancerProduction(db, id);
    }
    if (verbe === 'livrer') { exiger('a_livrer'); file.ajouter(db, 'livrer', { id }, { cle: `livrer:${id}:${t}` }); }
    if (verbe === 'terminer') { exiger('livree', 'a_confirmer', 'en_attente', 'en_production', 'a_livrer'); db.modifier('commandes', id, { etat: 'terminee', maj: t }); }
    if (verbe === 'annuler') { exiger('a_confirmer', 'en_attente', 'en_production', 'a_livrer', 'livree'); db.modifier('commandes', id, { etat: 'annulee', maj: t }); db.ecrire("DELETE FROM finances WHERE commande_id=? AND type='signe'", id); }
    if (verbe === 'modifier') { exiger('livree', 'a_livrer'); this.moteur.reviser(c, court(2000, 5).parse(corps.texte)); }
    db.journal('Toi', { produire: 'Production lancée', completer: 'Brief complété', livrer: 'Livraison autorisée', terminer: 'Commande terminée', annuler: 'Commande annulée', modifier: 'Modification demandée' }[verbe], c.titre);
    await this.programmer();
    return { ok: true };
  }],
  ['GET', /^\/production$/, function () { return this.db.tous("SELECT l.id, l.titre, l.fichier, l.agent, l.etat, l.version, l.controle, k.id AS commande, k.titre AS mission, k.fictif FROM livrables l JOIN commandes k ON k.id=l.commande_id WHERE k.etat IN ('en_production','en_attente','a_livrer') ORDER BY k.id DESC, l.id").map((l) => ({ ...l, controle: json(l.controle), agentNom: AGENTS[l.agent]?.nom })); }],
  ['GET', /^\/livrables\/(\d+)$/, function ({ id, q }) { const l = trouver(this.db, 'livrables', id); if (!l.contenu) throw new Refus('Pas encore produit.', 404); return this.fichier(l, q.has('voir')); }],
  ['POST', /^\/livrables\/(\d+)\/(valider)$/, async function ({ id }) {
    const l = trouver(this.db, 'livrables', id);
    if (!['bloque', 'a_controler'].includes(l.etat) || !l.contenu) throw new Refus('Rien à valider.', 409);
    this.db.modifier('livrables', id, { etat: 'valide', maj: this.db.maintenant() });
    this.db.journal('Toi', 'Livrable validé malgré le contrôle', l.fichier);
    this.moteur.finirProduction(l.commande_id);
    await this.programmer();
    return { ok: true };
  }],

  ['GET', /^\/agents$/, function () {
    const { db } = this, jour = jourUTC(db.maintenant() - 7 * JOUR);
    const conso = Object.fromEntries(db.tous('SELECT agent, SUM(appels) AS appels, SUM(neurones) AS neurones FROM conso WHERE jour>=? GROUP BY agent', jour).map((l) => [l.agent, l]));
    return Object.entries(AGENTS).map(([id, a]) => ({ id, nom: a.nom, role: a.role, competences: a.competences, fichiers: a.fichiers, limites: a.limites, consigne: a.consigne, appels: conso[id]?.appels ?? 0, neurones: Math.round(conso[id]?.neurones ?? 0), enCours: db.un("SELECT COUNT(*) AS n FROM livrables l JOIN commandes c ON c.id=l.commande_id WHERE l.agent=? AND l.etat='a_faire' AND c.etat='en_production'", id).n, valides: db.un("SELECT COUNT(*) AS n FROM livrables WHERE agent=? AND etat='valide'", id).n, bloques: db.un("SELECT COUNT(*) AS n FROM livrables WHERE agent=? AND etat='bloque'", id).n }));
  }],

  ['GET', /^\/finances$/, function () { const { db } = this; return { ...chiffres(db), lignes: db.tous('SELECT f.*, k.titre FROM finances f LEFT JOIN commandes k ON k.id=f.commande_id WHERE f.fictif=0 ORDER BY f.id DESC LIMIT 200'), commandes: db.tous("SELECT id, titre, prix, devise FROM commandes WHERE fictif=0 AND etat!='annulee' ORDER BY id DESC LIMIT 50"), commissions: COMMISSIONS }; }],
  ['POST', /^\/finances$/, function ({ corps }) {
    const d = z.object({ type: z.enum(['encaisse', 'commission', 'depense']), montant: z.coerce.number().positive().max(1e6), commande: z.coerce.number().int().positive().nullable().catch(null), note: z.string().trim().max(200).default('') }).parse(corps);
    const c = d.commande && trouver(this.db, 'commandes', d.commande);
    if (c?.fictif) throw new Refus('Commande fictive : aucun montant réel possible.', 409);
    this.db.inserer('finances', { commande_id: d.commande, type: d.type, montant_eur: d.montant, note: d.note, cree: this.db.maintenant() });
    this.db.journal('Toi', 'Mouvement saisi', `${d.type} ${d.montant} €`);
    return { ok: true };
  }],
  ['POST', /^\/finances\/(\d+)\/(supprimer)$/, function ({ id }) { const l = trouver(this.db, 'finances', id); if (l.type === 'signe') throw new Refus('Le montant signé suit la commande : annule la commande.', 409); this.db.ecrire('DELETE FROM finances WHERE id=?', id); this.db.journal('Toi', 'Mouvement supprimé', `${l.type} ${l.montant_eur} €`); return { ok: true }; }],

  ['GET', /^\/statistiques$/, function () {
    const { db } = this;
    const groupe = (e) => db.tous(`SELECT ${e} AS nom, COUNT(*) AS detectees, SUM(o.etat IN ('retenue','candidatee','gagnee')) AS retenues, SUM(c.envoyee IS NOT NULL) AS envoyees, SUM(c.repondue IS NOT NULL) AS reponses, SUM(c.etat='gagnee') AS gagnees FROM opportunites o LEFT JOIN candidatures c ON c.opportunite_id=o.id WHERE o.fictif=0 AND o.analyse IS NOT NULL GROUP BY nom ORDER BY detectees DESC LIMIT 12`);
    return { total: chiffres(db), semaine: chiffres(db, db.maintenant() - 7 * JOUR), sources: groupe('o.source').map((s) => ({ ...s, nom: CONNECTEURS[s.nom]?.nom ?? s.nom })), categories: groupe("json_extract(o.analyse,'$.categorie')"), refus: db.tous("SELECT CASE WHEN instr(raison,' :')>0 THEN substr(raison,1,instr(raison,' :')-1) ELSE rtrim(raison,'.') END AS nom, COUNT(*) AS n FROM opportunites WHERE etat='refusee' AND fictif=0 GROUP BY nom ORDER BY n DESC LIMIT 8"), bilans: db.tous('SELECT jour, contenu FROM bilans ORDER BY jour DESC LIMIT 14').map((b) => ({ jour: b.jour, ...json(b.contenu) })).reverse(), ia: db.tous('SELECT jour, SUM(neurones) AS neurones, SUM(appels) AS appels FROM conso GROUP BY jour ORDER BY jour DESC LIMIT 14').reverse() };
  }],

  ['GET', /^\/reglages$/, function () { const { db } = this, vus = Object.fromEntries(db.tous('SELECT * FROM sources').map((s) => [s.id, s])); return { valeurs: lireReglages(db), modeles: MODELES, connecteurs: Object.entries(CONNECTEURS).map(([id, c]) => ({ id, nom: c.nom, url: c.url, mode: c.mode === 'verrouille' && c.autorise(this.env) ? 'auto' : c.mode, recherche: c.recherche, candidature: c.candidature, regle: c.regle, coupable: Boolean(c.chercher), ...vus[id] })) }; }],
  ['POST', /^\/reglages$/, function ({ corps }) { const v = ecrireReglages(this.db, corps); this.db.journal('Toi', 'Réglages modifiés', Object.keys(corps).join(', ')); return v; }],

  ['GET', /^\/securite$/, function () { const { db } = this; return { mode: this.mode, battement: lireValeur(db, 'battement', 0), codeInitial: !lireValeur(db, 'code'), taille: this.taille(), taches: db.tous("SELECT id, type, etat, essais, apres, erreur, maj FROM taches WHERE etat IN ('echec','encours') OR (etat='attente') ORDER BY CASE etat WHEN 'echec' THEN 0 WHEN 'encours' THEN 1 ELSE 2 END, apres LIMIT 60"), sauvegardes: db.tous('SELECT id, motif, cree, length(contenu) AS taille FROM sauvegardes ORDER BY id DESC'), sessions: db.un('SELECT COUNT(*) AS n FROM sessions WHERE expire>?', db.maintenant()).n, journal: db.tous('SELECT * FROM journal ORDER BY id DESC LIMIT 100') }; }],
  ['POST', /^\/taches\/(\d+)\/(relancer|supprimer)$/, async function ({ id, verbe }) { if (verbe === 'relancer') { if (!file.relancer(this.db, id)) throw new Refus('Cette tâche n\'est pas en échec.', 409); await this.programmer(); } else this.db.ecrire("DELETE FROM taches WHERE id=? AND etat='echec'", id); return { ok: true }; }],
  ['POST', /^\/sauvegardes$/, function () { this.db.journal('Toi', 'Sauvegarde créée'); return { id: sauvegarder(this.db, 'manuelle') }; }],
  ['POST', /^\/sauvegardes\/(\d+)\/(restaurer)$/, async function ({ id, corps }) {
    await securite.verifierCode(this.db, this.env, corps.code);
    if (this.mode !== 'arret') throw new Refus('Lance d\'abord l\'arrêt d\'urgence : rien ne doit tourner pendant une restauration.', 409);
    this.transaction(() => restaurer(this.db, id));
    this.db.journal('Toi', 'Sauvegarde restaurée', String(id));
    return { ok: true };
  }],
  ['GET', /^\/export$/, function () { return new Response(JSON.stringify(exporter(this.db)), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="agence-${jourParis(this.db.maintenant())}.json"` } }); }],
  ['POST', /^\/code\/renouveler$/, async function ({ corps }) { await securite.verifierCode(this.db, this.env, corps.code); const code = await securite.renouvelerCode(this.db); this.db.journal('Toi', 'Code d\'accès renouvelé'); return ok({ code }, { 'set-cookie': await securite.ouvrirSession(this.db, 'renouvellement') }); }],

  ['GET', /^\/alertes$/, function () { return this.db.tous('SELECT * FROM alertes ORDER BY id DESC LIMIT 60'); }],
  ['POST', /^\/alertes\/lues$/, function () { this.db.ecrire('UPDATE alertes SET lue=1 WHERE lue=0'); return { ok: true }; }],
  ['GET', /^\/push\/cle$/, async function () { return { cle: (await clePush(this.db)).publique }; }],
  ['POST', /^\/push\/abonner$/, async function ({ corps }) {
    const u = adressePush(corps.url);
    if (!u) throw new Refus('Service de notification non reconnu.');
    this.db.ecrire('INSERT OR IGNORE INTO abonnements(url,cree) VALUES(?,?)', u, this.db.maintenant());
    this.alerter('succes', 'Notifications activées', 'Tu seras prévenu ici des commandes, réponses et problèmes.', '/');
    this.aPousser = false;
    return { envoyes: await pousser(this.db) };
  }],

  ['POST', /^\/demonstration$/, async function () {
    if (this.db.un("SELECT id FROM taches WHERE etat IN ('attente','encours') AND charge LIKE '%\"demo\":true%'")) throw new Refus('Une démonstration est déjà en cours.', 409);
    const id = await enregistrer(this.db, 'autre', { ...DEMO, publie: this.db.maintenant() }, 1);
    file.ajouter(this.db, 'analyser', { id, demo: true }, { cle: 'analyser:' + id });
    this.db.journal('Toi', 'Démonstration fictive lancée');
    await this.programmer();
    return { id };
  }],
];
