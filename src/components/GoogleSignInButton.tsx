import type {User} from 'firebase/auth';
import {LogOut} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useAuth} from '../lib/auth.ts';
import {
  getCurrentGoogleUser,
  getGoogleAccessToken,
  initGoogleAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from '../lib/googleWorkspace.ts';

interface GoogleConnectControlProps {
  onAuthChange?: (connected: boolean, user: User | null) => void;
  compact?: boolean;
}

export function GoogleConnectControl({
  onAuthChange,
  compact = false,
}: GoogleConnectControlProps) {
  const [user, setUser] = useState<User | null>(() => getCurrentGoogleUser());
  const [connected, setConnected] = useState(() =>
    Boolean(getGoogleAccessToken()),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const {user: appUser} = useAuth();
  // Admin accounts get Drive + Sheets; everyone else Drive file access only.
  const mode = appUser?.accountRole === 'admin' ? 'admin' : 'tester';

  useEffect(() => {
    const unsub = initGoogleAuth(
      (u) => {
        setUser(u);
        setConnected(true);
        onAuthChange?.(true, u);
      },
      (u) => {
        setUser(u);
        setConnected(false);
        onAuthChange?.(false, u);
      },
    );
    return () => unsub();
  }, [onAuthChange]);

  async function handleSignIn() {
    setBusy(true);
    setError('');
    try {
      const res = await signInWithGoogleWorkspace(mode);
      setUser(res.user);
      setConnected(true);
      onAuthChange?.(true, res.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOutGoogleWorkspace();
      setUser(null);
      setConnected(false);
      onAuthChange?.(false, null);
    } finally {
      setBusy(false);
    }
  }

  if (connected && user) {
    return (
      <div className="flex items-center gap-3">
        <div className="min-w-0 text-xs">
          <div className="font-semibold text-slate-900 truncate">
            {user.displayName || user.email}
          </div>
          {!compact && (
            <div className="text-slate-500 truncate">
              Google Drive & Sheets connected
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={busy}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void handleSignIn()}
        disabled={busy}
        className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 text-slate-900 rounded-lg border border-slate-300 text-sm font-medium inline-flex items-center gap-2.5 whitespace-nowrap shadow-xs cursor-pointer transition-colors disabled:opacity-60"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
        <span>{busy ? 'Connecting...' : 'Sign in with Google'}</span>
      </button>
      {error && (
        <p className="text-xs font-medium text-rose-600 mt-1.5">{error}</p>
      )}
    </div>
  );
}
