import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {ThemeEffects} from './components/ThemeEffects.tsx';
import {applyAppearance, applyTheme, watchSystemAppearance} from './lib/theme.ts';
// Offline mode: sends logs saved on this device when the connection is back.
import './lib/outboxSenders.ts';

applyTheme();
applyAppearance();
watchSystemAppearance();

// Service worker: offline mode (app files and last-seen data) and notifications.
// updateViaCache 'none' makes the browser always revalidate sw.js itself, and
// the explicit update() check picks up a new build without waiting a day.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', {updateViaCache: 'none'})
      .then((reg) => {
        void reg.update().catch(() => {});
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <ThemeEffects />
  </>,
);
