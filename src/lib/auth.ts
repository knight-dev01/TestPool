import {getApp, getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import {useEffect, useState} from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import type {AccountRole, AuthUser} from '../types/testpool.ts';
import {signOutGoogleWorkspace} from './googleWorkspace.ts';
import {clearStorageOnSignOut} from './storage.ts';
import {deleteAccountApi, fetchMeApi, updateProfileApi} from './api.ts';
import {clearOfflineData, setOutboxUser} from './offline.ts';

/*
 * Offline: the last signed-in profile is kept on this device (no password or
 * token) so a lost connection doesn't sign anyone out. It's only used when the
 * server can't be reached, never when the server says the session ended, and
 * it's removed on sign-out.
 */
const LAST_USER_KEY = 'tp-last-user';
function lastUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(LAST_USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}
import {setMoneyHidden, syncMoneyHidden} from './money.ts';

const primaryApp = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);
const primaryAuth = getAuth(primaryApp);

const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('profile');
googleAuthProvider.addScope('email');

export interface PendingGoogleProfile {
  uid: string;
  email: string;
  name: string;
}

export interface AuthSnapshot {
  ready: boolean;
  user: AuthUser | null;
  pendingGoogle: PendingGoogleProfile | null;
}

// Custom password session Bearer token stored strictly in JS memory
let memoryToken: string | null = null;
let currentUser: AuthUser | null = null;
let pendingGoogle: PendingGoogleProfile | null = null;
let authReady = false;
let initialized = false;
let signingInWithGoogle = false;

const listeners = new Set<() => void>();

function notify() {
  // Money visibility is a company setting carried on the user profile; keep
  // the global formatter in step with whoever is signed in.
  syncMoneyHidden(currentUser);
  try {
    if (currentUser) localStorage.setItem(LAST_USER_KEY, JSON.stringify(currentUser));
  } catch {
    // storage full or blocked: offline sign-in just won't be available
  }
  setOutboxUser(currentUser?.uid ?? null);
  for (const fn of listeners) {
    fn();
  }
}

export function getAuthSnapshot(): AuthSnapshot {
  return {
    ready: authReady,
    user: currentUser,
    pendingGoogle,
  };
}

export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getAuthToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  const fbUser = primaryAuth.currentUser;
  if (!fbUser) return null;
  try {
    return await fbUser.getIdToken();
  } catch {
    return null;
  }
}

export function initAuth(): void {
  if (initialized) return;
  initialized = true;

  // Pick up company-setting changes (e.g. money hidden by an admin) while
  // this tester stays signed in.
  window.setInterval(() => {
    void refreshCurrentUser();
  }, 30_000);

  onAuthStateChanged(primaryAuth, (fbUser) => {
    if (memoryToken && currentUser) {
      authReady = true;
      notify();
      return;
    }

    if (signingInWithGoogle) {
      return;
    }

    if (!fbUser) {
      // No Google session: restore an email/password session from the
      // HttpOnly cookie, if there is one (survives page refreshes).
      void (async () => {
        try {
          const res = await fetch('/api/auth/me', {credentials: 'same-origin'});
          if (res.ok) {
            const data = (await res.json()) as {user: AuthUser};
            currentUser = data.user;
          } else {
            currentUser = null;
          }
        } catch {
          // Couldn't reach the server (offline): carry on as the last signed-in person.
          currentUser = lastUser();
        } finally {
          pendingGoogle = null;
          authReady = true;
          notify();
        }
      })();
      return;
    }

    void (async () => {
      try {
        const idToken = await fbUser.getIdToken();
        const res = await fetch('/api/auth/me', {
          headers: {Authorization: `Bearer ${idToken}`},
        });
        if (res.ok) {
          const data = (await res.json()) as {user: AuthUser};
          currentUser = data.user;
          pendingGoogle = null;
        } else if (res.status === 404) {
          currentUser = null;
          pendingGoogle = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
          };
        } else {
          currentUser = null;
          pendingGoogle = null;
        }
      } catch {
        // Offline: the same Google account that signed in last time carries on.
        const last = lastUser();
        currentUser = last && last.uid === fbUser.uid ? last : null;
      } finally {
        authReady = true;
        notify();
      }
    })();
  });
}

async function parseAuthError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {error?: string};
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function registerWithPassword(payload: {
  name: string;
  email: string;
  password: string;
  accountRole: AccountRole;
  companyName?: string;
  inviteCode?: string;
}): Promise<AuthUser> {
  if (primaryAuth.currentUser) {
    await primaryAuth.signOut();
  }
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseAuthError(res, 'Failed to create account'));
  }
  const data = (await res.json()) as {token: string; user: AuthUser};
  clearStorageOnSignOut();
  memoryToken = data.token;
  currentUser = data.user;
  pendingGoogle = null;
  authReady = true;
  notify();
  return data.user;
}

