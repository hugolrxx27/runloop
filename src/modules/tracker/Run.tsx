import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { stepAt, steps, type Session } from '../../lib/coach';
import type { SavedRoute } from '../../lib/db';
import { place, t as text, unit } from '../../i18n';
import { clock, far, farLabel, km, metres, pace, paceOf, speed, speedUnit, unitMetres } from '../../lib/format';
import type { Step } from '../../lib/loops';
import { bestPace, splits, Tracker, type SavedRun, type Snapshot } from '../../lib/tracker';
import { Figure } from '../../design/Figure';
import { Icon } from '../../design/icons';
import { RouteMap } from '../routes/RouteMap';
import { useUnder } from '../../design/useUnder';
import { Sheet } from '../../design/Sheet';
import { paceSeries } from '../../lib/pace';
import { splitsBy } from '../../lib/stats';
import { PaceChart } from './PaceChart';
import { Splits } from './Splits';

type Mode = 'run' | 'stats' | 'nav';
export interface Live { route: SavedRoute; snap: Snapshot }
const ROUTE = 'runloop.live.route', SNAP = 'runloop.live.snap';
/** Below this, a run is a false start and is not worth keeping. */
export const MIN_RUN = 50;

export function savedLive(): Live | null {
  try {
    const route = JSON.parse(localStorage.getItem(ROUTE) ?? 'null'), snap = JSON.parse(localStorage.getItem(SNAP) ?? 'null');
    return route && snap?.started ? { route, snap } : null;
  } catch { return null; }
}
export const clearLive = () => { localStorage.removeItem(ROUTE); localStorage.removeItem(SNAP); };

const ICON: Record<Step['turn'], [string, number?]> = { start: ['up'], straight: ['up'], 'slight-left': ['up', -40], left: ['up', -90], 'slight-right': ['up', 40], right: ['up', 90], uturn: ['uturn'], finish: ['flag'] };

