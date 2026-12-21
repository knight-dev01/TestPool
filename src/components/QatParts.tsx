/**
 * QAT pieces shared by the admin sheet and the tester's dashboard: the
 * status overview, "how it's measured", and a tester's own sheet.
 */
import {ChevronLeft, ChevronRight, Info} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {readParam, setParams} from '../lib/urlState.ts';
import {runAdminActionApi} from '../lib/api.ts';
import {addDaysToDateStr, getLocalDateString} from '../lib/calculate.ts';
import {QAT_COLUMN_HELP, type QatOverview, type QatRow, qatRowsForDay, suggestLogLinks} from '../lib/qat.ts';
import type {Campaign} from '../types/testpool.ts';

/**
 * The day at a glance as one bar: of today's Available cases, how many are
 * Done (emerald), Waiting for review (amber) and still to do (slate).
 */
export function DayFlowBar({
  available,
  done,
  waiting,
  carried,
}: {
  available: number;
  done: number;
  waiting: number;
  carried: number;
}) {
  const wait = Math.min(waiting, Math.max(0, available - done));
  const rest = Math.max(0, available - done - wait);
  const pct = (n: number) => (available > 0 ? `${(n / available) * 100}%` : '0%');
  return (
    <div>
      <div className="flex h-3.5 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`${available} available: ${done} done, ${wait} waiting, ${rest} still to do`}>
        <div className="h-full bg-emerald-500" style={{width: pct(done)}} />
        <div className="h-full bg-amber-400" style={{width: pct(wait)}} />
        <div className="h-full bg-slate-300" style={{width: pct(rest)}} />
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />Done <strong className="font-mono-num">{done}</strong></span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />Waiting <strong className="font-mono-num">{wait}</strong></span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-300" />Still to do <strong className="font-mono-num">{rest}</strong></span>
        <span className="text-slate-400">Left today: <strong className="font-mono-num text-slate-600">{carried}</strong></span>
      </p>
    </div>
  );
}

const STATUS: Record<QatOverview['status'], {label: string; cls: string}> = {
  'no-cases': {label: 'No cases yet', cls: 'bg-slate-100 text-slate-700'},
  complete: {label: 'Complete', cls: 'bg-emerald-100 text-emerald-800'},
  'on-track': {label: 'On track', cls: 'bg-sky-100 text-sky-800'},
  behind: {label: 'Behind', cls: 'bg-amber-100 text-amber-900'},
};

