import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { routes, runs as runStore, type SavedRoute, type StoredRun } from './lib/db';
import type { Progress } from './lib/engine';
import { dist, pathLength } from './lib/geo';
import { generate, prepare } from './lib/generate';
import { lastFix, useGps, type Fix } from './lib/gps';
import { far } from './lib/format';
import { locale, t, unit } from './i18n';
import { firstDay } from './lib/stats';
import { goalsBy, loadWon, saveWon } from './lib/trophies';
import { isIos, standalone } from './lib/platform';
import { decode } from './lib/share';
import type { Line } from './lib/signature';
import { Tracker, type SavedRun, type Snapshot } from './lib/tracker';
import { Icon } from './design/icons';
import { Sheet } from './design/Sheet';
import { change, iso, link, loadPlan, nextOf, savePlan, unlink, type Plan, type Session } from './lib/coach';
import { Coach } from './modules/coach/Coach';
import { SessionSheet } from './modules/coach/SessionSheet';
import { GoalSheet, Home } from './modules/home/Home';
import { Profile } from './modules/profile/Profile';
import { Progress as Outings } from './modules/progress/Progress';
import { loadTarget } from './modules/progress/Trends';
import { Busy } from './modules/routes/Busy';
import { Library, type LibTab } from './modules/routes/Library';
import { Result } from './modules/routes/Result';
import { Recap } from './modules/tracker/Recap';
import { clearLive, MIN_RUN, Run, savedLive, say, type Live } from './modules/tracker/Run';

type View = 'home' | 'library' | 'coach' | 'progress' | 'profile' | 'result' | 'run' | 'recap';
const num = (k: string, d: number) => Number(localStorage.getItem(k)) || d;

