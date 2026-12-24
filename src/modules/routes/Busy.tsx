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
      <svg viewBox="0 0 180 120">{[0, 1, 2].map((i) => <rect key={i} className={i === 1 ? 'arc' : ''} x={8 + i * 11} y={8 + i * 11} width={164 - i * 22} height={104 - i * 22} rx={52 - i * 11} pathLength="100" strokeDasharray={i === 1 ? `${pct} 100` : undefined} />)}<rect x="19" y="19" width="142" height="82" rx="41" className="run-dot" pathLength="100" /></svg>
      <h2>{t.busy[stage][0]}</h2>
      <p>{stage === 'map' && slow ? t.busy.slow : t.busy[stage][1]}</p>
      <button className="second" onClick={onCancel}>{t.cancel}</button>
    </div>
  );
}
