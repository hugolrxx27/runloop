import { useState } from 'react';
import { clock, day, km, metres, pace, paceOf, speed, time } from '../lib/format';
import { shareRun } from '../lib/share';
import type { SavedRun } from '../lib/tracker';
import { Icon } from './icons';
import { RouteMap } from './RouteMap';
import { Sheet } from './Sheet';

export function Recap({ run: r, fresh, onBack, onAgain, toast }: { run: SavedRun; fresh: boolean; onBack: () => void; onAgain: () => void; toast: (s: string) => void }) {
  const [splits, setSplits] = useState(false);
  const v = r.duration ? r.distance / r.duration : null, slow = Math.max(...r.splits.map((s) => s.seconds / s.metres));
  return (
    <main className="screen result recap">
      <RouteMap line={r.route.line} track={r.track} />
      <button className="round back" onClick={onBack} aria-label="Retour"><Icon name="back" /></button>
      <div className="panel">
        <div className="head">
          <div><h1>{fresh ? 'Course enregistrée' : `${day(r.at)} à ${time(r.at)}`}</h1><p className="big">{km(r.distance)}<span>km</span></p></div>
          <div className="time"><small>Durée</small><b>{clock(r.duration)}</b>{r.paused >= 1 && <small>+ {clock(r.paused)} de pause</small>}</div>
        </div>
        <dl className="perf">
          <div><dt>Allure moyenne</dt><dd>{paceOf(v)}<i>/km</i></dd></div>
          <div><dt>Vitesse moyenne</dt><dd>{speed(v)}<i>km/h</i></dd></div>
          <div><dt>Meilleure allure</dt><dd>{r.best ? pace(r.best.pace) : '–:––'}<i>{r.best ? `/km sur ${r.best.span} m` : 'course trop courte'}</i></dd></div>
          <div><dt>Objectif {km(r.route.target, 1)} km</dt><dd>{r.completed ? 'Boucle finie' : 'Arrêt avant la fin'}</dd></div>
        </dl>
        {r.estimated >= 10 && <p className="note">Dont {metres(r.estimated)} estimés, signal GPS perdu (en pointillés).</p>}
        <button className="primary" onClick={onAgain}><Icon name="play" />Refaire ce parcours</button>
        <div className="links">
          {r.splits.length > 0 && <button onClick={() => setSplits(true)}><Icon name="digits" size={20} />Temps par km</button>}
          <button onClick={async () => { if ((await shareRun(r)) === 'saved') toast('Fichier GPX enregistré'); }}><Icon name="share" size={20} />Exporter en GPX</button>
        </div>
      </div>
      {splits && <Sheet title="Temps par kilomètre" onClose={() => setSplits(false)}>
        <ul className="splits">{r.splits.map((s, i) => { const p = s.seconds / s.metres; return <li key={i}><span>{s.metres === 1000 ? i + 1 : km(s.metres)}</span><i><u style={{ width: `${(p / slow) * 100}%` }} /></i><b>{pace(p * 1000)}</b></li>; })}</ul>
      </Sheet>}
    </main>
  );
}
