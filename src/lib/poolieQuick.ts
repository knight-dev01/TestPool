/**
 * Poolie's instant answers: common questions answered in the browser from the
 * loaded campaign, with no AI request (so under a second, and free).
 */
import type {Campaign} from '../types/testpool.ts';
import {fixStatusLabel} from './fixStatus.ts';

// Common questions answered in the browser from the loaded campaign: no AI
// request, so they come back at once and use none of the provider's limit.

export type QuickKind = 'overview' | 'failed_out' | 'retest';
export const QUICK: {kind: QuickKind; label: string}[] = [
  {kind: 'overview', label: 'Overview of this campaign'},
  {kind: 'failed_out', label: 'Failed issues not in the gap register'},
  {kind: 'retest', label: 'Fixed, waiting for retesting'},
];
export const AI_SUGGESTIONS = ['Here is the gap register — match its QAT IDs to the logs:', 'Summarise the QAT sheet for today.'];

const reviewLabel: Record<string, string> = {approved: 'approved', pending: 'in review', changes: 'sent back', rejected: 'rejected'};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const idKey = (id: string) => id.toUpperCase().replace(/[\s_-]/g, '');
const logLine = (l: Campaign['logs'][number]) =>
  `- **${l.testCaseId}** · ${l.testerName} · ${l.testResult}${l.testResult === 'Fail' ? ` (${l.severity})` : ''} · ${reviewLabel[l.reviewStatus || 'approved'] ?? l.reviewStatus}${
    l.fixStatus ? ` · ${fixStatusLabel(l.fixStatus)}` : ''
  }${l.gap ? ` · gap: ${l.gap.phase ? `phase ${l.gap.phase}, ` : ''}${l.gap.ref}` : ''}`;
const listLogs = (logs: Campaign['logs'], max = 40) =>
  [...logs.slice(0, max).map(logLine), ...(logs.length > max ? [`…and ${logs.length - max} more (use the filters on this page to see them all).`] : [])].join('\n');

export function quickAnswer(kind: QuickKind, c: Campaign): string {
  const logs = c.logs;
  const failed = logs.filter((l) => l.testResult === 'Fail');
  if (kind === 'overview') {
    const count = (pred: (l: Campaign['logs'][number]) => boolean) => logs.filter(pred).length;
    const testers = c.testers.filter((t) => t.role !== 'admin').length;
    return [
      `**${c.name}** · ${c.startDate} to ${c.endDate || 'open'} · ${plural(testers, 'tester')}`,
      `**${plural(logs.length, 'log')}**: ${count((l) => l.testResult === 'Pass')} pass, ${failed.length} fail${
        count((l) => l.testResult !== 'Pass' && l.testResult !== 'Fail') ? `, ${count((l) => l.testResult !== 'Pass' && l.testResult !== 'Fail')} other` : ''
      }.`,
      `**Review**: ${count((l) => (l.reviewStatus || 'approved') === 'approved')} approved, ${count((l) => l.reviewStatus === 'pending')} in review, ${count(
        (l) => l.reviewStatus === 'changes',
      )} sent back, ${count((l) => l.reviewStatus === 'rejected')} rejected.`,
      `**Fix status**: ${count((l) => l.fixStatus === 'in_progress')} correction in progress, ${count((l) => l.fixStatus === 'retest')} fixed – requires retesting, ${count(
        (l) => l.fixStatus === 'closed',
      )} corrected and finalised.`,
      `**Gap register**: ${plural(count((l) => !!l.gap), 'log')} in it; ${plural(failed.filter((l) => !l.gap).length, 'failed issue')} not in it.`,
    ].join('\n');
  }
  if (kind === 'failed_out') {
    const out = failed.filter((l) => !l.gap);
    if (!out.length) return 'Every failed issue is in the gap register.';
    return `**${plural(out.length, 'failed issue')} not in the gap register:**\n${listLogs(out)}`;
  }
  const retest = logs.filter((l) => l.fixStatus === 'retest');
  if (!retest.length) return 'No issues are marked “Fixed – requires retesting” yet.';
  return `**${plural(retest.length, 'issue')} fixed and waiting for retesting:**\n${listLogs(retest)}`;
}

/** QAT-ID-shaped words in pasted text (TC-070, OWN-004, SD3…), in order, once each. */
export function idsIn(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(/\b[A-Z]{1,6}[-_ ]?\d{1,5}\b/g)) {
    const k = idKey(m[0]);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(m[0].replace(/[_ ]/, '-'));
    }
  }
  return out;
}

export function matchIds(text: string, c: Campaign): string {
  const ids = idsIn(text);
  if (!ids.length) return 'I found no QAT IDs in that text.';
  const byId = new Map<string, Campaign['logs']>();
  for (const l of c.logs) {
    const k = idKey(l.testCaseId || '');
    byId.set(k, [...(byId.get(k) ?? []), l]);
  }
  const found = ids.filter((id) => byId.has(idKey(id)));
  const missing = ids.filter((id) => !byId.has(idKey(id)));
  const several = found.filter((id) => (byId.get(idKey(id))?.length ?? 0) > 1);
  const parts = [`**${plural(ids.length, 'ID')} found in the text: ${found.length} matched, ${missing.length} not found.**`];
  if (missing.length) parts.push(`**Not found** (check these): ${missing.join(', ')}`);
  if (several.length) parts.push(`**More than one log** (decide which one): ${several.map((id) => `${id} (${byId.get(idKey(id))!.length})`).join(', ')}`);
  if (found.length) parts.push(`**Matched logs:**\n${listLogs(found.flatMap((id) => byId.get(idKey(id)) ?? []), 60)}`);
  parts.push('To mark them in the gap register or change their status, ask me to (that part uses the AI and needs your Confirm).');
  return parts.join('\n\n');
}
