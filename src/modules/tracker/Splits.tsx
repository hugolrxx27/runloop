import { unitMetres, km, pace } from '../../lib/format';
import type { SavedRun } from '../../lib/tracker';
export function Splits({ list }: { list: SavedRun['splits'] }) {
  const slow = Math.max(...list.map((s) => s.seconds / s.metres));
  return <ul className="splits">{list.map((s, i) => { const p = s.seconds / s.metres; return <li key={i}><span>{Math.abs(s.metres - unitMetres()) < 1 ? i + 1 : km(s.metres)}</span><i><u style={{ width: `${(p / slow) * 100}%` }} /></i><b>{pace(p * 1000)}</b></li>; })}</ul>;
}
