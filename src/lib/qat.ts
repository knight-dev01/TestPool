/**
 * QAT tracking sheet: one row per tester per day, worked out from the
 * assignments and finalized logs, so the admin only has to look and approve.
 *
 *   QAT Count        all cases assigned to the tester up to that day
 *   Brought Forward  cases not done by the end of the day before
 *   Additions        cases assigned that day (imported or added per tester;
 *                    legacy manual "+ cases" numbers stay frozen and counted
 *                    so old days don't change, but can't be added any more)
 *   Available        Brought Forward + Additions
 *   Done             assigned cases done that day (the tester's work day),
 *                    counted once per case. What counts as done is an admin
 *                    setting: by default only finalized (approved) logs count;
 *                    with qatDoneWhenLogged, being logged counts as done
 *                    whether approved yet or not (a log sent back for a fix
 *                    drops out until resubmitted). Own cases are in `extras`
 *   Carried Forward  Available - assigned cases done (never below 0)
 *   Pass / Fail      non-duplicate passes / bugs that day, on the same basis
 *                    as Done (logged when qatDoneWhenLogged, else approved)
 *   Points           that day's points: approved logs by default, or submitted
 *                    logs (provisional, not final) with qatPointsWhenSubmitted.
 *                    Standings/payouts are always approved-only
 *   % Completion     assigned cases done so far / cases assigned so far
 *
 * One lifecycle for a QA log: Logged → In review → Finalized, with
 * "Fix needed" looping back to Logged. Old stored values map onto it:
 * approved→Finalized, pending→In review, changes/rejected→Fix needed
 * (rejected logs stay out of every count, as before).
 */
import {addDaysToDateStr, calculateLogXp, isLogCounted} from './calculate.ts';
import type {AssignedTask, Campaign, TestLog} from '../types/testpool.ts';

/** One lifecycle for a QA log. Old stored values map onto it (see below). */
export type LogStage = 'logged' | 'review' | 'finalized' | 'fix';

/** Old reviewStatus → the single lifecycle stage. Missing status = approved long ago. */
export function logStage(l: Pick<TestLog, 'reviewStatus'>): LogStage {
  switch (l.reviewStatus) {
    case 'pending':
      return 'review';
    case 'changes':
    case 'rejected':
      return 'fix';
    case 'approved':
    default:
      return 'finalized';
  }
}

export const LOG_STAGE_LABEL: Record<LogStage, string> = {
  logged: 'Logged',
  review: 'In review',
  finalized: 'Finalized',
  fix: 'Fix needed',
};

/**
 * The day a log counts for QAT Done / Pts / Pass-Fail: the day the tester did
 * the work (its date). Approval only decides whether it counts, never when, so
 * a late approval fills in the work day instead of moving it.
 */
export function logCountDay(l: Pick<TestLog, 'date'>): string {
  return l.date;
}

/**
 * A log that stands as submitted: approved or waiting for review. Rejected logs
 * never count, and one sent back for a fix doesn't until the tester's reply
 * puts it back in review. The basis for qatDoneWhenLogged / qatPointsWhenSubmitted.
 */
export function isLogSubmitted(l: Pick<TestLog, 'reviewStatus'>): boolean {
  return l.reviewStatus === 'pending' || isLogCounted(l);
}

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
  /** Cases logged that day that weren't assigned (testers' own extras). */
  extras: number;
  /** Assigned cases logged up to and including this day. */
  doneToDate: number;
  /** Assigned so far minus done so far: simply what is left to do. */
  leftToDo: number;
  /** Assigned cases logged but still waiting for the admin's review. */
  waiting: number;
  /**
   * Everything the tester logged for that QAT day, approved or not (rejected
   * excluded). Counted on the same day as Done/Pts (assignment day when the
   * work predates the assignment), so the day's columns line up.
   */
  logged: number;
}

type QatCampaign = Pick<
  Campaign,
  'testers' | 'logs' | 'assignments' | 'startDate' | 'endDate' | 'pointsConfig' | 'qatNotes' | 'qatDoneWhenLogged' | 'qatPointsWhenSubmitted'
>;

