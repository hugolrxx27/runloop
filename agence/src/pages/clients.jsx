import { useState } from 'react';
import { api, aller, depuis, useDonnees } from '../outils.js';
import { Champ, Etat, Fictif, Lien, Page, Prix, Section, Vide, useOutils } from '../composants.jsx';
import { SOURCES } from './commercial.jsx';

export function Clients() {
  const s = useDonnees('/clients');
  return <Page titre="Clients" source={s}>{s.d?.length ? <div className="liste">{s.d.map((c) => <Lien key={c.id} vers={'/clients/' + c.id}><h3>{c.nom}</h3><p className="ligne"><Fictif si={c.fictif} /><span>{SOURCES[c.source] ?? c.source}</span><span>{c.commandes} commande{c.commandes > 1 ? 's' : ''}</span></p></Lien>)}</div> : <Vide titre="Pas encore de client">Un client apparaît dès qu'il écrit sur la vitrine ou qu'une candidature est gagnée.</Vide>}</Page>;
}
export function Conversations() {
  const s = useDonnees('/clients', 8000), l = (s.d ?? []).filter((c) => c.dernier);
  return <Page titre="Conversations" source={s}>{l.length ? <div className="liste">{l.map((c) => <Lien key={c.id} vers={'/clients/' + c.id}><p className="ligne">{c.attention > 0 && <span className="etat ambre">Attend ta réponse</span>}<Fictif si={c.fictif} /><span className="bout">{depuis(c.quand)}</span></p><h3>{c.nom}</h3><p className="deux">{c.dernier}</p></Lien>)}</div> : <Vide titre="Aucune conversation">Les échanges de la vitrine arrivent ici. Pour un client d'une plateforme, ouvre sa fiche et colle son message.</Vide>}</Page>;
}

export function FicheClient({ id }) {
  const s = useDonnees('/clients/' + id, 6000), c = s.d, [texte, poser] = useState(''), [mode, choisir] = useState('message'), [note, noter] = useState(null), { agir, confirmer, annoncer } = useOutils();
  const vitrine = c?.source === 'vitrine';
  const envoyer = async (e) => { e.preventDefault(); if (await agir(() => api(`/clients/${id}/${mode}`, { texte }), mode === 'recu' ? 'L\'agence prépare une réponse' : vitrine ? 'Message envoyé' : 'Message noté')) { poser(''); choisir('message'); s.charger(); } };
  return <Page titre={c?.nom ?? 'Client'} retour="/clients" source={s}>{c && <>
    <p className="ligne"><Fictif si={c.fictif} /><span>{SOURCES[c.source] ?? c.source}</span>{c.contact && <a href={'mailto:' + c.contact}>{c.contact}</a>}</p>
    {c.commandes.length > 0 && <div className="liste">{c.commandes.map((k) => <Lien key={k.id} vers={'/commandes/' + k.id}><h3>{k.titre}</h3><p className="ligne"><Etat v={k.etat} /><Prix n={k.prix} devise={k.devise} /></p></Lien>)}</div>}
    <Section titre="Conversation" action={c.jeton && <button className="bouton petit" onClick={async () => { const l = `${location.origin}/suivi#${c.jeton}`; if (navigator.share) navigator.share({ url: l }).catch(() => {}); else { await navigator.clipboard.writeText(l); annoncer('Lien copié'); } }}>Lien du client</button>}>
      {c.messages.length ? <div className="fil">{c.messages.map((m) => <div key={m.id} className={`bulle ${m.auteur === 'client' ? '' : 'moi'} ${m.etat === 'brouillon' ? 'brouillon' : ''}`}>{m.texte}<small>{m.etat === 'brouillon' ? 'Brouillon de l\'agence, non envoyé' : depuis(m.cree)}{m.etat === 'attention' ? ' · à traiter par toi' : m.etat === 'a_traiter' ? ' · réponse en préparation' : ''}</small>{m.etat === 'brouillon' && <button className="bouton petit" style={{ marginTop: 8 }} onClick={() => { choisir('message'); poser(m.texte); }}>Reprendre ce texte</button>}</div>)}</div> : <p className="bandeau">Aucun message. Colle ici ce que le client t'a écrit pour que l'agence prépare une réponse.</p>}
      <form className="pile" onSubmit={envoyer}>{!vitrine && <div className="filtres" role="group"><button type="button" aria-pressed={mode === 'recu'} onClick={() => choisir('recu')}>Message reçu</button><button type="button" aria-pressed={mode === 'message'} onClick={() => choisir('message')}>Ma réponse</button></div>}
        <Champ nom={mode === 'recu' ? 'Colle le message du client' : vitrine ? 'Répondre au client' : 'Réponse envoyée sur la plateforme'} long={4} value={texte} onChange={poser} required maxLength={4000} /><button className="bouton plein">{mode === 'recu' ? 'Préparer une réponse' : vitrine ? 'Envoyer' : 'Noter'}</button></form></Section>
    <Section titre="Note privée"><Champ nom="Visible de toi seul" long={3} value={note ?? c.note ?? ''} onChange={noter} onBlur={(e) => note !== null && agir(() => api(`/clients/${id}/note`, { note: e.target.value }), 'Note enregistrée')} /></Section>
    <button className="bouton danger" onClick={async () => { if (await confirmer({ titre: 'Effacer ce client ?', texte: 'Son nom, son adresse, ses messages et ses demandes disparaissent, ainsi que toutes les sauvegardes qui les contiennent. C\'est définitif.', action: 'Effacer', danger: true }) && (await agir(() => api(`/clients/${id}/effacer`, {}), 'Client effacé'))) aller('/clients'); }}>Effacer ses données</button></>}
  </Page>;
}
