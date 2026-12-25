import { useEffect, useState } from 'react';
import { TACHES, api, argent, copier, depuis, jour, nombre, useDonnees } from '../outils.js';
import { Barres, Champ, Etat, Interrupteur, Page, Section, Vide, useOutils } from '../composants.jsx';
import { Controles } from './accueil.jsx';

const TYPES = { signe: 'Signé', encaisse: 'Encaissé', commission: 'Commission', depense: 'Dépense' };
export function Finances() {
  const s = useDonnees('/finances', 30000), f = s.d, vide = { type: 'encaisse', montant: '', commande: '', note: '' }, [n, poser] = useState(vide), { agir, confirmer } = useOutils();
  const maj = (c) => (v) => poser({ ...n, [c]: v });
  return <Page titre="Finances" source={s}>{f && <>
    <dl className="argent"><div className="grand"><dt>Bénéfice net encaissé</dt><dd>{argent(f.benefice)}</dd></div><div><dt>Chiffre d'affaires signé</dt><dd>{argent(f.signe)}</dd></div><div><dt>Paiements en attente</dt><dd>{argent(f.attendu)}</dd></div><div><dt>Revenus encaissés</dt><dd>{argent(f.encaisse)}</dd></div><div><dt>Commissions</dt><dd>{argent(f.commission)}</dd></div><div><dt>Dépenses</dt><dd>{argent(f.depense)}</dd></div><div><dt>Infrastructure</dt><dd>{argent(0)}</dd></div></dl>
    <p className="bandeau">Une commande gagnée compte en « signé », jamais en encaissé. Saisis un paiement quand l'argent est réellement arrivé, en euros. Les impôts et cotisations ne sont pas déduits.</p>
    <Section titre="Saisir un mouvement"><form className="pile" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => api('/finances', { ...n, commande: n.commande || null }), 'Mouvement enregistré')) { poser(vide); s.charger(); } }}><Champ nom="Type" value={n.type} onChange={maj('type')} options={[['encaisse', 'Paiement encaissé'], ['commission', 'Commission de plateforme'], ['depense', 'Dépense']]} /><Champ nom="Montant (€)" type="number" inputMode="decimal" min="0.01" step="0.01" value={n.montant} onChange={maj('montant')} required /><Champ nom="Commande" value={n.commande} onChange={maj('commande')} options={[['', 'Aucune'], ...f.commandes.map((c) => [c.id, c.titre.slice(0, 60)])]} /><Champ nom="Note (facultatif)" value={n.note} onChange={maj('note')} maxLength={200} /><button className="bouton plein">Enregistrer</button></form></Section>
    <Section titre="Mouvements">{f.lignes.length ? <ul className="liste">{f.lignes.map((l) => <li key={l.id}><p className="ligne"><b>{TYPES[l.type]}</b><span>{jour(l.cree)}</span><b className="bout">{['commission', 'depense'].includes(l.type) ? '−' : ''}{argent(l.montant_eur)}</b></p><p>{[l.titre, l.note].filter(Boolean).join(' · ')}</p>{l.type !== 'signe' && <button className="bouton petit" style={{ justifySelf: 'start' }} onClick={async () => { if (await confirmer({ titre: 'Supprimer ce mouvement ?', action: 'Supprimer', danger: true }) && (await agir(() => api(`/finances/${l.id}/supprimer`, {}), 'Mouvement supprimé'))) s.charger(); }}>Supprimer</button>}</li>)}</ul> : <Vide titre="Aucun mouvement">Le premier apparaîtra avec ta première commande.</Vide>}</Section></>}
  </Page>;
}

