import { useState } from 'react';
import { setTheme, theme, type Theme } from '../../design/theme';
import { Icon } from '../../design/icons';
import { Logo } from '../../design/Logo';
import { Segmented } from '../../design/Segmented';
import { LANGS, setLang, setUnit, t, unit, type Lang, type Unit } from '../../i18n';
import { pace as show } from '../../lib/format';

export function Profile({ pace, setPace, onChange, onBack }: { pace: number; setPace: (v: number) => void; onChange: () => void; onBack: () => void }) {
  const [mute, setMute] = useState(!!localStorage.getItem('runloop.mute'));
  const [look, setLook] = useState(theme);
  return (
    <main className="screen profile">
      <header><button className="round" onClick={onBack} aria-label={t.back}><Icon name="back" /></button><h1>{t.profile.title}</h1></header>
      <section className="card"><h2>{t.profile.theme}</h2><Segmented<Theme> label={t.profile.theme} value={look} options={[['light', t.profile.light], ['dark', t.profile.dark], ['auto', t.profile.auto]]} onChange={(v) => { setLook(v); setTheme(v); }} /></section>
      <section className="card"><h2>{t.profile.language}</h2><Segmented label={t.profile.language} value={t.code as Lang} options={Object.values(LANGS).map((l) => [l.code as Lang, l.name])} onChange={(l) => { setLang(l); onChange(); }} /></section>
      <section className="card"><h2>{t.profile.units}</h2><Segmented<Unit> label={t.profile.units} value={unit} options={[['km', t.profile.km], ['mi', t.profile.mi]]} onChange={(u) => { setUnit(u); onChange(); }} /></section>
      <section className="card"><h2>{t.profile.voice}</h2><p>{t.profile.voiceText}</p><Segmented label={t.profile.voice} value={mute ? 'off' : 'on'} options={[['on', t.profile.on], ['off', t.profile.off]]} onChange={(v) => { setMute(v === 'off'); if (v === 'off') localStorage.setItem('runloop.mute', '1'); else localStorage.removeItem('runloop.mute'); }} /></section>
      <section className="card"><h2>{t.profile.pace}</h2><div className="stepper card"><button className="round" aria-label={t.result.faster} onClick={() => setPace(Math.max(180, pace - 15))}>−</button><p className="big">{show(pace)}<span>/{unit}</span></p><button className="round" aria-label={t.result.slower} onClick={() => setPace(Math.min(900, pace + 15))}>+</button></div></section>
      <section className="card"><h2>{t.profile.data}</h2><p>{t.profile.dataText}</p></section>
      <section className="card"><h2>{t.profile.map}</h2><p>{t.profile.mapText}</p></section>
      <footer><Logo /><small>{t.profile.version(__VERSION__)}</small></footer>
    </main>
  );
}
