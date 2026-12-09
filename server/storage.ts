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
    return typeof data === 'string' ? (JSON.parse(data) as T) : null;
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
          data: JSON.stringify(user),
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
      await db
        .collection(CAMPAIGNS)
        .doc(record.id)
        .set({
          data: JSON.stringify(record),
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
  };
}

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
