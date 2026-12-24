import { useState } from 'react';
import { Icon } from '../../design/icons';
import { Lap } from '../../design/Lap';
import { ConfirmDelete } from '../../design/Sheet';
import { t, unit } from '../../i18n';
import type { SavedRoute } from '../../lib/db';
import { day, far, km, time } from '../../lib/format';
import { MiniMap } from './MiniMap';

export type LibTab = 'all' | 'fav';
interface Props { tab: LibTab; setTab: (t: LibTab) => void; list: SavedRoute[]; onOpen: (r: SavedRoute) => void; onRun: (r: SavedRoute) => void; onFavorite: (r: SavedRoute) => void; onDelete: (r: SavedRoute) => void; onHome: () => void }

export function Library({ tab, setTab, list, onOpen, onRun, onFavorite, onDelete, onHome }: Props) {
  const [ask, setAsk] = useState<SavedRoute | null>(null);
  const shown = tab === 'fav' ? list.filter((r) => r.favorite) : list;
  return (
    <main className="screen library">
      <header><h1>{t.library.title}</h1></header>
      <div className="seg" role="tablist">{([['all', t.library.all], ['fav', t.library.fav]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {!shown.length && <div className="card empty"><Lap /><p>{tab === 'fav' ? t.library.emptyFav : t.library.emptyAll}</p>{tab !== 'fav' && <button className="primary" onClick={onHome}>{t.library.generate}</button>}</div>}
      <ul className="gallery">{shown.map((r) => (
        <li key={r.id} className="card route">
          <button className="open" onClick={() => onOpen(r)} aria-label={t.library.open(far(r.distance))}>
            <MiniMap line={r.line} id={r.id} />
            <span className={`tag ${r.runs ? 'done' : ''}`}>{r.runs ? t.library.ran(r.runs) : r.shared ? t.library.received : r.kind === 'aller-retour' ? t.result.outBack : t.library.never}</span>
            <span className="row"><b>{km(r.distance)}<i>{unit}</i></b><small>{day(r.at)}<br />{time(r.at)}</small></span>
          </button>
          <button aria-pressed={r.favorite} className="round fav" onClick={() => onFavorite(r)} aria-label={r.favorite ? t.library.unfav : t.library.addFav}><Icon name="star" size={22} /></button>
          <div className="acts">
            <button className="go" onClick={() => onRun(r)} aria-label={t.library.run}><Icon name="play" size={20} />{t.library.go}</button>
            <button onClick={() => setAsk(r)} aria-label={t.library.remove}><Icon name="trash" size={22} /></button>
          </div>
        </li>
      ))}</ul>
      {shown.length > 0 && <p className="credit">{t.map.credit}</p>}
      {ask && <ConfirmDelete what={t.library.theRoute(far(ask.distance))} onYes={() => onDelete(ask)} onClose={() => setAsk(null)} />}
    </main>
  );
}
