/**
 * TestPool persistence.
 *
 * - Firestore (production): used when FIREBASE_SERVICE_ACCOUNT is set. Data
 *   lives in the same Firebase project as sign-in, in two collections:
 *   `users/{uid}` and `campaigns/{id}`. Each document stores the full record
 *   as a JSON string (`data`) plus a few plain fields used for lookups.
 * - Local file (development): `.testpool-data.json` in the working directory,
 *   so the app runs with no credentials at all.
 */
import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync, gzipSync} from 'node:zlib';
import type {Firestore} from 'firebase-admin/firestore';
import type {
  ServerCampaignRecord,
  ServerUserRecord,
} from '../src/types/testpool.ts';

export interface Storage {
  readonly kind: 'firestore' | 'local-file';
  getUser(uid: string): Promise<ServerUserRecord | null>;
  getUserByEmail(email: string): Promise<ServerUserRecord | null>;
  listUsers(): Promise<ServerUserRecord[]>;
  saveUser(user: ServerUserRecord): Promise<void>;
  deleteUser(uid: string): Promise<void>;
  getCampaign(id: string): Promise<ServerCampaignRecord | null>;
  findCampaignByInviteCode(code: string): Promise<ServerCampaignRecord | null>;
  listCampaigns(): Promise<ServerCampaignRecord[]>;
  saveCampaign(record: ServerCampaignRecord): Promise<void>;
  deleteCampaign(id: string): Promise<boolean>;
  /**
   * Takes one slot in a shared sliding window (e.g. the AI provider's requests
   * per minute), counted across every server instance. Refused when the
   * window is full, with how long until the oldest slot frees up.
   */
  takeRateSlot(key: string, limit: number, windowMs: number): Promise<{ok: boolean; retryAfterMs: number}>;
}

/** Sliding-window check on a list of timestamps (ms): the kept list and the verdict. */
export function slidingWindow(hits: number[], now: number, limit: number, windowMs: number) {
  const kept = hits.filter((t) => typeof t === 'number' && t > now - windowMs).sort((a, b) => a - b);
  if (kept.length >= limit) return {ok: false, hits: kept, retryAfterMs: Math.max(1, kept[kept.length - limit] + windowMs - now)};
  return {ok: true, hits: [...kept, now], retryAfterMs: 0};
}

