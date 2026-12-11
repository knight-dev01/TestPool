import {ChevronDown, ChevronUp, RotateCcw, Sparkles} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatCurrency} from '../lib/calculate.ts';
import {TERMS} from '../lib/terms.ts';
import {ALLOWANCE_SHARE, checkPayout, recommendPayout, type PayoutSettings} from '../lib/payoutPlan.ts';
import type {CurrencySymbol, PointsConfig} from '../types/testpool.ts';

const POINT_ROWS: [keyof PointsConfig, string][] = [
  ['criticalFull', 'Critical bug'],
  ['majorFull', 'Major bug'],
  ['minorFull', 'Minor bug'],
  ['improvementFull', 'Improvement idea'],
  ['pass', 'Test passed'],
  ['criticalDup', 'Critical, already reported'],
  ['majorDup', 'Major, already reported'],
  ['minorDup', 'Minor, already reported'],
  ['improvementDup', 'Idea, already suggested'],
];

/** A small "Optional" tag for settings that can be left alone. */
function OptionalTag() {
  return (
    <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-500 align-middle">
      Optional
    </span>
  );
}

function StepTitle({n, title, why}: {n: number; title: React.ReactNode; why: string}) {
  return (
    <div>
      <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
        <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
          {n}
        </span>
        {title}
      </div>
      <p className="text-[11px] text-slate-500 mt-0.5 ml-7">{why}</p>
    </div>
  );
}

/**
 * Pool in, everything else worked out. "Recommended" follows the pool,
 * testers and days; touching any figure switches to custom and the plan
 * is re-checked on every change.
 */
