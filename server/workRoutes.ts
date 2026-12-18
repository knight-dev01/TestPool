/**
 * Workpool API. Points only. Mounted by server.ts with registerWorkRoutes().
 *
 * Boards
 *   GET    /api/work/boards                       my boards (admins: whole company)
 *   POST   /api/work/boards                       create (admin)
 *   GET    /api/work/boards/:id                   board + standings + tasks (+ closes ended periods)
 *   PATCH  /api/work/boards/:id                   settings (admin)
 *   DELETE /api/work/boards/:id                   delete (admin)
 *   POST   /api/work/boards/:id/invite/reset      new invite code (admin)
 * Members
 *   GET    /api/public/work-invite/:code          invite preview (no sign-in)
 *   POST   /api/work/join/:code                   join by invite
 *   POST   /api/work/boards/:id/members           add company accounts (admin)
 *   PATCH  /api/work/boards/:id/members/:uid      department (admin)
 *   DELETE /api/work/boards/:id/members/:uid      remove (admin)
 * Tasks (assigned work)
 *   POST   /api/work/boards/:id/tasks             create (admin)
 *   PATCH  /api/work/boards/:id/tasks/:taskId     edit (admin)
 *   DELETE /api/work/boards/:id/tasks/:taskId     delete (admin)
 * Logs
 *   GET    /api/work/boards/:id/items             admins: any; members: their own
 *   POST   /api/work/boards/:id/items             log a task or other work
 *   PATCH  /api/work/boards/:id/items/:itemId     edit own (pending / changes asked)
 *   DELETE /api/work/boards/:id/items/:itemId     own pending, or admin
 *   POST   /api/work/boards/:id/items/:itemId/review   approve / reject / changes (admin)
 * Monthly (period) totals
 *   GET    /api/work/boards/:id/periods           closed months/weeks, newest first
 *   POST   /api/work/boards/:id/periods/close     close the last ended period now, or re-close one (admin)
 *   POST   /api/work/boards/:id/repair            rebuild totals from logs (admin)
 */
import type {Express, NextFunction, Request, Response} from 'express';
import {addDaysToDateStr, getCampaignTotalDays, getLocalDateString} from '../src/lib/calculate.ts';
import {generateId, generateInviteCode} from '../src/lib/seed.ts';
import {
  WORK_LIMITS,
  applyItemToStats,
  boardWindow,
  buildPeriodRecord,
  isAssignedTo,
  isDateOpen,
  isTaskOverdue,
  periodKey,
  suggestedTaskPoints,
  periodsDueToClose,
  statsFromItems,
  summarizeSprint,
  taskItemId,
  taskOccurrence,
} from '../src/lib/work.ts';
import {findWorkTemplate} from '../src/lib/workTemplates.ts';
import type {AccountRole, AuthUser, ServerUserRecord} from '../src/types/testpool.ts';
import type {
  MemberStats,
  MyWorkTask,
  WorkEvidence,
  WorkInvitePreview,
  WorkItem,
  WorkMember,
  WorkRules,
  WorkSprint,
  WorkTask,
  WorkTaskRepeat,
  WorkType,
} from '../src/types/work.ts';
import {WorkError, getWorkStorage, type WorkStorage} from './workStorage.ts';
import {driveFileUrl} from './googleDrive.ts';
import {boardSheetTabs} from './workSheets.ts';

type AuthedRequest = Request & {authUser?: AuthUser};

export interface WorkRouteDeps {
  projectId: string;
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => unknown;
  getUser: (uid: string) => Promise<ServerUserRecord | null>;
  saveUser: (user: ServerUserRecord) => Promise<void>;
  companyIdOfUser: (u: {uid: string; accountRole: AccountRole; companyOwnerId?: string}) => string;
  /** Non-admin accounts in the admin's company (the same people QA campaigns use). */
  companyMembers: (admin: AuthUser) => Promise<ServerUserRecord[]>;
  /**
   * Writes a board's tabs to the company's Workpool Google Sheet. Returns the
   * sheet's link, or null when the company Google Drive isn't connected.
   */
  syncSheet?: (board: WorkSprint, tabs: {title: string; rows: (string | number)[][]}[]) => Promise<{url: string} | null>;
  /**
   * Move a deleted log's proof files to the company Drive trash (best effort).
   * Absent when no company Drive helper is wired up.
   */
  trashFiles?: (companyId: string, fileIds: string[]) => Promise<void>;
}

/* ------------------------------------------------------------------ input */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v);

function readWorkTypes(raw: unknown, existing: WorkType[] = []): WorkType[] {
  if (!Array.isArray(raw)) throw new WorkError(400, 'Add at least one work type');
  const types = raw.slice(0, WORK_LIMITS.maxWorkTypes).map((t: Partial<WorkType>) => {
    const label = str(t?.label, 60);
    if (!label) throw new WorkError(400, 'Every work type needs a name');
    const keep = existing.find((e) => e.id === t?.id);
    return {
      id: keep?.id || generateId('wt'),
      label,
      points: int(t?.points, 0, 10_000, 10),
      ...(str(t?.hint, 120) ? {hint: str(t?.hint, 120)} : {}),
      ...(t?.requiresEvidence ? {requiresEvidence: true} : {}),
      ...(str(t?.icon, 30) ? {icon: str(t?.icon, 30)} : {}),
    };
  });
  if (types.length === 0) throw new WorkError(400, 'Add at least one work type');
  return types;
}

function readRules(raw: unknown, base: WorkRules = {}): WorkRules {
  const r = (raw ?? {}) as WorkRules;
  return {
    minActiveDays: int(r.minActiveDays ?? base.minActiveDays, 0, 366, 0),
    minApproved: int(r.minApproved ?? base.minApproved, 0, 10_000, 0),
    maxPerDay: int(r.maxPerDay ?? base.maxPerDay, 1, 500, WORK_LIMITS.defaultMaxPerDay),
    closeGraceDays: int(r.closeGraceDays ?? base.closeGraceDays, 0, 14, 3),
    allowOtherWork: (r.allowOtherWork ?? base.allowOtherWork) !== false,
  };
}

