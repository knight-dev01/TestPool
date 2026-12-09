/** The TestPool motif: bubbles bobbing in a little pool. */
export function PoolArt({
  scale = 1,
  animated = true,
  className = '',
}: {
  scale?: number;
  animated?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={{width: 112 * scale, height: 64 * scale}}
    >
      <div
        className={`tp-pool ${animated ? '' : 'tp-still'}`}
        style={{transform: `scale(${scale})`, transformOrigin: 'top left'}}
      >
        <span className="tp-bubble tp-b1" />
        <span className="tp-bubble tp-b2" />
        <span className="tp-bubble tp-b3" />
        <span className="tp-wave" />
      </div>
    </div>
  );
}

/** A soft moving wave along the bottom of a coloured card. */
export function WaveEdge({className = ''}: {className?: string}) {
  return <span aria-hidden="true" className={`tp-wave-edge ${className}`} />;
}