const spoken = (sec: number) => { const m = Math.floor(sec / 60), s = sec % 60; return [m && `${m} minute${m > 1 ? 's' : ''}`, s && `${s} ${text.code === 'fr' ? 'secondes' : 'seconds'}`].filter(Boolean).join(' '); };
/** iOS only allows speech after a tap, so the first sentence is spoken from the start button. */
export function say(words: string, interrupt = true) {
  if (localStorage.getItem('runloop.mute') || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(words); u.lang = text.voice; u.rate = 1.05;
  if (interrupt) speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function Run({ route, resume, session, onEnd }: { route: SavedRoute; resume: Snapshot | null; session?: Session; onEnd: (run: SavedRun) => void }) {
  const t = useMemo(() => new Tracker(route, resume), [route]);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const [me, setMe] = useState<{ lat: number; lon: number; heading: number | null; accuracy: number } | null>(null);
  const [mode, setMode] = useState(() => { const m = localStorage.getItem('runloop.mode'); return (m === 'stats' || m === 'nav' ? m : 'run') as Mode; });
  const [avgFirst, setAvgFirst] = useState(localStorage.getItem('runloop.pacemode') === 'avg'), [chart, setChart] = useState(false);
  const [gps, setGps] = useState<'wait' | 'ok' | 'weak' | 'lost' | 'denied'>('wait');
  const [quit, setQuit] = useState(false), [big, setBig] = useState(localStorage.getItem('runloop.view') === 'big'), [pocket, setPocket] = useState(false);
  const [mute, setMute] = useState(!!localStorage.getItem('runloop.mute')), [awake, setAwake] = useState(true), [notice, setNotice] = useState('');
  const told = useRef(new Set<string>()), ended = useRef(false), halfway = useRef<boolean | null>(null), kmSaid = useRef(Math.floor(t.metres / unitMetres()));

  const keep = useCallback(() => {
    if (ended.current || t.started === null) return;
    try { localStorage.setItem(SNAP, JSON.stringify(t.snapshot())); } catch { /* storage full: the run stays in memory */ }
  }, [t]);
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    onEnd(t.finish(crypto.randomUUID(), route, Date.now()));
  }, [t, route, onEnd]);
  const finishRef = useRef(finish); finishRef.current = finish;

  useEffect(() => {
    try { localStorage.setItem(ROUTE, JSON.stringify(route)); } catch { /* as above */ }
    const tick = setInterval(draw, 1000), save = setInterval(keep, 5000);
    const hide = () => { if (document.visibilityState === 'hidden') keep(); };
    document.addEventListener('visibilitychange', hide); addEventListener('pagehide', keep);
    return () => { clearInterval(tick); clearInterval(save); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', keep); };
  }, [keep]);
  useEffect(() => { if (!notice) return; const x = setTimeout(() => setNotice(''), 12000); return () => clearTimeout(x); }, [notice]);

  // A locked iPhone suspends web apps, GPS included: hold the screen on, and take it back after any interruption.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, alive = true, asking = false;
    const get = async () => {
      if (document.visibilityState !== 'visible' || asking || (lock && !lock.released)) return;
      asking = true;
      try { const l = await navigator.wakeLock.request('screen'); if (alive) { lock = l; setAwake(true); } else l.release(); } catch { if (alive) setAwake(false); }
      asking = false;
    };
    get(); document.addEventListener('visibilitychange', get);
    const again = setInterval(get, 10000);
    return () => { alive = false; clearInterval(again); document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    let id = -1, seen = Date.now(), begun = Date.now(), offAt = 0;
    const onFix = ({ coords: c, timestamp }: GeolocationPosition) => {
      const now = Date.now(), age = now - timestamp;
      // Safari may first replay the last position it knew before the screen was locked.
      if (age > 10000 && age < 864e5) return;
      seen = now;
      setMe({ lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, heading: c.heading !== null && c.heading >= 0 && (c.speed ?? 0) > 0.8 ? c.heading : null });
      setGps(c.accuracy > 60 ? 'weak' : 'ok');
      if (!t.fix(c.latitude, c.longitude, c.accuracy, now)) return draw();
      draw();
      if (t.bridged) {
        const b = t.bridged; t.bridged = null;
        setNotice(text.run.gap(clock(b.seconds), metres(b.metres)));
      }
      const { off, along, done } = t.state;
      if (off && (!offAt || now - offAt > 60000)) { offAt = now; say(text.say.off); navigator.vibrate?.(300); }
      if (!off && offAt) { offAt = 0; say(text.say.back); }
      if (done) { say(text.say.done(km(t.metres, 1), unit === 'mi')); finishRef.current(); return; }
      const n = t.nav.next(route.steps), left = n ? n.at - along : Infinity;
      if (n && !off) for (const at of [150, 35]) if (left <= at && (at === 35 || left > 60) && !told.current.has(`${n.at}:${at}`)) {
        told.current.add(`${n.at}:${at}`);
        const street = n.street && n.turn !== 'finish' ? `, ${place(n.street)}` : '';
        say(at === 35 ? `${text.turns[n.turn]}${street}` : text.say.ahead(unit === 'mi' ? Math.round((left * 3.28084) / 50) * 50 : Math.round(left / 10) * 10, unit === 'mi', `${text.turns[n.turn].toLowerCase()}${street}`));
      }
      if (halfway.current === null) halfway.current = along > route.distance / 2;
      if (!halfway.current && !off && along >= route.distance / 2) { halfway.current = true; say(text.say.half(km(t.remaining, 1), unit === 'mi'), false); }
      const k = Math.floor(t.metres / unitMetres());
      if (k > kmSaid.current) { kmSaid.current = k; const v = Math.round((t.active(now) / t.metres) * unitMetres()); say(text.say.split(k, unit === 'mi', Math.floor(v / 60), v % 60), false); }
    };
    const watch = () => {
      navigator.geolocation.clearWatch(id); begun = Date.now();
      id = navigator.geolocation.watchPosition(onFix, (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'lost'), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    };
    watch();
    // iOS can leave a watch silent after an interruption: start a new one rather than wait.
    const back = () => { if (document.visibilityState === 'visible') watch(); };
    document.addEventListener('visibilitychange', back);
    const dog = setInterval(() => {
      const now = Date.now();
      if (now - seen > 15000) setGps((g) => (g === 'denied' || (g === 'wait' && now - seen < 30000) ? g : 'lost'));
      if (now - seen > 15000 && now - begun > 20000) watch();
    }, 5000);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(dog); document.removeEventListener('visibilitychange', back); };
  }, [t]);

  const now = Date.now(), sec = t.active(now), v = t.speed(now), avg = t.metres > 80 && sec > 0 ? t.metres / sec : null;
  const { along, off, gap } = t.state, next = t.nav.next(route.steps), guided = route.steps.length > 2;
  const warn = !t.paused && (off || gps === 'denied' || gps === 'lost' || gps === 'weak');
  const [ic, rot] = t.paused ? ['pause'] : gps !== 'ok' ? ['center'] : off ? ['uturn'] : next ? ICON[next.turn] : ['up'];
  const toggle = () => { if (t.paused) { t.resume(Date.now()); say(text.say.resume); } else { t.pause(Date.now()); say(text.say.pause); } keep(); draw(); };
  const pick = (m: Mode) => { setMode(m); localStorage.setItem('runloop.mode', m); };
  const digits = mode === 'run' && big, mapped = mode === 'nav' || (mode === 'run' && !big);
  // Recomputed only when a new point is measured, and only where it is shown: the GPS never waits for a drawing.
  const pts = t.segments.reduce((n, s) => n + s.pts.length, 0), shown = mode === 'stats' || chart;
  const perf = useMemo(() => !shown ? null : { series: paceSeries(t.segments, t.metres), best: bestPace(t.segments, t.metres >= 1000 ? 500 : 200), splits: splitsBy({ track: t.segments, distance: t.metres, duration: t.active(Date.now()), splits: splits(t.segments, t.metres, t.active(Date.now())) }, unitMetres()) }, [t, pts, shown]);
  const panel = useRef<HTMLDivElement>(null), under = useUnder(panel), pad = useMemo(() => ({ top: innerHeight > 700 ? 136 : 106, bottom: under + 68 }), [under]);
  // The coach's session, read from the same clock as the run. It never touches the measurement.
  const plan = useMemo(() => session && steps(session), [session]), step = plan && stepAt(plan, sec), cued = useRef(-1), index = !plan || t.started === null ? -1 : step ? step.i : plan.length;
  useEffect(() => {
    if (!plan || index < 0 || index === cued.current) return;
    const first = cued.current === -1; cued.current = index;
    if (index === plan.length) { if (!first) say(text.coach.cueDone, false); return; }
    say(`${text.coach.cue[plan[index].phase]}, ${spoken(plan[index].seconds)}.`, false); navigator.vibrate?.([200, 100, 200]);
  }, [plan, index]);
  const shownPace = avgFirst ? avg : v;
  const show = (b: boolean) => { setBig(b); localStorage.setItem('runloop.view', b ? 'big' : 'map'); };
  const goal = farLabel(Math.round(route.target / 10) * 10);

  return (
    <main className={`screen run ${digits ? 'big-view' : ''} mode-${mode} ${t.paused ? 'held' : ''}`}>
      <div className={`banner ${warn ? 'warn' : ''}`} aria-live="polite">
        <span className="turn"><Icon name={ic} size={44} rotate={rot} /></span>
        <div>{t.paused ? <><b>{text.run.paused[0]}</b><small>{text.run.paused[1]}</small></>
          : gps === 'denied' ? <><b>{text.run.denied[0]}</b><small>{text.run.denied[1]}</small></>
          : gps === 'lost' ? <><b>{text.run.lost[0]}</b><small>{text.run.lost[1]}</small></>
          : gps === 'weak' ? <><b>{text.run.weak}</b><small>{t.started === null ? text.run.weakStart : text.run.weakOn}</small></>
          : gps === 'wait' ? <><b>{text.run.wait}</b><small>{t.started === null ? text.run.waitStart : text.run.waitOn}</small></>
          : off ? <><b>{text.run.off}</b><small>{text.run.offText(metres(gap))}</small></>
          : next ? <><b>{guided ? metres(next.at - along) : text.run.follow}</b><small>{guided ? text.turns[next.turn] + (next.street ? ` · ${place(next.street)}` : '') : text.run.noSteps}</small></> : null}</div>
      </div>

      {mapped && <RouteMap line={route.line} me={me} heading={me?.heading} ahead={next && guided && !off ? next.at - along : undefined} follow done={along} pad={pad} />}
      <div className="hud">
        <div className="modes" role="radiogroup" aria-label={text.run.view}>{(['run', 'stats', 'nav'] as Mode[]).map((m) => <button key={m} role="radio" aria-checked={m === mode} aria-label={text.run.modes[m]} onClick={() => pick(m)}><Icon name={{ run: 'shoe', stats: 'digits', nav: 'map' }[m]} size={20} />{m === mode && <span>{text.run.modes[m]}</span>}</button>)}</div>
        <div className="tools">
          {mode === 'run' && <button className="round" aria-label={big ? text.run.map : text.run.digits} onClick={() => show(!big)}><Icon name={big ? 'map' : 'big'} /></button>}
          <button className="round" aria-pressed={!mute} aria-label={mute ? text.run.voiceOn : text.run.voiceOff} onClick={() => { const x = !mute; setMute(x); if (x) { localStorage.setItem('runloop.mute', '1'); speechSynthesis?.cancel(); } else { localStorage.removeItem('runloop.mute'); say(text.say.voice); } }}><Icon name={mute ? 'mute' : 'sound'} /></button>
        </div>
      </div>

      <div className="panel" ref={panel}>
        {plan && <p className="cue" role="status">{step ? <><b>{text.coach.cue[plan[step.i].phase]}</b><span>{text.coach.cueLeft(clock(Math.ceil(step.left)))}</span></> : <b>{text.coach.cueDone}</b>}</p>}
        {mode !== 'stats' && <><div className="goal"><span>{text.run.goal(goal)}</span><span>{text.run.left} <b>{far(t.remaining)}</b></span></div>
        <div className="bar" role="progressbar" aria-label={text.run.progress} aria-valuenow={Math.round((along / t.nav.total) * 100)}><i style={{ width: `${Math.min(100, (along / t.nav.total) * 100)}%` }} /></div></>}
        {mode === 'stats' && perf && <div className="live-stats">
          <button className="card chart-card" aria-label={text.chart.open} onClick={() => setChart(true)}><span className="row"><strong>{text.chart.title} /{unit}</strong><Icon name="expand" size={20} /></span><PaceChart series={perf.series} total={t.metres} average={avg && 1000 / avg} height={150} live /></button>
          <dl className="perf">
            <div><dt>{text.run.paceNow}</dt><dd>{paceOf(v)}<i>/{unit}</i></dd></div>
            <div><dt>{text.run.paceAvg}</dt><dd>{paceOf(avg)}<i>/{unit}</i></dd></div>
            <div><dt>{text.run.speed}</dt><dd>{speed(v)}<i>{speedUnit()}</i></dd></div>
            <div><dt>{text.run.best}</dt><dd>{perf.best ? pace(perf.best) : '–:––'}<i>/{unit}{perf.best ? ` ${text.recap.over(t.metres >= 1000 ? 500 : 200)}` : ''}</i></dd></div>
          </dl>
          <h2>{text.recap.splits(unit)}</h2>
          {perf.splits.length ? <Splits list={perf.splits} /> : <p className="soft">{text.run.noSplit(unit)}</p>}
          {!awake && <p className="note">{text.run.noLock}</p>}
        </div>}
        <div className="stats">
          <div className="main dist"><b><Figure>{km(t.metres)}</Figure><u>{unit}</u></b><small className="sr">{text.run.covered(unit)}</small></div>
          <div className="main"><b>{clock(sec)}</b><small>{text.run.clock}</small></div>
          {mode === 'run' && <button className="main" aria-label={`${avgFirst ? text.run.paceAvg : text.run.paceNow} ${paceOf(shownPace)}. ${text.run.swap}`} onClick={() => { localStorage.setItem('runloop.pacemode', avgFirst ? 'now' : 'avg'); setAvgFirst(!avgFirst); }}><b>{paceOf(shownPace)}</b><small>{avgFirst ? text.run.paceAvg : text.run.paceNow} /{unit}<Icon name="swap" size={14} /></small></button>}
        </div>
        {notice ? <p className="note" role="status">{notice}</p> : mode !== 'stats' && !awake ? <p className="note">{text.run.noLock}</p> : null}
        <div className="ctl">
          <button onClick={() => setPocket(true)} aria-label={text.run.pocket}><i><Icon name="lock" /></i>{text.run.pocketShort}</button>
          <button className={`main-btn ${t.paused ? 'go' : ''}`} onClick={toggle} disabled={t.started === null} aria-label={t.paused ? text.run.resume : text.run.pause}><Icon name={t.paused ? 'play' : 'pause'} size={36} /></button>
          <button className="stop" onClick={() => setQuit(true)}><i><Icon name="flag" /></i>{text.run.finish}</button>
        </div>
      </div>

      {pocket && <Pocket onUnlock={() => setPocket(false)} time={clock(sec)} dist={km(t.metres)} awake={awake} warn={off ? text.run.off : gps === 'lost' ? text.run.lost[0] : ''} />}
      {chart && perf && <Sheet title={`${text.chart.title} /${unit}`} onClose={() => setChart(false)}><PaceChart series={perf.series} total={t.metres} average={avg && 1000 / avg} height={270} live touch /><p>{text.chart.note}</p></Sheet>}
      {quit && <Sheet title={text.run.askFinish} onClose={() => setQuit(false)}>
        <p>{t.metres >= MIN_RUN ? text.run.askText(far(t.metres), clock(sec)) : text.run.askShort}</p>
        <button className="primary" onClick={finish}>{text.run.finish}</button><button className="second" onClick={() => setQuit(false)}>{text.run.goOn}</button>
      </Sheet>}
    </main>
  );
}

/** Black screen that ignores touches: the page stays awake, so iOS keeps feeding it GPS fixes. */
function Pocket({ onUnlock, time, dist, warn, awake }: { onUnlock: () => void; time: string; dist: string; warn: string; awake: boolean }) {
  const [hold, setHold] = useState(false);
  useEffect(() => { if (!hold) return; const x = setTimeout(onUnlock, 1200); return () => clearTimeout(x); }, [hold]);
  const off = () => setHold(false);
  return (
    <div className="pocket" role="dialog" aria-label={text.run.pocket}>
      <p>{warn || (awake ? text.run.pocketOk : text.run.pocketBad)}</p>
      <div><b>{dist}</b><small>{unit}</small><b>{time}</b></div>
      <button className={hold ? 'hold' : ''} onPointerDown={() => setHold(true)} onPointerUp={off} onPointerLeave={off} onPointerCancel={off}
        onKeyDown={(e) => { if (e.key === 'Enter') onUnlock(); }}><span>{text.run.unlock}</span></button>
    </div>
  );
}
