import {TeamPoolArt} from './Illustrations.tsx';
import {CuteLoader, Spinner} from './CuteLoader.tsx';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Eye,
  EyeOff,
  Scale,
  Shield,
  UserCheck,
  Users,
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

type View = 'signin' | 'signup';
type SignupStep = 'role' | 'team' | 'account';

const inputClass =
  'w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10';
const labelClass = 'block text-xs font-semibold text-slate-700 mb-1.5';
const primaryBtn =
  'w-full min-h-[46px] px-5 py-2.5 inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn disabled:opacity-60';

export function AuthGatePage({pendingGoogle, inviteHint}: AuthGatePageProps) {
  const [inviteInfo, setInviteInfo] = useState<PublicInvitePreview | null>(
    null,
  );
  const [inviteLookupFailed, setInviteLookupFailed] = useState(false);

  // Invite links go straight to "join" sign-up; the website's "Start free"
  // (/signin?start=1) opens sign-up; everyone else starts at sign in.
  const wantsSignup =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('start');
  const [view, setView] = useState<View>(inviteHint || wantsSignup ? 'signup' : 'signin');
  const [step, setStep] = useState<SignupStep>(
    inviteHint ? 'account' : 'role',
  );
  const [role, setRole] = useState<AccountRole>(inviteHint ? 'user' : 'admin');

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const isInvite = Boolean(inviteHint);
  const inviteCode = isInvite ? inviteHint : undefined;

  function go(nextView: View, nextStep: SignupStep = 'role') {
    setView(nextView);
    setStep(isInvite ? 'account' : nextStep);
    if (isInvite) setRole('user');
    setError('');
    setShowPassword(false);
  }

  function chooseRole(next: AccountRole) {
    setRole(next);
    setError('');
    setStep(next === 'admin' ? 'team' : 'account');
  }

  function stepBack() {
    setError('');
    if (step === 'account' && role === 'admin') setStep('team');
    else setStep('role');
  }

  async function handleGoogle(signupRole?: AccountRole) {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogleAccount(signupRole ?? (isInvite ? 'user' : undefined), {
        companyName:
          signupRole === 'admin' && companyName.trim()
            ? companyName.trim()
            : undefined,
        inviteCode,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await loginWithPassword({email: email.trim(), password, inviteCode});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (role === 'admin' && !companyName.trim()) {
      setStep('team');
      setError('Please name your team first');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await registerWithPassword({
        name: name.trim(),
        email: email.trim(),
        password,
        accountRole: role,
        companyName: role === 'admin' ? companyName.trim() : undefined,
        inviteCode: role === 'user' ? inviteCode : undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create your account',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch spring-enter">
        <section className="lg:col-span-7 order-last lg:order-none">
          {isInvite ? (
            <InvitePanel
              info={inviteInfo}
              code={inviteHint!}
              failed={inviteLookupFailed}
            />
          ) : (
            <HowItWorksPanel />
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            <BrandLogo size="sm" />
            <span className="font-display text-lg font-extrabold text-slate-900">
              TestPool
            </span>
          </div>

          {pendingGoogle ? (
            <FinishGoogleSetup
              profile={pendingGoogle}
              inviteInfo={inviteInfo}
              isInvite={isInvite}
              inviteCode={inviteCode}
            />
          ) : view === 'signin' ? (
            <div className="spring-enter" key="signin">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {inviteInfo ? `Sign in to join ${inviteInfo.companyName}` : 'Welcome back'}
              </h2>
              <p className="text-sm text-slate-500 mt-1 mb-6">
                Sign in to your TestPool account.
              </p>

              <GoogleButton
                disabled={busy}
                onClick={() => void handleGoogle()}
                label="Continue with Google"
              />
              <Divider />

              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label htmlFor="signin-email" className={labelClass}>
                    Email
                  </label>
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={inputClass}
                  />
                </div>
                <PasswordField
                  id="signin-password"
                  value={password}
                  onChange={setPassword}
                  show={showPassword}
                  onToggle={() => setShowPassword((v) => !v)}
                  autoComplete="current-password"
                />
                <ErrorText message={error} />
                <button type="submit" disabled={busy} className={primaryBtn}>
                  {busy && <Spinner />}
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <SwitchPrompt
                text="New to TestPool?"
                action={isInvite ? 'Create an account to join' : 'Create an account'}
                onClick={() => go('signup')}
              />
            </div>
          ) : (
            <div className="spring-enter" key={`signup-${step}`}>
              {!isInvite && (
                <SignupProgress
                  step={step}
                  role={role}
                  onBack={step === 'role' ? undefined : stepBack}
                />
              )}

              {step === 'role' && (
                <>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    What brings you to TestPool?
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 mb-6">
                    This sets up the right account for you.
                  </p>
                  <div className="space-y-3">
                    <RoleCard
                      icon={<Shield className="w-5 h-5" />}
                      title="I'm running a testing pool"
                      description="Create campaigns, invite your team and work out the payout split. Admins manage but don't take part."
                      onClick={() => chooseRole('admin')}
                      dark
                    />
                    <RoleCard
                      icon={<UserCheck className="w-5 h-5" />}
                      title="I've been invited to test"
                      description="Join your team's campaign, log test cases and climb the leaderboard."
                      onClick={() => chooseRole('user')}
                    />
                  </div>
                </>
              )}

              {step === 'team' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!companyName.trim()) {
                      setError('Please enter a team or company name');
                      return;
                    }
                    setError('');
                    setStep('account');
                  }}
                >
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    What's your team called?
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 mb-6">
                    Testers see this name when they join. You can change it later.
                  </p>
                  <label htmlFor="signup-company" className={labelClass}>
                    Company or team name
                  </label>
                  <input
                    id="signup-company"
                    type="text"
                    autoComplete="organization"
                    autoFocus
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Acme QA Team"
                    className={inputClass}
                  />
                  <div className="mt-4">
                    <ErrorText message={error} />
                  </div>
                  <button type="submit" className={`${primaryBtn} mt-2`}>
                    Continue
                  </button>
                </form>
              )}

              {step === 'account' && (
                <>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    {inviteInfo
                      ? `Join ${inviteInfo.companyName}`
                      : role === 'admin'
                        ? 'Create your admin account'
                        : 'Create your tester account'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1 mb-6">
                    {inviteInfo
                      ? `You'll be added to ${inviteInfo.campaignName} as a tester.`
                      : role === 'admin'
                        ? `Last step — then you'll set up ${companyName.trim() || 'your team'}'s first campaign.`
                        : "After signing up, paste the invite link or code from your admin to join their campaign."}
                  </p>

                  <GoogleButton
                    disabled={busy}
                    onClick={() => void handleGoogle(role)}
                    label="Sign up with Google"
                  />
                  <Divider />

                  <form onSubmit={handleSignUp} className="space-y-4">
                    <div>
                      <label htmlFor="signup-name" className={labelClass}>
                        Full name
                      </label>
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Priya Sharma"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="signup-email" className={labelClass}>
                        Work email
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@company.com"
                        className={inputClass}
                      />
                    </div>
                    <PasswordField
                      id="signup-password"
                      value={password}
                      onChange={setPassword}
                      show={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      autoComplete="new-password"
                      hint="At least 8 characters"
                      minLength={8}
                    />
                    <ErrorText message={error} />
                    <button type="submit" disabled={busy} className={primaryBtn}>
                      {busy
                        ? 'Creating account…'
                        : inviteInfo
                          ? `Create account & join`
                          : 'Create account'}
                    </button>
                  </form>
                </>
              )}

              <SwitchPrompt
                text="Already have an account?"
                action="Sign in"
                onClick={() => go('signin')}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Left panels
 * ------------------------------------------------------------------------- */

function HowItWorksPanel() {
  const steps = [
    {
      icon: <Users className="w-5 h-5" />,
      title: 'Pool together',
      text: 'An admin sets up a campaign with a prize pool and invites 5–15 teammates.',
    },
    {
      icon: <ClipboardCheck className="w-5 h-5" />,
      title: 'Test and log evidence',
      text: 'Everyone logs daily test cases with a Drive link as proof. Bugs, severity and streaks earn points.',
    },
    {
      icon: <Scale className="w-5 h-5" />,
      title: 'Split it fairly',
      text: "TestPool works out each person's share. Your admin pays out directly — no money moves through the app.",
    },
  ];
  return (
    <div className="h-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-9 flex flex-col">
      <div className="hidden lg:flex items-center gap-3 mb-8">
        <BrandLogo size="md" />
        <span className="font-display text-xl font-extrabold text-slate-900">
          TestPool
        </span>
      </div>
      <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
        Put money in the pool.
        <br />
        Test. Split it fairly.
      </h1>
      <p className="text-sm sm:text-base text-slate-600 mt-3 mb-6 max-w-md leading-relaxed">
        QA scorekeeping for small teams who test together and share a reward.
      </p>
      <TeamPoolArt className="w-full max-w-[280px] h-auto mb-6 spring-enter" />
      <ol className="space-y-5 flex-1">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              {s.icon}
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">
                <span className="font-mono-num text-slate-400 mr-1.5">
                  {i + 1}
                </span>
                {s.title}
              </div>
              <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                {s.text}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>
          Private to your team ·{' '}
          <a href="/privacy" className="underline hover:text-slate-800">
            Privacy
          </a>{' '}
          ·{' '}
          <a href="/terms" className="underline hover:text-slate-800">
            Terms
          </a>
        </span>
        <span className="font-mono-num font-semibold text-slate-600">
          {PLATFORM_VERSION}
        </span>
      </div>
    </div>
  );
}

function InvitePanel({
  info,
  code,
  failed,
}: {
  info: PublicInvitePreview | null;
  code: string;
  failed: boolean;
}) {
  if (!info) {
    return (
      <div className="h-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-9 flex flex-col justify-center">
        {failed ? (
          <>
            <h1 className="font-display text-xl font-bold text-slate-900">
              We couldn't find that invite
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              The link <span className="font-mono-num font-semibold">/{code}</span>{' '}
              may be mistyped or the campaign may have ended. Ask your admin for
              a fresh link — you can still create an account and join later.
            </p>
          </>
        ) : (
          <CuteLoader label="Opening your invite…" className="min-h-[200px]" />
        )}
      </div>
    );
  }
  const spotsLeft = Math.max(0, info.maxUsers - info.currentUserCount);
  const fmt = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  return (
    <div className="h-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-9 flex flex-col">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-4">
        <Building2 className="w-4 h-4" />
        You're invited by {info.ownerName}
      </div>
      <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
        Join {info.companyName}
      </h1>
      <p className="text-base text-slate-600 mt-2">
        Testing campaign:{' '}
        <strong className="text-slate-900">{info.campaignName}</strong>
      </p>

      <dl className="grid grid-cols-2 gap-3 mt-6">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <dt className="text-xs text-slate-500 flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5" /> Runs
          </dt>
          <dd className="text-sm font-bold text-slate-900 mt-1">
            {fmt(info.startDate)} – {fmt(info.endDate)}
          </dd>
        </div>
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <dt className="text-xs text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" /> Testers
          </dt>
          <dd className="text-sm font-bold text-slate-900 mt-1">
            <span className="font-mono-num">
              {info.currentUserCount}/{info.maxUsers}
            </span>{' '}
            <span className="font-medium text-slate-500">
              · {spotsLeft} {spotsLeft === 1 ? 'spot' : 'spots'} left
            </span>
          </dd>
        </div>
      </dl>

      <div className="mt-6 pt-5 border-t border-slate-200 flex-1">
        <div className="text-xs font-bold text-slate-900 mb-3">
          What happens next
        </div>
        <ol className="space-y-2.5 text-sm text-slate-600">
          <li>1. Create your account (or sign in) — it's linked to {info.companyName}.</li>
          <li>2. Log the test cases you run each day, with a Drive link as evidence.</li>
          <li>3. Earn points and streaks; {info.ownerName} pays out the pool when it ends.</li>
        </ol>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Google first-time setup
 * ------------------------------------------------------------------------- */

function FinishGoogleSetup({
  profile,
  inviteInfo,
  isInvite,
  inviteCode,
}: {
  profile: PendingGoogleProfile;
  inviteInfo: PublicInvitePreview | null;
  isInvite: boolean;
  inviteCode?: string;
}) {
  const [role, setRole] = useState<AccountRole | null>(
    isInvite ? 'user' : null,
  );
  const [companyName, setCompanyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!role) {
      setError('Choose how you will use TestPool');
      return;
    }
    if (role === 'admin' && !companyName.trim()) {
      setError('Please enter a team or company name');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await completePendingGoogleOnboarding(role, {
        companyName: role === 'admin' ? companyName.trim() : undefined,
        inviteCode: role === 'user' ? inviteCode : undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not finish setting up',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="spring-enter">
      <h2 className="font-display text-2xl font-bold text-slate-900">
        Finish setting up
      </h2>
      <p className="text-sm text-slate-500 mt-1 mb-5">
        One more step and you're in.
      </p>

      <div className="p-3.5 mb-5 rounded-xl bg-slate-50 border border-slate-200">
        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
          Google account
        </div>
        <div className="text-sm font-bold text-slate-900 mt-0.5">
          {profile.name}
        </div>
        <div className="text-xs text-slate-500">{profile.email}</div>
      </div>

      {isInvite ? (
        <p className="text-sm text-slate-700 mb-5">
          You'll join{' '}
          <strong>{inviteInfo?.companyName ?? 'your team'}</strong> as a tester
          {inviteInfo ? ` on ${inviteInfo.campaignName}` : ''}.
        </p>
      ) : (
        <fieldset className="space-y-3 mb-5">
          <legend className={labelClass}>How will you use TestPool?</legend>
          <RoleCard
            icon={<Shield className="w-5 h-5" />}
            title="I'm running a testing pool"
            description="Create campaigns and manage your team."
            selected={role === 'admin'}
            onClick={() => setRole('admin')}
            dark
          />
          <RoleCard
            icon={<UserCheck className="w-5 h-5" />}
            title="I've been invited to test"
            description="Join a campaign and log test cases."
            selected={role === 'user'}
            onClick={() => setRole('user')}
          />
        </fieldset>
      )}

      {role === 'admin' && (
        <div className="mb-5 spring-enter">
          <label htmlFor="google-company" className={labelClass}>
            Company or team name
          </label>
          <input
            id="google-company"
            type="text"
            autoComplete="organization"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g. Acme QA Team"
            className={inputClass}
          />
        </div>
      )}

      <ErrorText message={error} />

      <div className="flex items-center gap-2 mt-2">
        <button
          type="button"
          onClick={() => void signOutAccount()}
          className="min-h-[46px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl cursor-pointer spring-btn"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="min-h-[46px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn disabled:opacity-60"
        >
          {busy ? 'Finishing…' : 'Continue'}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------------------
 * Small building blocks
 * ------------------------------------------------------------------------- */

function SignupProgress({
  step,
  role,
  onBack,
}: {
  step: SignupStep;
  role: AccountRole;
  onBack?: () => void;
}) {
  const order: SignupStep[] =
    role === 'admin' ? ['role', 'team', 'account'] : ['role', 'account'];
  const index = Math.max(0, order.indexOf(step));
  return (
    <div className="flex items-center justify-between mb-6 min-h-[24px]">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-slate-500">
          Step {index + 1} of {order.length}
        </span>
        <div className="flex gap-1" aria-hidden="true">
          {order.map((s, i) => (
            <span
              key={s}
              className={`h-1.5 rounded-full transition-all ${
                i <= index ? 'w-5 bg-slate-900' : 'w-1.5 bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function RoleCard({
  icon,
  title,
  description,
  onClick,
  selected,
  dark,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  selected?: boolean;
  dark?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`w-full p-4 rounded-xl border text-left flex items-start gap-3.5 cursor-pointer spring-btn transition-colors ${
        selected
          ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-900/10'
          : 'border-slate-300 bg-white hover:border-slate-900 hover:bg-slate-50'
      }`}
    >
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
          dark
            ? 'bg-slate-900 text-white'
            : 'bg-slate-100 border border-slate-200 text-slate-900'
        }`}
      >
        {icon}
      </div>
      <div>
        <div className="font-display text-sm font-bold text-slate-900">
          {title}
        </div>
        <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">
          {description}
        </div>
      </div>
    </button>
  );
}

function PasswordField({
  id,
  value,
  onChange,
  show,
  onToggle,
  autoComplete,
  hint,
  minLength,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  autoComplete: string;
  hint?: string;
  minLength?: number;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className={labelClass}>
          Password
        </label>
        {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
      </div>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} pr-11`}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-900 cursor-pointer"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

function ErrorText({message}: {message: string}) {
  if (!message) return null;
  return (
    <p className="text-xs font-medium text-rose-600" role="alert">
      {message}
    </p>
  );
}

function Divider() {
  return (
    <div className="relative my-5">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-slate-200" />
      </div>
      <div className="relative flex justify-center text-xs">
        <span className="bg-white px-2.5 text-slate-400 font-medium">
          or with email
        </span>
      </div>
    </div>
  );
}

function SwitchPrompt({
  text,
  action,
  onClick,
}: {
  text: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <p className="mt-6 pt-5 border-t border-slate-200 text-center text-sm text-slate-500">
      {text}{' '}
      <button
        type="button"
        onClick={onClick}
        className="font-semibold text-slate-900 hover:underline cursor-pointer"
      >
        {action}
      </button>
    </p>
  );
}

function GoogleButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full min-h-[46px] px-4 py-2 bg-white hover:bg-slate-50 text-slate-900 rounded-xl border border-slate-300 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer spring-btn disabled:opacity-60"
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
