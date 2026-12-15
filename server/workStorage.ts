/**
 * Team Work persistence. Unlike QA campaigns (one JSON blob per campaign),
 * every log, task, member stat and closed period is its own document, and
 * anything that changes points runs in a transaction, so busy teams never
 * overwrite each other and boards can run every day for years.
 *
 * Firestore:
 *   workSprints/{id}                 board settings + members (plain fields)
 *   workSprints/{id}/items/{itemId}  one log
 *   workSprints/{id}/stats/{uid}     one member's running totals
 *   workSprints/{id}/tasks/{taskId}  one assigned task
 *   workSprints/{id}/periods/{key}   one closed month/week/sprint
 *
 * Local dev: .testpool-work.json with the same shape.
 */
import fs from 'node:fs';
import path from 'node:path';
import type {Firestore} from 'firebase-admin/firestore';
import {getStorage, normalizeInviteCode} from './storage.ts';
import {emptyStats, normalizeStats} from '../src/lib/work.ts';
import type {
  MemberStats,
  WorkItem,
  WorkItemStatus,
  WorkPeriodRecord,
  WorkSprint,
  WorkTask,
} from '../src/types/work.ts';

/** Thrown inside a mutation to abort it with an HTTP status and message. */
export class WorkError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ItemFilter {
  memberId?: string;
  status?: WorkItemStatus;
  taskId?: string;
  /** Inclusive work-date range. */
  from?: string;
  to?: string;
  /** Most to return (capped at 1000). Unset = all (repair only). */
  limit?: number;
}

/**
 * Runs inside the item's transaction. Gets the current item (null if new)
 * and the member's stats; returns the new item, null to delete, or throws a
 * WorkError to abort. Stats are updated from the old/new difference.
 */
export type ItemMutation = (
  current: WorkItem | null,
  stats: MemberStats,
) => WorkItem | null;

export interface WorkStorage {
  readonly kind: 'firestore' | 'local-file';
  getSprint(id: string): Promise<WorkSprint | null>;
  findSprintByInvite(code: string): Promise<WorkSprint | null>;
  listSprintsByCompany(companyId: string): Promise<WorkSprint[]>;
  listSprintsByMember(uid: string): Promise<WorkSprint[]>;
  createSprint(sprint: WorkSprint): Promise<void>;
  /** Transactional read-modify-write; return null from fn to leave it unchanged. */
  updateSprint(id: string, fn: (s: WorkSprint) => WorkSprint | null): Promise<WorkSprint | null>;
  deleteSprint(id: string): Promise<boolean>;

  getItem(sprintId: string, itemId: string): Promise<WorkItem | null>;
  listItems(sprintId: string, filter?: ItemFilter): Promise<WorkItem[]>;
  /**
   * `memberId` names whose stats the item belongs to. `applyStats` turns
   * (stats, old, new) into the new stats; kept outside so the rules live in
   * one shared module.
   */
  mutateItem(
    sprintId: string,
    itemId: string,
    memberId: string,
    fn: ItemMutation,
    applyStats: (stats: MemberStats, before: WorkItem | null, after: WorkItem | null) => MemberStats,
  ): Promise<WorkItem | null>;

  listStats(sprintId: string): Promise<MemberStats[]>;
  getStats(sprintId: string, memberId: string): Promise<MemberStats>;
  replaceStats(sprintId: string, stats: MemberStats[]): Promise<void>;

  listTasks(sprintId: string): Promise<WorkTask[]>;
  getTask(sprintId: string, taskId: string): Promise<WorkTask | null>;
  saveTask(task: WorkTask): Promise<void>;
  deleteTask(sprintId: string, taskId: string): Promise<boolean>;

  listPeriods(sprintId: string): Promise<WorkPeriodRecord[]>;
  /** Writes the record only if that key has none yet (unless overwrite). Returns true if written. */
  savePeriod(sprintId: string, record: WorkPeriodRecord, overwrite?: boolean): Promise<boolean>;
}

/** Firestore refuses `undefined`; drop those keys. */
const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const byNewest = (a: {createdAt: string}, b: {createdAt: string}) =>
  b.createdAt.localeCompare(a.createdAt);

