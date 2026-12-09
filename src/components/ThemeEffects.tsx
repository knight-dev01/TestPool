import {useEffect, useRef, useState} from 'react';
import {Palette} from 'lucide-react';
import {THEMES, setThemeChoice, useTheme} from '../lib/theme.ts';

/** Light snowfall for festive themes. Off for reduced-motion users. */
function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const count = w < 640 ? 28 : 55;
    const flakes = Array.from({length: count}, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1 + Math.random() * 2.4,
      s: 0.3 + Math.random() * 0.7,
      d: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      for (const f of flakes) {
        f.y += f.s;
        f.d += 0.01;
        f.x += Math.sin(f.d) * 0.4;
        if (f.y > h + 5) {
          f.y = -5;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-[1]"
    />
  );
}

/** Mount once at the app root. */
export function ThemeEffects() {
  const {theme} = useTheme();
  return theme.snow ? <Snow /> : null;
}

/** Small header control to pick a theme. */
export function ThemeSwitcher() {
  const {choice, theme} = useTheme();
  const [open, setOpen] = useState(false);
  const options = [{id: 'auto', label: 'Auto (seasonal)', emoji: '✨'}, ...THEMES];
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Theme"
        aria-expanded={open}
        className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer text-base"
        title={`Theme: ${theme.label}`}
      >
        {theme.id === 'classic' ? <Palette className="w-4 h-4 text-slate-700" /> : theme.emoji}
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close theme menu"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <ul className="absolute right-0 mt-2 z-50 w-48 bg-white border border-slate-200 rounded-xl shadow-lg p-1">
            {options.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    setThemeChoice(o.id);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm inline-flex items-center gap-2 cursor-pointer hover:bg-slate-50 ${
                    choice === o.id ? 'font-bold text-slate-900' : 'text-slate-700'
                  }`}
                >
                  <span>{o.emoji}</span>
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
