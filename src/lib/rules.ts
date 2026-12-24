/**
 * What the runner asks of their plan, read from their own words by fixed rules, with or without the AI.
 * A request found here always reaches the generator (coach.ts): a model may miss it, or say "noted" and drop it.
 */
import { t } from '../i18n';

export interface Asked { alternate?: boolean; perWeek?: number; off?: number[]; days?: number[]; soft?: boolean; max?: number }
export const EVERY = [0, 1, 2, 3, 4, 5, 6];
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();

/** Whole words only: "merci" is not Wednesday, and "mon" is Monday in English alone. */
const DAYS = { fr: ['dim(?:anche)?', 'lun(?:di)?', 'mar(?:di)?', 'mer(?:credi)?', 'jeu(?:di)?', 'ven(?:dredi)?', 'sam(?:edi)?'], en: ['sun(?:day)?', 'mon(?:day)?', 'tue(?:s|sday)?', 'wed(?:nesday)?', 'thu(?:rs|rsday)?', 'fri(?:day)?', 'sat(?:urday)?'] };
const words = () => DAYS[t.code === 'en' ? 'en' : 'fr'];
const named = (s: string) => { const d = words().flatMap((w, i) => (new RegExp(`(^|[^a-z])${w}s?(?![a-z])`).test(s) ? [i] : [])); return /week-?end/.test(s) ? [...new Set([...d, 0, 6])].sort() : d.sort(); };
/** "pas le lundi", "sauf mardi et jeudi": a standing refusal, not one date and not a missed outing. */
function refused(): RegExp {
  const one = `(?:(?:${words().join('|')})s?(?![a-z])|week-?ends?)`, list = `${one}(?:(?: ?, ?| et | ni | ou | and | or | nor )(?:le |les |on )?${one})*(?! ?(?:\\d|prochain|dernier|last|next))`;
  return t.code === 'en' ? new RegExp(`(?:(?:not|never|can t|cannot|don t|unavailable|no running)(?: [a-z]+){0,3}? on|except(?: on)?|never(?: on)?|unavailable(?: on)?) ${list}`, 'g')
    : new RegExp(`(?:(?:pas(?! pu)|jamais|indispo[a-z]*)(?: [a-z]+){0,3}? (?:le|les)|(?:sauf|excepte|hors)(?: le| les)?|indispo[a-z]*) ${list}`, 'g');
}
/** Days the runner can run, refused ones left aside. */
export function daysIn(text: string): number[] | undefined {
  const s = norm(text).replace(refused(), ' ');
  if (/(^|[^a-z])(tous les jours|every day|n importe|any day)/.test(s)) return EVERY;
  const d = named(s); return d.length ? d : undefined;
}
const NUM: Record<string, number> = { un: 1, une: 1, one: 1, once: 1, deux: 2, two: 2, twice: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7 };
const N = '(\\d|une?|deux|trois|quatre|cinq|six|sept|one|two|three|four|five|seven)';
const RUN = '(?:cour[a-z]*|run[a-z]*|entrain[a-z]*|seances?|sorties?|sessions?|training)', REST = '(?:repos[a-z]*|rest(?:ing)?|off|pause)';
const ALTERNATE = new RegExp([
  '(?:un|1) jour sur (?:deux|2)', '(?:tous|toutes) les (?:deux|2) jours', 'every (?:other|second|2|two) days?', 'alternate days', 'alterne[a-z]*', 'alternat[a-z]*', '(?:one|1) day on,? (?:and )?(?:one|1) (?:day )?off',
  `(?:jours?|journees?)(?: [a-z]+){0,3} ${RUN}[ ,;:/+-]*(?:(?:et|puis|and|then|ensuite)? ?(?:un |une |1 |one |a )?(?:autre )?(?:jours?|journees?|day)(?: [a-z]+){0,4} ${REST}|(?:et|puis|and|then)? ?(?:un |1 |one |a )?(?:jours?|journees?|day)(?: of)? ${REST})`,
  `(?:jours?|journees?)(?: [a-z]+){0,4} ${REST}[ ,;:/+-]*(?:et |puis )?(?:une? |1 )(?:jours?|journees?)(?: [a-z]+){0,3} ${RUN}`,
  `(?:one |a |1 )day(?: [a-z]+){0,2} ${RUN},? ?(?:and |then )?(?:one |a |1 )?(?:day)?(?: [a-z]+){0,2} ${REST}`,
  `(?:jour|journee|day)(?: [a-z]+){0,2} ${REST}(?: [a-z]+)? (?:entre|between) (?:chaque|deux|toutes|mes|les|each|every|my|all)`,
  'rest days? between',
  `${REST}(?: [a-z]+){0,3} (?:le lendemain|apres|after|the day after) (?:de |d )?(?:chaque|toutes|mes|une|each|every|my)`, `(?:apres|after) (?:chaque|each|every) ${RUN},?(?: [a-z]+){0,6} ${REST}`,
  '(?:jamais|pas|sans|never|not|no|don t)(?: [a-z]+){0,3} (?:deux|2|two) (?:jours|days) (?:de suite|d affilee|consecutifs|in a row|back to back)',
].map((x) => `(?:${x})`).join('|'));
/** Too many sessions, without saying how many would do. */
export const tooMany = (text: string) => { const s = norm(text); return /(trop|too (many|much)|moins de|fewer|less) ?(de |d )?[a-z ]{0,20}(seance|sortie|entrainement|session|workout|run)/.test(s) || /(seance|sortie|entrainement|session|workout|run)[a-z ]{0,24}(trop|too (many|much))/.test(s); };
/** A plain question: it calls for an answer, not for a new plan. */
export const asking = (text: string) => { const s = norm(text); return /\?/.test(text) && !DEMAND.test(s) && !/(programme|plan|seance|session|semaine|week)/.test(s); };
const DEMAND = /(veux|voudrais|aimerais|souhaite|il (me )?faut|faudrait|prefere|peux[ -]tu|pourrais|mets|fais|change|modifi|refais|adapte|corrige|want|would like|need|can you|could you|please|prefer|switch|make)/;
const HABIT = /(je (cours|courais|fais) |i (run|ran) |actuellement|currently|deja|already|en ce moment|d habitude|usually)/;