export async function loginWithPassword(payload: {
  email: string;
  password: string;
  inviteCode?: string;
}): Promise<AuthUser> {
  if (primaryAuth.currentUser) {
    await primaryAuth.signOut();
  }
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseAuthError(res, 'Invalid email or password'));
  }
  const data = (await res.json()) as {token: string; user: AuthUser};
  clearStorageOnSignOut();
  memoryToken = data.token;
  currentUser = data.user;
  pendingGoogle = null;
  authReady = true;
  notify();
  return data.user;
}

/**
 * Signs in with Google. Without `accountRole`, a Google account that has no
 * TestPool profile yet is not created; instead `pendingGoogle` is set so the
 * auth screen can run account setup, and this resolves to null.
 */
export async function signInWithGoogleAccount(
  accountRole?: AccountRole,
  options?: {companyName?: string; inviteCode?: string},
): Promise<AuthUser | null> {
  signingInWithGoogle = true;
  try {
    const result = await signInWithPopup(primaryAuth, googleAuthProvider);
    const idToken = await result.user.getIdToken();
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        accountRole,
        name: result.user.displayName || '',
        companyName: options?.companyName,
        inviteCode: options?.inviteCode,
      }),
    });
    if (res.status === 404 && !accountRole) {
      currentUser = null;
      pendingGoogle = {
        uid: result.user.uid,
        email: result.user.email || '',
        name:
          result.user.displayName ||
          result.user.email?.split('@')[0] ||
          'User',
      };
      authReady = true;
      notify();
      return null;
    }
    if (!res.ok) {
      throw new Error(await parseAuthError(res, 'Google sign-in failed'));
    }
    const data = (await res.json()) as {user: AuthUser};
    clearStorageOnSignOut();
    memoryToken = null;
    currentUser = data.user;
    pendingGoogle = null;
    authReady = true;
    notify();
    return data.user;
  } finally {
    signingInWithGoogle = false;
  }
}

export async function completePendingGoogleOnboarding(
  accountRole: AccountRole,
  options?: {companyName?: string; inviteCode?: string},
): Promise<AuthUser> {
  const fbUser = primaryAuth.currentUser;
  if (!fbUser) {
    throw new Error('Google session expired. Please sign in again.');
  }
  const idToken = await fbUser.getIdToken();
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      accountRole,
      name: fbUser.displayName || '',
      companyName: options?.companyName,
      inviteCode: options?.inviteCode,
    }),
  });
  if (!res.ok) {
    throw new Error(await parseAuthError(res, 'Could not complete sign-in'));
  }
  const data = (await res.json()) as {user: AuthUser};
  clearStorageOnSignOut();
  memoryToken = null;
  currentUser = data.user;
  pendingGoogle = null;
  authReady = true;
  notify();
  return data.user;
}

export async function signOutAccount(): Promise<void> {
  memoryToken = null;
  currentUser = null;
  pendingGoogle = null;
  clearStorageOnSignOut();
  try {
    localStorage.removeItem(LAST_USER_KEY);
  } catch {
    // ignore
  }
  await clearOfflineData();
  try {
    await fetch('/api/auth/logout', {method: 'POST', credentials: 'same-origin'});
  } catch {
    // ignore: cookie expires on its own
  }
  try {
    await primaryAuth.signOut();
  } catch {
    // ignore
  }
  try {
    await signOutGoogleWorkspace();
  } catch {
    // ignore
  }
  authReady = true;
  notify();
}

export async function updateProfile(payload: {
  name?: string;
  companyName?: string;
  avatarSeed?: string;
  whatsapp?: string;
}): Promise<AuthUser> {
  const updated = await updateProfileApi(payload);
  currentUser = updated;
  notify();
  return updated;
}

/** Reflect a just-saved company money setting without a full reload. */
export function setCurrentUserHideMoney(hidden: boolean): void {
  if (!currentUser) {
    setMoneyHidden(hidden);
    return;
  }
  currentUser = {...currentUser, hideMoney: hidden};
  notify();
}

let refreshingMe = false;

/**
 * Re-fetch the signed-in user (with company settings) so a company change —
 * e.g. an admin hiding money, or joining a campaign that tags this tester
 * with a company — reaches testers already signed in, without a re-login.
 */
export async function refreshCurrentUser(): Promise<void> {
  if (!currentUser || refreshingMe) return;
  refreshingMe = true;
  try {
    const fresh = await fetchMeApi();
    if (currentUser && fresh.uid === currentUser.uid) {
      if (JSON.stringify(fresh) !== JSON.stringify(currentUser)) {
        currentUser = fresh;
        notify();
      }
    }
  } catch {
    // keep the last good profile; the next refresh retries
  } finally {
    refreshingMe = false;
  }
}

export async function deleteAccount(): Promise<void> {
  await deleteAccountApi();
  await signOutAccount();
}


export function useAuth(): AuthSnapshot {
  const [snap, setSnap] = useState<AuthSnapshot>(() => getAuthSnapshot());

  useEffect(() => {
    initAuth();
    setSnap(getAuthSnapshot());
    return subscribeAuth(() => {
      setSnap(getAuthSnapshot());
    });
  }, []);

  return snap;
}
