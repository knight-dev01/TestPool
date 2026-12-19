import {ArrowLeft, ArrowRight, CheckCircle2} from 'lucide-react';
import {useState, type ReactNode} from 'react';
import {formatCurrency, getCampaignTotalDays, isMoneyUndecided} from '../lib/calculate.ts';
import {DEFAULT_POINTS_CONFIG} from '../lib/seed.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type Campaign,
  type CampaignJoinPreview,
} from '../types/testpool.ts';
import {BugHuntArt, CelebrateArt, TeamPoolArt, WaitingArt} from './Illustrations.tsx';

interface Slide {
  key: string;
  tint: string;
  kicker: string;
  title: string;
  body: ReactNode;
  art: (cls: string) => ReactNode;
}

/** The campaign rules as swipeable cards. */
export function RulesCarousel({
  campaign,
  finishLabel,
  onFinish,
}: {
  campaign?: Campaign | CampaignJoinPreview;
  finishLabel?: string;
  onFinish?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const c = campaign;
  const currency = c?.currency ?? '₦';
  const fmt = (n: number) => formatCurrency(Math.round(n), currency);
  const pool = c?.totalPool ?? 0;
  const days = c ? getCampaignTotalDays(c.startDate, c.endDate) : 7;
  const maxUsers = c?.maxUsers ?? MAX_CAMPAIGN_USERS;
  const minUsers = c?.minUsers ?? MIN_CAMPAIGN_USERS;
  const daily = c?.dailyRate ?? 0;
  const cap = Math.min(c?.maxParticipation || daily * days, daily * days);
  const shared = Boolean(c && c.allowanceMode === 'shared' && (c.dailyPot ?? 0) > 0);
  const dailyPot = c?.dailyPot ?? 0;
  const allowanceTotal = shared ? dailyPot * days : cap * maxUsers;
  const bonusMin = Math.max(0, pool - allowanceTotal);
  const p = c?.pointsConfig ?? DEFAULT_POINTS_CONFIG;
  const perDay = Math.max(1, c?.minLogsPerDay ?? 1);
  const bugs = c?.minBugsToQualify ?? 0;
  const improvements = c?.minImprovementsToQualify ?? 0;
  const minDays = c?.minDaysToQualify ?? days;
  const undecided = c ? isMoneyUndecided(c) && !('isLocked' in c && c.isLocked) : false;
  const passEvidenceOptional = c?.requireEvidenceForPass === false;

  const slides: Slide[] = [
    {
      key: 'pool',
      art: (cls) => <TeamPoolArt className={cls} />,
      tint: 'from-emerald-50 to-teal-50 border-emerald-200',
      kicker: 'The pool',
      title: !c
        ? 'One prize pool for the team'
        : undecided
          ? 'Money not decided yet'
          : `${fmt(pool)} for the team`,
      body: (
        <>
          {undecided ? (
            <p>
              Your admin hasn&apos;t set the money yet. Earn points for every test you
              log — they decide your share when the amounts are set.
            </p>
          ) : (
            <p>
              Part of it pays you for showing up each day. The rest is a bonus pot for the best work.
            </p>
          )}
          {c && !undecided && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              <Tile label="Daily pot, all days" value={`up to ${fmt(allowanceTotal)}`} />
              <Tile label="Bonus pot" value={`${fmt(bonusMin)}+`} />
            </div>
          )}
          <p className="text-[11px] text-slate-500 mt-3">
            No money moves inside TestPool. Your admin pays you directly.
          </p>
        </>
      ),
    },
    {
      key: 'daily',
      art: (cls) => <WaitingArt className={cls} />,
      tint: 'from-sky-50 to-cyan-50 border-sky-200',
      kicker: 'Show up',
      title: !c
        ? 'Get paid for every day you log'
        : undecided
          ? 'Show up every day'
          : shared
            ? `A ${fmt(dailyPot)} pot every day`
            : `${fmt(daily)} for every day you log`,
      body: (
        <>
          {undecided ? (
            <p>
              Log at least one test{passEvidenceOptional ? '' : ' with evidence'} before midnight to keep your streak
              and earn points. The daily money amounts aren&apos;t set yet — your points
              decide your share when they are.
            </p>
          ) : !c ? (
            <p>
              Log at least one test{passEvidenceOptional ? '' : ' with evidence'} before midnight to earn your share of that day&apos;s pot. Your admin
              sets the amounts; you&apos;ll see them in your campaign&apos;s rules.
            </p>
          ) : shared ? (
            <p>
              Log at least one test{passEvidenceOptional ? '' : ' with evidence'} before midnight and you share that day&apos;s pot equally
              with everyone else who logged. Fewer people logging means a bigger slice:{' '}
              <strong>{fmt(dailyPot / Math.max(1, maxUsers))}</strong> if all {maxUsers} log,{' '}
              <strong>{fmt(dailyPot)}</strong> if only you do. Log all {days} days for a{' '}
              <strong>+{c?.streakBonus ?? 0} pts</strong> full-run bonus.
            </p>
          ) : (
            <p>
              Log at least one test{passEvidenceOptional ? '' : ' with evidence'} before midnight. Do all {days} days for{' '}
              <strong>{fmt(cap)}</strong> plus a <strong>+{c?.streakBonus ?? 0} pts</strong> full-run bonus.
            </p>
          )}
          {c && (
            <p className="text-[11px] text-slate-500 mt-3">
              Logging is open {c.startDate} to {c.endDate}. No future dates.
            </p>
          )}
        </>
      ),
    },
    {
      key: 'bonus',
      art: (cls) => <CelebrateArt className={cls} />,
      tint: 'from-amber-50 to-orange-50 border-amber-200',
      kicker: 'Unlock the bonus',
      title: 'To share the bonus pot',
      body: (
        <>
          <ul className="space-y-2">
            <Check>
              Log on <strong>{minDays} days</strong>
              {perDay > 1 ? `, ${perDay}+ tests each day` : ''}
            </Check>
            {bugs > 0 && (
              <Check>
                Find <strong>{bugs} real bugs</strong> (failed tests, not duplicates)
              </Check>
            )}
            {improvements > 0 && (
              <Check>
                Get <strong>{improvements} improvement{improvements === 1 ? '' : 's'}</strong> accepted by the admin.
                Small suggestions don&apos;t count.
              </Check>
            )}
          </ul>
          <p className="text-[11px] text-slate-500 mt-3">
            Everyone who reaches these targets shares the bonus pot by points.
          </p>
        </>
      ),
    },
    {
      key: 'points',
      art: (cls) => <BugHuntArt className={cls} />,
      tint: 'from-violet-50 to-fuchsia-50 border-violet-200',
      kicker: undecided ? 'The objective' : 'Points',
      title: undecided ? "Earn points. That's the game." : 'Bigger finds, bigger share',
      body: (
        <>
          {undecided && (
            <p className="mb-3">
              Money isn&apos;t set yet, so <strong>points are the objective</strong>.
              Every test you log earns points like these — stack them up, climb tiers,
              and when the admin sets the money, your points decide your share.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
          <Pts label="Critical bug" full={p.criticalFull} dup={p.criticalDup} tone="text-rose-700" />
          <Pts label="Major bug" full={p.majorFull} dup={p.majorDup} tone="text-amber-700" />
          <Pts label="Minor bug" full={p.minorFull} dup={p.minorDup} tone="text-slate-800" />
          <Pts label="Improvement" full={p.improvementFull} dup={p.improvementDup} tone="text-sky-700" />
          <Pts label="Pass" full={p.pass} tone="text-emerald-700" />
          <div className="text-[11px] text-slate-500 self-center px-1">Duplicates get half points.</div>
          </div>
        </>
      ),
    },
    {
      key: 'fair',
      art: (cls) => <BugHuntArt className={cls} />,
      tint: 'from-slate-50 to-emerald-50 border-slate-200',
      kicker: 'Play fair',
      title: passEvidenceOptional ? 'Proof for bugs, Passes can skip it' : 'Proof on every log',
      body: (
        <ul className="space-y-2">
          <Check>
            {passEvidenceOptional
              ? 'Attach evidence to Fail/Bug logs and say what it shows. Pass logs may skip it in this campaign.'
              : 'Attach evidence and say what it shows.'}
          </Check>
          <Check>Fill in the steps, expected and actual result.</Check>
          <Check>The first report wins; a repeat counts as a duplicate.</Check>
          <Check>
            {minUsers}–{maxUsers} testers per campaign.
          </Check>
        </ul>
      ),
    },
  ];

  // While money is undecided, points lead: objective first, pool last.
  const orderedSlides = undecided
    ? ['points', 'daily', 'bonus', 'pool', 'fair']
        .map((k) => slides.find((s) => s.key === k))
        .filter((s): s is Slide => Boolean(s))
    : slides;

  // One card at a time (no horizontal scroll track): Next/Prev swap the
  // slide in place, so the page never needs scrolling between slides.
  const go = (i: number) => {
    setIndex(Math.max(0, Math.min(orderedSlides.length - 1, i)));
  };
  const last = index >= orderedSlides.length - 1;
  const slide = orderedSlides[Math.min(index, orderedSlides.length - 1)];

  return (
    <div
      className="outline-none"
      tabIndex={0}
      aria-roledescription="carousel"
      aria-label="Campaign rules"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(index + 1);
        if (e.key === 'ArrowLeft') go(index - 1);
      }}
    >
      {slide && (
        <section
          key={slide.key}
          aria-roledescription="slide"
          aria-label={`${Math.min(index, orderedSlides.length - 1) + 1} of ${orderedSlides.length}: ${slide.kicker}`}
          className="spring-enter"
        >
          <div
            className={`h-[440px] sm:h-[400px] flex flex-col rounded-2xl border bg-gradient-to-br ${slide.tint} p-5 sm:p-6`}
          >
            <div className="flex justify-center mb-2 shrink-0">{slide.art('h-16 sm:h-20 w-auto')}</div>
            <div className="mb-3 shrink-0">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  {Math.min(index, orderedSlides.length - 1) + 1}/{orderedSlides.length} · {slide.kicker}
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight mt-1">
                  {slide.title}
                </h3>
              </div>
            </div>
            <div className="text-sm text-slate-700 leading-relaxed min-h-0 flex-1 overflow-y-auto pr-1">
              {slide.body}
            </div>
          </div>
        </section>
      )}

      <div className="flex items-center justify-between gap-3 mt-4">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label="Previous"
          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 bg-white text-slate-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-30 spring-btn"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-1.5" role="tablist">
          {orderedSlides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Go to ${s.kicker}`}
              onClick={() => go(i)}
              className={`h-2.5 rounded-full transition-all cursor-pointer ${
                i === index ? 'w-6 bg-emerald-600' : 'w-2.5 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
        {last && onFinish ? (
          <button
            type="button"
            onClick={onFinish}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer spring-btn"
          >
            <CheckCircle2 className="w-4 h-4" />
            {finishLabel || 'Got it'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={last}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-30 spring-btn"
          >
            Next
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function Tile({label, value}: {label: string; value: string}) {
  return (
    <div className="bg-white/80 border border-white rounded-xl p-2.5">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="font-mono-num text-base font-extrabold text-slate-900">{value}</div>
    </div>
  );
}

function Check({children}: {children: ReactNode}) {
  return (
    <li className="flex items-start gap-2">
      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      <span>{children}</span>
    </li>
  );
}

function Pts({label, full, dup, tone}: {label: string; full: number; dup?: number; tone: string}) {
  return (
    <div className="bg-white/80 border border-white rounded-xl p-2.5">
      <div className={`text-xs font-bold ${tone}`}>{label}</div>
      <div className="font-mono-num text-lg font-extrabold text-slate-900">
        {full} <span className="text-xs font-bold text-slate-500">pts</span>
      </div>
      {dup !== undefined && <div className="text-[10px] text-slate-500">duplicate {dup}</div>}
    </div>
  );
}
