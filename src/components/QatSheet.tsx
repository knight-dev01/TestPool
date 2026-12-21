/**
 * Admin: the daily QAT tracking sheet. Everything is worked out from
 * assigned cases and approved logs; remarks are the only manual input.
 */
import {ChevronLeft, ChevronRight, Download, FileUp, Pencil} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {runAdminActionApi} from '../lib/api.ts';
import {addDaysToDateStr, getLocalDateString} from '../lib/calculate.ts';
import {qatOverview, qatRowsForDay} from '../lib/qat.ts';
import {ImportHistoryCard, LinkRequestsCard, MatchOlderLogsCard, QatHelp, QatOverviewCard} from './QatParts.tsx';
import type {Campaign} from '../types/testpool.ts';
import {ImportCasesModal} from './ImportCasesModal.tsx';
import {useToast} from './Toasts.tsx';
import {readParam, setParams} from '../lib/urlState.ts';

export function QatSheet({campaign, onChange}: {campaign: Campaign; onChange: (c: Campaign) => void}) {
  const {success: toast} = useToast();
  const today = getLocalDateString();
  const lastDay = campaign.endDate && campaign.endDate < today ? campaign.endDate : today;
  const [day, setDay] = useState(() => {
    const p = readParam('qatDay');
    return p && /^\d{4}-\d{2}-\d{2}$/.test(p) && p >= campaign.startDate && p <= lastDay
      ? p
      : lastDay < campaign.startDate
        ? campaign.startDate
        : lastDay;
  });
  useEffect(() => {
    setParams({qatDay: day === lastDay ? null : day});
  }, [day, lastDay]);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const showPF = campaign.qatShowPassFail !== false;
  const rows = useMemo(() => qatRowsForDay(campaign, day), [campaign, day]);
  // Each cell is a running total up to the chosen day; underneath, what that day added.
  const dayWord = day === today ? 'today' : 'that day';
  const overview = useMemo(() => qatOverview(rows, campaign, day), [rows, campaign, day]);
  const total = rows.reduce(
    (t, r) => ({
      qat: t.qat + r.qatCount,
      bf: t.bf + r.broughtForward,
      add: t.add + r.additions,
      av: t.av + r.available,
      done: t.done + r.done,
      cf: t.cf + r.carriedForward,
      pass: t.pass + r.passToDate,
      fail: t.fail + r.failToDate,
      imp: t.imp + r.improvementToDate,
      dtd: t.dtd + r.doneToDate,
      all: t.all + r.allDoneToDate,
      own: t.own + r.extrasToDate,
      ownToday: t.ownToday + r.extras,
      wait: t.wait + r.waiting,
      left: t.left + r.leftToDo,
      ptsToday: t.ptsToday + r.points,
      pts: t.pts + r.pointsToDate,
    }),
    {qat: 0, bf: 0, add: 0, av: 0, done: 0, cf: 0, pass: 0, fail: 0, imp: 0, pts: 0, dtd: 0, all: 0, own: 0, ownToday: 0, wait: 0, left: 0, ptsToday: 0},
  );
  const assignedAll = rows.reduce((n, r) => n + r.qatCount, 0);

  async function act(payload: Parameters<typeof runAdminActionApi>[1]) {
    setBusy(true);
    setError('');
    try {
      onChange(await runAdminActionApi(campaign.id, payload));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    const head = ['QAT Name', 'QAT Count', 'Brought Forward', 'Additions', 'Available', 'Logged', 'Waiting', 'QAT Done', 'Own Cases', 'Carried Forward',
      ...(showPF ? ['Pass Count', 'Fail Count', 'Improvement Count'] : []), 'Remark', 'Pts Earned', 'Percentage Completion',
      'Done So Far', 'Assigned Done So Far', ...(showPF ? ['Pass So Far', 'Fail So Far', 'Improvement So Far'] : []), 'Own Cases So Far', 'Pts So Far'];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head, ...rows.map((r) => [r.name, r.qatCount, r.broughtForward, r.additions, r.available, r.logged, r.waiting, r.done, r.extras, r.carriedForward,
      ...(showPF ? [r.pass, r.fail, r.improvement] : []), r.remark, r.points, r.completion === null ? '' : `${r.completion}%`,
      r.allDoneToDate, r.doneToDate, ...(showPF ? [r.passToDate, r.failToDate, r.improvementToDate] : []), r.extrasToDate, r.pointsToDate])];
    const blob = new Blob([lines.map((l) => l.map(esc).join(',')).join('\n')], {type: 'text/csv'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${campaign.name.replace(/[^\w-]+/g, '_')}_QAT_${day}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const th = 'py-2.5 px-3 text-right align-bottom';
  const td = 'py-2.5 px-3 text-right font-mono-num';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white">
          <button type="button" aria-label="Day before" disabled={day <= campaign.startDate} onClick={() => setDay(addDaysToDateStr(day, -1))} className="p-2 disabled:opacity-30 cursor-pointer">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="date"
            value={day}
            min={campaign.startDate}
            max={lastDay}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="min-h-[38px] border-x border-slate-200 px-2 text-sm"
            aria-label="Day"
          />
          <button type="button" aria-label="Next day" disabled={day >= lastDay} onClick={() => setDay(addDaysToDateStr(day, 1))} className="p-2 disabled:opacity-30 cursor-pointer">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button type="button" onClick={() => setImporting(true)} className="min-h-[38px] rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
          <FileUp className="h-4 w-4" /> Import test cases
        </button>
        <button type="button" onClick={exportCsv} className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          <Download className="h-4 w-4" /> CSV
        </button>
        <details className="ml-auto rounded-xl border border-slate-300 bg-white px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-slate-700">Sheet options</summary>
          <div className="mt-2 flex flex-col gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input type="checkbox" className="accent-emerald-600" checked={showPF} disabled={busy} onChange={() => void act({action: 'toggle_qat_passfail'})} />
              Pass, Fail &amp; Improvement columns
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600" title="Their own cases are numbered OWN-001… and never count toward QAT Done or %.">
              <input type="checkbox" className="accent-emerald-600" checked={campaign.allowOwnCases !== false} disabled={busy} onChange={() => void act({action: 'toggle_own_cases'})} />
              Testers can log their own cases
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600" title="Logs of imported cases count as soon as they're sent. Own cases still wait for review; you can still reject a log later.">
              <input type="checkbox" className="accent-emerald-600" checked={Boolean(campaign.autoApproveImported)} disabled={busy} onChange={() => void act({action: 'toggle_auto_approve_imported'})} />
              Auto-approve imported cases
            </label>
          </div>
        </details>
      </div>

      <LinkRequestsCard campaign={campaign} onChange={onChange} />
      <MatchOlderLogsCard campaign={campaign} onChange={onChange} />
      <QatOverviewCard overview={overview} day={day} />
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
      {assignedAll === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          No cases assigned yet, so Available and % Completion are empty. Import your test case document, or add cases per tester under Assignments.
        </p>
      )}

      <p className="text-[11px] text-slate-500">
        Totals up to {day === lastDay ? 'now' : day}; “+N {dayWord}” is what {day === today ? 'today' : 'that day'} added. Pick an earlier day to see where everyone stood then.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2.5 px-3 text-left">Tester</th>
              <th className={th} title="All cases assigned to this tester up to this day">Total cases</th>
              <th className={th} title={`Every case ${campaign.qatDoneWhenLogged === true ? 'logged' : 'finalized'} up to this day: Assigned done + Own cases. Underneath, what this day added.`}>Done so far</th>
              <th className={th} title="Cases from the test list (imported or assigned) done so far. Drives What left and % Complete.">Assigned done</th>
              <th className={th} title="Cases the tester added themselves, done so far. They don't move What left or % Complete.">Own cases</th>
              <th className={th} title={campaign.qatDoneWhenLogged === true ? 'Assigned cases logged and not approved yet (already in Assigned done)' : 'Assigned cases logged but not finalized yet: they join Assigned done once finalized'}>Waiting</th>
              <th className={th} title="Total cases − Assigned done: what is left on the test list">What left</th>
              {showPF && <th className={th} title="Every case done so far by its result: Pass / Fail / Improvement. They add up to Done so far.">Pass / Fail / Impr.</th>}
              <th className="py-2.5 px-3 text-left">Remark</th>
              <th className={th} title={campaign.qatPointsWhenSubmitted === true ? 'Points so far, submitted logs included (not final)' : 'Points so far from finalized logs'}>Pts so far</th>
              <th className={th}>% Complete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.testerId}>
                <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{r.name}</td>
                <td className={td} title={`${r.broughtForward} carried forward + ${r.additions} new today`}>
                  <span className="font-bold">{r.qatCount}</span>
                  <span className="block text-[10px] font-normal text-slate-500">
                    {r.broughtForward} carried + {r.additions} new
                  </span>
                </td>
                <td className={`${td} text-emerald-700`} title={`${r.doneToDate} assigned + ${r.extrasToDate} own`}>
                  <span className="font-bold">{r.allDoneToDate}</span>
                  {(r.done + r.extras) > 0 && <span className="block text-[10px] font-normal text-slate-500">+{r.done + r.extras} {dayWord}</span>}
                </td>
                <td className={td}>
                  <span className="font-semibold">{r.doneToDate}</span>
                  {r.done > 0 && <span className="block text-[10px] font-normal text-slate-500">+{r.done} {dayWord}</span>}
                </td>
                <td className={td}>
                  <span className={r.extrasToDate ? '' : 'text-slate-400'}>{r.extrasToDate}</span>
                  {r.extras > 0 && <span className="block text-[10px] font-normal text-slate-500">+{r.extras} {dayWord}</span>}
                </td>
                <td className={`${td} ${r.waiting ? 'font-semibold text-amber-700' : 'text-slate-400'}`}>{r.waiting}</td>
                <td className={`${td} ${r.leftToDo ? 'text-amber-700 font-semibold' : ''}`}>{r.leftToDo}</td>
                {showPF && (
                  <td className={td} title={`So far: ${r.passToDate} passed · ${r.failToDate} failed · ${r.improvementToDate} improvements, of ${r.allDoneToDate} cases done. This day: ${r.pass} / ${r.fail} / ${r.improvement}.`}>
                    <span className="text-emerald-700">{r.passToDate}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-rose-700">{r.failToDate}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-sky-700">{r.improvementToDate}</span>
                    {r.pass + r.fail + r.improvement > 0 && (
                      <span className="block text-[10px] font-normal text-slate-500">
                        +{r.pass} / +{r.fail} / +{r.improvement} {dayWord}
                      </span>
                    )}
                  </td>
                )}
                <td className="py-2.5 px-3 min-w-[130px]">
                  {editing === r.testerId ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <input value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={300} placeholder="Remark" className="min-h-[32px] w-28 rounded-lg border border-slate-300 px-2 text-xs" />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (await act({action: 'set_qat_note', testerId: r.testerId, date: day, comment: remark})) setEditing(null);
                        }}
                        className="min-h-[32px] rounded-lg bg-slate-900 px-2 text-xs font-bold text-white cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(r.testerId);
                        setRemark(r.remark);
                      }}
                      className="inline-flex max-w-[150px] items-center gap-1 text-left text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      title={r.remark || 'Add remark'}
                    >
                      <span className="truncate">{r.remark || <span className="text-slate-400">Add remark</span>}</span>
                      <Pencil className="h-3 w-3 shrink-0" />
                    </button>
                  )}
                </td>
                <td className={td}>
                  <span className="font-bold">{r.pointsToDate}</span>
                  {r.points > 0 && <span className="block text-[10px] font-normal text-slate-500">+{r.points} {dayWord}</span>}
                </td>
                <td className={td}>
                  {r.completion === null ? (
                    '—'
                  ) : (
                    <span className="flex flex-col items-end gap-1">
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                          <span className={`block h-full rounded-full ${r.completion >= 100 ? 'bg-emerald-600' : r.carriedForward ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{width: `${r.completion}%`}} />
                        </span>
                        {r.completion}%
                      </span>
                      {r.completion >= 100 ? (
                        <span className="rounded-full bg-emerald-100 px-1.5 py-px text-[9px] font-bold text-emerald-800">Complete</span>
                      ) : r.completion < overview.expected - 10 ? (
                        <span className="rounded-full bg-amber-100 px-1.5 py-px text-[9px] font-bold text-amber-900">Behind</span>
                      ) : (
                        <span className="rounded-full bg-sky-100 px-1.5 py-px text-[9px] font-bold text-sky-800">On track</span>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50 font-bold">
            <tr>
              <td className="py-2.5 px-3">Total</td>
              <td className={td} title={`${total.bf} carried forward + ${total.add} new today`}>{total.qat}</td>
              <td className={td}>
                {total.all}
                {total.done + total.ownToday > 0 && <span className="block text-[10px] font-normal text-slate-500">+{total.done + total.ownToday} {dayWord}</span>}
              </td>
              <td className={td}>
                {total.dtd}
                {total.done > 0 && <span className="block text-[10px] font-normal text-slate-500">+{total.done} {dayWord}</span>}
              </td>
              <td className={td}>
                {total.own}
                {total.ownToday > 0 && <span className="block text-[10px] font-normal text-slate-500">+{total.ownToday} {dayWord}</span>}
              </td>
              <td className={td}>{total.wait}</td>
              <td className={td}>{total.left}</td>
              {showPF && (
                <td className={td}>
                  <span className="text-emerald-700">{total.pass}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-rose-700">{total.fail}</span>
                    <span className="text-slate-400"> / </span>
                    <span className="text-sky-700">{total.imp}</span>
                </td>
              )}
              <td />
              <td className={td}>
                {total.pts}
                {total.ptsToday > 0 && <span className="block text-[10px] font-normal text-slate-500">+{total.ptsToday} {dayWord}</span>}
              </td>
              <td className={td}>{total.qat ? `${Math.round((total.dtd / total.qat) * 100)}%` : '—'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <ImportHistoryCard campaign={campaign} />
      <QatHelp />
      {rows.some((r) => r.waiting > 0) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {campaign.qatDoneWhenLogged === true
            ? `Waiting logs already count as Done${campaign.qatPointsWhenSubmitted === true ? ' and their submitted points count in Pts (not final)' : ''} — approving them finalizes their points. Review them under Test Cases & Points → Waiting.`
            : 'Waiting logs don’t count toward Done, Pass/Fail/Improvement or Pts until approved — review them under Test Cases & Points → Waiting.'}
        </p>
      )}
      {rows.some((r) => r.extrasToDate > 0) && (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          Own cases are logs that didn’t match a case on the test list (the typed title or ID differs, or the tester added the case). They count in Done so far but not in Assigned done, What left or % Complete. If one is really a listed case, link it under “Match older logs”, or ask the tester to use “Log this” from Assigned to you.
        </p>
      )}
      <p className="text-[11px] text-slate-500">
        {campaign.qatDoneWhenLogged === true
          ? 'Worked out for you from assigned cases and logged work: QAT Done counts each assigned case once, on the day the tester did it, as soon as it is logged (approval is separate; a log sent back for a fix drops out until it is resubmitted); own cases count in Done so far but don\'t move Assigned done, Carried Forward or %. Additions come from imported or assigned cases.'
          : 'Worked out for you from assigned cases and approved logs: QAT Done counts each assigned case once, on the day the tester did it, as soon as you approve it; own cases count in Done so far but do not move Assigned done, Carried Forward or %. Additions come from imported or assigned cases.'}
      </p>

      {importing && (
        <ImportCasesModal
          testers={campaign.testers}
          existingCases={Object.values(campaign.assignments ?? {}).flatMap((a) =>
            a.tasks.map((t) => ({caseId: t.caseId, sourceCaseId: t.sourceCaseId, title: t.title, module: t.module})),
          )}
          knownShas={(campaign.importHistory ?? []).map((h) => h.sha256).filter((s): s is string => Boolean(s))}
          onClose={() => setImporting(false)}
          onImport={async (rowsIn, source) => {
            const updated = await runAdminActionApi(campaign.id, {action: 'import_tasks', tasks: rowsIn, source});
            onChange(updated);
            setImporting(false);
            const last = updated.importHistory?.[0];
            setNotice(
              `${last?.imported ?? rowsIn.length} ${(last?.imported ?? rowsIn.length) === 1 ? 'case' : 'cases'} imported and assigned${
                last?.updated ? `; ${last.updated} updated` : ''
              }${last?.skipped ? `; ${last.skipped} skipped (already in this campaign)` : ''
              }. ${last?.verified ? 'Checked against the document.' : 'Recorded as not verified.'}`,
            );
            toast('Cases imported');
            window.setTimeout(() => setNotice(''), 6000);
          }}
        />
      )}
    </div>
  );
}
