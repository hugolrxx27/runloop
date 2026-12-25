import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import './style.css';
import { api, aller, useRoute } from './outils.js';
import { Champ, Fournisseur, Icone, Lien, Page, useOutils } from './composants.jsx';
import { Accueil, Alertes } from './pages/accueil.jsx';
import { Candidature, Candidatures, Importer, Mission, Missions } from './pages/commercial.jsx';
import { Clients, Conversations, FicheClient } from './pages/clients.jsx';
import { Agents, Commande, Commandes, Livraisons, Production } from './pages/production.jsx';
import { Finances, Parametres, Securite, Statistiques } from './pages/gestion.jsx';
import { Suivi, Vitrine } from './pages/public.jsx';

const MENU = [['/', 'Dashboard', 'accueil'], ['/opportunites', 'Opportunités', 'missions'], ['/candidatures', 'Candidatures', 'candidatures'], ['/clients', 'Clients', 'clients'], ['/conversations', 'Conversations', 'conversations'], ['/commandes', 'Commandes', 'commandes'], ['/production', 'Production', 'production'], ['/livraisons', 'Livraisons', 'livraisons'], ['/agents', 'Agents IA', 'agents'], ['/finances', 'Finances', 'finances'], ['/statistiques', 'Statistiques', 'statistiques'], ['/parametres', 'Paramètres', 'parametres'], ['/securite', 'Sécurité', 'securite']];
const BARRE = [['/', 'Dashboard', 'accueil'], ['/opportunites', 'Missions', 'missions'], ['/candidatures', 'Candidatures', 'candidatures'], ['/commandes', 'Commandes', 'commandes'], ['/plus', 'Plus', 'plus']];
const PAGES = [[/^\/$/, Accueil], [/^\/plus$/, Plus], [/^\/alertes$/, Alertes], [/^\/opportunites$/, Missions], [/^\/opportunites\/importer$/, Importer], [/^\/opportunites\/(\d+)$/, Mission], [/^\/candidatures$/, Candidatures], [/^\/candidatures\/(\d+)$/, Candidature], [/^\/clients$/, Clients], [/^\/clients\/(\d+)$/, FicheClient], [/^\/conversations$/, Conversations], [/^\/commandes$/, Commandes], [/^\/commandes\/(\d+)$/, Commande], [/^\/production$/, Production], [/^\/livraisons$/, Livraisons], [/^\/agents$/, Agents], [/^\/finances$/, Finances], [/^\/statistiques$/, Statistiques], [/^\/parametres$/, Parametres], [/^\/securite$/, Securite]];

function Plus() { return <Page titre="Toute l'agence"><nav className="menu">{MENU.map(([v, t, i]) => <Lien key={v} vers={v}><Icone nom={i} />{t}</Lien>)}</nav></Page>; }

function Connexion({ entrer }) {
  const [code, poser] = useState(''), [attente, attendre] = useState(false), { agir } = useOutils();
  return <form className="seuil" onSubmit={async (e) => { e.preventDefault(); attendre(true); if (await agir(() => api('/connexion', { code }))) entrer(); attendre(false); }}>
    <img src="/icone-192.png" alt="" /><div><h1>Ton agence</h1><p>Entre ton code d'accès pour la piloter.</p></div>
    <Champ nom="Code d'accès" value={code} onChange={poser} type="password" autoComplete="current-password" autoCapitalize="characters" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" required />
    <button className="bouton plein" disabled={attente}>{attente ? 'Vérification…' : 'Se connecter'}</button>
  </form>;
}

function App() {
  const chemin = useRoute(), [entre, poser] = useState(null);
  const publique = chemin === '/studio' ? Vitrine : chemin === '/suivi' ? Suivi : null;
  useEffect(() => {
    if (publique) return undefined;
    api('/etat').then(() => poser(true), (e) => poser(e.statut !== 401));
    const f = () => poser(false), m = (e) => e.data?.aller && aller(e.data.aller);
    addEventListener('deconnecte', f); navigator.serviceWorker?.addEventListener('message', m);
    return () => { removeEventListener('deconnecte', f); navigator.serviceWorker?.removeEventListener('message', m); };
  }, [publique]);
  if (publique) { const P = publique; return <P />; }
  if (entre === null) return null;
  if (!entre) return <Connexion entrer={() => poser(true)} />;
  const [motif, P] = PAGES.find(([m]) => m.test(chemin)) ?? [null, () => <Page titre="Page introuvable" retour="/"><Lien vers="/" className="bouton">Retour au dashboard</Lien></Page>];
  const actif = BARRE.find(([v]) => v !== '/' && chemin.startsWith(v))?.[0] ?? (chemin === '/' ? '/' : '/plus');
  return <><P key={chemin} id={motif && chemin.match(motif)[1]} />
    <nav className="barre" aria-label="Navigation"><ul>{BARRE.map(([v, t, i]) => <li key={v}><Lien vers={v} aria-current={v === actif ? 'page' : undefined}><Icone nom={i} />{t}</Lien></li>)}</ul></nav></>;
}

createRoot(document.getElementById('app')).render(<Fournisseur><App /></Fournisseur>);
if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js');
