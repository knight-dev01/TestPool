import {BookMarked, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {runAdminActionApi} from '../lib/api.ts';
import type {Campaign, TestLog} from '../types/testpool.ts';

/** The register row a log gets when none is typed: its Test Case# and title. */
export function defaultGapRef(l: TestLog): string {
  const title = (l.testTitle || l.description || '').replace(/\s+/g, ' ').trim();
  return `${l.testCaseId}${title ? `: ${title}` : ''}`.slice(0, 300);
}

/** The register name used most recently in this campaign, to suggest it again. */
export function latestRegisterName(logs: TestLog[]): string {
  let best: {at: string; name: string} | null = null;
  for (const l of logs) {
    const g = l.gap;
    if (g?.register && (!best || g.at > best.at)) best = {at: g.at, name: g.register};
  }
  return best?.name ?? '';
}

/**
 * Put the selected logs in the gap register (or take them out), without Poolie.
 */
export function GapRegisterModal({
  campaign,
  logs,
  onClose,
  onDone,
}: {
  campaign: Campaign;
  logs: TestLog[];
  onClose: () => void;
  onDone: (updated: Campaign, message: string) => void;
}) {
  const [register, setRegister] = useState(() => latestRegisterName(campaign.logs));
  const [row, setRow] = useState('');
  const [phase, setPhase] = useState('');
  const [replace, setReplace] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const inIt = useMemo(() => logs.filter((l) => l.gap), [logs]);
  const toAdd = replace ? logs : logs.filter((l) => !l.gap);

  async function run(kind: 'add' | 'remove') {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (kind === 'add') {
        const entries = toAdd.map((l) => ({
          logId: l.id,
          ref: (row.trim() || defaultGapRef(l)).slice(0, 300),
          ...(phase.trim() ? {phase: phase.trim().slice(0, 20)} : {}),
        }));
        const updated = await runAdminActionApi(campaign.id, {action: 'set_gap_register', entries, ...(register.trim() ? {register: register.trim()} : {})});
        onDone(updated, `${entries.length} ${entries.length === 1 ? 'log' : 'logs'} put in the gap register`);
      } else {
        const updated = await runAdminActionApi(campaign.id, {action: 'clear_gap_register', logIds: inIt.map((l) => l.id)});
        onDone(updated, `${inIt.length} ${inIt.length === 1 ? 'log' : 'logs'} taken out of the gap register`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the gap register');
      setSaving(false);
    }
  }

  const field = 'min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="gap-register-title">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-lg w-full max-h-[88vh] overflow-y-auto shadow-xl spring-modal">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 id="gap-register-title" className="text-base font-bold text-slate-900">
              Gap register
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {logs.length} selected {logs.length === 1 ? 'log' : 'logs'}
              {inIt.length ? ` · ${inIt.length} already in the register` : ''}. Whether each is corrected comes from its fix status.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <label className="block">
            <span className="font-semibold text-slate-800">Register name</span>
            <input value={register} onChange={(e) => setRegister(e.target.value)} maxLength={120} placeholder="e.g. Gap register 17 Dec" className={field} />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-800">Register row</span>
            <input value={row} onChange={(e) => setRow(e.target.value)} maxLength={300} placeholder="Leave empty: each log uses its Test Case# and title" className={field} />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-800">Phase (optional)</span>
            <input value={phase} onChange={(e) => setPhase(e.target.value)} maxLength={20} placeholder="e.g. 2" className={`${field} max-w-[140px]`} />
          </label>
          {inIt.length > 0 && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="h-4 w-4" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span>Replace the entries of the {inIt.length} already in the register</span>
            </label>
          )}
        </div>

        {toAdd.length > 0 && (
          <ul className="mt-3 max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl text-[11px] text-slate-600">
            {toAdd.map((l) => (
              <li key={l.id} className="px-3 py-1.5">
                <span className="font-mono-num font-bold text-slate-900">{l.testCaseId}</span> · {l.testerName} → {(row.trim() || defaultGapRef(l)).slice(0, 90)}
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p className="mt-3 text-xs font-semibold text-rose-600" role="alert">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!toAdd.length || saving}
            onClick={() => void run('add')}
            className="min-h-[42px] px-4 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <BookMarked className="w-4 h-4" />
            {saving ? 'Saving…' : toAdd.length ? `Put ${toAdd.length} in the gap register` : 'All already in the register'}
          </button>
          {inIt.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void run('remove')}
              className="min-h-[42px] px-4 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              Take {inIt.length} out
            </button>
          )}
          <button type="button" onClick={onClose} className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 cursor-pointer">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
