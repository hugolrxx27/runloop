import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../design/icons';
import { Symbol } from '../../design/Logo';
import { Segmented } from '../../design/Segmented';
import { Sheet } from '../../design/Sheet';
import { t } from '../../i18n';
import { AI_URL, bring, guided, opText, planFor, recall, store, terms, think, type State, type Card, type Context, type Facts, type Field, type Message, type Reply } from '../../lib/chat';
import { adopt, apply, iso, nextOf, progressOf, rhythm, total, type Plan, type Session } from '../../lib/coach';
import type { StoredRun } from '../../lib/db';
import { day, duration, time } from '../../lib/format';
import { Programme } from './Programme';
import { SessionRow, shortDay } from './SessionSheet';

interface Props { plan: Plan | null; setPlan: (p: Plan | null) => void; runs: StoredRun[]; pace: number; onSession: (s: Session) => void; toast: (s: string) => void }
export function Coach({ plan, setPlan, runs, pace, onSession, toast }: Props) {
  const [tab, setTab] = useState<'chat' | 'plan'>('chat');
  return (
    <main className={`screen coach ${tab}`}>
      <header><span className="face"><Symbol /></span><h1>{t.coach.brand}</h1></header>
      <Segmented label={t.coach.view} value={tab} options={[['chat', t.coach.views.chat], ['plan', t.coach.views.plan]]} onChange={setTab} />
      {tab === 'chat' ? <Chat {...{ plan, setPlan, runs, pace, onSession, toast }} /> : <Programme {...{ plan, setPlan, onSession }} onTalk={() => setTab('chat')} />}
    </main>
  );
}

/** A proposal still waiting no longer fits what was asked since: it can no longer be accepted. */
const outdated = (list: Message[], yes: boolean) => (yes ? list.map((m) => (m.card?.type === 'plan' && !m.card.state ? { ...m, card: { ...m.card, state: 'old' as const } } : m)) : list);
const uid = () => crypto.randomUUID();
const said = (r: Reply): Message => ({ id: uid(), at: Date.now(), from: 'coach', text: r.text, ai: r.ai, card: r.card, chips: r.chips, ask: r.ask });
type Consent = 'yes' | 'no' | null;

