import {WaveEdge} from './PoolArt.tsx';
import {Plus} from 'lucide-react';
import {
  formatCurrency,
  formatCurrencyFinal,
  isAwaitingStart,
  isMoneyUndecided,
  payoutRangeFor,
  usesSharedAllowance,
} from '../lib/calculate.ts';
import {useMoneyHidden} from '../lib/money.ts';
import type {Campaign, TesterStanding} from '../types/testpool.ts';

/** Tester Overview headline: what they've earned, and the next step. */
export function EarningsHero({
  campaign,
  standing,
  locked,
  todayLogged = 0,
  onLog,
}: {
  campaign: Campaign;
  standing?: TesterStanding;
  locked: boolean;
  /** How many testers have logged today, for the provisional pot line. */
  todayLogged?: number;
  onLog: () => void;
}) {
  const moneyHidden = useMoneyHidden();
  const fmt = (n: number) => formatCurrency(n, campaign.currency);
  const finalFmt = (n: number) => formatCurrencyFinal(n, campaign.currency);
  const earned = standing?.roundedPayout ?? 0;
  const cases = standing?.casesCount ?? 0;
  const waiting = isAwaitingStart(campaign);
  const shared = usesSharedAllowance(campaign) && !standing?.isManualPayout;
  const settled = standing?.lockedParticipation ?? 0;
  const today = standing?.todayParticipation ?? 0;
  const manual = Boolean(standing?.isManualPayout);
  // While money is hidden, only final money is shown: the day's settled slice,
  // or the whole payout once the campaign is over. Manual payouts have no
  // settled daily slice, so they stay hidden until the campaign ends.
  const revealSettled = moneyHidden && !locked && !manual;
  const headline = moneyHidden ? (locked || manual ? earned : settled) : earned;
  // Money not decided yet: testers see points only, no amounts at all.
  const undecided = isMoneyUndecided(campaign) && !locked;
  // While the campaign runs and money is visible, show a range: settled money
  // (final) up to the current estimate from the inputted pool.
  const range = !moneyHidden && !undecided ? payoutRangeFor(standing, locked) : null;
  const headlineText = undecided
    ? `${standing?.totalXp ?? 0} pts`
    : range
      ? `${fmt(range.low)} – ${fmt(range.high)}`
      : moneyHidden && (locked || revealSettled)
        ? finalFmt(headline)
        : fmt(headline);
  const headlineLabel = undecided
    ? 'Your points so far'
    : !moneyHidden
      ? 'Payout so far'
      : locked
        ? 'Final payout'
        : revealSettled
          ? 'Settled so far'
          : 'Revealed at campaign end';
  const nextStep = waiting
    ? 'Waiting for the admin to start'
    : locked
      ? 'Campaign closed'
      : standing?.loggedToday
        ? 'Logged today. Keep going for more.'
        : 'Log a test today to keep your streak';
  return (
    <section className="tp-vivid relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 text-white p-5 sm:p-6 pb-7 shadow-lg mb-6">
      <WaveEdge />
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
            {headlineLabel}
          </div>
          <div
            className={`font-mono-num font-extrabold leading-none mt-1.5 ${
              range ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'
            }`}
          >
            {headlineText}
          </div>
          {range && (
            <p className="text-xs font-semibold text-emerald-100 mt-2">
              Low end is settled and final. Top end is today's estimate from the
              pool — it moves until the campaign ends.
            </p>
          )}
          {undecided && (
            <p className="text-xs font-semibold text-emerald-100 mt-2">
              Every test you log earns points. Stack them up and fight for the top —
              when the admin sets the money, your points decide your share.
            </p>
          )}
          <div className="text-sm font-semibold text-emerald-50 mt-2">
            {cases} test{cases === 1 ? '' : 's'} · {standing?.totalXp ?? 0} pts approved
            {standing && cases > 0 ? ` · #${standing.rank}` : ''}
          </div>
          {(standing?.pendingXp ?? 0) > 0 && (
            <div className="mt-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-sm font-extrabold text-amber-950 shadow-sm"
                title="Points on logs waiting for your admin's review — they join your score once approved"
              >
                +{standing!.pendingXp} pts pending review
              </span>
            </div>
          )}
          {moneyHidden && !locked && (
            <p className="text-xs font-semibold text-emerald-100 mt-2">
              {manual
                ? 'Your final payout is revealed when the campaign ends.'
                : "Today's share is revealed when the day closes."}
            </p>
          )}
          {moneyHidden && locked && (
            <p className="text-xs font-semibold text-emerald-100 mt-2">
              Campaign closed. This payout is final.
            </p>
          )}
          {shared && !undecided && (!moneyHidden || locked) && (settled > 0 || today > 0 || (standing?.performanceShare ?? 0) > 0) && (
            <div className="flex flex-wrap gap-1.5 mt-2.5 text-[11px] sm:text-xs font-semibold">
              {settled > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-white/15" title="From days that are already over. These no longer change.">
                  Settled {moneyHidden ? finalFmt(settled) : fmt(settled)}
                </span>
              )}
              {!locked && (
                <span className="px-2.5 py-1 rounded-full bg-white/15" title="Splits between everyone who logs today; it grows as they log.">
                  Today {moneyHidden ? finalFmt(today) : fmt(today)} · {todayLogged} logged so far
                </span>
              )}
              {(standing?.performanceShare ?? 0) > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-white/15" title="Shared by points; it moves until the campaign ends.">
                  Bonus {moneyHidden ? finalFmt(standing?.performanceShare ?? 0) : fmt(standing?.performanceShare ?? 0)}
                </span>
              )}
            </div>
          )}
          {standing && <RuleChecklist standing={standing} />}
        </div>
        <div className="flex flex-col items-stretch sm:items-end gap-1.5">
          {!locked && !waiting && (
            <button
              type="button"
              onClick={onLog}
              className="min-h-[48px] px-5 py-2.5 bg-white text-emerald-800 hover:bg-emerald-50 text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer spring-btn"
            >
              <Plus className="w-4 h-4" />
              Log a test
            </button>
          )}
          <span className="text-xs font-semibold text-emerald-100">{nextStep}</span>
        </div>
      </div>
    </section>
  );
}

/** "Bugs 7/10 · Days 3/7 · Improvement 0/1" for the bonus pot. */
export function RuleChecklist({standing}: {standing: TesterStanding}) {
  return (
    <div className="mt-3">
      <div className="text-[11px] font-semibold text-emerald-100 mb-1.5">
        {standing.qualifiesForPerformance ? 'You share the bonus pot ✓' : 'To share the bonus pot'}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {standing.ruleChecks.map((r) => (
          <span
            key={r.key}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              r.ok ? 'bg-white text-emerald-800' : 'bg-white/15 text-white'
            }`}
          >
            {r.ok ? '✓ ' : ''}
            {r.label} {Math.min(r.have, r.need)}/{r.need}
          </span>
        ))}
      </div>
    </div>
  );
}
