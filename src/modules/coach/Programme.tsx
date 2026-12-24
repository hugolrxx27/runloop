import { useState } from 'react';
import { Icon } from '../../design/icons';
import { Sheet } from '../../design/Sheet';
import { locale, t } from '../../i18n';
import { terms } from '../../lib/chat';
import { between, dateOf, iso, isDone, nextOf, plus, postpone, progressOf, total, type Plan, type Session } from '../../lib/coach';
import { duration, first as firstOf } from '../../lib/format';
import { firstDay, weekStart } from '../../lib/stats';
import { Effort } from '../../design/Effort';
import { Lap } from '../../design/Lap';
import { EFFORT, shortDay } from './SessionSheet';

const firstCap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function Programme({ plan, setPlan, onSession, onTalk }: { plan: Plan | null; setPlan: (p: Plan | null) => void; onSession: (s: Session) => void; onTalk: () => void }) {
  const today = iso(Date.now()), first = firstDay(locale), monday = (d: string) => iso(weekStart(dateOf(d).getTime() + 432e5, first));
  const [at, setAt] = useState(0), [ask, setAsk] = useState<'away' | 'stop' | null>(null), x = t.coach.plan;
  if (!plan?.sessions.length) return <div className="empty"><Lap /><h2>{x.none}</h2><p>{x.noneText}</p><button className="primary" onClick={onTalk}>{x.talk}</button></div>;
  const start = monday(plan.sessions[0].date), stop = monday(plan.sessions.at(-1)!.date), weeks = between(start, stop) / 7 + 1, now = between(start, monday(today)) / 7, here = Math.min(weeks - 1, Math.max(0, now)), shown = Math.min(weeks - 1, Math.max(0, here + at));
  const from = plus(start, Math.round(shown) * 7), days = Array.from({ length: 7 }, (_, i) => plus(from, i)), { done, all, weeks: span } = progressOf(plan), next = nextOf(plan, today);
  const of = (d: string) => plan.sessions.find((q) => q.date === d), week = days.map(of).filter((s): s is Session => !!s);
  const state = (s: Session) => ((isDone(s) ? 'done' : s.skipped ? 'skipped' : s.date < today ? 'missed' : 'upcoming')) as 'done' | 'skipped' | 'missed' | 'upcoming';
  return (
    <div className="programme">
      <section className="card hero aim-card"><small>{x.week((next?.week ?? span - 1) + 1, span)}</small><h2>{t.coach.goals[plan.goal]}</h2>{(plan.alternate || plan.perWeek || plan.off) && <small>{firstCap(terms({ alternate: plan.alternate, perWeek: plan.perWeek, off: plan.off }).join(' ; '))}</small>}<span className="bar"><i style={{ width: `${(done / all) * 100}%` }} /></span><small>{x.progress(done, all)}</small></section>
      {next ? <button className="card tile" onClick={() => onSession(next)}><i className="badge"><Icon name="shoe" /></i><span><small>{x.next1}</small><b>{t.coach.kinds[next.kind].name}</b><small className="fig">{next.date === today ? x.today : shortDay(next.date)} · {duration(total(next))}{next.light ? ` · ${x.light}` : ''}</small></span><Effort level={EFFORT[next.kind]} /><Icon name="next" size={18} /></button> : <p className="good">{x.over}</p>}
      <nav className="weeknav" aria-label={x.calendar}><button className="round" aria-label={x.prev} disabled={shown <= 0} onClick={() => setAt(shown - here - 1)}><Icon name="back" size={20} /></button><h3>{firstOf(new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatRange(dateOf(days[0]), dateOf(days[6])))}</h3><button className="round" aria-label={x.next} disabled={shown >= weeks - 1} onClick={() => setAt(shown - here + 1)}><Icon name="next" size={20} /></button></nav>
      <ul className="card strip" key={from}>{days.map((d) => { const s = of(d), k = s && state(s), body = <><small>{dateOf(d).toLocaleDateString(locale, { weekday: 'narrow' })}</small><b>{dateOf(d).getDate()}</b><i className="dot" /></>, words = `${shortDay(d)} : ${s ? `${t.coach.kinds[s.kind].name}, ${x[k!]}` : x.rest}`;
        return <li key={d} className={`${k ?? 'rest'} ${d === today ? 'today' : ''}`} aria-current={d === today ? 'date' : undefined}>{s ? <button aria-label={words} onClick={() => onSession(s)}>{body}</button> : <div><span className="sr">{words}</span>{body}</div>}</li>; })}</ul>
      {week.length ? <ul className="card calendar" key={`l${from}`}>{week.map((s) => { const k = state(s); return <li key={s.id} className={k}><button onClick={() => onSession(s)}><span className="d"><small>{dateOf(s.date).toLocaleDateString(locale, { weekday: 'short' })}</small><b>{dateOf(s.date).getDate()}</b></span><span><strong>{t.coach.kinds[s.kind].name}</strong><small className={k === 'done' ? 'good' : ''}>{duration(total(s))} · {x[k]}{s.light ? ` · ${x.light}` : ''}</small></span><Effort level={EFFORT[s.kind]} /><Icon name="next" size={18} /></button></li>; })}</ul> : <p className="soft center">{x.free}</p>}
      <div className="links"><button onClick={() => setAsk('away')}><Icon name="pause" size={20} />{x.away}</button><button onClick={() => setAsk('stop')}><Icon name="trash" size={20} />{x.stop}</button></div>
      {ask === 'away' && <Sheet title={x.away} onClose={() => setAsk(null)}><p>{x.awayText}</p>{[3, 7, 14].map((n) => <button key={n} className="second" onClick={() => { setPlan(postpone(plan, today, n)); setAsk(null); }}>{x.days(n)}</button>)}</Sheet>}
      {ask === 'stop' && <Sheet title={x.stop} onClose={() => setAsk(null)}><p>{x.stopAsk}</p><button className="danger" onClick={() => { setPlan(null); setAsk(null); }}>{x.stop}</button><button className="second" onClick={() => setAsk(null)}>{t.library.keep}</button></Sheet>}
    </div>
  );
}