export function PayoutPlanner({
  value,
  onChange,
  currency,
  onCurrencyChange,
  maxTesters,
  days,
  startRecommended,
  inputClass,
  suppressChecks = false,
}: {
  value: PayoutSettings;
  onChange: (next: PayoutSettings) => void;
  currency: CurrencySymbol;
  onCurrencyChange?: (c: CurrencySymbol) => void;
  maxTesters: number;
  days: number;
  startRecommended: boolean;
  inputClass: string;
  /** Money not decided yet: hide every payout problem/warning (pool, bugs, rounding…). */
  suppressChecks?: boolean;
}) {
  const [auto, setAuto] = useState(startRecommended);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const fmt = (n: number) => formatCurrency(Math.round(n), currency);
  const latest = useRef(value);
  latest.current = value;

  // Recommended mode follows pool, testers and days.
  useEffect(() => {
    if (!auto) return;
    const next = recommendPayout({pool: latest.current.totalPool, maxTesters, days});
    if (JSON.stringify(next) !== JSON.stringify(latest.current)) onChange(next);
  }, [auto, maxTesters, days, value.totalPool, onChange]);

  const check = checkPayout(value, maxTesters, days, fmt);
  const set = (patch: Partial<PayoutSettings>) => {
    setAuto(false);
    const next = {...value, ...patch};
    // The old "cases" target follows the bugs rule.
    if ('minBugsToQualify' in patch) next.minCasesToQualify = Math.max(1, next.minBugsToQualify);
    onChange(next);
  };
  const num = (v: string, min = 0) => Math.max(min, Math.round(Number(v) || 0));

  const field = (label: React.ReactNode, key: keyof PayoutSettings, min = 0, hint?: string) => (
    <label className="block">
      <span className="block text-xs font-semibold text-slate-600 mb-1">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        value={value[key] as number}
        onChange={(e) => set({[key]: num(e.target.value, min)} as Partial<PayoutSettings>)}
        className={`${inputClass} font-mono-num`}
      />
      {hint && <span className="block text-[11px] text-slate-500 mt-0.5">{hint}</span>}
    </label>
  );

  return (
    <div className="space-y-4">
      <StepTitle n={1} title="Prize pool" why="Type the total. Everything else is worked out from it." />
      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        {onCurrencyChange && (
          <label className="block sm:w-32">
            <span className="block text-xs font-semibold text-slate-600 mb-1">Currency</span>
            <select
              value={currency}
              onChange={(e) => onCurrencyChange(e.target.value as CurrencySymbol)}
              className={`${inputClass} font-semibold`}
            >
              <option value="₦">₦ (NGN)</option>
              <option value="$">$ (USD)</option>
              <option value="£">£ (GBP)</option>
              <option value="€">€ (EUR)</option>
            </select>
          </label>
        )}
        <label className="block flex-1">
          <span className="block text-xs font-semibold text-slate-600 mb-1">Total to pay out</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={value.totalPool}
            onChange={(e) => onChange({...value, totalPool: num(e.target.value)})}
            className={`${inputClass} font-mono-num text-lg font-bold`}
          />
        </label>
        {auto ? (
          <span className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Recommended, worked out for you
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuto(true);
              onChange(recommendPayout({pool: value.totalPool, maxTesters, days}));
            }}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer spring-btn"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Use recommended
          </button>
        )}
      </div>

      {/* Step 2: how the pool is split */}
      <StepTitle
        n={2}
        title="How the pool is split"
        why="Worked out from the pool, the number of testers and the days. You can change it under Fine-tune."
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {value.allowanceMode === 'shared' ? (
          <>
            <Stat label="Daily pot" value={fmt(value.dailyPot)} sub="each day, split by whoever logs" />
            <Stat
              label="One tester, one day"
              value={`${fmt(value.dailyPot / Math.max(1, maxTesters))}–${fmt(value.dailyPot)}`}
              sub={`if all ${maxTesters} log, or only 1 does`}
            />
          </>
        ) : (
          <>
            <Stat label="Daily pay" value={fmt(value.dailyRate)} sub="per tester, per day logged" />
            <Stat label="Daily pay, all days" value={fmt(check.allowancePerTester)} sub={`for logging all ${days} days`} />
          </>
        )}
        <Stat
          label="Bonus pot"
          value={check.bonusPotMin >= 0 ? `${fmt(check.bonusPotMin)}+` : fmt(0)}
          sub="for the best work, shared by points"
        />
        <Stat label="Typical payout" value={fmt(check.equalShare)} sub={`if all ${maxTesters} reach the targets`} />
      </div>
      <p className="text-[11px] text-slate-500">
        About {Math.round(ALLOWANCE_SHARE * 100)}% of the pool goes to the daily pot, so testers are paid for
        turning up; a day nobody logs moves to the bonus pot. The rest is the bonus pot, so the people who find
        the most and the biggest bugs earn the most.
      </p>

      {/* Step 3: bonus targets */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <StepTitle n={3} title={TERMS.targets.label} why={TERMS.targets.why} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {field('Days logged', 'minDaysToQualify', 1, `Out of ${days}. Stops anyone turning up once and taking the bonus.`)}
          {field(
            <>
              Tests to count a day
              <OptionalTag />
            </>,
            'minLogsPerDay',
            1,
            '1 is fine for most teams. Raise it to ask for more than one test a day.',
          )}
          {field(
            <>
              Bugs found
              <OptionalTag />
            </>,
            'minBugsToQualify',
            0,
            '0 means no target. Counts failed tests; duplicates don’t count.',
          )}
          {field(
            <>
              Accepted ideas
              <OptionalTag />
            </>,
            'minImprovementsToQualify',
            0,
            'Improvement ideas you accept. 0 means no target.',
          )}
        </div>
        <label className="block">
          <span className="block text-xs font-semibold text-slate-600 mb-1">If nobody reaches the targets</span>
          <select
            value={value.unclaimedPot}
            onChange={(e) => set({unclaimedPot: e.target.value as 'share' | 'keep'})}
            className={inputClass}
          >
            <option value="share">Share the bonus pot by points among everyone who logged</option>
            <option value="keep">Keep the bonus pot; pay only the daily pot</option>
          </select>
        </label>
      </div>

      {!suppressChecks && (check.problems.length > 0 || check.warnings.length > 0) && (
        <ul className="space-y-1.5">
          {check.problems.map((p) => (
            <li key={p} className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {p}
            </li>
          ))}
          {check.warnings.map((w) => (
            <li key={w} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {w}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setShowAdvanced(!showAdvanced)}
        className="w-full min-h-[40px] flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <span>
          Fine-tune: daily pot, rounding, points
          <OptionalTag />
          <span className="block font-normal text-[11px] text-slate-500 text-left">Most teams never change these.</span>
        </span>
        {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      {showAdvanced && (
        <div className="space-y-4">
          <label className="block">
            <span className="block text-xs font-semibold text-slate-600 mb-1">Pay for showing up as</span>
            <select
              value={value.allowanceMode}
              onChange={(e) => {
                const mode = e.target.value as 'shared' | 'fixed';
                set(
                  mode === 'shared' && value.dailyPot <= 0
                    ? {allowanceMode: mode, dailyPot: Math.floor((value.totalPool * ALLOWANCE_SHARE) / days / 10) * 10}
                    : {allowanceMode: mode},
                );
              }}
              className={inputClass}
            >
              <option value="shared">A daily pot, split by whoever logs that day (recommended)</option>
              <option value="fixed">Daily pay: a set amount per tester per day</option>
            </select>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {value.allowanceMode === 'shared' ? (
              field('Daily pot', 'dailyPot', 0, 'Per day, split by that day’s testers')
            ) : (
              <>
                {field('Daily pay', 'dailyRate', 0, 'Per tester, per day logged')}
                {field('Daily pay limit', 'maxParticipation', 0, 'The most one tester can earn from daily pay')}
              </>
            )}
            {field('Round payouts to', 'roundingStep', 1, 'Keeps amounts tidy, e.g. to the nearest 10')}
            {field('Every-day bonus (points)', 'streakBonus', 0, `Extra points for logging all ${days} days`)}
          </div>
          <div>
            <div className="text-xs font-bold text-slate-800">Points for each test</div>
            <p className="text-[11px] text-slate-500">
              Bigger bugs score more; repeats of a bug someone already reported score less.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {POINT_ROWS.map(([key, label]) => (
              <label key={key} className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1">{label}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={value.pointsConfig[key]}
                  onChange={(e) =>
                    set({pointsConfig: {...value.pointsConfig, [key]: num(e.target.value)}})
                  }
                  className={`${inputClass} font-mono-num`}
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({label, value, sub}: {label: string; value: string; sub: string}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 min-w-0">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="font-mono-num text-lg sm:text-xl font-bold text-slate-900 truncate">{value}</div>
      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">{sub}</div>
    </div>
  );
}

/** Settings from a campaign-like object (rules unset = off). */
export function payoutFromCampaign(c: {
  totalPool: number;
  dailyRate: number;
  maxParticipation: number;
  streakBonus: number;
  roundingStep: number;
  minDaysToQualify: number;
  minCasesToQualify: number;
  minBugsToQualify?: number;
  minLogsPerDay?: number;
  minImprovementsToQualify?: number;
  unclaimedPot?: 'share' | 'keep';
  allowanceMode?: 'fixed' | 'shared';
  dailyPot?: number;
  pointsConfig: PointsConfig;
}): PayoutSettings {
  return {
    totalPool: c.totalPool,
    dailyRate: c.dailyRate,
    maxParticipation: c.maxParticipation,
    streakBonus: c.streakBonus,
    roundingStep: c.roundingStep,
    minDaysToQualify: c.minDaysToQualify,
    minCasesToQualify: c.minCasesToQualify,
    minBugsToQualify: c.minBugsToQualify ?? 0,
    minLogsPerDay: c.minLogsPerDay ?? 1,
    minImprovementsToQualify: c.minImprovementsToQualify ?? 0,
    unclaimedPot: c.unclaimedPot ?? 'share',
    allowanceMode: c.allowanceMode === 'shared' ? 'shared' : 'fixed',
    dailyPot: c.dailyPot ?? 0,
    pointsConfig: {...c.pointsConfig},
  };
}
