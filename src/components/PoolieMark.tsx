/**
 * Poolie's mark: a small puddle with no outline. Its edge slowly changes
 * shape and its water ripples; both speed up while Poolie works, and stay
 * still for people who ask for reduced motion.
 */
import {useEffect, useId, useState} from 'react';

// Three puddle shapes with the same commands, so the edge morphs smoothly between them.
const SHAPES = [
  'M3.8 13.4C3.6 10.4 7.6 8.6 12 8.6C16.4 8.6 20.6 9.9 20.4 12.8C20.2 15.8 16.4 17.6 12 17.4C7.6 17.2 4 16.4 3.8 13.4Z',
  'M3.4 13C4.2 9.8 8.4 9.2 12.4 8.9C16.6 8.6 21 10.4 20.6 13.2C20.2 16 15.8 17.4 11.6 17.5C7.4 17.6 2.6 16.2 3.4 13Z',
  'M4.2 12.8C4.6 10 7.4 8.2 11.6 8.4C15.8 8.6 20.4 9.4 20.9 12.4C21.4 15.4 17.2 17.9 12.4 17.8C7.8 17.7 3.8 15.6 4.2 12.8Z',
];
const LOOP = [...SHAPES, SHAPES[0]].join(';');
// Two wavelengths wider than the puddle, so sliding one wavelength loops seamlessly.
const WAVE = 'M-12 12.4q3-1.6 6 0t6 0 6 0 6 0 6 0 6 0 6 0V24H-12z';

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

export function PoolieMark({className = 'h-5 w-5', busy = false}: {className?: string; busy?: boolean}) {
  const clip = `poolie-${useId().replace(/:/g, '')}`;
  const still = useReducedMotion();
  const morph = still ? null : <animate attributeName="d" values={LOOP} dur={busy ? '1.6s' : '5s'} repeatCount="indefinite" calcMode="spline" keyTimes="0;0.33;0.66;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1" />;
  return (
    <svg viewBox="2.2 5.4 19.6 15.2" className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <path d={SHAPES[0]}>{morph}</path>
        </clipPath>
      </defs>
      <path d={SHAPES[0]} fill="currentColor" opacity="0.3">
        {morph}
      </path>
      <g clipPath={`url(#${clip})`}>
        <path d={WAVE} fill="currentColor" opacity="0.4" className={busy ? 'poolie-wave poolie-busy' : 'poolie-wave'} />
        <path d={WAVE} fill="currentColor" opacity="0.6" transform="translate(0 2.4)" className={busy ? 'poolie-wave-back poolie-busy' : 'poolie-wave-back'} />
      </g>
      <path d="M8.2 10.9q1.7-.8 3.6-.6" fill="none" stroke="white" strokeWidth="1.1" strokeLinecap="round" opacity="0.75" />
    </svg>
  );
}
