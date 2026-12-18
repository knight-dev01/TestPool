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
  /** Assigned cases approved up to and including this day. */
  doneToDate: number;
  /** Assigned cases logged but still waiting for the admin's review. */
  waiting: number;
  /** Everything the tester logged for that day, approved or not (rejected excluded). */
  logged: number;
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

type CaseTask = Pick<AssignedTask, 'id' | 'title' | 'caseId' | 'assignedOn' | 'sourceCaseId'>;

/**
 * Which assigned task a log belongs to, for the normal log form (no
 * "Log this" click): a log whose testCaseId is the case's document ID
 * (TC-101…) or the task's display ID, or that carries the task title in its
 * testTitle, counts for that case. Title matches only claim a case when
 * exactly one unclaimed task carries that title, so two cases sharing a
 * title can't steal each other's logs by title alone.
 */
export function matchAssignedTask<T extends CaseTask>(
  log: Pick<TestLog, 'testCaseId' | 'testTitle'>,
  tasks: T[],
  claimedTaskIds: ReadonlySet<string> = new Set(),
): T | undefined {
  const wantedId = norm(log.testCaseId || '');
  if (wantedId) {
    const byId = tasks.find(
      (t) => norm(t.caseId || '') === wantedId || norm(t.sourceCaseId || '') === wantedId,
    );
    if (byId) return byId;
    const byDisplay = tasks.find((t) => norm(t.caseId || t.sourceCaseId || '') === wantedId);
    if (byDisplay) return byDisplay;
  }
  const title = norm(log.testTitle || '');
  if (!title) return undefined;
  const byTitle = tasks.filter((t) => norm(t.title) === title);
  if (byTitle.length === 1 && !claimedTaskIds.has(byTitle[0].id)) return byTitle[0];
  const byCaseIdTitle = tasks.filter((t) => t.caseId && norm(t.caseId) === title);
  if (byCaseIdTitle.length === 1) return byCaseIdTitle[0];
  return undefined;
}

/**
 * Which test case a log is for. Log IDs (TC-001…) are numbered per log, so a
 * case is known by the assigned task it was logged from, else by an assigned
 * task with the same title or case ID, else by its own title.
 */
export function caseKeyOf(
  log: Pick<TestLog, 'assignmentTaskId' | 'testTitle' | 'testCaseId'>,
  tasks: CaseTask[],
): string {
  if (log.assignmentTaskId && tasks.some((t) => t.id === log.assignmentTaskId)) {
    return `task:${log.assignmentTaskId}`;
  }
  // Document ID first: it disambiguates tasks that share a title.
  const matched = matchAssignedTask(log, tasks);
  if (matched) return `task:${matched.id}`;
  const title = norm(log.testTitle || '');
  const match = tasks.find((t) => norm(t.title) === title || (t.caseId && norm(t.caseId) === title));
  if (match) return `task:${match.id}`;
  return `title:${title}`;
}

/** First approval date of each test case (repeat logs don't count twice). */
function firstDoneByCase(
  logs: TestLog[],
  tasks: CaseTask[],
  keyOf: (l: TestLog) => string = (l) => caseKeyOf(l, tasks),
): Map<string, {date: string; log: TestLog}> {
  const byCase = new Map<string, {date: string; log: TestLog}>();
  for (const l of [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))) {
    const key = keyOf(l);
    if (!byCase.has(key)) byCase.set(key, {date: l.date, log: l});
  }
  return byCase;
}

/**
 * The day a case's first approval counts in the QAT flow. A log can predate
 * its task's assignedOn day (tester logged it, the case was imported later);
 * such work belongs to the assignment day at the earliest — otherwise the
 * case would show as Done before it exists in QAT Count and then again as a
 * fresh Addition still to do.
 */
