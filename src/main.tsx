import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800-italic.css';
import { App } from './App';
import './design/tokens.css';
import './design/style.css';
import { watchTheme } from './design/theme';
import { initPrefs } from './i18n';

initPrefs(); watchTheme();
createRoot(document.getElementById('root')!).render(<App />);

// Look for a new version at every opening. Left to itself the browser waits for a quiet moment, which the map on the home screen can postpone for a long time.
if (import.meta.env.PROD) navigator.serviceWorker?.ready.then((r) => r.update()).catch(() => { /* offline: next time */ });