function Chat({ plan, setPlan, runs, pace, onSession, toast }: Props) {
  const [facts, setFacts] = useState<Facts>(() => recall(store.messages(), store.facts()));
  const [list, setList] = useState<Message[]>(() => {
    const old = store.messages(), c: Context = { facts: recall(old, store.facts()), plan, runs, now: Date.now(), pace };
    const first = old.length ? old : [said({ text: t.coach.hello, ask: 'goal', chips: t.coach.chips.goal('km') })], more = bring(c, old);
    return more ? [...outdated(first, !!more.card), said(more)] : first;
  });
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [info, setInfo] = useState(false), [wipe, setWipe] = useState(false), [days, setDays] = useState<string[]>([]);
  const [consent, setConsent] = useState<Consent>(() => localStorage.getItem('runloop.ai') as Consent), [ask, setAsk] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null), alive = useRef(true), field = useRef<HTMLTextAreaElement>(null), live = useRef({ list, facts, plan, runs, pace });
  live.current = { list, facts, plan, runs, pace };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { store.keep(list, facts); const msg = [...(end.current?.parentElement?.querySelectorAll<HTMLElement>('.msg') ?? [])].at(-1), room = end.current?.parentElement?.clientHeight ?? 0;
    // A long proposal opens on its explanation, not on its button.
    if (msg && msg.offsetHeight > room) msg.scrollIntoView({ block: 'start' }); else end.current?.scrollIntoView({ block: 'end' }); }, [list, facts, busy]);
  useKeyboard();
  const ai = !!AI_URL && consent === 'yes', last = list.at(-1);

  const put = (more: Message[], f?: Facts) => { const next = [...outdated(live.current.list, more.some((m) => m.card?.type === 'plan') || !!f && ('alternate' in f || 'perWeek' in f || 'off' in f)), ...more], nf = f ? { ...live.current.facts, ...f } : live.current.facts; live.current = { ...live.current, list: next, facts: nf }; store.keep(next, nf); if (alive.current) { setList(next); setFacts(nf); } };
  const answer = async (words: string, use: boolean) => {
    const asked = [...live.current.list].reverse().find((m) => m.from === 'coach')?.ask as Field | undefined;
    put([{ id: uid(), at: Date.now(), from: 'me', text: words }]);
    const ctx = (): Context => ({ facts: live.current.facts, plan: live.current.plan, runs: live.current.runs, now: Date.now(), pace: live.current.pace });
    let lead = '';
    if (use) {
      setBusy(true);
      try { const r = await think(live.current.list, ctx()); put([said(r)], r.facts); setBusy(false); return; } catch (e) { lead = (e as Error).message === 'busy' ? t.coach.mode.busy : t.coach.mode.failed; }
      setBusy(false);
    }
    const r = guided(words, ctx(), asked);
    put([said({ ...r, text: lead ? `${lead}\n\n${r.text}` : r.text })], r.facts);
  };
  const send = (raw: string) => {
    const words = raw.trim().slice(0, 600);
    if (!words || busy) return;
    setText(''); setDays([]);
    if (AI_URL && consent === null) { setAsk(words); return; }
    answer(words, ai);
  };
  const agree = (v: 'yes' | 'no') => { localStorage.setItem('runloop.ai', v); setConsent(v); setInfo(false); if (ask) { const w = ask; setAsk(null); answer(w, v === 'yes'); } };
  const settle = (m: Message, state: 'yes' | 'no') => {
    const c = m.card!; if (c.type === 'session') return;
    if (state === 'yes') {
      const now = Date.now(), p = live.current.plan;
      if (c.type === 'plan') setPlan(adopt(p, planFor(c.wishes, { runs, now, pace, plan: p, facts: live.current.facts })));
      else if (p) setPlan(apply(p, c.op, now));
      toast(c.type === 'plan' ? t.coach.card.added : t.coach.card.applied);
    } else if (c.type === 'change' && c.op.type === 'advice' && live.current.plan) setPlan({ ...live.current.plan, dismissed: [...live.current.plan.dismissed, c.op.advice.key] });
    const next = live.current.list.map((x) => (x.id === m.id ? { ...x, card: { ...c, state } as Card } : x)); live.current.list = next; setList(next);
  };
  const reset = () => { const first = said({ text: t.coach.hello, ask: 'goal', chips: t.coach.chips.goal('km') }); live.current = { ...live.current, list: [first], facts: {} }; setList([first]); setFacts({}); setWipe(false); setInfo(false); };
  const many = last?.ask === 'days' && !last.ai, mode = t.coach.mode, up = nextOf(plan, iso(Date.now()));

  return (
    <>
      <button className="mode" onClick={() => setInfo(true)}><i className={ai ? 'led on' : 'led'} />{ai ? mode.ai : AI_URL && consent !== 'no' ? mode.use : AI_URL ? mode.off : mode.guided}<Icon name="next" size={14} /></button>
      {up && <button className="up-next" onClick={() => onSession(up)}><Icon name="shoe" size={20} /><span><b>{up.date === iso(Date.now()) ? t.coach.plan.today : shortDay(up.date)}</b> · {t.coach.kinds[up.kind].name} · {duration(total(up))}</span><Icon name="next" size={16} /></button>}
      <div className="talk" role="log" aria-live="polite" tabIndex={0} aria-label={t.coach.views.chat}>
        {list.map((m, i) => (
          <div key={m.id} className={`msg ${m.from === 'me' ? 'mine' : 'theirs'}`}>
            {(i === 0 || iso(m.at) !== iso(list[i - 1].at)) && <small className="date">{day(m.at)}</small>}
            {m.from === 'coach' && AI_URL && !m.ai && consent === 'yes' && i > 0 && <small>{mode.tag}</small>}
            <Words text={m.text} label={time(m.at)} />
            {m.card?.type === 'plan' && <PlanCard wishes={m.card} state={m.card.state} {...{ runs, pace, facts, plan }} at={m.at} onPick={(s) => settle(m, s)} />}
            {m.card?.type === 'change' && plan && <div className="offer">{!m.card.state && <p>{opText(plan, m.card.op)}</p>}{m.card.state ? <small className={m.card.state === 'yes' ? 'good' : ''}>{m.card.state === 'yes' ? t.coach.card.applied : t.coach.card.refused}</small> : <div className="duo"><button className="second go" onClick={() => settle(m, 'yes')}>{t.coach.card.change}</button><button className="second" onClick={() => settle(m, 'no')}>{t.coach.card.refuse}</button></div>}</div>}
            {m.card?.type === 'session' && <Linked plan={plan} id={m.card.id} onOpen={onSession} />}
          </div>
        ))}
        {busy && <div className="msg theirs"><p className="words dots" role="status"><i /><i /><i /><small>{t.coach.thinking}</small></p></div>}
        {!busy && last?.from === 'coach' && !!last.chips?.length && <div className="hints">
          {last.chips.map((c) => <button key={c} aria-pressed={many ? days.includes(c) : undefined} onClick={() => (many ? setDays((d) => (d.includes(c) ? d.filter((x) => x !== c) : [...d, c])) : send(c))}>{c}</button>)}
          {many && days.length > 0 && <button className="ok" onClick={() => send(last.chips!.filter((c) => days.includes(c)).join(', '))}>{t.coach.confirm}</button>}
        </div>}
        <div ref={end} className="end-pad" />
      </div>
      <form className="writer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea ref={field} rows={1} value={text} maxLength={600} placeholder={t.coach.write} aria-label={t.coach.write} enterKeyHint="send" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
        <button className="round" disabled={!text.trim() || busy} aria-label={t.coach.send}><Icon name="up" /></button>
      </form>
      {ask !== null && <Sheet title={t.coach.consent.title} onClose={() => { setText(ask); setAsk(null); }}><ConsentText /><button className="primary" onClick={() => agree('yes')}>{t.coach.consent.yes}</button><button className="second" onClick={() => agree('no')}>{t.coach.consent.no}</button></Sheet>}
      {info && <Sheet title={t.coach.info} onClose={() => setInfo(false)}>
        {!AI_URL ? <p>{mode.guidedText}</p> : ai ? <p>{mode.aiText}</p> : <ConsentText />}
        {AI_URL && (ai ? <button className="second" onClick={() => agree('no')}>{mode.stop}</button> : <button className="primary" onClick={() => agree('yes')}>{t.coach.consent.yes}</button>)}
        {wipe ? <><p>{t.coach.clearAsk}</p><button className="danger" onClick={reset}>{t.coach.clear}</button></> : <button className="second" onClick={() => setWipe(true)}>{t.coach.clear}</button>}
      </Sheet>}
    </>
  );
}
const ConsentText = () => <><p>{t.coach.consent.text}</p><ul className="points">{t.coach.consent.list.map((x) => <li key={x}>{x}</li>)}</ul><p>{t.coach.consent.never}</p><p>{t.coach.mode.aiText}</p></>;

