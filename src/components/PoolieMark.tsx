/**
 * Poolie's mark: a small puddle whose water gently ripples. Faster while
 * Poolie works; still for people who ask for reduced motion.
 */
import {useId} from 'react';

const PUDDLE =
  'M4.6 12.6C3.6 10 6.8 7.6 11 7.8c2.2.1 3.4-.8 5.2-.5 2.9.5 4.7 2.6 4.3 5-.3 1.9 1 3.3-.7 5.1-1.8 2-5.6 2.6-9.2 2.2-3.8-.4-7.4-1.3-7.2-3.9.1-1.3 1.7-1.7 1.2-3.1z';
// Two wavelengths wider than the puddle, so sliding one wavelength loops seamlessly.
const WAVE = 'M-12 12.4q3-1.6 6 0t6 0 6 0 6 0 6 0 6 0 6 0V24H-12z';

export function PoolieMark({className = 'h-5 w-5', busy = false}: {className?: string; busy?: boolean}) {
  const clip = `poolie-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <path d={PUDDLE} />
        </clipPath>
      </defs>
      <path d={PUDDLE} fill="currentColor" opacity="0.12" />
      <g clipPath={`url(#${clip})`}>
        <path d={WAVE} fill="currentColor" opacity="0.28" className={busy ? 'poolie-wave poolie-busy' : 'poolie-wave'} />
        <path
          d={WAVE}
          fill="currentColor"
          opacity="0.45"
          transform="translate(0 2.2)"
          className={busy ? 'poolie-wave-back poolie-busy' : 'poolie-wave-back'}
        />
      </g>
      <path d={PUDDLE} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8 10.4q1.6-.9 3.4-.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}