function matchesFilter(item: WorkItem, f: ItemFilter): boolean {
  if (f.memberId && item.memberId !== f.memberId) return false;
  if (f.status && item.status !== f.status) return false;
  if (f.taskId && item.taskId !== f.taskId) return false;
  if (f.from && item.date < f.from) return false;
  if (f.to && item.date > f.to) return false;
  return true;
}

const MAX_LIST = 1000;

/* ------------------------------------------------------------------------ */
/* Firestore                                                                 */
/* ------------------------------------------------------------------------ */

const SPRINTS = 'workSprints';

function createFirestoreWorkStorage(db: Firestore): WorkStorage {
  const sprintRef = (id: string) => db.collection(SPRINTS).doc(id);
  const sub = (id: string, name: 'items' | 'stats' | 'tasks' | 'periods') =>
    sprintRef(id).collection(name);
  const toSprintDoc = (s: WorkSprint) =>
    clean({...s, canManage: undefined, inviteKey: normalizeInviteCode(s.inviteCode)});
  const fromSprintDoc = (d: FirebaseFirestore.DocumentSnapshot): WorkSprint | null => {
    if (!d.exists) return null;
    const {inviteKey: _k, ...rest} = d.data() as WorkSprint & {inviteKey?: string};
    return rest;
  };

  return {
    kind: 'firestore',

    async getSprint(id) {
      return fromSprintDoc(await sprintRef(id).get());
    },
    async findSprintByInvite(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      const snap = await db.collection(SPRINTS).where('inviteKey', '==', key).limit(1).get();
      return snap.empty ? null : fromSprintDoc(snap.docs[0]);
    },
    async listSprintsByCompany(companyId) {
      const snap = await db.collection(SPRINTS).where('companyId', '==', companyId).get();
      return snap.docs.map((d) => fromSprintDoc(d)!).sort(byNewest);
    },
    async listSprintsByMember(uid) {
      const snap = await db.collection(SPRINTS).where('memberIds', 'array-contains', uid).get();
      return snap.docs.map((d) => fromSprintDoc(d)!).sort(byNewest);
    },
    async createSprint(sprint) {
      await sprintRef(sprint.id).create(toSprintDoc(sprint));
    },
    async updateSprint(id, fn) {
      return db.runTransaction(async (tx) => {
        const current = fromSprintDoc(await tx.get(sprintRef(id)));
        if (!current) return null;
        const next = fn(current);
        if (!next) return current;
        tx.set(sprintRef(id), toSprintDoc(next));
        return next;
      });
    },
    async deleteSprint(id) {
      const ref = sprintRef(id);
      if (!(await ref.get()).exists) return false;
      await db.recursiveDelete(ref);
      return true;
    },

    async getItem(sprintId, itemId) {
      const d = await sub(sprintId, 'items').doc(itemId).get();
      return d.exists ? (d.data() as WorkItem) : null;
    },
    async listItems(sprintId, f = {}) {
      // Equality filters only (no composite indexes needed); dates filtered here.
      let q: FirebaseFirestore.Query = sub(sprintId, 'items');
      if (f.memberId) q = q.where('memberId', '==', f.memberId);
      if (f.status) q = q.where('status', '==', f.status);
      if (f.taskId) q = q.where('taskId', '==', f.taskId);
      const snap = await q.get();
      const out = snap.docs
        .map((d) => d.data() as WorkItem)
        .filter((i) => matchesFilter(i, f))
        .sort(byNewest);
      return f.limit ? out.slice(0, Math.min(f.limit, MAX_LIST)) : out;
    },
    async mutateItem(sprintId, itemId, memberId, fn, applyStats) {
      const itemRef = sub(sprintId, 'items').doc(itemId);
      const statsRef = sub(sprintId, 'stats').doc(memberId);
      return db.runTransaction(async (tx) => {
        const [iSnap, sSnap] = await tx.getAll(itemRef, statsRef);
        const before = iSnap.exists ? (iSnap.data() as WorkItem) : null;
        const stats = sSnap.exists
          ? normalizeStats(sSnap.data() as MemberStats)
          : emptyStats(memberId);
        const after = fn(before, stats);
        if (after) tx.set(itemRef, clean(after));
        else if (before) tx.delete(itemRef);
        tx.set(statsRef, clean(applyStats(stats, before, after)));
        return after;
      });
    },

    async listStats(sprintId) {
      const snap = await sub(sprintId, 'stats').get();
      return snap.docs.map((d) => normalizeStats(d.data() as MemberStats));
    },
    async getStats(sprintId, memberId) {
      const d = await sub(sprintId, 'stats').doc(memberId).get();
      return d.exists ? normalizeStats(d.data() as MemberStats) : emptyStats(memberId);
    },
    async replaceStats(sprintId, stats) {
      const existing = await sub(sprintId, 'stats').get();
      const batch = db.batch();
      const keep = new Set(stats.map((s) => s.memberId));
      existing.docs.forEach((d) => {
        if (!keep.has(d.id)) batch.delete(d.ref);
      });
      stats.forEach((s) => batch.set(sub(sprintId, 'stats').doc(s.memberId), clean(s)));
      await batch.commit();
    },

    async listTasks(sprintId) {
      const snap = await sub(sprintId, 'tasks').get();
      return snap.docs.map((d) => d.data() as WorkTask).sort(byNewest);
    },
    async getTask(sprintId, taskId) {
      const d = await sub(sprintId, 'tasks').doc(taskId).get();
      return d.exists ? (d.data() as WorkTask) : null;
    },
    async saveTask(task) {
      await sub(task.sprintId, 'tasks').doc(task.id).set(clean(task));
    },
    async deleteTask(sprintId, taskId) {
      const ref = sub(sprintId, 'tasks').doc(taskId);
      if (!(await ref.get()).exists) return false;
      await ref.delete();
      return true;
    },

    async listPeriods(sprintId) {
      const snap = await sub(sprintId, 'periods').get();
      return snap.docs
        .map((d) => d.data() as WorkPeriodRecord)
        .sort((a, b) => b.from.localeCompare(a.from));
    },
    async savePeriod(sprintId, record, overwrite = false) {
      const ref = sub(sprintId, 'periods').doc(record.key);
      if (overwrite) {
        await ref.set(clean(record));
        return true;
      }
      try {
        await ref.create(clean(record));
        return true;
      } catch {
        return false; // already closed (another request got there first)
      }
    },
  };
}

