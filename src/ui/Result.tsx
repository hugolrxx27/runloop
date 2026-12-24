import { useState } from 'react';
import type { SavedRoute } from '../lib/db';
import { duration, km, metres, pace as fmtPace } from '../lib/format';
import { googleMapsUrl, shareGpx, shareLink } from '../lib/share';
import { Icon } from './icons';
import { RouteMap } from './RouteMap';
import { Sheet } from './Sheet';

interface Props {
  list: SavedRoute[]; index: number; setIndex: (i: number) => void;
  origin?: { lat: number; lon: number } | null;
  pace: number; setPace: (v: number) => void;
  onBack: () => void; onStart: () => void; onFavorite: () => void; onAgain?: () => void;
  toast: (s: string) => void;
}
export function Result({ list, index, setIndex, origin, pace, setPace, onBack, onStart, onFavorite, onAgain, toast }: Props) {
  const [sheet, setSheet] = useState<'streets' | 'export' | 'pace' | null>(null);
  const r = list[index], loop = r.kind !== 'aller-retour';
  const off = Math.abs(r.distance / r.target - 1) > 0.0105;
  const gpx = async () => { const o = await shareGpx(r); if (o === 'saved') toast('Fichier GPX enregistré'); setSheet(null); };

  return (
    <main className="screen result">
      <RouteMap line={r.line} origin={origin} />
      <button className="round back" onClick={onBack} aria-label="Retour"><Icon name="back" /></button>
      <div className="panel">
        {list.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Parcours proposés">
            {list.map((x, i) => <button key={x.id} role="tab" aria-selected={i === index} onClick={() => setIndex(i)}><small>Parcours {i + 1}</small>{km(x.distance)} km</button>)}
          </div>
        )}
        <div className="head">
          <div><h1>{r.shared ? 'Parcours partagé' : 'Parcours généré'}</h1><p className="big">{km(r.distance)}<span>km</span></p></div>
          <button className="time" onClick={() => setSheet('pace')} aria-label={`Durée estimée ${duration((r.distance / 1000) * pace)}, modifier l’allure`}><small>Durée estimée</small><b>{duration((r.distance / 1000) * pace)}</b><u>{fmtPace(pace)} /km</u></button>
        </div>
        <dl>
          <div><dt>Départ</dt><dd>{r.shared ? 'Point partagé' : 'Ma position'}</dd></div>
          <div><dt>Arrivée</dt><dd>{r.shared ? 'Point partagé' : 'Ma position'}</dd></div>
          <div><dt>Type</dt><dd>{loop ? 'Boucle' : 'Aller-retour'}</dd></div>
        </dl>
        {off && !r.shared && <p className="note">Aucun parcours d’exactement {km(r.target, 1)} km n’existe ici. Voici le plus proche.</p>}
        {!loop && <p className="note">Les rues d’ici ne forment pas de boucle à cette distance : demi-tour à mi-chemin.</p>}
        {loop && r.repeated > 0.08 && <p className="note">{r.stem > 40 ? `Ta rue est sans issue : ${metres(r.stem)} à refaire au retour.` : `Environ ${metres(r.repeated * r.distance)} longent une rue déjà parcourue.`}</p>}
        <button className="primary" onClick={onStart}><Icon name="play" />Démarrer ma course</button>
        <div className="two">
          {onAgain && <button className="second" onClick={onAgain}>Générer un autre parcours</button>}
          <button className="second" aria-pressed={r.favorite} onClick={onFavorite}>{r.favorite ? 'Parcours enregistré' : 'Enregistrer ce parcours'}</button>
        </div>
        <div className="links">
          {r.streets.length > 0 && <button onClick={() => setSheet('streets')}><Icon name="list" size={20} />Rues empruntées</button>}
          <button onClick={() => setSheet('export')}><Icon name="share" size={20} />Exporter, partager</button>
        </div>
      </div>

      {sheet === 'streets' && <Sheet title="Rues empruntées" onClose={() => setSheet(null)}><ul className="streets">{r.streets.map((s) => <li key={s.name}><span>{s.name}</span><b>{metres(s.metres)}</b></li>)}</ul></Sheet>}
      {sheet === 'pace' && (
        <Sheet title="Ton allure" onClose={() => setSheet(null)}>
          <div className="stepper"><button className="round" aria-label="Plus rapide" onClick={() => setPace(Math.max(180, pace - 15))}>−</button><p className="big">{fmtPace(pace)}<span>min/km</span></p><button className="round" aria-label="Plus lent" onClick={() => setPace(Math.min(900, pace + 15))}>+</button></div>
          <button className="primary" onClick={() => setSheet(null)}>{duration((r.distance / 1000) * pace)} pour {km(r.distance)} km</button>
        </Sheet>
      )}
      {sheet === 'export' && (
        <Sheet title="Exporter, partager" onClose={() => setSheet(null)}>
          <div className="menu">
            <button onClick={gpx}><Icon name="file" /><span><b>Fichier GPX</b>Pour une montre ou une app GPS (Komoot, WorkOutDoors, OsmAnd…). Tracé exact.</span></button>
            <a href={googleMapsUrl(r.line)} target="_blank" rel="noopener"><Icon name="map" /><span><b>Google Maps</b>Itinéraire approché : Google recalcule entre les étapes.</span></a>
            <button onClick={async () => { const o = await shareLink(r); if (o === 'copied') toast('Lien copié'); if (o === 'failed') toast('Partage impossible sur cet appareil'); setSheet(null); }}><Icon name="share" /><span><b>Lien du parcours</b>Il contient ton point de départ : partage-le à des proches.</span></button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
