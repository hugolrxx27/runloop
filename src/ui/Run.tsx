import { useEffect, useMemo, useRef, useState } from 'react';
import type { SavedRoute } from '../lib/db';
import { clock, km, metres, pace, turnText } from '../lib/format';
import type { Step } from '../lib/loops';
import { Navigator, Odometer } from '../lib/nav';
import { Icon } from './icons';
import { RouteMap } from './RouteMap';
import { Sheet } from './Sheet';

export interface RunState { routeId: string; started: number; along: number; covered: number }
const KEY = 'runloop.run';
export const savedRun = (): RunState | null => { try { const r = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return r && Date.now() - r.started < 6 * 36e5 ? r : null; } catch { return null; } };
export const clearRun = () => localStorage.removeItem(KEY);

const ICON: Record<Step['turn'], [string, number?]> = { start: ['up'], straight: ['up'], 'slight-left': ['up', -40], left: ['up', -90], 'slight-right': ['up', 40], right: ['up', 90], uturn: ['uturn'], finish: ['flag'] };

/** iOS only allows speech after a tap, so the first sentence is spoken from the start button. */
export function say(text: string) {
  if (localStorage.getItem('runloop.mute') || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.05;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

export function Run({ route, resume, onEnd }: { route: SavedRoute; resume: RunState | null; onEnd: (finished: boolean) => void }) {
  const nav = useMemo(() => new Navigator(route.line, resume?.along ?? 0), [route]);
  const [started] = useState(resume?.started ?? Date.now());
  const [now, setNow] = useState(Date.now()), [end, setEnd] = useState<number | null>(null);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [st, setSt] = useState({ along: nav.along, off: false }), [covered, setCovered] = useState(resume?.covered ?? 0);
  const [gps, setGps] = useState<'wait' | 'ok' | 'lost' | 'denied'>('wait');
  const [quit, setQuit] = useState(false), [mute, setMute] = useState(!!localStorage.getItem('runloop.mute')), [awake, setAwake] = useState(true);
  const told = useRef(new Set<string>()), cov = useRef(covered);

  useEffect(() => { if (end) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [end]);

  // Web apps lose GPS when the iPhone locks: keep the screen on, and ask again after coming back.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, alive = true;
    const get = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const l = await navigator.wakeLock.request('screen'); if (alive) { lock = l; setAwake(true); } else l.release(); } catch { setAwake(false); }
    };
    get(); document.addEventListener('visibilitychange', get);
    return () => { alive = false; document.removeEventListener('visibilitychange', get); lock?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    if (end) return;
    const odo = new Odometer(cov.current);
    let wasOff = false, seen = Date.now();
    const id = navigator.geolocation.watchPosition(({ coords: c }) => {
      seen = Date.now(); setGps('ok');
      setMe({ lat: c.latitude, lon: c.longitude });
      if (c.accuracy > 60) return;
      cov.current = odo.add(c.latitude, c.longitude, c.accuracy, seen); setCovered(cov.current);
      const s = nav.update(c.latitude, c.longitude, c.accuracy);
      setSt({ along: s.along, off: s.off });
      try { localStorage.setItem(KEY, JSON.stringify({ routeId: route.id, started, along: s.along, covered: cov.current } satisfies RunState)); } catch { /* full */ }
      if (s.off !== wasOff) { wasOff = s.off; say(s.off ? 'Tu as quitté le parcours. Regarde la carte.' : 'Tu es de retour sur le parcours.'); if (s.off) navigator.vibrate?.(300); }
      if (s.done) { setEnd(Date.now()); clearRun(); say('Boucle terminée. Bravo !'); return; }
      const n = nav.next(route.steps);
      if (n && !s.off) {
        const left = n.at - s.along;
        for (const at of [150, 35]) if (left <= at && (at === 35 || left > 60) && !told.current.has(`${n.at}:${at}`)) {
          told.current.add(`${n.at}:${at}`);
          const street = n.street && n.turn !== 'finish' ? `, ${n.street}` : '';
          say(at === 35 ? `${turnText[n.turn]}${street}` : `Dans ${Math.round(left / 10) * 10} mètres, ${turnText[n.turn].toLowerCase()}${street}`);
        }
      }
    }, (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'lost'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    const w = setInterval(() => { if (Date.now() - seen > 20000) setGps((g) => (g === 'denied' ? g : 'lost')); }, 5000);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(w); };
  }, [end, nav]);

  const next = nav.next(route.steps), sec = ((end ?? now) - started) / 1000, guided = route.steps.length > 2;
  const [ic, rot] = gps !== 'ok' ? ['center'] : st.off ? ['uturn'] : next ? ICON[next.turn] : ['up'];
  return (
    <main className="screen run">
      <div className={`banner ${st.off || gps === 'denied' || gps === 'lost' ? 'warn' : ''}`} aria-live="polite">
        <span className="turn"><Icon name={ic} size={44} rotate={rot} /></span>
        <div>{gps === 'denied' ? <><b>GPS refusé</b><small>Autorise la localisation dans Réglages.</small></>
          : gps === 'lost' ? <><b>Signal GPS perdu</b><small>Continue, il revient à ciel ouvert.</small></>
          : gps === 'wait' ? <><b>Recherche du GPS…</b><small>Rejoins le départ du tracé.</small></>
          : st.off ? <><b>Hors parcours</b><small>Rejoins le tracé violet.</small></>
          : next ? <><b>{guided ? metres(next.at - st.along) : 'Suis le tracé'}</b><small>{guided ? turnText[next.turn] + (next.street ? ` · ${next.street}` : '') : `${metres(next.at - st.along)} restants`}</small></> : null}</div>
      </div>
      <RouteMap line={route.line} me={me} follow done={st.along} />
      <button className="round sound" aria-pressed={!mute} aria-label={mute ? 'Activer la voix' : 'Couper la voix'} onClick={() => { const m = !mute; setMute(m); if (m) { localStorage.setItem('runloop.mute', '1'); speechSynthesis?.cancel(); } else { localStorage.removeItem('runloop.mute'); say('Voix activée'); } }}><Icon name={mute ? 'mute' : 'sound'} /></button>
      <div className="panel">
        <div className="bar"><i style={{ width: `${Math.min(100, (st.along / nav.total) * 100)}%` }} /></div>
        <div className="stats"><div><b>{km(covered)}</b><small>km</small></div><div><b>{clock(sec)}</b><small>temps</small></div><div><b>{covered > 80 ? pace(sec / (covered / 1000)) : '–:––'}</b><small>min/km</small></div></div>
        {!awake && <p className="note">Garde l’écran allumé : le GPS s’arrête si l’iPhone se verrouille.</p>}
        <button className="second stop" onClick={() => setQuit(true)}>Arrêter la course</button>
      </div>
      {quit && !end && <Sheet title="Arrêter la course ?" onClose={() => setQuit(false)}><p>Il te reste {metres(nav.total - st.along)}.</p><button className="danger" onClick={() => { clearRun(); onEnd(false); }}>Arrêter</button><button className="second" onClick={() => setQuit(false)}>Continuer</button></Sheet>}
      {end && <Sheet title="Boucle terminée" onClose={() => onEnd(true)}><p className="big">{km(covered)}<span>km en {clock(sec)}</span></p><button className="primary" onClick={() => onEnd(true)}>Terminer</button></Sheet>}
    </main>
  );
}