export function App() {
  const gps = useGps();
  const [view, setView] = useState<View>('home');
  const [km, setKmState] = useState(() => num('runloop.km', unit === 'mi' ? 3 * 1.609344 : 5)), [pace, setPaceState] = useState(() => num('runloop.pace', 480));
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const [set, setSet] = useState<{ list: SavedRoute[]; index: number; origin: Fix | null; fresh: boolean; session?: string } | null>(null);
  const [busy, setBusy] = useState<Progress | 'gps' | null>(null), [error, setError] = useState<string | null>(null);
  const [goal, setGoalState] = useState(() => num('runloop.goal', 0)), [askGoal, setAskGoal] = useState(false), [, repaint] = useReducer((n: number) => n + 1, 0);
  const [toast, setToast] = useState(''), [run, setRun] = useState<{ route: SavedRoute; resume: Snapshot | null; session?: string } | null>(null), [pend, setPend] = useState<Live | null>(null);
  const [outings, setOutings] = useState<StoredRun[]>([]), [recap, setRecap] = useState<{ run: StoredRun; fresh: boolean } | null>(null), [tab, setTab] = useState<LibTab>('all');
  const [plan, setPlanState] = useState<Plan | null>(loadPlan), [look, setLook] = useState<string | null>(null), setPlan = (p: Plan | null) => { setPlanState(p); try { savePlan(p); } catch { setToast(t.toast.full); } };
  const abort = useRef<AbortController | null>(null), proposed = useRef<Line[]>([]);

  const prepared = useRef(false);
  useEffect(() => {
    if (gps.status !== 'ok' || !gps.fix || gps.fix.accuracy > 200 || prepared.current || busy) return;
    prepared.current = true;
    prepare(gps.fix, Math.min(10000, Math.max(5000, km * 1000)));
  }, [gps.status, gps.fix, busy]);

  const setKm = (v: number) => { setKmState(v); localStorage.setItem('runloop.km', String(v)); };
  const setPace = (v: number) => { setPaceState(v); localStorage.setItem('runloop.pace', String(v)); };
  const setGoal = (m: number) => { setGoalState(m); localStorage.setItem('runloop.goal', String(m)); };
  const say2 = useCallback((s: string) => { setToast(s); }, []);
  useEffect(() => { if (!toast) return; const x = setTimeout(() => setToast(''), 2600); return () => clearTimeout(x); }, [toast]);
  const reload = () => routes.all().then(setSaved).catch(() => {});

  // iOS edge-swipe and Android back both go through history.
  const go = useCallback((v: View, replace = false) => { history[replace ? 'replaceState' : 'pushState']({ v }, '', location.pathname); setView(v); }, []);
  useEffect(() => {
    const m = location.hash.match(/^#r=(.+)/);
    history.replaceState({ v: 'home' }, '', location.pathname);
    let line: Line | null = null;
    if (m) { try { line = decode(decodeURIComponent(m[1])); } catch { /* malformed link */ } if (!line) setToast(t.toast.badLink); }
    if (line) {
      const d = pathLength(line), p = line[0];
      const r: SavedRoute = { id: crypto.randomUUID(), at: Date.now(), target: d, favorite: false, runs: 0, shared: true, line, distance: d, error: 0, repeated: 0, stem: 0, major: 0, kind: 'boucle', streets: [], steps: [{ at: 0, lat: p[0], lon: p[1], turn: 'start', street: '' }, { at: d, lat: p[0], lon: p[1], turn: 'finish', street: '' }] };
      store(r); setSet({ list: [r], index: 0, origin: null, fresh: false }); go('result');
    }
    routes.all().then((all) => {
      setSaved(all);
    }).catch(() => setToast(t.toast.noHistory));
    runStore.all().then(setOutings).catch(() => {});
    localStorage.removeItem('runloop.run'); // format of the first version
    setPend(savedLive());
    navigator.storage?.persist?.().catch(() => {});
    const pop = (e: PopStateEvent) => setView((cur) => { if (cur === 'run') { history.pushState({ v: 'run' }, ''); return cur; } const v = (e.state?.v as View) ?? 'home'; return v === 'run' ? 'home' : v; });
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);

  const store = (r: SavedRoute) => { setSaved((all) => [r, ...all.filter((x) => x.id !== r.id)].sort((a, b) => b.at - a.at)); routes.put(r).then(routes.trim).catch(() => setToast(t.toast.full)); };
  const patch = (r: SavedRoute) => { store(r); setSet((s) => s && { ...s, list: s.list.map((x) => (x.id === r.id ? r : x)) }); };

  const start = async (from?: Fix, target = km * 1000, session?: string) => {
    if (abort.current) return;
    const ctl = (abort.current = new AbortController());
    setError(null);
    try {
      let f = from ?? (gps.status === 'ok' && gps.fix && Date.now() - gps.fix.at < 45000 ? gps.fix : null);
      if (!f) {
        setBusy('gps');
        f = await Promise.race([gps.refresh(), new Promise<never>((_, no) => ctl.signal.addEventListener('abort', () => no('cancelled')))]);
      }
      setBusy({ stage: 'map', value: 0 });
      const near = saved.filter((r) => !r.shared && dist(r.line[0][0], r.line[0][1], f!.lat, f!.lon) < 1500 && Math.abs(r.target / target - 1) < 0.35).slice(0, 8).map((r) => r.line);
      // Loops really run weigh more than loops merely proposed: they come first in the list to avoid.
      const done = outings.filter((r) => dist(r.route.line[0][0], r.route.line[0][1], f!.lat, f!.lon) < 1500).slice(0, 5).map((r) => r.route.line);
      const { loops } = await generate({ start: { lat: f.lat, lon: f.lon }, target, avoid: [...proposed.current.slice(-6), ...done, ...near].slice(0, 14), seed: Date.now() % 1e9 }, setBusy, ctl.signal);
      const list = loops.map((l, i): SavedRoute => ({ ...l, id: crypto.randomUUID(), at: Date.now() - i, target, favorite: false, runs: 0 }));
      proposed.current.push(...loops.map((l) => l.line));
      setSet({ list, index: 0, origin: f, fresh: true, session });
      store(list[0]);
      go('result', view === 'result');
    } catch (e) {
      const c = e instanceof Error ? e.message : String(e);
      if (c !== 'cancelled') setError(t.errors[c] ? c : 'crash');
    } finally { setBusy(null); abort.current = null; }
  };

  const launch = (route: SavedRoute, resume: Snapshot | null = null, session?: string) => {
    if (!saved.some((x) => x.id === route.id)) store(route);
    if (!resume) clearLive();
    say(resume ? t.say.resume : t.say.go);
    if (!resume) { if (session) localStorage.setItem('runloop.live.session', session); else localStorage.removeItem('runloop.live.session'); }
    setRun({ route, resume, session: session ?? (resume ? localStorage.getItem('runloop.live.session') ?? undefined : undefined) }); setPend(null); go('run');
  };
  const endRun = (done: SavedRun, fresh = true) => {
    const run: StoredRun = { ...done, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
    const keep = run.distance >= MIN_RUN;
    const mine = localStorage.getItem('runloop.live.session') ?? undefined; localStorage.removeItem('runloop.live.session');
    setRun(null); setPend(null);
    if (!keep) { clearLive(); setToast(t.toast.short); go('home', true); return; }
    try { saveWon([...loadWon(), ...goalsBy(run, outings, goal, loadTarget(), firstDay(locale)).filter((g) => !loadWon().some((o) => o.key === g.key))]); } catch { /* storage full: the run itself matters more */ }
    setOutings((all) => [run, ...all.filter((x) => x.id !== run.id)].sort((a, b) => b.at - a.at));
    // The live copy is only dropped once the run is safely stored.
    runStore.put(run).then(clearLive).catch(() => setToast(t.toast.runFull));
    const known = saved.find((x) => x.id === run.route.id);
    if (known) patch({ ...known, runs: known.runs + 1 });
    if (plan) setPlan(link(plan, run, plan.sessions.some((x) => x.id === mine) ? mine : undefined));
    setRecap({ run, fresh }); go('recap', view === 'run');
  };
  const closePending = (l: Live) => { const k = new Tracker(l.route, l.snap); endRun(k.finish(crypto.randomUUID(), l.route, k.lastSeen)); };
  const main = view === 'home' || view === 'library' || view === 'coach' || view === 'progress';
  const current = plan?.sessions.find((x) => x.id === look), done = recap && plan?.sessions.find((x) => x.run === recap.run.id);
  return (
    <>
      {isIos && standalone && <div className="status" />}
      {(view === 'home' || (view === 'result' && !set) || (view === 'recap' && !recap) || (view === 'run' && !run)) && <Home gps={gps} km={km} setKm={setKm} pace={pace} goal={goal} onGoal={() => setAskGoal(true)} runs={outings} routes={saved} session={nextOf(plan, iso(Date.now()))} onSession={(x) => setLook(x.id)} onGenerate={start} onLaunch={(r) => launch(r)} onOpenRun={(r) => { setRecap({ run: r, fresh: false }); go('recap'); }} onProfile={() => go('profile')} />}
      {view === 'profile' && <Profile pace={pace} setPace={setPace} onChange={repaint} onBack={() => history.back()} />}
      {view === 'progress' && <Outings runs={outings} goal={goal} onGoal={() => setAskGoal(true)} onHome={() => go('home', true)} onRun={(r) => launch(r)}
        onOpen={(r) => { setRecap({ run: r, fresh: false }); go('recap'); }}
        onDelete={(r) => { runStore.remove(r.id).catch(() => setToast(t.toast.noDelete)); setOutings((a) => a.filter((x) => x.id !== r.id)); saveWon(loadWon().filter((w) => w.run !== r.id)); if (plan) setPlan(unlink(plan, r.id)); }} />}
      {view === 'coach' && <Coach plan={plan} setPlan={setPlan} runs={outings} pace={pace} onSession={(x) => setLook(x.id)} toast={say2} />}
      {view === 'library' && <Library tab={tab} setTab={setTab} list={saved} onHome={() => go('home', true)} onRun={(r) => launch(r)} onFavorite={(r) => patch({ ...r, favorite: !r.favorite })}
        onOpen={(r) => { setSet({ list: [r], index: 0, origin: null, fresh: false }); go('result'); }}
        onDelete={(r) => { routes.remove(r.id).then(reload).catch(() => setToast(t.toast.noDelete)); setSaved((a) => a.filter((x) => x.id !== r.id)); }} />}
      {view === 'result' && set && <Result key={set.list[0].id} list={set.list} index={set.index} origin={set.origin} pace={pace} setPace={setPace} toast={say2}
        setIndex={(i) => { setSet({ ...set, index: i }); if (!saved.some((x) => x.id === set.list[i].id)) store(set.list[i]); }}
        onBack={() => history.back()} onStart={() => launch(set.list[set.index], null, set.session)}
        onFavorite={() => { const r = set.list[set.index]; patch({ ...r, favorite: !r.favorite }); setToast(r.favorite ? t.toast.unfav : t.toast.fav); }}
        onAgain={set.fresh ? () => start(set.origin ?? undefined, set.list[0].target, set.session) : undefined} />}
      {view === 'run' && run && <Run route={run.route} resume={run.resume} session={plan?.sessions.find((x) => x.id === run.session)} onEnd={endRun} />}
      {view === 'recap' && recap && <Recap run={recap.run} runs={outings} session={done || undefined} onFeel={(feel) => plan && done && setPlan(change(plan, done.id, { feel }))} fresh={recap.fresh} toast={say2} onBack={() => history.back()} onAgain={() => launch(recap.run.route)} />}

      {main && <nav className="tabbar">{([['home', 'home', t.tabs.home], ['library', 'list', t.tabs.routes], ['coach', 'chat', t.tabs.coach], ['progress', 'digits', t.tabs.progress]] as const).map(([v, icon, label]) => <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => view !== v && go(v, true)}><i><Icon name={icon} /></i>{label}</button>)}</nav>}

      {current && plan && <SessionSheet key={current.id} s={current} plan={plan} setPlan={setPlan} runs={outings} pace={pace} onClose={() => setLook(null)} onOpenRun={(r) => { setLook(null); setRecap({ run: r, fresh: false }); go('recap'); }} onGo={(m) => { setLook(null); start(undefined, Math.min(m, 30000), current.id); }} />}
      {askGoal && <GoalSheet goal={goal} setGoal={setGoal} onClose={() => setAskGoal(false)} />}
      {busy && <Busy state={busy} at={gps.fix ?? lastFix()} onCancel={() => abort.current?.abort()} />}
      {error && (
        <Sheet title={t.errors[error][0]} onClose={() => setError(null)}>
          <p>{t.errors[error][1]}</p>
          <button className="primary" onClick={() => start(undefined, set && view === 'result' ? set.list[0].target : undefined, set && view === 'result' ? set.session : undefined)}>{t.retry}</button>
          {['denied', 'unavailable'].includes(error) && lastFix() && <button className="second" onClick={() => start(lastFix()!)}>{t.home.lastPosition}</button>}
        </Sheet>
      )}
      {pend && <Sheet title={t.pending.title} onClose={() => closePending(pend)}>
        <p>{t.pending.text(far(pend.snap.metres))}</p>
        <button className="primary" onClick={() => launch(pend.route, pend.snap)}>{t.run.resume}</button>
        <button className="second" onClick={() => closePending(pend)}>{t.pending.save}</button>
      </Sheet>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
