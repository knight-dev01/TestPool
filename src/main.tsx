import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {ThemeEffects} from './components/ThemeEffects.tsx';
import {applyAppearance, applyTheme, watchSystemAppearance} from './lib/theme.ts';

applyTheme();
applyAppearance();
watchSystemAppearance();

// Service worker for browser notifications (no external push service).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <ThemeEffects />
  </>,
);
