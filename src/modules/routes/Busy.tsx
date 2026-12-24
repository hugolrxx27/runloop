import { useEffect, useState } from 'react';
import { Lap } from '../../design/Lap';
import { t } from '../../i18n';
import type { Progress } from '../../lib/engine';
import { Around } from './RouteMap';

/** Full-screen wait while the position, the streets, then the loops are worked out. */
export function Busy({ state, at, onCancel }: { state: Progress | 'gps'; at: { lat: number; lon: number } | null; onCancel: () => void }) {
  const [slow, setSlow] = useState(false), stage = state === 'gps' ? 'gps' : state.stage;
  useEffect(() => { setSlow(false); if (stage !== 'map') return; const x = setTimeout(() => setSlow(true), 12000); return () => clearTimeout(x); }, [stage]);
  const [here] = useState(at);
  const pct = state === 'gps' ? 4 : state.stage === 'map' ? 12 : 30 + state.value * 70;
  return (
    <div className="busy" role="status">
      {here && <Around at={here} />}{here && <span className="scan" aria-hidden><i /><i /><i /></span>}
      <div className="card">
      <Lap pct={pct} />
      <h2>{t.busy[stage][0]}</h2>
      <p>{stage === 'map' && slow ? t.busy.slow : t.busy[stage][1]}</p>
      <button className="second" onClick={onCancel}>{t.cancel}</button>
      </div>
    </div>
  );
}
