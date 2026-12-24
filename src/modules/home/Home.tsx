import { useState } from 'react';
import { Effort } from '../../design/Effort';
import { Figure } from '../../design/Figure';
import { Icon } from '../../design/icons';
import { Logo } from '../../design/Logo';
import { Sheet } from '../../design/Sheet';
import { locale, t, unit } from '../../i18n';
import type { SavedRoute, StoredRun } from '../../lib/db';
import { clock, day, duration, far, farLabel, km as show, kmLabel, metres, pace as showPace, paceOf, parseKm, unitMetres } from '../../lib/format';
import { dist } from '../../lib/geo';
import { lastFix, type Fix, type useGps } from '../../lib/gps';
import { useScroll } from '../../design/useScroll';
import { isIos, standalone } from '../../lib/platform';
import { WeekBars } from '../../design/WeekBars';
import { daysOf, firstDay, weekOf } from '../../lib/stats';
import { iso, total, type Session } from '../../lib/coach';
import { EFFORT, shortDay } from '../coach/SessionSheet';
import { MiniMap } from '../routes/MiniMap';
import { Around, Thumb } from '../routes/RouteMap';

const PRESETS = { km: [2, 3, 5, 7, 10, 15], mi: [1, 2, 3, 4, 6, 10] };
export const trackOf = (r: StoredRun) => r.track.flatMap((x) => x.pts.map((p): [number, number] => [p[0], p[1]]));
const LIMITS = { km: [1, 30], mi: [1, 18] };

interface Props {
  gps: ReturnType<typeof useGps>;
  km: number; setKm: (v: number) => void; pace: number;
  goal: number; onGoal: () => void;
  runs: StoredRun[]; routes: SavedRoute[]; session?: Session; onSession: (s: Session) => void;
  onGenerate: (from?: Fix) => void; onLaunch: (r: SavedRoute) => void; onOpenRun: (r: StoredRun) => void; onProfile: () => void;
}
export function Home({ gps, km, setKm, pace, goal, onGoal, runs, routes, session, onSession, onGenerate, onLaunch, onOpenRun, onProfile }: Props) {
  const [sheet, setSheet] = useState<'distance' | 'start' | null>(null);
  const [hint, setHint] = useState(isIos && !standalone && !localStorage.getItem('runloop.hint'));
  const k = unitMetres() / 1000, presets = PRESETS[unit], chosen = presets.find((p) => Math.abs(p * k - km) < 0.01);
  const fix = gps.fix ?? lastFix(), last = runs[0];
  const near = routes.filter((r) => !fix || dist(r.line[0][0], r.line[0][1], fix.lat, fix.lon) < 1500)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.at - a.at).slice(0, 4);

  const here = fix ? { lat: fix.lat, lon: fix.lon } : null, hour = new Date().getHours(), latest = near[0] ? [...near].sort((a, b) => b.at - a.at)[0].line : undefined;
  return (
    <main className="screen home" ref={useScroll<HTMLElement>('home')}>
      {here && <Around key={latest ? 'line' : 'map'} at={here} line={latest} />}
      <header><Logo /><button className="round" onClick={onProfile} aria-label={t.home.profile}><Icon name="user" /></button></header>
      <GpsLine gps={gps} onUseLast={onGenerate} />
      <section className="maker card">
        <div className="ask"><div><small>{t.home.greet[hour >= 5 && hour < 12 ? 0 : hour >= 12 && hour < 18 ? 1 : 2]}</small><h1>{t.home.title}</h1></div></div>
        <h2 className="sr">{t.home.distance}</h2>
        <p className="aimed"><b className="big"><Figure key={km}>{kmLabel(km * 1000)}</Figure><span>{unit}</span></b><small>{t.home.about(duration(km * pace))}<i>{t.result.at(`${showPace(pace)} /${unit}`)}</i></small></p>
        <div className="chips" role="radiogroup" aria-label={t.home.distance}>
          {presets.map((p) => <button key={p} role="radio" aria-checked={p === chosen} aria-label={`${p} ${unit}`} onClick={() => setKm(p * k)}>{p}</button>)}
          <button role="radio" aria-checked={!chosen} aria-label={chosen ? t.home.other : `${t.home.other}, ${farLabel(km * 1000)}`} className="other" onClick={() => setSheet('distance')}>{chosen ? t.home.more : kmLabel(km * 1000)}</button>
        </div>
        <button className="primary" onClick={() => onGenerate()}>{t.home.generate}</button>
        <button className="quiet" onClick={() => setSheet('start')}><Icon name="play" size={18} />{t.home.start}</button>
      </section>
      {session && <button className="card tile today" onClick={() => onSession(session)}><i className="badge"><Icon name="shoe" /></i><span><small>{t.coach.name} · {session.date === iso(Date.now()) ? t.coach.plan.today : shortDay(session.date)}</small><b>{t.coach.kinds[session.kind].name}</b><small className="fig">{duration(total(session))}</small></span><Effort level={EFFORT[session.kind]} /><Icon name="next" size={18} /></button>}
      <Week runs={runs} goal={goal} onGoal={onGoal} />
      {last && (
        <button className="card last" onClick={() => onOpenRun(last)}>
          <MiniMap line={trackOf(last)} id={last.id} />
          <span className="row"><span><small>{t.home.last} · {day(last.at, last.tz)}</small><b>{show(last.distance)}<i>{unit}</i></b></span><small className="fig">{clock(last.duration)}<br />{paceOf(last.duration ? last.distance / last.duration : null)} /{unit}</small></span>
        </button>
      )}
      {hint && (
        <aside className="card install">
          <Icon name="share" /><p><strong>{t.home.install}</strong>{t.home.installText}</p>
          <button className="round" aria-label={t.home.hideInstall} onClick={() => { localStorage.setItem('runloop.hint', '1'); setHint(false); }}><Icon name="close" size={20} /></button>
        </aside>
      )}
      {sheet === 'distance' && <Distance km={km} setKm={setKm} preset={!!chosen} onClose={() => setSheet(null)} />}
      {sheet === 'start' && (
        <Sheet title={t.home.startTitle} onClose={() => setSheet(null)}>
          <p>{near.length ? t.home.startText : t.home.startEmpty}</p>
          {near.length > 0 && <div className="menu routes">{near.map((r) => <button key={r.id} onClick={() => { setSheet(null); onLaunch(r); }}><Thumb line={r.line} /><span><b>{far(r.distance)}</b>{r.favorite ? t.library.fav : day(r.at)}</span><Icon name="play" /></button>)}</div>}
          <button className={near.length ? 'second' : 'primary'} onClick={() => { setSheet(null); onGenerate(); }}>{t.home.generate} · {farLabel(km * 1000)}</button>
        </Sheet>
      )}
    </main>
  );
}

