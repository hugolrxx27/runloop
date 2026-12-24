import { useMemo, useState, type PointerEvent } from 'react';
import { Icon } from '../../design/icons';
import { Segmented } from '../../design/Segmented';
import { Sheet } from '../../design/Sheet';
import { locale, t, unit } from '../../i18n';
import type { StoredRun } from '../../lib/db';
import { clock, day, far, farLabel, km, pace, unitMetres } from '../../lib/format';
import { badges, buckets, challenges, type Bucket, type Range } from '../../lib/insight';

const label = (b: Bucket, r: Range, long = false) => { const d = new Date(b.from); return r === '12m' ? d.toLocaleDateString(locale, long ? { month: 'long', year: 'numeric' } : { month: 'narrow' }) : r === '7d' && !long ? d.toLocaleDateString(locale, { weekday: 'narrow' }) : r === '3m' && long ? `${day(b.from)} – ${day(b.to - 1)}` : long ? day(b.from) : d.toLocaleDateString(locale, { day: 'numeric', month: 'numeric' }); };
export function Trends({ runs }: { runs: StoredRun[] }) {
  const [range, setRange] = useState<Range>('30d'), [at, setAt] = useState<number | null>(null), x = t.progress;
  const { now, before } = useMemo(() => buckets(runs, range, Date.now()), [runs, range]);
  const sum = now.reduce((a, b) => ({ metres: a.metres + b.metres, seconds: a.seconds + b.seconds, runs: a.runs + b.runs }), { metres: 0, seconds: 0, runs: 0 });
  const top = Math.max(1, ...now.map((b) => b.metres)), every = range === '30d' ? 7 : range === '3m' ? 3 : 1, pick = at === null ? null : now[at];
  const v = now.map((b) => (b.metres >= 500 ? (b.seconds / b.metres) * 1000 : null)), known = v.filter((p): p is number => p !== null), lo = Math.min(...known), hi = Math.max(...known), pad = Math.max(8, (hi - lo) * 0.15);
  const X = (i: number) => ((i + 0.5) / now.length) * 100, Y = (p: number) => ((p - lo + pad) / (hi - lo + 2 * pad)) * 100, dots = v.flatMap((p, i) => (p === null ? [] : [[X(i), Y(p)]]));
  const read = (e: PointerEvent<HTMLElement>) => { const q = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(now.length - 1, Math.floor(((e.clientX - q.left) / q.width) * now.length)))); };
  return (
    <section className="card trends">
      <Segmented label={x.range} value={range} options={(['7d', '30d', '3m', '12m'] as Range[]).map((r) => [r, x.ranges[r]])} onChange={(r) => { setRange(r); setAt(null); }} />
      <p className="sum"><span><b>{km(sum.metres, 1)}</b>{unit}</span><span><b>{sum.runs}</b>{t.progress.count(sum.runs)}</span><span><b>{clock(sum.seconds)}</b>{t.progress.time}</span></p>
      {before.runs > 0 && <p className="soft">{x.than(far(before.metres, 1), x.ranges[range])}</p>}
      {!sum.runs ? <p className="soft">{x.noRun}</p> : <>
        <h2>{x.distance}</h2>
        <p className="read" aria-live="polite">{pick ? <><b>{far(pick.metres, 1)}</b> · {label(pick, range, true)}{v[at!] ? ` · ${pace(v[at!]!)} /${unit}` : ''}</> : x.hint}</p>
        <div className="columns" key={range} role="slider" tabIndex={0} aria-label={x.distance} aria-valuemin={1} aria-valuemax={now.length} aria-valuenow={(at ?? now.length - 1) + 1} aria-valuetext={((b) => `${label(b, range, true)} : ${far(b.metres, 1)}`)(now[at ?? now.length - 1])}
          onKeyDown={(e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(now.length - 1, (at ?? now.length - 1) + d))); } }} onPointerDown={read} onPointerMove={(e) => { if (e.buttons || e.pointerType !== 'mouse') read(e); }} style={{ gridTemplateColumns: `repeat(${now.length},1fr)` }}>{now.map((b, i) => <span key={b.from} className={at === i ? 'picked' : ''}><i style={{ height: b.metres ? `${Math.max(4, (b.metres / top) * 100)}%` : undefined }} className={b.metres ? 'on' : ''} /><small>{i % every === 0 ? label(b, range) : ''}</small></span>)}</div>
        <h2>{x.evolution} /{unit}</h2>
        {known.length < 2 ? <p className="soft">{x.noPace}</p> : <><div className="evo"><small>{pace(lo)}</small><small>{hi - lo >= 1 ? pace(hi) : ''}</small><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path d={`M${dots.map((d) => d.map((n) => n.toFixed(2)).join(' ')).join('L')}`} vectorEffect="non-scaling-stroke" /></svg>{dots.map(([a, b]) => <i key={a} style={{ left: `${a}%`, top: `${b}%` }} />)}</div><p className="soft">{x.paceNote}</p></>}
      </>}
    </section>
  );
}

