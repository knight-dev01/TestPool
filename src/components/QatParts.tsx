/**
 * QAT pieces shared by the admin sheet and the tester's dashboard: the
 * status overview, "how it's measured", and a tester's own sheet.
 */
import {ChevronLeft, ChevronRight, Info} from 'lucide-react';
import {useMemo, useState} from 'react';
import {addDaysToDateStr, getLocalDateString} from '../lib/calculate.ts';
import {QAT_COLUMN_HELP, type QatOverview, type QatRow, qatRowsForDay} from '../lib/qat.ts';
import type {Campaign} from '../types/testpool.ts';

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
            {stat('Assigned', overview.assigned)}
            {stat('Done (approved)', overview.done, 'text-emerald-700')}
            {stat('Waiting review', overview.waiting, overview.waiting ? 'text-amber-700' : 'text-slate-900')}
            {stat('Carried forward', overview.carriedForward, overview.carriedForward ? 'text-amber-700' : 'text-slate-900')}
            {stat('Completion', `${overview.completion}%`)}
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
        Everything is worked out from imported or assigned cases and approved logs; nobody types the numbers in.
      </p>
    </details>
  );
}

/** One QAT row as label/value pairs (phone-friendly). */
function RowList({row}: {row: QatRow}) {
  const items: [string, string | number, string?][] = [
    ['QAT Count', row.qatCount],
    ['Brought Forward', row.broughtForward],
    ['Additions', row.additions],
    ['Available', row.available],
    ['QAT Done', row.done, 'text-emerald-700'],
    ['Carried Forward', row.carriedForward, row.carriedForward ? 'text-amber-700' : undefined],
    ['Pass Count', row.pass],
    ['Fail Count', row.fail, row.fail ? 'text-rose-700' : undefined],
    ['Pts Earned', row.points],
    ['% Completion', row.completion === null ? '—' : `${row.completion}%`],
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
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
  const [day, setDay] = useState(lastDay < first ? first : lastDay);
  const row = useMemo(() => qatRowsForDay(campaign, day).find((r) => r.testerId === testerId), [campaign, day, testerId]);
  const latest = useMemo(() => qatRowsForDay(campaign, lastDay).find((r) => r.testerId === testerId), [campaign, lastDay, testerId]);
  if (!latest || latest.qatCount === 0) return null;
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
            <span className="font-mono-num font-bold text-emerald-700">{row.completion ?? 0}% complete</span>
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
          <p className="mt-2 text-[11px] text-slate-500">
            {row.waiting ? `${row.waiting} of your cases are waiting for review; they count once approved. ` : ''}
            {row.extras ? `Plus ${row.extras} of your own ${row.extras === 1 ? 'case' : 'cases'} this day. ` : ''}
            QAT Done counts each assigned case once, when your admin approves it.
          </p>
        </>
      )}
      <div className="mt-3">
        <QatHelp />
      </div>
    </section>
  );
}
