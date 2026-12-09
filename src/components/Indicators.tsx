import type {TestResult, TestSeverity} from '../types/testpool.ts';

/*
 * Color is reserved for things that measure or signal something: severity,
 * pass/fail, duplicate, logged-today status and progress. Everything else in
 * the UI stays neutral slate so these stand out.
 */

const pill =
  'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold leading-4 whitespace-nowrap';

export const SEVERITY_STYLE: Record<TestSeverity, string> = {
  Critical: 'bg-rose-100 text-rose-800 ring-1 ring-rose-200',
  Major: 'bg-orange-100 text-orange-800 ring-1 ring-orange-200',
  Minor: 'bg-amber-100 text-amber-800 ring-1 ring-amber-200',
  Improvement: 'bg-sky-100 text-sky-800 ring-1 ring-sky-200',
  None: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

export function SeverityPill({severity}: {severity: TestSeverity}) {
  if (severity === 'None') return null;
  return <span className={`${pill} ${SEVERITY_STYLE[severity]}`}>{severity}</span>;
}

export function ResultPill({result}: {result: TestResult}) {
  return (
    <span
      className={`${pill} ${
        result === 'Pass'
          ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200'
          : 'bg-rose-100 text-rose-800 ring-1 ring-rose-200'
      }`}
    >
      {result}
    </span>
  );
}

export function DuplicatePill() {
  return (
    <span className={`${pill} bg-violet-100 text-violet-800 ring-1 ring-violet-200`}>
      Duplicate
    </span>
  );
}

/** Horizontal meter; tone shifts from amber to emerald as it fills. */
export function Meter({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const tone =
    pct >= 80 ? 'bg-emerald-500' : pct >= 40 ? 'bg-amber-500' : 'bg-rose-500';
  return (
    <div
      className="h-2 rounded-full bg-slate-100 overflow-hidden"
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div
        className={`h-full rounded-full transition-all duration-500 ${tone}`}
        style={{width: `${pct}%`}}
      />
    </div>
  );
}
