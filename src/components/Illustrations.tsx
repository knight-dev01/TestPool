/**
 * Flat Corporate Memphis scenes. The people are Humaaans by Pablo Stanley
 * (humaaans.com, CC BY 4.0), recoloured to the TestPool palette and arranged
 * into scenes; credited in the footer and on the Terms page.
 *
 * The scenes are static files in /public/illustrations, so they stay out of
 * the JS bundle and are cached by the browser. Each file animates itself with
 * CSS (sway, confetti, pop, slide-in) and stops for prefers-reduced-motion.
 * To change a scene, edit and rerun the compose script noted in the README.
 */

type Props = {className?: string; title?: string; eager?: boolean};

const SCENES = {
  team: {w: 1140, h: 540},
  celebrate: {w: 760, h: 540},
  waiting: {w: 620, h: 470},
  testing: {w: 900, h: 560},
  worklog: {w: 700, h: 520},
  review: {w: 760, h: 520},
  problem: {w: 960, h: 540},
  rewards: {w: 1000, h: 560},
} as const;

export type SceneName = keyof typeof SCENES;

export function Scene({name, className = 'w-56 h-auto', title, eager}: Props & {name: SceneName}) {
  const {w, h} = SCENES[name];
  return (
    <img
      src={`/illustrations/${name}.svg`}
      width={w}
      height={h}
      alt={title ?? ''}
      aria-hidden={title ? undefined : true}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      className={`min-w-0 max-w-full select-none ${className}`}
    />
  );
}

/** A tester checking screens (QA). */
export function BugHuntArt({className = 'w-56 h-auto', ...p}: Props) {
  return <Scene name="testing" className={className} {...p} />;
}

/** Two people celebrating with confetti. */
export function CelebrateArt({className = 'w-48 h-auto', ...p}: Props) {
  return <Scene name="celebrate" className={className} {...p} />;
}

/** A mixed team together. */
export function TeamPoolArt({className = 'w-64 h-auto', ...p}: Props) {
  return <Scene name="team" className={className} {...p} />;
}

/** Someone relaxed on a seat with a clock: empty and not-started states. */
export function WaitingArt({className = 'w-48 h-auto', ...p}: Props) {
  return <Scene name="waiting" className={className} {...p} />;
}

/** Ticking off today's tasks (Team Work). */
export function WorkLogArt({className = 'w-56 h-auto', ...p}: Props) {
  return <Scene name="worklog" className={className} {...p} />;
}

/** Approving work with a big check. */
export function ReviewArt({className = 'w-56 h-auto', ...p}: Props) {
  return <Scene name="review" className={className} {...p} />;
}

/** A busy team with no clear view of the work (website problem section). */
export function ProblemArt({className = 'w-full h-auto', ...p}: Props) {
  return <Scene name="problem" className={className} {...p} />;
}

/** Month-end podium (rewards). */
export function RewardsArt({className = 'w-64 h-auto', ...p}: Props) {
  return <Scene name="rewards" className={className} {...p} />;
}
