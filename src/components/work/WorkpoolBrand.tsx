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

/** A sine-like water surface from x=-len to 112+len, filled down to the bottom. */
function wavePath(y: number, amp: number, len: number): string {
  const half = len / 2;
  const rest = Math.ceil((112 + 2 * len) / half) - 1;
  const tail = Array.from({length: rest}, () => `t${half} 0`).join(' ');
  return `M${-len} ${y} q${len / 4} ${-amp} ${half} 0 ${tail} V64 H${-len} Z`;
}

const BOWL = 'M0 0H112V8C112 40 88 64 56 64C24 64 0 40 0 8Z';

/**
 * The loader art: a little pool whose two water layers roll in opposite
 * directions, ripples spreading from two points that meet (and splash) beside
 * a bobbing ✓ buoy.
 */
export function WorkpoolArt({animated = true, className = ''}: {animated?: boolean; className?: string}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 112 64"
      className={`wp-pool shrink-0 ${animated ? '' : 'wp-still'} ${className}`}
    >
      <defs>
        <clipPath id="wp-bowl">
          <path d={BOWL} />
        </clipPath>
        <linearGradient id="wp-deep" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <g clipPath="url(#wp-bowl)">
        <path d={BOWL} className="wp-air" />
        <path d={wavePath(27, 2.6, 28)} className="wp-back" />
        <g className="wp-buoy">
          <circle cx="56" cy="24" r="9" fill="#fff" />
          <path d="M51.6 24.2l3 3 5.8-6" fill="none" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <path d={wavePath(31, 3, 36)} fill="url(#wp-deep)" className="wp-front" />
        <ellipse cx="30" cy="33" rx="5" ry="1.4" className="wp-rip" />
        <ellipse cx="30" cy="33" rx="5" ry="1.4" className="wp-rip wp-late" />
        <ellipse cx="82" cy="33" rx="5" ry="1.4" className="wp-rip" />
        <ellipse cx="82" cy="33" rx="5" ry="1.4" className="wp-rip wp-late" />
        <circle cx="45" cy="30" r="1.6" className="wp-drop" />
        <circle cx="67" cy="30" r="1.6" className="wp-drop wp-d2" />
        <circle cx="56" cy="33" r="1.2" className="wp-drop wp-d3" />
      </g>
      <path d="M1 0V8C1 40 25 63 56 63C87 63 111 40 111 8V0" className="wp-rim" />
    </svg>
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
