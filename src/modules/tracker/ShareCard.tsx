import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../design/icons';
import { Segmented } from '../../design/Segmented';
import { Sheet } from '../../design/Sheet';
import { t } from '../../i18n';
import { drawCard, pngOf, safeShape, SIZES, type Format } from '../../lib/card';
import type { StoredRun } from '../../lib/db';
import { shareFile } from '../../lib/share';

export function ShareCard({ run, onClose, toast }: { run: StoredRun; onClose: () => void; toast: (s: string) => void }) {
  const can = !!safeShape(run), [format, setFormat] = useState<Format>('story'), [route, setRoute] = useState(can), [png, setPng] = useState<Blob | null>(null), canvas = useRef<HTMLCanvasElement>(null);
  // The image is ready before the tap: iOS only opens its share sheet straight from one.
  useEffect(() => { let on = true; setPng(null); drawCard(canvas.current!, run, format, route).then(() => pngOf(canvas.current!)).then((b) => on && setPng(b)).catch(() => {}); return () => { on = false; }; }, [run, format, route]);
  const send = async () => { if (png && (await shareFile(png, `runloop-${format}.png`, 'image/png')) === 'saved') toast(t.card.saved); };
  return (
    <Sheet title={t.card.title} onClose={onClose}>
      <canvas ref={canvas} className="share-card" style={{ aspectRatio: SIZES[format].join('/') }} role="img" aria-label={t.card.label} />
      <Segmented label={t.card.format} value={format} options={[['story', t.card.story], ['square', t.card.square], ['portrait', t.card.portrait]]} onChange={setFormat} />
      {can && <div className="row-seg"><span>{t.card.route}</span><Segmented label={t.card.route} value={route ? 'on' : 'off'} options={[['on', t.card.on], ['off', t.card.off]]} onChange={(v) => setRoute(v === 'on')} /></div>}
      <p className="soft">{can ? t.card.safe : t.card.noRoute}</p>
      <button className="primary" disabled={!png} onClick={send}><Icon name="share" />{t.card.share}</button>
    </Sheet>
  );
}