/** The day a task counts as assigned. */
function assignedDay(c: Pick<QatCampaign, 'startDate'>, assignedOn?: string): string {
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
  const byCaseIdTitle = tasks.filter((t) => t.caseId && norm(t.caseId) === title);
  if (byCaseIdTitle.length === 1) return byCaseIdTitle[0];
  const byTitle = tasks.filter((t) => norm(t.title) === title);
  if (byTitle.length === 1 && !claimedTaskIds.has(byTitle[0].id)) return byTitle[0];
  // No partial-title guessing: "Login page typo" is not the "Login" case.
  // Older logs with edited titles are tied by the admin (suggestLogLinks).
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
  // Document ID first: it disambiguates tasks that share a title. Exact
  // matches only; anything else stays the tester's own case until linked.
  const matched = matchAssignedTask(log, tasks);
  if (matched) return `task:${matched.id}`;
  return `title:${norm(log.testTitle || '')}`;
}

/**
 * The case key of each log for one tester, exactly as the QAT sheet sees it:
 * a case's saved link (task.logId) first, then caseKeyOf. Every screen uses
 * this, so the sheet, the tester's card and the admin's badges agree.
 */
export function makeKeyOfLog(tasks: Pick<AssignedTask, 'id' | 'title' | 'caseId' | 'assignedOn' | 'sourceCaseId' | 'logId'>[]): (l: TestLog) => string {
  const linkedTaskByLogId = new Map<string, string>();
  for (const task of tasks) if (task.logId) linkedTaskByLogId.set(task.logId, task.id);
  return (l) => (linkedTaskByLogId.has(l.id) ? `task:${linkedTaskByLogId.get(l.id)}` : caseKeyOf(l, tasks));
}

/**
 * Each assigned case's log for one tester (rejected logs ignored): the
 * finalized one if any, else one that makes the case done, else the newest.
 * `approved` = a finalized log exists (points released). `done` follows the
 * campaign's QAT counting setting: with qatDoneWhenLogged it is true as soon as
 * a submitted log exists (a log sent back for a fix is not done until it's
 * resubmitted); otherwise done = approved, as before.
 */
export function caseProgress(
  c: Pick<Campaign, 'logs' | 'assignments' | 'qatDoneWhenLogged'>,
  testerId: string,
): Map<string, {log: TestLog; done: boolean; approved: boolean}> {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  const keyOf = makeKeyOfLog(tasks);
  const out = new Map<string, {log: TestLog; done: boolean; approved: boolean}>();
  const mine = c.logs
    .filter((l) => l.testerId === testerId && l.reviewStatus !== 'rejected')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const l of mine) {
    const k = keyOf(l);
    if (!k.startsWith('task:')) continue;
    const id = k.slice(5);
    const counted = isLogCounted(l);
    const done = counted || (c.qatDoneWhenLogged === true && isLogSubmitted(l));
    const cur = out.get(id);
    if (!cur || (counted && !cur.approved) || (done && !cur.done)) {
      out.set(id, {log: l, done, approved: counted});
    }
  }
  return out;
}

