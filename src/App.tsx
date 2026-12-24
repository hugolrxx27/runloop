import { useCallback, useEffect, useRef, useState } from 'react';
import { routes, runs as runStore, type SavedRoute } from './lib/db';
import type { Progress } from './lib/engine';
import { dist, pathLength } from './lib/geo';
import { generate, prepare } from './lib/generate';
import { lastFix, useGps, type Fix } from './lib/gps';
import { km as km2 } from './lib/format';
import { decode } from './lib/share';
import type { Line } from './lib/signature';
import { Tracker, type SavedRun, type Snapshot } from './lib/tracker';
import { Home } from './ui/Home';
import { Icon } from './ui/icons';
import { Library, type LibTab } from './ui/Library';
import { Recap } from './ui/Recap';
import { Result } from './ui/Result';
import { clearLive, MIN_RUN, Run, savedLive, say, type Live } from './ui/Run';
import { Sheet } from './ui/Sheet';

type View = 'home' | 'library' | 'result' | 'run' | 'recap';
const num = (k: string, d: number) => Number(localStorage.getItem(k)) || d;
const ERRORS: Record<string, [string, string]> = {
  network: ['Rues indisponibles', 'Le service gratuit OpenStreetMap ne répond pas. Vérifie ta connexion et réessaie dans une minute.'],
  'no-loop': ['Aucun parcours ici', 'Aucune rue ouverte aux coureurs n’a été trouvée autour de ta position. Rapproche-toi d’une route et réessaie.'],
  denied: ['Localisation non autorisée', 'RUNLOOP a besoin de ta position pour tracer une boucle depuis chez toi. Autorise-la dans Réglages, puis réessaie.'],
  unavailable: ['Position introuvable', 'Le GPS ne répond pas. Va près d’une fenêtre ou dehors, puis réessaie.'],
  insecure: ['Connexion non sécurisée', 'Le GPS ne fonctionne que sur une adresse en https://.'],
  crash: ['Le calcul a échoué', 'Réessaie, ou choisis une distance un peu plus courte.'],
};

