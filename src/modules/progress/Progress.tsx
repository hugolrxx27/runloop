import { useMemo, useState } from 'react';
import { Icon } from '../../design/icons';
import { Lap } from '../../design/Lap';
import { ConfirmDelete } from '../../design/Sheet';
import { useScroll } from '../../design/useScroll';
import { t, unit } from '../../i18n';
import type { SavedRoute, StoredRun } from '../../lib/db';
import { clock, day, far, km, paceOf, time } from '../../lib/format';
import { records } from '../../lib/stats';
import { Week } from '../home/Home';
import { Thumb } from '../routes/RouteMap';
import { SPANS, spanName as name } from '../tracker/Insight';
import { Month } from './Month';
import { MyTarget, Trends } from './Trends';
import { Trophies } from './Trophies';

const SOME = 6;
let unfolded = false;
interface Props { runs: StoredRun[]; goal: number; onGoal: () => void; onOpen: (r: StoredRun) => void; onDelete: (r: StoredRun) => void; onRun: (r: SavedRoute) => void; onHome: () => void }
export function Progress({ runs, goal, onGoal, onOpen, onDelete, onRun, onHome }: Props) {
  const [ask, setAsk] = useState<StoredRun | null>(null), [full, setFull] = useState(unfolded);
  const all = useMemo(() => records(runs, SPANS()), [runs, unit]);
  const open = (id: string) => onOpen(runs.find((r) => r.id === id)!);
  return (
    <main className="screen library" ref={useScroll<HTMLElement>('progress')}>
      <header><h1>{t.progress.title}</h1></header>
      <Week runs={runs} goal={goal} onGoal={onGoal} hero />
      <MyTarget runs={runs} />
      {runs.length > 0 && <Month runs={runs} onOpen={onOpen} />}
      {runs.length > 0 && <Trends runs={runs} />}
      {runs.length > 0 && <>
        <h2>{t.progress.total}</h2>
        <p className="card sum"><span><b>{runs.length}</b>{t.progress.count(runs.length)}</span><span><b>{km(runs.reduce((s, r) => s + r.distance, 0), 1)}</b>{unit}</span><span><b>{clock(runs.reduce((s, r) => s + r.duration, 0))}</b>{t.progress.time}</span></p>
        <h2>{t.progress.records}</h2>
        <ul className="card records">
          {all.over.map(({ span, best }) => <li key={span}>{best ? <button onClick={() => open(best.id)}><span>{t.progress.fastest(name(span))}<small>{day(best.at)}</small></span><b>{clock(best.seconds!)}</b></button> : <div><span>{t.progress.fastest(name(span))}<small>{t.progress.noRecord(name(span))}</small></span><b>–</b></div>}</li>)}
          {all.farthest && <li><button onClick={() => open(all.farthest!.id)}><span>{t.progress.farthest}<small>{day(all.farthest.at)}</small></span><b>{km(all.farthest.distance - all.farthest.estimated)}<i>{unit}</i></b></button></li>}
          {all.longest && <li><button onClick={() => open(all.longest!.id)}><span>{t.progress.longest}<small>{day(all.longest.at)}</small></span><b>{clock(all.longest.duration)}</b></button></li>}
        </ul>
        <Trophies runs={runs} />
      </>}
      <h2>{t.progress.runs}</h2>
      {!runs.length && <div className="card empty"><Lap /><p>{t.progress.empty}</p><button className="primary" onClick={onHome}>{t.library.generate}</button></div>}
      <ul className="outings">{(full ? runs : runs.slice(0, SOME)).map((r) => (
        <li key={r.id} className="card run-item">
          <button className="open" onClick={() => onOpen(r)} aria-label={t.progress.open(far(r.distance))}>
            <Thumb line={r.track.flatMap((s) => s.pts.map((p): [number, number] => [p[0], p[1]]))} />
            <span><b>{km(r.distance)}<i>{unit}</i></b><small>{day(r.at, r.tz)} {t.at} {time(r.at, r.tz)}</small><small className="fig">{clock(r.duration)} · {paceOf(r.duration ? r.distance / r.duration : null)} /{unit}</small></span>
          </button>
          <div className="acts">
            <button onClick={() => onRun(r.route)} aria-label={t.recap.again}><Icon name="play" /></button>
            <button onClick={() => setAsk(r)} aria-label={t.library.remove}><Icon name="trash" /></button>
          </div>
        </li>))}</ul>
      {!full && runs.length > SOME && <button className="second more" onClick={() => { unfolded = true; setFull(true); }}>{t.progress.more(runs.length)}</button>}
      {ask && <ConfirmDelete what={t.progress.theRun(far(ask.distance))} onYes={() => onDelete(ask)} onClose={() => setAsk(null)} />}
    </main>
  );
}
