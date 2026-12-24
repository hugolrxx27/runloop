import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800-italic.css';
import { App } from './App';
import './design/tokens.css';
import './design/style.css';
import { initPrefs } from './i18n';

initPrefs();
createRoot(document.getElementById('root')!).render(<App />);
