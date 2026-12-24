import { useState } from 'react';
import { lastFix, type Fix, type useGps } from '../lib/gps';
import { kmLabel, parseKm } from '../lib/format';
import { Icon } from './icons';

export const MIN_KM = 1, MAX_KM = 30;
const PRESETS = [2, 3, 5, 7, 10, 15];
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const LOOP = 'M150 122C96 122 52 118 38 88 22 54 58 22 104 26c28 2 40 18 66 14 34-5 66-24 90 0 26 26 12 70-22 78-26 6-54 4-88 4z';

interface Props {
  gps: ReturnType<typeof useGps>;
  km: number; setKm: (v: number) => void;
  onGenerate: (from?: Fix) => void;
}
export function Home({ gps, km, setKm, onGenerate }: Props) {
  const [text, setText] = useState(PRESETS.includes(km) ? '' : kmLabel(km * 1000));
  const [hint, setHint] = useState(isIos && !standalone && !localStorage.getItem('runloop.hint'));
  const typed = text ? parseKm(text) : null;
  const bad = text !== '' && (typed === null || typed < MIN_KM || typed > MAX_KM);
  const { status, fix, refresh } = gps;
  const last = status !== 'ok' && status !== 'searching' ? lastFix() : null;
  const rough = status === 'ok' && fix && fix.accuracy > 100;

  const gpsText = {
    searching: ['Recherche de ta position…', 'Autorise la localisation si l’iPhone te le demande.'],
    ok: rough ? ['Position approximative', `Précision de ${Math.round(fix.accuracy)} m. Active « Position exacte » dans Réglages.`] : ['Position détectée', fix ? `Précise à ${Math.round(fix.accuracy)} m` : ''],
    denied: ['Localisation non autorisée', standalone ? 'Réglages › Confidentialité et sécurité › Service de localisation › Sites Safari : « Lorsque l’app est active ».' : 'Réglages › Apps › Safari › Position : « Autoriser », puis actualise.'],
    unavailable: ['Position introuvable', 'Va près d’une fenêtre ou dehors, puis actualise.'],
    insecure: ['Connexion non sécurisée', 'Le GPS ne fonctionne que sur une adresse en https://.'],
  }[status];

  return (
    <main className="screen home">
      <header>
        <h1>RUNLOOP</h1>
        <p>Ton prochain parcours commence ici.</p>
      </header>

      <section className={`card gps ${rough ? 'rough' : status}`} aria-live="polite">
        <span className="led" />
        <div><strong>{gpsText[0]}</strong><small>{gpsText[1]}</small></div>
        <button className="round" onClick={() => refresh().catch(() => {})} disabled={status === 'searching'} aria-label="Actualiser ma position"><span className={status === 'searching' ? 'spin' : ''}><Icon name="refresh" /></span></button>
        {last && <button className="link" onClick={() => onGenerate(last)}>Partir de ma dernière position connue</button>}
      </section>

      <section className="pick">
        <h2>Quelle distance veux-tu courir ?</h2>
        <div className="hero" aria-hidden>
          <svg viewBox="0 0 300 148"><path className="track" d={LOOP} /><path className="lap" pathLength="100" d={LOOP} /></svg>
          <p><b>{bad ? '–' : kmLabel(km * 1000)}</b><span>km</span></p>
        </div>
        <div className="chips" role="radiogroup" aria-label="Distances">
          {PRESETS.map((p) => <button key={p} role="radio" aria-checked={!text && km === p} onClick={() => { setKm(p); setText(''); }}>{p}<span>km</span></button>)}
        </div>
        <label className={`custom ${text && !bad ? 'on' : ''}`}>
          <span>Autre distance</span>
          <input inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="4,5" value={text} maxLength={5}
            onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ''); setText(v); const n = parseKm(v); if (n !== null && n >= MIN_KM && n <= MAX_KM) setKm(n); else if (!v) setKm(5); }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <span>km</span>
        </label>
        {bad && <p className="err">Choisis entre {MIN_KM} et {MAX_KM} km.</p>}
      </section>

      {hint && (
        <aside className="card install">
          <Icon name="share" />
          <p><strong>Installe RUNLOOP</strong>Dans Safari, touche Partager, puis « Sur l’écran d’accueil ».</p>
          <button className="round" aria-label="Masquer ce conseil" onClick={() => { localStorage.setItem('runloop.hint', '1'); setHint(false); }}><Icon name="close" size={20} /></button>
        </aside>
      )}

      <div className="cta"><button className="primary" disabled={bad} onClick={() => onGenerate()}>Générer mon parcours</button></div>
    </main>
  );
}
