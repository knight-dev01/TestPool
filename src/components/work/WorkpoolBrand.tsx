/**
 * Workpool's own brand pieces, in the same "pool" family as TestPool's
 * bubbles: the logo (a ✓ above ripple rings), the loader (a ✓ buoy bobbing
 * among expanding ripples) and a thin emerald wave strip for brand moments.
 */
import {useEffect, useState} from 'react';

/** The Workpool mark: a tick floating on ripples. */
export function WorkpoolMark({className = 'h-8 w-8'}: {className?: string}) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} role="img" aria-label="Workpool logo">
      <rect width="32" height="32" rx="8" fill="#047857" />
      <ellipse cx="16" cy="23.5" rx="11.5" ry="3.6" fill="none" stroke="#6ee7b7" strokeWidth="1.6" opacity="0.55" />
      <ellipse cx="16" cy="23.5" rx="6.5" ry="2" fill="none" stroke="#a7f3d0" strokeWidth="1.6" />
      <path
        d="M10.2 13.2l3.8 3.8 7.8-7.8"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Logo + wordmark, sized like BrandLogo. */
export function WorkpoolLogo({size = 'sm', withName = false}: {size?: 'sm' | 'md' | 'lg'; withName?: boolean}) {
  const dims = size === 'lg' ? 'h-12 w-12' : size === 'md' ? 'h-9 w-9' : 'h-7 w-7';
  if (!withName) return <WorkpoolMark className={dims} />;
  return (
    <span className="inline-flex items-center gap-2">
      <WorkpoolMark className={dims} />
      <span className="font-display font-bold tracking-tight">Workpool</span>
    </span>
  );
}

/** The loader art: ripple rings spreading under a bobbing ✓ buoy. */
export function WorkpoolArt({animated = true, className = ''}: {animated?: boolean; className?: string}) {
  return (
    <div aria-hidden="true" className={`wp-pool shrink-0 ${animated ? '' : 'wp-still'} ${className}`}>
      <span className="wp-ring" />
      <span className="wp-ring wp-r2" />
      <span className="wp-ring wp-r3" />
      <span className="wp-buoy">
        <svg viewBox="0 0 16 16">
          <path d="M4 8.4l2.6 2.6 5.4-5.6" fill="none" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="wp-wave" />
    </div>
  );
}

const MESSAGES = [
  'Filing today’s tasks…',
  'Counting your points…',
  'Shuffling the leaderboard…',
  'Checking who’s on a streak…',
  'Filling the pool…',
];

/** Workpool page loader (the QA side keeps CuteLoader's bubbles). */
export function WorkpoolLoader({label, className = 'min-h-[260px]'}: {label?: string; className?: string}) {
  const [i, setI] = useState(() => Math.floor(Math.random() * MESSAGES.length));
  useEffect(() => {
    if (label) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % MESSAGES.length), 1600);
    return () => window.clearInterval(t);
  }, [label]);
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex w-full flex-col items-center justify-center gap-4 rounded-3xl border border-emerald-100 bg-white/70 spring-enter ${className}`}
    >
      <WorkpoolArt />
      <p className="text-sm font-semibold text-slate-600">{label || MESSAGES[i]}</p>
    </div>
  );
}

/** One thin emerald wave strip: at most one per screen, at brand moments. */
export function WorkpoolWave({className = ''}: {className?: string}) {
  return <div aria-hidden="true" className={`wp-wave-strip ${className}`} />;
}
