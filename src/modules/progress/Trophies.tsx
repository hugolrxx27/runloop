import { useMemo, useState } from 'react';
import { Sheet } from '../../design/Sheet';
import { Trophy } from '../../design/Trophy';
import { t, unit } from '../../i18n';
import type { StoredRun } from '../../lib/db';
import { day, farLabel, km, unitMetres } from '../../lib/format';
import { challenges, closest, loadWon, trophies, wins, type Series, type Task, type Trophies as Serie } from '../../lib/trophies';

const LONG: Task[] = ['distance', 'long'];
export const taskName = (id: Task, need: number) => t.badges.tasks[id](LONG.includes(id) ? farLabel(need) : String(need));
export const mark = (id: Series, need: number) => (id === 'far' || id === 'total' ? String(Math.floor(need / 1000)) : String(need));
export const trophyName = (id: Series, level: number, need: number) => (id === 'far' ? t.badges.far[level] : t.badges.levels[id](id === 'total' ? need / 1000 : need));
/** Rounded down, so a locked trophy never reads as reached. */
const shown = (id: Series, v: number) => (id === 'far' || id === 'total' ? km(Math.floor((v / unitMetres()) * 100) * unitMetres() / 100, v < 10000 ? 2 : 1) : String(v));
const gap = (id: Series, have: number, need: number) => (id === 'far' || id === 'total' ? `${shown(id, have)} / ${km(need, need % 1000 || unit === 'mi' ? 1 : 0)} ${unit}` : `${have} / ${need}`);

export function Trophies({ runs }: { runs: StoredRun[] }) {
  const all = useMemo(() => trophies(runs, loadWon()), [runs]), month = useMemo(() => challenges(runs, Date.now()), [runs]), [look, setLook] = useState<Series | null>(null);
  const x = t.badges, near = closest(all), got = all.reduce((s, f) => s + f.won, 0), open = all.find((f) => f.id === look);
  return (
    <>
      <h2>{x.challenges}</h2>
      <ul className="card tasks">{month.map((c) => { const ok = c.have >= c.need, long = LONG.includes(c.id); return <li key={c.id}><span className="row"><span>{taskName(c.id, c.need)}</span><small className={ok ? 'good' : ''}>{ok ? x.done : long ? gap('total', c.have, c.need) : `${c.have} / ${c.need}`}</small></span><span className="bar"><i style={{ width: `${(c.have / c.need) * 100}%` }} /></span></li>; })}</ul>
      <p className="soft">{x.note}</p>
      <h2 className="row">{x.title}<small>{x.count(got, all.reduce((s, f) => s + f.levels.length, 0))}</small></h2>
      {near && <button className="card near" onClick={() => setLook(near.id)}><Trophy level={near.level} mark={mark(near.id, near.need)} won={false} size={72} /><span><small>{x.next}</small><b>{trophyName(near.id, near.level, near.need)}</b><span className="bar"><i style={{ width: `${Math.min(100, (near.have / near.need) * 100)}%` }} /></span><small>{gap(near.id, near.have, near.need)}</small></span></button>}
      <ul className="card shelf">{all.map((f) => { const i = Math.max(0, f.won - 1), l = f.levels[i]; return <li key={f.id}><button onClick={() => setLook(f.id)}><Trophy level={i} mark={mark(f.id, l.need)} won={f.won > 0} /><b>{x.series[f.id]}</b><small>{f.won ? `${x.metals[i]} · ${f.won}/${f.levels.length}` : x.locked}</small></button></li>; })}</ul>
      {open && <Levels f={open} onClose={() => setLook(null)} />}
    </>
  );
}
function Levels({ f, onClose }: { f: Serie; onClose: () => void }) {
  const x = t.badges;
  return <Sheet title={x.series[f.id]} onClose={onClose}><p className="soft">{x.how[f.id]}</p><ul className="levels">{f.levels.map((l, i) => <li key={l.need} className={l.at ? 'has' : ''}><Trophy level={i} mark={mark(f.id, l.need)} won={!!l.at} /><span><b>{trophyName(f.id, i, l.need)}</b><small>{l.at ? `${x.metals[i]} · ${x.got(day(l.at))}` : i === f.won ? gap(f.id, f.have, l.need) : x.metals[i]}</small></span></li>)}</ul></Sheet>;
}

/** On the recap: what this outing brought. The big moment shows once, right after the run. */
export function Wins({ run, runs, fresh, quiet }: { run: StoredRun; runs: StoredRun[]; fresh: boolean; quiet: boolean }) {
  const w = useMemo(() => wins(run, runs, loadWon()), [run, runs]), [party, setParty] = useState(fresh && w.trophies.length > 0), x = t.badges, [top, ...rest] = w.trophies;
  if (!w.trophies.length && !w.tasks.length) return null;
  return (
    <>
      <section className="won-list"><h2>{x.earned}</h2><ul>
        {w.trophies.map((a) => <li key={a.id + a.level}><Trophy level={a.level} mark={mark(a.id, a.need)} won size={48} /><span><b>{trophyName(a.id, a.level, a.need)}</b><small>{x.metals[a.level]}</small></span></li>)}
        {w.tasks.map((c) => <li key={c.id}><span><b>{taskName(c.id, c.need)}</b><small className="good">{x.task}</small></span></li>)}
      </ul></section>
      {party && !quiet && <Sheet title={x.cheer(w.trophies.length)} onClose={() => setParty(false)}>
        <div className="party"><Trophy level={top.level} mark={mark(top.id, top.need)} won shine size={128} /><h3>{trophyName(top.id, top.level, top.need)}</h3><p className="soft">{x.metals[top.level]}{top.next ? ` · ${x.after(trophyName(top.id, top.level + 1, top.next))}` : ''}</p>
          {rest.length > 0 && <ul>{rest.map((a) => <li key={a.id + a.level}><Trophy level={a.level} mark={mark(a.id, a.need)} won size={48} /><small>{trophyName(a.id, a.level, a.need)}</small></li>)}</ul>}</div>
        <button className="primary" onClick={() => setParty(false)}>{x.see}</button>
      </Sheet>}
    </>
  );
}