const Tableau = ({ lignes }) => <div className="defile"><table><thead><tr><th>Nom</th><th>Vues</th><th>Retenues</th><th>Envoyées</th><th>Gagnées</th></tr></thead><tbody>{lignes.map((l) => <tr key={l.nom}><td>{l.nom}</td><td>{l.detectees}</td><td>{l.retenues}</td><td>{l.envoyees}</td><td>{l.gagnees}</td></tr>)}</tbody></table></div>;
export function Statistiques() {
  const s = useDonnees('/statistiques', 60000), d = s.d, t = d?.total, taux = (a, b) => (b ? `${Math.round(a / b * 100)} %` : 'pas encore');
  return <Page titre="Statistiques" source={s}>{d && <>
    <dl className="argent"><div><dt>Taux de réponse</dt><dd>{taux(t.reponses, t.envoyees)}</dd></div><div><dt>Taux de réussite</dt><dd>{taux(t.gagnees, t.envoyees)}</dd></div><div><dt>Missions en 7 jours</dt><dd>{d.semaine.detectees}</dd></div><div><dt>Envoyées en 7 jours</dt><dd>{d.semaine.envoyees}</dd></div></dl>
    <p className="bandeau">Les missions fictives sont exclues. Les chances estimées se corrigent d'elles-mêmes avec tes résultats sur chaque plateforme.</p>
    <Section titre="Activité"><Barres nom="Missions détectées par jour" lignes={d.bilans.map((b) => ({ nom: jour(new Date(b.jour)), v: b.detectees }))} /><Barres nom="Budget IA consommé par jour" lignes={d.ia.map((b) => ({ nom: jour(new Date(b.jour)), v: Math.round(b.neurones) }))} format={(n) => nombre(n) + ' neurones'} />{!d.bilans.length && !d.ia.length && <Vide titre="Pas encore d'historique">Le premier bilan est enregistré ce soir à 20 h.</Vide>}</Section>
    {d.sources.length > 0 && <Section titre="Par source"><Tableau lignes={d.sources} /></Section>}{d.categories.length > 0 && <Section titre="Par prestation"><Tableau lignes={d.categories} /></Section>}
    {d.refus.length > 0 && <Section titre="Raisons de refus"><ul className="liste">{d.refus.map((r) => <li key={r.nom}><p className="ligne"><span style={{ flex: 1 }}>{r.nom}</span><b>{r.n}</b></p></li>)}</ul></Section>}</>}
  </Page>;
}

