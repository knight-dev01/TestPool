import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  FolderOpen,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {fetchPublicInvitePreview} from '../lib/api.ts';
import {
  completePendingGoogleOnboarding,
  loginWithPassword,
  type PendingGoogleProfile,
  registerWithPassword,
  signInWithGoogleAccount,
  signOutAccount,
} from '../lib/auth.ts';
import {PLATFORM_VERSION} from '../lib/versioning.ts';
import type {AccountRole, PublicInvitePreview} from '../types/testpool.ts';
import {BrandLogo} from './BrandLogo.tsx';

interface AuthGatePageProps {
  pendingGoogle: PendingGoogleProfile | null;
  inviteHint?: string;
}

export function AuthGatePage({pendingGoogle, inviteHint}: AuthGatePageProps) {
  const [inviteInfo, setInviteInfo] = useState<PublicInvitePreview | null>(
    null,
  );
  const [inviteLookupFailed, setInviteLookupFailed] = useState(false);
  const [selectedRole, setSelectedRole] = useState<AccountRole | null>(() =>
    inviteHint ? 'user' : null,
  );
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    inviteHint ? 'register' : 'login',
  );
  const [onboardingRole, setOnboardingRole] = useState<AccountRole>(
    inviteHint ? 'user' : 'admin',
  );
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!inviteHint) {
      setInviteInfo(null);
      setInviteLookupFailed(false);
      return;
    }
    let active = true;
    fetchPublicInvitePreview(inviteHint)
      .then((data) => {
        if (active) {
          setInviteInfo(data);
          setInviteLookupFailed(false);
          setSelectedRole((prev) => prev || 'user');
          setOnboardingRole('user');
        }
      })
      .catch(() => {
        if (active) {
          setInviteInfo(null);
          setInviteLookupFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [inviteHint]);

  async function handleGoogleAuth() {
    if (!selectedRole) return;
    setBusy(true);
    setError('');
    try {
      await signInWithGoogleAccount(selectedRole, {
        companyName:
          selectedRole === 'admin' && companyName.trim()
            ? companyName.trim()
            : undefined,
        inviteCode: selectedRole === 'user' ? inviteHint : undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (onboardingRole === 'admin' && !companyName.trim()) {
      setError('Company or team name is required for Admin accounts');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await completePendingGoogleOnboarding(onboardingRole, {
        companyName:
          onboardingRole === 'admin' ? companyName.trim() : undefined,
        inviteCode: onboardingRole === 'user' ? inviteHint : undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not complete profile setup',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRole) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') {
        if (selectedRole === 'admin' && !companyName.trim()) {
          setError('Company or team name is required');
          setBusy(false);
          return;
        }
        await registerWithPassword({
          name: name.trim(),
          email: email.trim(),
          password,
          accountRole: selectedRole,
          companyName:
            selectedRole === 'admin' ? companyName.trim() : undefined,
          inviteCode: selectedRole === 'user' ? inviteHint : undefined,
        });
      } else {
        await loginWithPassword({
          email: email.trim(),
          password,
          inviteCode: selectedRole === 'user' ? inviteHint : undefined,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  const [onboardingStep, setOnboardingStep] = useState(0);
  const narrativeSteps = [
    {
      title: 'Welcome to TestPool',
      subtitle: 'Evidence-based QA tracking & fair split calculator',
      content:
        'TestPool is for friends or colleagues in a small team to test together, track internal testings, and split money fairly.',
      detail: 'No strangers. No public marketplace. Just your company or team.',
    },
    {
      title: '1. Create & Join a Private Pool',
      subtitle: 'For Small Teams of 5 to 15 Users',
      content:
        'A team creates a Pool (e.g. 11 colleagues testing for 7 days with a ₦50,000 target pool).',
      detail:
        'Admins manage only and never participate as testers. Members join via invite links or staff accounts.',
    },
    {
      title: '2. Google Drive Evidence & Logs',
      subtitle: 'Drive-First Proof & Custom Fields',
      content:
        'Everyone tests and logs proof: test case, expected vs actual, and a required Google Drive or Docs evidence link.',
      detail:
        'Shared Drive folder permissions notify team leads automatically when new test evidence is added.',
    },
    {
      title: '3. Fair Split & Offline Money',
      subtitle: 'Track Attendance & Bug Severity',
      content:
        'TestPool tracks daily attendance, bug severity, first-finder vs duplicate, and custom fields synced to Sheets.',
      detail:
        'Real money is NOT added on TestPool. Your team leader holds the pool offline and pays each person directly.',
    },
    {
      title: '4. Company-Isolated Security',
      subtitle: 'Sticky Company Boundaries',
      content:
        'Participants are sticky to their inviting company and cannot join or log in campaigns owned by other companies.',
      detail:
        'Simple, professional, and secure for your team internal software testings.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 lg:gap-8 items-start spring-enter">
        {/* Left Narrative Card with Step Carousel */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 spring-card flex flex-col justify-between min-h-[440px]">
          <div>
            <div className="flex items-center justify-between gap-3 mb-6">
              <div className="flex items-center gap-3">
                <BrandLogo size="md" />
                <div>
                  <h1 className="font-display text-2xl font-extrabold text-slate-900 leading-tight">
                    {inviteInfo ? inviteInfo.companyName : 'TestPool'}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {inviteInfo
                      ? `Campaign: ${inviteInfo.campaignName} · Powered by TestPool`
                      : narrativeSteps[onboardingStep].subtitle}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOnboardingStep(narrativeSteps.length - 1)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
                >
                  Skip to Sign In
                </button>
                <span className="font-mono-num text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
                  {PLATFORM_VERSION}
                </span>
              </div>
            </div>

            <div className="space-y-4 py-2">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                {narrativeSteps[onboardingStep].title}
              </h2>
              <p className="text-base font-medium text-slate-800 leading-relaxed">
                {narrativeSteps[onboardingStep].content}
              </p>
              <p className="text-sm text-slate-500 leading-relaxed">
                {narrativeSteps[onboardingStep].detail}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              {narrativeSteps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setOnboardingStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    onboardingStep === idx
                      ? 'w-6 bg-slate-900'
                      : 'w-2 bg-slate-200 hover:bg-slate-300'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {onboardingStep > 0 && (
                <button
                  type="button"
                  onClick={() => setOnboardingStep((s) => Math.max(0, s - 1))}
                  className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Previous
                </button>
              )}
              {onboardingStep < narrativeSteps.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setOnboardingStep((s) =>
                      Math.min(narrativeSteps.length - 1, s + 1),
                    )
                  }
                  className="min-h-[40px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer spring-btn"
                >
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOnboardingStep(0)}
                  className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Replay Intro
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm spring-card">
          {inviteHint && (
            <div className="mb-5 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              {inviteInfo ? (
                <>
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Building2 className="w-4 h-4 text-slate-900 shrink-0" />
                    <span>{inviteInfo.companyName}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Invited to join{' '}
                    <strong className="text-slate-900">
                      {inviteInfo.campaignName}
                    </strong>{' '}
                    (Admin: {inviteInfo.ownerName} ·{' '}
                    <span className="font-mono-num">
                      {inviteInfo.currentUserCount}/{inviteInfo.maxUsers}
                    </span>{' '}
                    joined)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Participant accounts created or signed in from this link
                    stay sticky to {inviteInfo.companyName}.
                  </p>
                </>
              ) : (
                <div className="text-xs text-slate-700">
                  {inviteLookupFailed ? (
                    <>
                      Quick link{' '}
                      <span className="font-mono-num font-bold text-slate-900">
                        /{inviteHint}
                      </span>{' '}
                      could not be resolved.
                    </>
                  ) : (
                    <>
                      Loading company details for{' '}
                      <span className="font-mono-num font-bold text-slate-900">
                        /{inviteHint}
                      </span>
                      ...
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {pendingGoogle ? (
            <form onSubmit={handleCompleteOnboarding} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">
                  Signed in with Google
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {pendingGoogle.name}
                </div>
                <div className="text-xs text-slate-500">
                  {pendingGoogle.email}
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-700 mb-2">
                  Choose Your Role
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOnboardingRole('admin')}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer spring-btn ${
                      onboardingRole === 'admin'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <Shield className="w-4 h-4 mb-1.5" />
                    <div className="text-xs font-bold">Admin</div>
                    <div
                      className={`text-[11px] leading-snug mt-0.5 ${
                        onboardingRole === 'admin'
                          ? 'text-slate-300'
                          : 'text-slate-500'
                      }`}
                    >
                      Manage company &amp; pools
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnboardingRole('user')}
                    className={`p-3.5 rounded-xl border text-left cursor-pointer spring-btn ${
                      onboardingRole === 'user'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <UserCheck className="w-4 h-4 mb-1.5" />
                    <div className="text-xs font-bold">Staff / Tester</div>
                    <div
                      className={`text-[11px] leading-snug mt-0.5 ${
                        onboardingRole === 'user'
                          ? 'text-slate-300'
                          : 'text-slate-500'
                      }`}
                    >
                      {inviteInfo
                        ? `Join ${inviteInfo.companyName}`
                        : 'Join & log tests'}
                    </div>
                  </button>
                </div>
              </div>

              {onboardingRole === 'admin' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Company / Team Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. CittaNexus"
                    className={inputClass}
                  />
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600" role="alert">
                  {error}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void signOutAccount()}
                  className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl cursor-pointer spring-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn disabled:opacity-60"
                >
                  {busy ? 'Finishing...' : 'Continue'}
                </button>
              </div>
            </form>
          ) : !selectedRole ? (
            /* STEP 1: Strictly Two Simple Choices */
            <div className="space-y-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Sign in to TestPool
              </h2>
              <p className="text-xs text-slate-500 pb-1">
                Pick your role to continue. Admins manage campaigns only;
                testers participate within their company.
              </p>

              <button
                type="button"
                onClick={() => {
                  setSelectedRole('admin');
                  setMode('login');
                  setError('');
                }}
                className="w-full p-4 rounded-xl border border-slate-300 hover:border-slate-900 bg-white hover:bg-slate-50 text-left flex items-center gap-3.5 cursor-pointer spring-btn"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-slate-900">
                    Admin
                  </div>
                  <div className="text-xs text-slate-500">
                    Create company campaigns &amp; manage staff (cannot
                    participate)
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedRole('user');
                  setMode(inviteHint ? 'register' : 'login');
                  setError('');
                }}
                className={`w-full p-4 rounded-xl border text-left flex items-center gap-3.5 cursor-pointer spring-btn ${
                  inviteHint
                    ? 'border-slate-900 bg-slate-50 hover:bg-slate-100'
                    : 'border-slate-300 bg-white hover:border-slate-900 hover:bg-slate-50'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-slate-900">
                    Staff / Tester
                  </div>
                  <div className="text-xs text-slate-500">
                    {inviteInfo
                      ? `Join ${inviteInfo.companyName} and log test cases`
                      : 'Sign in or join your company’s campaign'}
                  </div>
                </div>
              </button>
            </div>
          ) : (
            /* STEP 2: Single Focused Credential Form */
            <div className="spring-enter">
              <div className="flex items-center justify-between mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRole(null);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <span className="text-xs font-semibold text-slate-600">
                  {selectedRole === 'admin'
                    ? 'Admin'
                    : inviteInfo
                      ? `Participant · ${inviteInfo.companyName}`
                      : 'Staff / Tester'}
                </span>
              </div>

              <form onSubmit={handlePasswordSubmit} className="space-y-3.5 mb-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Priya Sharma"
                        className={inputClass}
                      />
                    </div>

                    {selectedRole === 'admin' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Company / Team Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="e.g. CittaNexus"
                          className={inputClass}
                        />
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Password {mode === 'register' ? '(min 8 characters)' : ''}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={inputClass}
                  />
                </div>

                {error && (
                  <p className="text-xs font-medium text-rose-600" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn disabled:opacity-60"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'register'
                      ? inviteInfo
                        ? `Create Account & Join ${inviteInfo.companyName}`
                        : 'Create Account'
                      : inviteInfo
                        ? `Sign In to ${inviteInfo.companyName}`
                        : 'Sign In'}
                </button>
              </form>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2.5 text-slate-400 font-medium">
                    or
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleAuth()}
                className="w-full min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 text-slate-900 rounded-xl border border-slate-300 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer spring-btn disabled:opacity-60"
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
                <span>Continue with Google</span>
              </button>

              <div className="mt-5 pt-4 border-t border-slate-200 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'register' : 'login');
                    setError('');
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  {mode === 'login'
                    ? 'New here? Create an account'
                    : 'Already have an account? Sign in'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
