/**
 * Flat, friendly generated avatars in the same style as the illustrations.
 * Everything comes from a seed (the user's chosen seed, else their id or
 * name), so the same person always looks the same and nothing is uploaded.
 */
const SKIN = ['#7c4a2d', '#a0673f', '#c98b5e', '#e0ac7e', '#5b3520', '#f1c9a5'];
const HAIR = ['#1f2937', '#3b2416', '#7c2d12', '#b45309', '#0f172a', '#6d28d9'];
const SHIRT = ['#10b981', '#8b5cf6', '#fb7185', '#38bdf8', '#fbbf24', '#14b8a6'];
const BG = ['#d1fae5', '#ede9fe', '#ffe4e6', '#e0f2fe', '#fef3c7', '#ccfbf1'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function randomAvatarSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

type AvatarProps = {
  seed?: string;
  /** Used when there is no seed. */
  fallback: string;
  size?: number;
  className?: string;
  title?: string;
};

export function Avatar({seed, fallback, size = 40, className = '', title}: AvatarProps) {
  const h = hash(seed || fallback || 'tp');
  const pick = <T,>(arr: T[], shift: number) => arr[(h >>> shift) % arr.length];
  const skin = pick(SKIN, 0);
  const hair = pick(HAIR, 3);
  const shirt = pick(SHIRT, 6);
  const bg = pick(BG, 9);
  const hairStyle = (h >>> 12) % 5;
  const mouth = (h >>> 15) % 3;
  const extra = (h >>> 18) % 4; // 0 glasses, 1 earring, 2/3 none

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`shrink-0 rounded-2xl ${className}`}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <rect width="64" height="64" rx="16" fill={bg} />
      {/* back hair (long styles) */}
      {hairStyle === 3 && <path d="M16 30 q0 -18 16 -18 q16 0 16 18 v18 h-32 z" fill={hair} />}
      {/* shoulders */}
      <path d="M10 64 q2 -16 22 -16 q20 0 22 16 z" fill={shirt} />
      <rect x="27" y="40" width="10" height="10" rx="4" fill={skin} />
      {/* head */}
      <circle cx="32" cy="30" r="13" fill={skin} />
      {/* hair styles */}
      {hairStyle === 0 && <path d="M19 28 q0 -14 13 -14 q13 0 13 14 q-6 -7 -13 -6 q-7 -1 -13 6 z" fill={hair} />}
      {hairStyle === 1 && (
        <>
          <circle cx="32" cy="13" r="6" fill={hair} />
          <path d="M19 28 q1 -12 13 -12 q12 0 13 12 q-13 -6 -26 0 z" fill={hair} />
        </>
      )}
      {hairStyle === 2 && (
        <path d="M18 30 q-2 -18 14 -18 q16 0 14 18 q-3 -4 -5 -9 q-9 4 -18 0 q-2 5 -5 9 z" fill={hair} />
      )}
      {hairStyle === 3 && <path d="M19 27 q2 -12 13 -12 q11 0 13 12 q-13 -7 -26 0 z" fill={hair} />}
      {hairStyle === 4 && <path d="M21 22 q11 -10 22 0 q-11 -3 -22 0 z" fill={hair} />}
      {/* eyes */}
      <circle cx="27" cy="31" r="1.7" fill="#0f172a" />
      <circle cx="37" cy="31" r="1.7" fill="#0f172a" />
      {/* cheeks */}
      <circle cx="24" cy="35" r="2" fill="#fb7185" opacity="0.35" />
      <circle cx="40" cy="35" r="2" fill="#fb7185" opacity="0.35" />
      {/* mouth */}
      {mouth === 0 && <path d="M28 36 q4 4 8 0" stroke="#0f172a" strokeWidth="1.8" fill="none" strokeLinecap="round" />}
      {mouth === 1 && <path d="M28.5 36 q3.5 5 7 0 z" fill="#0f172a" />}
      {mouth === 2 && <path d="M26.5 35.5 q5.5 6 11 0" stroke="#0f172a" strokeWidth="1.8" fill="none" strokeLinecap="round" />}
      {/* extras */}
      {extra === 0 && (
        <g stroke="#0f172a" strokeWidth="1.4" fill="none">
          <circle cx="27" cy="31" r="3.6" />
          <circle cx="37" cy="31" r="3.6" />
          <path d="M30.6 31 h2.8" />
        </g>
      )}
      {extra === 1 && <circle cx="19.5" cy="35" r="1.6" fill="#fbbf24" />}
    </svg>
  );
}
