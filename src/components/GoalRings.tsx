interface RingProps {
  value: number;
  max: number;
  label: string;
  sublabel: string;
  color: string;
  trackColor?: string;
}

export function GoalRing({
  value,
  max,
  label,
  sublabel,
  color,
  trackColor = '#E2E8F0',
}: RingProps) {
  const safeMax = Math.max(1, max);
  const ratio = Math.min(1, Math.max(0, value / safeMax));
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth="8"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-300"
          />
        </svg>
        <span className="absolute font-mono-num text-sm font-bold text-slate-900">
          {value}/{safeMax}
        </span>
      </div>
      <div className="min-w-0">
        <div className="font-display text-base font-bold text-slate-900 leading-tight">
          {label}
        </div>
        <div className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">
          {sublabel}
        </div>
      </div>
    </div>
  );
}
