/**
 * Workpool logic shared by the server and the browser: stats bookkeeping,
 * standings, levels and badges. Points only; there is no money here.
 *
 * Two kinds of board:
 * - sprint: fixed dates; ranks cover the whole sprint.
 * - ongoing: an everyday board; ranks cover this week or month and reset on
 *   their own, while levels use all-time points so they never drop.
 */
import {
  addDaysToDateStr,
  getCampaignTotalDays,
  getDayNumberForDate,
  getLocalDateString,
  parseDateUtc,
} from './calculate.ts';
import type {
  MemberStats,
  WorkPeriodRecord,
  WorkTask,
  WorkBadgeId,
  WorkItem,
  WorkLevel,
  WorkSprint,
  WorkSprintSummary,
  WorkStage,
  WorkStanding,
} from '../types/work.ts';
import {workStageOf} from '../types/work.ts';

export const WORK_LIMITS = {
  maxMembers: 200,
  maxWorkTypes: 20,
  maxSprintDays: 92,
  maxTitle: 140,
  maxNote: 2000,
  maxQuantity: 999,
  maxEvidence: 5,
  defaultMaxPerDay: 50,
  /** Per-day history kept in stats; older days only live in all-time totals. */
  historyDays: 400,
};

export const WORK_LEVELS: WorkLevel[] = [
  {name: 'Starter', minPoints: 0},
  {name: 'Contributor', minPoints: 100},
  {name: 'Achiever', minPoints: 300},
  {name: 'Star', minPoints: 600},
  {name: 'Legend', minPoints: 1000},
  {name: 'Icon', minPoints: 2500},
  {name: 'Hall of Fame', minPoints: 5000},
];

export const WORK_BADGES: Record<WorkBadgeId, {name: string; description: string}> = {
  'first-approval': {name: 'First win', description: 'Your first piece of work was approved.'},
  'on-a-roll': {name: 'On a roll', description: 'Submitted work 3 days in a row.'},
  'full-sprint': {name: 'Every day', description: 'Submitted work on every day of this period so far.'},
  'all-rounder': {name: 'All-rounder', description: 'Got approved work in 3 or more work types.'},
  'top-three': {name: 'Podium', description: 'In the top 3 for this period.'},
};

export function emptyStats(memberId: string): MemberStats {
  return {
    memberId,
    approvedPoints: 0,
    approvedCount: 0,
    pendingCount: 0,
    pendingPoints: 0,
    rejectedCount: 0,
    days: {},
    dayPoints: {},
    dayApproved: {},
    byType: {},
  };
}

/** Fills fields added after a stats doc was written. */
export function normalizeStats(s: Partial<MemberStats> & {memberId: string}): MemberStats {
  return {...emptyStats(s.memberId), ...s};
}

/**
 * Adds (sign 1) or removes (sign -1) one item's effect on its member's stats.
 * Updating an item is remove(old) then add(new), inside one transaction.
 */
export function applyItemToStats(
  stats: MemberStats,
  item: WorkItem,
  sign: 1 | -1,
  today: string = getLocalDateString(),
): MemberStats {
  const base = normalizeStats(stats);
  const next: MemberStats = {
    ...base,
    days: {...base.days},
    dayPoints: {...base.dayPoints},
    dayApproved: {...base.dayApproved},
    byType: {...base.byType},
  };
  const bump = (rec: Record<string, number>, key: string, by: number) => {
    const v = (rec[key] || 0) + by;
    if (v > 0) rec[key] = v;
    else delete rec[key];
  };
  // Points count only at Finalized. In review shows as pending points;
  // Logged/Ongoing (incl. old rejected/changes) counts as an active day but
  // earns nothing until finalized.
  const stage = workStageOf(item.status);
  if (stage === 'finalized') {
    next.approvedPoints = Math.max(0, next.approvedPoints + sign * item.points);
    next.approvedCount = Math.max(0, next.approvedCount + sign);
    bump(next.byType, item.workTypeId, sign * item.quantity);
    bump(next.dayPoints, item.date, sign * item.points);
    bump(next.dayApproved, item.date, sign);
  } else if (stage === 'review') {
    next.pendingCount = Math.max(0, next.pendingCount + sign);
    next.pendingPoints = Math.max(0, next.pendingPoints + sign * (item.potentialPoints || 0));
  }
  bump(next.days, item.date, sign);
  if (sign === 1) next.lastActivityAt = item.updatedAt;

  // Keep everyday boards' stats docs small: drop per-day history past the limit.
  const cutoff = addDaysToDateStr(today, -WORK_LIMITS.historyDays);
  for (const rec of [next.days, next.dayPoints, next.dayApproved]) {
    for (const d of Object.keys(rec)) if (d < cutoff) delete rec[d];
  }
  return next;
}

