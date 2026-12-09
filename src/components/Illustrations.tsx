/**
 * Flat "Corporate Memphis"-style scenes, drawn as inline SVG: bold flat
 * colours, simple shapes, long friendly limbs. Original artwork for TestPool.
 */
const C = {
  ink: '#0f172a',
  green: '#10b981',
  teal: '#14b8a6',
  sky: '#38bdf8',
  violet: '#8b5cf6',
  coral: '#fb7185',
  amber: '#fbbf24',
  peach: '#fed7aa',
  mint: '#d1fae5',
  skinA: '#7c4a2d',
  skinB: '#a0673f',
  skinC: '#c98b5e',
  hair: '#1f2937',
};

type Props = {className?: string; title?: string};

function Svg({children, className, title, viewBox}: Props & {children: React.ReactNode; viewBox: string}) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      xmlns="http://www.w3.org/2000/svg"
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

/** Tester with a giant magnifier finding a bug on a phone. */
export function BugHuntArt({className = 'w-48 h-auto', title}: Props) {
  return (
    <Svg viewBox="0 0 240 180" className={className} title={title}>
      <ellipse cx="120" cy="168" rx="100" ry="8" fill={C.mint} />
      <circle cx="196" cy="38" r="22" fill={C.amber} opacity="0.35" />
      <path d="M18 60 q12 -18 26 0 t26 0" stroke={C.violet} strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* phone */}
      <rect x="140" y="58" width="58" height="104" rx="12" fill={C.ink} />
      <rect x="146" y="68" width="46" height="80" rx="6" fill="#fff" />
      <rect x="152" y="76" width="34" height="6" rx="3" fill={C.mint} />
      <rect x="152" y="88" width="24" height="6" rx="3" fill={C.mint} />
      {/* bug */}
      <ellipse cx="169" cy="118" rx="9" ry="11" fill={C.coral} />
      <circle cx="169" cy="105" r="5" fill={C.ink} />
      <path d="M160 112 l-7 -4 M160 120 l-8 0 M160 128 l-7 4 M178 112 l7 -4 M178 120 l8 0 M178 128 l7 4" stroke={C.ink} strokeWidth="2.5" strokeLinecap="round" />
      {/* person: legs */}
      <path d="M64 120 q-6 24 -14 44" stroke={C.ink} strokeWidth="11" strokeLinecap="round" fill="none" />
      <path d="M82 120 q8 22 4 44" stroke={C.ink} strokeWidth="11" strokeLinecap="round" fill="none" />
      <ellipse cx="46" cy="166" rx="12" ry="5" fill={C.coral} />
      <ellipse cx="90" cy="166" rx="12" ry="5" fill={C.coral} />
      {/* body */}
      <path d="M52 124 q-2 -50 22 -58 q26 4 22 58 z" fill={C.green} />
      {/* back arm */}
      <path d="M62 82 q-26 14 -20 40" stroke={C.skinA} strokeWidth="9" strokeLinecap="round" fill="none" />
      {/* head */}
      <rect x="68" y="56" width="10" height="12" rx="4" fill={C.skinA} />
      <circle cx="74" cy="44" r="16" fill={C.skinA} />
      <path d="M58 42 q2 -20 20 -18 q14 2 12 16 q-10 -8 -32 2 z" fill={C.hair} />
      {/* magnifier arm, long Memphis arm */}
      <path d="M88 84 q34 -10 58 12" stroke={C.skinA} strokeWidth="9" strokeLinecap="round" fill="none" />
      <line x1="146" y1="98" x2="156" y2="108" stroke={C.ink} strokeWidth="7" strokeLinecap="round" />
      <circle cx="170" cy="120" r="20" fill={C.sky} opacity="0.35" stroke={C.ink} strokeWidth="6" />
    </Svg>
  );
}

