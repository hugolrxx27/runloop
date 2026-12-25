import { useState } from 'react';
import { TACHES, api, aller, argent, depuis, heure, nombre, useDonnees } from '../outils.js';
import { Icone, Lien, Page, Section, Vide, useOutils } from '../composants.jsx';

const IDEES = ['Analyse les nouvelles missions', 'Fais le bilan de la journée', 'Montre-moi les missions les plus rentables', 'Mets les candidatures en pause'];

export function Accueil() {
  const s = useDonnees('/etat', 8000), e = s.d;
  return <Page titre="Agence" source={s} action={<Lien vers="/alertes" className="rond" aria-label={e?.alertes ? `${e.alertes} alertes non lues` : 'Alertes'}><Icone nom="cloche" />{e?.alertes > 0 && <i />}</Lien>}>
    {e && <><Coeur e={e} quand={s.quand} /><Controles e={e} charger={s.charger} />
      <AFaire e={e} />
      <Ordre charger={s.charger} />
      <Section titre="Depuis le début">
        <nav className="filiere" aria-label="Étapes">{[['Détectées', e.total.detectees, '/opportunites'], ['Retenues', e.total.retenues, '/opportunites'], ['Envoyées', e.total.envoyees, '/candidatures'], ['Réponses', e.total.reponses, '/candidatures'], ['Gagnées', e.total.gagnees, '/commandes']].map(([t, n, v]) => <Lien key={t} vers={v}><b>{nombre(n)}</b><span>{t}</span></Lien>)}</nav>
        <p className="ligne"><span><b>{e.total.enCours}</b> commande{e.total.enCours > 1 ? 's' : ''} en cours</span><span><b>{e.total.livrees}</b> livrée{e.total.livrees > 1 ? 's' : ''}</span><span><b>{e.taches.echec}</b> tâche{e.taches.echec > 1 ? 's' : ''} en erreur</span></p>
      </Section>
      <Section titre="Argent" action={<Lien vers="/finances" className="ligne">Détail</Lien>}>
        <dl className="argent"><div className="grand"><dt>Bénéfice net encaissé</dt><dd>{argent(e.total.benefice)}</dd></div><div><dt>Encaissé</dt><dd>{argent(e.total.encaisse)}</dd></div><div><dt>À recevoir</dt><dd>{argent(e.total.attendu)}</dd></div><div><dt>Commissions</dt><dd>{argent(e.total.commission)}</dd></div><div><dt>Dépenses</dt><dd>{argent(e.total.depense)}</dd></div></dl>
      </Section>
      <Section titre="Dernières actions"><ul className="liste">{e.journal.map((j, i) => <li key={i}><h3>{j.action}</h3>{j.detail && <p className="deux">{j.detail}</p>}<p className="ligne">{j.acteur}<span>{depuis(j.cree)}</span></p></li>)}</ul></Section></>}
  </Page>;
}

function Coeur({ e, quand }) {
  const part = Math.min(1, e.ia.neurones / e.ia.plafond), tour = 2 * Math.PI * 88;
  const classe = e.mode === 'marche' ? (e.vivant ? 'vivant' : 'pause') : e.mode;
  const titre = e.mode === 'arret' ? 'Arrêt d\'urgence' : e.mode === 'pause' ? 'Commercial en pause' : !e.vivant ? 'Moteur en retard' : e.active ? TACHES[e.active] : 'L\'agence veille';
  return <div className="coeur">
    <div className={'anneau ' + classe}><svg viewBox="0 0 196 196" fill="none" strokeWidth="9" strokeLinecap="round" role="img" aria-label={`Budget IA du jour utilisé à ${Math.round(part * 100)} %`}><circle className="piste" cx="98" cy="98" r="88" /><circle className="arc" cx="98" cy="98" r="88" strokeDasharray={`${Math.max(.02, part) * tour} ${tour}`} /><circle className="orbite" cx="98" cy="10" r="6" fill="#d9ccff" stroke="none" /></svg>
      <span className="chiffre">{nombre(e.jour.detectees)}</span><small>{e.jour.detectees > 1 ? 'missions détectées' : 'mission détectée'} en 24 h</small></div>
    <h2>{titre}</h2>
    <p>Dernière exécution {depuis(e.battement)} · {e.taches.attente} tâche{e.taches.attente > 1 ? 's' : ''} en attente</p>
    <p>{e.ia.fournisseur ? `Budget IA du jour : ${Math.round(part * 100)} %` : 'Aucun moteur IA relié'} · actualisé à {heure(quand)}</p>
  </div>;
}

