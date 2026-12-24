import { useState } from 'react';
import type { SavedRoute } from '../../lib/db';
import { place, t, unit } from '../../i18n';
import { duration, far, km, metres, pace as fmtPace } from '../../lib/format';
import { googleMapsUrl, shareGpx, shareLink } from '../../lib/share';
import { Icon } from '../../design/icons';
import { RouteMap } from './RouteMap';
import { Sheet } from '../../design/Sheet';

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
  const [wide, setWide] = useState(false);
  const off = Math.abs(r.distance / r.target - 1) > 0.0105;
  const gpx = async () => { const o = await shareGpx(r); if (o === 'saved') toast(t.toast.gpx); setSheet(null); };

  return (
    <main className={`screen result ${wide ? 'wide' : ''}`}>
      <RouteMap line={r.line} origin={origin} wide={wide} onWide={() => setWide(!wide)} />
      <button className="round back" onClick={onBack} aria-label={t.back}><Icon name="back" /></button>
      <div className="panel">
        {list.length > 1 && (
          <div className="tabs" role="tablist" aria-label={t.result.options}>
            {list.map((x, i) => <button key={x.id} role="tab" aria-selected={i === index} onClick={() => setIndex(i)}><small>{t.result.option(i + 1)}</small>{far(x.distance)}</button>)}
          </div>
        )}
        <div className="head">
          <div><h1>{r.shared ? t.result.shared : t.result.made}</h1><p className="big">{km(r.distance)}<span>{unit}</span></p></div>
          <button className="time" onClick={() => setSheet('pace')} aria-label={`${t.result.time} ${duration((r.distance / 1000) * pace)}, ${t.result.editPace}`}><small>{t.result.time}</small><b>{duration((r.distance / 1000) * pace)}</b><u>{fmtPace(pace)} /{unit}</u></button>
        </div>
        <dl>
          <div><dt>{t.result.start}</dt><dd>{r.shared ? t.result.sharedPoint : t.result.here}</dd></div>
          <div><dt>{t.result.end}</dt><dd>{r.shared ? t.result.sharedPoint : t.result.here}</dd></div>
          <div><dt>{t.result.type}</dt><dd>{loop ? t.result.loop : t.result.outBack}</dd></div>
        </dl>
        {off && !r.shared && <p className="note">{t.result.off(far(r.target, 1))}</p>}
        {!loop && <p className="note">{t.result.noLoop}</p>}
        {loop && r.repeated > 0.08 && <p className="note">{r.stem > 40 ? t.result.stem(metres(r.stem)) : t.result.repeated(metres(r.repeated * r.distance))}</p>}
        <button className="primary" onClick={onStart}><Icon name="play" />{t.result.go}</button>
        <div className="two">
          {onAgain && <button className="second" onClick={onAgain}>{t.result.again}</button>}
          <button className="second" aria-pressed={r.favorite} onClick={onFavorite}>{r.favorite ? t.result.saved : t.result.save}</button>
        </div>
        <div className="links">
          {r.streets.length > 0 && <button onClick={() => setSheet('streets')}><Icon name="list" size={20} />{t.result.streets}</button>}
          <button onClick={() => setSheet('export')}><Icon name="share" size={20} />{t.result.export}</button>
        </div>
      </div>

      {sheet === 'streets' && <Sheet title={t.result.streets} onClose={() => setSheet(null)}><ul className="streets">{r.streets.map((s) => <li key={s.name}><span>{place(s.name)}</span><b>{metres(s.metres)}</b></li>)}</ul></Sheet>}
      {sheet === 'pace' && (
        <Sheet title={t.result.pace} onClose={() => setSheet(null)}>
          <div className="stepper"><button className="round" aria-label={t.result.faster} onClick={() => setPace(Math.max(180, pace - 15))}>−</button><p className="big">{fmtPace(pace)}<span>/{unit}</span></p><button className="round" aria-label={t.result.slower} onClick={() => setPace(Math.min(900, pace + 15))}>+</button></div>
          <button className="primary" onClick={() => setSheet(null)}>{t.result.paceFor(duration((r.distance / 1000) * pace), far(r.distance))}</button>
        </Sheet>
      )}
      {sheet === 'export' && (
        <Sheet title={t.result.export} onClose={() => setSheet(null)}>
          <div className="menu">
            <button onClick={gpx}><Icon name="file" /><span><b>{t.result.gpx}</b>{t.result.gpxText}</span></button>
            <a href={googleMapsUrl(r.line)} target="_blank" rel="noopener"><Icon name="map" /><span><b>Google Maps</b>{t.result.google}</span></a>
            <button onClick={async () => { const o = await shareLink(r); if (o === 'copied') toast(t.toast.copied); if (o === 'failed') toast(t.toast.noShare); setSheet(null); }}><Icon name="share" /><span><b>{t.result.link}</b>{t.result.linkText}</span></button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
