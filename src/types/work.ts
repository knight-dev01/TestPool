/**
 * Workpool: points for work done, incentive sprints for any team (no money).
 * Separate from QA campaigns: own data, own routes (/work, /w/<code>).
 *
 * Storage shape (Firestore):
 *   workSprints/{sprintId}                 WorkSprint (settings + members)
 *   workSprints/{sprintId}/items/{itemId}  WorkItem   (one per submission)
 *   workSprints/{sprintId}/stats/{uid}     MemberStats (kept in step by transactions)
 */

export type WorkMemberRole = 'admin' | 'member';

export interface WorkType {
  id: string;
  label: string;
  /** Points per unit once approved. */
  points: number;
  /** Short hint shown on the log form, e.g. "Link the ticket". */
  hint?: string;
  /** A photo or link is required to submit this type. */
  requiresEvidence?: boolean;
  /** Icon key from the work icon set (client side). */
  icon?: string;
}

export interface WorkMember {
  /** The account uid. */
  id: string;
  name: string;
  email?: string;
  avatarSeed?: string;
  role: WorkMemberRole;
  /** Department (shown as "Department"; stored as team). One of the board's teams. */
  team?: string;
  joinedAt: string;
}

export interface WorkRules {
  /** Days with at least one submission needed to qualify for the top spots. */
  minActiveDays?: number;
  /** Approved items needed to qualify. */
  minApproved?: number;
  /** Most submissions one member can make in a day (spam guard). */
  maxPerDay?: number;
  /**
   * Days after a period ends during which admins can still review its pending
   * work before the period's totals are recorded and locked (default 3).
   */
  closeGraceDays?: number;
  /**
   * Members may also log work nobody assigned, using the work types (default
   * true). Off = only assigned tasks earn points.
   */
  allowOtherWork?: boolean;
}

