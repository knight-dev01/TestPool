/**
 * One vocabulary for money and rules, used on every screen so admins and
 * testers see the same words. Keep labels short; `why` says what it is for.
 */
import type {SharingMode} from '../types/testpool.ts';

export const TERMS = {
  pool: {label: 'Prize pool', why: 'The total you will pay out for this campaign.'},
  dailyPot: {
    label: 'Daily pot',
    why: 'Money for showing up. Each day is split equally between the testers who log that day, so people keep testing every day.',
  },
  dailyPay: {label: 'Daily pay', why: 'A set amount each tester earns for every day they log.'},
  bonusPot: {
    label: 'Bonus pot',
    why: 'Money for the best work. Shared by points among testers who reach the bonus targets.',
  },
  targets: {
    label: 'Bonus targets',
    why: 'What a tester must reach to share the bonus pot. They stop anyone collecting the bonus without real effort.',
  },
  points: {label: 'Points', why: 'Each test scores points; bigger bugs score more. Points decide the size of each bonus share.'},
  payout: {label: 'Payout', why: 'What each tester gets: their daily pot money plus their bonus share.'},
} as const;

export const PAYOUT_METHODS: Record<SharingMode, {label: string; short: string; desc: string}> = {
  auto: {
    label: 'Worked out for you',
    short: 'Automatic',
    desc: 'Recommended. Daily pot for showing up, plus a share of the bonus pot by points.',
  },
  manual_percent: {
    label: 'Set percentages',
    short: 'Set percentages',
    desc: 'You give each tester a percentage of the prize pool.',
  },
  manual_amount: {
    label: 'Set amounts',
    short: 'Set amounts',
    desc: 'You type each tester’s amount yourself.',
  },
};

export function payoutMethodLabel(mode: SharingMode | undefined): string {
  return PAYOUT_METHODS[mode ?? 'auto'].short;
}
