import { useState } from 'react';
import { Icon } from '../../design/icons';
import { Sheet } from '../../design/Sheet';
import { locale, t } from '../../i18n';
import { between, dateOf, iso, isDone, nextOf, plus, postpone, progressOf, total, type Plan, type Session } from '../../lib/coach';
import { duration } from '../../lib/format';
import { firstDay, weekStart } from '../../lib/stats';
import { SessionRow } from './SessionSheet';

export function Programme({ plan, setPlan, onSession, onTalk }: { plan: Plan | null; setPlan: (p: Plan | null) => void; onSession: (s: Session) => void; onTalk: () => void }) {
  const today = iso(Date.now()), first = firstDay(locale), monday = (d: string) => iso(weekStart(dateOf(d).getTime() + 432e5, first));
  const [at, setAt] = useState(0), [ask, setAsk] = useState<'away' | 'stop' | null>(null), x = t.coach.plan;
  if (!plan?.sessions.length) return <div className="empty"><h2>{x.none}</h2><p>{x.noneText}</p><button className="primary" onClick={onTalk}>{x.talk}</button></div>;
  const start = monday(plan.sessions[0].date), stop = monday(plan.sessions.at(-1)!.date), weeks = between(start, stop) / 7 + 1, now = between(start, monday(today)) / 7, here = Math.min(weeks - 1, Math.max(0, now)), shown = Math.min(weeks - 1, Math.max(0, here + at));
  const from = plus(start, Math.round(shown) * 7), days = Array.from({ length: 7 }, (_, i) => plus(from, i)), { done, all } = progressOf(plan), next = nextOf(plan, today);
  const state = (s: Session) => (isDone(s) ? 'done' : s.skipped ? 'skipped' : s.date < today ? 'missed' : 'upcoming');
  return (
    <div className="programme">
      <h2>{t.coach.goals[plan.goal]}</h2>
      <span className="bar"><i style={{ width: `${(done / all) * 100}%` }} /></span>
      <small>{x.progress(done, all)}</small>
      {next ? <section><h3>{x.next1}</h3><SessionRow s={next} onOpen={() => onSession(next)} /></section> : <p className="good">{x.over}</p>}
      <nav className="weeknav"><button className="round" aria-label={x.prev} disabled={shown <= 0} onClick={() => setAt(shown - here - 1)}><Icon name="back" size={20} /></button><h3>{new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatRange(dateOf(days[0]), dateOf(days[6]))}</h3><button className="round" aria-label={x.next} disabled={shown >= weeks - 1} onClick={() => setAt(shown - here + 1)}><Icon name="next" size={20} /></button></nav>
      <ul className="calendar">{days.map((d) => { const s = plan.sessions.find((q) => q.date === d), k = s && state(s), label = <span className="d"><small>{dateOf(d).toLocaleDateString(locale, { weekday: 'short' })}</small><b>{dateOf(d).getDate()}</b></span>;
        return <li key={d} className={`${k ?? 'rest'} ${d === today ? 'today' : ''}`} aria-current={d === today ? 'date' : undefined}>{s ? <button onClick={() => onSession(s)}>{label}<i className="dot" /><span><strong>{t.coach.kinds[s.kind].name}</strong><small>{duration(total(s))} · {x[k!]}{s.light ? ` · ${x.light}` : ''}</small></span><Icon name="next" size={18} /></button> : <div>{label}<i className="dot" /><span><small>{x.rest}</small></span></div>}</li>; })}</ul>
      <div className="links"><button onClick={() => setAsk('away')}><Icon name="pause" size={20} />{x.away}</button><button onClick={() => setAsk('stop')}><Icon name="trash" size={20} />{x.stop}</button></div>
      {ask === 'away' && <Sheet title={x.away} onClose={() => setAsk(null)}><p>{x.awayText}</p>{[3, 7, 14].map((n) => <button key={n} className="second" onClick={() => { setPlan(postpone(plan, today, n)); setAsk(null); }}>{x.days(n)}</button>)}</Sheet>}
      {ask === 'stop' && <Sheet title={x.stop} onClose={() => setAsk(null)}><p>{x.stopAsk}</p><button className="danger" onClick={() => { setPlan(null); setAsk(null); }}>{x.stop}</button><button className="second" onClick={() => setAsk(null)}>{t.library.keep}</button></Sheet>}
    </div>
  );
}