/** Standing requests in one message. Keys absent from the answer were not mentioned. */
export function askedIn(text: string): Asked | null {
  const s = norm(text), out: Asked = {}, instead = /(plutot|finalement|instead|rather)/.test(s);
  if (/\?/.test(text) && !DEMAND.test(s)) return null; // asking about a rhythm is not choosing it
  const alt = s.match(ALTERNATE), before = alt ? s.slice(0, alt.index) : '';
  if (alt) out.alternate = !/(^|[ ,])(pas|plus|sans|arreter?|not|no|no longer|without|stop)( d| de| l| the| to| courir| running)?( [a-z]+)? ?$/.test(before);
  if (instead && /(mes|my)( usual)? (jours|days)/.test(s)) out.alternate = false;
  const n = s.match(new RegExp(`${N} ?(?:x|fois|times?|seances?|sorties?|courses?|entrainements?|jours?|runs?|sessions?|outings?|days?|workouts?)(?: [a-z]+){0,3}? ?(?:par|/|la|a|per|each|every|chaque) ?(?:semaines?|weeks?)`)) ?? s.match(/(once|twice) (?:a|per) week/);
  if (n && (DEMAND.test(s) || !HABIT.test(s))) { const v = NUM[n[1]] ?? Number(n[1]); if (v >= 1 && v <= 7) out.perWeek = v; }
  const off = [...s.matchAll(refused())].flatMap((m) => named(m[0]));
  if (off.length) { out.off = [...new Set(off)].sort(); const d = daysIn(text); if (d) out.days = d; }
  if (/(pas|sans|jamais|plus|aucun|no|without|never|not?) (de |d |any |more )?(fractionn|interval|vitesse|speed ?work|seances? (dures?|intenses?)|hard sessions?)/.test(s) || /((prefere|veux|que|uniquement|seulement|only|prefer|want)[a-z ]{0,24}(tranquille|douce|facile|cool|calme|gentle|easy))/.test(s)) out.soft = true;
  const m = s.match(/(?:max(?:imum|i)?|pas plus (?:de |d )?|moins de |no more than|at most|under|up to|jusqu a)[a-z ]{0,8}?(\d+) ?(h|min)[a-z]* ?(\d{2})?/) ?? s.match(/(\d+) ?(h|min)[a-z]* ?(\d{2})? ?(?:max|au plus|at most|or less|ou moins|grand maximum)/);
  if (m) { const v = m[2] === 'h' ? Number(m[1]) * 60 + Number(m[3] ?? 0) : Number(m[1]); if (v >= 10 && v <= 300) out.max = Math.max(20, v); }
  // "Plutôt ..." settles a contradiction: the last word replaces what stood against it.
  if (instead && out.alternate) { out.days = EVERY; out.off = []; out.perWeek = undefined; } else if (instead && out.perWeek) out.alternate = false;
  return Object.keys(out).length ? out : null;
}
