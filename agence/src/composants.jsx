import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ETATS, aller, argent } from './outils.js';

const TRACES = {
  accueil: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', missions: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5', candidatures: 'M4 12 20 4l-5 16-3.5-6.500zM11.500 13.500 20 4', commandes: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2', plus: 'M5 7h14M5 12h14M5 17h14',
  clients: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-5 8-5s7 1 8 5', conversations: 'M4 5h16v11H10l-5 4v-4H4z', production: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', livraisons: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', agents: 'M7 9h10v9H7zM12 5v4M10 13h.01M14 13h.01M4 12v3M20 12v3', finances: 'M5 19V9M12 19V5M19 19v-7', statistiques: 'M4 18l5-6 4 3 7-9', parametres: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', securite: 'M12 3l7 3v6c0 5-3 7.500-7 9-4-1.500-7-4-7-9V6z',
  retour: 'M14 5l-7 7 7 7', cloche: 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4', fleche: 'M9 5l7 7-7 7', envoyer: 'M12 19V5M6 11l6-6 6 6', fermer: 'M6 6l12 12M18 6 6 18',
};
export const Icone = ({ nom, t = 22 }) => <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRACES[nom]} /></svg>;

export const Lien = ({ vers, children, ...p }) => <a href={vers} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); aller(vers); }} {...p}>{children}</a>;
export const Etat = ({ v }) => { const [t, c] = ETATS[v] ?? [v, 'gris']; return <span className={'etat ' + c}>{t}</span>; };
export const Fictif = ({ si }) => (si ? <span className="etat fictif">Fictif</span> : null);

const Contexte = createContext(null);
export const useOutils = () => useContext(Contexte);
// Messages brefs et confirmations, partagés par toutes les pages.
export function Fournisseur({ children }) {
  const [mot, dire] = useState(null), [demande, poser] = useState(null), minuteur = useRef();
  const annoncer = (texte, erreur = false) => { clearTimeout(minuteur.current); dire({ texte, erreur }); minuteur.current = setTimeout(() => dire(null), erreur ? 6000 : 3000); };
  const confirmer = (o) => new Promise((oui) => poser({ ...o, oui }));
  // Exécute une action, annonce son résultat ou son erreur.
  const agir = async (f, reussite) => { try { const r = await f(); if (reussite) annoncer(reussite); return r ?? true; } catch (e) { annoncer(e.message, true); return null; } };
  return <Contexte.Provider value={{ annoncer, confirmer, agir }}>{children}
    <div className="annonce" role="status" aria-live="polite">{mot && <p className={mot.erreur ? 'erreur' : ''}>{mot.texte}</p>}</div>
    {demande && <Confirmation {...demande} fermer={(v) => { demande.oui(v); poser(null); }} />}
  </Contexte.Provider>;
}
function Confirmation({ titre, texte, action, danger, code, champ, valeur = '', fermer }) {
  const [v, poser] = useState(valeur), ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  const saisie = code || champ;
  return <dialog ref={ref} className="feuille" onCancel={(e) => { e.preventDefault(); fermer(null); }}>
    <form onSubmit={(e) => { e.preventDefault(); fermer(saisie ? v : true); }}>
      <h2>{titre}</h2>{texte && <p>{texte}</p>}
      {code && <Champ nom="Code d'accès" value={v} onChange={poser} type="password" autoComplete="current-password" required />}
      {champ && <Champ {...champ} value={v} onChange={poser} required />}
      <div className="rangee"><button type="button" className="bouton" onClick={() => fermer(null)}>Annuler</button><button className={'bouton ' + (danger ? 'danger' : 'plein')}>{action}</button></div>
    </form>
  </dialog>;
}

export function Champ({ nom, aide, value, onChange, long, options, ...p }) {
  const c = { value: value ?? '', onChange: (e) => onChange(e.target.value), ...p };
  return <label className="champ"><span>{nom}</span>{options ? <select {...c}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select> : long ? <textarea rows={long === true ? 5 : long} {...c} /> : <input {...c} />}{aide && <small>{aide}</small>}</label>;
}
export const Interrupteur = ({ nom, aide, value, onChange, disabled }) => <label className="interrupteur"><span><b>{nom}</b>{aide && <small>{aide}</small>}</span><input type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label>;

export function Page({ titre, retour, action, children, source }) {
  return <main><header className="entete">{retour && <button className="rond" aria-label="Retour" onClick={() => (history.length > 1 ? history.back() : aller(retour))}><Icone nom="retour" /></button>}<h1>{titre}</h1>{action}</header>
    {source?.erreur && <p className="bandeau rouge">{source.erreur} Les chiffres affichés peuvent dater.</p>}
    {source && !source.d ? !source.erreur && <div className="squelette" aria-label="Chargement"><i /><i /><i /></div> : children}</main>;
}
export const Vide = ({ titre, children }) => <div className="vide"><b>{titre}</b><p>{children}</p></div>;
export const Section = ({ titre, action, children }) => <section className="section"><div className="titre"><h2>{titre}</h2>{action}</div>{children}</section>;
export const Filtres = ({ choix, valeur, changer }) => <div className="filtres" role="group">{choix.map(([v, t, n]) => <button key={v} aria-pressed={v === valeur} onClick={() => changer(v)}>{t}{n > 0 && <em>{n}</em>}</button>)}</div>;
export const Prix = ({ n, devise }) => <span className="prix">{argent(n, devise)}</span>;

// Barres sobres : une seule série, valeurs lisibles au toucher et au lecteur d'écran.
export function Barres({ nom, lignes, format = (n) => n }) {
  const [vu, voir] = useState(null), max = Math.max(1, ...lignes.map((l) => l.v)), l = lignes[vu ?? lignes.length - 1];
  if (!lignes.length) return null;
  return <figure className="graphe"><figcaption><span>{nom}</span><b>{format(l.v)}</b><small>{l.nom}</small></figcaption>
    <div className="barres">{lignes.map((x, i) => <button key={x.nom} aria-label={`${x.nom} : ${format(x.v)}`} className={i === (vu ?? lignes.length - 1) ? 'vu' : ''} onClick={() => voir(i)} onMouseEnter={() => voir(i)}><i style={{ height: `${Math.max(3, x.v / max * 100)}%` }} /></button>)}</div></figure>;
}
