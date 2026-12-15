/**
 * Import test cases (Word, Excel, CSV, or AI-made JSON) and share them out
 * to testers as assigned cases.
 */
import {Check, Copy, FileUp, Sparkles, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  AI_IMPORT_PROMPT,
  type CaseField,
  guessMapping,
  type ImportedCase,
  type ParsedDoc,
  parseCasesJson,
  parseImportFile,
  rowsToCases,
} from '../lib/docImport.ts';
import type {Tester} from '../types/testpool.ts';

const FIELD_LABEL: Record<CaseField, string> = {
  caseId: 'Case ID',
  title: 'Title',
  module: 'Module',
  steps: 'Steps',
  expected: 'Expected result',
  priority: 'Priority',
  details: 'Notes',
  ignore: '— skip —',
};

type Split = 'one' | 'round' | 'each';

export function ImportCasesModal({
  testers,
  onClose,
  onImport,
}: {
  testers: Tester[];
  onClose: () => void;
  onImport: (rows: (ImportedCase & {testerId: string})[]) => Promise<void>;
}) {
  const people = testers.filter((t) => t.role !== 'admin');
  const [mode, setMode] = useState<'file' | 'ai'>('file');
  const [doc, setDoc] = useState<ParsedDoc | null>(null);
  const [tableIdx, setTableIdx] = useState(0);
  const [mapping, setMapping] = useState<CaseField[]>([]);
  const [jsonCases, setJsonCases] = useState<ImportedCase[] | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [split, setSplit] = useState<Split>('round');
  const [oneTester, setOneTester] = useState(people[0]?.id ?? '');
  const [roundTesters, setRoundTesters] = useState<Set<string>>(new Set(people.map((t) => t.id)));
  const [perCase, setPerCase] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const table = doc?.tables[tableIdx];
  const cases: ImportedCase[] = useMemo(() => {
    if (jsonCases) return jsonCases;
    if (table) return rowsToCases(table, mapping);
    return [];
  }, [jsonCases, table, mapping]);

  const assignees = useMemo(() => {
    const round = people.filter((t) => roundTesters.has(t.id)).map((t) => t.id);
    return cases.map((_, i) =>
      split === 'one' ? oneTester : split === 'round' ? round[i % Math.max(1, round.length)] : perCase[i] || '',
    );
  }, [cases, split, oneTester, roundTesters, perCase, people]);

  async function pickFile(file: File) {
    setError('');
    setDoc(null);
    setJsonCases(null);
    try {
      const parsed = await parseImportFile(file);
      if ('cases' in parsed) {
        setJsonCases(parsed.cases);
        return;
      }
      if (parsed.tables.length === 0) {
        setError(
          'No table found in this file. If the cases are written as paragraphs, use “Let an AI read it” — it turns any document into cases.',
        );
        return;
      }
      setDoc(parsed);
      setTableIdx(0);
      setMapping(guessMapping(parsed.tables[0].header));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file');
    }
  }

  async function submit() {
    if (cases.length === 0) return setError('No cases to import yet.');
    if (assignees.some((a) => !a)) return setError('Choose a tester for every case.');
    setBusy(true);
    setError('');
    try {
      await onImport(cases.map((c, i) => ({...c, testerId: assignees[i]})));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
      setBusy(false);
    }
  }

  const chip = (on: boolean) =>
    `min-h-[38px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
      on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-700'
    }`;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/40 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Import test cases">
      <div className="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl spring-modal">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">Import test cases</h3>
            <p className="text-xs text-slate-500">They become assigned cases and count as today’s Additions on the QAT sheet.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button type="button" onClick={() => setMode('file')} className={`min-h-[40px] rounded-lg text-sm font-semibold cursor-pointer ${mode === 'file' ? 'bg-white shadow-sm' : 'text-slate-500'}`}>
            <FileUp className="mr-1 inline h-4 w-4" /> Upload a file
          </button>
          <button type="button" onClick={() => setMode('ai')} className={`min-h-[40px] rounded-lg text-sm font-semibold cursor-pointer ${mode === 'ai' ? 'bg-white shadow-sm' : 'text-slate-500'}`}>
            <Sparkles className="mr-1 inline h-4 w-4" /> Let an AI read it
          </button>
        </div>

        {mode === 'file' ? (
          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center hover:border-slate-400">
            <input
              type="file"
              accept=".docx,.xlsx,.csv,.json"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && void pickFile(e.target.files[0])}
            />
            <FileUp className="mx-auto h-6 w-6 text-slate-500" />
            <span className="mt-1 block text-sm font-semibold text-slate-800">Choose a Word, Excel, CSV or JSON file</span>
            <span className="block text-xs text-slate-500">Cases are read from the table in the document.</span>
          </label>
        ) : (
          <div className="space-y-3">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>Copy this instruction and give it to any AI (ChatGPT, Claude, Gemini) with your document attached.</li>
              <li>Paste the JSON it returns below.</li>
            </ol>
            <div className="relative">
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{AI_IMPORT_PROMPT}</pre>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(AI_IMPORT_PROMPT);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}
                className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <textarea
              rows={5}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='[{"caseId": "TC-001", "title": "...", "steps": "...", "expected": "..."}]'
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setError('');
                setDoc(null);
                try {
                  setJsonCases(parseCasesJson(jsonText));
                } catch (e) {
                  setJsonCases(null);
                  setError(e instanceof Error ? e.message : 'Could not read the JSON');
                }
              }}
              className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-sm font-semibold cursor-pointer"
            >
              Read the JSON
            </button>
          </div>
        )}

        {doc && table && (
          <div className="mt-4">
            {doc.tables.length > 1 && (
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Table:</span>
                {doc.tables.map((t, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setTableIdx(i);
                      setMapping(guessMapping(t.header));
                    }}
                    className={chip(i === tableIdx)}
                  >
                    {i + 1} ({t.rows.length} rows)
                  </button>
                ))}
              </div>
            )}
            <p className="mb-1 text-xs font-semibold text-slate-600">Match the columns</p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    {table.header.map((h, i) => (
                      <th key={i} className="p-2 text-left align-top">
                        <span className="block truncate font-semibold text-slate-800">{h || `Column ${i + 1}`}</span>
                        <select
                          value={mapping[i] ?? 'ignore'}
                          onChange={(e) => setMapping((m) => m.map((v, j) => (j === i ? (e.target.value as CaseField) : v)))}
                          className="mt-1 min-h-[32px] rounded-lg border border-slate-300 bg-white px-1 text-xs"
                        >
                          {(Object.keys(FIELD_LABEL) as CaseField[]).map((f) => (
                            <option key={f} value={f}>
                              {FIELD_LABEL[f]}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.slice(0, 3).map((r, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      {table.header.map((_, j) => (
                        <td key={j} className="max-w-[180px] truncate p-2 text-slate-600">
                          {r[j]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {cases.length > 0 && (
          <div className="mt-5 space-y-3">
            <p className="text-sm font-bold text-slate-900">
              {cases.length} {cases.length === 1 ? 'case' : 'cases'} found. Who tests them?
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setSplit('round')} className={chip(split === 'round')}>Share out evenly</button>
              <button type="button" onClick={() => setSplit('one')} className={chip(split === 'one')}>All to one tester</button>
              <button type="button" onClick={() => setSplit('each')} className={chip(split === 'each')}>Choose per case</button>
            </div>
            {split === 'one' && (
              <select value={oneTester} onChange={(e) => setOneTester(e.target.value)} className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm">
                {people.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            )}
            {split === 'round' && (
              <div className="flex flex-wrap gap-2">
                {people.map((t) => (
                  <label key={t.id} className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs">
                    <input
                      type="checkbox"
                      className="accent-emerald-600"
                      checked={roundTesters.has(t.id)}
                      onChange={(e) => {
                        const n = new Set(roundTesters);
                        if (e.target.checked) n.add(t.id);
                        else n.delete(t.id);
                        setRoundTesters(n);
                      }}
                    />
                    {t.name}
                  </label>
                ))}
              </div>
            )}
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {cases.map((c, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="font-mono-num w-20 shrink-0 truncate text-xs font-bold text-slate-500">{c.caseId || `#${i + 1}`}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-800">{c.title}</span>
                  {split === 'each' ? (
                    <select
                      value={perCase[i] || ''}
                      onChange={(e) => setPerCase((p) => ({...p, [i]: e.target.value}))}
                      className="min-h-[34px] rounded-lg border border-slate-300 px-1 text-xs"
                    >
                      <option value="">Choose…</option>
                      {people.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="shrink-0 text-xs text-slate-500">{people.find((t) => t.id === assignees[i])?.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-600">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            disabled={busy || cases.length === 0}
            onClick={() => void submit()}
            className="min-h-[44px] flex-1 rounded-xl bg-slate-900 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Importing…' : `Import ${cases.length || ''} ${cases.length === 1 ? 'case' : 'cases'}`}
          </button>
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold cursor-pointer">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