/** Plain paragraphs, lists and bold: the only shapes an answer may take. Never raw HTML. */
function Words({ text, label }: { text: string; label: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <strong key={i}>{x}</strong> : x));
  return <div className="words" title={label}>{text.replace(/^#+\s*/gm, '').split(/\n{2,}/).map((b, i) => { const l = b.split('\n').filter((x) => x.trim()); return l.length > 0 && l.every((x) => /^\s*([-*•]|\d+[.)])\s/.test(x)) ? <ul key={i}>{l.map((x, j) => <li key={j}>{bold(x.replace(/^\s*([-*•]|\d+[.)])\s/, ''))}</li>)}</ul> : <p key={i}>{bold(l.join('\n'))}</p>; })}</div>;
}
function Linked({ plan, id, onOpen }: { plan: Plan | null; id: string; onOpen: (s: Session) => void }) {
  const s = plan?.sessions.find((x) => x.id === id);
  return s ? <div className="offer"><SessionRow s={s} onOpen={() => onOpen(s)} /></div> : null;
}
function PlanCard({ wishes: { wishes }, state, runs, pace, facts, plan, at, onPick }: { wishes: Extract<Card, { type: 'plan' }>; state?: State; runs: StoredRun[]; pace: number; facts: Facts; plan: Plan | null; at: number; onPick: (s: 'yes' | 'no') => void }) {
  const p = planFor(wishes, { runs, now: state ? at : Date.now(), pace, plan, facts }), { weeks } = progressOf(p), first = p.sessions.filter((s) => s.week === 0), shown = first.length ? first : p.sessions.slice(0, 3);
  if (state) return <div className="offer"><small className={state === 'yes' ? 'good' : ''}>{state === 'yes' ? t.coach.card.added : state === 'old' ? t.coach.card.replaced : t.coach.card.refused}</small></div>;
  const kept = terms({ alternate: p.alternate, perWeek: p.perWeek, off: p.off });
  return (
    <div className="offer plan-card">
      <h2>{t.coach.goals[p.goal]}</h2>
      <p>{t.coach.card.weeks(weeks)} · {t.coach.card.perWeek(...rhythm(p))} · {t.coach.card.upTo(day(nextEnd(p)).replace(/ /g, '\u00a0'))}</p>
      {(p.alternate || p.off) && <p className="kept"><Icon name="flag" size={16} />{kept.join(' ; ')}</p>}
      <h3>{t.coach.card.first}</h3>
      {shown.map((s) => <SessionRow key={s.id} s={s} />)}
      <button className="primary" onClick={() => onPick('yes')}>{plan ? t.coach.card.replace : t.coach.card.add}</button>
      {plan && <small>{t.coach.card.keeps}</small>}
      <button className="quiet" onClick={() => onPick('no')}>{t.coach.card.refuse}</button>
    </div>
  );
}
const nextEnd = (p: Plan) => { const [y, m, d] = p.sessions.at(-1)!.date.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };

/** iOS slides its keyboard over the page: the writing bar follows the visible area. */
function useKeyboard() {
  useEffect(() => {
    const v = window.visualViewport, root = document.documentElement; if (!v) return;
    const fit = () => { const k = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)); root.style.setProperty('--keys', `${k > 80 ? k : 0}px`); root.toggleAttribute('data-keys', k > 80); };
    v.addEventListener('resize', fit); v.addEventListener('scroll', fit); fit();
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); root.style.removeProperty('--keys'); root.removeAttribute('data-keys'); };
  }, []);
}
