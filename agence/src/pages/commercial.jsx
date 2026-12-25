import { useEffect, useState } from 'react';
import { api, aller, argent, copier, depuis, jour, useDonnees } from '../outils.js';
import { Champ, Etat, Fictif, Filtres, Lien, Page, Prix, Section, Vide, useOutils } from '../composants.jsx';

const PLATEFORMES = [['freelancer', 'Freelancer.com'], ['upwork', 'Upwork'], ['malt', 'Malt'], ['fiverr', 'Fiverr'], ['comeup', 'ComeUp'], ['peopleperhour', 'PeoplePerHour'], ['guru', 'Guru'], ['autre', 'Autre']];
export const SOURCES = { himalayas: 'Himalayas', jobicy: 'Jobicy', remotive: 'Remotive', remoteok: 'Remote OK', hackernews: 'Hacker News', vitrine: 'Vitrine', ...Object.fromEntries(PLATEFORMES) };

export function Missions() {
  const [etat, filtrer] = useState('retenue'), s = useDonnees('/opportunites?etat=' + etat), c = s.d?.comptes ?? {};
  return <Page titre="Opportunités" action={<Lien vers="/opportunites/importer" className="bouton plein petit">Importer</Lien>}>
    <Filtres valeur={etat} changer={filtrer} choix={[['retenue', 'Retenues', c.retenue], ['nouvelle', 'À analyser', c.nouvelle], ['candidatee', 'Candidatées', c.candidatee], ['gagnee', 'Gagnées', c.gagnee], ['refusee', 'Refusées', c.refusee], ['expiree', 'Expirées', c.expiree]]} />
    {s.erreur && <p className="bandeau rouge">{s.erreur}</p>}
    {!s.d ? !s.erreur && <div className="squelette"><i /><i /><i /></div> : s.d.liste.length ? <div className="liste">{s.d.liste.map((o) => <Lien key={o.id} vers={'/opportunites/' + o.id}><p className="ligne"><span>{SOURCES[o.source] ?? o.source}</span><span>{depuis(o.publie ?? o.cree)}</span><Fictif si={o.fictif} />{o.score > 0 && <span className="score bout">{o.score}/100</span>}</p><h3>{o.titre}</h3>{o.etat === 'refusee' ? <p className="deux">{o.raison}</p> : o.decision && <p className="ligne"><Prix n={o.decision.prix} devise={o.decision.devise} /><span>marge estimée {argent(o.decision.margeEur)}</span></p>}</Lien>)}</div>
      : <Vide titre={{ retenue: 'Aucune mission retenue', nouvelle: 'Tout est analysé' }[etat] ?? 'Rien ici'}>{etat === 'retenue' ? 'Les missions réalisables apparaissent après analyse. Tu peux aussi coller une annonce vue ailleurs.' : 'Cette liste se remplira toute seule.'}</Vide>}
  </Page>;
}

export function Importer() {
  const [f, poser] = useState({ texte: '', url: '', source: 'freelancer' }), [attente, attendre] = useState(false), { agir } = useOutils();
  const maj = (c) => (v) => poser({ ...f, [c]: v });
  return <Page titre="Importer une annonce" retour="/opportunites"><form className="pile" onSubmit={async (e) => { e.preventDefault(); attendre(true); const r = await agir(() => api('/opportunites/importer', f), 'Annonce envoyée à l\'analyse'); attendre(false); if (r) aller('/opportunites/' + r.id); }}>
    <p className="bandeau">Copie l'annonce sur la plateforme et colle-la ici. L'agence l'analyse, fixe un prix et prépare la candidature ; tu l'envoies.</p>
    <Champ nom="Plateforme" value={f.source} onChange={maj('source')} options={PLATEFORMES} />
    <Champ nom="Annonce complète" long={9} value={f.texte} onChange={maj('texte')} required minLength={40} maxLength={7000} placeholder="Titre, description, budget…" />
    <Champ nom="Lien de l'annonce (facultatif)" type="url" value={f.url} onChange={maj('url')} placeholder="https://" />
    <button className="bouton plein" disabled={attente}>{attente ? 'Envoi…' : 'Analyser'}</button>
  </form></Page>;
}