/** Rebuilds stats from scratch (repair tool and tests). */
export function statsFromItems(memberId: string, items: WorkItem[], today?: string): MemberStats {
  return items
    .filter((i) => i.memberId === memberId)
    .reduce((s, i) => applyItemToStats(s, i, 1, today), emptyStats(memberId));
}

/**
 * When the log entered its current stage (the time count's start). Falls
 * back through the stored timestamps so older logs still get a sensible
 * start: finalized→reviewedAt, review→submittedAt/updatedAt, ongoing→
 * reviewedAt/updatedAt, always ending at createdAt.
 */
export function stageStartedAt(item: WorkItem, stage: WorkStage = workStageOf(item.status)): string {
  switch (stage) {
    case 'finalized':
      return item.finalizedAt || item.reviewedAt || item.updatedAt || item.createdAt;
    case 'review':
      return item.submittedAt || item.updatedAt || item.createdAt;
    case 'ongoing':
      return item.ongoingAt || item.reviewedAt || item.updatedAt || item.createdAt;
    default:
      return item.loggedAt || item.createdAt;
  }
}

/** Live ticking duration: '00:45', '02:03:04', '1d 02:03:04'. Negative/NaN shows '00:00'. */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return d > 0 ? `${d}d ${hms}` : h > 0 ? hms : `${pad(m)}:${pad(s)}`;
}

/** Live ticking elapsed label between two instants (seconds precision). */
export function formatLiveElapsed(fromIso: string, toIso: string = new Date().toISOString()): string {
  return formatDurationMs(Date.parse(toIso) - Date.parse(fromIso));
}

/** Whole elapsed label between two instants: '45m', '3h 20m', '2d 4h'. */
export function formatElapsed(fromIso: string, toIso: string = new Date().toISOString()): string {
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(ms) || ms <= 0) return 'just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export function workLevel(points: number): WorkStanding['level'] {
  let idx = 0;
  WORK_LEVELS.forEach((l, i) => {
    if (points >= l.minPoints) idx = i;
  });
  const current = WORK_LEVELS[idx];
  const next = WORK_LEVELS[idx + 1] ?? null;
  const progress = next
    ? Math.min(1, Math.max(0, (points - current.minPoints) / (next.minPoints - current.minPoints)))
    : 1;
  return {current, next, progress};
}

/** Consecutive days with work, ending today (or yesterday if today is still open). */
export function workStreak(days: Record<string, number>, today: string): number {
  let day = days[today] ? today : addDaysToDateStr(today, -1);
  let streak = 0;
  while (days[day]) {
    streak += 1;
    day = addDaysToDateStr(day, -1);
  }
  return streak;
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const ms = parseDateUtc(date);
  if (Number.isNaN(ms)) return date;
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  return addDaysToDateStr(date, -((dow + 6) % 7));
}