function effectiveDoneDate(key: string, f: {date: string}, tasks: CaseTask[], c: QatCampaign): string {
  if (!key.startsWith('task:')) return f.date;
  const task = tasks.find((t) => t.id === key.slice(5));
  if (!task) return f.date;
  const day = assignedDay(c, task.assignedOn);
  return f.date < day ? day : f.date;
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

      const myLogs = c.logs.filter((l) => l.testerId === t.id);
      const approved = myLogs.filter((l) => isLogCounted(l));
      // A task's logId pointer is the link "Log this" (and a new normal-form
      // match) records; honour it even if the log itself no longer carries
      // assignmentTaskId, so old links keep counting.
      const linkedTaskByLogId = new Map<string, string>();
      for (const task of tasks) if (task.logId) linkedTaskByLogId.set(task.logId, task.id);
      const keyOfLog = (l: TestLog) =>
        linkedTaskByLogId.has(l.id) ? `task:${linkedTaskByLogId.get(l.id)}` : caseKeyOf(l, tasks);
      const firsts = firstDoneByCase(approved, tasks, keyOfLog);
      // Only assigned cases move Brought/Carried Forward and % Completion;
      // the tester's own extra cases still show in Done.
      const isAssigned = (k: string) => k.startsWith('task:');
      // First approvals, with pre-assignment logs floored at their assignedOn day.
      const effFirsts = new Map(
        [...firsts.entries()].map(([k, f]) => [k, {...f, date: effectiveDoneDate(k, f, tasks, c)}]),
      );
      const doneUpTo = (d: string) =>
        [...effFirsts.entries()].filter(([k, f]) => f.date <= d && isAssigned(k)).length;
      const doneOn = [...effFirsts.entries()].filter(([, f]) => f.date === day);
      const doneAssignedOn = doneOn.filter(([k]) => isAssigned(k)).length;

      // Assigned cases with a log waiting for review (not yet approved), up to this day.
      // A pending log only "waits" once its case is in QAT Count (assignedOn reached).
      const waitingKeys = new Set(
        myLogs
          .filter((l) => l.reviewStatus === 'pending' && l.date <= day)
          .map((l) => keyOfLog(l))
          .filter((k) => {
            if (!isAssigned(k)) return false;
            const task = tasks.find((x) => x.id === k.slice(5));
            if (task && assignedDay(c, task.assignedOn) > day) return false;
            const f = effFirsts.get(k);
            return !(f && f.date <= day);
          }),
      );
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
        doneToDate: doneUpTo(day),
        waiting: waitingKeys.size,
        logged: c.logs.filter((l) => l.testerId === t.id && l.date === day && l.reviewStatus !== 'rejected').length,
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
  log: Pick<TestLog, 'assignmentTaskId' | 'testTitle' | 'testCaseId'>,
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

export type QatStatus = 'no-cases' | 'complete' | 'on-track' | 'behind';

export interface QatOverview {
  assigned: number;
  done: number;
  waiting: number;
  carriedForward: number;
  /** Today's flow, for the visual summary: brought forward + additions = available. */
  broughtForward: number;
  additions: number;
  available: number;
  doneToday: number;
  /** % of assigned cases done (approved) so far, or null with nothing assigned. */
  completion: number | null;
  /** % of the campaign's days gone by on this day: where completion "should" be. */
  expected: number;
  status: QatStatus;
  /** Testers more than 10 points behind the expected %. */
  behind: {testerId: string; name: string; completion: number}[];
}

const dayIndex = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * The QAT at a glance for one day: how much is done, what's waiting for
 * review, and whether the team is on pace for the campaign's dates.
 */
export function qatOverview(rows: QatRow[], c: {startDate: string; endDate?: string}, day: string): QatOverview {
  const assigned = rows.reduce((n, r) => n + r.qatCount, 0);
  const done = rows.reduce((n, r) => n + r.doneToDate, 0);
  const totalDays = c.endDate && c.endDate >= c.startDate ? dayIndex(c.startDate, c.endDate) + 1 : 0;
  const expected = totalDays
    ? Math.min(100, Math.max(0, Math.round(((dayIndex(c.startDate, day) + 1) / totalDays) * 100)))
    : 100;
  const completion = assigned ? Math.min(100, Math.round((done / assigned) * 100)) : null;
  const status: QatStatus =
    completion === null ? 'no-cases' : completion >= 100 ? 'complete' : completion >= expected - 10 ? 'on-track' : 'behind';
  return {
    assigned,
    done,
    waiting: rows.reduce((n, r) => n + r.waiting, 0),
    carriedForward: rows.reduce((n, r) => n + r.carriedForward, 0),
    broughtForward: rows.reduce((n, r) => n + r.broughtForward, 0),
    additions: rows.reduce((n, r) => n + r.additions, 0),
    available: rows.reduce((n, r) => n + r.available, 0),
    doneToday: rows.reduce((n, r) => n + r.done, 0),
    completion,
    expected,
    status,
    behind: rows
      .filter((r) => r.completion !== null && r.completion < 100 && r.completion < expected - 10)
      .map((r) => ({testerId: r.testerId, name: r.name, completion: r.completion as number})),
  };
}

/** Plain-language explanation of every QAT column (shown to admins and testers). */
export const QAT_COLUMN_HELP: [string, string][] = [
  ['QAT Count', 'All test cases assigned to the tester up to that day.'],
  ['QAT Brought Forward', 'Assigned cases still not done at the end of the day before.'],
  ['Additions', 'New cases assigned that day (imported or added per tester).'],
  ['Available', 'Brought Forward + Additions: what there is to do that day.'],
  ['Logged', 'Everything the tester logged for that day, approved or still waiting (not counted until approved).'],
  ['Waiting Review', 'Assigned cases the tester logged but an admin has not approved yet. They join QAT Done and % Completion once approved.'],
  ['QAT Done', 'Assigned cases approved that day. Each case counts once, on the day it is first approved.'],
  ['Own Cases', 'Cases the tester logged that were not assigned to them. They earn points but never count toward QAT Done, Carried Forward or %.'],
  ['Carried Forward', 'Available − QAT Done: moves to the next day as Brought Forward.'],
  ['Pass Count', 'Approved passes that day (repeat passes of the same case don’t count).'],
  ['Fail Count', 'Approved bugs found that day.'],
  ['Remark', 'The admin’s note for that tester and day (optional).'],
  ['Pts Earned', 'Points from that day’s approved logs.'],
  ['Percentage Completion', 'Assigned cases done so far ÷ QAT Count. Waiting-for-review cases count once approved.'],
];
