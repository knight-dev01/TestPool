/** Browser client for the Workpool API (server/workRoutes.ts). */
import {getAuthToken} from './auth.ts';
import type {
  MyWorkTask,
  WorkEvidence,
  WorkInvitePreview,
  WorkItem,
  WorkItemStatus,
  WorkPeriodRecord,
  WorkRules,
  WorkSprint,
  WorkSprintSummary,
  WorkStanding,
  WorkTask,
  WorkTaskRepeat,
  WorkType,
} from '../types/work.ts';

async function call<T>(method: string, url: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    method,
    headers,
    ...(body !== undefined ? {body: JSON.stringify(body)} : {}),
  });
  if (!res.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      message = ((await res.json()) as {error?: string}).error || message;
    } catch {
      // not JSON
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

const b = (id: string) => `/api/work/boards/${encodeURIComponent(id)}`;

export interface BoardListRow {
  board: WorkSprint;
  summary: Pick<WorkSprintSummary, 'status' | 'from' | 'to' | 'totalPoints' | 'totalPending' | 'activeToday'> & {
    members: number;
    /** Admins only: logs waiting for review. */
    toReview?: number;
  };
  /** The viewer's own standing, when they're a member. */
  mine?: WorkStanding;
}

export interface BoardDetail {
  board: WorkSprint;
  summary: WorkSprintSummary;
  /** Admins: every task. Members: their tasks for today, to-do first. */
  tasks: (WorkTask | MyWorkTask)[];
  /** Admins who are also members get their own to-do list here. */
  myTasks?: MyWorkTask[];
  closedPeriods: string[];
  currentPeriod: string;
  today: string;
}

export interface BoardInput {
  name: string;
  description?: string;
  templateId?: string;
  cadence: 'sprint' | 'ongoing';
  period?: 'week' | 'month';
  startDate?: string;
  endDate?: string;
  workTypes?: Partial<WorkType>[];
  rules?: WorkRules;
  teams?: string[];
  /** With teams: a department being renamed (people and tasks follow it). */
  renameTeam?: {from: string; to: string};
  /** Whole company (default true). False = only memberIds. */
  autoJoin?: boolean;
  /** Company accounts to start with when autoJoin is false. */
  memberIds?: string[];
}

export interface TaskInput {
  title: string;
  details?: string;
  points: number;
  assigneeIds?: string[];
  forEveryone?: boolean;
  departments?: string[];
  /** Quantity target per occurrence (0/unset = plain task). */
  target?: number;
  completionBonus?: number;
  repeat: WorkTaskRepeat;
  dueDate?: string;
  workTypeId?: string;
  requiresEvidence?: boolean;
  archived?: boolean;
}

export interface LogInput {
  /** From the offline outbox, so a resend never creates a second log. */
  clientRef?: string;
  /** Log an assigned task... */
  taskId?: string;
  /** ...or other work of this type. */
  workTypeId?: string;
  title?: string;
  note?: string;
  quantity?: number;
  date?: string;
  evidence?: WorkEvidence[];
}

export const workApi = {
  listBoards: () => call<{boards: BoardListRow[]; today: string}>('GET', '/api/work/boards'),
  createBoard: (input: BoardInput) => call<{board: WorkSprint}>('POST', '/api/work/boards', input),
  getBoard: (id: string) => call<BoardDetail>('GET', b(id)),
  updateBoard: (id: string, patch: Partial<BoardInput> & {archived?: boolean}) =>
    call<{board: WorkSprint}>('PATCH', b(id), patch),
  deleteBoard: (id: string) => call<{ok: true}>('DELETE', b(id)),
  resetInvite: (id: string) => call<{board: WorkSprint}>('POST', `${b(id)}/invite/reset`, {}),

  invitePreview: (code: string) =>
    call<{invite: WorkInvitePreview}>('GET', `/api/public/work-invite/${encodeURIComponent(code)}`, undefined, false),
  join: (code: string) =>
    call<{board: WorkSprint; alreadyJoined?: boolean}>('POST', `/api/work/join/${encodeURIComponent(code)}`, {}),
  addMembers: (id: string, userIds: string[], team?: string) =>
    call<{board: WorkSprint}>('POST', `${b(id)}/members`, {userIds, team}),
  setMemberTeam: (id: string, uid: string, team: string) =>
    call<{board: WorkSprint}>('PATCH', `${b(id)}/members/${encodeURIComponent(uid)}`, {team}),
  removeMember: (id: string, uid: string) =>
    call<{board: WorkSprint}>('DELETE', `${b(id)}/members/${encodeURIComponent(uid)}`),

  createTask: (id: string, input: TaskInput) => call<{task: WorkTask}>('POST', `${b(id)}/tasks`, input),
  updateTask: (id: string, taskId: string, input: Partial<TaskInput>) =>
    call<{task: WorkTask}>('PATCH', `${b(id)}/tasks/${encodeURIComponent(taskId)}`, input),
  deleteTask: (id: string, taskId: string) =>
    call<{ok: true}>('DELETE', `${b(id)}/tasks/${encodeURIComponent(taskId)}`),

  listItems: (
    id: string,
    q: {member?: string; status?: WorkItemStatus; from?: string; to?: string; task?: string; limit?: number} = {},
  ) => {
    const qs = new URLSearchParams(
      Object.entries(q).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]])),
    ).toString();
    return call<{items: WorkItem[]}>('GET', `${b(id)}/items${qs ? `?${qs}` : ''}`);
  },
  log: (id: string, input: LogInput) => call<{item: WorkItem}>('POST', `${b(id)}/items`, input),
  editLog: (id: string, itemId: string, input: Partial<LogInput>) =>
    call<{item: WorkItem}>('PATCH', `${b(id)}/items/${encodeURIComponent(itemId)}`, input),
  deleteLog: (id: string, itemId: string) =>
    call<{ok: true}>('DELETE', `${b(id)}/items/${encodeURIComponent(itemId)}`),
  review: (id: string, itemId: string, decision: 'approve' | 'reject' | 'changes', note?: string, points?: number) =>
    call<{item: WorkItem; lateForClosedPeriod: boolean}>(
      'POST',
      `${b(id)}/items/${encodeURIComponent(itemId)}/review`,
      {decision, note, points},
    ),

  syncSheet: (id: string) => call<{url: string; syncedAt: string}>('POST', `${b(id)}/sheet`, {}),
  periods: (id: string) => call<{periods: WorkPeriodRecord[]}>('GET', `${b(id)}/periods`),
  closePeriod: (id: string, key?: string) =>
    call<{period: WorkPeriodRecord}>('POST', `${b(id)}/periods/close`, key ? {key} : {}),
  repair: (id: string) => call<{ok: true; members: number; items: number}>('POST', `${b(id)}/repair`, {}),
};