export interface Target { kind: 'far' | 'month'; metres: number }
const KEY = 'runloop.target';
const load = (): Target | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export function MyTarget({ runs }: { runs: StoredRun[] }) {
  const [goal, setGoal] = useState(load), [edit, setEdit] = useState(false), u = unitMetres(), x = t.target;
  const d = new Date(), month = runs.filter((r) => r.at >= new Date(d.getFullYear(), d.getMonth(), 1).getTime()).reduce((s, r) => s + r.distance, 0), best = Math.max(0, ...runs.map((r) => r.distance - r.estimated));
  const have = goal?.kind === 'month' ? month : best, pct = goal ? Math.min(100, (have / goal.metres) * 100) : 0;
  const save = (g: Target | null) => { setGoal(g); if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); setEdit(false); };
  return (
    <section>
      <h2>{x.title}</h2>
      <button className="card target" onClick={() => setEdit(true)}>{goal ? <><span className="row"><b>{x[goal.kind]} · {farLabel(goal.metres)}</b><small className={pct >= 100 ? 'good' : ''}>{pct >= 100 ? x.done : goal.kind === 'far' ? x.best(far(best, 1)) : far(month, 1)}</small></span><span className="bar"><i style={{ width: `${pct}%` }} /></span></> : <span className="cta-text">{x.set}</span>}</button>
      {edit && <Edit goal={goal} u={u} onSave={save} onClose={() => setEdit(false)} />}
    </section>
  );
}
function Edit({ goal, u, onSave, onClose }: { goal: Target | null; u: number; onSave: (g: Target | null) => void; onClose: () => void }) {
  const [kind, setKind] = useState<Target['kind']>(goal?.kind ?? 'far'), [n, setN] = useState(goal ? Math.max(1, Math.round(goal.metres / u)) : 5);
  const step = (d: number) => setN((v) => Math.min(500, Math.max(1, v + d * (v + Math.min(d, 0) >= 20 ? 5 : 1))));
  return <Sheet title={t.target.title} onClose={onClose}><Segmented label={t.target.title} value={kind} options={[['far', t.target.far], ['month', t.target.month]]} onChange={setKind} /><div className="stepper"><button className="round" aria-label={t.week.less} onClick={() => step(-1)}>−</button><p className="big">{n}<span>{unit}</span></p><button className="round" aria-label={t.week.moreKm} onClick={() => step(1)}>+</button></div><button className="primary" onClick={() => onSave({ kind, metres: n * u })}>{t.week.save}</button>{goal && <button className="second" onClick={() => onSave(null)}>{t.target.none}</button>}</Sheet>;
}

export function Badges({ runs }: { runs: StoredRun[] }) {
  const all = useMemo(() => badges(runs), [runs]), month = challenges(runs, Date.now()), x = t.badges;
  const have = (b: { have: number; need: number }) => (b.need >= 1000 ? `${km(b.have < b.need ? Math.floor((b.have / unitMetres()) * 100) * unitMetres() / 100 : b.have, b.have > b.need * 0.95 ? 2 : 1)} / ${km(b.need, b.need % 1000 || unit === 'mi' ? 1 : 0)} ${unit}` : `${b.have} / ${b.need}`);
  return (
    <>
      <h2>{x.challenges}</h2>
      <ul className="card tasks">{month.map((c) => <li key={c.id}><span className="row"><span>{x.tasks[c.id]}</span><small className={c.have >= c.need ? 'good' : ''}>{c.have >= c.need ? x.done : have(c)}</small></span><span className="bar"><i style={{ width: `${(c.have / c.need) * 100}%` }} /></span></li>)}</ul>
      <p className="soft">{x.note}</p>
      <h2>{x.title}</h2>
      <ul className="card badges">{all.map((b) => <li key={b.id} className={b.at ? 'won' : ''}><i><Icon name={b.at ? 'star' : 'lock'} size={20} /></i><span>{x.names[b.id]}<small>{b.at ? x.got(day(b.at)) : have(b)}</small></span></li>)}</ul>
    </>
  );
}
