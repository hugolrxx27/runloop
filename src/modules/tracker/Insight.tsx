import { useMemo, useState } from 'react';
import { t, unit } from '../../i18n';
import type { Feel } from '../../lib/coach';
import type { StoredRun } from '../../lib/db';
import { clock, day, far, lapse, pace, unitMetres } from '../../lib/format';
import { broken, compare, remark } from '../../lib/insight';

export const SPANS = () => (unit === 'mi' ? [1609.344, 5000, 10000] : [1000, 5000, 10000]);
export const spanName = (m: number) => (m === 1609.344 ? '1 mi' : `${m / 1000} km`);
/** quiet: no cheering when the runner has just reported pain. */
export function Insight({ run, runs, quiet }: { run: StoredRun; runs: StoredRun[]; quiet?: boolean }) {
  const { word, rec, cmp } = useMemo(() => ({ word: remark(run, runs, SPANS()), rec: broken(run, runs, SPANS()), cmp: compare(run, runs) }), [run, runs, unit]);
  const x = t.insight, k = unitMetres() / 1000, gap = cmp ? Math.round(cmp.gap * k) : 0, lo = cmp && Math.min(...cmp.list.map((r) => r.pace)), hi = cmp && Math.max(...cmp.list.map((r) => r.pace));
  return (
    <>
      {word && !quiet && <p className="remark">{x[word]}</p>}
      {(rec.spans.length > 0 || rec.farthest > 0) && <section><h2>{x.records}</h2><ul className="gains">
        {rec.spans.map((s) => <li key={s.span}><span>{x.best(spanName(s.span))}</span><b>{clock(s.seconds)}</b><small className={s.gain ? 'good' : ''}>{s.gain ? x.gain(lapse(s.gain)) : x.firstTime}</small></li>)}
        {rec.farthest > 0 && <li><span>{x.farther}</span><b>{far(run.distance - run.estimated)}</b><small className="good">+{far(rec.farthest)}</small></li>}
      </ul></section>}
      {cmp && <section><h2>{x.compare}</h2>
        <p className="gap"><b>{Math.abs(gap) < 1 ? x.equal : gap < 0 ? x.faster2(lapse(-gap)) : x.slower2(lapse(gap))}</b><small>{Math.abs(gap) < 1 ? '' : `${x.of(cmp.count, unit)} · `}{cmp.same ? x.same : x.close}</small></p>
        <ul className="past">{cmp.list.map((r) => <li key={r.id} className={r.id === run.id ? 'now' : ''}><small>{r.id === run.id ? x.now : day(r.at)}</small><i><u style={{ width: `${100 - (hi! > lo! ? ((r.pace - lo!) / (hi! - lo!)) * 45 : 0)}%` }} /></i><b>{pace(r.pace)}</b></li>)}</ul>
      </section>}
    </>
  );
}
export function FeelAsk({ value, onPick }: { value?: Feel; onPick: (f: Feel) => void }) {
  const [thanks, setThanks] = useState(false);
  return <section className="feel"><h2>{t.coach.feel.ask}</h2><div role="radiogroup" aria-label={t.coach.feel.ask}>{(['easy', 'good', 'hard', 'pain'] as Feel[]).map((f) => <button key={f} role="radio" aria-checked={value === f} onClick={() => { onPick(f); setThanks(true); }}>{t.coach.feel[f]}</button>)}</div>{value === 'pain' ? <p className="note">{t.coach.say.pain}</p> : thanks && <p className="soft">{t.coach.feel.thanks}</p>}</section>;
}
