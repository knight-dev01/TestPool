import {ArrowLeft, ShieldCheck} from 'lucide-react';
import {useEffect, useState} from 'react';
import {Spinner} from '../../components/CuteLoader.tsx';
import {WorkpoolArt, WorkpoolLogo} from '../../components/work/WorkpoolBrand.tsx';
import {isWorkpoolReturnPath, legacyWorkpoolPath, wp} from '../../lib/workpoolLinks.ts';
import {
  completePendingGoogleOnboarding,
  loginWithPassword,
  registerWithPassword,
  signInWithGoogleAccount,
  useAuth,
} from '../../lib/auth.ts';
import type {AccountRole} from '../../types/testpool.ts';

interface Props {
  onNavigate: (path: string) => void;
  /** Where to land after sign-in (defaults to the boards list). */
  returnTo?: string;
}

function validWorkPath(v: string | null | undefined): string | undefined {
  const mapped = v ? (legacyWorkpoolPath(v) ?? v) : v;
  return isWorkpoolReturnPath(mapped) ? mapped : undefined;
}

/**
 * /workpool/signin — Workpool's own sign-in page, separate from the QA Testing
 * auth gate, with a clear way back to the website.
 */
export function WorkpoolSignInPage({onNavigate, returnTo}: Props) {
  const {user, pendingGoogle} = useAuth();
  const params = new URLSearchParams(window.location.search);
  // Arriving from the landing page (or a deep link): land back on the board
  // they meant to open; a pending invite still wins (handled in App).
  const destination =
    validWorkPath(params.get('returnTo')) ||
    validWorkPath(sessionStorage.getItem('tp-after-signin')) ||
    validWorkPath(returnTo) ||
    wp.boards;
  // Opened from a reviewer link: say so above the form.
  const forReview = /[?&]tab=review\b/.test(destination);
  const [mode, setMode] = useState<'signin' | 'signup'>(
    params.get('mode') === 'signup' ? 'signup' : 'signin',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AccountRole>('user');
  const [companyName, setCompanyName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Already signed in: go to the target (a pending board invite is handled by
  // App's redirect effect, so don't fight it here).
  useEffect(() => {
    if (!user) return;
    if (sessionStorage.getItem('tp-pending-work-invite')) return;
    onNavigate(destination);
  }, [user, destination, onNavigate]);

  function afterAuth() {
    if (sessionStorage.getItem('tp-pending-work-invite')) return; // App redirects to the invite
    sessionStorage.removeItem('tp-after-signin');
    onNavigate(destination);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'signup') {
        await registerWithPassword({
          name: name.trim(),
          email: email.trim(),
          password,
          accountRole: role,
          companyName: role === 'admin' ? companyName.trim() : undefined,
        });
      } else {
        await loginWithPassword({email: email.trim(), password});
      }
      afterAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    if (googleBusy) return;
    setGoogleBusy(true);
    setError('');
    try {
      const u = await signInWithGoogleAccount(
        mode === 'signup' ? role : undefined,
        mode === 'signup'
          ? {companyName: role === 'admin' ? companyName.trim() || undefined : undefined}
          : undefined,
      );
      if (u) afterAuth();
      // null => new Google user: the onboarding form below completes signup.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleGoogleOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await completePendingGoogleOnboarding(role, {
        companyName: role === 'admin' ? companyName.trim() || undefined : undefined,
      });
      afterAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish sign-up');
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-emerald-600';
  const labelClass = 'block text-xs font-semibold text-slate-700 mb-1';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 grid lg:grid-cols-2">
      {/* Narrative side */}
      <div className="hidden lg:flex flex-col justify-between bg-emerald-900 text-white p-10">
        <button
          type="button"
          onClick={() => onNavigate(`${wp.home}?returnTo=${encodeURIComponent(destination)}`)}
          title="Workpool home"
          className="flex items-center gap-2.5 font-display text-lg font-bold cursor-pointer self-start"
        >
          <WorkpoolLogo size="sm" />
          <span>Workpool</span>
        </button>
        <div>
          <WorkpoolArt className="mb-6" />
          <h1 className="font-display text-4xl font-extrabold leading-tight">
            Earn points for the work you do.
          </h1>
          <p className="text-emerald-100 mt-3 leading-relaxed max-w-md">
            Log the work you finish, get it approved, and watch your points add up. Month-end
            totals lock so good work gets rewarded.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-emerald-50">
            {['Do the work, log it', 'Approved work earns points', 'Monthly totals, ready to reward'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 flex-none text-emerald-300" /> {t}
              </li>
            ))}
          </ul>
          <img
            src="/work-board.png"
            alt="A Workpool board with today's tasks"
            className="block mt-8 w-full max-w-[170px] mx-auto h-auto rounded-2xl border border-white/20 shadow-xl"
          />
        </div>
        <p className="text-xs text-emerald-200/70">Workpool · part of the TestPool family · private to your company</p>
      </div>

      {/* Form side */}
      <div className="flex flex-col p-5 sm:p-10">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to website
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`${wp.home}?returnTo=${encodeURIComponent(destination)}`)}
            className="text-sm font-semibold text-emerald-800 hover:underline cursor-pointer"
          >
            About Workpool
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center py-8">
          <div className="w-full max-w-sm">
            <button
              type="button"
              onClick={() => onNavigate(`${wp.home}?returnTo=${encodeURIComponent(destination)}`)}
              title="Workpool home"
              className="lg:hidden flex items-center gap-2.5 font-display text-lg font-bold mb-6 cursor-pointer"
            >
              <WorkpoolLogo size="sm" />
              <span>Workpool</span>
            </button>
            <h2 className="font-display text-2xl font-extrabold">
              {pendingGoogle ? 'Finish signing up' : mode === 'signup' ? 'Create your account' : 'Sign in to Workpool'}
            </h2>
            {forReview && !pendingGoogle && (
              <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                You were sent a link to review work on a board. Sign in and it opens straight on the Review tab.
              </p>
            )}
            <p className="text-sm text-slate-500 mt-1">
              {pendingGoogle
                ? 'Choose how you’ll use Workpool, then continue.'
                : 'Use the same account for QA Testing and Workpool.'}
            </p>

            {pendingGoogle ? (
              <form onSubmit={handleGoogleOnboarding} className="mt-6 space-y-4">
                <div>
                  <label className={labelClass} htmlFor="tw-role">I’ll use Workpool as…</label>
                  <select
                    id="tw-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as AccountRole)}
                    className={inputClass}
                  >
                    <option value="user">Team member</option>
                    <option value="admin">Admin (creates & reviews boards)</option>
                  </select>
                </div>
                {role === 'admin' && (
                  <div>
                    <label className={labelClass} htmlFor="tw-company">Company name</label>
                    <input
                      id="tw-company"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. BrightApps Ltd"
                      className={inputClass}
                    />
                  </div>
                )}
                {error && <p className="text-sm font-medium text-rose-600" role="alert">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {busy && <Spinner className="w-4 h-4" />}
                  Continue to Workpool
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogle()}
                  disabled={googleBusy || busy}
                  className="mt-6 w-full min-h-[48px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 12 1C7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  {googleBusy ? 'Opening Google…' : 'Continue with Google'}
                </button>

                <div className="flex items-center gap-3 my-5" aria-hidden="true">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-[11px] font-semibold text-slate-400">or with email</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label className={labelClass} htmlFor="tw-name">Full name</label>
                      <input
                        id="tw-name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className={inputClass}
                      />
                    </div>
                  )}
                  <div>
                    <label className={labelClass} htmlFor="tw-email">Email</label>
                    <input
                      id="tw-email"
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="tw-password">Password</label>
                    <input
                      id="tw-password"
                      required
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                    />
                  </div>
                  {mode === 'signup' && (
                    <>
                      <div>
                        <label className={labelClass} htmlFor="tw-role2">I’ll use Workpool as…</label>
                        <select
                          id="tw-role2"
                          value={role}
                          onChange={(e) => setRole(e.target.value as AccountRole)}
                          className={inputClass}
                        >
                          <option value="user">Team member</option>
                          <option value="admin">Admin (creates & reviews boards)</option>
                        </select>
                      </div>
                      {role === 'admin' && (
                        <div>
                          <label className={labelClass} htmlFor="tw-company2">Company name</label>
                          <input
                            id="tw-company2"
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                            placeholder="e.g. BrightApps Ltd"
                            className={inputClass}
                          />
                        </div>
                      )}
                    </>
                  )}
                  {error && <p className="text-sm font-medium text-rose-600" role="alert">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {busy && <Spinner className="w-4 h-4" />}
                    {mode === 'signup' ? 'Create account' : 'Sign in'}
                  </button>
                </form>

                <p className="text-sm text-slate-500 mt-5 text-center">
                  {mode === 'signin' ? (
                    <>
                      New to Workpool?{' '}
                      <button type="button" onClick={() => { setMode('signup'); setError(''); }} className="font-bold text-emerald-800 hover:underline cursor-pointer">
                        Create an account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button type="button" onClick={() => { setMode('signin'); setError(''); }} className="font-bold text-emerald-800 hover:underline cursor-pointer">
                        Sign in
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-400 pb-2">
          Workpool sign-in uses your normal TestPool account. No separate password to remember.
        </p>
      </div>
    </div>
  );
}