/** Invite codes match ignoring case and punctuation ("abc-def" == "ABCDEF"). */
export function normalizeInviteCode(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function byUpdatedDesc(a: ServerCampaignRecord, b: ServerCampaignRecord) {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/* ------------------------------------------------------------------------ */
/* Firestore                                                                 */
/* ------------------------------------------------------------------------ */

const USERS = 'users';
const CAMPAIGNS = 'campaigns';

/**
 * Records are stored gzipped+base64 (`gz1:` prefix): a campaign's JSON is
 * very repetitive (same keys per log/task), so this shrinks it several-fold
 * and keeps big campaigns well under Firestore's 1 MiB document limit.
 */
const ENC_PREFIX = 'gz1:';
export function encodeRecordData(value: unknown): string {
  return ENC_PREFIX + gzipSync(JSON.stringify(value), {level: 9}).toString('base64');
}

/** Size of a record as stored (encoded), for capacity checks. */
export function storedSizeOf(value: unknown): number {
  return encodeRecordData(value).length;
}

function parseServiceAccount(raw: string): Record<string, string> {
  const text = raw.trim().startsWith('{')
    ? raw
    : Buffer.from(raw, 'base64').toString('utf-8');
  const parsed = JSON.parse(text) as Record<string, string>;
  // Keys pasted into env var UIs often arrive with literal "\n" sequences.
  if (parsed.private_key) {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

async function createFirestoreStorage(
  serviceAccountRaw: string,
  projectId: string,
): Promise<Storage> {
  const {cert, getApps, initializeApp} = await import('firebase-admin/app');
  const {getFirestore} = await import('firebase-admin/firestore');
  const account = parseServiceAccount(serviceAccountRaw);
  const app =
    getApps().find((a) => a.name === 'testpool-server') ??
    initializeApp(
      {
        credential: cert(account),
        projectId: account.project_id || projectId,
      },
      'testpool-server',
    );
  const db: Firestore = getFirestore(app);

  const decode = <T>(doc: FirebaseFirestore.DocumentSnapshot): T | null => {
    const data = doc.exists ? (doc.get('data') as unknown) : null;
    if (typeof data !== 'string') return null;
    // Compressed records start with the gz1: prefix; older plain-JSON
    // documents are read as they are.
    return (
      data.startsWith(ENC_PREFIX)
        ? JSON.parse(gunzipSync(Buffer.from(data.slice(ENC_PREFIX.length), 'base64')).toString('utf-8'))
        : JSON.parse(data)
    ) as T;
  };

  return {
    kind: 'firestore',

    async getUser(uid) {
      return decode<ServerUserRecord>(await db.collection(USERS).doc(uid).get());
    },

    async getUserByEmail(email) {
      const snap = await db
        .collection(USERS)
        .where('email', '==', email.trim().toLowerCase())
        .limit(1)
        .get();
      return snap.empty ? null : decode<ServerUserRecord>(snap.docs[0]);
    },

    async listUsers() {
      const snap = await db.collection(USERS).get();
      return snap.docs
        .map((d) => decode<ServerUserRecord>(d))
        .filter((u): u is ServerUserRecord => u !== null);
    },

    async saveUser(user) {
      await db
        .collection(USERS)
        .doc(user.uid)
        .set({
          data: encodeRecordData(user),
          email: user.email.trim().toLowerCase(),
          updatedAt: user.updatedAt ?? new Date().toISOString(),
        });
    },

    async deleteUser(uid) {
      await db.collection(USERS).doc(uid).delete();
    },

    async getCampaign(id) {
      return decode<ServerCampaignRecord>(
        await db.collection(CAMPAIGNS).doc(id).get(),
      );
    },

    async findCampaignByInviteCode(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      const snap = await db
        .collection(CAMPAIGNS)
        .where('inviteKey', '==', key)
        .limit(1)
        .get();
      return snap.empty ? null : decode<ServerCampaignRecord>(snap.docs[0]);
    },

    async listCampaigns() {
      const snap = await db.collection(CAMPAIGNS).get();
      return snap.docs
        .map((d) => decode<ServerCampaignRecord>(d))
        .filter((c): c is ServerCampaignRecord => c !== null)
        .sort(byUpdatedDesc);
    },

    async saveCampaign(record) {
      const data = encodeRecordData(record);
      if (data.length > 1_000_000) {
        throw new Error(
          `Campaign data too large to save (${Math.round(data.length / 1024)} KB of ~1 MB). Archive or finish this campaign.`,
        );
      }
      await db
        .collection(CAMPAIGNS)
        .doc(record.id)
        .set({
          data,
          inviteKey: normalizeInviteCode(record.inviteCode || ''),
          ownerId: record.ownerId ?? null,
          updatedAt: record.updatedAt,
        });
    },

    async deleteCampaign(id) {
      const ref = db.collection(CAMPAIGNS).doc(id);
      if (!(await ref.get()).exists) return false;
      await ref.delete();
      return true;
    },

    async takeRateSlot(key, limit, windowMs) {
      // A transaction, so two server instances can't both take the last slot.
      const ref = db.collection('rateLimits').doc(key);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const hits = (snap.exists ? (snap.get('hits') as unknown) : []) as number[];
        const r = slidingWindow(Array.isArray(hits) ? hits : [], Date.now(), limit, windowMs);
        if (r.ok) tx.set(ref, {hits: r.hits, updatedAt: new Date().toISOString()});
        return {ok: r.ok, retryAfterMs: r.retryAfterMs};
      });
    },
  };
}

/* ------------------------------------------------------------------------ */
/* Local JSON file (development)                                             */
/* ------------------------------------------------------------------------ */

interface LocalStore {
  campaigns: Record<string, ServerCampaignRecord>;
  users: Record<string, ServerUserRecord>;
}

function createLocalFileStorage(file: string): Storage {
  const read = (): LocalStore => {
    try {
      if (!fs.existsSync(file)) return {campaigns: {}, users: {}};
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as
        | Partial<LocalStore>
        | null;
      return {
        campaigns: parsed?.campaigns || {},
        users: parsed?.users || {},
      };
    } catch {
      return {campaigns: {}, users: {}};
    }
  };
  const write = (store: LocalStore) =>
    fs.writeFileSync(file, JSON.stringify(store, null, 2), 'utf-8');

  return {
    kind: 'local-file',
    async getUser(uid) {
      return read().users[uid] ?? null;
    },
    async getUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      return (
        Object.values(read().users).find(
          (u) => u.email.toLowerCase() === normalized,
        ) ?? null
      );
    },
    async listUsers() {
      return Object.values(read().users);
    },
    async saveUser(user) {
      const store = read();
      store.users[user.uid] = user;
      write(store);
    },
    async deleteUser(uid) {
      const store = read();
      if (store.users[uid]) {
        delete store.users[uid];
        write(store);
      }
    },
    async getCampaign(id) {
      return read().campaigns[id] ?? null;
    },
    async findCampaignByInviteCode(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      return (
        Object.values(read().campaigns).find(
          (c) => normalizeInviteCode(c.inviteCode || '') === key,
        ) ?? null
      );
    },
    async listCampaigns() {
      return Object.values(read().campaigns).sort(byUpdatedDesc);
    },
    async saveCampaign(record) {
      const store = read();
      store.campaigns[record.id] = record;
      write(store);
    },
    async deleteCampaign(id) {
      const store = read();
      if (!store.campaigns[id]) return false;
      delete store.campaigns[id];
      write(store);
      return true;
    },
    async takeRateSlot(key, limit, windowMs) {
      // One process in development: memory is enough.
      const r = slidingWindow(localRateHits.get(key) ?? [], Date.now(), limit, windowMs);
      if (r.ok) localRateHits.set(key, r.hits);
      return {ok: r.ok, retryAfterMs: r.retryAfterMs};
    },
  };
}

const localRateHits = new Map<string, number[]>();

/* ------------------------------------------------------------------------ */

let storagePromise: Promise<Storage> | null = null;

/** Picks Firestore when FIREBASE_SERVICE_ACCOUNT is set, else the local file. */
export function getStorage(projectId: string): Promise<Storage> {
  if (!storagePromise) {
    const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT?.trim() || '';
    storagePromise = serviceAccount
      ? createFirestoreStorage(serviceAccount, projectId)
      : Promise.resolve(
          createLocalFileStorage(
            path.resolve(process.cwd(), '.testpool-data.json'),
          ),
        );
    // Let a failed init (e.g. a malformed key) be retried on the next request.
    storagePromise.catch(() => {
      storagePromise = null;
    });
  }
  return storagePromise;
}
