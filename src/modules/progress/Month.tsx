import { useMemo, useState } from 'react';
import { Icon } from '../../design/icons';
import { locale, t, unit } from '../../i18n';
import type { StoredRun } from '../../lib/db';
import { far, km } from '../../lib/format';
import { firstDay, monthOf, weeksOf } from '../../lib/stats';

/** The month as it was really run: one disc per outing day, fuller for a longer day. */
export function Month({ runs, onOpen }: { runs: StoredRun[]; onOpen: (r: StoredRun) => void }) {
  const [back, setBack] = useState(0), now = Date.now(), first = firstDay(locale), x = t.month;
  const m = useMemo(() => monthOf(runs, now, back, first), [runs, back, first]), top = Math.max(1, ...m.days.map((d) => d.metres));
  const oldest = Math.min(now, ...runs.map((r) => r.at)), a = new Date(oldest), b = new Date(now), far0 = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, first + i).toLocaleDateString(locale, { weekday: 'narrow' }));
  const weeks = weeksOf(runs, now, first), active = weeks.filter((w) => w.metres > 0).length;
  return (
    <section>
      <h2>{x.title}</h2>
      <div className="card month">
        <nav className="weeknav" aria-label={x.title}><button className="round" aria-label={x.prev} disabled={back >= far0} onClick={() => setBack(back + 1)}><Icon name="back" size={20} /></button><h3 aria-live="polite">{new Date(m.from).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h3><button className="round" aria-label={x.next} disabled={!back} onClick={() => setBack(back - 1)}><Icon name="next" size={20} /></button></nav>
        <p className="sum"><span><b>{km(m.metres, 1)}</b>{unit}</span><span><b>{m.count}</b>{t.progress.count(m.count)}</span></p>
        <div className="grid" key={back}>
          {names.map((n, i) => <small key={i} aria-hidden>{n}</small>)}
          {Array.from({ length: m.lead }, (_, i) => <span key={`l${i}`} />)}
          {m.days.map((d, i) => { const on = new Date(d.at).toDateString() === new Date(now).toDateString() ? 'today' : '', label = `${new Date(d.at).toLocaleDateString(locale, { day: 'numeric', month: 'long' })} : ${far(d.metres, 1)}`;
            return d.runs.length ? <button key={d.at} className={`ran ${on}`} aria-label={label} onClick={() => onOpen(d.runs[0])}><i style={{ scale: `${0.7 + 0.3 * Math.sqrt(d.metres / top)}` }} /><span>{i + 1}</span></button> : <span key={d.at} className={on}>{i + 1}</span>; })}
        </div>
        <div className="steady"><span><strong>{x.steady}</strong><small>{x.weeks(active, weeks.length)}</small></span><span className="beads" aria-hidden>{weeks.map((w) => <i key={w.from} className={w.metres ? 'on' : ''} />)}</span></div>
      </div>
    </section>
  );
}
