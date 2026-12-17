import {ArrowRight, Check} from 'lucide-react';
import {WorkpoolMark} from '../components/work/WorkpoolBrand.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {
  BugHuntArt,
  ProblemArt,
  RewardsArt,
  ReviewArt,
  TeamPoolArt,
  WorkLogArt,
} from '../components/Illustrations.tsx';

interface SitePageProps {
  onNavigate: (path: string) => void;
}

const STEPS = [
  {
    art: WorkLogArt,
    title: 'Assign the work',
    body: 'Give people tasks, once or every day. Everyone sees exactly what’s theirs.',
  },
  {
    art: ReviewArt,
    title: 'They log it, you approve',
    body: 'Done? One tap from their phone, with proof. You approve in a swipe.',
  },
  {
    art: RewardsArt,
    title: 'Points add up',
    body: 'Approved work earns points. At month end, the totals are locked and ready to reward.',
  },
];

export function SitePage({onNavigate}: SitePageProps) {
  const go = (path: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    onNavigate(path);
  };

  const startBtn =
    'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 text-base font-bold text-white hover:bg-slate-800 spring-btn';
  const ghostBtn =
    'inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-base font-bold text-slate-800 hover:border-slate-300';

  return (
    <div className="min-h-screen overflow-x-hidden bg-white text-slate-900">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <span className="flex items-center gap-2 text-lg font-black">
            <BrandLogo size="sm" /> TestPool
          </span>
          <a href="/signin" onClick={go('/signin')} className="text-sm font-bold text-slate-700 hover:text-slate-900">
            Sign in
          </a>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid grid-cols-1 max-w-5xl items-center gap-8 px-4 pb-12 pt-10 md:grid-cols-2 md:pt-16">
          <div className="min-w-0">
            <h1 className="text-[2.1rem] font-black leading-[1.1] tracking-tight md:text-5xl">
              See the work.
              <br />
              <span className="text-emerald-600">Reward it fairly.</span>
            </h1>
            <p className="mt-4 max-w-md text-lg text-slate-600">
              Assign tasks, your team logs them, you approve. Points add up to a month-end
              total you can reward.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a href="/signin?start=1" onClick={go('/signin?start=1')} className={startBtn}>
                Start free <ArrowRight className="h-5 w-5" />
              </a>
              <a href="/signin" onClick={go('/signin')} className={ghostBtn}>
                Sign in
              </a>
            </div>
          </div>
          <TeamPoolArt eager className="w-full h-auto" title="A team working together" />
        </section>

        {/* Problem */}
        <section className="bg-slate-50 py-14">
          <div className="mx-auto grid grid-cols-1 max-w-5xl items-center gap-8 px-4 md:grid-cols-2">
            <ProblemArt className="order-2 w-full h-auto md:order-1" />
            <div className="order-1 md:order-2">
              <p className="text-sm font-bold uppercase tracking-wider text-rose-500">The problem</p>
              <h2 className="mt-2 text-3xl font-black leading-tight">
                Good work gets lost in chats and spreadsheets.
              </h2>
              <ul className="mt-5 space-y-3 text-slate-700">
                {[
                  'Nobody can see who actually did what.',
                  'Bonuses feel random, so the best people stop trying.',
                  'Chasing updates eats the manager’s week.',
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-2 h-2 w-2 flex-none rounded-full bg-rose-400" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Solution */}
        <section className="py-14">
          <div className="mx-auto max-w-5xl px-4">
            <div className="max-w-xl">
              <p className="text-sm font-bold uppercase tracking-wider text-emerald-600">The fix</p>
              <h2 className="mt-2 text-3xl font-black leading-tight">
                Every finished task becomes points. Every point is earned.
              </h2>
            </div>
            <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              {STEPS.map(({art: Art, title, body}, i) => (
                <li
                  key={title}
                 
                  className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                >
                  <Art className="mx-auto h-36 w-auto" />
                  <p className="mt-4 text-sm font-black text-emerald-600">Step {i + 1}</p>
                  <h3 className="mt-1 text-xl font-black">{title}</h3>
                  <p className="mt-2 text-slate-600">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Two products, one company account */}
        <section className="bg-slate-50 py-14">
          <div className="mx-auto max-w-5xl px-4">
            <h2 className="text-3xl font-black leading-tight">
              One company account. Two ways to use it.
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              <article className="rounded-2xl bg-white p-6 shadow-sm">
                <WorkLogArt className="h-32 w-auto" />
                <div className="mt-4 flex items-center gap-2">
                  <WorkpoolMark className="h-7 w-7" />
                  <h3 className="text-xl font-black">Workpool</h3>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                    New
                  </span>
                </div>
                <p className="mt-2 text-slate-600">
                  Earn points for work done. Any team logs the tasks it finishes, admins approve them, and
                  points add up to monthly totals you can reward.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  {['Do the work, log it', 'Approved work earns points', 'Monthly totals, ready to reward'].map((t) => (
                    <li key={t} className="flex items-center gap-2">
                      <Check className="h-4 w-4 flex-none text-emerald-600" /> {t}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onMouseEnter={() => {
                    void import('./work/WorkpoolLandingPage.tsx').catch(() => {});
                  }}
                  onFocus={() => {
                    void import('./work/WorkpoolLandingPage.tsx').catch(() => {});
                  }}
                  onClick={() => onNavigate('/workpool')}
                  className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Open Workpool <ArrowRight className="h-4 w-4" />
                </button>
              </article>
              <article className="rounded-2xl bg-white p-6 shadow-sm">
                <BugHuntArt className="h-32 w-auto" />
                <h3 className="mt-4 text-xl font-black">QA Testing</h3>
                <p className="mt-2 text-slate-600">
                  Run test sprints with your testers. Split the prize pool by what each person
                  actually found.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  {['Evidence saved to your Drive', 'Points by bug severity', 'Fair payout, worked out for you'].map((t) => (
                    <li key={t} className="flex items-center gap-2">
                      <Check className="h-4 w-4 flex-none text-emerald-600" /> {t}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => onNavigate('/signin')}
                  className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  Open QA Testing <ArrowRight className="h-4 w-4" />
                </button>
              </article>
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="py-16">
          <div className="mx-auto max-w-xl px-4 text-center">
            <h2 className="text-3xl font-black leading-tight">Make the work visible this month.</h2>
            <p className="mt-3 text-slate-600">Set up in minutes. Works on any phone.</p>
            <a href="/signin?start=1" onClick={go('/signin?start=1')} className={`${startBtn} mt-6`}>
              Start free <ArrowRight className="h-5 w-5" />
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 py-8 text-sm text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 md:flex-row md:items-center md:justify-between">
          <div className="flex gap-4">
            <a href="/terms" className="hover:text-slate-800">Terms</a>
            <a href="/privacy" className="hover:text-slate-800">Privacy</a>
          </div>
          <p className="text-xs">
            Illustrations:{' '}
            <a href="https://www.humaaans.com/" target="_blank" rel="noreferrer" className="underline">
              Humaaans
            </a>{' '}
            by Pablo Stanley,{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline">
              CC BY 4.0
            </a>
            , recoloured.
          </p>
        </div>
      </footer>
    </div>
  );
}
