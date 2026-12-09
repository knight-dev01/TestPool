import {useEffect, useState} from 'react';

const MESSAGES = [
  'Filling the pool…',
  'Counting points…',
  'Fishing for bugs…',
  'Polishing the leaderboard…',
  'Warming up the testers…',
];

/** Friendly page loader: bobbing bubbles, a wave and a rotating line. */
export function CuteLoader({
  label,
  className = 'min-h-[260px]',
}: {
  label?: string;
  className?: string;
}) {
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
      className={`w-full flex flex-col items-center justify-center gap-4 bg-white/70 border border-slate-200 rounded-3xl spring-enter ${className}`}
    >
      <div className="tp-pool" aria-hidden="true">
        <span className="tp-bubble tp-b1" />
        <span className="tp-bubble tp-b2" />
        <span className="tp-bubble tp-b3" />
        <span className="tp-wave" />
      </div>
      <p className="text-sm font-semibold text-slate-600">{label || MESSAGES[i]}</p>
    </div>
  );
}

/** Small inline spinner for buttons. */
export function Spinner({className = 'w-4 h-4'}: {className?: string}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-full border-2 border-current border-r-transparent animate-spin ${className}`}
    />
  );
}
