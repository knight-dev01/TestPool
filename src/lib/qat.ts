/**
 * QAT tracking sheet: one row per tester per day, worked out from the
 * assignments and approved logs, so the admin only has to look and approve.
 *
 *   QAT Count        all cases assigned to the tester up to that day
 *   Brought Forward  cases not done by the end of the day before
 *   Additions        cases assigned that day (imported or added per tester;
 *                    legacy manual "+ cases" numbers stay frozen and counted
 *                    so old days don't change, but can't be added any more)
 *   Available        Brought Forward + Additions
 *   Done             assigned cases approved that day (first approval only);
 *                    the tester's own extra cases are counted in `extras`
 *   Carried Forward  Available - assigned cases done (never below 0)
 *   Pass / Fail      approved, non-duplicate passes / bugs that day
 *   Points           approved points that day
 *   % Completion     assigned cases done so far / cases assigned so far
 */
import {addDaysToDateStr, calculateLogXp, isLogCounted} from './calculate.ts';
import type {AssignedTask, Campaign, TestLog} from '../types/testpool.ts';

export interface QatRow {
  testerId: string;
  name: string;
  qatCount: number;
  broughtForward: number;
  additions: number;
  available: number;
  done: number;
  carriedForward: number;
  pass: number;
  fail: number;
  remark: string;
  points: number;
  /** 0–100, or null when nothing is assigned. */
  completion: number | null;
  /** Approved cases done that day that weren't assigned (testers' own extras). */
  extras: number;
}

type QatCampaign = Pick<
  Campaign,
  'testers' | 'logs' | 'assignments' | 'startDate' | 'pointsConfig' | 'qatNotes'
>;

/** The day a task counts as assigned. */
function assignedDay(c: QatCampaign, assignedOn?: string): string {
  return assignedOn && assignedOn > c.startDate ? assignedOn : c.startDate;
}

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

type CaseTask = Pick<AssignedTask, 'id' | 'title' | 'caseId'>;

/**
 * Which test case a log is for. Log IDs (TC-001…) are numbered per log, so a
 * case is known by the assigned task it was logged from, else by an assigned
 * task with the same title or case ID, else by its own title.
 */
export function caseKeyOf(
  log: Pick<TestLog, 'assignmentTaskId' | 'testTitle'>,
  tasks: CaseTask[],
): string {
  if (log.assignmentTaskId && tasks.some((t) => t.id === log.assignmentTaskId)) {
    return `task:${log.assignmentTaskId}`;
  }
  const title = norm(log.testTitle || '');
  const match = tasks.find((t) => norm(t.title) === title || (t.caseId && norm(t.caseId) === title));
  if (match) return `task:${match.id}`;
  return `title:${title}`;
}

/** First approval date of each test case (repeat logs don't count twice). */
function firstDoneByCase(logs: TestLog[], tasks: CaseTask[]): Map<string, {date: string; log: TestLog}> {
  const byCase = new Map<string, {date: string; log: TestLog}>();
  for (const l of [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))) {
    const key = caseKeyOf(l, tasks);
    if (!byCase.has(key)) byCase.set(key, {date: l.date, log: l});
  }
  return byCase;
}

export function qatRowsForDay(c: QatCampaign, day: string): QatRow[] {
  return c.testers
    .filter((t) => t.role !== 'admin')
    .map((t) => {
      const tasks = c.assignments?.[t.id]?.tasks ?? [];
      const notes = c.qatNotes?.[t.id] ?? {};
      const extraUpTo = (d: string) =>
        Object.entries(notes).reduce((n, [k, v]) => (k <= d ? n + (v.additions ?? 0) : n), 0);
      const assignedUpTo = (d: string) =>
        tasks.filter((x) => assignedDay(c, x.assignedOn) <= d).length + extraUpTo(d);

      const approved = c.logs.filter((l) => l.testerId === t.id && isLogCounted(l));
      const firsts = firstDoneByCase(approved, tasks);
      // Only assigned cases move Brought/Carried Forward and % Completion;
      // the tester's own extra cases still show in Done.
      const isAssigned = (k: string) => k.startsWith('task:');
      const doneUpTo = (d: string) =>
        [...firsts.entries()].filter(([k, f]) => f.date <= d && isAssigned(k)).length;
      const doneOn = [...firsts.entries()].filter(([, f]) => f.date === day);
      const doneAssignedOn = doneOn.filter(([k]) => isAssigned(k)).length;

      const prev = addDaysToDateStr(day, -1);
      const broughtForward = day <= c.startDate ? 0 : Math.max(0, assignedUpTo(prev) - doneUpTo(prev));
      const additions = assignedUpTo(day) - (day <= c.startDate ? 0 : assignedUpTo(prev));
      const available = broughtForward + additions;
      const done = doneAssignedOn;
      const dayLogs = approved.filter((l) => l.date === day);
      const qatCount = assignedUpTo(day);
      return {
        testerId: t.id,
        name: t.name,
        qatCount,
        broughtForward,
        additions,
        available,
        done,
        carriedForward: Math.max(0, available - done),
        pass: dayLogs.filter((l) => l.testResult === 'Pass' && !l.isDuplicate).length,
        fail: dayLogs.filter((l) => l.testResult === 'Fail' && !l.isDuplicate && l.severity !== 'Improvement').length,
        remark: notes[day]?.remark ?? '',
        points: dayLogs.reduce(
          (n, l) => n + calculateLogXp(l.testResult, l.severity, l.isDuplicate, c.pointsConfig, l.manualXp),
          0,
        ),
        completion: qatCount > 0 ? Math.min(100, Math.round((doneUpTo(day) / qatCount) * 100)) : null,
        extras: doneOn.filter(([k]) => !isAssigned(k)).length,
      };
    });
}

/**
 * Pass-spam guard: how many more passes this tester can log on `day`.
 * Null when nothing is assigned (no cap). Counts passes logged that day
 * (approved or waiting), against the cases available that day.
 */
export function passesLeftToday(c: QatCampaign, testerId: string, day: string): number | null {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  if (tasks.length === 0) return null;
  const row = qatRowsForDay(c, day).find((r) => r.testerId === testerId);
  if (!row) return null;
  const passesToday = c.logs.filter(
    (l) =>
      l.testerId === testerId &&
      l.date === day &&
      l.testResult === 'Pass' &&
      !l.isDuplicate &&
      l.reviewStatus !== 'rejected',
  ).length;
  return Math.max(0, row.available - passesToday);
}

/** A repeat pass: this tester already passed this case (and it wasn't rejected). */
export function isRepeatPass(
  logs: TestLog[],
  testerId: string,
  log: Pick<TestLog, 'assignmentTaskId' | 'testTitle'>,
  tasks: CaseTask[],
): boolean {
  const key = caseKeyOf(log, tasks);
  if (key === 'title:') return false;
  return logs.some(
    (l) =>
      l.testerId === testerId &&
      l.testResult === 'Pass' &&
      l.reviewStatus !== 'rejected' &&
      caseKeyOf(l, tasks) === key,
  );
}
