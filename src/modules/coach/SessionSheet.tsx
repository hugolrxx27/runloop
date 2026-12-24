import { useState } from 'react';
import { Effort } from '../../design/Effort';
import { Icon } from '../../design/icons';
import { Sheet } from '../../design/Sheet';
import { locale, t, unit } from '../../i18n';
import { change, dateOf, easyPace, iso, isDone, isHard, metresOf, moveTo, slots, steps, total, type Plan, type Session } from '../../lib/coach';
import type { StoredRun } from '../../lib/db';
import { duration, farLabel, first, pace as show } from '../../lib/format';

export const shortDay = (d: string) => first(dateOf(d).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }));
const min = (s: number) => (s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s / 60} min`);
export const EFFORT = { recovery: 0, walkrun: 1, easy: 1, long: 2, goal: 2, tempo: 3, intervals: 3 } as const;

export function SessionRow({ s, onOpen, state }: { s: Session; onOpen?: () => void; state?: string }) {
  const body = <><small>{shortDay(s.date)}</small><span><b>{t.coach.kinds[s.kind].name}</b><small>{duration(total(s))}{s.light ? ` · ${t.coach.plan.light}` : ''}{state ? ` · ${state}` : ''}</small></span><Effort level={EFFORT[s.kind]} />{onOpen && <Icon name="next" size={18} />}</>;
  return onOpen ? <button className="session-row" onClick={onOpen}>{body}</button> : <div className="session-row">{body}</div>;
}

interface Props { s: Session; plan: Plan; setPlan: (p: Plan) => void; runs: StoredRun[]; pace: number; onGo: (metres: number) => void; onOpenRun: (r: StoredRun) => void; onClose: () => void }
export function SessionSheet({ s, plan, setPlan, runs, pace, onGo, onOpenRun, onClose }: Props) {
  const [move, setMove] = useState(false), x = t.coach.session, k = t.coach.kinds[s.kind], today = iso(Date.now()), easy = easyPace(runs, Date.now(), pace), metres = metresOf(s, easy.pace);
  const run = runs.find((r) => r.id === s.run), done = isDone(s), free = move ? slots(plan, s, today) : [], all = steps(s);
  // Repeats read as one line: 6 × run, walk.
  const rows: [string, string][] = [[t.coach.phases.warm, min(s.warm)], [t.coach.phases[all[1].phase], `${s.n > 1 ? `${s.n} × ` : ''}${min(s.on)}`], ...(s.n > 1 ? [[t.coach.phases[all[2].phase], `${s.n - 1} × ${min(s.off)}`] as [string, string]] : []), [t.coach.phases.cool, min(s.cool)]];
  const put = (v: Partial<Session>) => { setPlan(change(plan, s.id, v)); onClose(); };
  if (move) return <Sheet title={x.moveTitle} onClose={() => setMove(false)}><p>{free.length ? (plan.alternate ? x.moveAll : x.moveText) : x.none}</p><div className="menu">{free.map((d) => <button key={d.date} onClick={() => { setPlan(moveTo(plan, s.id, d.date)); onClose(); }}><Icon name="next" /><span><b>{shortDay(d.date)}</b>{d.tight ? x.tight : ''}</span></button>)}</div></Sheet>;
  return (
    <Sheet title={k.name} onClose={onClose}>
      <p>{shortDay(s.date)}{s.light ? ` · ${t.coach.plan.light}` : ''}</p>
      <p className="aim">{k.aim}</p>
      <dl className="perf"><div><dt>{x.time}</dt><dd>{duration(total(s))}</dd></div><div><dt>{x.effort}</dt><dd className="word"><Effort level={EFFORT[s.kind]} />{x.efforts[EFFORT[s.kind]]}</dd></div><div><dt>{x.pace}</dt><dd>{isHard(s) || !easy.from ? <span className="word">{x.feelPace}</span> : <>{x.paceText(show(easy.pace * 0.97), show(easy.pace * 1.12))}<i>/{unit}</i></>}</dd></div></dl>
      <span className="phases" aria-hidden>{all.map((q, i) => <i key={i} className={q.phase} style={{ flexGrow: q.seconds }} />)}</span>
      <ul className="streets" aria-label={x.steps}>{rows.map(([a, b]) => <li key={a}>{a}<b>{b}</b></li>)}</ul>
      <p>{k.tip}</p>
      {run ? <button className="second" onClick={() => onOpenRun(run)}>{x.open}</button> : <>
        {!done && !s.skipped && s.date >= today && <button className="primary" onClick={() => onGo(metres)}>{x.go}</button>}
        {!done && !s.skipped && s.date >= today && <small className="center">{x.about(farLabel(Math.round(metres / 100) * 100))}</small>}
        <div className="links">
          {!done && !s.skipped && <button onClick={() => setMove(true)}><Icon name="swap" size={20} />{x.move}</button>}
          {!s.skipped && s.date <= today && <button onClick={() => put({ manual: !done })}><Icon name="flag" size={20} />{done ? x.undo : x.done}</button>}
          {!done && <button onClick={() => put({ skipped: !s.skipped })}><Icon name={s.skipped ? 'refresh' : 'close'} size={20} />{s.skipped ? x.restore : x.skip}</button>}
        </div></>}
    </Sheet>
  );
}
