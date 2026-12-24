import { locale } from '../i18n';
import { firstDay, weekStart } from '../lib/stats';
/** The seven days of this week. Heights are the metres really run. */
export function WeekBars({ days }: { days: number[] }) {
  const top = Math.max(...days, 1), s = new Date(weekStart(Date.now(), firstDay(locale)));
  return <span className="days" aria-hidden>{days.map((d, i) => { const day = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i); return <span key={i} className={`${d ? 'on' : ''} ${day.toDateString() === new Date().toDateString() ? 'today' : ''}`}><i style={{ height: d ? `${Math.max(16, (d / top) * 100)}%` : undefined }} />{day.toLocaleDateString(locale, { weekday: 'narrow' })}</span>; })}</span>;
}
