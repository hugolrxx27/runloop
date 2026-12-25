import { useState } from 'react';
import { api, copier, jour, nombre, useDonnees } from '../outils.js';
import { Champ, Etat, Fictif, Filtres, Lien, Page, Prix, Section, Vide, useOutils } from '../composants.jsx';
import { telechargerTout } from '../zip.js';

const Liste = ({ l }) => <div className="liste">{l.map((k) => <Lien key={k.id} vers={'/commandes/' + k.id}><p className="ligne"><Etat v={k.bloques ? 'bloque' : k.etat} /><Fictif si={k.fictif} /><span className="bout">{k.client}</span></p><h3>{k.titre}</h3><p className="ligne"><Prix n={k.prix} devise={k.devise} />{k.total > 0 && <span>{k.valides}/{k.total} fichiers validés</span>}{k.echeance && !['livree', 'terminee', 'annulee'].includes(k.etat) && <span>pour le {jour(k.echeance)}</span>}</p></Lien>)}</div>;

export function Commandes() {
  const s = useDonnees('/commandes'), [f, filtrer] = useState('cours'), fin = ['livree', 'terminee', 'annulee'], l = (s.d ?? []).filter((k) => fin.includes(k.etat) === (f === 'fin'));
  return <Page titre="Commandes" source={s}><Filtres valeur={f} changer={filtrer} choix={[['cours', 'En cours', (s.d ?? []).filter((k) => !fin.includes(k.etat)).length], ['fin', 'Passées', (s.d ?? []).filter((k) => fin.includes(k.etat)).length]]} />{l.length ? <Liste l={l} /> : <Vide titre={f === 'cours' ? 'Aucune commande en cours' : 'Aucune commande passée'}>Une commande se crée quand un client valide son devis, ou quand tu marques une candidature gagnée.</Vide>}</Page>;
}
export function Livraisons() {
  const s = useDonnees('/commandes'), a = (s.d ?? []).filter((k) => k.etat === 'a_livrer'), b = (s.d ?? []).filter((k) => ['livree', 'terminee'].includes(k.etat));
  return <Page titre="Livraisons" source={s}>{a.length > 0 && <Section titre="Attendent ton accord"><Liste l={a} /></Section>}{b.length > 0 && <Section titre="Livrées"><Liste l={b} /></Section>}{!a.length && !b.length && <Vide titre="Aucune livraison">Une commande arrive ici quand tous ses fichiers ont passé le contrôle qualité.</Vide>}</Page>;
}
export function Production() {
  const s = useDonnees('/production', 6000);
  return <Page titre="Production" source={s}>{s.d?.length ? <div className="liste">{s.d.map((l) => <Lien key={l.id} vers={'/commandes/' + l.commande}><p className="ligne"><Etat v={l.etat} /><Fictif si={l.fictif} />{l.controle?.note != null && <span className="score bout">{l.controle.note}/10</span>}</p><h3>{l.titre}</h3><p className="ligne">{l.agentNom}<span>{l.fichier}</span>{l.version > 0 && <span>version {l.version}</span>}</p><p className="deux">{l.mission}</p></Lien>)}</div> : <Vide titre="L'atelier est libre">Les fichiers en cours de production et de contrôle s'affichent ici.</Vide>}</Page>;
}

export function Commande({ id }) {
  const s = useDonnees('/commandes/' + id, 6000), k = s.d, [voir, montrer] = useState(null), { agir, confirmer, annoncer } = useOutils();
  const faire = async (v, mot, corps = {}) => { if (await agir(() => api(`/commandes/${id}/${v}`, corps), mot)) s.charger(); };
  if (!k) return <Page titre="Commande" retour="/commandes" source={s} />;
  const bloques = k.livrables.filter((l) => l.etat === 'bloque').length, prets = k.livrables.filter((l) => l.taille);
  const modifier = async () => { const texte = await confirmer({ titre: 'Demander une modification', texte: 'Chaque fichier est repris avec cette consigne, puis recontrôlé.', action: 'Lancer', champ: { nom: 'Ce qui doit changer', long: 4, minLength: 5 } }); if (texte) faire('modifier', 'Modification lancée', { texte }); };
  return <Page titre="Commande" retour="/commandes" source={s}>
    <div className="pile"><p className="ligne"><Etat v={k.etat} /><Fictif si={k.fictif} /><Lien vers={'/clients/' + k.client.id}>{k.client.nom}</Lien></p><h2>{k.titre}</h2><dl className="faits"><div><dt>Prix convenu</dt><dd><Prix n={k.prix} devise={k.devise} /></dd></div><div><dt>À livrer pour le</dt><dd>{jour(k.echeance)}</dd></div></dl></div>
    {k.etat === 'a_confirmer' && <Section titre="Ton accord est nécessaire"><p className="ligne">Vérifie le prix, le délai et le paiement prévu avant de lancer.</p><button className="bouton plein" onClick={() => faire('produire', 'Production lancée')}>Lancer la production IA</button></Section>}
    {k.etat === 'en_attente' && <Section titre="Informations manquantes"><ul className="puces">{k.plan?.manques?.map((m) => <li key={m}>{m}</li>)}</ul><div className="rangee"><button className="bouton plein" onClick={async () => { const texte = await confirmer({ titre: 'Compléter le brief', action: 'Relancer', champ: { nom: 'Précisions du client', long: 5 } }); if (texte) faire('completer', 'Production relancée', { texte }); }}>Compléter</button><button className="bouton" onClick={() => faire('produire', 'Production lancée')}>Produire sans</button></div></Section>}
    {k.etat === 'a_livrer' && <Section titre="Prête à livrer"><p className="ligne">Ouvre chaque fichier avant de donner ton accord.</p><div className="rangee"><button className="bouton plein" onClick={() => faire('livrer', 'Livraison lancée')}>Livrer</button><button className="bouton" onClick={modifier}>Corriger</button></div></Section>}
    {k.etat === 'livree' && <div className="rangee"><button className="bouton plein" onClick={() => faire('terminer', 'Commande terminée')}>Terminer</button><button className="bouton" onClick={modifier}>Modifier</button></div>}
    {bloques > 0 && k.etat === 'en_production' && <p className="bandeau ambre">{bloques} fichier{bloques > 1 ? 's' : ''} refusé{bloques > 1 ? 's' : ''} trois fois par le contrôle. Relance, valide toi-même, ou produis-le avec Claude Code grâce au dossier ci-dessous.</p>}
    <Section titre="Fichiers" action={prets.length > 1 && <button className="bouton petit" onClick={() => agir(() => telechargerTout('commande-' + id, prets, (l) => '/api/livrables/' + l.id))}>Tout en ZIP</button>}>
      {k.livrables.length ? <div className="liste">{k.livrables.map((l) => <div key={l.id}><p className="ligne"><Etat v={l.etat} /><span>{l.agentNom}</span>{l.controle?.note != null && <span className="score bout">{l.controle.note}/10</span>}</p><h3>{l.titre}</h3><p className="ligne">{l.fichier}{l.version > 0 && <span>version {l.version}</span>}</p>{[...(l.controle?.mecanique ?? []), ...(l.controle?.inventions ?? []), ...(l.controle?.defauts ?? [])].slice(0, 4).map((d) => <p key={d}>{d}</p>)}
        {l.taille > 0 && <div className="rangee"><button className="bouton petit" onClick={() => montrer(voir === l.id ? null : l.id)}>{voir === l.id ? 'Fermer' : 'Aperçu'}</button><a className="bouton petit" href={'/api/livrables/' + l.id} download={l.fichier}>Télécharger</a>{l.etat === 'bloque' && <button className="bouton petit" onClick={async () => { if (await confirmer({ titre: 'Valider ce fichier ?', texte: 'Le contrôle qualité l\'a refusé. Tu en prends la responsabilité devant le client.', action: 'Valider' }) && (await agir(() => api(`/livrables/${l.id}/valider`, {}), 'Fichier validé'))) s.charger(); }}>Valider moi-même</button>}</div>}
        {voir === l.id && <iframe className="apercu" title={'Aperçu de ' + l.fichier} src={`/api/livrables/${l.id}?voir&v=${l.version}`} sandbox="allow-scripts" />}</div>)}</div> : <p className="bandeau">{k.etat === 'en_production' ? 'Le chef de projet découpe le travail…' : 'Aucun fichier pour l\'instant.'}</p>}
      {bloques > 0 && k.etat === 'en_production' && <button className="bouton" onClick={() => faire('produire', 'Production relancée')}>Relancer les fichiers bloqués</button>}</Section>
    <Section titre="Produire avec Claude Code"><p className="ligne">Pour une mission qui dépasse l'équipe IA gratuite : copie le dossier et colle-le dans une session Claude Code.</p><button className="bouton" onClick={async () => annoncer((await copier(k.dossier)) ? 'Dossier copié' : 'Copie refusée par le navigateur')}>Copier le dossier</button></Section>
    <Section titre="Cahier des charges"><p className="prose">{k.brief}</p></Section>
    {!['terminee', 'annulee'].includes(k.etat) && <div className="rangee">{k.etat !== 'livree' && <button className="bouton" onClick={async () => { if (await confirmer({ titre: 'Marquer comme terminée ?', texte: 'À utiliser si tu as produit et livré toi-même.', action: 'Terminer' })) faire('terminer', 'Commande terminée'); }}>Terminée ailleurs</button>}<button className="bouton danger" onClick={async () => { if (await confirmer({ titre: 'Annuler la commande ?', texte: 'La production s\'arrête et le montant signé est retiré des finances.', action: 'Annuler la commande', danger: true })) faire('annuler', 'Commande annulée'); }}>Annuler</button></div>}
  </Page>;
}

export function Agents() {
  const s = useDonnees('/agents', 20000), [vu, voir] = useState(null);
  return <Page titre="Agents IA" source={s}><p className="bandeau">Aucun agent n'accède à Internet, à tes comptes ou aux autres commandes. Chacun reçoit un brief et rend un fichier.</p><div className="liste">{s.d?.map((a) => <div key={a.id}><p className="ligne">{a.enCours > 0 ? <span className="etat violet">Au travail</span> : <span className="etat">Disponible</span>}<span className="bout">{nombre(a.appels)} appels en 7 jours</span></p><h3>{a.nom}</h3><p>{a.role}</p>{(a.valides > 0 || a.bloques > 0) && <p className="ligne"><span><b>{a.valides}</b> validés</span><span><b>{a.bloques}</b> bloqués</span></p>}
    {vu === a.id ? <><p><b>Compétences :</b> {a.competences.join(', ')}</p>{a.fichiers.length > 0 && <p><b>Fichiers :</b> {a.fichiers.join(', ')}</p>}<p><b>Limites :</b> {a.limites}</p><p><b>Consigne :</b> {a.consigne}</p></> : <button className="bouton petit" style={{ justifySelf: 'start' }} onClick={() => voir(a.id)}>Compétences et limites</button>}</div>)}</div></Page>;
}