export function Controles({ e, charger }) {
  const { agir, confirmer } = useOutils();
  const passer = async (action) => {
    let code;
    if (action === 'arret' && !(await confirmer({ titre: 'Tout arrêter ?', texte: 'Plus aucune tâche ni aucun envoi ne partira. Rien n\'est perdu ; la reprise demandera ton code.', action: 'Arrêter', danger: true }))) return;
    if (action === 'reprendre') { code = await confirmer({ titre: 'Reprendre les opérations ?', texte: 'La base, l\'IA et les tâches en échec sont vérifiées avant la reprise.', action: 'Reprendre', code: e.mode === 'arret' }); if (!code) return; }
    const r = await agir(() => api('/controle', { action, code }), { pause: 'Commercial en pause', arret: 'Tout est arrêté', reprendre: null }[action]);
    if (r?.verifications?.length) { const non = r.verifications.filter((v) => !v.ok); await agir(async () => {}, non.length ? 'Reprise faite. À voir : ' + non.map((v) => v.nom).join(', ') : 'Vérifié, l\'agence repart'); }
    charger();
  };
  return <div className="rangee">{e.mode === 'marche' ? <button className="bouton" onClick={() => passer('pause')}>Pause</button> : <button className="bouton plein" onClick={() => passer('reprendre')}>Reprendre</button>}{e.mode !== 'arret' && <button className="bouton danger" onClick={() => passer('arret')}>Arrêt d'urgence</button>}</div>;
}

function AFaire({ e }) {
  const l = [[e.aFaire.candidatures, 'candidature à envoyer', 'candidatures à envoyer', '/candidatures'], [e.aFaire.messages, 'client attend ta réponse', 'clients attendent ta réponse', '/conversations'], [e.aFaire.commandes, 'commande demande ton accord', 'commandes demandent ton accord', '/commandes']].filter(([n]) => n);
  if (!e.identite) l.push(['!', 'Renseigne ton agence pour ouvrir la vitrine', '', '/parametres']);
  if (!e.push) l.push(['!', 'Active les notifications', '', '/parametres']);
  return l.length ? <Section titre="Pour toi"><div className="afaire">{l.map(([n, s, p, v]) => <Lien key={s} vers={v}><b>{n}</b>{n > 1 ? p : s}<Icone nom="fleche" t={18} /></Lien>)}</div></Section> : null;
}

function Ordre({ charger }) {
  const [texte, poser] = useState(''), [r, repondre] = useState(null), [attente, attendre] = useState(false), { agir } = useOutils();
  const envoyer = async (t) => { attendre(true); repondre(null); const x = await agir(() => api('/commande-texte', { texte: t })); if (x) { repondre(x); poser(''); charger(); } attendre(false); };
  return <Section titre="Donne un ordre">
    <form className="ordre" onSubmit={(e) => { e.preventDefault(); if (texte.trim()) envoyer(texte); }}><input aria-label="Ordre en langage naturel" value={texte} onChange={(e) => poser(e.target.value)} placeholder="Fais le bilan de la journée" enterKeyHint="send" maxLength={300} /><button aria-label="Envoyer" disabled={attente || !texte.trim()}><Icone nom="envoyer" /></button></form>
    {attente && <p className="ligne">Je regarde…</p>}
    {r ? <div className="reponse"><p>{r.reponse}</p>{r.liste?.length > 0 && <ul>{r.liste.map((l, i) => <li key={i}><Lien vers={l.lien}>{l.texte}</Lien></li>)}</ul>}{r.confirmer && <button className="bouton plein petit" onClick={async () => { if (await agir(() => api('/controle', { action: r.confirmer }), 'C\'est fait')) { repondre(null); charger(); } }}>Confirmer</button>}{r.lien && !r.confirmer && <button className="bouton petit" onClick={() => aller(r.lien)}>Ouvrir</button>}</div>
      : <div className="idees">{IDEES.map((i) => <button key={i} onClick={() => envoyer(i)}>{i}</button>)}</div>}
  </Section>;
}

export function Alertes() {
  const s = useDonnees('/alertes', 30000), { agir } = useOutils();
  return <Page titre="Alertes" retour="/" source={s} action={s.d?.some((a) => !a.lue) && <button className="bouton petit" onClick={async () => { await agir(() => api('/alertes/lues', {})); s.charger(); }}>Tout lire</button>}>
    {s.d?.length ? <div className="liste">{s.d.map((a) => <Lien key={a.id} vers={a.lien}><h3>{a.titre}</h3><p>{a.texte}</p><p className="ligne">{!a.lue && <span className={'etat ' + ({ erreur: 'rouge', attention: 'ambre', succes: 'vert' }[a.niveau] ?? 'violet')}>Nouvelle</span>}{depuis(a.cree)}</p></Lien>)}</div> : <Vide titre="Aucune alerte">Commandes, réponses et problèmes apparaîtront ici.</Vide>}
  </Page>;
}
