import { useState } from 'react';
import { Icon } from '../../design/icons';
import { ConfirmDelete } from '../../design/Sheet';
import { t, unit } from '../../i18n';
import type { SavedRoute, StoredRun } from '../../lib/db';
import { clock, day, far, km, paceOf, time } from '../../lib/format';
import { Week } from '../home/Home';
import { Thumb } from '../routes/RouteMap';

interface Props { runs: StoredRun[]; goal: number; onGoal: () => void; onOpen: (r: StoredRun) => void; onDelete: (r: StoredRun) => void; onRun: (r: SavedRoute) => void; onHome: () => void }
export function Progress({ runs, goal, onGoal, onOpen, onDelete, onRun, onHome }: Props) {
  const [ask, setAsk] = useState<StoredRun | null>(null);
  return (
    <main className="screen library">
      <header><h1>{t.progress.title}</h1></header>
      <Week runs={runs} goal={goal} onGoal={onGoal} />
      {runs.length > 0 && <>
        <h2>{t.progress.total}</h2>
        <p className="sum"><span><b>{runs.length}</b>{t.progress.count(runs.length)}</span><span><b>{km(runs.reduce((s, r) => s + r.distance, 0), 1)}</b>{unit}</span><span><b>{clock(runs.reduce((s, r) => s + r.duration, 0))}</b>{t.progress.time}</span></p>
      </>}
      <h2>{t.progress.runs}</h2>
      {!runs.length && <div className="empty"><p>{t.progress.empty}</p><button className="second" onClick={onHome}>{t.library.generate}</button></div>}
      <ul>{runs.map((r) => (
        <li key={r.id} className="card route run-item">
          <button className="open" onClick={() => onOpen(r)} aria-label={t.progress.open(far(r.distance))}>
            <Thumb line={r.track.flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))} />
            <span><b>{km(r.distance)}<i>{unit}</i></b><small>{day(r.at, r.tz)} {t.at} {time(r.at, r.tz)}</small><small className="fig">{clock(r.duration)} · {paceOf(r.duration ? r.distance / r.duration : null)} /{unit}</small></span>
          </button>
          <div className="acts">
            <button onClick={() => onRun(r.route)} aria-label={t.recap.again}><Icon name="play" /></button>
            <button onClick={() => setAsk(r)} aria-label={t.library.remove}><Icon name="trash" /></button>
          </div>
        </li>))}</ul>
      {ask && <ConfirmDelete what={t.progress.theRun(far(ask.distance))} onYes={() => onDelete(ask)} onClose={() => setAsk(null)} />}
    </main>
  );
}