export function App() {
  const gps = useGps();
  const [view, setView] = useState<View>('home');
  const [km, setKmState] = useState(() => num('runloop.km', 5)), [pace, setPaceState] = useState(() => num('runloop.pace', 480));
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const [set, setSet] = useState<{ list: SavedRoute[]; index: number; origin: Fix | null; fresh: boolean } | null>(null);
  const [busy, setBusy] = useState<Progress | 'gps' | null>(null), [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const mapStage = busy !== null && busy !== 'gps' && busy.stage === 'map';
  useEffect(() => { setSlow(false); if (!mapStage) return; const t = setTimeout(() => setSlow(true), 12000); return () => clearTimeout(t); }, [mapStage]);
  const [toast, setToast] = useState(''), [run, setRun] = useState<{ route: SavedRoute; resume: Snapshot | null } | null>(null), [pend, setPend] = useState<Live | null>(null);
  const [outings, setOutings] = useState<SavedRun[]>([]), [recap, setRecap] = useState<{ run: SavedRun; fresh: boolean } | null>(null), [tab, setTab] = useState<LibTab | null>(null);
  const abort = useRef<AbortController | null>(null), proposed = useRef<Line[]>([]);

  const prepared = useRef(false);
  useEffect(() => {
    if (gps.status !== 'ok' || !gps.fix || gps.fix.accuracy > 200 || prepared.current || busy) return;
    prepared.current = true;
    prepare(gps.fix, Math.min(10000, Math.max(5000, km * 1000)));
  }, [gps.status, gps.fix, busy]);

  const setKm = (v: number) => { setKmState(v); localStorage.setItem('runloop.km', String(v)); };
  const setPace = (v: number) => { setPaceState(v); localStorage.setItem('runloop.pace', String(v)); };
  const say2 = useCallback((s: string) => { setToast(s); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);
  const reload = () => routes.all().then(setSaved).catch(() => {});

  // iOS edge-swipe and Android back both go through history.
  const go = useCallback((v: View, replace = false) => { history[replace ? 'replaceState' : 'pushState']({ v }, '', location.pathname); setView(v); }, []);
  useEffect(() => {
    const m = location.hash.match(/^#r=(.+)/);
    history.replaceState({ v: 'home' }, '', location.pathname);
    let line: Line | null = null;
    if (m) { try { line = decode(decodeURIComponent(m[1])); } catch { /* malformed link */ } if (!line) setToast('Ce lien de parcours est illisible'); }
    if (line) {
      const d = pathLength(line), p = line[0];
      const r: SavedRoute = { id: crypto.randomUUID(), at: Date.now(), target: d, favorite: false, runs: 0, shared: true, line, distance: d, error: 0, repeated: 0, stem: 0, major: 0, kind: 'boucle', streets: [], steps: [{ at: 0, lat: p[0], lon: p[1], turn: 'start', street: '' }, { at: d, lat: p[0], lon: p[1], turn: 'finish', street: '' }] };
      store(r); setSet({ list: [r], index: 0, origin: null, fresh: false }); go('result');
    }
    routes.all().then((all) => {
      setSaved(all);
    }).catch(() => setToast('Historique indisponible en navigation privée'));
    runStore.all().then(setOutings).catch(() => {});
    localStorage.removeItem('runloop.run'); // format of the first version
    setPend(savedLive());
    navigator.storage?.persist?.().catch(() => {});
    const pop = (e: PopStateEvent) => setView((cur) => { if (cur === 'run') { history.pushState({ v: 'run' }, ''); return cur; } const v = (e.state?.v as View) ?? 'home'; return v === 'run' ? 'home' : v; });
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);

  const store = (r: SavedRoute) => { setSaved((all) => [r, ...all.filter((x) => x.id !== r.id)].sort((a, b) => b.at - a.at)); routes.put(r).then(routes.trim).catch(() => setToast('Mémoire du téléphone pleine : parcours non conservé')); };
  const patch = (r: SavedRoute) => { store(r); setSet((s) => s && { ...s, list: s.list.map((x) => (x.id === r.id ? r : x)) }); };

  const start = async (from?: Fix, target = km * 1000) => {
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
      setSet({ list, index: 0, origin: f, fresh: true });
      store(list[0]);
      go('result', view === 'result');
    } catch (e) {
      const c = e instanceof Error ? e.message : String(e);
      if (c !== 'cancelled') setError(ERRORS[c] ? c : 'crash');
    } finally { setBusy(null); abort.current = null; }
  };

  const launch = (route: SavedRoute, resume: Snapshot | null = null) => {
    if (!saved.some((x) => x.id === route.id)) store(route);
    if (!resume) clearLive();
    say(resume ? 'On reprend.' : 'C’est parti !');
    setRun({ route, resume }); setPend(null); go('run');
  };
  const endRun = (run: SavedRun, fresh = true) => {
    const keep = run.distance >= MIN_RUN;
    setRun(null); setPend(null);
    if (!keep) { clearLive(); setToast('Moins de 50 m : sortie non enregistrée'); go('home', true); return; }
    setOutings((all) => [run, ...all.filter((x) => x.id !== run.id)].sort((a, b) => b.at - a.at));
    // The live copy is only dropped once the run is safely stored.
    runStore.put(run).then(clearLive).catch(() => setToast('Mémoire pleine : exporte cette course en GPX'));
    const known = saved.find((x) => x.id === run.route.id);
    if (known) patch({ ...known, runs: known.runs + 1 });
    setTab('runs'); setRecap({ run, fresh }); go('recap', view === 'run');
  };
  const closePending = (l: Live) => { const t = new Tracker(l.route, l.snap); endRun(t.finish(crypto.randomUUID(), l.route, t.lastSeen)); };
  const main = view === 'home' || view === 'library';
  const pct = busy && busy !== 'gps' ? (busy.stage === 'map' ? 12 : 30 + busy.value * 70) : 4;
  return (
    <>
      {(view === 'home' || (view === 'result' && !set) || (view === 'recap' && !recap) || (view === 'run' && !run)) && <Home gps={gps} km={km} setKm={setKm} onGenerate={start} />}
      {view === 'library' && <Library tab={tab ?? (outings.length ? 'runs' : 'routes')} setTab={setTab} runs={outings} list={saved}
        onOpenRun={(r) => { setRecap({ run: r, fresh: false }); go('recap'); }}
        onDeleteRun={(r) => { runStore.remove(r.id).catch(() => setToast('Suppression impossible')); setOutings((a) => a.filter((x) => x.id !== r.id)); }} onHome={() => go('home')} onRun={(r) => launch(r)} onFavorite={(r) => patch({ ...r, favorite: !r.favorite })}
        onOpen={(r) => { setSet({ list: [r], index: 0, origin: null, fresh: false }); go('result'); }}
        onDelete={(r) => { routes.remove(r.id).then(reload).catch(() => setToast('Suppression impossible')); setSaved((a) => a.filter((x) => x.id !== r.id)); }} />}
      {view === 'result' && set && <Result key={set.list[0].id} list={set.list} index={set.index} origin={set.origin} pace={pace} setPace={setPace} toast={say2}
        setIndex={(i) => { setSet({ ...set, index: i }); if (!saved.some((x) => x.id === set.list[i].id)) store(set.list[i]); }}
        onBack={() => history.back()} onStart={() => launch(set.list[set.index])}
        onFavorite={() => { const r = set.list[set.index]; patch({ ...r, favorite: !r.favorite }); setToast(r.favorite ? 'Retiré des favoris' : 'Ajouté à tes favoris'); }}
        onAgain={set.fresh ? () => start(set.origin ?? undefined, set.list[0].target) : undefined} />}
      {view === 'run' && run && <Run route={run.route} resume={run.resume} onEnd={endRun} />}
      {view === 'recap' && recap && <Recap run={recap.run} fresh={recap.fresh} toast={say2} onBack={() => history.back()} onAgain={() => launch(recap.run.route)} />}

      {main && <nav className="tabbar"><button aria-current={view === 'home' ? 'page' : undefined} onClick={() => view !== 'home' && go('home', true)}><Icon name="home" />Accueil</button><button aria-current={view === 'library' ? 'page' : undefined} onClick={() => view !== 'library' && go('library', true)}><Icon name="list" />Mes parcours</button></nav>}

      {busy && (
        <div className="busy" role="status">
          <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" /><circle className="arc" cx="60" cy="60" r="50" pathLength="100" strokeDasharray={`${pct} 100`} /></svg>
          <h2>{busy === 'gps' ? 'Recherche de ta position' : busy.stage === 'map' ? 'Lecture des rues autour de toi' : 'Comparaison des boucles'}</h2>
          <p>{busy === 'gps' ? 'Quelques secondes suffisent.' : busy.stage === 'map' ? slow ? 'Le service gratuit est très demandé. Nouvel essai en cours, garde l’app ouverte.' : 'La première fois peut prendre jusqu’à 30 secondes. Ensuite, c’est immédiat.' : 'Rues calmes d’abord, sans repasser au même endroit.'}</p>
          <button className="second" onClick={() => abort.current?.abort()}>Annuler</button>
        </div>
      )}
      {error && (
        <Sheet title={ERRORS[error][0]} onClose={() => setError(null)}>
          <p>{ERRORS[error][1]}</p>
          <button className="primary" onClick={() => start(undefined, set && view === 'result' ? set.list[0].target : undefined)}>Réessayer</button>
          {['denied', 'unavailable'].includes(error) && lastFix() && <button className="second" onClick={() => start(lastFix()!)}>Partir de ma dernière position connue</button>}
        </Sheet>
      )}
      {pend && <Sheet title="Course en cours" onClose={() => closePending(pend)}>
        <p>L’app s’est fermée pendant ta course : {km2(pend.snap.metres)} km sont conservés.</p>
        <button className="primary" onClick={() => launch(pend.route, pend.snap)}>Reprendre</button>
        <button className="second" onClick={() => closePending(pend)}>Terminer et enregistrer</button>
      </Sheet>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
