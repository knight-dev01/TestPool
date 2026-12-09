import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {ThemeEffects} from './components/ThemeEffects.tsx';
import {applyAppearance, applyTheme, watchSystemAppearance} from './lib/theme.ts';

applyTheme();
applyAppearance();
watchSystemAppearance();

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <ThemeEffects />
  </>,
);
