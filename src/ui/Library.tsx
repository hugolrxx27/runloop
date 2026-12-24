import { useState } from 'react';
import type { SavedRoute } from '../lib/db';
import { day, km, time } from '../lib/format';
import { Icon } from './icons';
import { Thumb } from './RouteMap';
import { Sheet } from './Sheet';

interface Props { list: SavedRoute[]; onOpen: (r: SavedRoute) => void; onRun: (r: SavedRoute) => void; onFavorite: (r: SavedRoute) => void; onDelete: (r: SavedRoute) => void; onHome: () => void }
export function Library({ list, onOpen, onRun, onFavorite, onDelete, onHome }: Props) {
  const [fav, setFav] = useState(false), [ask, setAsk] = useState<SavedRoute | null>(null);
  const shown = fav ? list.filter((r) => r.favorite) : list;
  return (
    <main className="screen library">
      <header><h1>Mes parcours</h1></header>
      <div className="seg" role="tablist"><button role="tab" aria-selected={!fav} onClick={() => setFav(false)}>Tous</button><button role="tab" aria-selected={fav} onClick={() => setFav(true)}>Favoris</button></div>
      {!shown.length && <div className="empty"><p>{fav ? 'Touche l’étoile d’un parcours pour le garder ici.' : 'Tes parcours générés apparaîtront ici.'}</p>{!fav && <button className="second" onClick={onHome}>Générer un parcours</button>}</div>}
      <ul>
        {shown.map((r) => (
          <li key={r.id} className="card route">
            <button className="open" onClick={() => onOpen(r)} aria-label={`Voir le parcours de ${km(r.distance)} km`}>
              <Thumb line={r.line} />
              <span><b>{km(r.distance)}<i>km</i></b><small>{day(r.at)} à {time(r.at)}</small><small>{r.runs ? `Couru ${r.runs} fois` : r.shared ? 'Reçu' : r.kind === 'aller-retour' ? 'Aller-retour' : 'Pas encore couru'}</small></span>
            </button>
            <div className="acts">
              <button onClick={() => onRun(r)} aria-label="Relancer ce parcours"><Icon name="play" /></button>
              <button aria-pressed={r.favorite} className="fav" onClick={() => onFavorite(r)} aria-label={r.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}><Icon name="star" /></button>
              <button onClick={() => setAsk(r)} aria-label="Supprimer"><Icon name="trash" /></button>
            </div>
          </li>
        ))}
      </ul>
      {ask && <Sheet title="Supprimer ce parcours ?" onClose={() => setAsk(null)}><p>Le parcours de {km(ask.distance)} km sera effacé de ce téléphone.</p><button className="danger" onClick={() => { onDelete(ask); setAsk(null); }}>Supprimer</button><button className="second" onClick={() => setAsk(null)}>Garder</button></Sheet>}
    </main>
  );
}
