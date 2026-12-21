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
 *   Pass / Fail / Improvement
 *                    the result of each case counted that day (QAT Done and
 *                    Own Cases), by the log that counted it: a Fail logged
 *                    with severity Improvement is an Improvement. So
 *                    Pass + Fail + Improvement = Done + Own Cases, every day
 *   Points           that day's points: approved logs by default, or submitted
 *                    logs (provisional, not final) with qatPointsWhenSubmitted.
 *                    Standings/payouts are always approved-only
 *   % Completion     assigned cases done so far / cases assigned so far
 *
 * Every number comes from one ledger per tester (qatLedger): each log's QAT
 * day and what it counts as. The sheet, the tester's view, the Assigned card,
 * the admin's badges and every Google Sheet tab read the same ledger, so they
 * can't disagree. QAT days run from the start date to the end date: work dated
 * before the start counts on day one, after the end on the last day.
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
  /** Cases counted that day (Done + Own) whose counting log passed. */
  pass: number;
  /** ...whose counting log is a Fail (not an Improvement). */
  fail: number;
  /** ...whose counting log is a Fail with severity Improvement. */
  improvement: number;
  /** Running totals up to and including this day (the screen's "so far" view). */
  passToDate: number;
  failToDate: number;
  improvementToDate: number;
  /** Own cases counted up to this day. */
  extrasToDate: number;
  /** QAT Pts up to this day, on the points basis. */
  pointsToDate: number;
  /** Every case done so far: assigned (doneToDate) + own (extrasToDate). = Pass + Fail + Improvement so far. */
  allDoneToDate: number;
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

type CampaignDays = Pick<Campaign, 'startDate' | 'endDate'>;

/** A day pulled inside the campaign's QAT days (start date to end date). */
function clampToCampaign(c: CampaignDays, d: string): string {
  if (d < c.startDate) return c.startDate;
  return c.endDate && d > c.endDate ? c.endDate : d;
}

