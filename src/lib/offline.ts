/**
 * Offline mode: whether we're online, and an outbox for work logged without a
 * connection (TestPool test logs, Workpool task logs). Entries live in
 * IndexedDB on this device, files included, and are sent in order when the
 * connection is back. Each entry carries a clientRef so the server never
 * records the same log twice, even if a send succeeded but its reply was lost.
 */
import {useEffect, useState, useSyncExternalStore} from 'react';

export type OutboxKind = 'qa-log' | 'work-log' | 'work-edit';

export interface OutboxEntry {
  id: string;
  kind: OutboxKind;
  /** What it's for, shown in the offline bar. */
  label: string;
  /** JSON body (and ids) for the request. */
  payload: Record<string, unknown>;
  /** Evidence files kept on the device until they can be uploaded. */
  files?: {name: string; type: string; blob: Blob}[];
  createdAt: string;
  attempts: number;
  lastError?: string;
  /** Who logged it: only that person's session ever sends it. */
  uid: string;
}

/* ------------------------------------------------------------ online state */

function onlineSnapshot() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}
function subscribeOnline(fn: () => void) {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
}
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, onlineSnapshot, () => true);
}

/** A fetch that never reached the server (no connection), as opposed to a refusal. */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return err instanceof TypeError || (err instanceof Error && /failed to fetch|network|load failed|offline/i.test(err.message));
}

export function newClientRef(): string {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------- IndexedDB */

const DB = 'tp-offline';
const STORE = 'outbox';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, {keyPath: 'id'});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const listeners = new Set<() => void>();
let cached: OutboxEntry[] = [];
let outboxUser: string | null = null;
/** Set by auth whenever the signed-in person changes. */
export function setOutboxUser(uid: string | null) {
  if (uid === outboxUser) return;
  outboxUser = uid;
  void refresh().then(() => void flushOutbox());
}
function emit() {
  for (const l of listeners) l();
}
async function refresh() {
  try {
    cached = ((await tx('readonly', (s) => s.getAll())) as OutboxEntry[])
      .filter((e) => outboxUser && e.uid === outboxUser)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    cached = [];
  }
  emit();
}

export async function addToOutbox(entry: Omit<OutboxEntry, 'id' | 'createdAt' | 'attempts' | 'uid'>): Promise<void> {
  if (!outboxUser) throw new Error('Sign in again to save this on the device.');
  const full: OutboxEntry = {...entry, id: newClientRef(), createdAt: new Date().toISOString(), attempts: 0, uid: outboxUser};
  await tx('readwrite', (s) => s.put(full));
  await refresh();
}

async function removeFromOutbox(id: string) {
  await tx('readwrite', (s) => s.delete(id));
}

async function saveEntry(e: OutboxEntry) {
  await tx('readwrite', (s) => s.put(e));
}

/** Everything waiting to be sent (re-renders when it changes). */
export function useOutbox(): OutboxEntry[] {
  const [, set] = useState(0);
  useEffect(() => {
    const l = () => set((n) => n + 1);
    listeners.add(l);
    void refresh();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return cached;
}

/* ------------------------------------------------------------- sending */

type Sender = (e: OutboxEntry) => Promise<void>;
const senders: Partial<Record<OutboxKind, Sender>> = {};

/** Each kind registers how to send it (kept in the modules that own the API). */
export function registerOutboxSender(kind: OutboxKind, send: Sender) {
  senders[kind] = send;
}

let flushing = false;
/** Send everything waiting, oldest first. Stops at the first lost connection. */
export async function flushOutbox(): Promise<void> {
  if (flushing || !navigator.onLine || !outboxUser) return;
  flushing = true;
  try {
    await refresh();
    for (const e of [...cached]) {
      const send = senders[e.kind];
      if (!send) continue;
      try {
        await send(e);
        await removeFromOutbox(e.id);
      } catch (err) {
        if (isNetworkError(err)) break;
        // Refused by the server (e.g. the day is closed): keep it, with the reason.
        await saveEntry({...e, attempts: e.attempts + 1, lastError: err instanceof Error ? err.message : String(err)});
      }
    }
  } finally {
    flushing = false;
    await refresh();
  }
}

/** Throw away an entry the server keeps refusing. */
export async function discardOutboxEntry(id: string): Promise<void> {
  await removeFromOutbox(id);
  await refresh();
}

let started = false;
/** Send waiting logs when the app opens, when the connection returns, and every minute. */
export function startOutbox() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('online', () => void flushOutbox());
  window.setInterval(() => void flushOutbox(), 60_000);
  void flushOutbox();
}

/** On sign-out: forget saved data copies (the outbox stays: it's this person's unsent work). */
export async function clearOfflineData(): Promise<void> {
  try {
    await caches.delete('tp-api-v1');
  } catch {
    // no Cache API
  }
  try {
    navigator.serviceWorker?.controller?.postMessage({type: 'tp-clear-data'});
  } catch {
    // ignore
  }
}