export interface WorkSprint {
  id: string;
  companyId: string;
  companyName?: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description?: string;
  /** Template the sprint was made from, e.g. 'support'. */
  templateId?: string;
  /**
   * 'sprint': fixed dates. 'ongoing': an everyday board with no end; the
   * leaderboard covers the current week or month and resets on its own.
   */
  cadence: 'sprint' | 'ongoing';
  /** Leaderboard window for ongoing boards. */
  period?: 'week' | 'month';
  /** Set to true by an admin to close an ongoing board. */
  archived?: boolean;
  startDate: string; // YYYY-MM-DD
  /** Last day for sprints; empty for ongoing boards. */
  endDate: string;
  inviteCode: string;
  workTypes: WorkType[];
  /** The board's departments (per board). */
  teams?: string[];
  rules: WorkRules;
  members: WorkMember[];
  /** Mirrors members[].id for array-contains queries. */
  memberIds: string[];
  /**
   * Company-wide board (default): every account in the company is on it, and
   * people who join the company later are added the next time they open the app.
   */
  autoJoin?: boolean;
  /** People an admin took off; auto-join won't add them back. */
  removedIds?: string[];
  /** Set by the server for the viewer. */
  canManage?: boolean;
  /** The company's Workpool Google Sheet, once this board has been sent to it. */
  sheetUrl?: string;
  /** When this board's tabs were last written to the sheet. */
  sheetSyncedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkTaskRepeat = 'none' | 'daily' | 'weekdays' | 'weekly';

/**
 * A task an admin assigns. Members earn its points by logging it and getting
 * it approved. Recurring tasks can be logged once per day (daily/weekdays) or
 * once per week (weekly), by each assignee.
 * Stored at workSprints/{sprintId}/tasks/{taskId}.
 */
export interface WorkTask {
  id: string;
  sprintId: string;
  title: string;
  details?: string;
  /** Optional link to a work type (for reports); points below always win. */
  workTypeId?: string;
  points: number;
  /** Member uids. Empty with forEveryone = every member. */
  assigneeIds: string[];
  forEveryone?: boolean;
  /**
   * Whole departments: everyone whose department is listed has the task. It
   * follows people: move someone to another department and their list changes.
   */
  departments?: string[];
  /**
   * Quantity target per occurrence, e.g. 10 for "Resolve 10 tickets". People
   * log how many they did each time (several logs allowed) until it's met;
   * `points` is then per unit. Unset = a plain done/not-done task.
   */
  target?: number;
  /** Extra points once the approved quantity reaches the target. */
  completionBonus?: number;
  repeat: WorkTaskRepeat;
  /** One-off tasks: the day it's due (YYYY-MM-DD). */
  dueDate?: string;
  /** Proof needed when logging it. */
  requiresEvidence?: boolean;
  files?: {id: string; name: string; mimeType: string}[];
  archived?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** A task as one member sees it today. */
export interface MyWorkTask extends WorkTask {
  /** The occurrence that counts right now ('once', a date, or 'w-<monday>'). */
  occurrence: string;
  /** This member's log for the current occurrence, if any (incl. stage stamps for the live timer). */
  myItem?: Pick<
    WorkItem,
    | 'id' | 'status' | 'points' | 'reviewNote' | 'quantity' | 'note'
    | 'loggedAt' | 'ongoingAt' | 'submittedAt' | 'finalizedAt' | 'createdAt' | 'updatedAt' | 'reviewedAt'
  >;
  /** Quantity tasks: how far this member is with the current occurrence. ("finalized" once counted.) */
  progress?: {approved: number; waiting: number; added: number; target: number};
  overdue: boolean;
}

/**
 * One lifecycle for a Workpool log: Logged → Ongoing → In review → Finalized.
 * (Stored values keep the old names; use `workStageOf` to read them.)
 *   pending  = In review    approved = Finalized
 *   ongoing  = Ongoing (added, not yet submitted for review)
 *   changes  = Ongoing (fix needed, loops back)   rejected = Ongoing (fix needed)
 * A newly added case starts at Ongoing automatically — the individual never
 * picks a stage, and adding a case is not "done": only Finalized counts.
 */
export type WorkItemStatus = 'pending' | 'approved' | 'rejected' | 'changes' | 'ongoing';

/** The single lifecycle stage a stored status belongs to. */
export type WorkStage = 'logged' | 'ongoing' | 'review' | 'finalized';

/** Maps a stored status onto the one lifecycle. Unknown/missing = Logged. */
export function workStageOf(status?: string): WorkStage {
  switch (status) {
    case 'approved':
      return 'finalized';
    case 'pending':
      return 'review';
    case 'ongoing':
    case 'changes':
    case 'rejected':
      return 'ongoing';
    default:
      return 'logged';
  }
}

export const WORK_STAGE_LABEL: Record<WorkStage, string> = {
  logged: 'Logged',
  ongoing: 'Ongoing',
  review: 'In review',
  finalized: 'Finalized',
};

export interface WorkEvidence {
  url: string;
  /** File name for uploaded files, or a short label for a link. */
  label?: string;
  /** Set when uploaded into the company Drive. */
  fileId?: string;
  mimeType?: string;
}

export interface WorkItem {
  id: string;
  /** Set by the device for logs saved offline: the server records each one once. */
  clientRef?: string;
  sprintId: string;
  memberId: string;
  memberName: string;
  /** The assigned task this log completes (unset for other work). */
  taskId?: string;
  /** Which occurrence of a recurring task ('once', a date, or 'w-<monday>'). */
  occurrence?: string;
  workTypeId: string;
  /** Copied at submit time so renames don't change history. */
  workTypeLabel: string;
  title: string;
  note?: string;
  quantity: number;
  date: string; // YYYY-MM-DD the work was done
  evidence?: WorkEvidence[];
  status: WorkItemStatus;
  /** Points awarded; set on approval (snapshot of type points × quantity, or the admin's figure). */
  points: number;
  /**
   * Points this log will earn if approved, worked out at submit time
   * (task points or type points × quantity). 0/absent on older logs.
   * Drives the pending-points totals; `points` above stays 0 until approval.
   */
  potentialPoints?: number;
  reviewerId?: string;
  reviewerName?: string;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  /** Stage timestamps (the time count): when each step happened. Older logs fall back to createdAt/reviewedAt. */
  loggedAt?: string;
  ongoingAt?: string;
  submittedAt?: string;
  finalizedAt?: string;
}

export interface MemberStats {
  memberId: string;
  approvedPoints: number;
  approvedCount: number;
  pendingCount: number;
  /** Points on logs still waiting for review (`potentialPoints` summed). */
  pendingPoints: number;
  rejectedCount: number;
  /** Submissions per day (rejected ones excluded). Drives streaks and active days. */
  days: Record<string, number>;
  /** Approved points per day the work was done. Any week/month total comes from this. */
  dayPoints: Record<string, number>;
  /** Approved items per day. */
  dayApproved: Record<string, number>;
  /** Approved quantity per work type. */
  byType: Record<string, number>;
  lastActivityAt?: string;
}

export interface WorkLevel {
  name: string;
  minPoints: number;
}

export type WorkBadgeId =
  | 'first-approval'
  | 'on-a-roll'
  | 'full-sprint'
  | 'all-rounder'
  | 'top-three';

export interface WorkStanding {
  member: WorkMember;
  rank: number;
  /** Points in the window (ranks use this). */
  points: number;
  /** Points over the whole board; levels use this so they never drop. */
  allTimePoints: number;
  pendingCount: number;
  /** Points waiting for review right now (not yet in `points`). */
  pendingPoints: number;
  approvedCount: number;
  activeDays: number;
  streak: number;
  loggedToday: boolean;
  qualifies: boolean;
  level: {current: WorkLevel; next: WorkLevel | null; progress: number};
  badges: WorkBadgeId[];
}

export interface WorkSprintSummary {
  /** Window the points and ranks cover (whole sprint, or this week/month). */
  from: string;
  to: string;
  totalDays: number;
  dayNumber: number;
  status: 'upcoming' | 'active' | 'ended';
  /** Points earned in the window. */
  totalPoints: number;
  totalApproved: number;
  totalPending: number;
  /** Points waiting for review across the board right now. */
  totalPendingPoints: number;
  activeToday: number;
  standings: WorkStanding[];
  /** Team totals when the sprint uses teams. */
  teams: {team: string; points: number; members: number}[];
}

/**
 * A closed leaderboard period (a month or week of an ongoing board, or a whole
 * sprint), saved once and never recomputed unless an admin re-closes it.
 * Stored at workSprints/{sprintId}/periods/{key}.
 */
export interface WorkPeriodRecord {
  /** 'YYYY-MM' for a month, 'w-YYYY-MM-DD' (the Monday) for a week, 'sprint' for a sprint. */
  key: string;
  from: string;
  to: string;
  closedAt: string;
  /** 'auto' when closed by the system, otherwise the admin's uid. */
  closedBy: string;
  totalPoints: number;
  totalApproved: number;
  /** Items still pending when the period closed (they no longer change this record). */
  pendingAtClose: number;
  results: {
    memberId: string;
    name: string;
    team?: string;
    rank: number;
    points: number;
    approvedCount: number;
    activeDays: number;
    qualifies: boolean;
    /** All-time points at close, so growth month to month is visible. */
    allTimePoints: number;
  }[];
}

export interface WorkInvitePreview {
  id: string;
  name: string;
  companyName: string;
  ownerName: string;
  inviteCode: string;
  cadence: 'sprint' | 'ongoing';
  period?: 'week' | 'month';
  startDate: string;
  endDate: string;
  memberCount: number;
  workTypes: {label: string; points: number}[];
}
