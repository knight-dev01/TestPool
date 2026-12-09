import {useEffect, useState} from 'react';

/**
 * Themes. Each theme is a class on <html> (styles in index.css) plus optional
 * effects (e.g. snow). To add one: add an entry here and a `.theme-<id>` block
 * in index.css. A `season` makes "Auto" pick it between those dates.
 */
export interface ThemeDef {
  id: string;
  label: string;
  emoji: string;
  /** Month/day window (inclusive, may wrap the new year) for Auto. */
  season?: {from: [number, number]; to: [number, number]};
  snow?: boolean;
}

export const THEMES: ThemeDef[] = [
  {id: 'classic', label: 'Classic', emoji: '⚪'},
  {
    id: 'christmas',
    label: 'Christmas',
    emoji: '🎄',
    season: {from: [12, 1], to: [1, 6]},
    snow: true,
  },
];

export type ThemeChoice = 'auto' | string;

const STORAGE_KEY = 'testpool:theme';
const EVENT = 'testpool:theme-change';

function inSeason(def: ThemeDef, now: Date): boolean {
  if (!def.season) return false;
  const md = (now.getMonth() + 1) * 100 + now.getDate();
  const from = def.season.from[0] * 100 + def.season.from[1];
  const to = def.season.to[0] * 100 + def.season.to[1];
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

export function resolveTheme(choice: ThemeChoice, now = new Date()): ThemeDef {
  if (choice !== 'auto') {
    const picked = THEMES.find((t) => t.id === choice);
    if (picked) return picked;
  }
  return THEMES.find((t) => inSeason(t, now)) ?? THEMES[0];
}

export function getThemeChoice(): ThemeChoice {
  try {
    return localStorage.getItem(STORAGE_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // ignore
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(EVENT));
}

export function applyTheme(choice: ThemeChoice = getThemeChoice()): ThemeDef {
  const theme = resolveTheme(choice);
  const root = document.documentElement;
  for (const t of THEMES) root.classList.remove(`theme-${t.id}`);
  root.classList.add(`theme-${theme.id}`);
  return theme;
}

/** Current choice + resolved theme; re-renders when it changes. */
export function useTheme(): {choice: ThemeChoice; theme: ThemeDef} {
  const [choice, setChoice] = useState<ThemeChoice>(getThemeChoice);
  useEffect(() => {
    const onChange = () => setChoice(getThemeChoice());
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return {choice, theme: resolveTheme(choice)};
}