function monthEnd(date: string): string {
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

/** The dates a board's leaderboard covers right now. */
export function boardWindow(
  s: Pick<WorkSprint, 'cadence' | 'period' | 'startDate' | 'endDate'>,
  today: string,
): {from: string; to: string} {
  if (s.cadence !== 'ongoing') return {from: s.startDate, to: s.endDate};
  const from =
    s.period === 'month' ? `${today.slice(0, 7)}-01` : weekStart(today);
  const to = s.period === 'month' ? monthEnd(today) : addDaysToDateStr(from, 6);
  // An ongoing board that started mid-week/month only counts from its start.
  return {from: from < s.startDate ? s.startDate : from, to};
}

export function sprintStatus(
  s: Pick<WorkSprint, 'cadence' | 'startDate' | 'endDate' | 'archived'>,
  today: string,
): WorkSprintSummary['status'] {
  if (today < s.startDate) return 'upcoming';
  if (s.cadence === 'ongoing') return s.archived ? 'ended' : 'active';
  if (today > s.endDate) return 'ended';
  return 'active';
}

function sumRange(rec: Record<string, number>, from: string, to: string): number {
  let n = 0;
  for (const [d, v] of Object.entries(rec)) if (d >= from && d <= to) n += v;
  return n;
}

function countRange(rec: Record<string, number>, from: string, to: string): number {
  let n = 0;
  for (const [d, v] of Object.entries(rec)) if (d >= from && d <= to && v > 0) n += 1;
  return n;
}

export function summarizeSprint(
  sprint: WorkSprint,
  allStats: MemberStats[],
  today: string = getLocalDateString(),
  /** Summarise a past window instead of the current one (period close). */
  windowOverride?: {from: string; to: string},
): WorkSprintSummary {
  const status = sprintStatus(sprint, today);
  const {from, to} = windowOverride ?? boardWindow(sprint, today);
  const totalDays = getCampaignTotalDays(from, to);
  const lastDay = windowOverride || (status === 'ended' && sprint.cadence !== 'ongoing') ? to : today;
  const dayNumber =
    status === 'upcoming' ? 0 : Math.min(totalDays, getDayNumberForDate(from, lastDay));
  const byId = new Map(allStats.map((s) => [s.memberId, normalizeStats(s)]));
  const rules = sprint.rules || {};

  const rows = sprint.members
    .filter((m) => m.role === 'member')
    .map((member) => {
      const st = byId.get(member.id) ?? emptyStats(member.id);
      const points = sumRange(st.dayPoints, from, to);
      const approvedCount = sumRange(st.dayApproved, from, to);
      const activeDays = countRange(st.days, from, to);
      const streak = workStreak(st.days, lastDay);
      const qualifies =
        activeDays >= (rules.minActiveDays || 0) && approvedCount >= (rules.minApproved || 0);
      const badges: WorkBadgeId[] = [];
      if (st.approvedCount > 0) badges.push('first-approval');
      if (streak >= 3) badges.push('on-a-roll');
      if (dayNumber >= 3 && activeDays >= dayNumber) badges.push('full-sprint');
      if (Object.keys(st.byType).length >= 3) badges.push('all-rounder');
      const row: WorkStanding = {
        member,
        rank: 0,
        points,
        allTimePoints: st.approvedPoints,
        pendingCount: st.pendingCount,
        pendingPoints: st.pendingPoints,
        approvedCount,
        activeDays,
        streak,
        loggedToday: Boolean(st.days[today]),
        qualifies,
        level: workLevel(st.approvedPoints),
        badges,
      };
      return row;
    });

  // Qualified first, then points, then approvals, then name for a stable order.
  rows.sort(
    (a, b) =>
      Number(b.qualifies) - Number(a.qualifies) ||
      b.points - a.points ||
      b.approvedCount - a.approvedCount ||
      a.member.name.localeCompare(b.member.name),
  );
  let prev: WorkStanding | null = null;
  rows.forEach((r, i) => {
    r.rank =
      prev && prev.points === r.points && prev.qualifies === r.qualifies ? prev.rank : i + 1;
    if (r.rank <= 3 && r.points > 0 && r.qualifies) r.badges.push('top-three');
    prev = r;
  });

  const teamMap = new Map<string, {points: number; members: number}>();
  for (const r of rows) {
    if (!r.member.team) continue;
    const t = teamMap.get(r.member.team) ?? {points: 0, members: 0};
    t.points += r.points;
    t.members += 1;
    teamMap.set(r.member.team, t);
  }

  return {
    from,
    to,
    totalDays,
    dayNumber,
    status,
    totalPoints: rows.reduce((n, r) => n + r.points, 0),
    totalApproved: rows.reduce((n, r) => n + r.approvedCount, 0),
    totalPending: rows.reduce((n, r) => n + r.pendingCount, 0),
    totalPendingPoints: rows.reduce((n, r) => n + r.pendingPoints, 0),
    activeToday: rows.filter((r) => r.loggedToday).length,
    standings: rows,
    teams: [...teamMap.entries()]
      .map(([team, t]) => ({team, ...t}))
      .sort((a, b) => b.points - a.points),
  };
}

/* ------------------------------------------------------------------------ */
/* Closing periods: month/week totals are recorded once and kept.            */
/* ------------------------------------------------------------------------ */

export const DEFAULT_CLOSE_GRACE_DAYS = 3;

/** Record key for the period containing `date`. */
export function periodKey(
  s: Pick<WorkSprint, 'cadence' | 'period'>,
  date: string,
): string {
  if (s.cadence !== 'ongoing') return 'sprint';
  return s.period === 'month' ? date.slice(0, 7) : `w-${weekStart(date)}`;
}

/**
 * Periods that have ended and whose review grace has passed, oldest first,
 * that have no record yet. Ongoing boards look back at most 12 periods.
 */
export function periodsDueToClose(
  s: Pick<WorkSprint, 'cadence' | 'period' | 'startDate' | 'endDate' | 'rules'>,
  today: string,
  closedKeys: Set<string>,
): {key: string; from: string; to: string}[] {
  const grace = s.rules?.closeGraceDays ?? DEFAULT_CLOSE_GRACE_DAYS;
  const settled = (to: string) => addDaysToDateStr(to, grace) < today;
  if (s.cadence !== 'ongoing') {
    return !closedKeys.has('sprint') && s.endDate && settled(s.endDate)
      ? [{key: 'sprint', from: s.startDate, to: s.endDate}]
      : [];
  }
  const due: {key: string; from: string; to: string}[] = [];
  let cursor = addDaysToDateStr(boardWindow({...s, cadence: 'ongoing'}, today).from, -1);
  for (let i = 0; i < 12 && cursor >= s.startDate; i += 1) {
    const w = boardWindow({...s, cadence: 'ongoing'}, cursor);
    const key = periodKey(s, cursor);
    if (!closedKeys.has(key) && settled(w.to)) due.push({key, ...w});
    cursor = addDaysToDateStr(w.from, -1);
  }
  return due.reverse();
}

/** The work date may only fall in a period that is still open. */
export function isDateOpen(
  s: Pick<WorkSprint, 'cadence' | 'period'>,
  date: string,
  closedKeys: Set<string>,
): boolean {
  return !closedKeys.has(periodKey(s, date));
}

export function buildPeriodRecord(
  sprint: WorkSprint,
  allStats: MemberStats[],
  window: {key: string; from: string; to: string},
  closedBy: string,
  today: string = getLocalDateString(),
): WorkPeriodRecord {
  const summary = summarizeSprint(sprint, allStats, today, window);
  return {
    key: window.key,
    from: window.from,
    to: window.to,
    closedAt: new Date().toISOString(),
    closedBy,
    totalPoints: summary.totalPoints,
    totalApproved: summary.totalApproved,
    pendingAtClose: summary.totalPending,
    results: summary.standings.map((r) => ({
      memberId: r.member.id,
      name: r.member.name,
      ...(r.member.team ? {team: r.member.team} : {}),
      rank: r.rank,
      points: r.points,
      approvedCount: r.approvedCount,
      activeDays: r.activeDays,
      qualifies: r.qualifies,
      allTimePoints: r.allTimePoints,
    })),
  };
}

/* ------------------------------------------------------------------------ */
/* Assigned tasks                                                            */
/* ------------------------------------------------------------------------ */

/** Whether a task is on this member's list: everyone, named, or their department. */
export function isAssignedTo(
  task: Pick<WorkTask, 'assigneeIds' | 'forEveryone' | 'departments'>,
  memberId: string,
  department?: string,
): boolean {
  return (
    Boolean(task.forEveryone) ||
    task.assigneeIds.includes(memberId) ||
    Boolean(department && task.departments?.includes(department))
  );
}

/**
 * Suggested points for approving a log. Quantity tasks pay per unit, plus the
 * completion bonus when this log takes the approved total to the target.
 */
export function suggestedTaskPoints(
  task: Pick<WorkTask, 'points' | 'target' | 'completionBonus'>,
  quantity: number,
  approvedBefore = 0,
): number {
  if (!task.target) return task.points;
  const bonus =
    task.completionBonus && approvedBefore < task.target && approvedBefore + quantity >= task.target
      ? task.completionBonus
      : 0;
  return task.points * quantity + bonus;
}

/**
 * Which occurrence of a task a log on `date` completes, or null when the task
 * doesn't run that day (weekdays task on a weekend).
 */
export function taskOccurrence(task: Pick<WorkTask, 'repeat'>, date: string): string | null {
  switch (task.repeat) {
    case 'daily':
      return date;
    case 'weekdays': {
      const dow = new Date(parseDateUtc(date)).getUTCDay();
      return dow === 0 || dow === 6 ? null : date;
    }
    case 'weekly':
      return `w-${weekStart(date)}`;
    default:
      return 'once';
  }
}

/**
 * Logs of a task occurrence get a fixed id, so the same member can't earn the
 * same occurrence twice: the second write finds the first and is refused.
 */
export function taskItemId(taskId: string, memberId: string, occurrence: string): string {
  return `t_${taskId}_${memberId}_${occurrence}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 300);
}

export function isTaskOverdue(task: Pick<WorkTask, 'repeat' | 'dueDate'>, today: string): boolean {
  return task.repeat === 'none' && Boolean(task.dueDate) && today > (task.dueDate as string);
}
