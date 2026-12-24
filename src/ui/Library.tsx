import { useState } from 'react';
import type { SavedRoute } from '../lib/db';
import { clock, day, km, paceOf, time } from '../lib/format';
import type { SavedRun } from '../lib/tracker';
import { Icon } from './icons';
import { Thumb } from './RouteMap';
import { Sheet } from './Sheet';

export type LibTab = 'runs' | 'routes' | 'fav';
interface Props {
  tab: LibTab; setTab: (t: LibTab) => void; runs: SavedRun[]; list: SavedRoute[];
  onOpenRun: (r: SavedRun) => void; onDeleteRun: (r: SavedRun) => void;
  onOpen: (r: SavedRoute) => void; onRun: (r: SavedRoute) => void; onFavorite: (r: SavedRoute) => void; onDelete: (r: SavedRoute) => void; onHome: () => void;
}
const EMPTY = { runs: 'Tes courses s’enregistrent ici toutes seules, avec leur tracé et leurs statistiques.', routes: 'Tes parcours générés apparaîtront ici.', fav: 'Touche l’étoile d’un parcours pour le garder ici.' };

export function Library({ tab, setTab, runs, list, onOpenRun, onDeleteRun, onOpen, onRun, onFavorite, onDelete, onHome }: Props) {
  const [ask, setAsk] = useState<{ text: string; go: () => void } | null>(null);
  const shown = tab === 'fav' ? list.filter((r) => r.favorite) : list, none = tab === 'runs' ? !runs.length : !shown.length;
  return (
    <main className="screen library">
      <header><h1>Mes parcours</h1></header>
      <div className="seg" role="tablist">{([['runs', 'Courses'], ['routes', 'Générés'], ['fav', 'Favoris']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {none && <div className="empty"><p>{EMPTY[tab]}</p>{tab !== 'fav' && <button className="second" onClick={onHome}>Générer un parcours</button>}</div>}
      {tab === 'runs' ? <>
        {runs.length > 0 && <p className="sum"><b>{runs.length}</b> course{runs.length > 1 ? 's' : ''}<b>{km(runs.reduce((s, r) => s + r.distance, 0), 1)}</b> km<b>{clock(runs.reduce((s, r) => s + r.duration, 0))}</b></p>}
        <ul>{runs.map((r) => (
          <li key={r.id} className="card route run-item">
            <button className="open" onClick={() => onOpenRun(r)} aria-label={`Voir la course de ${km(r.distance)} km`}>
              <Thumb line={r.track.flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))} />
              <span><b>{km(r.distance)}<i>km</i></b><small>{day(r.at)} à {time(r.at)}</small><small className="fig">{clock(r.duration)} · {paceOf(r.duration ? r.distance / r.duration : null)} /km</small></span>
            </button>
            <div className="acts">
              <button onClick={() => onRun(r.route)} aria-label="Refaire ce parcours"><Icon name="play" /></button>
              <button onClick={() => setAsk({ text: `La course de ${km(r.distance)} km, son tracé et ses statistiques`, go: () => onDeleteRun(r) })} aria-label="Supprimer"><Icon name="trash" /></button>
            </div>
          </li>))}</ul>
      </> : <ul>
        {shown.map((r) => (
          <li key={r.id} className="card route">
            <button className="open" onClick={() => onOpen(r)} aria-label={`Voir le parcours de ${km(r.distance)} km`}>
              <Thumb line={r.line} />
              <span><b>{km(r.distance)}<i>km</i></b><small>{day(r.at)} à {time(r.at)}</small><small>{r.runs ? `Couru ${r.runs} fois` : r.shared ? 'Reçu' : r.kind === 'aller-retour' ? 'Aller-retour' : 'Pas encore couru'}</small></span>
            </button>
            <div className="acts">
              <button onClick={() => onRun(r)} aria-label="Relancer ce parcours"><Icon name="play" /></button>
              <button aria-pressed={r.favorite} className="fav" onClick={() => onFavorite(r)} aria-label={r.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}><Icon name="star" /></button>
              <button onClick={() => setAsk({ text: `Le parcours de ${km(r.distance)} km`, go: () => onDelete(r) })} aria-label="Supprimer"><Icon name="trash" /></button>
            </div>
          </li>
        ))}
      </ul>}
      {ask && <Sheet title="Supprimer ?" onClose={() => setAsk(null)}><p>{ask.text} : effacement définitif de ce téléphone.</p><button className="danger" onClick={() => { ask.go(); setAsk(null); }}>Supprimer</button><button className="second" onClick={() => setAsk(null)}>Garder</button></Sheet>}
    </main>
  );
}
