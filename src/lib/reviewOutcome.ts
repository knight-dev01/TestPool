/**
 * Review filters for logs: where each log stands after review, combining the
 * review state, the result and (for failed issues) whether it was corrected.
 * "Reviewed" means finalized; logs from before reviews existed count as finalized.
 */
import type {TestLog} from '../types/testpool.ts';

export type ReviewOutcome =
  | 'all'
  | 'pending'
  | 'pass'
  | 'fail'
  | 'fail_fixed'
  | 'fail_open'
  | 'sent_back'
  | 'approved';

/** Values a link may carry (older links used rejected/changes/fix for "sent back"). */
export const REVIEW_OUTCOME_VALUES = [
  'all',
  'pending',
  'pass',
  'fail',
  'fail_fixed',
  'fail_open',
  'sent_back',
  'approved',
  'fix',
  'rejected',
  'changes',
] as const;

export function normalizeReviewOutcome(v: string): ReviewOutcome {
  if (v === 'fix' || v === 'rejected' || v === 'changes') return 'sent_back';
  return (REVIEW_OUTCOME_VALUES as readonly string[]).includes(v) ? (v as ReviewOutcome) : 'all';
}

/** The filter chips, in order. `approved` stays as a link value only. */
export const REVIEW_OUTCOMES: Array<{key: ReviewOutcome; label: string; hint: string}> = [
  {key: 'pending', label: 'Not yet reviewed', hint: 'Waiting for review'},
  {key: 'pass', label: 'Reviewed – Pass', hint: 'Finalized, result Pass'},
  {key: 'fail', label: 'Reviewed – Fail', hint: 'Finalized, result Fail'},
  {key: 'fail_fixed', label: 'Reviewed – Failed & corrected', hint: 'Finalized Fail, fix status “Corrected and finalised”'},
  {
    key: 'fail_open',
    label: 'Reviewed – Failed & not yet corrected',
    hint: 'Finalized Fail with no fix status, correction in progress, or fixed but waiting for retesting',
  },
  {key: 'sent_back', label: 'Sent back to tester', hint: 'Reviewed and returned for changes, or rejected'},
  {key: 'all', label: 'All', hint: 'Every log'},
];

export function reviewStateOf(l: TestLog): string {
  return l.reviewStatus || 'approved';
}

export function matchesReviewOutcome(l: TestLog, f: ReviewOutcome): boolean {
  const s = reviewStateOf(l);
  switch (f) {
    case 'all':
      return true;
    case 'pending':
      return s === 'pending';
    case 'sent_back':
      return s === 'changes' || s === 'rejected';
    case 'approved':
      return s === 'approved';
    case 'pass':
      return s === 'approved' && l.testResult === 'Pass';
    case 'fail':
      return s === 'approved' && l.testResult === 'Fail';
    case 'fail_fixed':
      return s === 'approved' && l.testResult === 'Fail' && l.fixStatus === 'closed';
    case 'fail_open':
      return s === 'approved' && l.testResult === 'Fail' && l.fixStatus !== 'closed';
  }
}

export function reviewOutcomeCounts(logs: TestLog[]): Record<ReviewOutcome, number> {
  const c: Record<ReviewOutcome, number> = {
    all: logs.length,
    pending: 0,
    pass: 0,
    fail: 0,
    fail_fixed: 0,
    fail_open: 0,
    sent_back: 0,
    approved: 0,
  };
  for (const l of logs) {
    for (const k of ['pending', 'pass', 'fail', 'fail_fixed', 'fail_open', 'sent_back', 'approved'] as const) {
      if (matchesReviewOutcome(l, k)) c[k] += 1;
    }
  }
  return c;
}
