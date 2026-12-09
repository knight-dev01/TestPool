import {Plus} from 'lucide-react';
import {formatCurrency, isAwaitingStart} from '../lib/calculate.ts';
import type {Campaign, TesterStanding} from '../types/testpool.ts';

/** Tester Overview headline: what they've earned, and the next step. */
export function EarningsHero({
  campaign,
  standing,
  locked,
  onLog,
}: {
  campaign: Campaign;
  standing?: TesterStanding;
  locked: boolean;
  onLog: () => void;
}) {
  const earned = standing?.roundedPayout ?? 0;
  const cases = standing?.casesCount ?? 0;
  const days = standing?.daysLogged ?? 0;
  const casesLeft = Math.max(0, campaign.minCasesToQualify - cases);
  const daysLeft = Math.max(0, campaign.minDaysToQualify - days);
  const waiting = isAwaitingStart(campaign);
  const nextStep = waiting
    ? 'Waiting for the admin to start'
    : locked
      ? 'Campaign closed'
      : standing?.loggedToday
        ? 'Logged today. Keep going for more.'
        : 'Log a test today to keep your streak';
  return (
    <section className="rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 text-white p-5 sm:p-6 shadow-lg mb-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
            Earned so far
          </div>
          <div className="font-mono-num text-4xl sm:text-5xl font-extrabold leading-none mt-1.5">
            {formatCurrency(earned, campaign.currency)}
          </div>
          <div className="text-sm font-semibold text-emerald-50 mt-2">
            {cases} test{cases === 1 ? '' : 's'} · {standing?.totalXp ?? 0} pts
            {standing && cases > 0 ? ` · #${standing.rank}` : ''}
          </div>
          {!standing?.qualifiesForPerformance && (casesLeft > 0 || daysLeft > 0) && (
            <div className="text-xs text-emerald-100 mt-1">
              {[
                casesLeft > 0 ? `${casesLeft} more test${casesLeft === 1 ? '' : 's'}` : '',
                daysLeft > 0 ? `${daysLeft} more day${daysLeft === 1 ? '' : 's'}` : '',
              ]
                .filter(Boolean)
                .join(' and ')}{' '}
              to qualify for the bonus pot
            </div>
          )}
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
