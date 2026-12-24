import { useState } from 'react';
import { Icon } from '../../design/icons';
import { Lap } from '../../design/Lap';
import { ConfirmDelete } from '../../design/Sheet';
import { useScroll } from '../../design/useScroll';
import { t, unit } from '../../i18n';
import type { SavedRoute } from '../../lib/db';
import { day, far, km, time } from '../../lib/format';
import { MiniMap } from './MiniMap';

type Which = 'any' | 'fresh' | 'ran'; type Order = 'recent' | 'short' | 'long';
/** Kept while the app is open: looking at a route must not undo the choice. */
let kept: { which: Which; order: Order } = { which: 'any', order: 'recent' };
export type LibTab = 'all' | 'fav';
interface Props { tab: LibTab; setTab: (t: LibTab) => void; list: SavedRoute[]; onOpen: (r: SavedRoute) => void; onRun: (r: SavedRoute) => void; onFavorite: (r: SavedRoute) => void; onDelete: (r: SavedRoute) => void; onHome: () => void }

export function Library({ tab, setTab, list, onOpen, onRun, onFavorite, onDelete, onHome }: Props) {
  const [ask, setAsk] = useState<SavedRoute | null>(null);
  const [view, setView] = useState(kept), set = (v: Partial<typeof kept>) => { kept = { ...view, ...v }; setView(kept); }, x = t.library;
  const base = tab === 'fav' ? list.filter((r) => r.favorite) : list, tools = base.length > 2, which = tools ? view.which : 'any', order = tools ? view.order : 'recent';
  const match = base.filter((r) => which === 'any' || (which === 'ran') === r.runs > 0), shown = order === 'recent' ? match : [...match].sort((a, b) => (order === 'short' ? 1 : -1) * (a.distance - b.distance));
  return (
    <main className="screen library" ref={useScroll<HTMLElement>(`library-${tab}`)}>
      <header><h1>{t.library.title}</h1></header>
      <div className="seg" role="tablist">{([['all', t.library.all], ['fav', t.library.fav]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tools && <div className="sift">
        <div role="radiogroup" aria-label={x.show}>{(['any', 'fresh', 'ran'] as const).map((k) => <button key={k} role="radio" aria-checked={which === k} onClick={() => set({ which: k })}>{x.filters[k]}</button>)}</div>
        <label><span className="sr">{x.sort}</span><Icon name="swap" size={18} /><select value={order} onChange={(e) => set({ order: e.target.value as Order })}>{(['recent', 'short', 'long'] as const).map((k) => <option key={k} value={k}>{x.sorts[k]}</option>)}</select></label>
      </div>}
      {base.length > 0 && !shown.length && <div className="card empty"><Lap /><p>{x.noMatch}</p><button className="second" onClick={() => set({ which: 'any' })}>{x.reset}</button></div>}
      {!base.length && <div className="card empty"><Lap /><p>{tab === 'fav' ? t.library.emptyFav : t.library.emptyAll}</p>{tab !== 'fav' && <button className="primary" onClick={onHome}>{t.library.generate}</button>}</div>}
      <ul className="gallery">{shown.map((r) => (
        <li key={r.id} className="card route">
          <button className="open" onClick={() => onOpen(r)} aria-label={t.library.open(far(r.distance))}>
            <MiniMap line={r.line} id={r.id} />
            <span className="row"><b>{km(r.distance)}<i>{unit}</i></b><small><span className={`tag ${r.runs ? 'done' : ''}`}>{r.runs ? t.library.ran(r.runs) : r.shared ? t.library.received : r.kind === 'aller-retour' ? t.result.outBack : t.library.never}</span>{day(r.at)}, {time(r.at)}</small></span>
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
