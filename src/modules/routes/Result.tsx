import { useMemo, useRef, useState } from 'react';
import type { SavedRoute } from '../../lib/db';
import { place, t, unit } from '../../i18n';
import { duration, far, km, metres, pace as fmtPace } from '../../lib/format';
import { googleMapsUrl, shareGpx, shareLink } from '../../lib/share';
import { Figure } from '../../design/Figure';
import { Icon } from '../../design/icons';
import { RouteMap, Thumb } from './RouteMap';
import { useUnder } from '../../design/useUnder';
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

  const panel = useRef<HTMLDivElement>(null), under = useUnder(panel);
  const lines = useMemo(() => list.map((x) => x.line), [list]);
  const time = duration((r.distance / 1000) * pace), pad = useMemo(() => ({ top: 80, bottom: wide ? 40 : under + 26 }), [wide, under]);

  return (
    <main className={`screen result ${wide ? 'wide' : ''}`}>
      <RouteMap line={r.line} origin={origin} wide={wide} onWide={() => setWide(!wide)} others={lines} onPick={setIndex} pad={pad} label={wide ? t.result.pin : undefined} />
      <button className="round back" onClick={onBack} aria-label={t.back}><Icon name="back" /></button>
      <div className="panel" ref={panel} inert={wide}>
        {list.length > 1 && (
          <div className="pick" role="tablist" aria-label={t.result.options}>
            {list.map((x, i) => <button key={x.id} role="tab" aria-selected={i === index} aria-label={`${t.result.option(i + 1)}, ${far(x.distance)}`} onClick={() => setIndex(i)}><Thumb line={x.line} />{far(x.distance)}</button>)}
          </div>
        )}
        <div className="head" key={r.id}>
          <div><h1 className="sr">{r.shared ? t.result.shared : t.result.made}</h1><p className="big"><Figure>{km(r.distance)}</Figure><span>{unit}</span></p></div>
          <button className="time" onClick={() => setSheet('pace')} aria-label={`${t.result.time} ${time}, ${t.result.editPace}`}><b>{time}</b><u>{t.result.at(`${fmtPace(pace)} /${unit}`)}</u></button>
        </div>
        <p className="soft">{loop ? t.result.loop : t.result.outBack} · {r.shared ? t.result.placeShared : t.result.place}</p>
        {off && !r.shared && <p className="note">{t.result.off(far(r.target, 1))}</p>}
        {!loop && <p className="note">{t.result.noLoop}</p>}
        {loop && r.repeated > 0.08 && <p className="note">{r.stem > 40 ? t.result.stem(metres(r.stem)) : t.result.repeated(metres(r.repeated * r.distance))}</p>}
        <button className="primary" onClick={onStart}><Icon name="play" />{t.result.go}</button>
        <div className="deeds">
          {onAgain && <button onClick={onAgain} aria-label={t.result.again}><Icon name="refresh" />{t.result.short.again}</button>}
          <button className="fav" aria-pressed={r.favorite} onClick={onFavorite} aria-label={r.favorite ? t.result.saved : t.result.save}><Icon name="star" />{r.favorite ? t.result.short.saved : t.result.short.save}</button>
          {r.streets.length > 0 && <button onClick={() => setSheet('streets')} aria-label={t.result.streets}><Icon name="list" />{t.result.short.streets}</button>}
          <button onClick={() => setSheet('export')} aria-label={t.result.export}><Icon name="share" />{t.result.short.share}</button>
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
