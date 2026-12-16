import {Pause, Play, RotateCcw} from 'lucide-react';
import {REVIEW_LABEL, buildActivity, dayHeading, groupByDay, localDay} from '../lib/activity.ts';
import {campaignTimerApi} from '../lib/api.ts';
import {Avatar} from './Avatar.tsx';
import {PoolArt} from './PoolArt.tsx';
import {WaitingArt} from './Illustrations.tsx';
import {useEffect, useState, type ReactNode} from 'react';
import {getCachedCampaign, saveCachedCampaign} from '../lib/storage.ts';
import {
  getActiveDays,
  getCampaignTotalDays,
  getLocalDateString,
  isAwaitingStart,
  isCampaignExpiredByClock,
} from '../lib/calculate.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {DuplicatePill, Meter, ResultPill, SeverityPill} from './Indicators.tsx';

/** Re-renders every `ms` milliseconds; returns the current time. */
export function useNow(ms = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function formatLeft(msLeft: number): string {
  if (msLeft <= 0) return '00:00:00';
  const s = Math.floor(msLeft / 1000);
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${d > 0 ? `${d}d ` : ''}${hh}:${mm}:${ss}`;
}

/** Live countdowns: to the end of today's logging window and of the campaign. */
export function LiveCountdowns({campaign}: {campaign: Campaign}) {
  const now = useNow(1000);
  if (campaign.pausedAt) {
    return (
      <div className="p-3.5 rounded-xl border bg-amber-50 border-amber-200">
        <div className="text-[11px] font-semibold text-amber-800">Paused</div>
        <div className="text-sm font-bold text-amber-950">
          The admin paused the clock. Days lost are added back when it resumes.
        </div>
      </div>
    );
  }
  if (isAwaitingStart(campaign)) {
    const days = getCampaignTotalDays(campaign.startDate, campaign.endDate);
    return (
      <div className="p-3.5 rounded-xl border bg-slate-50 border-slate-200">
        <div className="text-[11px] font-semibold text-slate-600">Not started</div>
        <div className="text-sm font-bold text-slate-900">
          The {days}-day timer starts when the admin clicks Start.
        </div>
      </div>
    );
  }
  const endOfToday = new Date(now);
  endOfToday.setHours(24, 0, 0, 0);
  const campaignEnd = new Date(`${campaign.endDate}T23:59:59`);
  const campaignStart = new Date(`${campaign.startDate}T00:00:00`);
  const notStarted = now < campaignStart;
  const ended = now > campaignEnd;
  const todayLeft = endOfToday.getTime() - now.getTime();
  const urgent = todayLeft < 3 * 3600 * 1000;

  return (
    <div className="grid grid-cols-2 gap-3">
      <div
        className={`p-3.5 rounded-xl border ${
          ended || notStarted
            ? 'bg-slate-50 border-slate-200'
            : urgent
              ? 'bg-amber-50 border-amber-200'
              : 'bg-emerald-50 border-emerald-200'
        }`}
      >
        <div className="text-[11px] font-semibold text-slate-600">
          Today closes in
        </div>
        <div
          className={`font-mono-num text-lg font-bold ${
            ended || notStarted
              ? 'text-slate-400'
              : urgent
                ? 'text-amber-700'
                : 'text-emerald-700'
          }`}
          aria-live="off"
        >
          {ended || notStarted ? '—' : formatLeft(todayLeft)}
        </div>
      </div>
      <div className="p-3.5 rounded-xl border bg-slate-50 border-slate-200">
        <div className="text-[11px] font-semibold text-slate-600">
          {notStarted ? 'Starts in' : ended ? 'Campaign' : 'Campaign ends in'}
        </div>
        <div className="font-mono-num text-lg font-bold text-slate-900">
          {notStarted
            ? formatLeft(campaignStart.getTime() - now.getTime())
            : ended
              ? 'Ended'
              : formatLeft(campaignEnd.getTime() - now.getTime())}
        </div>
      </div>
    </div>
  );
}

/** Admin "today" view: who logged, who hasn't, and a newest-first feed. */
export function AdminTodayPanel({
  campaign,
  summary,
  updatedAt,
}: {
  campaign: Campaign;
  summary: CampaignSummary;
  updatedAt: Date | null;
}) {
  const today = getLocalDateString();
  const seenKey = `testpool:feed-seen:${campaign.id}`;
  const [lastSeen] = useState(() => {
    try {
      return window.localStorage.getItem(seenKey) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    const latest = campaign.logs.reduce(
      (m, l) => (l.createdAt > m ? l.createdAt : m),
      '',
    );
    if (!latest) return;
    try {
      window.localStorage.setItem(seenKey, latest);
    } catch {
      // ignore
    }
  }, [campaign.logs, seenKey]);

  const testers = summary.standings;
  const loggedToday = testers.filter((s) => s.loggedToday);
  const missing = testers.filter((s) => !s.loggedToday);
  const logsToday = campaign.logs.filter((l) => l.date === today).length;
  const [feedVisible, setFeedVisible] = useState(20);
  const [showAll, setShowAll] = useState(false);
  // Everything that happened (logs and other changes), newest first, by day.
  const allActivity = buildActivity(campaign);
  // Logs (what testers added) by default; everything else on request.
  const activity = showAll ? allActivity : allActivity.filter((e) => e.kind === 'submission');
  const feed = activity.slice(0, feedVisible);
  const groups = groupByDay(feed);
  const newCount = lastSeen ? allActivity.filter((e) => e.kind === 'submission' && e.at > lastSeen).length : 0;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
          Today
          {newCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-bold">
              {newCount} new
            </span>
          )}
        </h2>
        {updatedAt && (
          <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Updated {updatedAt.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
          </span>
        )}
      </div>

      <LiveCountdowns campaign={campaign} />

      <div className="grid grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="text-[11px] font-semibold text-slate-600">Logs today</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900">
            {logsToday}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="text-[11px] font-semibold text-slate-600">
            Testers logged
          </div>
          <div className="font-mono-num text-2xl font-bold text-slate-900">
            {loggedToday.length}
            <span className="text-sm text-slate-400">/{testers.length}</span>
          </div>
          <Meter
            value={loggedToday.length}
            max={testers.length}
            label="Testers who logged today"
          />
        </div>
      </div>

      {testers.length > 0 && (
        <div>
          <div className="text-xs font-bold text-slate-900 mb-2">
            {missing.length === 0 ? 'Everyone has logged today' : "Haven't logged today"}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {missing.length === 0 ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                All {testers.length} ✓
              </span>
            ) : (
              missing.map((s) => (
                <span
                  key={s.tester.id}
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-amber-100 text-amber-900 ring-1 ring-amber-200 text-xs font-semibold"
                >
                  <Avatar seed={s.tester.avatarSeed} fallback={s.tester.userId || s.tester.id} size={20} className="!rounded-full" />
                  {s.tester.name}
                </span>
              ))
            )}
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900">Activity</div>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold" role="group" aria-label="What to show">
            {(
              [
                [false, 'Logs'],
                [true, 'Everything'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={showAll === v}
                onClick={() => {
                  setShowAll(v);
                  setFeedVisible(20);
                }}
                className={`rounded-md px-2.5 py-1 cursor-pointer ${showAll === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {feed.length === 0 ? (
          <div className="flex items-center gap-3 text-xs text-slate-500 py-2">
            <PoolArt scale={0.45} animated={false} />
            No logs yet. The first one makes a splash.
          </div>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <section key={g.day}>
                <h3 className="sticky top-14 z-[1] -mx-1 mb-1 flex items-center justify-between rounded-lg bg-slate-100/95 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-600 backdrop-blur sm:top-16">
                  <span>{dayHeading(g.day)}</span>
                  <span className="font-mono-num normal-case">
                    {(() => {
                      // The whole day, not just what's loaded so far.
                      const day = allActivity.filter((e) => localDay(e.at) === g.day);
                      const logs = day.filter((e) => e.kind === 'submission').length;
                      const updates = day.length - logs;
                      return `${logs} ${logs === 1 ? 'log' : 'logs'}${showAll && updates ? ` · ${updates} updates` : ''}`;
                    })()}
                  </span>
                </h3>
                <ol className="divide-y divide-slate-100">
                  {g.entries.map((e) => {
                    const isNew = lastSeen !== '' && e.at > lastSeen;
                    const time = new Date(e.at).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
                    const log = e.log;
                    return (
                      <li key={e.id} className="py-2.5 flex items-start gap-3">
                        <span className="font-mono-num text-[11px] text-slate-500 w-12 shrink-0 pt-0.5">{time}</span>
                        <div className="min-w-0 flex-1">
                          {log ? (
                            <>
                              <div className="text-sm text-slate-900">
                                {isNew && (
                                  <span className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1.5 align-middle" aria-label="New" />
                                )}
                                <strong>{log.testerName}</strong> added{' '}
                                <span className="font-mono-num text-slate-600">{log.testCaseId}</span>{' '}
                                <span className="text-slate-700">{log.testTitle || log.description}</span>
                              </div>
                              {log.actualOutput && (
                                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                                  <span className="font-semibold">Result:</span> {log.actualOutput}
                                </p>
                              )}
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <ResultPill result={log.testResult} />
                                <SeverityPill severity={log.severity} />
                                {log.isDuplicate && <DuplicatePill />}
                                {e.review && REVIEW_LABEL[e.review] && (
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${REVIEW_LABEL[e.review].cls}`}>
                                    {REVIEW_LABEL[e.review].label}
                                  </span>
                                )}
                                {e.testDay && e.testDay !== localDay(e.at) && (
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    for {new Date(`${e.testDay}T12:00:00`).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'})}
                                  </span>
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="text-sm text-slate-700">
                              {isNew && (
                                <span className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1.5 align-middle" aria-label="New" />
                              )}
                              {e.message}
                            </div>
                          )}
                        </div>
                        {e.driveUrl && (
                          <a
                            href={e.driveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-slate-900 underline shrink-0 py-1"
                          >
                            Proof
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
        {activity.length > feedVisible && (
          <button
            type="button"
            onClick={() => setFeedVisible((n) => n + 20)}
            className="mt-2 min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
          >
            Show more ({activity.length - feedVisible} more)
          </button>
        )}
      </div>
    </section>
  );
}

/** Admin: start a manual-start campaign (two taps, no browser dialog). */
export function StartCampaignCard({
  campaign,
  onStart,
}: {
  campaign: Campaign;
  onStart: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const days = getCampaignTotalDays(campaign.startDate, campaign.endDate);
  return (
    <div className="bg-white border-2 border-emerald-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <WaitingArt className="hidden sm:block w-24 h-auto shrink-0" />
      <div>
        <div className="font-display text-base font-bold text-slate-900">Ready to start?</div>
        <p className="text-xs sm:text-sm text-slate-600">
          Day 1 will be today; the campaign runs {days} day{days === 1 ? '' : 's'}. Testers can
          log once you start.
        </p>
        {error && <p className="text-xs font-semibold text-rose-600 mt-1">{error}</p>}
      </div>
      <div className="flex gap-2 shrink-0">
        {confirming && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(false)}
            className="min-h-[44px] px-4 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!confirming) {
              setConfirming(true);
              return;
            }
            setBusy(true);
            setError('');
            onStart()
              .catch((err: unknown) =>
                setError(err instanceof Error ? err.message : 'Could not start'),
              )
              .finally(() => {
                setBusy(false);
                setConfirming(false);
              });
          }}
          className="min-h-[44px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl cursor-pointer spring-btn disabled:opacity-50"
        >
          {busy ? 'Starting…' : confirming ? `Yes, start now` : 'Start campaign'}
        </button>
      </div>
    </div>
  );
}

/**
 * Slim always-visible clock under the header on campaign pages. Reads the
 * cached campaign (refreshed every 15s) and ticks every second.
 */
export function CampaignClockStrip({campaignId}: {campaignId: string}) {
  const now = useNow(1000);
  const [campaign, setCampaign] = useState<Campaign | null>(() => getCachedCampaign(campaignId));
  useEffect(() => {
    setCampaign(getCachedCampaign(campaignId));
    const refresh = () => setCampaign(getCachedCampaign(campaignId));
    const t = window.setInterval(refresh, 15000);
    window.addEventListener('tp-campaign-updated', refresh);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('tp-campaign-updated', refresh);
    };
  }, [campaignId]);
  if (!campaign) return null;

  const totalDays = getCampaignTotalDays(campaign.startDate, campaign.endDate);
  const start = new Date(`${campaign.startDate}T00:00:00`);
  const end = new Date(`${campaign.endDate}T23:59:59`);
  const endOfToday = new Date(now);
  endOfToday.setHours(24, 0, 0, 0);
  const todayLeft = endOfToday.getTime() - now.getTime();

  let tone = 'bg-emerald-50 text-emerald-900 border-emerald-100';
  let content: ReactNode;
  if (campaign.pausedAt) {
    tone = 'bg-amber-50 text-amber-900 border-amber-100';
    content = <span className="font-bold">Paused by the admin · logging resumes when the clock restarts</span>;
  } else if (isAwaitingStart(campaign)) {
    tone = 'bg-slate-50 text-slate-700 border-slate-200';
    content = <span>Waiting for the admin to start · {totalDays}-day timer</span>;
  } else if (campaign.isLocked || now > end) {
    tone = 'bg-slate-50 text-slate-600 border-slate-200';
    content = <span>Campaign ended</span>;
  } else if (now < start) {
    tone = 'bg-sky-50 text-sky-900 border-sky-100';
    content = (
      <span>
        Starts in <Clock ms={start.getTime() - now.getTime()} />
      </span>
    );
  } else {
    const day = Math.min(totalDays, Math.floor((now.getTime() - start.getTime()) / 86400000) + 1);
    if (todayLeft < 3 * 3600 * 1000) tone = 'bg-amber-50 text-amber-900 border-amber-100';
    content = (
      <>
        <span className="font-bold">
          Day {day}/{totalDays}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Today closes in <Clock ms={todayLeft} />
        </span>
        <span aria-hidden="true" className="hidden sm:inline">
          ·
        </span>
        <span className="hidden sm:inline">
          Ends in <Clock ms={end.getTime() - now.getTime()} />
        </span>
      </>
    );
  }
  return (
    <div className={`border-t ${tone}`}>
      <div
        className="max-w-6xl mx-auto px-4 sm:px-6 h-8 flex items-center justify-center gap-2 text-xs font-semibold whitespace-nowrap overflow-hidden"
        aria-live="off"
      >
        <span className="tp-live-dot" aria-hidden="true" />
        {content}
      </div>
    </div>
  );
}

function Clock({ms}: {ms: number}) {
  return <span className="font-mono-num font-extrabold">{formatLeft(ms)}</span>;
}

/**
 * Admin controls for the clock: pause / resume, and restart from today
 * (wipes logs; typed confirmation). Ending the campaign stays the Lock button.
 */
export function CampaignTimerCard({
  campaign,
  onUpdated,
}: {
  campaign: Campaign;
  onUpdated: (c: Campaign) => void;
}) {
  const [busy, setBusy] = useState<'' | 'pause' | 'resume' | 'restart'>('');
  const [error, setError] = useState('');
  const [restarting, setRestarting] = useState(false);
  const [typed, setTyped] = useState('');
  const paused = Boolean(campaign.pausedAt);
  const ended = !paused && (campaign.isLocked || isCampaignExpiredByClock(campaign));
  const awaiting = isAwaitingStart(campaign);
  const days = getActiveDays(campaign);
  const lostDays = campaign.pausedDates?.length ?? 0;

  async function run(action: 'pause' | 'resume' | 'restart') {
    setBusy(action);
    setError('');
    try {
      const updated = await campaignTimerApi(campaign.id, action, action === 'restart' ? typed : undefined);
      saveCachedCampaign(updated);
      onUpdated(updated);
      setRestarting(false);
      setTyped('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy('');
    }
  }

  const btn =
    'min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 spring-btn';

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${paused ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="font-display text-base font-bold text-slate-900">
            {paused ? 'Campaign paused' : 'Campaign timer'}
          </div>
          <p className="text-xs sm:text-sm text-slate-600">
            {paused
              ? `Paused since ${new Date(campaign.pausedAt!).toLocaleString()}. Testers can't log. Full days lost are added to the end when you resume.`
              : awaiting
                ? 'Not started yet.'
                : ended
                  ? `Ended ${campaign.endDate}. Restart to run it again from today.`
                  : `Running ${campaign.startDate} to ${campaign.endDate} (${days} day${days === 1 ? '' : 's'}${lostDays ? `, ${lostDays} paused day${lostDays === 1 ? '' : 's'} added` : ''}).`}
          </p>
          {error && <p className="text-xs font-semibold text-rose-600 mt-1">{error}</p>}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {paused ? (
            <button type="button" disabled={busy !== ''} onClick={() => void run('resume')} className={`${btn} bg-emerald-700 hover:bg-emerald-800 text-white`}>
              <Play className="w-4 h-4" />
              {busy === 'resume' ? 'Resuming…' : 'Resume'}
            </button>
          ) : (
            !awaiting &&
            !ended && (
              <button type="button" disabled={busy !== ''} onClick={() => void run('pause')} className={`${btn} bg-white border border-slate-300 text-slate-800 hover:bg-slate-50`}>
                <Pause className="w-4 h-4" />
                {busy === 'pause' ? 'Pausing…' : 'Pause'}
              </button>
            )
          )}
          {!awaiting && (
            <button
              type="button"
              disabled={busy !== ''}
              onClick={() => {
                setRestarting(!restarting);
                setTyped('');
                setError('');
              }}
              className={`${btn} bg-white border border-rose-200 text-rose-700 hover:bg-rose-50`}
            >
              <RotateCcw className="w-4 h-4" />
              Restart
            </button>
          )}
        </div>
      </div>
      {restarting && (
        <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
          <p className="text-xs sm:text-sm text-rose-900">
            <strong>Restart from today?</strong> Day 1 becomes today and it runs {days} day{days === 1 ? '' : 's'}.
            All <strong>{campaign.logs.length} logs, points and payout edits are deleted</strong> and can&apos;t be
            brought back. Testers stay joined. Evidence files stay in Google Drive.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Type RESTART to confirm"
              aria-label="Type RESTART to confirm"
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-rose-300 bg-white text-sm font-mono-num"
            />
            <button
              type="button"
              disabled={typed !== 'RESTART' || busy !== ''}
              onClick={() => void run('restart')}
              className={`${btn} bg-rose-600 hover:bg-rose-700 text-white justify-center`}
            >
              {busy === 'restart' ? 'Restarting…' : 'Restart campaign'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