function readSchedule(
  body: Record<string, unknown>,
  current?: Pick<WorkSprint, 'cadence' | 'period' | 'startDate' | 'endDate'>,
) {
  const cadence = (body.cadence ?? current?.cadence ?? 'ongoing') === 'sprint' ? 'sprint' : 'ongoing';
  const period = (body.period ?? current?.period ?? 'month') === 'week' ? 'week' : 'month';
  const startDate = (body.startDate ?? current?.startDate ?? getLocalDateString()) as string;
  if (!isDate(startDate)) throw new WorkError(400, 'Pick a start date');
  let endDate = '';
  if (cadence === 'sprint') {
    endDate = (body.endDate ?? current?.endDate) as string;
    if (!isDate(endDate) || endDate < startDate) throw new WorkError(400, 'Pick an end date after the start');
    if (getCampaignTotalDays(startDate, endDate) > WORK_LIMITS.maxSprintDays) {
      throw new WorkError(400, `A sprint can be at most ${WORK_LIMITS.maxSprintDays} days. Use an everyday board for longer.`);
    }
  }
  return {cadence, ...(cadence === 'ongoing' ? {period} : {}), startDate, endDate} as Pick<
    WorkSprint,
    'cadence' | 'period' | 'startDate' | 'endDate'
  >;
}

function readEvidence(raw: unknown): WorkEvidence[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, WORK_LIMITS.maxEvidence).flatMap((e: Partial<WorkEvidence>) => {
    // Uploaded files: the link is always the file's own Drive page.
    const fileId = /^[A-Za-z0-9_-]{10,200}$/.test(str(e?.fileId, 200)) ? str(e?.fileId, 200) : '';
    const url = fileId ? driveFileUrl(fileId) : str(e?.url, 2000);
    if (!/^https:\/\//i.test(url)) return [];
    return [
      {
        url,
        ...(str(e?.label, 120) ? {label: str(e?.label, 120)} : {}),
        ...(fileId ? {fileId} : {}),
        ...(str(e?.mimeType, 100) ? {mimeType: str(e?.mimeType, 100)} : {}),
      },
    ];
  });
}

function readTask(body: Record<string, unknown>, board: WorkSprint, base?: WorkTask): Omit<WorkTask, 'id' | 'sprintId' | 'createdBy' | 'createdAt' | 'updatedAt'> {
  const title = str(body.title ?? base?.title, WORK_LIMITS.maxTitle);
  if (!title) throw new WorkError(400, 'Give the task a title');
  const repeats: WorkTaskRepeat[] = ['none', 'daily', 'weekdays', 'weekly'];
  const repeat = repeats.includes(body.repeat as WorkTaskRepeat)
    ? (body.repeat as WorkTaskRepeat)
    : base?.repeat ?? 'none';
  const forEveryone = Boolean(body.forEveryone ?? base?.forEveryone);
  const memberIds = new Set(board.members.filter((m) => m.role === 'member').map((m) => m.id));
  const assigneeIds = forEveryone
    ? []
    : (Array.isArray(body.assigneeIds) ? (body.assigneeIds as unknown[]) : base?.assigneeIds ?? [])
        .map((v) => String(v))
        .filter((id) => memberIds.has(id));
  const boardDepartments = new Set(board.teams ?? []);
  const departments = forEveryone
    ? []
    : [
        ...new Set(
          (Array.isArray(body.departments) ? (body.departments as unknown[]) : base?.departments ?? [])
            .map((v) => str(v, 40))
            .filter((d) => boardDepartments.has(d)),
        ),
      ];
  if (!forEveryone && assigneeIds.length === 0 && departments.length === 0) {
    throw new WorkError(400, 'Assign the task to someone or a department');
  }
  const target = int(body.target ?? base?.target, 0, WORK_LIMITS.maxQuantity, 0);
  const completionBonus = target ? int(body.completionBonus ?? base?.completionBonus, 0, 10_000, 0) : 0;
  const workTypeId = str(body.workTypeId ?? base?.workTypeId, 60);
  const dueDate = (body.dueDate ?? base?.dueDate) as string | undefined;
  const details = str(body.details ?? base?.details, WORK_LIMITS.maxNote);
  return {
    title,
    ...(details ? {details} : {}),
    ...(workTypeId && board.workTypes.some((t) => t.id === workTypeId) ? {workTypeId} : {}),
    points: int(body.points ?? base?.points, 0, 10_000, 10),
    assigneeIds,
    ...(forEveryone ? {forEveryone: true} : {}),
    ...(departments.length ? {departments} : {}),
    ...(target ? {target} : {}),
    ...(completionBonus ? {completionBonus} : {}),
    repeat,
    ...(repeat === 'none' && isDate(dueDate) ? {dueDate} : {}),
    ...((body.requiresEvidence ?? base?.requiresEvidence) ? {requiresEvidence: true} : {}),
    ...(base?.files ? {files: base.files} : {}),
    ...((body.archived ?? base?.archived) ? {archived: true} : {}),
  };
}

/* ---------------------------------------------------------------- helpers */

/** {from, to} when a department is being renamed. */
function readRename(raw: unknown): {from: string; to: string} | null {
  const r = (raw ?? {}) as {from?: unknown; to?: unknown};
  const from = str(r.from, 40);
  const to = str(r.to, 40);
  return from && to && from !== to ? {from, to} : null;
}

function statsDelta(stats: MemberStats, before: WorkItem | null, after: WorkItem | null): MemberStats {
  let s = stats;
  if (before) s = applyItemToStats(s, before, -1);
  if (after) s = applyItemToStats(s, after, 1);
  return s;
}