/** Tester jumping for joy with confetti and coins. */
export function CelebrateArt({className = 'w-40 h-auto', title}: Props) {
  return (
    <Svg viewBox="0 0 200 180" className={className} title={title}>
      <ellipse cx="100" cy="170" rx="64" ry="7" fill="rgba(15,23,42,0.12)" />
      {/* confetti */}
      <rect x="22" y="30" width="10" height="5" rx="2" fill={C.amber} transform="rotate(-25 27 32)" />
      <rect x="160" y="24" width="10" height="5" rx="2" fill={C.coral} transform="rotate(30 165 26)" />
      <circle cx="40" cy="70" r="4" fill={C.sky} />
      <circle cx="168" cy="72" r="4" fill={C.violet} />
      <path d="M150 50 l6 6 M156 50 l-6 6" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M30 104 l6 6 M36 104 l-6 6" stroke={C.amber} strokeWidth="3" strokeLinecap="round" />
      {/* coins */}
      <g>
        <circle cx="150" cy="118" r="13" fill={C.amber} />
        <circle cx="150" cy="118" r="8" fill="none" stroke="#f59e0b" strokeWidth="3" />
        <circle cx="46" cy="132" r="10" fill={C.amber} />
        <circle cx="46" cy="132" r="5.5" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
      </g>
      {/* legs, mid-jump */}
      <path d="M88 118 q-14 14 -26 18" stroke={C.ink} strokeWidth="11" strokeLinecap="round" fill="none" />
      <path d="M108 118 q10 18 26 20" stroke={C.ink} strokeWidth="11" strokeLinecap="round" fill="none" />
      <ellipse cx="58" cy="138" rx="11" ry="5" fill="#fff" />
      <ellipse cx="138" cy="140" rx="11" ry="5" fill="#fff" />
      {/* body */}
      <path d="M78 122 q-4 -48 20 -56 q26 6 22 56 z" fill={C.violet} />
      {/* arms up */}
      <path d="M84 78 q-22 -18 -26 -48" stroke={C.skinB} strokeWidth="9" strokeLinecap="round" fill="none" />
      <path d="M114 78 q22 -18 28 -50" stroke={C.skinB} strokeWidth="9" strokeLinecap="round" fill="none" />
      {/* head */}
      <rect x="93" y="56" width="10" height="12" rx="4" fill={C.skinB} />
      <circle cx="98" cy="44" r="16" fill={C.skinB} />
      <circle cx="98" cy="26" r="10" fill={C.hair} />
      <path d="M82 40 q4 -14 16 -14 q12 0 16 14 q-16 -6 -32 0 z" fill={C.hair} />
      <path d="M91 50 q7 6 14 0" stroke={C.ink} strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Team around the pool: the TestPool idea in one picture. */
export function TeamPoolArt({className = 'w-56 h-auto', title}: Props) {
  return (
    <Svg viewBox="0 0 260 170" className={className} title={title}>
      <circle cx="40" cy="36" r="18" fill={C.amber} opacity="0.4" />
      <path d="M200 26 q10 -14 20 0 t20 0" stroke={C.coral} strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* pool */}
      <path d="M60 112 h140 q0 44 -70 44 q-70 0 -70 -44 z" fill={C.mint} stroke="#6ee7b7" strokeWidth="4" />
      <path d="M66 122 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" stroke="#34d399" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="104" cy="104" r="9" fill={C.green} />
      <circle cx="130" cy="96" r="9" fill={C.sky} />
      <circle cx="156" cy="104" r="9" fill={C.amber} />
      {/* left person, waving */}
      <path d="M30 162 q2 -26 6 -40" stroke={C.ink} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M48 162 q0 -22 -2 -40" stroke={C.ink} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M24 128 q-2 -46 20 -52 q24 6 20 52 z" fill={C.coral} />
      <path d="M60 90 q16 -10 18 -34" stroke={C.skinC} strokeWidth="8" strokeLinecap="round" fill="none" />
      <circle cx="44" cy="60" r="14" fill={C.skinC} />
      <path d="M30 58 q0 -18 16 -16 q12 2 12 14 q-12 -6 -28 2 z" fill={C.hair} />
      {/* right person, pointing at the pool */}
      <path d="M214 162 q-2 -26 -4 -40" stroke={C.ink} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M232 162 q2 -24 0 -40" stroke={C.ink} strokeWidth="10" strokeLinecap="round" fill="none" />
      <path d="M204 128 q-2 -46 20 -52 q24 6 20 52 z" fill={C.teal} />
      <path d="M208 92 q-20 6 -30 18" stroke={C.skinA} strokeWidth="8" strokeLinecap="round" fill="none" />
      <circle cx="224" cy="60" r="14" fill={C.skinA} />
      <circle cx="224" cy="44" r="8" fill={C.hair} />
      <path d="M210 58 q2 -14 14 -14 q12 0 14 14 q-14 -5 -28 0 z" fill={C.hair} />
    </Svg>
  );
}

/** Someone sitting with a laptop: waiting, or nothing here yet. */
export function WaitingArt({className = 'w-44 h-auto', title}: Props) {
  return (
    <Svg viewBox="0 0 220 160" className={className} title={title}>
      <ellipse cx="110" cy="150" rx="86" ry="7" fill={C.mint} />
      <circle cx="176" cy="40" r="20" fill={C.sky} opacity="0.35" />
      <path d="M24 34 q10 -14 20 0 t20 0" stroke={C.amber} strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* plant */}
      <rect x="176" y="118" width="22" height="28" rx="5" fill={C.coral} />
      <path d="M187 118 q-14 -20 -4 -36 M187 118 q12 -18 6 -34 M187 118 q2 -24 0 -40" stroke={C.green} strokeWidth="6" fill="none" strokeLinecap="round" />
      {/* seat */}
      <rect x="54" y="112" width="96" height="14" rx="7" fill={C.violet} />
      {/* legs */}
      <path d="M84 116 h40 q8 0 8 10 v20" stroke={C.ink} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="138" cy="148" rx="12" ry="5" fill={C.amber} />
      {/* body */}
      <path d="M70 116 q-4 -50 20 -58 q24 6 22 58 z" fill={C.amber} />
      {/* laptop */}
      <path d="M96 96 l40 -2 l-8 24 l-40 2 z" fill={C.ink} />
      <rect x="86" y="114" width="52" height="5" rx="2" fill="#334155" />
      <circle cx="113" cy="105" r="3" fill={C.green} />
      {/* arm */}
      <path d="M100 76 q16 18 30 30" stroke={C.skinB} strokeWidth="8" strokeLinecap="round" fill="none" />
      {/* head */}
      <circle cx="90" cy="42" r="14" fill={C.skinB} />
      <path d="M76 40 q0 -18 16 -16 q12 2 12 12 q-12 -4 -28 4 z" fill={C.hair} />
      <circle cx="96" cy="44" r="1.8" fill={C.ink} />
    </Svg>
  );
}