function GpsLine({ gps: { status, fix, refresh }, onUseLast }: { gps: Props['gps']; onUseLast: (f: Fix) => void }) {
  const rough = status === 'ok' && !!fix && fix.accuracy > 100, kind = rough ? 'rough' : status, m = fix ? Math.round(fix.accuracy) : 0;
  const text = kind === 'ok' ? (fix ? t.gps.precise(m) : '') : kind === 'rough' ? t.gps.roughText(m) : kind === 'denied' ? (!isIos ? t.gps.deniedOther : standalone ? t.gps.deniedApp : t.gps.denied[1]) : t.gps[kind][1];
  const last = status !== 'ok' && status !== 'searching' ? lastFix() : null;
  return (
    <div className={`gps ${kind}`} aria-live="polite">
      <span className="led" />
      <div><strong>{t.gps[kind][0]}</strong><small>{text}</small></div>
      <button className="round" onClick={() => refresh().catch(() => {})} disabled={status === 'searching'} aria-label={t.home.refresh}><span className={status === 'searching' ? 'spin' : ''}><Icon name="refresh" size={20} /></span></button>
      {last && <button className="link" onClick={() => onUseLast(last)}>{t.home.lastPosition}</button>}
    </div>
  );
}

function Distance({ km, setKm, preset, onClose }: { km: number; setKm: (v: number) => void; preset: boolean; onClose: () => void }) {
  const [text, setText] = useState(preset ? '' : kmLabel(km * 1000));
  const [min, max] = LIMITS[unit], n = text ? parseKm(text) : null, ok = n !== null && n >= min && n <= max;
  const use = () => { if (ok) { setKm((n * unitMetres()) / 1000); onClose(); } };
  return (
    <Sheet title={t.home.other} onClose={onClose}>
      <label className="custom">
        <input autoFocus inputMode="decimal" enterKeyHint="done" autoComplete="off" aria-label={t.home.other} placeholder={`4${t.decimal}5`} value={text} maxLength={5} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && use()} />
        <span>{unit}</span>
      </label>
      <p className={text && !ok ? 'err' : ''}>{t.home.range(String(min), String(max), unit)}</p>
      <button className="primary" disabled={!ok} onClick={use}>{t.home.use}</button>
    </Sheet>
  );
}

/** hero: the violet card at the top of the progress screen. */
export function Week({ runs, goal, onGoal, hero }: { runs: StoredRun[]; goal: number; onGoal: () => void; hero?: boolean }) {
  const w = weekOf(runs, Date.now(), firstDay(locale)), pct = goal ? Math.min(100, (w.metres / goal) * 100) : 0;
  return (
    <button className={`card week ${hero ? 'hero' : ''}`} onClick={onGoal} aria-label={`${t.week.title} : ${far(w.metres, 1)}, ${t.week.outings(w.count)}. ${t.week.edit}`}>
      <small>{t.week.title}</small>
      <span className="row"><b><Figure>{show(w.metres, 1)}</Figure><i>{unit}</i></b><small>{t.week.outings(w.count)} · {goal ? <span className={pct >= 100 ? 'good' : ''}>{pct >= 100 ? t.week.done : t.week.goal(farLabel(goal))}</span> : <span className="cta-text">{t.week.set}</span>}</small></span>
      <WeekBars days={daysOf(runs, Date.now(), firstDay(locale))} />
      {goal > 0 && <span className="bar"><i style={{ width: `${pct}%` }} /></span>}
    </button>
  );
}

export function GoalSheet({ goal, setGoal, onClose }: { goal: number; setGoal: (m: number) => void; onClose: () => void }) {
  const u = unitMetres(), [n, setN] = useState(goal ? Math.max(1, Math.round(goal / u)) : 10);
  const step = (d: number) => setN((v) => Math.min(200, Math.max(1, v + d * (v + Math.min(d, 0) >= 20 ? 5 : 1))));
  return (
    <Sheet title={t.week.edit} onClose={onClose}>
      <div className="stepper"><button className="round" aria-label={t.week.less} onClick={() => step(-1)}>−</button><p className="big">{n}<span>{unit}</span></p><button className="round" aria-label={t.week.moreKm} onClick={() => step(1)}>+</button></div>
      <button className="primary" onClick={() => { setGoal(n * u); onClose(); }}>{t.week.save}</button>
      {goal > 0 && <button className="second" onClick={() => { setGoal(0); onClose(); }}>{t.week.none}</button>}
    </Sheet>
  );
}