export function registerWorkRoutes(app: Express, deps: WorkRouteDeps): void {
  const store = () => getWorkStorage(deps.projectId);

  const handle =
    (fn: (req: AuthedRequest, res: Response, db: WorkStorage) => Promise<void>) =>
    async (req: AuthedRequest, res: Response) => {
      try {
        await fn(req, res, await store());
      } catch (err) {
        if (err instanceof WorkError) {
          res.status(err.status).json({error: err.message});
          return;
        }
        console.error(`${req.method} ${req.path} error:`, err);
        res.status(500).json({error: 'Something went wrong. Please try again.'});
      }
    };

  const canManage = (board: WorkSprint, user: AuthUser) =>
    Boolean(user.isSuperAdmin) ||
    (user.accountRole === 'admin' && deps.companyIdOfUser(user) === board.companyId);

  const isMember = (board: WorkSprint, uid: string) =>
    board.members.some((m) => m.id === uid && m.role === 'member');

  /** Loads a board the viewer may see; `manage` requires admin rights. */
  async function loadBoard(db: WorkStorage, req: AuthedRequest, manage = false) {
    const user = req.authUser!;
    const board = await db.getSprint(String(req.params.id));
    if (!board) throw new WorkError(404, 'Board not found');
    const admin = canManage(board, user);
    if (manage && !admin) throw new WorkError(403, 'Only company admins can do that');
    if (!admin && !board.memberIds.includes(user.uid)) throw new WorkError(403, 'You are not on this board');
    return {board, user, admin};
  }

  /** What the viewer may see: emails only for admins. */
  const forViewer = (board: WorkSprint, admin: boolean): WorkSprint => ({
    ...board,
    canManage: admin,
    members: admin ? board.members : board.members.map(({email: _e, ...m}) => m),
    ...(admin ? {} : {removedIds: undefined, sheetUrl: undefined, sheetSyncedAt: undefined}),
  });

  /**
   * Records any ended month/week (or the whole sprint) whose review grace has
   * passed. Runs on reads, so no scheduler is needed; savePeriod only writes
   * a key once, so concurrent requests can't double-close.
   */
  async function closeDuePeriods(db: WorkStorage, board: WorkSprint, today: string) {
    const closed = new Set((await db.listPeriods(board.id)).map((p) => p.key));
    const due = periodsDueToClose(board, today, closed);
    if (due.length === 0) return closed;
    const stats = await db.listStats(board.id);
    for (const w of due) {
      if (await db.savePeriod(board.id, buildPeriodRecord(board, stats, w, 'auto', today))) {
        closed.add(w.key);
      }
    }
    return closed;
  }

  /** One member's logs (not rejected) for one occurrence of a task. */
  async function occurrenceLogs(db: WorkStorage, boardId: string, taskId: string, uid: string, occurrence: string) {
    return (await db.listItems(boardId, {memberId: uid, taskId, limit: 1000})).filter(
      (i) => i.occurrence === occurrence && i.status !== 'rejected',
    );
  }

  async function tasksForMember(db: WorkStorage, board: WorkSprint, uid: string, today: string): Promise<MyWorkTask[]> {
    const department = board.members.find((m) => m.id === uid)?.team;
    const tasks = (await db.listTasks(board.id)).filter((t) => !t.archived && isAssignedTo(t, uid, department));
    const out: MyWorkTask[] = [];
    await Promise.all(
      tasks.map(async (t) => {
        const occurrence = taskOccurrence(t, today);
        if (!occurrence) return; // e.g. a weekdays task on a weekend
        if (t.target) {
          // Quantity task: several logs add up until the target is met.
          const logs = await occurrenceLogs(db, board.id, t.id, uid, occurrence);
          const approved = logs.filter((i) => i.status === 'approved').reduce((n, i) => n + i.quantity, 0);
          const waiting = logs.filter((i) => i.status === 'pending').reduce((n, i) => n + i.quantity, 0);
          const addedQty = logs
            .filter((i) => i.status === 'ongoing' || i.status === 'changes')
            .reduce((n, i) => n + i.quantity, 0);
          const fix = logs.find((i) => i.status === 'changes');
          const addedItem = [...logs]
            .filter((i) => i.status === 'ongoing')
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          const latest = [...logs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          const shown = fix ?? addedItem ?? (approved + waiting >= t.target ? latest : undefined);
          out.push({
            ...t,
            occurrence,
            progress: {approved, waiting, added: addedQty, target: t.target},
            ...(shown
              ? {
                  myItem: {
                    id: shown.id, status: shown.status, points: shown.points, quantity: shown.quantity,
                    createdAt: shown.createdAt, updatedAt: shown.updatedAt,
                    ...(shown.note ? {note: shown.note} : {}),
                    ...(shown.reviewNote ? {reviewNote: shown.reviewNote} : {}),
                    ...(shown.loggedAt ? {loggedAt: shown.loggedAt} : {}),
                    ...(shown.ongoingAt ? {ongoingAt: shown.ongoingAt} : {}),
                    ...(shown.submittedAt ? {submittedAt: shown.submittedAt} : {}),
                    ...(shown.finalizedAt ? {finalizedAt: shown.finalizedAt} : {}),
                    ...(shown.reviewedAt ? {reviewedAt: shown.reviewedAt} : {}),
                  },
                }
              : {}),
            overdue: approved + waiting + addedQty < t.target && isTaskOverdue(t, today),
          });
          return;
        }
        const item = await db.getItem(board.id, taskItemId(t.id, uid, occurrence));
        out.push({
          ...t,
          occurrence,
          ...(item
            ? {
                myItem: {
                  id: item.id, status: item.status, points: item.points, quantity: item.quantity,
                  createdAt: item.createdAt, updatedAt: item.updatedAt,
                  ...(item.note ? {note: item.note} : {}),
                  ...(item.reviewNote ? {reviewNote: item.reviewNote} : {}),
                  ...(item.loggedAt ? {loggedAt: item.loggedAt} : {}),
                  ...(item.ongoingAt ? {ongoingAt: item.ongoingAt} : {}),
                  ...(item.submittedAt ? {submittedAt: item.submittedAt} : {}),
                  ...(item.finalizedAt ? {finalizedAt: item.finalizedAt} : {}),
                  ...(item.reviewedAt ? {reviewedAt: item.reviewedAt} : {}),
                },
              }
            : {}),
          overdue: !item && isTaskOverdue(t, today),
        });
      }),
    );
    // To do first (overdue, then due soonest), done last.
    const rank = (t: MyWorkTask) =>
      t.myItem ? (t.myItem.status === 'changes' || t.myItem.status === 'ongoing' ? 1 : 3) : t.overdue ? 0 : 2;
    return out.sort((a, b) => rank(a) - rank(b) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  }

  /* --------------------------------------------------------------- public */

  app.get('/api/public/work-invite/:code', handle(async (req, res, db) => {
    const board = await db.findSprintByInvite(String(req.params.code));
    if (!board || board.archived) throw new WorkError(404, 'Invite link not found');
    const preview: WorkInvitePreview = {
      id: board.id,
      name: board.name,
      companyName: board.companyName || '',
      ownerName: board.ownerName,
      inviteCode: board.inviteCode,
      cadence: board.cadence,
      ...(board.period ? {period: board.period} : {}),
      startDate: board.startDate,
      endDate: board.endDate,
      memberCount: board.members.filter((m) => m.role === 'member').length,
      workTypes: board.workTypes.map((t) => ({label: t.label, points: t.points})),
    };
    res.json({invite: preview});
  }));

  /* --------------------------------------------------------------- boards */

  app.get('/api/work/boards', deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser!;
    const today = getLocalDateString();
    const companyId = deps.companyIdOfUser(user);
    let boards: WorkSprint[];
    if (user.accountRole === 'admin' && companyId) {
      boards = await db.listSprintsByCompany(companyId);
    } else {
      boards = await db.listSprintsByMember(user.uid);
      // Inherit company-wide boards: new staff land on them without an invite.
      if (companyId) {
        const missing = (await db.listSprintsByCompany(companyId)).filter(
          (b) => b.autoJoin && !b.archived && !b.memberIds.includes(user.uid) && !b.removedIds?.includes(user.uid),
        );
        for (const m of missing) {
          const joined = await db.updateSprint(m.id, (b) =>
            b.memberIds.includes(user.uid) || b.removedIds?.includes(user.uid) || b.members.length >= WORK_LIMITS.maxMembers
              ? null
              : addMembers(b, [memberFrom(user)]),
          );
          if (joined?.memberIds.includes(user.uid)) boards.push(joined);
        }
      }
    }
    const rows = await Promise.all(
      boards.map(async (b) => {
        const admin = canManage(b, user);
        const summary = summarizeSprint(b, await db.listStats(b.id), today);
        const mine = summary.standings.find((s) => s.member.id === user.uid);
        return {
          board: forViewer(b, admin),
          summary: {
            status: summary.status,
            from: summary.from,
            to: summary.to,
            totalPoints: summary.totalPoints,
            totalPending: summary.totalPending,
            activeToday: summary.activeToday,
            members: summary.standings.length,
            // Admins: logs waiting for them (stats also count ones sent back for a fix).
            ...(admin ? {toReview: (await db.listItems(b.id, {status: 'pending', limit: 1000})).length} : {}),
          },
          ...(mine ? {mine} : {}),
        };
      }),
    );
    res.json({boards: rows, today});
  }));

  app.post('/api/work/boards', deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser!;
    if (user.accountRole !== 'admin') throw new WorkError(403, 'Only company admins can create boards');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = str(body.name, 80);
    if (!name) throw new WorkError(400, 'Give the board a name');
    const template = findWorkTemplate(str(body.templateId, 40));
    const workTypes = readWorkTypes(body.workTypes ?? template?.workTypes);
    const schedule = readSchedule(body);
    let inviteCode = generateInviteCode();
    while (await db.findSprintByInvite(inviteCode)) inviteCode = generateInviteCode();
    const now = new Date().toISOString();
    const teams = Array.isArray(body.teams)
      ? [...new Set((body.teams as unknown[]).map((t) => str(t, 40)).filter(Boolean))].slice(0, 30)
      : [];
    const board: WorkSprint = {
      id: generateId('wb'),
      companyId: deps.companyIdOfUser(user),
      ...(user.companyName ? {companyName: user.companyName} : {}),
      ownerId: user.uid,
      ownerName: user.name,
      name,
      ...(str(body.description, 500) ? {description: str(body.description, 500)} : {}),
      ...(template ? {templateId: template.id} : {}),
      ...schedule,
      inviteCode,
      workTypes,
      ...(teams.length ? {teams} : {}),
      rules: readRules(body.rules, template?.rules),
      members: [],
      memberIds: [],
      autoJoin: body.autoJoin !== false,
      createdAt: now,
      updatedAt: now,
    };
    // Company-based: start with everyone in the company, or the people picked.
    const staff = await deps.companyMembers(user);
    const picked = Array.isArray(body.memberIds) ? new Set((body.memberIds as unknown[]).map(String)) : null;
    const startWith = board.autoJoin ? staff : staff.filter((u) => picked?.has(u.uid));
    if (startWith.length > WORK_LIMITS.maxMembers) {
      throw new WorkError(400, `A board can have at most ${WORK_LIMITS.maxMembers} people`);
    }
    board.members = startWith.map((u) => memberFrom(u));
    board.memberIds = board.members.map((m) => m.id);
    await db.createSprint(board);
    res.status(201).json({board: forViewer(board, true)});
  }));

  app.get('/api/work/boards/:id', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user, admin} = await loadBoard(db, req);
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    const summary = summarizeSprint(board, await db.listStats(board.id), today);
    const tasks = admin
      ? await db.listTasks(board.id)
      : await tasksForMember(db, board, user.uid, today);
    res.json({
      board: forViewer(board, admin),
      summary,
      tasks,
      // Members on the board also get their own to-do list when the viewer is an admin who is also a member.
      ...(admin && isMember(board, user.uid) ? {myTasks: await tasksForMember(db, board, user.uid, today)} : {}),
      closedPeriods: [...closed],
      currentPeriod: board.cadence === 'ongoing' ? periodKey(board, today) : 'sprint',
      today,
    });
  }));

  app.patch('/api/work/boards/:id', deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = await db.updateSprint(String(req.params.id), (b) => {
      const next: WorkSprint = {...b, updatedAt: new Date().toISOString()};
      if (body.name !== undefined) {
        next.name = str(body.name, 80);
        if (!next.name) throw new WorkError(400, 'Give the board a name');
      }
      if (body.description !== undefined) next.description = str(body.description, 500);
      if (body.workTypes !== undefined) next.workTypes = readWorkTypes(body.workTypes, b.workTypes);
      if (body.rules !== undefined) next.rules = readRules(body.rules, b.rules);
      if (['cadence', 'period', 'startDate', 'endDate'].some((k) => body[k] !== undefined)) {
        Object.assign(next, readSchedule(body, b));
        if (next.cadence === 'ongoing') next.endDate = '';
        else delete next.period;
      }
      if (body.teams !== undefined && Array.isArray(body.teams)) {
        next.teams = [...new Set((body.teams as unknown[]).map((t) => str(t, 40)).filter(Boolean))].slice(0, 30);
        const rename = readRename(body.renameTeam);
        const kept = new Set(next.teams);
        // People follow a renamed department; a removed one leaves them unassigned.
        next.members = b.members.map((m) => {
          if (!m.team) return m;
          const team = rename && m.team === rename.from ? rename.to : m.team;
          return kept.has(team) ? {...m, team} : {...m, team: undefined};
        });
      }
      if (body.archived !== undefined) next.archived = Boolean(body.archived);
      if (body.autoJoin !== undefined) next.autoJoin = Boolean(body.autoJoin);
      return next;
    });
    // Tasks given to a renamed or removed department follow it.
    if (body.teams !== undefined && updated) {
      const rename = readRename(body.renameTeam);
      const kept = new Set(updated.teams ?? []);
      for (const t of await db.listTasks(updated.id)) {
        if (!t.departments?.length) continue;
        const departments = [...new Set(t.departments.map((d) => (rename && d === rename.from ? rename.to : d)))].filter((d) => kept.has(d));
        if (departments.join('|') === t.departments.join('|')) continue;
        const {departments: _old, ...rest} = t;
        await db.saveTask({...rest, ...(departments.length ? {departments} : {}), updatedAt: new Date().toISOString()});
      }
    }
    res.json({board: forViewer(updated!, true)});
  }));

  app.delete('/api/work/boards/:id', deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    await db.deleteSprint(String(req.params.id));
    res.json({ok: true});
  }));

  app.post('/api/work/boards/:id/invite/reset', deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    let code = generateInviteCode();
    while (await db.findSprintByInvite(code)) code = generateInviteCode();
    const updated = await db.updateSprint(String(req.params.id), (b) => ({
      ...b,
      inviteCode: code,
      updatedAt: new Date().toISOString(),
    }));
    res.json({board: forViewer(updated!, true)});
  }));

  /* -------------------------------------------------------------- members */

  const memberFrom = (u: ServerUserRecord | AuthUser, team?: string): WorkMember => ({
    id: u.uid,
    name: u.name,
    email: u.email,
    ...(u.avatarSeed ? {avatarSeed: u.avatarSeed} : {}),
    role: 'member',
    ...(team ? {team} : {}),
    joinedAt: new Date().toISOString(),
  });

  const addMembers = (b: WorkSprint, members: WorkMember[]): WorkSprint => {
    const fresh = members.filter((m) => !b.memberIds.includes(m.id));
    if (b.members.length + fresh.length > WORK_LIMITS.maxMembers) {
      throw new WorkError(400, `A board can have at most ${WORK_LIMITS.maxMembers} people`);
    }
    const added = new Set(members.map((m) => m.id));
    return {
      ...b,
      members: [...b.members, ...fresh],
      memberIds: [...b.memberIds, ...fresh.map((m) => m.id)],
      ...(b.removedIds ? {removedIds: b.removedIds.filter((id) => !added.has(id))} : {}),
      updatedAt: new Date().toISOString(),
    };
  };

  app.post('/api/work/join/:code', deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser!;
    const found = await db.findSprintByInvite(String(req.params.code));
    if (!found || found.archived) throw new WorkError(404, 'Invite link not found');
    if (found.memberIds.includes(user.uid)) {
      res.json({board: forViewer(found, canManage(found, user)), alreadyJoined: true});
      return;
    }
    if (user.accountRole === 'admin' && deps.companyIdOfUser(user) !== found.companyId) {
      throw new WorkError(403, 'Admin accounts can only join their own company’s boards');
    }
    // Members belong to one company, as with QA campaigns.
    const record = await deps.getUser(user.uid);
    if (record && user.accountRole === 'user') {
      if (record.companyOwnerId && record.companyOwnerId !== found.companyId) {
        throw new WorkError(409, 'Your account belongs to another company');
      }
      if (!record.companyOwnerId) {
        record.companyOwnerId = found.companyId;
        if (found.companyName) record.companyName = found.companyName;
        record.updatedAt = new Date().toISOString();
        await deps.saveUser(record);
      }
    }
    const updated = await db.updateSprint(found.id, (b) =>
      b.memberIds.includes(user.uid) ? null : addMembers(b, [memberFrom(user)]),
    );
    res.json({board: forViewer(updated!, canManage(updated!, user))});
  }));

  app.post('/api/work/boards/:id/members', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req, true);
    const body = (req.body ?? {}) as {userIds?: unknown; team?: unknown};
    const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map(String))].slice(0, 200) : [];
    const team = str(body.team, 40) || undefined;
    const users = (await Promise.all(ids.map((id) => deps.getUser(id)))).filter(
      (u): u is ServerUserRecord =>
        Boolean(u) && deps.companyIdOfUser(u as ServerUserRecord) === board.companyId,
    );
    if (users.length === 0) throw new WorkError(400, 'Pick people from your company');
    const updated = await db.updateSprint(board.id, (b) => addMembers(b, users.map((u) => memberFrom(u, team))));
    res.json({board: forViewer(updated!, true)});
  }));

  app.patch('/api/work/boards/:id/members/:uid', deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const body = (req.body ?? {}) as {team?: unknown};
    const uid = String(req.params.uid);
    const updated = await db.updateSprint(String(req.params.id), (b) => {
      if (!b.memberIds.includes(uid)) throw new WorkError(404, 'Not on this board');
      const wanted = str(body.team, 40);
      if (wanted && b.teams?.length && !b.teams.includes(wanted)) {
        throw new WorkError(400, 'Add that department in the board settings first');
      }
      return {
        ...b,
        members: b.members.map((m) =>
          m.id === uid ? {...m, ...(str(body.team, 40) ? {team: str(body.team, 40)} : {team: undefined})} : m,
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    res.json({board: forViewer(updated!, true)});
  }));

  app.delete('/api/work/boards/:id/members/:uid', deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const uid = String(req.params.uid);
    // Their logs and totals stay (closed months keep them); they just leave the board.
    const updated = await db.updateSprint(String(req.params.id), (b) => ({
      ...b,
      members: b.members.filter((m) => m.id !== uid),
      memberIds: b.memberIds.filter((id) => id !== uid),
      removedIds: [...new Set([...(b.removedIds ?? []), uid])],
      updatedAt: new Date().toISOString(),
    }));
    res.json({board: forViewer(updated!, true)});
  }));

  /* ---------------------------------------------------------------- tasks */

  app.post('/api/work/boards/:id/tasks', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user} = await loadBoard(db, req, true);
    const now = new Date().toISOString();
    const task: WorkTask = {
      id: generateId('wk'),
      sprintId: board.id,
      ...readTask((req.body ?? {}) as Record<string, unknown>, board),
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    await db.saveTask(task);
    res.status(201).json({task});
  }));

  app.patch('/api/work/boards/:id/tasks/:taskId', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req, true);
    const current = await db.getTask(board.id, String(req.params.taskId));
    if (!current) throw new WorkError(404, 'Task not found');
    // Optional fields the update leaves out are cleared; readTask keeps the rest from `current`.
    const {
      details: _d,
      workTypeId: _w,
      dueDate: _due,
      forEveryone: _f,
      requiresEvidence: _r,
      archived: _a,
      departments: _dp,
      target: _tg,
      completionBonus: _cb,
      ...kept
    } = current;
    const task: WorkTask = {
      ...kept,
      ...readTask((req.body ?? {}) as Record<string, unknown>, board, current),
      updatedAt: new Date().toISOString(),
    };
    await db.saveTask(task);
    res.json({task});
  }));

  app.delete('/api/work/boards/:id/tasks/:taskId', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req, true);
    // Logs already made for it keep their points.
    if (!(await db.deleteTask(board.id, String(req.params.taskId)))) throw new WorkError(404, 'Task not found');
    res.json({ok: true});
  }));

  /* ----------------------------------------------------------------- logs */

  app.get('/api/work/boards/:id/items', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user, admin} = await loadBoard(db, req);
    const q = req.query as Record<string, string | undefined>;
    const memberId = admin ? q.member || undefined : user.uid;
    const status = ['pending', 'approved', 'rejected', 'changes', 'ongoing'].includes(q.status || '')
      ? (q.status as WorkItem['status'])
      : undefined;
    const items = await db.listItems(board.id, {
      memberId,
      status,
      ...(isDate(q.from) ? {from: q.from} : {}),
      ...(isDate(q.to) ? {to: q.to} : {}),
      ...(q.task ? {taskId: q.task} : {}),
      limit: int(q.limit, 1, 1000, 200),
    });
    res.json({items});
  }));

  /** Checks shared by new logs and edits. */
  function checkWorkDate(board: WorkSprint, date: string, today: string, closed: Set<string>) {
    if (!isDate(date)) throw new WorkError(400, 'Pick the day you did it');
    if (board.archived) throw new WorkError(400, 'This board is closed');
    if (date < board.startDate) throw new WorkError(400, 'That day is before the board started');
    // One day of slack for time zones ahead of the server.
    if (date > addDaysToDateStr(today, 1)) throw new WorkError(400, 'You can’t log work for a future day');
    if (board.cadence === 'sprint' && date > board.endDate) throw new WorkError(400, 'That day is after the sprint ended');
    if (!isDateOpen(board, date, closed)) {
      throw new WorkError(400, 'That period is closed and its totals are final');
    }
  }

  app.post('/api/work/boards/:id/items', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user} = await loadBoard(db, req);
    if (!isMember(board, user.uid)) throw new WorkError(403, 'Only board members can log work');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    const date = isDate(body.date) ? body.date : today;
    checkWorkDate(board, date, today, closed);
    const note = str(body.note, WORK_LIMITS.maxNote);
    const evidence = readEvidence(body.evidence);
    const now = new Date().toISOString();
    // A log saved offline and sent again is recorded once.
    const clientRef = str(body.clientRef, 60);
    if (clientRef) {
      const already = (await db.listItems(board.id, {memberId: user.uid, limit: 1000})).find((i) => i.clientRef === clientRef);
      if (already) {
        res.status(201).json({item: already});
        return;
      }
    }

    let itemId: string;
    let potentialPoints = 0;
    let base: Pick<WorkItem, 'workTypeId' | 'workTypeLabel' | 'title' | 'quantity'> & {taskId?: string; occurrence?: string};
    const taskId = str(body.taskId, 80);
    if (taskId) {
      const task = await db.getTask(board.id, taskId);
      if (!task || task.archived) throw new WorkError(404, 'Task not found');
      const department = board.members.find((m) => m.id === user.uid)?.team;
      if (!isAssignedTo(task, user.uid, department)) throw new WorkError(403, 'This task isn’t assigned to you');
      const occurrence = taskOccurrence(task, date);
      if (!occurrence) throw new WorkError(400, 'This task only runs on weekdays');
      if (task.requiresEvidence && evidence.length === 0) throw new WorkError(400, 'Add a file or link as proof');
      let quantity = 1;
      if (task.target) {
        // Quantity task: a new log each time, up to what's left of the target.
        const occ = await occurrenceLogs(db, board.id, task.id, user.uid, occurrence);
        const logged = occ.reduce((n, i) => n + i.quantity, 0);
        const left = task.target - logged;
        if (left <= 0) throw new WorkError(409, `You’ve already logged all ${task.target} for this task`);
        quantity = int(body.quantity, 1, left, 1);
        const approvedBefore = occ
          .filter((i) => i.status === 'approved')
          .reduce((n, i) => n + i.quantity, 0);
        potentialPoints = suggestedTaskPoints(task, quantity, approvedBefore);
        itemId = generateId('wi');
      } else {
        potentialPoints = suggestedTaskPoints(task, 1, 0);
        itemId = taskItemId(task.id, user.uid, occurrence);
      }
      base = {
        taskId: task.id,
        occurrence,
        workTypeId: task.workTypeId || 'task',
        workTypeLabel: task.title,
        title: str(body.title, WORK_LIMITS.maxTitle) || task.title,
        quantity,
      };
    } else {
      if (board.rules.allowOtherWork === false) throw new WorkError(400, 'On this board only assigned tasks earn points');
      const type = board.workTypes.find((t) => t.id === str(body.workTypeId, 60));
      if (!type) throw new WorkError(400, 'Pick what kind of work it was');
      if (type.requiresEvidence && evidence.length === 0) throw new WorkError(400, 'Add a file or link as proof');
      itemId = generateId('wi');
      const otherQty = int(body.quantity, 1, WORK_LIMITS.maxQuantity, 1);
      potentialPoints = type.points * otherQty;
      base = {
        workTypeId: type.id,
        workTypeLabel: type.label,
        title: str(body.title, WORK_LIMITS.maxTitle) || type.label,
        quantity: otherQty,
      };
    }

    const maxPerDay = board.rules.maxPerDay || WORK_LIMITS.defaultMaxPerDay;
    const item = await db.mutateItem(board.id, itemId, user.uid, (current, stats) => {
      if (current && current.status !== 'rejected') {
        throw new WorkError(409, current.status === 'changes'
          ? 'You already logged this. Open it to make the changes asked for.'
          : current.status === 'ongoing'
            ? 'You already added this case. Submit it for review from your recent logs.'
            : 'You already logged this task');
      }
      if ((stats.days[date] || 0) >= maxPerDay) {
        throw new WorkError(429, `That’s the most you can log in one day (${maxPerDay})`);
      }
      return {
        id: itemId,
        sprintId: board.id,
        memberId: user.uid,
        memberName: user.name,
        ...base,
        ...(note ? {note} : {}),
        ...(clientRef ? {clientRef} : {}),
        date,
        ...(evidence.length ? {evidence} : {}),
        // Lifecycle: a newly added case starts at Ongoing (Logged + Ongoing
        // now); the employee submits it for review separately, which is what
        // moves it In review. Adding a case is not "done".
        status: 'ongoing',
        points: 0,
        potentialPoints,
        loggedAt: current?.loggedAt ?? now,
        ongoingAt: now,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
    }, statsDelta);
    res.status(201).json({item});
  }));

  app.patch('/api/work/boards/:id/items/:itemId', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user} = await loadBoard(db, req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const itemId = String(req.params.itemId);
    const existing = await db.getItem(board.id, itemId);
    if (!existing || existing.memberId !== user.uid) throw new WorkError(404, 'Log not found');
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    // Task logs keep their day (it decides the occurrence); other work can move.
    const date = !existing.taskId && isDate(body.date) ? body.date : existing.date;
    checkWorkDate(board, date, today, closed);
    const editTask = existing.taskId ? await db.getTask(board.id, existing.taskId) : null;
    let taskQuantity = existing.quantity;
    if (editTask?.target && body.quantity !== undefined) {
      const others = (await occurrenceLogs(db, board.id, editTask.id, user.uid, existing.occurrence || ''))
        .filter((i) => i.id !== existing.id)
        .reduce((n, i) => n + i.quantity, 0);
      taskQuantity = int(body.quantity, 1, Math.max(1, editTask.target - others), existing.quantity);
    }
    const editEvidence = body.evidence !== undefined ? readEvidence(body.evidence) : existing.evidence ?? [];
    const needsProof = editTask
      ? Boolean(editTask.requiresEvidence)
      : Boolean(board.workTypes.find((t) => t.id === str(body.workTypeId ?? existing.workTypeId, 60))?.requiresEvidence);
    if (needsProof && editEvidence.length === 0) throw new WorkError(400, 'Add a file or link as proof');
    // Pending-points snapshot follows the edited quantity/type.
    let editPotential: number | undefined;
    if (editTask) {
      let approvedBefore = 0;
      if (editTask.target && existing.occurrence) {
        approvedBefore = (await occurrenceLogs(db, board.id, editTask.id, user.uid, existing.occurrence))
          .filter((i) => i.id !== existing.id && i.status === 'approved')
          .reduce((n, i) => n + i.quantity, 0);
      }
      editPotential = suggestedTaskPoints(editTask, taskQuantity, approvedBefore);
    } else if (!existing.taskId) {
      const t = board.workTypes.find((x) => x.id === str(body.workTypeId ?? existing.workTypeId, 60));
      if (t) {
        editPotential = t.points * int(body.quantity ?? existing.quantity, 1, WORK_LIMITS.maxQuantity, existing.quantity);
      }
    }
    const item = await db.mutateItem(board.id, itemId, user.uid, (current) => {
      if (!current) throw new WorkError(404, 'Log not found');
      if (current.status !== 'pending' && current.status !== 'changes' && current.status !== 'ongoing') {
        throw new WorkError(400, 'Reviewed logs can’t be edited');
      }
      const evidence = body.evidence !== undefined ? readEvidence(body.evidence) : current.evidence ?? [];
      const type = current.taskId ? null : board.workTypes.find((t) => t.id === str(body.workTypeId ?? current.workTypeId, 60));
      if (!current.taskId && !type) throw new WorkError(400, 'Pick what kind of work it was');
      return {
        ...current,
        ...(type ? {workTypeId: type.id, workTypeLabel: type.label} : {}),
        title: str(body.title ?? current.title, WORK_LIMITS.maxTitle) || current.title,
        note: str(body.note ?? current.note, WORK_LIMITS.maxNote) || undefined,
        quantity: current.taskId ? taskQuantity : int(body.quantity ?? current.quantity, 1, WORK_LIMITS.maxQuantity, 1),
        ...(editPotential !== undefined ? {potentialPoints: editPotential} : {}),
        date,
        evidence: evidence.length ? evidence : undefined,
        // Fixing a sent-back log — or submitting a newly added Ongoing case
        // — sends it In review.
        status: 'pending',
        submittedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }, statsDelta);
    res.json({item});
  }));

  app.delete('/api/work/boards/:id/items/:itemId', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user, admin} = await loadBoard(db, req);
    const existing = await db.getItem(board.id, String(req.params.itemId));
    if (!existing || (!admin && existing.memberId !== user.uid)) throw new WorkError(404, 'Log not found');
    await db.mutateItem(board.id, existing.id, existing.memberId, (current) => {
      if (!current) return null;
      if (!admin && current.status === 'approved') throw new WorkError(400, 'Approved logs can’t be deleted');
      return null;
    }, statsDelta);
    // The deleted log's proof files go to the company Drive trash too.
    const fileIds = (existing.evidence ?? []).map((e) => e.fileId).filter((x): x is string => Boolean(x));
    if (fileIds.length && deps.trashFiles) {
      try {
        await deps.trashFiles(board.companyId, fileIds);
      } catch {
        // best effort: the log is already deleted
      }
    }
    res.json({ok: true});
  }));

  app.post('/api/work/boards/:id/items/:itemId/review', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user} = await loadBoard(db, req, true);
    const body = (req.body ?? {}) as {decision?: string; note?: unknown; points?: unknown};
    // One lifecycle: finalize (points count) or send back to Ongoing for a fix.
    // 'approve'/'reject' are accepted as aliases so older clients keep working.
    const rawDecision = body.decision;
    const decision = rawDecision === 'approve' || rawDecision === 'finalize'
      ? 'finalize'
      : rawDecision === 'reject' || rawDecision === 'changes' || rawDecision === 'sendback'
        ? 'sendback'
        : '';
    if (decision !== 'finalize' && decision !== 'sendback') {
      throw new WorkError(400, 'Choose Finalize or Send back');
    }
    const existing = await db.getItem(board.id, String(req.params.itemId));
    if (!existing) throw new WorkError(404, 'Log not found');
    if (existing.memberId === user.uid && !user.isSuperAdmin) {
      throw new WorkError(403, 'Someone else has to review your own work');
    }
    const note = str(body.note, 1000);
    if (decision !== 'finalize' && !note) throw new WorkError(400, 'Add a short note so they know why');
    // Points come from the task (or type × quantity) as they are now, unless the admin sets them.
    const task = existing.taskId ? await db.getTask(board.id, existing.taskId) : null;
    const type = board.workTypes.find((t) => t.id === existing.workTypeId);
    let approvedBefore = 0;
    if (task?.target && existing.occurrence) {
      approvedBefore = (await occurrenceLogs(db, board.id, task.id, existing.memberId, existing.occurrence))
        .filter((i) => i.id !== existing.id && i.status === 'approved')
        .reduce((n, i) => n + i.quantity, 0);
    }
    const suggested = task
      ? suggestedTaskPoints(task, existing.quantity, approvedBefore)
      : (type?.points ?? 0) * existing.quantity;
    const points = body.points !== undefined && body.points !== null && body.points !== ''
      ? int(body.points, 0, 100_000, suggested)
      : suggested;
    const item = await db.mutateItem(board.id, existing.id, existing.memberId, (current) => {
      if (!current) throw new WorkError(404, 'Log not found');
      const nowIso = new Date().toISOString();
      return {
        ...current,
        // Stored status keeps the old names: approved=Finalized, changes=Ongoing.
        status: decision === 'finalize' ? 'approved' : 'changes',
        points: decision === 'finalize' ? points : 0,
        reviewerId: user.uid,
        reviewerName: user.name,
        reviewNote: note || undefined,
        reviewedAt: nowIso,
        ...(decision === 'finalize' ? {finalizedAt: nowIso} : {ongoingAt: nowIso}),
        updatedAt: nowIso,
      };
    }, statsDelta);
    const closed = new Set((await db.listPeriods(board.id)).map((p) => p.key));
    if (decision === 'finalize') await maybeSyncSheet(db, board.id);
    res.json({
      item,
      // Reviewing work from a closed month changes all-time points, not that month's record.
      lateForClosedPeriod: !isDateOpen(board, existing.date, closed),
    });
  }));

  /* ---------------------------------------------------- Google Sheet */

  /** Write this board to the company's Workpool Google Sheet and remember when. */
  async function syncBoardSheet(db: WorkStorage, board: WorkSprint): Promise<string | null> {
    if (!deps.syncSheet) return null;
    const today = getLocalDateString();
    const summary = summarizeSprint(board, await db.listStats(board.id), today);
    const items = await db.listItems(board.id, {limit: 5000});
    const periods = await db.listPeriods(board.id);
    const result = await deps.syncSheet(board, boardSheetTabs(board, summary, items, periods));
    if (!result) return null;
    await db.updateSprint(board.id, (b) => ({...b, sheetUrl: result.url, sheetSyncedAt: new Date().toISOString()}));
    return result.url;
  }

  app.post('/api/work/boards/:id/sheet', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req, true);
    const url = await syncBoardSheet(db, board);
    if (!url) {
      throw new WorkError(409, 'Connect the company Google Drive first (the “Company Google Drive” card on the Workpool home), then try again.');
    }
    res.json({url, syncedAt: new Date().toISOString()});
  }));

  /** After approvals: keep the sheet current, at most every 2 minutes, once a board has a sheet. */
  async function maybeSyncSheet(db: WorkStorage, boardId: string) {
    try {
      const board = await db.getSprint(boardId);
      if (!board?.sheetUrl) return;
      if (board.sheetSyncedAt && Date.now() - Date.parse(board.sheetSyncedAt) < 2 * 60_000) return;
      await syncBoardSheet(db, board);
    } catch (err) {
      console.error('Workpool sheet auto-sync failed:', err);
    }
  }

  /* ------------------------------------------------- periods and repair */

  app.get('/api/work/boards/:id/periods', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req);
    await closeDuePeriods(db, board, getLocalDateString());
    res.json({periods: await db.listPeriods(board.id)});
  }));

  app.post('/api/work/boards/:id/periods/close', deps.requireAuth, handle(async (req, res, db) => {
    const {board, user} = await loadBoard(db, req, true);
    const today = getLocalDateString();
    const key = str((req.body ?? {}).key, 20);
    let window: {key: string; from: string; to: string};
    if (key) {
      // Re-close a recorded period (after late reviews) with today's numbers.
      const existing = (await db.listPeriods(board.id)).find((p) => p.key === key);
      if (!existing) throw new WorkError(404, 'That period hasn’t been closed yet');
      window = {key, from: existing.from, to: existing.to};
    } else {
      // Close the most recent ended period now, without waiting for the grace days.
      if (board.cadence === 'sprint') {
        if (today <= board.endDate) throw new WorkError(400, 'The sprint hasn’t ended yet');
        window = {key: 'sprint', from: board.startDate, to: board.endDate};
      } else {
        const prevDay = addDaysToDateStr(boardWindow(board, today).from, -1);
        if (prevDay < board.startDate) throw new WorkError(400, 'No period has ended yet');
        window = {key: periodKey(board, prevDay), ...boardWindow(board, prevDay)};
      }
    }
    const record = buildPeriodRecord(board, await db.listStats(board.id), window, user.uid, today);
    await db.savePeriod(board.id, record, true);
    res.json({period: record});
  }));

  app.post('/api/work/boards/:id/repair', deps.requireAuth, handle(async (req, res, db) => {
    const {board} = await loadBoard(db, req, true);
    const items = await db.listItems(board.id);
    const ids = [...new Set([...board.memberIds, ...items.map((i) => i.memberId)])];
    await db.replaceStats(board.id, ids.map((id) => statsFromItems(id, items)));
    res.json({ok: true, members: ids.length, items: items.length});
  }));
}
