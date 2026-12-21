/**
 * Fix tracking for failed issues: where each one is between correction,
 * retesting and closure, and whether it is in the gap register.
 */
import type {LogFixStatus, TestLog} from '../types/testpool.ts';

export const FIX_STATUSES: LogFixStatus[] = ['in_progress', 'retest', 'closed'];

export const FIX_STATUS_LABEL: Record<LogFixStatus, string> = {
  in_progress: 'Correction in progress',
  retest: 'Fixed – requires retesting',
  closed: 'Corrected and finalised',
};

export function fixStatusLabel(s: LogFixStatus | undefined | null): string {
  return s ? FIX_STATUS_LABEL[s] : 'No fix status';
}

export function isFixStatus(v: unknown): v is LogFixStatus {
  return typeof v === 'string' && (FIX_STATUSES as string[]).includes(v);
}

/** A failed issue the gap register doesn't cover: the ones still to be looked at. */
export function failedOutsideRegister(l: TestLog): boolean {
  return l.testResult === 'Fail' && !l.gap;
}
