import {ChevronDown, ChevronUp, RotateCcw, Sparkles} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatCurrency} from '../lib/calculate.ts';
import {ALLOWANCE_SHARE, checkPayout, recommendPayout, type PayoutSettings} from '../lib/payoutPlan.ts';
import type {CurrencySymbol, PointsConfig} from '../types/testpool.ts';

const POINT_ROWS: [keyof PointsConfig, string][] = [
  ['minorFull', 'Minor bug'],
  ['majorFull', 'Major bug'],
  ['criticalFull', 'Critical bug'],
  ['improvementFull', 'Improvement'],
  ['minorDup', 'Minor (duplicate)'],
  ['majorDup', 'Major (duplicate)'],
  ['criticalDup', 'Critical (duplicate)'],
  ['improvementDup', 'Improvement (duplicate)'],
  ['pass', 'Pass'],
];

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
}: {
  value: PayoutSettings;
  onChange: (next: PayoutSettings) => void;
  currency: CurrencySymbol;
  onCurrencyChange?: (c: CurrencySymbol) => void;
  maxTesters: number;
  days: number;
  startRecommended: boolean;
  inputClass: string;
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

  const field = (label: string, key: keyof PayoutSettings, min = 0, hint?: string) => (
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
          <span className="block text-xs font-semibold text-slate-600 mb-1">Prize pool</span>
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

      {/* What the numbers mean */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {value.allowanceMode === 'shared' ? (
          <>
            <Stat label="Daily pot" value={fmt(value.dailyPot)} sub="split equally by whoever logs that day" />
            <Stat
              label="Each day, per tester"
              value={`${fmt(value.dailyPot / Math.max(1, maxTesters))}–${fmt(value.dailyPot)}`}
              sub={`${maxTesters} log, or just 1 logs`}
            />
          </>
        ) : (
          <>
            <Stat label="Daily allowance" value={fmt(value.dailyRate)} sub="per tester, per day logged" />
            <Stat label="Allowance, full run" value={fmt(check.allowancePerTester)} sub={`for logging all ${days} days`} />
          </>
        )}
        <Stat
          label="Bonus pot"
          value={check.bonusPotMin >= 0 ? `${fmt(check.bonusPotMin)}+` : fmt(0)}
          sub="shared by points among those who meet the rules"
        />
        <Stat label="Average share" value={fmt(check.equalShare)} sub={`if all ${maxTesters} testers qualify`} />
      </div>
      <p className="text-[11px] text-slate-500">
        Recommended: {Math.round(ALLOWANCE_SHARE * 100)}% of the pool pays for showing up, as a daily pot
        shared by whoever logs that day, so fewer people logging means a bigger slice each. A day nobody
        logs goes to the bonus pot. The rest rewards the best work.
      </p>

      {/* Rules for the bonus pot */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="text-xs font-bold text-slate-800">To share the bonus pot, a tester needs</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {field('Bugs in total', 'minBugsToQualify', 0, 'Failed tests, no duplicates')}
          {field('Logs per day', 'minLogsPerDay', 1)}
          {field('Days', 'minDaysToQualify', 1, `of ${days}`)}
          {field('Accepted improvements', 'minImprovementsToQualify', 0, 'You accept them')}
        </div>
        <label className="block">
          <span className="block text-xs font-semibold text-slate-600 mb-1">If nobody meets the rules</span>
          <select
            value={value.unclaimedPot}
            onChange={(e) => set({unclaimedPot: e.target.value as 'share' | 'keep'})}
            className={inputClass}
          >
            <option value="share">Share the bonus pot by points among everyone who logged</option>
            <option value="keep">Keep the bonus pot (only allowances are paid)</option>
          </select>
        </label>
      </div>

      {(check.problems.length > 0 || check.warnings.length > 0) && (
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
        <span>Fine-tune: allowance, rounding, points</span>
        {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      {showAdvanced && (
        <div className="space-y-4">
          <label className="block">
            <span className="block text-xs font-semibold text-slate-600 mb-1">Daily allowance</span>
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
              <option value="shared">Daily pot, shared by whoever logs that day</option>
              <option value="fixed">Fixed amount per tester per day</option>
            </select>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {value.allowanceMode === 'shared' ? (
              field('Daily pot', 'dailyPot', 0, 'Split by that day\'s loggers')
            ) : (
              <>
                {field('Daily allowance', 'dailyRate')}
                {field('Allowance cap', 'maxParticipation', 0, 'Most one tester can get')}
              </>
            )}
            {field('Round payouts to', 'roundingStep', 1)}
            {field('Full-run bonus (pts)', 'streakBonus', 0, `For logging all ${days} days`)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {POINT_ROWS.map(([key, label]) => (
              <label key={key} className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1">{label} (pts)</span>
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
