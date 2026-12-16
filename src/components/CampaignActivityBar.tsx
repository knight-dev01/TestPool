import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  GitBranch,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import type {Campaign} from '../types/testpool.ts';

const PAGE_SIZE = 10;

/** Local calendar day (YYYY-MM-DD) of an ISO time. */
function localDay(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + by);
  return localDay(d.toISOString());
}

interface ActivityEntry {
  id: string;
  at: string;
  /** For logs: the day the test was for (can differ from when it was sent). */
  testDay?: string;
  message: string;
  driveUrl?: string;
  kind: 'submission' | 'update';
  review?: string;
}

/**
 * Activity for the feed. Submissions come from the logs themselves (kept
 * for good, so every day can be looked back on); other campaign changes come
 * from the notifications list.
 */
function buildActivity(campaign: Campaign): ActivityEntry[] {
  const fromLogs: ActivityEntry[] = campaign.logs.map((l) => ({
    id: `log-${l.id}`,
    at: l.createdAt,
    testDay: l.date,
    kind: 'submission',
    message: `${l.testerName} submitted ${l.testCaseId}${l.testTitle ? ` · ${l.testTitle}` : ''} (${l.testResult}${
      l.severity && l.severity !== 'None' ? ` · ${l.severity}` : ''
    })`,
    ...(l.screenshotUrl && /^https?:\/\//.test(l.screenshotUrl) ? {driveUrl: l.screenshotUrl} : {}),
    review: l.reviewStatus ?? 'approved',
  }));
  const fromNotes: ActivityEntry[] = (campaign.notifications ?? [])
    .filter((n) => n.type !== 'evidence_added') // the log itself is listed above
    .map((n) => ({id: n.id, at: n.createdAt, kind: 'update', message: n.message, ...(n.driveUrl ? {driveUrl: n.driveUrl} : {})}));
  return [...fromLogs, ...fromNotes].sort((a, b) => b.at.localeCompare(a.at));
}

const REVIEW_LABEL: Record<string, {label: string; cls: string}> = {
  pending: {label: 'Waiting', cls: 'bg-amber-100 text-amber-900'},
  approved: {label: 'Approved', cls: 'bg-emerald-100 text-emerald-800'},
  rejected: {label: 'Not approved', cls: 'bg-rose-100 text-rose-800'},
  changes: {label: 'Sent back', cls: 'bg-sky-100 text-sky-800'},
};

interface CampaignActivityBarProps {
  campaign: Campaign;
  isAdmin: boolean;
  onCampaignUpdated: (updated: Campaign) => void;
}

function readSeenKey(campaignId: string): string {
  return `tp_seen_notif_${campaignId}`;
}

export function CampaignActivityBar({
  campaign,
  isAdmin,
  onCampaignUpdated,
}: CampaignActivityBarProps) {
  const [openFeed, setOpenFeed] = useState(false);
  const [openHistory, setOpenHistory] = useState(false);
  const activity = useMemo(() => buildActivity(campaign), [campaign]);
  // Days that have activity, newest first, with how many entries each.
  const days = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of activity) m.set(localDay(a.at), (m.get(localDay(a.at)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [activity]);
  const [day, setDay] = useState<string>(() => localDay(new Date().toISOString()));
  const [page, setPage] = useState(0);

  // Open on the latest day with activity.
  useEffect(() => {
    setDay(days[0]?.[0] ?? localDay(new Date().toISOString()));
    setPage(0);
  }, [campaign.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayEntries = useMemo(() => activity.filter((a) => localDay(a.at) === day), [activity, day]);
  const pages = Math.max(1, Math.ceil(dayEntries.length / PAGE_SIZE));
  const shown = dayEntries.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const pickDay = (d: string) => {
    setDay(d);
    setPage(0);
  };
  const prevDay = days.find(([d]) => d < day)?.[0];
  const nextDay = [...days].reverse().find(([d]) => d > day)?.[0];
  const dayLabel = (d: string) =>
    d === localDay(new Date().toISOString())
      ? 'Today'
      : new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'});

  const [lastSeenIso, setLastSeenIso] = useState<string>(() => {
    try {
      return localStorage.getItem(readSeenKey(campaign.id)) || '';
    } catch {
      return '';
    }
  });

  const versionHistory = campaign.versionHistory ?? [];

  const unreadCount = useMemo(() => {
    if (!lastSeenIso) return activity.length;
    return activity.filter((n) => n.at > lastSeenIso).length;
  }, [activity, lastSeenIso]);

  function handleToggleFeed() {
    const next = !openFeed;
    setOpenFeed(next);
    if (next) {
      setOpenHistory(false);
      const now = new Date().toISOString();
      setLastSeenIso(now);
      try {
        localStorage.setItem(readSeenKey(campaign.id), now);
      } catch {
        // ignore storage errors
      }
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 spring-card">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 flex items-center justify-center shrink-0">
            <FolderOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Activity
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Submissions and campaign changes, day by day.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleFeed}
            className={`min-h-[38px] px-3.5 py-1.5 border rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              openFeed
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Activity ({activity.length})
            {unreadCount > 0 && !openFeed && (
              <span className="font-mono-num text-[11px] font-bold text-amber-700">
                · {unreadCount} new
              </span>
            )}
            {openFeed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setOpenHistory(!openHistory);
              setOpenFeed(false);
            }}
            className={`min-h-[38px] px-3.5 py-1.5 border rounded-xl text-xs font-semibold font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              openHistory
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />v{campaign.version ?? 1}
          </button>
        </div>
      </div>

      {openFeed && (
        <div className="pt-3 border-t border-slate-200 space-y-3 spring-enter">
          {/* Day picker: step through days that had activity, or pick any date. */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white">
              <button
                type="button"
                aria-label="Earlier day with activity"
                disabled={!prevDay}
                onClick={() => prevDay && pickDay(prevDay)}
                className="p-2 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={day}
                max={localDay(new Date().toISOString())}
                onChange={(e) => e.target.value && pickDay(e.target.value)}
                aria-label="Day"
                className="min-h-[36px] border-x border-slate-200 px-2 text-xs"
              />
              <button
                type="button"
                aria-label="Later day with activity"
                disabled={!nextDay}
                onClick={() => nextDay && pickDay(nextDay)}
                className="p-2 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <span className="text-xs font-semibold text-slate-700">
              {dayLabel(day)} · {dayEntries.length} {dayEntries.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>
          {days.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1 tp-snap" aria-label="Days with activity">
              {days.slice(0, 14).map(([d, n]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => pickDay(d)}
                  aria-pressed={d === day}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    d === day ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {dayLabel(d)} <span className="font-mono-num opacity-70">{n}</span>
                </button>
              ))}
            </div>
          )}
          {dayEntries.length === 0 ? (
            <p className="text-xs text-slate-500">No activity on this day.</p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50">
              {shown.map((n) => (
                <li
                  key={n.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900">{n.message}</span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-slate-500">
                      {new Date(n.at).toLocaleString([], {weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})}
                      {n.testDay && n.testDay !== localDay(n.at) && (
                        <span className="font-sans font-semibold text-slate-600">
                          · for {new Date(`${n.testDay}T12:00:00`).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'})}
                        </span>
                      )}
                      {n.kind === 'submission' && n.review && REVIEW_LABEL[n.review] && (
                        <span className={`rounded-full px-2 py-0.5 font-sans font-semibold ${REVIEW_LABEL[n.review].cls}`}>
                          {REVIEW_LABEL[n.review].label}
                        </span>
                      )}
                    </div>
                  </div>
                  {n.driveUrl && (
                    <a
                      href={n.driveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      Open Proof
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
                className="min-h-[34px] px-3 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-semibold text-slate-600">
                Page {page + 1} of {pages}
              </span>
              <button
                type="button"
                disabled={page >= pages - 1}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-[34px] px-3 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {openHistory && (
        <div className="pt-3 border-t border-slate-200 space-y-2 spring-enter">
          <div className="text-xs font-bold text-slate-700">
            Campaign Version History (Current v{campaign.version ?? 1})
          </div>
          {versionHistory.length === 0 ? (
            <p className="text-xs text-slate-500">
              v{campaign.version ?? 1} · Initial campaign setup
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50 max-h-56 overflow-y-auto">
              {versionHistory.map((entry) => (
                <li
                  key={`${entry.version}-${entry.updatedAt}`}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono-num font-bold text-slate-900 mr-2">
                      v{entry.version}
                    </span>
                    <span className="text-slate-700">{entry.summary}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      By {entry.updatedBy}
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                    {new Date(entry.updatedAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
