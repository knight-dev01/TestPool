import {Check, FileUp, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {runAdminActionApi} from '../lib/api.ts';
import {matchCorrectedList, preselect} from '../lib/correctedList.ts';
import {documentText} from '../lib/docImport.ts';
import {FIX_STATUS_LABEL} from '../lib/fixStatus.ts';
import type {Campaign, TestLog} from '../types/testpool.ts';

/**
 * "These were corrected": paste the list (or upload the gap register document),
 * check what it matched, then mark those logs "Corrected and finalised".
 */
export function MarkCorrectedModal({
  campaign,
  onClose,
  onDone,
}: {
  campaign: Campaign;
  onClose: () => void;
  onDone: (updated: Campaign, count: number) => void;
}) {
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  const result = useMemo(() => (text.trim() ? matchCorrectedList(text, campaign.logs) : null), [text, campaign.logs]);
  // Each log once, with the code(s) that matched it.
  const rows = useMemo(() => {
    const byLog = new Map<string, {log: TestLog; codes: string[]; how: string}>();
    for (const m of result?.matches ?? []) {
      for (const l of m.logs) {
        const r = byLog.get(l.id);
        if (r) r.codes.push(m.code);
        else byLog.set(l.id, {log: l, codes: [m.code], how: m.how});
      }
    }
    return [...byLog.values()];
  }, [result]);
  const isTicked = (l: TestLog) =>
    l.fixStatus !== 'closed' && (ticked.has(l.id) || (preselect(l) && !unticked.has(l.id)));
  const chosen = rows.filter((r) => isTicked(r.log)).map((r) => r.log.id);
  const already = rows.filter((r) => r.log.fixStatus === 'closed').length;

  function toggle(l: TestLog) {
    const on = isTicked(l);
    setTicked((p) => {
      const n = new Set(p);
      if (on) n.delete(l.id);
      else n.add(l.id);
      return n;
    });
    setUnticked((p) => {
      const n = new Set(p);
      if (on) n.add(l.id);
      else n.delete(l.id);
      return n;
    });
  }

  async function readFile(file: File) {
    setError('');
    setReading(true);
    try {
      const t = await documentText(file);
      setText(t);
      setSource(file.name);
      setTicked(new Set());
      setUnticked(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file');
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (!chosen.length || saving) return;
    setSaving(true);
    setError('');
    try {
      const updated = await runAdminActionApi(campaign.id, {
        action: 'set_fix_status',
        logIds: chosen,
        fixStatus: 'closed',
        comment: `marked corrected from ${source || 'a pasted list'}`,
      });
      onDone(updated, chosen.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark them corrected');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="mark-corrected-title">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-xl spring-modal">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 id="mark-corrected-title" className="text-base font-bold text-slate-900">
              Mark corrected from a list
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Paste the corrected items, or upload the gap register document (.docx, .xlsx or .txt). Each Test Case# or register code (e.g. SD3, B3)
              is matched to its logs. Check the list, then confirm: they’re set to “{FIX_STATUS_LABEL.closed}”.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-2">
          <label className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50">
            <FileUp className="w-4 h-4" />
            {reading ? 'Reading…' : 'Upload document'}
            <input
              type="file"
              accept=".docx,.xlsx,.txt,.csv,.md"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = '';
              }}
            />
          </label>
          {source && <span className="text-xs text-slate-600">From {source}</span>}
        </div>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSource('');
          }}
          rows={4}
          placeholder={'Paste the corrected items, e.g.\nTC-070, TC-058\nSD3, B3, D5'}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 font-mono-num"
        />

        {result && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-800">
              {rows.length} {rows.length === 1 ? 'log' : 'logs'} matched
              {already ? ` (${already} already corrected)` : ''}
              {result.notFound.length ? ` · ${result.notFound.length} not found` : ''}
            </p>
            {result.notFound.length > 0 && (
              <p className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                Not found (no log or gap register entry with this code): {result.notFound.join(', ')}
              </p>
            )}
            {rows.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {rows.map(({log, codes, how}) => {
                  const done = log.fixStatus === 'closed';
                  const on = isTicked(log);
                  return (
                    <li key={log.id}>
                      <label className={`flex items-start gap-2.5 px-3 py-2 text-xs ${done ? 'opacity-60' : 'cursor-pointer hover:bg-slate-50'}`}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={on} disabled={done} onChange={() => toggle(log)} />
                        <span className="min-w-0 flex-1">
                          <span className="font-mono-num font-bold text-slate-900">{log.testCaseId}</span>
                          <span className="text-slate-600">
                            {' '}
                            · {log.testResult} · {log.testerName}
                            {log.testTitle ? ` · ${log.testTitle}` : ''}
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            {codes.join(', ')} matched by {how}
                            {log.gap ? ` · register: ${log.gap.ref.slice(0, 80)}` : ''}
                            {' · '}
                            {done ? 'already corrected' : log.fixStatus ? FIX_STATUS_LABEL[log.fixStatus] : 'no fix status'}
                            {!done && !preselect(log) ? ' · a Pass not in the gap register, so not ticked' : ''}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {error && (
          <p className="mt-3 text-xs font-semibold text-rose-600" role="alert">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!chosen.length || saving}
            onClick={() => void save()}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Saving…' : `Mark ${chosen.length} ${chosen.length === 1 ? 'log' : 'logs'} corrected`}
          </button>
          <button type="button" onClick={onClose} className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 cursor-pointer">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
