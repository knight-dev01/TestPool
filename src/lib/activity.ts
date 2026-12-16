/**
 * A campaign's activity, shared by the Activity panel and the admin's live
 * "Today" feed: submissions come from the logs themselves (kept for good),
 * other changes (imports, reviews, link requests…) from the notifications.
 */
import type {Campaign, TestLog} from '../types/testpool.ts';

export interface ActivityEntry {
  id: string;
  at: string;
  kind: 'submission' | 'update';
  message: string;
  driveUrl?: string;
  /** For logs: the day the test was for (can differ from when it was sent). */
  testDay?: string;
  review?: string;
  log?: TestLog;
}

/** Local calendar day (YYYY-MM-DD) of an ISO time. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Today · Wed 16 Dec", "Yesterday · Tue 15 Dec", or "Mon 14 Dec". */
export function dayHeading(day: string): string {
  const today = localDay(new Date().toISOString());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = localDay(y.toISOString());
  const label = new Date(`${day}T12:00:00`).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'});
  return day === today ? `Today · ${label}` : day === yesterday ? `Yesterday · ${label}` : label;
}

export function buildActivity(campaign: Campaign): ActivityEntry[] {
  const fromLogs: ActivityEntry[] = campaign.logs.map((l) => ({
    id: `log-${l.id}`,
    at: l.createdAt,
    kind: 'submission',
    testDay: l.date,
    log: l,
    message: `${l.testerName} submitted ${l.testCaseId}${l.testTitle ? ` · ${l.testTitle}` : ''} (${l.testResult}${
      l.severity && l.severity !== 'None' ? ` · ${l.severity}` : ''
    })`,
    ...(l.screenshotUrl && /^https?:\/\//.test(l.screenshotUrl) ? {driveUrl: l.screenshotUrl} : {}),
    review: l.reviewStatus ?? 'approved',
  }));
  const fromNotes: ActivityEntry[] = (campaign.notifications ?? [])
    .filter((n) => n.type !== 'evidence_added') // the log itself is listed above
    .map((n) => ({id: n.id, at: n.createdAt, kind: 'update', message: n.message, ...(n.driveUrl ? {driveUrl: n.driveUrl} : {})}));
  return [...fromLogs, ...fromNotes].sort((a, b) => b.at.localeCompare(a.at));
}

/** Entries grouped by the day they happened, newest day first. */
export function groupByDay(entries: ActivityEntry[]): {day: string; entries: ActivityEntry[]}[] {
  const out: {day: string; entries: ActivityEntry[]}[] = [];
  for (const e of entries) {
    const day = localDay(e.at);
    const last = out[out.length - 1];
    if (last && last.day === day) last.entries.push(e);
    else out.push({day, entries: [e]});
  }
  return out;
}

export const REVIEW_LABEL: Record<string, {label: string; cls: string}> = {
  pending: {label: 'Waiting', cls: 'bg-amber-100 text-amber-900'},
  approved: {label: 'Approved', cls: 'bg-emerald-100 text-emerald-800'},
  rejected: {label: 'Not approved', cls: 'bg-rose-100 text-rose-800'},
  changes: {label: 'Sent back', cls: 'bg-sky-100 text-sky-800'},
};
