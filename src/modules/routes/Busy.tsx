import { useEffect, useState } from 'react';
import { t } from '../../i18n';
import type { Progress } from '../../lib/engine';

/** Full-screen wait while the position, the streets, then the loops are worked out. */
export function Busy({ state, onCancel }: { state: Progress | 'gps'; onCancel: () => void }) {
  const [slow, setSlow] = useState(false), stage = state === 'gps' ? 'gps' : state.stage;
  useEffect(() => { setSlow(false); if (stage !== 'map') return; const x = setTimeout(() => setSlow(true), 12000); return () => clearTimeout(x); }, [stage]);
  const pct = state === 'gps' ? 4 : state.stage === 'map' ? 12 : 30 + state.value * 70;
  return (
    <div className="busy" role="status">
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" /><circle className="arc" cx="60" cy="60" r="50" pathLength="100" strokeDasharray={`${pct} 100`} /></svg>
      <h2>{t.busy[stage][0]}</h2>
      <p>{stage === 'map' && slow ? t.busy.slow : t.busy[stage][1]}</p>
      <button className="second" onClick={onCancel}>{t.cancel}</button>
    </div>
  );
}