const MODES = { auto: ['Automatique', 'vert'], assiste: ['Assisté', 'violet'], verrouille: ['Verrouillé', 'ambre'] };
export function Parametres() {
  const s = useDonnees('/reglages', 300000), { agir, annoncer } = useOutils(), [v, poser] = useState(null), [change, changer] = useState({});
  useEffect(() => { if (s.d && !v) poser(s.d.valeurs); }, [s.d, v]);
  if (!v) return <Page titre="Paramètres" source={s} />;
  const maj = (c) => (x) => { poser({ ...v, [c]: x }); changer({ ...change, [c]: x }); };
  const direct = async (corps, mot) => { const r = await agir(() => api('/reglages', corps), mot); if (r) poser({ ...r, ...change }); s.charger(); };
  const enregistrer = async () => { const r = await agir(() => api('/reglages', change), 'Réglages enregistrés'); if (r) { poser(r); changer({}); } };
  const N = (c, nom, aide) => <Champ nom={nom} aide={aide} type="number" inputMode="decimal" value={v[c]} onChange={maj(c)} />;
  const T = (c, nom, p = {}) => <Champ nom={nom} value={v[c]} onChange={maj(c)} {...p} />;
  return <Page titre="Paramètres" source={s}>
    <Notifications agir={agir} annoncer={annoncer} />
    <Section titre="Ton agence">{T('nomAgence', 'Nom commercial', { maxLength: 60 })}{T('presentation', 'Présentation affichée aux clients', { long: 4, maxLength: 600 })}{T('responsable', 'Ton nom ou ta raison sociale')}{T('siret', 'SIRET')}{T('adresse', 'Adresse professionnelle')}{T('email', 'E-mail de contact', { type: 'email' })}
      <Interrupteur nom="Ouvrir la vitrine publique" aide={v.vitrine ? `Ouverte : ${location.origin}/studio` : 'Les clients y déposent leur demande et reçoivent un devis seuls. Enregistre d\'abord les champs ci-dessus.'} value={v.vitrine} onChange={(x) => direct({ ...change, vitrine: x }, x ? 'Vitrine ouverte' : 'Vitrine fermée')} />{v.vitrine && <button className="bouton" onClick={async () => { await copier(location.origin + '/studio'); annoncer('Lien copié'); }}>Copier le lien de la vitrine</button>}</Section>
    <Section titre="Automatismes"><Interrupteur nom="Répondre aux clients" aide="Remboursements, litiges, juridique et hors périmètre te sont toujours transmis." value={v.reponseAuto} onChange={(x) => direct({ reponseAuto: x })} /><Interrupteur nom="Lancer la production" aide="Dès qu'un devis est validé, dans tes limites." value={v.productionAuto} onChange={(x) => direct({ productionAuto: x })} /><Interrupteur nom="Livrer sans mon accord" aide="Déconseillé au début : relis d'abord quelques livraisons." value={v.livraisonAuto} onChange={(x) => direct({ livraisonAuto: x })} /></Section>
    <Section titre="Prix et limites">{N('tarifHoraire', 'Tarif horaire (€)')}{N('prixMinimum', 'Prix minimum d\'une mission (€)')}{N('remiseMax', 'Remise maximale (%)')}{N('margeMin', 'Marge minimale (%)')}{N('engagementMax', 'Engagement maximal sans ton accord (€)')}{N('commandesMax', 'Commandes simultanées')}{N('heuresParJour', 'Heures de travail par jour', 'Sert à calculer les délais annoncés.')}{N('candidaturesParJour', 'Candidatures par jour')}{T('zones', 'Zones acceptées', { aide: 'Une annonce réservée à un autre lieu est écartée avant analyse.' })}</Section>
    <Section titre="Intelligence artificielle">{N('neuronesParJour', 'Budget quotidien (neurones)', 'Cloudflare offre 10 000 neurones par jour à tout ton compte, Runloop compris.')}<Champ nom="Modèle rapide" value={v.modeleSimple} onChange={maj('modeleSimple')} options={s.d.modeles.map((m) => [m, m.split('/').pop()])} /><Champ nom="Modèle avancé" value={v.modeleAvance} onChange={maj('modeleAvance')} options={s.d.modeles.map((m) => [m, m.split('/').pop()])} /></Section>
    {Object.keys(change).length > 0 && <button className="bouton plein" style={{ position: 'sticky', bottom: 'calc(env(safe-area-inset-bottom) + 84px)', zIndex: 5 }} onClick={enregistrer}>Enregistrer les changements</button>}
    <Section titre="Connecteurs"><div className="liste">{s.d.connecteurs.map((c) => <div key={c.id}><p className="ligne"><span className={'etat ' + MODES[c.mode][1]}>{MODES[c.mode][0]}</span>{c.dernier && <span className="bout">lu {depuis(c.dernier)}</span>}</p><h3>{c.nom}</h3><p>Recherche : {c.recherche}</p><p>Candidature : {c.candidature}</p><p>{c.regle}</p>{c.erreur && <p className="bandeau rouge">{c.erreur}</p>}{c.vues > 0 && <p className="ligne"><span><b>{nombre(c.vues)}</b> annonces lues</span><span><b>{nombre(c.nouvelles)}</b> gardées</span></p>}{c.coupable && c.mode === 'auto' && <Interrupteur nom="Source active" value={!v.sourcesCoupees.includes(c.id)} onChange={(x) => direct({ sourcesCoupees: x ? v.sourcesCoupees.filter((y) => y !== c.id) : [...v.sourcesCoupees, c.id] })} />}</div>)}</div></Section>
    <Section titre="Essai complet"><p className="ligne">Lance une mission fictive de bout en bout : analyse, devis, production, contrôle, livraison. Elle reste hors des statistiques.</p><button className="bouton" onClick={() => agir(() => api('/demonstration', {}), 'Démonstration lancée, suis-la dans Production')}>Lancer la démonstration</button></Section>
  </Page>;
}

function Notifications({ agir, annoncer }) {
  const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, [ok, poser] = useState(possible && Notification.permission === 'granted');
  if (!possible) return <p className="bandeau ambre">Pour recevoir les alertes, installe d'abord l'app : dans Safari, Partager, puis Sur l'écran d'accueil, et ouvre-la depuis son icône.</p>;
  if (ok) return null;
  const activer = async () => {
    if ((await Notification.requestPermission()) !== 'granted') { annoncer('Notifications refusées. Autorise-les dans Réglages iOS.', true); return; }
    await agir(async () => { const { cle } = await api('/push/cle'), r = await navigator.serviceWorker.ready; const a = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(cle.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) }); await api('/push/abonner', { url: a.endpoint }); poser(true); }, 'Notifications activées');
  };
  return <button className="bouton plein" onClick={activer}>Activer les notifications</button>;
}

