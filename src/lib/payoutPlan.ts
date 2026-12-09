import type {PointsConfig} from '../types/testpool.ts';
import {DEFAULT_POINTS_CONFIG} from './seed.ts';

/** The money and rules side of a campaign. */
export interface PayoutSettings {
  totalPool: number;
  dailyRate: number;
  maxParticipation: number;
  streakBonus: number;
  roundingStep: number;
  minDaysToQualify: number;
  minCasesToQualify: number;
  minBugsToQualify: number;
  minLogsPerDay: number;
  minImprovementsToQualify: number;
  /** If nobody meets the rules: share the bonus pot by points, or keep it. */
  unclaimedPot: 'share' | 'keep';
  /** 'shared': dailyPot split among that day's loggers. 'fixed': dailyRate each. */
  allowanceMode: 'fixed' | 'shared';
  dailyPot: number;
  pointsConfig: PointsConfig;
}

/** Share of the pool paid as the daily allowance; the rest is the bonus pot. */
export const ALLOWANCE_SHARE = 0.4;

const floorTo = (v: number, step: number) => (step > 0 ? Math.floor(v / step) * step : Math.floor(v));

/**
 * Recommended settings for a pool. Sized for the most testers allowed, so
 * the daily allowance can never use more than its share of the pool.
 */
export function recommendPayout(input: {pool: number; maxTesters: number; days: number}): PayoutSettings {
  const pool = Math.max(0, Math.round(input.pool || 0));
  const testers = Math.max(1, Math.round(input.maxTesters || 1));
  const days = Math.max(1, Math.round(input.days || 1));
  const perHead = pool / testers;
  const perDay = (perHead * ALLOWANCE_SHARE) / days;
  const dailyRate = floorTo(perDay, perDay < 500 ? 10 : perDay < 5000 ? 50 : 100);
  const minBugs = Math.max(3, Math.ceil((days * 10) / 7));
  const dailyPot = floorTo((pool * ALLOWANCE_SHARE) / days, 10);
  return {
    totalPool: pool,
    dailyRate,
    maxParticipation: dailyRate * days,
    streakBonus: 50,
    // Shared-pot slices are uneven amounts, so round finely.
    roundingStep: 10,
    minDaysToQualify: days,
    minCasesToQualify: minBugs,
    minBugsToQualify: minBugs,
    minLogsPerDay: 1,
    minImprovementsToQualify: 1,
    unclaimedPot: 'share',
    allowanceMode: 'shared',
    dailyPot,
    pointsConfig: {...DEFAULT_POINTS_CONFIG},
  };
}

export interface PlanCheck {
  /** Allowance one tester gets for logging every day. */
  allowancePerTester: number;
  /** Allowance if every allowed tester logs every day. */
  allowanceBudget: number;
  /** Bonus pot left in that case (smallest it can be). */
  bonusPotMin: number;
  /** Each tester's share if everyone qualifies with equal points. */
  equalShare: number;
  problems: string[];
  warnings: string[];
}

/** Works out what custom settings mean, and catches the edge cases. */
export function checkPayout(
  s: Pick<PayoutSettings, 'totalPool' | 'dailyRate' | 'maxParticipation' | 'roundingStep' | 'minDaysToQualify' | 'minBugsToQualify' | 'minLogsPerDay'> &
    Partial<Pick<PayoutSettings, 'allowanceMode' | 'dailyPot'>>,
  maxTesters: number,
  days: number,
  fmt: (n: number) => string,
): PlanCheck {
  const testers = Math.max(1, maxTesters);
  const shared = s.allowanceMode === 'shared';
  // Shared pot: the whole run's pot, and each tester's slice if everyone logs daily.
  const allowanceBudget = shared
    ? (s.dailyPot ?? 0) * days
    : Math.min(s.dailyRate * days, s.maxParticipation || s.dailyRate * days) * testers;
  const allowancePerTester = allowanceBudget / testers;
  const bonusPotMin = s.totalPool - allowanceBudget;
  const problems: string[] = [];
  const warnings: string[] = [];
  if (s.totalPool <= 0) problems.push('Set a pool above zero.');
  if (s.dailyRate < 0) problems.push('The daily allowance can\'t be negative.');
  if (shared && bonusPotMin < 0) {
    problems.push(
      `A ${fmt(s.dailyPot ?? 0)} daily pot for ${days} days is ${fmt(allowanceBudget)}, more than the ${fmt(s.totalPool)} pool. Lower it to ${fmt(floorTo(s.totalPool / days, 10))} or less.`,
    );
  } else if (bonusPotMin < 0) {
    problems.push(
      `If all ${testers} testers log every day, the allowance costs ${fmt(allowanceBudget)}, more than the ${fmt(s.totalPool)} pool. Lower the daily allowance to ${fmt(floorTo(s.totalPool / testers / days, 10))} or less.`,
    );
  } else if (s.totalPool > 0 && bonusPotMin < s.totalPool * 0.2) {
    warnings.push('Less than 20% of the pool is left for the bonus pot, so doing more barely pays more.');
  }
  if (!shared && s.maxParticipation > 0 && s.maxParticipation < s.dailyRate * days) {
    warnings.push(`The allowance cap (${fmt(s.maxParticipation)}) stops it before the last day.`);
  }
  if (s.minDaysToQualify > days) {
    problems.push(`Nobody can log on ${s.minDaysToQualify} days in a ${days}-day campaign.`);
  }
  if (s.minLogsPerDay > 0 && s.minBugsToQualify > 0 && s.minLogsPerDay * days < s.minBugsToQualify) {
    warnings.push(`${s.minBugsToQualify} bugs in ${days} days means some days need more than ${s.minLogsPerDay} log.`);
  }
  const equalShare = s.totalPool / testers;
  if (s.roundingStep > 0 && s.roundingStep > equalShare / 4) {
    warnings.push(`Rounding to ${fmt(s.roundingStep)} is large next to a ${fmt(Math.round(equalShare))} share; small differences will vanish.`);
  }
  return {allowancePerTester, allowanceBudget, bonusPotMin, equalShare, problems, warnings};
}