/* ------------------------------------------------------------------------ */
/* Local JSON file (development)                                             */
/* ------------------------------------------------------------------------ */

interface LocalBoard {
  sprint: WorkSprint;
  items: Record<string, WorkItem>;
  stats: Record<string, MemberStats>;
  tasks: Record<string, WorkTask>;
  periods: Record<string, WorkPeriodRecord>;
}

function createLocalWorkStorage(file: string): WorkStorage {
  const read = (): Record<string, LocalBoard> => {
    try {
      return fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, LocalBoard>)
        : {};
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, LocalBoard>) =>
    fs.writeFileSync(file, JSON.stringify(all, null, 2), 'utf-8');
  // Sync read-modify-write: one Node process, so each call is atomic.
  const edit = <T>(fn: (all: Record<string, LocalBoard>) => T): T => {
    const all = read();
    const out = fn(all);
    write(all);
    return out;
  };
  const sprints = () => Object.values(read()).map((b) => b.sprint);
  const board = (all: Record<string, LocalBoard>, id: string) => {
    const b = all[id];
    if (!b) throw new WorkError(404, 'Board not found');
    return b;
  };

  return {
    kind: 'local-file',

    async getSprint(id) {
      return read()[id]?.sprint ?? null;
    },
    async findSprintByInvite(code) {
      const key = normalizeInviteCode(code);
      return sprints().find((s) => key && normalizeInviteCode(s.inviteCode) === key) ?? null;
    },
    async listSprintsByCompany(companyId) {
      return sprints().filter((s) => s.companyId === companyId).sort(byNewest);
    },
    async listSprintsByMember(uid) {
      return sprints().filter((s) => s.memberIds.includes(uid)).sort(byNewest);
    },
    async createSprint(sprint) {
      edit((all) => {
        if (all[sprint.id]) throw new WorkError(409, 'Board already exists');
        all[sprint.id] = {sprint: clean(sprint), items: {}, stats: {}, tasks: {}, periods: {}};
      });
    },
    async updateSprint(id, fn) {
      return edit((all) => {
        const b = all[id];
        if (!b) return null;
        const next = fn(b.sprint);
        if (next) b.sprint = clean({...next, canManage: undefined});
        return next ?? b.sprint;
      });
    },
    async deleteSprint(id) {
      return edit((all) => {
        if (!all[id]) return false;
        delete all[id];
        return true;
      });
    },

    async getItem(sprintId, itemId) {
      return read()[sprintId]?.items[itemId] ?? null;
    },
    async listItems(sprintId, f = {}) {
      const out = Object.values(read()[sprintId]?.items ?? {})
        .filter((i) => matchesFilter(i, f))
        .sort(byNewest);
      return f.limit ? out.slice(0, Math.min(f.limit, MAX_LIST)) : out;
    },
    async mutateItem(sprintId, itemId, memberId, fn, applyStats) {
      return edit((all) => {
        const b = board(all, sprintId);
        const before = b.items[itemId] ?? null;
        const stats = b.stats[memberId] ? normalizeStats(b.stats[memberId]) : emptyStats(memberId);
        const after = fn(before, stats);
        if (after) b.items[itemId] = clean(after);
        else delete b.items[itemId];
        b.stats[memberId] = applyStats(stats, before, after);
        return after;
      });
    },

    async listStats(sprintId) {
      return Object.values(read()[sprintId]?.stats ?? {}).map(normalizeStats);
    },
    async getStats(sprintId, memberId) {
      const s = read()[sprintId]?.stats[memberId];
      return s ? normalizeStats(s) : emptyStats(memberId);
    },
    async replaceStats(sprintId, stats) {
      edit((all) => {
        board(all, sprintId).stats = Object.fromEntries(stats.map((s) => [s.memberId, s]));
      });
    },

    async listTasks(sprintId) {
      return Object.values(read()[sprintId]?.tasks ?? {}).sort(byNewest);
    },
    async getTask(sprintId, taskId) {
      return read()[sprintId]?.tasks[taskId] ?? null;
    },
    async saveTask(task) {
      edit((all) => {
        board(all, task.sprintId).tasks[task.id] = clean(task);
      });
    },
    async deleteTask(sprintId, taskId) {
      return edit((all) => {
        const b = all[sprintId];
        if (!b?.tasks[taskId]) return false;
        delete b.tasks[taskId];
        return true;
      });
    },

    async listPeriods(sprintId) {
      return Object.values(read()[sprintId]?.periods ?? {}).sort((a, b) =>
        b.from.localeCompare(a.from),
      );
    },
    async savePeriod(sprintId, record, overwrite = false) {
      return edit((all) => {
        const b = board(all, sprintId);
        if (b.periods[record.key] && !overwrite) return false;
        b.periods[record.key] = clean(record);
        return true;
      });
    },
  };
}

/* ------------------------------------------------------------------------ */

let workStoragePromise: Promise<WorkStorage> | null = null;

/** Same backend choice as the QA storage: Firestore in production, a file locally. */
export function getWorkStorage(projectId: string): Promise<WorkStorage> {
  if (!workStoragePromise) {
    workStoragePromise = (async () => {
      const base = await getStorage(projectId);
      if (base.kind === 'firestore') {
        const {getApp} = await import('firebase-admin/app');
        const {getFirestore} = await import('firebase-admin/firestore');
        return createFirestoreWorkStorage(getFirestore(getApp('testpool-server')));
      }
      return createLocalWorkStorage(path.resolve(process.cwd(), '.testpool-work.json'));
    })();
    workStoragePromise.catch(() => {
      workStoragePromise = null;
    });
  }
  return workStoragePromise;
}
