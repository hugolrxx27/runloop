import { useMemo, useRef, useState } from 'react';
import { t, unit } from '../../i18n';
import type { StoredRun } from '../../lib/db';
import { splitsBy } from '../../lib/stats';
import { clock, day, far, km, metres, pace, paceOf, speed, speedUnit, time, unitMetres } from '../../lib/format';
import { shareRun } from '../../lib/share';
import { Figure } from '../../design/Figure';
import { Icon } from '../../design/icons';
import { RouteMap } from '../routes/RouteMap';
import { paceSeries } from '../../lib/pace';
import { PaceChart } from './PaceChart';
import { Splits } from './Splits';
import { useUnder } from '../../design/useUnder';
import { Sheet } from '../../design/Sheet';
import type { Feel, Session } from '../../lib/coach';
import { FeelAsk, Insight } from './Insight';
import { Wins } from '../progress/Trophies';
import { ShareCard } from './ShareCard';

export function Recap({ run: r, runs, session, onFeel, fresh, onBack, onAgain, toast }: { run: StoredRun; runs: StoredRun[]; session?: Session; onFeel: (f: Feel) => void; fresh: boolean; onBack: () => void; onAgain: () => void; toast: (s: string) => void }) {
  const [splits, setSplits] = useState(false), [wide, setWide] = useState(false), [card, setCard] = useState(false);
  const v = r.duration ? r.distance / r.duration : null, list = splitsBy(r, unitMetres());
  const series = useMemo(() => paceSeries(r.track, r.distance), [r]);
  const panel = useRef<HTMLDivElement>(null), under = useUnder(panel), pad = useMemo(() => ({ top: 80, bottom: wide ? 40 : under + 26 }), [wide, under]);
  return (
    <main className={`screen result recap ${wide ? 'wide' : ''}`}>
      <RouteMap line={r.route.line} track={r.track} pad={pad} wide={wide} onWide={() => setWide(!wide)} />
      <button className="round back" onClick={onBack} aria-label={t.back}><Icon name="back" /></button>
      <div className="panel" ref={panel} inert={wide}>
        <div className="head">
          <div><h1>{fresh ? t.recap.fresh : `${day(r.at, r.tz)} ${t.at} ${time(r.at, r.tz)}`}</h1><p className="big"><Figure>{km(r.distance)}</Figure><span>{unit}</span></p></div>
          <div className="time"><small>{t.recap.time}</small><b>{clock(r.duration)}</b>{r.paused >= 1 && <small>{t.recap.paused(clock(r.paused))}</small>}</div>
        </div>
        {session && <FeelAsk value={session.feel} onPick={onFeel} />}
        <Wins run={r} runs={runs} fresh={fresh} quiet={session?.feel === 'pain'} />
        <Insight run={r} runs={runs} quiet={session?.feel === 'pain'} />
        <dl className="card perf">
          <div><dt>{t.recap.avgPace}</dt><dd>{paceOf(v)}<i>/{unit}</i></dd></div>
          <div><dt>{t.recap.avgSpeed}</dt><dd>{speed(v)}<i>{speedUnit()}</i></dd></div>
          <div><dt>{t.recap.best}</dt><dd>{r.best ? pace(r.best.pace) : '–:––'}<i>{r.best ? `/${unit} ${t.recap.over(r.best.span)}` : t.recap.tooShort}</i></dd></div>
          <div><dt>{t.recap.target(far(r.route.target, 1))}</dt><dd>{r.completed ? t.recap.done : t.recap.early}</dd></div>
        </dl>
        {r.estimated >= 10 && <p className="note">{t.recap.estimated(metres(r.estimated))}</p>}
        {series.length > 0 && <section className="chart-card"><strong>{t.chart.title} /{unit}</strong><PaceChart series={series} total={r.distance} average={v && 1000 / v} height={210} touch /><p className="soft">{t.chart.note}</p></section>}
        <button className="primary" onClick={() => setCard(true)}><Icon name="share" />{t.card.open}</button>
        <div className="links">
          <button onClick={onAgain}><Icon name="play" size={20} />{t.recap.again}</button>
          {list.length > 0 && <button onClick={() => setSplits(true)}><Icon name="digits" size={20} />{t.recap.splits(unit)}</button>}
          <button onClick={async () => { if ((await shareRun(r)) === 'saved') toast(t.toast.gpx); }}><Icon name="share" size={20} />{t.recap.gpx}</button>
        </div>
      </div>
      {card && <ShareCard run={r} onClose={() => setCard(false)} toast={toast} />}
      {splits && <Sheet title={t.recap.splits(unit)} onClose={() => setSplits(false)}>
        <Splits list={list} />
      </Sheet>}
    </main>
  );
}