export function Mission({ id }) {
  const s = useDonnees('/opportunites/' + id, 5000), o = s.d, a = o?.analyse, d = o?.decision, [ouvert, ouvrir] = useState(false), { agir } = useOutils();
  const faire = async (v, mot) => { if (await agir(() => api(`/opportunites/${id}/${v}`, {}), mot)) s.charger(); };
  return <Page titre="Mission" retour="/opportunites" source={s}>{o && <>
    <div className="pile"><p className="ligne"><Etat v={o.etat} /><Fictif si={o.fictif} /><span>{o.plateforme}</span><span>{depuis(o.publie ?? o.cree)}</span></p><h2>{o.titre}</h2>{o.client && <p className="ligne">{o.client}</p>}{o.raison && <p className={'bandeau' + (o.etat === 'refusee' ? ' ambre' : '')}>{o.raison}</p>}{o.travail && <p className="bandeau">L'agence y travaille…</p>}</div>
    <div className="rangee">{o.candidature && <Lien vers={'/candidatures/' + o.candidature.id} className="bouton plein">Voir la candidature</Lien>}{o.etat === 'refusee' && a && <button className="bouton plein" onClick={() => faire('retenir', 'Candidature en préparation')}>Candidater quand même</button>}{o.etat === 'retenue' && <button className="bouton" onClick={() => faire('refuser', 'Mission écartée')}>Écarter</button>}{['nouvelle', 'refusee'].includes(o.etat) && !o.travail && <button className="bouton" onClick={() => faire('reanalyser', 'Nouvelle analyse demandée')}>{a ? 'Réanalyser' : 'Analyser'}</button>}{o.url && <a className="bouton" href={o.url} target="_blank" rel="noopener">Ouvrir l'annonce</a>}</div>
    {a && <><Section titre="Analyse"><p>{a.resume}</p><dl className="faits"><div><dt>Catégorie</dt><dd>{a.categorie}</dd></div><div><dt>Production</dt><dd>{{ ia: 'Équipe IA', assiste: 'Avec ton aide', impossible: 'Hors de portée' }[a.mode]}</dd></div><div><dt>Temps estimé</dt><dd>{a.heures} h</dd></div><div><dt>Complexité</dt><dd>{a.complexite}/5</dd></div><div><dt>Chance estimée</dt><dd>{Math.round(a.probabilite * 100)} %</dd></div><div><dt>Langue</dt><dd>{new Intl.DisplayNames('fr', { type: 'language' }).of(a.langue)}</dd></div></dl><p className="ligne">{a.competences.join(', ')}</p></Section>
      {d?.prix > 0 && <Section titre="Rentabilité estimée"><dl className="faits"><div><dt>Prix conseillé</dt><dd><Prix n={d.prix} devise={d.devise} /></dd></div><div><dt>Budget du client</dt><dd>{d.budgetEur ? `≈ ${argent(d.budgetEur)}` : 'Non précisé'}</dd></div><div><dt>Coût estimé</dt><dd>{argent(d.coutEur)}</dd></div><div><dt>Commission indicative</dt><dd>{d.commission} %</dd></div><div><dt>Marge</dt><dd>{argent(d.margeEur)} ({d.marge} %)</dd></div><div><dt>Délai</dt><dd>{d.delai} jours</dd></div></dl></Section>}
      {a.livrables.length > 0 && <Section titre="Livrables pressentis"><ul className="puces">{a.livrables.map((l) => <li key={l}>{l}</li>)}</ul></Section>}
      {a.risques.length > 0 && <Section titre="Risques"><ul className="puces">{a.risques.map((l) => <li key={l}>{l}</li>)}</ul></Section>}</>}
    <Section titre="Annonce d'origine"><p className={'prose' + (ouvert ? '' : ' replie')}>{o.texte}</p>{!ouvert && <button className="bouton petit" onClick={() => ouvrir(true)}>Tout lire</button>}</Section></>}
  </Page>;
}

export function Candidatures() {
  const s = useDonnees('/candidatures'), [f, filtrer] = useState('afaire');
  const g = { afaire: ['prete', 'a_revoir', 'envoi'], envoyee: ['envoyee'], gagnee: ['gagnee'], reste: ['perdue', 'abandonnee'] }, l = (s.d ?? []).filter((c) => g[f].includes(c.etat)), n = (k) => (s.d ?? []).filter((c) => g[k].includes(c.etat)).length;
  return <Page titre="Candidatures" source={s}><Filtres valeur={f} changer={filtrer} choix={[['afaire', 'À envoyer', n('afaire')], ['envoyee', 'Envoyées', n('envoyee')], ['gagnee', 'Gagnées', n('gagnee')], ['reste', 'Closes', n('reste')]]} />
    {l.length ? <div className="liste">{l.map((c) => <Lien key={c.id} vers={'/candidatures/' + c.id}><p className="ligne"><Etat v={c.etat} /><Fictif si={c.fictif} /><span>{SOURCES[c.source]}</span>{c.score > 0 && <span className="score bout">{c.score}/100</span>}</p><h3>{c.titre}</h3><p className="ligne"><Prix n={c.prix} devise={c.devise} /><span>{c.delai} jours</span>{c.envoyee && <span>envoyée le {jour(c.envoyee)}</span>}</p>{c.controle.length > 0 && <p>{c.controle.join(', ')}</p>}</Lien>)}</div> : <Vide titre={f === 'afaire' ? 'Rien à envoyer' : 'Rien ici'}>{f === 'afaire' ? 'Les candidatures prêtes arrivent ici, déjà rédigées et chiffrées.' : 'Cette liste se remplira au fil des envois.'}</Vide>}
  </Page>;
}

export function Candidature({ id }) {
  const s = useDonnees('/candidatures/' + id, 60000), c = s.d, [f, poser] = useState(null), { agir, confirmer, annoncer } = useOutils();
  useEffect(() => { if (c && !f) poser({ texte: c.texte, prix: c.prix, delai: c.delai }); }, [c, f]);
  if (!c || !f) return <Page titre="Candidature" retour="/candidatures" source={s} />;
  const ouverte = ['prete', 'a_revoir'].includes(c.etat), change = f.texte !== c.texte || Number(f.prix) !== c.prix || Number(f.delai) !== c.delai, vitrine = c.mission.source === 'vitrine';
  const faire = async (v, mot, corps = {}) => { const r = await agir(() => api(`/candidatures/${id}/${v}`, corps), mot); if (r) { s.charger(); return r; } return null; };
  const enregistrer = async () => { if (change && (await agir(() => api('/candidatures/' + id, f), 'Modifications enregistrées'))) s.charger(); };
  return <Page titre="Candidature" retour="/candidatures" source={s}>
    <div className="pile"><p className="ligne"><Etat v={c.etat} /><Fictif si={c.fictif} /><span>{c.mission.plateforme}</span></p><h2><Lien vers={'/opportunites/' + c.mission.id}>{c.mission.titre}</Lien></h2>{c.controle.length > 0 && <p className="bandeau ambre">À vérifier avant l'envoi : {c.controle.join(', ')}.</p>}</div>
    <div className="pile"><div className="rangee" style={{ flexWrap: 'nowrap' }}><Champ nom={`Prix (${c.devise})`} type="number" inputMode="decimal" value={f.prix} onChange={(prix) => poser({ ...f, prix })} disabled={!ouverte} /><Champ nom="Délai (jours)" type="number" inputMode="numeric" value={f.delai} onChange={(delai) => poser({ ...f, delai })} disabled={!ouverte} /></div>
      <Champ nom="Texte de la candidature" long={14} value={f.texte} onChange={(texte) => poser({ ...f, texte })} disabled={!ouverte} aide={ouverte ? 'Si tu changes le prix ou le délai, corrige-les aussi dans le texte.' : null} />
      {ouverte && change && <button className="bouton plein" onClick={enregistrer}>Enregistrer</button>}</div>
    {ouverte && !change && (vitrine ? <button className="bouton plein" onClick={() => faire('envoyer', 'Devis envoyé au client')}>Envoyer le devis</button> : <Section titre="Envoyer sur la plateforme"><p className="ligne">1. Copie le texte. 2. Ouvre l'annonce et colle-le. 3. Reviens confirmer.</p><div className="rangee"><button className="bouton" onClick={async () => annoncer((await copier(c.texte)) ? 'Texte copié' : 'Copie refusée : sélectionne le texte à la main', false)}>Copier</button>{c.mission.url && <a className="bouton" href={c.mission.url} target="_blank" rel="noopener">Ouvrir l'annonce</a>}</div><button className="bouton plein" onClick={() => faire('envoyee', 'Marquée comme envoyée')}>Je l'ai envoyée</button></Section>)}
    {['envoyee', 'envoi'].includes(c.etat) && <Section titre="Suite"><div className="rangee">{c.etat === 'envoi' && <button className="bouton" onClick={() => faire('envoyee', 'Marquée comme envoyée')}>Bien envoyée</button>}{!c.repondue && <button className="bouton" onClick={() => faire('repondue', 'Réponse notée')}>Le client a répondu</button>}<button className="bouton" onClick={() => faire('perdue', 'Candidature close')}>Perdue</button></div>{!vitrine && <button className="bouton plein" onClick={async () => { const prix = await confirmer({ titre: 'Commande gagnée', texte: 'Quel prix final as-tu convenu avec le client ?', action: 'Créer la commande', champ: { nom: `Prix convenu (${c.devise})`, type: 'number', inputMode: 'decimal', min: 1, step: 'any' }, valeur: c.prix }); if (prix) { const r = await faire('gagnee', 'Commande créée', { prix }); if (r) aller('/commandes/' + r.commande); } }}>Commande gagnée</button>}</Section>}
    <Section titre="Livrables annoncés"><ul className="puces">{c.livrables.map((l) => <li key={l}>{l}</li>)}</ul></Section>
    {ouverte && <div className="rangee"><button className="bouton" onClick={async () => { if (await faire('refaire', 'Nouvelle rédaction demandée')) aller('/opportunites/' + c.mission.id); }}>Réécrire</button><button className="bouton" onClick={() => faire('perdue', 'Candidature close')}>Abandonner</button></div>}
  </Page>;
}