/** Share of words two texts have in common (0–1), for suggesting links. */
export function likeness(a: string, b: string): number {
  const words = (x: string) => new Set(x.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const A = words(a);
  const B = words(b);
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.max(1, Math.min(A.size, B.size));
}

export interface LogLinkSuggestion {
  log: TestLog;
  /** Assigned cases this log could be, best first (cases already done last). */
  candidates: {task: AssignedTask; score: number; taken: boolean}[];
}

/**
 * Logs (finalized or in review) that aren't tied to any assigned case, with
 * the cases they most likely are: the admin confirms, nothing is guessed.
 */
export function suggestLogLinks(
  c: Pick<Campaign, 'logs' | 'assignments'>,
  testerId: string,
): LogLinkSuggestion[] {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  if (!tasks.length) return [];
  const mine = c.logs.filter((l) => l.testerId === testerId && l.reviewStatus !== 'rejected');
  const keyOf = makeKeyOfLog(tasks);
  const takenTasks = new Set(mine.map(keyOf).filter((k) => k.startsWith('task:')).map((k) => k.slice(5)));
  return mine
    .filter((l) => !keyOf(l).startsWith('task:'))
    .map((log) => {
      const text = `${log.testCaseId} ${log.testTitle ?? ''} ${log.description ?? ''}`;
      const candidates = tasks
        .map((task) => ({
          task,
          score: likeness(`${task.caseId ?? ''} ${task.sourceCaseId ?? ''} ${task.title}`, text),
          taken: takenTasks.has(task.id),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => Number(a.taken) - Number(b.taken) || b.score - a.score);
      return {log, candidates};
    })
    .filter((s) => s.candidates.length > 0)
    .sort((a, b) => a.log.date.localeCompare(b.log.date));
}

/** First log date of each test case among the logs passed in (repeats don't count twice). */
function firstDoneByCase(
  logs: TestLog[],
  tasks: CaseTask[],
  keyOf: (l: TestLog) => string = (l) => caseKeyOf(l, tasks),
): Map<string, {date: string; log: TestLog}> {
  const byCase = new Map<string, {date: string; log: TestLog}>();
  for (const l of [...logs].sort((a, b) => logCountDay(a).localeCompare(logCountDay(b)) || a.createdAt.localeCompare(b.createdAt))) {
    const key = keyOf(l);
    if (!byCase.has(key)) byCase.set(key, {date: logCountDay(l), log: l});
  }
  return byCase;
}

/**
 * The day a case's first approval counts in the QAT flow:
 * - floored at its assignedOn day (work logged before the case was assigned
 *   belongs to the assignment day at the earliest), and
 * - clamped at the campaign end day (an approval recorded after the campaign
 *   ended still counts on the final day, instead of vanishing past the sheet).
 */
function effectiveDoneDate(key: string, f: {date: string}, tasks: CaseTask[], c: Pick<QatCampaign, 'startDate' | 'endDate'>): string {
  if (!key.startsWith('task:')) return f.date;
  const task = tasks.find((t) => t.id === key.slice(5));
  if (!task) return f.date;
  const floor = assignedDay(c, task.assignedOn);
  const d = f.date < floor ? floor : f.date;
  return c.endDate && d > c.endDate ? c.endDate : d;
}

/**
 * The QAT day a log counts on, for every column and sheet: assigned-case logs
 * sit on their effective done day (floored at assignment, clamped at the
 * campaign end), own-case logs on their work day (clamped at the end). Done,
 * Pass/Fail, Pts, Logged, Waiting and the sheet tabs all use this one day, so
 * a day's row reconciles with the Logs tab's execution dates modulo the
 * pre-assignment floor.
 */
export function qatLogDay(
  c: Pick<QatCampaign, 'startDate' | 'endDate'>,
  tasks: CaseTask[],
  keyOf: (l: TestLog) => string,
  l: TestLog,
): string {
  const k = keyOf(l);
  if (k.startsWith('task:')) return effectiveDoneDate(k, {date: logCountDay(l)}, tasks, c);
  const d = logCountDay(l);
  return c.endDate && d > c.endDate ? c.endDate : d;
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
      // Counting basis (admin settings, both default to approved-only):
      // qatDoneWhenLogged counts a case as done when submitted, instead of
      // waiting for approval; qatPointsWhenSubmitted counts submitted points
      // in QAT Pts (provisional — approval makes them final in standings).
      // Either way a log sent back for a fix drops out until it's resubmitted.
      const submitted = myLogs.filter(isLogSubmitted);
      const doneSource = c.qatDoneWhenLogged === true ? submitted : approved;
      const pointsSource = c.qatPointsWhenSubmitted === true ? submitted : approved;
      // A task's logId pointer is the link "Log this" (and a new normal-form
      // match) records; honour it even if the log itself no longer carries
      // assignmentTaskId, so old links keep counting.
      const keyOfLog = makeKeyOfLog(tasks);
      const firsts = firstDoneByCase(doneSource, tasks, keyOfLog);
      const approvedFirsts = firstDoneByCase(approved, tasks, keyOfLog);
      // Only assigned cases move Brought/Carried Forward and % Completion;
      // the tester's own extra cases still show in Done.
      const isAssigned = (k: string) => k.startsWith('task:');
      // First logs, with pre-assignment logs floored at their assignedOn day.
      const effFirsts = new Map(
        [...firsts.entries()].map(([k, f]) => [k, {...f, date: effectiveDoneDate(k, f, tasks, c)}]),
      );
      const effApprovedFirsts = new Map(
        [...approvedFirsts.entries()].map(([k, f]) => [k, {...f, date: effectiveDoneDate(k, f, tasks, c)}]),
      );
      const doneUpTo = (d: string) =>
        [...effFirsts.entries()].filter(([k, f]) => f.date <= d && isAssigned(k)).length;
      const doneOn = [...effFirsts.entries()].filter(([, f]) => f.date === day);
      const doneAssignedOn = doneOn.filter(([k]) => isAssigned(k)).length;

      // The QAT day every column of this row counts on (see qatLogDay).
      const countDayOf = (l: TestLog) => qatLogDay(c, tasks, keyOfLog, l);

      // Assigned cases logged but not yet approved, up to this day. A pending
      // log only "waits" once its case is in QAT Count (assignedOn reached),
      // and stops waiting once an approval lands.
      const waitingKeys = new Set(
        myLogs
          .filter((l) => l.reviewStatus === 'pending' && countDayOf(l) <= day)
          .map((l) => keyOfLog(l))
          .filter((k) => {
            if (!isAssigned(k)) return false;
            const task = tasks.find((x) => x.id === k.slice(5));
            if (task && assignedDay(c, task.assignedOn) > day) return false;
            const f = effApprovedFirsts.get(k);
            return !(f && f.date <= day);
          }),
      );
      const prev = addDaysToDateStr(day, -1);
      const broughtForward = day <= c.startDate ? 0 : Math.max(0, assignedUpTo(prev) - doneUpTo(prev));
      const additions = assignedUpTo(day) - (day <= c.startDate ? 0 : assignedUpTo(prev));
      const available = broughtForward + additions;
      const done = doneAssignedOn;
      // Pass/Fail sit on the same QAT day as Done, on Done's counting basis;
      // Pts sit on the same day on the points basis (see above).
      const dayLogs = doneSource.filter((l) => countDayOf(l) === day);
      const pointsDayLogs = pointsSource.filter((l) => countDayOf(l) === day);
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
        points: pointsDayLogs.reduce(
          (n, l) => n + calculateLogXp(l.testResult, l.severity, l.isDuplicate, c.pointsConfig, l.manualXp),
          0,
        ),
        completion: qatCount > 0 ? Math.min(100, Math.round((doneUpTo(day) / qatCount) * 100)) : null,
        extras: doneOn.filter(([k]) => !isAssigned(k)).length,
        doneToDate: doneUpTo(day),
        /** Cases still to do: assigned so far minus done so far (never below 0). */
        leftToDo: Math.max(0, qatCount - doneUpTo(day)),
        waiting: waitingKeys.size,
        logged: myLogs.filter((l) => l.reviewStatus !== 'rejected' && countDayOf(l) === day).length,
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
  /** Assigned so far minus done so far, team-wide: simply what is left. */
  leftToDo: number;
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
    leftToDo: rows.reduce((n, r) => n + r.leftToDo, 0),
  };
}

/** Plain-language explanation of every QAT column (shown to admins and testers). */
export const QAT_COLUMN_HELP: [string, string][] = [
  ['QAT Count', 'All test cases assigned to the tester up to that day.'],
  ['QAT Brought Forward', 'Assigned cases still not done at the end of the day before.'],
  ['Additions', 'New cases assigned that day (imported or added per tester).'],
  ['Available', 'Brought Forward + Additions: what there is to do that day.'],
  ['Logged', 'Everything the tester logged for that day, approved or still waiting (rejected excluded). Counted on the same QAT day as QAT Done (work done before a case was assigned counts on the assignment day). Logged counts logs, while QAT Done/Waiting count distinct assigned cases, so Logged can be higher: own cases, repeat logs of a case and sent-back logs sit in Logged but not in Done.'],
  ['Waiting Review', 'Assigned cases the tester logged but an admin has not approved yet. By default they join QAT Done, Pass/Fail and % Completion once approved; with “Done counts when logged” on in Settings they are already in Done, and approval only finalizes their points.'],
  ['QAT Done', 'Assigned cases done that day, counted once per case, on the day the tester did the work (or the day the case was assigned, if done earlier). By default a case counts as done only once its log is approved. With “Done counts when logged” on in Settings, being logged counts as done right away — approved or still waiting — and approval stays separate; a log sent back for a fix drops out until the tester replies and it’s back in review.'],
  ['Own Cases', 'Cases the tester logged that were not assigned to them, counted on the same basis as QAT Done. They show here but never count toward QAT Done, Carried Forward or %.'],
  ['Carried Forward', 'Available − QAT Done: moves to the next day as Brought Forward.'],
  ['Pass Count', 'Passes that count as done that day, on the same basis as QAT Done (approved, or logged when “Done counts when logged” is on). Repeat passes of the same case don’t count.'],
  ['Fail Count', 'Bugs that count as done that day, on the same basis as QAT Done.'],
  ['Remark', 'The admin’s note for that tester and day (optional).'],
  ['Pts Earned', 'Points for that day. By default only approved logs count. With “Points count when submitted” on in Settings, submitted logs’ points count here right away — provisional, not final: they become final points (standings and payouts) only once approved, and drop out while a log is sent back for a fix.'],
  ['Percentage Completion', 'Assigned cases counted as done so far ÷ QAT Count, on the same basis as QAT Done (approved, or logged when “Done counts when logged” is on).'],
];
