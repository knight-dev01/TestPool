import {Avatar} from './Avatar.tsx';
import {PoolArt} from './PoolArt.tsx';
import {WaitingArt} from './Illustrations.tsx';
import {useEffect, useState, type ReactNode} from 'react';
import {getCachedCampaign} from '../lib/storage.ts';
import {getCampaignTotalDays, getLocalDateString, isAwaitingStart} from '../lib/calculate.ts';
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
  const feed = [...campaign.logs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20);
  const newCount = lastSeen
    ? campaign.logs.filter((l) => l.createdAt > lastSeen).length
    : 0;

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
        <div className="text-xs font-bold text-slate-900 mb-2">Activity</div>
        {feed.length === 0 ? (
          <div className="flex items-center gap-3 text-xs text-slate-500 py-2">
            <PoolArt scale={0.45} animated={false} />
            No logs yet. The first one makes a splash.
          </div>
        ) : (
          <ol className="divide-y divide-slate-100">
            {feed.map((log) => {
              const isNew = lastSeen !== '' && log.createdAt > lastSeen;
              return (
                <li key={log.id} className="py-2.5 flex items-start gap-3">
                  <span className="font-mono-num text-[11px] text-slate-500 w-12 shrink-0 pt-0.5">
                    {new Date(log.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-slate-900 truncate">
                      {isNew && (
                        <span
                          className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1.5 align-middle"
                          aria-label="New"
                        />
                      )}
                      <strong>{log.testerName}</strong>{' '}
                      <span className="font-mono-num text-slate-600">{log.testCaseId}</span>{' '}
                      <span className="text-slate-600">
                        {log.testTitle || log.description}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <ResultPill result={log.testResult} />
                      <SeverityPill severity={log.severity} />
                      {log.isDuplicate && <DuplicatePill />}
                    </div>
                  </div>
                  {log.screenshotUrl && (
                    <a
                      href={log.screenshotUrl}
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
    const t = window.setInterval(() => setCampaign(getCachedCampaign(campaignId)), 15000);
    return () => window.clearInterval(t);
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
  if (isAwaitingStart(campaign)) {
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
