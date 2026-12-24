import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { SavedRoute } from '../lib/db';
import { clock, km, kmLabel, metres, paceOf, speed, turnText } from '../lib/format';
import type { Step } from '../lib/loops';
import { Tracker, type SavedRun, type Snapshot } from '../lib/tracker';
import { Icon } from './icons';
import { RouteMap } from './RouteMap';
import { Sheet } from './Sheet';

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

/** iOS only allows speech after a tap, so the first sentence is spoken from the start button. */
export function say(text: string, interrupt = true) {
  if (localStorage.getItem('runloop.mute') || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.05;
  if (interrupt) speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
const spoken = (s: number) => { const v = Math.round(s), min = Math.floor(v / 60), sec = v % 60; return `${min} minute${min > 1 ? 's' : ''}${sec ? ` ${sec}` : ''}`; };

export function Run({ route, resume, onEnd }: { route: SavedRoute; resume: Snapshot | null; onEnd: (run: SavedRun) => void }) {
  const t = useMemo(() => new Tracker(route, resume), [route]);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [gps, setGps] = useState<'wait' | 'ok' | 'weak' | 'lost' | 'denied'>('wait');
  const [quit, setQuit] = useState(false), [big, setBig] = useState(localStorage.getItem('runloop.view') === 'big'), [pocket, setPocket] = useState(false);
  const [mute, setMute] = useState(!!localStorage.getItem('runloop.mute')), [awake, setAwake] = useState(true), [notice, setNotice] = useState('');
  const told = useRef(new Set<string>()), ended = useRef(false), kmSaid = useRef(Math.floor(t.metres / 1000));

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
      setMe({ lat: c.latitude, lon: c.longitude });
      setGps(c.accuracy > 60 ? 'weak' : 'ok');
      if (!t.fix(c.latitude, c.longitude, c.accuracy, now)) return draw();
      draw();
      if (t.bridged) {
        const b = t.bridged; t.bridged = null;
        setNotice(`GPS interrompu ${clock(b.seconds)} : ${metres(b.metres)} estimés.`);
      }
      const { off, along, done } = t.state;
      if (off && (!offAt || now - offAt > 60000)) { offAt = now; say('Tu as quitté le parcours. Regarde la carte.'); navigator.vibrate?.(300); }
      if (!off && offAt) { offAt = 0; say('Tu es de retour sur le parcours.'); }
      if (done) { say(`Boucle terminée. ${km(t.metres, 1)} kilomètres. Bravo !`); finishRef.current(); return; }
      const n = t.nav.next(route.steps), left = n ? n.at - along : Infinity;
      if (n && !off) for (const at of [150, 35]) if (left <= at && (at === 35 || left > 60) && !told.current.has(`${n.at}:${at}`)) {
        told.current.add(`${n.at}:${at}`);
        const street = n.street && n.turn !== 'finish' ? `, ${n.street}` : '';
        say(at === 35 ? `${turnText[n.turn]}${street}` : `Dans ${Math.round(left / 10) * 10} mètres, ${turnText[n.turn].toLowerCase()}${street}`);
      }
      const k = Math.floor(t.metres / 1000);
      if (k > kmSaid.current) { kmSaid.current = k; say(`${k} kilomètre${k > 1 ? 's' : ''}. Allure moyenne, ${spoken((t.active(now) / t.metres) * 1000)}.`, false); }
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
  const toggle = () => { if (t.paused) { t.resume(Date.now()); say('On reprend.'); } else { t.pause(Date.now()); say('Pause.'); } keep(); draw(); };
  const show = (b: boolean) => { setBig(b); localStorage.setItem('runloop.view', b ? 'big' : 'map'); };
  const goal = kmLabel(Math.round(route.target / 10) * 10);

  return (
    <main className={`screen run ${big ? 'big-view' : ''}`}>
      <div className={`banner ${warn ? 'warn' : ''}`} aria-live="polite">
        <span className="turn"><Icon name={ic} size={44} rotate={rot} /></span>
        <div>{t.paused ? <><b>En pause</b><small>Le chrono et la distance sont arrêtés.</small></>
          : gps === 'denied' ? <><b>GPS refusé</b><small>Réglages › Confidentialité et sécurité › Service de localisation › Sites Safari.</small></>
          : gps === 'lost' ? <><b>Signal GPS perdu</b><small>Continue. La distance manquante sera estimée au retour du signal.</small></>
          : gps === 'weak' ? <><b>GPS imprécis</b><small>{t.started === null ? 'Le chrono partira dès que le signal sera bon.' : 'La mesure reprend dès que le signal est bon.'}</small></>
          : gps === 'wait' ? <><b>Recherche du GPS…</b><small>{t.started === null ? 'Le chrono partira dès que tu seras localisé.' : 'Reprise du suivi.'}</small></>
          : off ? <><b>Hors parcours</b><small>À {metres(gap)} du tracé violet. Rejoins-le.</small></>
          : next ? <><b>{guided ? metres(next.at - along) : 'Suis le tracé'}</b><small>{guided ? turnText[next.turn] + (next.street ? ` · ${next.street}` : '') : 'Pas de consignes pour un parcours reçu.'}</small></> : null}</div>
      </div>

      {!big && <RouteMap line={route.line} me={me} follow done={along} />}
      <div className="tools">
        <button className="round" aria-label={big ? 'Voir la carte' : 'Voir les gros chiffres'} onClick={() => show(!big)}><Icon name={big ? 'map' : 'digits'} /></button>
        <button className="round" aria-pressed={!mute} aria-label={mute ? 'Activer la voix' : 'Couper la voix'} onClick={() => { const x = !mute; setMute(x); if (x) { localStorage.setItem('runloop.mute', '1'); speechSynthesis?.cancel(); } else { localStorage.removeItem('runloop.mute'); say('Voix activée'); } }}><Icon name={mute ? 'mute' : 'sound'} /></button>
        <button className="round" aria-label="Mode poche" onClick={() => setPocket(true)}><Icon name="lock" /></button>
      </div>

      <div className="panel">
        <div className="goal"><span>Objectif {goal} km</span><span>Reste <b>{km(t.remaining)} km</b></span></div>
        <div className="bar" role="progressbar" aria-label="Progression sur le parcours" aria-valuenow={Math.round((along / t.nav.total) * 100)}><i style={{ width: `${Math.min(100, (along / t.nav.total) * 100)}%` }} /></div>
        <div className="stats">
          <div className="main"><b>{km(t.metres)}</b><small>km parcourus</small></div>
          <div className="main"><b>{clock(sec)}</b><small>chrono</small></div>
          <div><b>{paceOf(v)}</b><small>allure /km</small></div>
          <div><b>{paceOf(avg)}</b><small>moyenne /km</small></div>
          <div><b>{speed(v)}</b><small>km/h</small></div>
        </div>
        {notice ? <p className="note" role="status">{notice}</p>
          : !awake ? <p className="note">Ne verrouille pas l’iPhone, le GPS s’arrêterait. Règle Luminosité et affichage › Verrouillage auto sur « Jamais » le temps de courir.</p> : null}
        <div className="two">
          <button className={t.paused ? 'primary' : 'second'} onClick={toggle} disabled={t.started === null}><Icon name={t.paused ? 'play' : 'pause'} />{t.paused ? 'Reprendre' : 'Pause'}</button>
          <button className="second" onClick={() => setQuit(true)}><Icon name="flag" />Terminer</button>
        </div>
      </div>

      {pocket && <Pocket onUnlock={() => setPocket(false)} time={clock(sec)} dist={km(t.metres)} awake={awake} warn={off ? 'Hors parcours' : gps === 'lost' ? 'Signal GPS perdu' : ''} />}
      {quit && <Sheet title="Terminer la course ?" onClose={() => setQuit(false)}>
        <p>{t.metres >= MIN_RUN ? `${km(t.metres)} km en ${clock(sec)}. Ta sortie sera enregistrée.` : 'Moins de 50 m parcourus : cette sortie ne sera pas enregistrée.'}</p>
        <button className="primary" onClick={finish}>Terminer</button><button className="second" onClick={() => setQuit(false)}>Continuer</button>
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
    <div className="pocket" role="dialog" aria-label="Mode poche">
      <p>{warn || (awake ? 'GPS actif. N’appuie pas sur le bouton latéral.' : 'Écran non maintenu : règle le verrouillage auto sur « Jamais ».')}</p>
      <div><b>{dist}</b><small>km</small><b>{time}</b></div>
      <button className={hold ? 'hold' : ''} onPointerDown={() => setHold(true)} onPointerUp={off} onPointerLeave={off} onPointerCancel={off}
        onKeyDown={(e) => { if (e.key === 'Enter') onUnlock(); }}><span>Maintiens pour déverrouiller</span></button>
    </div>
  );
}