export function Securite() {
  const s = useDonnees('/securite', 10000), d = s.d, { agir, confirmer } = useOutils(), [code, poser] = useState(null);
  const faire = async (c, mot, corps = {}) => { const r = await agir(() => api(c, corps), mot); if (r) s.charger(); return r; };
  return <Page titre="Sécurité" source={s}>{d && <>
    <Controles e={d} charger={s.charger} />
    {code && <div className="devis"><p>Ton nouveau code. Il ne sera plus jamais affiché : range-le dans ton gestionnaire de mots de passe.</p><b className="prose" style={{ userSelect: 'all' }}>{code}</b><button className="bouton" onClick={() => copier(code)}>Copier</button></div>}
    {d.codeInitial && !code && <p className="bandeau ambre">Tu utilises encore le code de départ, écrit dans une conversation. Renouvelle-le.</p>}
    <Section titre="Accès"><p className="ligne">{d.sessions} appareil{d.sessions > 1 ? 's' : ''} connecté{d.sessions > 1 ? 's' : ''}</p><div className="rangee"><button className="bouton" onClick={async () => { const c = await confirmer({ titre: 'Renouveler le code', texte: 'Tous les autres appareils sont déconnectés.', action: 'Renouveler', code: true }); if (c) { const r = await faire('/code/renouveler', null, { code: c }); if (r) poser(r.code); } }}>Renouveler le code</button><button className="bouton" onClick={async () => { await agir(() => api('/deconnexion', {})); dispatchEvent(new Event('deconnecte')); }}>Se déconnecter</button></div></Section>
    <Section titre="Tâches">{d.taches.length ? <ul className="liste">{d.taches.map((t) => <li key={t.id}><p className="ligne"><Etat v={t.etat} /><span className="bout">{t.etat === 'attente' ? depuis(t.apres) : depuis(t.maj)}</span></p><h3>{TACHES[t.type] ?? t.type}</h3>{t.erreur && <p>{t.erreur}</p>}{t.etat === 'echec' && <div className="rangee"><button className="bouton petit" onClick={() => faire(`/taches/${t.id}/relancer`, 'Tâche relancée')}>Relancer</button><button className="bouton petit" onClick={() => faire(`/taches/${t.id}/supprimer`, 'Tâche supprimée')}>Supprimer</button></div>}</li>)}</ul> : <Vide titre="File vide">Aucune tâche en attente ni en échec.</Vide>}</Section>
    <Section titre="Sauvegardes" action={<button className="bouton petit" onClick={() => faire('/sauvegardes', 'Sauvegarde créée')}>Créer</button>}><p className="ligne">Une copie chaque nuit, dix conservées. Télécharge-en une de temps en temps pour l'avoir hors de Cloudflare.</p><a className="bouton" href="/api/export" download>Télécharger mes données</a>{d.sauvegardes.length > 0 && <ul className="liste">{d.sauvegardes.map((x) => <li key={x.id}><p className="ligne"><b>{jour(x.cree)}</b><span>{x.motif}</span><span>{Math.ceil(x.taille / 1024)} Ko</span><button className="bouton petit bout" onClick={async () => { const c = await confirmer({ titre: 'Restaurer cette sauvegarde ?', texte: 'L\'état actuel est d\'abord sauvegardé, puis remplacé. L\'arrêt d\'urgence doit être actif.', action: 'Restaurer', danger: true, code: true }); if (c) faire(`/sauvegardes/${x.id}/restaurer`, 'Sauvegarde restaurée', { code: c }); }}>Restaurer</button></p></li>)}</ul>}</Section>
    <Section titre="Journal"><ul className="liste">{d.journal.map((j) => <li key={j.id}><p className="ligne"><b>{j.action}</b><span className="bout">{depuis(j.cree)}</span></p><p>{j.acteur}{j.detail && ' · ' + j.detail}</p></li>)}</ul></Section></>}
  </Page>;
}