/** Admin: the QAT at a glance for the chosen day. */
export function QatOverviewCard({overview, day}: {overview: QatOverview; day: string}) {
  const s = STATUS[overview.status];
  const stat = (label: string, value: string | number, cls = 'text-slate-900') => (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className={`font-mono-num text-lg font-bold ${cls}`}>{value}</p>
      <p className="text-[11px] text-slate-500">{label}</p>
    </div>
  );
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">QAT status · {day}</h3>
          <p className="text-xs text-slate-500">
            {overview.completion === null
              ? 'Import or assign test cases to start measuring.'
              : `${overview.completion}% of assigned cases done; by this day ${overview.expected}% of the campaign has gone by.`}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${s.cls}`}>{s.label}</span>
      </div>
      {overview.completion !== null && (
        <>
          <div className="relative mb-3 h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className="h-full rounded-full bg-emerald-500" style={{width: `${overview.completion}%`}} />
            <div className="absolute top-0 h-full w-0.5 bg-slate-500" style={{left: `${overview.expected}%`}} title="Expected by this day" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {stat('Total cases', overview.assigned)}
            {stat('Done so far', overview.allDone, 'text-emerald-700')}
            {stat('Assigned done', overview.done, 'text-emerald-700')}
            {stat('Done today', overview.doneToday, 'text-emerald-700')}
            {stat('What left', overview.leftToDo, overview.leftToDo ? 'text-amber-700' : 'text-slate-900')}
          </div>
          <div className="mt-3">
            <p className="mb-1.5 text-xs text-slate-600">
              Today: <strong>{overview.broughtForward}</strong> brought forward + <strong>{overview.additions}</strong> new
              {' '}= <strong>{overview.available}</strong> available.
            </p>
            <DayFlowBar
              available={overview.available}
              done={overview.doneToday}
              waiting={overview.waiting}
              carried={overview.carriedForward}
            />
          </div>
          {overview.behind.length > 0 && (
            <p className="mt-3 text-xs text-amber-900">
              <strong>Behind pace:</strong>{' '}
              {overview.behind.map((b) => `${b.name} (${b.completion}%)`).join(', ')}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** "How the QAT is measured": every column in plain words. */
export function QatHelp() {
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
        <Info className="h-4 w-4 text-slate-500" /> How the QAT is measured
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {QAT_COLUMN_HELP.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-bold text-slate-800">{k}</dt>
            <dd className="text-xs text-slate-600">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        Status compares % Completion with how much of the campaign has gone by: within 10 points is on track, more is behind.
        Everything is worked out from imported or assigned cases, on the counting basis chosen in Settings (approved, or logged/submitted when those options are on); nobody types the numbers in.
        The screen shows running totals up to the chosen day (Done, Pass / Fail / Impr., Own cases, Pts), with what that day added underneath, so a new day never resets it to 0.
        The CSV and Google Sheet give both: each day’s own numbers and the totals so far (QAT Count, Logged, Own Cases included).
      </p>
    </details>
  );
}

/** One QAT row as label/value pairs (phone-friendly). */
function RowList({row}: {row: QatRow}) {
  const items: [string, string | number, string?][] = [
    ['Total cases', row.qatCount],
    ['Done so far', row.allDoneToDate, 'text-emerald-700'],
    ['Assigned done', row.doneToDate, 'text-emerald-700'],
    ['Own cases', row.extrasToDate],
    ['Done today', row.done, 'text-emerald-700'],
    ['What left', row.leftToDo, row.leftToDo ? 'text-amber-700' : undefined],
    ['Waiting', row.waiting, row.waiting ? 'text-amber-700' : undefined],
    ['Pass / Fail / Impr. so far', `${row.passToDate} / ${row.failToDate} / ${row.improvementToDate}`],
    ['Pts so far', row.pointsToDate],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-9">
      {items.map(([k, v, cls]) => (
        <div key={k} className="rounded-xl bg-white px-3 py-2">
          <p className={`font-mono-num text-base font-bold ${cls ?? 'text-slate-900'}`}>{v}</p>
          <p className="text-[11px] text-slate-500">{k}</p>
        </div>
      ))}
    </div>
  );
}

/** Tester: their own QAT sheet, any day of the campaign. */
export function MyQatSheet({campaign, testerId}: {campaign: Campaign; testerId: string}) {
  const today = getLocalDateString();
  const lastDay = campaign.endDate && campaign.endDate < today ? campaign.endDate : today;
  const first = campaign.startDate;
  const [day, setDay] = useState(() => {
    const p = readParam('qatDay');
    return p && /^\d{4}-\d{2}-\d{2}$/.test(p) && p >= first && p <= lastDay ? p : lastDay < first ? first : lastDay;
  });
  useEffect(() => {
    setParams({qatDay: day === lastDay ? null : day});
  }, [day, lastDay]);
  const row = useMemo(() => qatRowsForDay(campaign, day).find((r) => r.testerId === testerId), [campaign, day, testerId]);
  const latest = useMemo(() => qatRowsForDay(campaign, lastDay).find((r) => r.testerId === testerId), [campaign, lastDay, testerId]);
  if (!latest) return null;
  // Show the sheet whenever there is anything to reflect — assigned cases OR
  // the tester's own approved/logged work — not only when cases were assigned.
  const hasActivity =
    latest.qatCount > 0 || latest.extras > 0 || latest.points > 0 || latest.logged > 0 || latest.waiting > 0;
  if (!hasActivity) return null;
  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-bold text-slate-900">My QAT sheet</h2>
        <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white">
          <button type="button" aria-label="Day before" disabled={day <= first} onClick={() => setDay(addDaysToDateStr(day, -1))} className="p-1.5 disabled:opacity-30 cursor-pointer">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={day}
            min={first}
            max={lastDay}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="min-h-[34px] border-x border-slate-200 px-1.5 text-xs"
            aria-label="Day"
          />
          <button type="button" aria-label="Next day" disabled={day >= lastDay} onClick={() => setDay(addDaysToDateStr(day, 1))} className="p-1.5 disabled:opacity-30 cursor-pointer">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      {row && (
        <>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-600">{day === today ? 'Today' : day}</span>
            <span className="font-mono-num font-bold text-emerald-700">
              {row.completion === null ? 'Own cases only' : `${row.completion}% complete`}
            </span>
          </div>
          <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-emerald-500" style={{width: `${row.completion ?? 0}%`}} />
          </div>
          <RowList row={row} />
          {row.remark && (
            <p className="mt-2 text-xs text-slate-700">
              <strong>Remark:</strong> {row.remark}
            </p>
          )}
          <MyCaseSources campaign={campaign} testerId={testerId} />
          <p className="mt-2 text-[11px] text-slate-500">
            {row.waiting
              ? campaign.qatDoneWhenLogged === true
                ? `${row.waiting} of your cases are waiting for review; they already count as done — approval finalizes their points. `
                : `${row.waiting} of your cases are waiting for review; they count once approved. `
              : ''}
            {row.extras ? `Plus ${row.extras} of your own ${row.extras === 1 ? 'case' : 'cases'} this day. ` : ''}
            {campaign.qatDoneWhenLogged === true
              ? 'QAT Done counts each assigned case once, as soon as you log it. A log sent back for a fix stops counting until you reply to it.'
              : 'QAT Done counts each assigned case once, when your admin approves it.'}
          </p>
        </>
      )}
      <div className="mt-3">
        <QatHelp />
      </div>
    </section>
  );
}

/** Admin: every import behind the QAT Count, newest first. */
export function ImportHistoryCard({campaign}: {campaign: Campaign}) {
  const list = campaign.importHistory ?? [];
  if (list.length === 0) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-900">Where the cases came from</h3>
      <p className="mb-3 text-xs text-slate-500">
        Every import is recorded and can’t be edited, so QAT Count can always be traced to a document.
      </p>
      <ul className="divide-y divide-slate-100">
        {list.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
            <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{r.document}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-bold ${
                r.verified ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {r.verified
                ? r.method === 'table'
                  ? 'Read from the document'
                  : 'Checked against the document'
                : r.method === 'table'
                  ? 'From a table'
                  : 'From AI, not checked'}
            </span>
            <span className="text-slate-600">
              {r.imported} added{r.updated ? ` · ${r.updated} updated` : ''}{r.skipped ? ` · ${r.skipped} already in campaign` : ''} · document lists {r.totalCases}
            </span>
            <span className="text-slate-500">
              {new Date(r.at).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})} · {r.byName}
            </span>
            {r.sha256 && (
              <span className="font-mono-num text-[10px] text-slate-400" title={`SHA-256 ${r.sha256}`}>
                #{r.sha256.slice(0, 12)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Tester: which documents their assigned cases came from. */
export function MyCaseSources({campaign, testerId}: {campaign: Campaign; testerId: string}) {
  const tasks = campaign.assignments?.[testerId]?.tasks ?? [];
  const counts = new Map<string, number>();
  for (const t of tasks) if (t.importId) counts.set(t.importId, (counts.get(t.importId) ?? 0) + 1);
  const sources = (campaign.importHistory ?? []).filter((r) => counts.has(r.id));
  if (!sources.length) return null;
  return (
    <p className="mt-2 text-[11px] text-slate-500">
      Your cases come from:{' '}
      {sources
        .map((r) => `${r.document} (${counts.get(r.id)}${r.verified ? ', checked against the document' : ''})`)
        .join(' · ')}
    </p>
  );
}

/** Admin: testers saying an earlier log covers an assigned case. */
export function LinkRequestsCard({campaign, onChange}: {campaign: Campaign; onChange: (c: Campaign) => void}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const requests = campaign.testers.flatMap((t) =>
    (campaign.assignments?.[t.id]?.tasks ?? [])
      .filter((x) => x.claim?.status === 'pending')
      .map((task) => ({tester: t, task, log: campaign.logs.find((l) => l.id === task.claim!.logId)})),
  );
  if (requests.length === 0) return null;
  async function decide(testerId: string, taskId: string, decision: 'approve' | 'reject') {
    setBusy(taskId);
    setError('');
    try {
      onChange(await runAdminActionApi(campaign.id, {action: 'review_claim', testerId, taskId, decision, comment: note}));
      setRejecting(null);
      setNote('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
      <h3 className="text-sm font-bold text-slate-900">Link requests ({requests.length})</h3>
      <p className="mb-3 text-xs text-slate-600">
        Testers say they did these cases before they were assigned. Approve to count the case as done on that log’s day; the
        log keeps the points it already has.
      </p>
      {error && <p className="mb-2 text-xs font-semibold text-rose-700">{error}</p>}
      <ul className="space-y-2">
        {requests.map(({tester, task, log}) => (
          <li key={task.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <p className="font-semibold text-slate-900">
              {tester.name}: {task.caseId ? `${task.caseId} · ` : ''}
              {task.title}
            </p>
            <p className="mt-0.5 text-slate-600">
              Their log: {log ? `${log.testCaseId} · ${log.testTitle || log.description} · ${log.testResult} · ${log.date}` : 'not found'}
              {log?.reviewStatus && log.reviewStatus !== 'approved' ? ` · ${log.reviewStatus}` : ''}
            </p>
            {rejecting === task.id ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Why not? e.g. that log tests a different screen"
                  className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-slate-300 px-2"
                />
                <button type="button" disabled={busy === task.id || !note.trim()} onClick={() => void decide(tester.id, task.id, 'reject')} className="min-h-[34px] rounded-lg bg-rose-600 px-3 font-bold text-white disabled:opacity-50 cursor-pointer">
                  Don’t link
                </button>
                <button type="button" onClick={() => setRejecting(null)} className="min-h-[34px] rounded-lg border border-slate-300 px-3 font-semibold cursor-pointer">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={busy === task.id || !log} onClick={() => void decide(tester.id, task.id, 'approve')} className="min-h-[34px] rounded-lg bg-emerald-600 px-3 font-bold text-white disabled:opacity-50 cursor-pointer">
                  Approve link
                </button>
                <button type="button" onClick={() => { setRejecting(task.id); setNote(''); }} className="min-h-[34px] rounded-lg border border-slate-300 px-3 font-semibold cursor-pointer">
                  Not this one
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const MATCH_PER_PAGE = 10;

/**
 * Admin: older logs (finalized or in review) that aren't tied to an assigned
 * case, with the case each most likely covers. Nothing counts until linked,
 * so the QAT sheet never guesses; once linked the case counts on the log's day.
 */
export function MatchOlderLogsCard({campaign, onChange}: {campaign: Campaign; onChange: (c: Campaign) => void}) {
  const rows = useMemo(
    () =>
      campaign.testers
        .filter((t) => t.role !== 'admin')
        .flatMap((t) => suggestLogLinks(campaign, t.id).map((sug) => ({tester: t, ...sug}))),
    [campaign],
  );
  // Picked case per log: the best untaken suggestion when it's a strong one.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    // Keep the admin's own choices across live refreshes; only new logs get a
    // pre-pick, and never the same case twice (two "Login" logs → Web, Mobile).
    setPicked((prev) => {
      const next: Record<string, string> = {};
      const used = new Set<string>();
      for (const r of rows) if (r.log.id in prev && prev[r.log.id]) used.add(prev[r.log.id]);
      for (const r of rows) {
        if (r.log.id in prev) {
          next[r.log.id] = prev[r.log.id];
          continue;
        }
        const best = r.candidates.find((x) => !x.taken && !used.has(x.task.id) && x.score >= 0.5);
        next[r.log.id] = best ? best.task.id : '';
        if (best) used.add(best.task.id);
      }
      return next;
    });
  }, [rows]);
  if (rows.length === 0) return null;
  const chosen = rows.filter((r) => picked[r.log.id]);
  const pages = Math.max(1, Math.ceil(rows.length / MATCH_PER_PAGE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * MATCH_PER_PAGE, (current + 1) * MATCH_PER_PAGE);
  async function linkChosen() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await runAdminActionApi(campaign.id, {
        action: 'link_logs',
        links: chosen.map((r) => ({logId: r.log.id, taskId: picked[r.log.id]})),
      });
      onChange(updated);
      setNotice(`Linked ${chosen.length} log${chosen.length === 1 ? '' : 's'}. The QAT sheet now counts them on their own days.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not link');
    } finally {
      setBusy(false);
    }
  }
  const stage = (s?: string) => (s === 'pending' ? 'In review' : s === 'changes' ? 'Fix needed' : 'Finalized');
  return (
    <details className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
      <summary className="cursor-pointer text-sm font-bold text-slate-900">
        Match older logs ({rows.length} not tied to a case)
      </summary>
      <p className="mt-2 mb-3 text-xs text-slate-600">
        These logs aren’t tied to an assigned case, so the QAT sheet counts them as own cases. Pick the case each one covers
        (the likeliest is pre-selected when it’s a clear match) and press Link.{' '}
        {campaign.qatDoneWhenLogged === true
          ? 'Linked logs then count as Done on the day the work was done (logged — approval only finalizes points); logs in review show as Waiting.'
          : 'Finalized logs then count as Done on the day the work was done; logs in review show as Waiting.'}
      </p>
      {error && <p className="mb-2 text-xs font-semibold text-rose-700">{error}</p>}
      {notice && <p className="mb-2 text-xs font-semibold text-emerald-800">{notice}</p>}
      <ul className="space-y-2">
        {visible.map(({tester, log, candidates}) => (
          <li key={log.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <p className="font-semibold text-slate-900">
              {tester.name} · {log.date} · {log.testCaseId}
              {log.testTitle ? ` · ${log.testTitle}` : ''}
            </p>
            <p className="mt-0.5 line-clamp-2 text-slate-600">
              {stage(log.reviewStatus)} · {log.testResult}
              {log.description ? ` · ${log.description}` : ''}
            </p>
            <label className="mt-2 flex items-center gap-2">
              <span className="shrink-0 font-semibold text-slate-700">Covers</span>
              <select
                value={picked[log.id] ?? ''}
                onChange={(e) => setPicked((p) => ({...p, [log.id]: e.target.value}))}
                className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Leave as own case</option>
                {candidates.map(({task, taken}) => (
                  <option key={task.id} value={task.id}>
                    {task.caseId ? `${task.caseId} · ` : ''}
                    {task.title}
                    {task.module ? ` (${task.module})` : ''}
                    {taken ? ' — already has a log' : ''}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 cursor-pointer disabled:opacity-40">
            Previous
          </button>
          <span className="font-mono-num text-slate-600">
            {current * MATCH_PER_PAGE + 1}–{Math.min((current + 1) * MATCH_PER_PAGE, rows.length)} of {rows.length}
          </span>
          <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 cursor-pointer disabled:opacity-40">
            Next
          </button>
        </div>
      )}
      <button
        type="button"
        disabled={busy || chosen.length === 0}
        onClick={() => void linkChosen()}
        className="mt-3 min-h-[40px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
      >
        {busy ? 'Linking…' : `Link ${chosen.length} log${chosen.length === 1 ? '' : 's'}`}
      </button>
    </details>
  );
}