/** The day a task counts as assigned (QAT Additions), inside the campaign's days. */
function assignedDay(c: CampaignDays, assignedOn?: string): string {
  return clampToCampaign(c, assignedOn && assignedOn > c.startDate ? assignedOn : c.startDate);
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
 * Each assigned case's progress for one tester, read from the QAT ledger so the
 * Assigned card and the admin's badges always match the QAT sheet. `done` = the
 * case is in QAT Done (on the campaign's counting basis); `approved` = a
 * finalized log exists (points released). `log` is the approved log, else the
 * log that made it done, else the newest one (rejected logs ignored).
 */
export function caseProgress(
  c: LedgerCampaign,
  testerId: string,
): Map<string, {log: TestLog; done: boolean; approved: boolean}> {
  const L = qatLedger(c, testerId);
  const out = new Map<string, {log: TestLog; done: boolean; approved: boolean}>();
  for (const task of L.tasks) {
    const key = `task:${task.id}`;
    const mine = L.logs.filter((e) => e.key === key && e.role !== 'rejected');
    if (!mine.length) continue;
    const approved = L.approved.get(key);
    const done = L.done.get(key);
    const newest = mine.reduce((a, b) => (b.log.createdAt > a.log.createdAt ? b : a)).log;
    out.set(task.id, {log: approved?.log ?? done?.log ?? newest, done: Boolean(done), approved: Boolean(approved)});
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

/**
 * The QAT day a log counts on, for every column and sheet: the day the work
 * was done, floored at its case's assignment day (work done before a case was
 * assigned counts on the assignment day), and kept inside the campaign's days
 * (before the start → day one, after the end → the last day).
 */
export function qatLogDay(
  c: CampaignDays,
  tasks: CaseTask[],
  keyOf: (l: TestLog) => string,
  l: TestLog,
): string {
  const k = keyOf(l);
  const d = logCountDay(l);
  if (k.startsWith('task:')) {
    const task = tasks.find((t) => t.id === k.slice(5));
    if (task) {
      const floor = assignedDay(c, task.assignedOn);
      return clampToCampaign(c, d < floor ? floor : d);
    }
  }
  return clampToCampaign(c, d);
}

export type QatResult = 'Pass' | 'Fail' | 'Improvement';

/** A log's QAT result: Pass, Fail, or Improvement (a Fail with severity Improvement). */
export function qatResultOf(l: Pick<TestLog, 'testResult' | 'severity'>): QatResult {
  if (l.testResult === 'Pass') return 'Pass';
  return l.severity === 'Improvement' ? 'Improvement' : 'Fail';
}

/**
 * What one log counts as in QAT:
 * - done      the log that put its assigned case in QAT Done
 * - own       the log that put a case the tester added themselves in Own Cases
 * - repeat    another log of a case that is already counted (still in Logged)
 * - waiting   waiting for review, not counted yet (approval basis)
 * - sentBack  sent back for a fix: not counted until the tester replies
 * - rejected  never counted, not even in Logged
 */
export type QatLogRole = 'done' | 'own' | 'repeat' | 'waiting' | 'sentBack' | 'rejected';

export interface QatLedgerLog {
  log: TestLog;
  /** The case it is for: task:<id> for an assigned case, else the tester's own case. */
  key: string;
  assigned: boolean;
  /** The QAT day it counts on (qatLogDay). */
  day: string;
  role: QatLogRole;
}

export interface QatLedgerCase {
  key: string;
  assigned: boolean;
  /** The QAT day the case counts on. */
  day: string;
  log: TestLog;
  result: QatResult;
}

export interface QatLedger {
  tasks: AssignedTask[];
  keyOf: (l: TestLog) => string;
  /** Every log of the tester, by work day then time sent. */
  logs: QatLedgerLog[];
  /** Counted cases (QAT Done + Own Cases), on the campaign's counting basis. */
  done: Map<string, QatLedgerCase>;
  /** Each case's first finalized log (approval stops it Waiting). */
  approved: Map<string, QatLedgerCase>;
}

type LedgerCampaign = Pick<Campaign, 'logs' | 'assignments' | 'startDate' | 'endDate' | 'qatDoneWhenLogged'>;

/** Counts toward QAT Done / Pass / Fail / Improvement / Own Cases (the Done basis). */
function countsAsDone(c: Pick<Campaign, 'qatDoneWhenLogged'>, l: TestLog): boolean {
  return c.qatDoneWhenLogged === true ? isLogSubmitted(l) : isLogCounted(l);
}

/** Counts toward QAT Pts (the points basis). */
function countsForPoints(c: Pick<Campaign, 'qatPointsWhenSubmitted'>, l: TestLog): boolean {
  return c.qatPointsWhenSubmitted === true ? isLogSubmitted(l) : isLogCounted(l);
}

/**
 * One tester's QAT ledger: every log with its QAT day and what it counts as,
 * and each counted case. A case counts once, on the day of its first log on the
 * counting basis (work day, then time sent), and takes that log's result.
 */
export function qatLedger(c: LedgerCampaign, testerId: string): QatLedger {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  const caseKeyOfLog = makeKeyOfLog(tasks);
  // An own case without a title is told apart by its own log, never merged.
  const keyOf = (l: TestLog) => {
    const k = caseKeyOfLog(l);
    return k === 'title:' ? `log:${l.id}` : k;
  };
  const sorted = c.logs
    .filter((l) => l.testerId === testerId)
    .sort((a, b) => logCountDay(a).localeCompare(logCountDay(b)) || a.createdAt.localeCompare(b.createdAt));
  const done = new Map<string, QatLedgerCase>();
  const approved = new Map<string, QatLedgerCase>();
  const logs: QatLedgerLog[] = sorted.map((log) => {
    const key = keyOf(log);
    const assigned = key.startsWith('task:');
    const day = qatLogDay(c, tasks, keyOf, log);
    const entry: QatLedgerCase = {key, assigned, day, log, result: qatResultOf(log)};
    if (isLogCounted(log) && !approved.has(key)) approved.set(key, entry);
    let role: QatLogRole;
    if (log.reviewStatus === 'rejected') role = 'rejected';
    else if (log.reviewStatus === 'changes') role = 'sentBack';
    else if (countsAsDone(c, log)) {
      role = done.has(key) ? 'repeat' : assigned ? 'done' : 'own';
      if (!done.has(key)) done.set(key, entry);
    } else role = 'waiting';
    return {log, key, assigned, day, role};
  });
  // A log still in review for a case another log already counts is a repeat.
  for (const e of logs) if (e.role === 'waiting' && done.has(e.key)) e.role = 'repeat';
  return {tasks, keyOf, logs, done, approved};
}

/** One tester's QAT row for one day, from their ledger. */
function qatRowFromLedger(c: QatCampaign, t: QatCampaign['testers'][number], L: QatLedger, day: string): QatRow {
  const notes = c.qatNotes?.[t.id] ?? {};
  const extraUpTo = (d: string) =>
    Object.entries(notes).reduce((n, [k, v]) => (k <= d ? n + (v.additions ?? 0) : n), 0);
  const assignedUpTo = (d: string) =>
    L.tasks.filter((x) => assignedDay(c, x.assignedOn) <= d).length + extraUpTo(d);
  const cases = [...L.done.values()];
  const doneUpTo = (d: string) => cases.filter((x) => x.assigned && x.day <= d).length;
  const casesToday = cases.filter((x) => x.day === day);
  const casesSoFar = cases.filter((x) => x.day <= day);
  const xpOf = (l: TestLog) => calculateLogXp(l.testResult, l.severity, l.isDuplicate, c.pointsConfig, l.manualXp);
  const pointLogs = L.logs.filter((e) => countsForPoints(c, e.log));
  const done = casesToday.filter((x) => x.assigned).length;
  // Assigned cases with a log in review, not approved by this day.
  const waiting = new Set(
    L.logs
      .filter((e) => e.assigned && e.log.reviewStatus === 'pending' && e.day <= day)
      .filter((e) => {
        const a = L.approved.get(e.key);
        return !(a && a.day <= day);
      })
      .map((e) => e.key),
  ).size;
  const prev = addDaysToDateStr(day, -1);
  const broughtForward = day <= c.startDate ? 0 : Math.max(0, assignedUpTo(prev) - doneUpTo(prev));
  const additions = assignedUpTo(day) - (day <= c.startDate ? 0 : assignedUpTo(prev));
  const available = broughtForward + additions;
  const qatCount = assignedUpTo(day);
  const doneToDate = doneUpTo(day);
  return {
    testerId: t.id,
    name: t.name,
    qatCount,
    broughtForward,
    additions,
    available,
    done,
    carriedForward: Math.max(0, available - done),
    pass: casesToday.filter((x) => x.result === 'Pass').length,
    fail: casesToday.filter((x) => x.result === 'Fail').length,
    improvement: casesToday.filter((x) => x.result === 'Improvement').length,
    passToDate: casesSoFar.filter((x) => x.result === 'Pass').length,
    failToDate: casesSoFar.filter((x) => x.result === 'Fail').length,
    improvementToDate: casesSoFar.filter((x) => x.result === 'Improvement').length,
    extrasToDate: casesSoFar.filter((x) => !x.assigned).length,
    pointsToDate: pointLogs.filter((e) => e.day <= day).reduce((n, e) => n + xpOf(e.log), 0),
    allDoneToDate: casesSoFar.length,
    remark: notes[day]?.remark ?? '',
    points: pointLogs.filter((e) => e.day === day).reduce((n, e) => n + xpOf(e.log), 0),
    completion: qatCount > 0 ? Math.min(100, Math.round((doneToDate / qatCount) * 100)) : null,
    extras: casesToday.filter((x) => !x.assigned).length,
    doneToDate,
    leftToDo: Math.max(0, qatCount - doneToDate),
    waiting,
    logged: L.logs.filter((e) => e.day === day && e.role !== 'rejected').length,
  };
}

/** Testers in the QAT (admins are not). */
function qatTesters(c: Pick<Campaign, 'testers'>) {
  return c.testers.filter((t) => t.role !== 'admin');
}

export function qatRowsForDay(c: QatCampaign, day: string): QatRow[] {
  return qatTesters(c).map((t) => qatRowFromLedger(c, t, qatLedger(c, t.id), day));
}

/** QAT rows for many days, each tester's ledger built once. Rows by day. */
export function qatRowsForDays(c: QatCampaign, days: string[]): Map<string, QatRow[]> {
  const ledgers = qatTesters(c).map((t) => ({t, L: qatLedger(c, t.id)}));
  return new Map(days.map((d) => [d, ledgers.map(({t, L}) => qatRowFromLedger(c, t, L, d))]));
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
  /** Assigned cases done so far (drives % completion). */
  done: number;
  /** Every case done so far: assigned + testers' own. */
  allDone: number;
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
    allDone: rows.reduce((n, r) => n + r.allDoneToDate, 0),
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
  ['Logged', 'Every log the tester sent for that day except rejected ones: approved, waiting or sent back. Each log sits on one QAT day — the day the work was done, or the day its case was assigned if done earlier; work dated before the campaign start counts on day one, after the end on the last day. Logged counts logs, QAT Done and Own Cases count cases, so Logged = QAT Done + Own Cases + repeats + logs not counted yet (waiting or sent back). The Logs tab of the Google Sheet shows each log’s QAT Day and what it counts as.'],
  ['Waiting Review', 'Assigned cases the tester logged but an admin has not approved yet. By default they join QAT Done, Pass/Fail/Improvement and % Completion once approved; with “Done counts when logged” on in Settings they are already in Done, and approval only finalizes their points.'],
  ['QAT Done', 'Assigned cases done that day, counted once per case, on the day the tester did the work (or the day the case was assigned, if done earlier). By default a case counts as done only once its log is approved. With “Done counts when logged” on in Settings, being logged counts as done right away — approved or still waiting — and approval stays separate; a log sent back for a fix drops out until the tester replies and it’s back in review.'],
  ['Done So Far', 'Every case done up to that day: Assigned Done So Far + Own Cases So Far. Pass + Fail + Improvement so far add up to it exactly.'],
  ['Assigned Done So Far', 'Cases from the test list (imported or assigned) done up to that day: the running total of QAT Done. It drives What left and % Completion.'],
  ['Own Cases', 'Cases the tester logged that were not assigned to them, counted on the same basis as QAT Done. They show here but never count toward QAT Done, Carried Forward or %.'],
  ['Carried Forward', 'Available − QAT Done: moves to the next day as Brought Forward.'],
  ['Pass Count', 'Cases counted that day (QAT Done + Own Cases) whose counting log is a Pass. Pass + Fail + Improvement always equals QAT Done + Own Cases.'],
  ['Fail Count', 'Cases counted that day whose counting log is a Fail (a bug). Each case counts once, by its first counted log; more bugs on the same case still earn points and show in the Logs tab.'],
  ['Improvement Count', 'Cases counted that day whose counting log is a Fail with severity Improvement (a suggestion rather than a bug).'],
  ['Remark', 'The admin’s note for that tester and day (optional).'],
  ['Pts Earned', 'Points for that day. By default only approved logs count. With “Points count when submitted” on in Settings, submitted logs’ points count here right away — provisional, not final: they become final points (standings and payouts) only once approved, and drop out while a log is sent back for a fix.'],
  ['Percentage Completion', 'Assigned cases counted as done so far ÷ QAT Count, on the same basis as QAT Done (approved, or logged when “Done counts when logged” is on).'],
];
