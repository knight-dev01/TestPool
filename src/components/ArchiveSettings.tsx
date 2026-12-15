/**
 * Archive & retention: a campaign becomes read-only a set number of days
 * after it ends (a week at least). Deleting it is the admin's choice.
 */
import {Archive, Pencil} from 'lucide-react';
import {useState} from 'react';
import {runAdminActionApi} from '../lib/api.ts';
import {MIN_ARCHIVE_DAYS, campaignArchiveDate, campaignDeleteDate, isCampaignArchived} from '../lib/calculate.ts';
import type {Campaign} from '../types/testpool.ts';

const DELETE_CHOICES: {label: string; days: number}[] = [
  {label: 'Never (I delete it myself)', days: 0},
  {label: '30 days after archiving', days: 30},
  {label: '90 days after archiving', days: 90},
  {label: '6 months after archiving', days: 182},
  {label: '1 year after archiving', days: 365},
];

export function ArchivedBanner({campaign}: {campaign: Campaign}) {
  if (!isCampaignArchived(campaign)) return null;
  return (
    <div className="mb-4 flex items-start gap-2 rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700">
      <Archive className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <strong>Archived.</strong> This campaign ended {campaign.endDate} and is now read-only: logs, points and
        reports can be viewed and downloaded, but nothing can be changed.
      </p>
    </div>
  );
}

export function ArchiveSettings({campaign, onChange}: {campaign: Campaign; onChange: (c: Campaign) => void}) {
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState(String(campaign.archiveAfterDays ?? MIN_ARCHIVE_DAYS));
  const [del, setDel] = useState(campaign.deleteAfterArchiveDays ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const archived = isCampaignArchived(campaign);
  const archiveOn = campaignArchiveDate(campaign);
  const deleteOn = campaignDeleteDate(campaign);

  async function save() {
    const n = Math.round(Number(days));
    if (!Number.isFinite(n) || n < MIN_ARCHIVE_DAYS) {
      setError(`At least ${MIN_ARCHIVE_DAYS} days, so testers have a week to see their results.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      onChange(await runAdminActionApi(campaign.id, {action: 'set_retention', archiveAfterDays: n, deleteAfterArchiveDays: del}));
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Archive className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">Archive</p>
          <p className="text-xs text-slate-500">
            {archived ? 'Archived' : 'Becomes read-only'} on {archiveOn} ({campaign.archiveAfterDays ?? MIN_ARCHIVE_DAYS} days after it ends) ·{' '}
            {deleteOn ? <span className="font-semibold text-rose-700">deleted on {deleteOn}, Drive evidence to the trash</span> : 'kept until you delete it'}
          </p>
        </div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold cursor-pointer">
            <Pencil className="h-3.5 w-3.5" /> Change
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">
            Days after the end date before it becomes read-only
            <input
              type="number"
              min={MIN_ARCHIVE_DAYS}
              max={365}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="mt-1 block min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Delete the campaign automatically
            <select
              value={del}
              onChange={(e) => setDel(Number(e.target.value))}
              className="mt-1 block min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            >
              {DELETE_CHOICES.map((c) => (
                <option key={c.days} value={c.days}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {del > 0 && (
            <p className="sm:col-span-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              On that day the campaign, its logs and points are deleted, and its Drive evidence goes to the Drive trash
              (recoverable there for 30 days). Download the reports first if you need them.
            </p>
          )}
          {error && <p role="alert" className="sm:col-span-2 text-sm font-semibold text-rose-600">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" disabled={busy} onClick={() => void save()} className="min-h-[40px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-50 cursor-pointer">
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-sm font-semibold cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
