import { useState } from 'react';
import { t, unit } from '../../i18n';
import type { StoredRun } from '../../lib/db';
import { splitsBy } from '../../lib/stats';
import { clock, day, far, km, metres, pace, paceOf, speed, speedUnit, time, unitMetres } from '../../lib/format';
import { shareRun } from '../../lib/share';
import { Icon } from '../../design/icons';
import { RouteMap } from '../routes/RouteMap';
import { Sheet } from '../../design/Sheet';

export function Recap({ run: r, fresh, onBack, onAgain, toast }: { run: StoredRun; fresh: boolean; onBack: () => void; onAgain: () => void; toast: (s: string) => void }) {
  const [splits, setSplits] = useState(false);
  const v = r.duration ? r.distance / r.duration : null, list = splitsBy(r, unitMetres()), slow = Math.max(...list.map((s) => s.seconds / s.metres));
  return (
    <main className="screen result recap">
      <RouteMap line={r.route.line} track={r.track} />
      <button className="round back" onClick={onBack} aria-label={t.back}><Icon name="back" /></button>
      <div className="panel">
        <div className="head">
          <div><h1>{fresh ? t.recap.fresh : `${day(r.at, r.tz)} ${t.at} ${time(r.at, r.tz)}`}</h1><p className="big">{km(r.distance)}<span>{unit}</span></p></div>
          <div className="time"><small>{t.recap.time}</small><b>{clock(r.duration)}</b>{r.paused >= 1 && <small>{t.recap.paused(clock(r.paused))}</small>}</div>
        </div>
        <dl className="perf">
          <div><dt>{t.recap.avgPace}</dt><dd>{paceOf(v)}<i>/{unit}</i></dd></div>
          <div><dt>{t.recap.avgSpeed}</dt><dd>{speed(v)}<i>{speedUnit()}</i></dd></div>
          <div><dt>{t.recap.best}</dt><dd>{r.best ? pace(r.best.pace) : '–:––'}<i>{r.best ? `/${unit} ${t.recap.over(r.best.span)}` : t.recap.tooShort}</i></dd></div>
          <div><dt>{t.recap.target(far(r.route.target, 1))}</dt><dd>{r.completed ? t.recap.done : t.recap.early}</dd></div>
        </dl>
        {r.estimated >= 10 && <p className="note">{t.recap.estimated(metres(r.estimated))}</p>}
        <button className="primary" onClick={onAgain}><Icon name="play" />{t.recap.again}</button>
        <div className="links">
          {list.length > 0 && <button onClick={() => setSplits(true)}><Icon name="digits" size={20} />{t.recap.splits(unit)}</button>}
          <button onClick={async () => { if ((await shareRun(r)) === 'saved') toast(t.toast.gpx); }}><Icon name="share" size={20} />{t.recap.gpx}</button>
        </div>
      </div>
      {splits && <Sheet title={t.recap.splits(unit)} onClose={() => setSplits(false)}>
        <ul className="splits">{list.map((s, i) => { const p = s.seconds / s.metres; return <li key={i}><span>{Math.abs(s.metres - unitMetres()) < 1 ? i + 1 : km(s.metres)}</span><i><u style={{ width: `${(p / slow) * 100}%` }} /></i><b>{pace(p * 1000)}</b></li>; })}</ul>
      </Sheet>}
    </main>
  );
}
