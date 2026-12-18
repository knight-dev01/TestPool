import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck2,
  ClipboardCheck,
  Flame,
  Lock,
  MessageCircle,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import {WorkpoolLogo, WorkpoolWave} from '../../components/work/WorkpoolBrand.tsx';
import {WORKPOOL_VERSION} from '../../lib/versioning.ts';
import {isWorkpoolReturnPath, legacyWorkpoolPath, wp} from '../../lib/workpoolLinks.ts';

interface Props {
  onNavigate: (path: string) => void;
  signedIn: boolean;
  /** Board to return to after sign-in (when arriving from a board deep link). */
  returnTo?: string;
}

function validWorkPath(v: string | null | undefined): string | undefined {
  const mapped = v ? (legacyWorkpoolPath(v) ?? v) : v;
  return isWorkpoolReturnPath(mapped) ? mapped : undefined;
}

/** /workpool — Workpool's own public page (narrative + entry), separate from QA Testing. */
export function WorkpoolLandingPage({onNavigate, signedIn, returnTo}: Props) {
  const intended =
    validWorkPath(returnTo) ||
    validWorkPath(new URLSearchParams(window.location.search).get('returnTo')) ||
    wp.boards;
  // Signed in: straight to the board. Signed out: into Workpool sign-in,
  // remembering the board to land on afterwards.
  const goSignIn = (mode?: 'signup') => {
    if (signedIn) {
      onNavigate(intended);
      return;
    }
    sessionStorage.setItem('tp-after-signin', intended);
    onNavigate(mode === 'signup' ? `${wp.signin}?mode=signup` : wp.signin);
  };
  const openApp = () => goSignIn();
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() =>
              onNavigate(
                intended === wp.boards
                  ? wp.home
                  : `${wp.home}?returnTo=${encodeURIComponent(intended)}`,
              )
            }
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight cursor-pointer"
            title="Workpool home"
          >
            <WorkpoolLogo size="md" />
            <span>
              Workpool <span className="font-mono-num text-[11px] font-semibold text-slate-400">{WORKPOOL_VERSION}</span>
            </span>
          </button>
          <nav className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              TestPool website
            </button>
            <button
              type="button"
              onClick={openApp}
              className="min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn"
            >
              {signedIn ? 'Open Workpool' : 'Sign in'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-14">
        {!signedIn && /[?&]tab=review\b/.test(intended) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="text-sm font-semibold text-emerald-900">
              You were sent a link to review work on a Workpool board. Sign in and it opens on the Review tab.
            </p>
            <button
              type="button"
              onClick={() => goSignIn()}
              className="min-h-[40px] rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 cursor-pointer"
            >
              Sign in to review
            </button>
          </div>
        )}
        <section className="grid lg:grid-cols-2 gap-8 items-center">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-700">
              Workpool · earn points for work done
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold leading-tight mt-2">
              Earn points for the work you do.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 mt-3 leading-relaxed">
              Every task you finish and log earns points once your admin approves it. Points add up
              through the week or month, the leaderboard shows who&apos;s putting in the work, and
              the totals lock at period end so your company can reward it fairly.
            </p>
            <div className="flex flex-wrap gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => goSignIn('signup')}
                className="min-h-[48px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer spring-btn"
              >
                {signedIn ? 'Open Workpool' : 'Create free account'}
                <ArrowRight className="w-4 h-4" />
              </button>
              {!signedIn && (
                <button
                  type="button"
                  onClick={() => goSignIn()}
                  className="min-h-[48px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl cursor-pointer spring-btn"
                >
                  Sign in
                </button>
              )}
            </div>
            <ul className="mt-6 space-y-1.5 text-sm text-slate-600">
              {['Do the work, log it', 'Approved work earns points', 'Monthly totals, ready to reward'].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 flex-none text-emerald-600" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <img
            src="/work-board.png"
            alt="A Workpool board with today's tasks and points"
            className="block w-full max-w-[220px] mx-auto h-auto rounded-2xl border border-slate-200 shadow-lg"
          />
        </section>

        <section>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold">How it works</h2>
          <div className="grid sm:grid-cols-3 gap-4 mt-5">
            {[
              {
                n: '1',
                title: 'Create a board',
                body: 'Pick a template (daily operations, deep work, on-call…), set the period — a week, a month, a sprint — and invite the team with one link.',
              },
              {
                n: '2',
                title: 'Log finished work',
                body: 'Everyone sees today’s tasks, logs what they finished (with a file or link as proof where needed), and earns points when it’s approved.',
              },
              {
                n: '3',
                title: 'Review & close the period',
                body: 'Admins approve or send back with a response. At period end, standings lock — a clean, fair record for bonuses or recognition.',
              },
            ].map((s) => (
              <article key={s.n} className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
                <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-display font-extrabold flex items-center justify-center">
                  {s.n}
                </div>
                <h3 className="font-display text-lg font-bold mt-3">{s.title}</h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">{s.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="grid lg:grid-cols-2 gap-8 items-center">
          <img
            src="/work-review.png"
            alt="Admin reviewing logged work for approval"
            className="block w-full max-w-[200px] mx-auto h-auto rounded-2xl border border-slate-200 shadow-lg order-2 lg:order-1"
          />
          <div className="order-1 lg:order-2">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold">Points only for work that’s really done</h2>
            <p className="text-slate-600 mt-3 leading-relaxed">
              Added work is Ongoing until its owner submits it for review. Admins finalize
              it — points land instantly — or send
              it back with a response the person can reply to. Streaks reward consistency,
              leaderboards show the period picture, and WhatsApp follow-ups nudge anyone quiet.
            </p>
            <div className="grid grid-cols-2 gap-3 mt-5 text-sm">
              {[
                {icon: <ClipboardCheck className="w-5 h-5 text-emerald-700" />, t: 'Templates for any team'},
                {icon: <Trophy className="w-5 h-5 text-amber-600" />, t: 'Points & leaderboards'},
                {icon: <Flame className="w-5 h-5 text-orange-600" />, t: 'Streaks that motivate'},
                {icon: <CalendarCheck2 className="w-5 h-5 text-sky-700" />, t: 'Locked period totals'},
                {icon: <MessageCircle className="w-5 h-5 text-teal-700" />, t: 'WhatsApp follow-up'},
                {icon: <Lock className="w-5 h-5 text-slate-600" />, t: 'Private to your company'},
              ].map((f) => (
                <div key={f.t} className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl px-3.5 py-3 font-semibold text-slate-800">
                  {f.icon}
                  {f.t}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden rounded-3xl bg-emerald-800 text-white p-8 sm:p-10 text-center">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold">Start earning points for work done</h2>
          <p className="text-emerald-100 mt-2 max-w-xl mx-auto">
            Free for your team. Create a board, share the invite link, and see today’s work
            scored fairly by tonight.
          </p>
          <button
            type="button"
            onClick={() => goSignIn('signup')}
            className="mt-5 min-h-[48px] px-6 py-2.5 bg-white text-emerald-900 hover:bg-emerald-50 text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer spring-btn"
          >
            {signedIn ? 'Open Workpool' : 'Create free account'}
            <ArrowRight className="w-4 h-4" />
          </button>
          <WorkpoolWave className="absolute inset-x-0 bottom-0 opacity-40" />
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Workpool {WORKPOOL_VERSION} · part of the TestPool family
          </span>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-semibold text-slate-700 hover:underline cursor-pointer"
          >
            QA Testing campaigns →
          </button>
        </div>
      </footer>
    </div>
  );
}
