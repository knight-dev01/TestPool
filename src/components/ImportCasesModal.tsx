/**
 * Import test cases (Word, Excel, CSV, or AI-made JSON) and share them out
 * to testers as assigned cases.
 */
import {Check, Copy, FileUp, Sparkles, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  buildAiImportPrompt,
  type CaseField,
  CasesJsonError,
  QAT_JSON_EXAMPLE,
  guessMapping,
  type ImportedCase,
  type ParsedDoc,
  type CaseImportSource,
  casesNotInDocument,
  documentParts,
  titleIssues,
  type TitleIssue,
  idsMissingFromCases,
  normCaseTitle,
  uncoveredLines,
  parseCasesJsonFull,
  qualifiedCaseId,
  parseImportFile,
  sha256Hex,
  rowsToCases,
} from '../lib/docImport.ts';
import type {Tester} from '../types/testpool.ts';

const FIELD_LABEL: Record<CaseField, string> = {
  caseId: 'Case ID',
  title: 'Title',
  module: 'Module',
  steps: 'Steps',
  expected: 'Expected result',
  details: 'Summary / notes',
  prerequisite: 'Pre-condition',
  inputs: 'Test data',
  postCondition: 'Post-condition',
  dependencies: 'Dependencies',
  assignee: 'Tester (name)',
  quote: 'Quote from document',
  ignore: '— skip —',
};

type Split = 'one' | 'round' | 'each' | 'file';

export function ImportCasesModal({
  testers,
  existingCases = [],
  knownShas = [],
  onClose,
  onImport,
}: {
  testers: Tester[];
  /** Cases already in the campaign, for honest preview badges. */
  existingCases?: Array<{caseId?: string; sourceCaseId?: string; title: string; module?: string}>;
  /** Fingerprints of documents imported before (same-document re-imports update). */
  knownShas?: string[];
  onClose: () => void;
  onImport: (rows: (ImportedCase & {testerId: string})[], source: CaseImportSource) => Promise<void>;
}) {
  const people = testers.filter((t) => t.role !== 'admin');
  const [mode, setMode] = useState<'file' | 'ai' | 'manual'>('file');
  const [doc, setDoc] = useState<ParsedDoc | null>(null);
  const [tableIdx, setTableIdx] = useState(0);
  const [mapping, setMapping] = useState<CaseField[]>([]);
  const [jsonCases, setJsonCases] = useState<ImportedCase[] | null>(null);
  // What the AI said about the document, and our check of it.
  const [jsonMeta, setJsonMeta] = useState<{document: string; totalCases: number; parts?: number} | null>(null);
  // missing: quotes not in the document (made up); missingIds / uncovered:
  // what the document has that no case covers (skipped).
  const [check, setCheck] = useState<{
    name: string;
    sha256: string;
    missing: {index: number; caseId?: string; quote: string}[];
    missingIds: string[];
    uncovered: string[];
    /** Titles that differ from the document's title column, or don't match what it says for the case. */
    titles: {differs: TitleIssue[]; unrelated: TitleIssue[]};
  } | null>(null);
  const [idsOk, setIdsOk] = useState(false);
  const [titlesOk, setTitlesOk] = useState(false);
  const [checking, setChecking] = useState(false);
  const [skipCheck, setSkipCheck] = useState(false);
  // A Word/Excel/CSV table file is its own source: fingerprinted when picked.
  const [tableSource, setTableSource] = useState<{name: string; sha256: string} | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [split, setSplit] = useState<Split>('round');
  const [oneTester, setOneTester] = useState(people[0]?.id ?? '');
  const [roundTesters, setRoundTesters] = useState<Set<string>>(new Set(people.map((t) => t.id)));
  const [perCase, setPerCase] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'prompt' | 'format' | null>(null);
  const aiPrompt = useMemo(() => buildAiImportPrompt(people.map((t) => t.name)), [people]);
  const copy = (what: 'prompt' | 'format', text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(what);
    window.setTimeout(() => setCopied(null), 2000);
  };
  /** A JSON (or other) problem: one line, or the full list for strict JSON. */
  const showError = (e: unknown, fallback: string) => {
    if (e instanceof CasesJsonError) {
      setError('The JSON doesn’t match the TestPool format, so nothing was imported. Fix these and try again:');
      setProblems(e.problems);
    } else {
      setError(e instanceof Error ? e.message : fallback);
      setProblems([]);
    }
  };

  const table = doc?.tables[tableIdx];
  const cases: ImportedCase[] = useMemo(() => {
    if (jsonCases) return jsonCases;
    if (table) return rowsToCases(table, mapping);
    return [];
  }, [jsonCases, table, mapping]);

  // "As in the file": every case names a tester we know (case-insensitive name).
  const byName = useMemo(() => new Map(people.map((t) => [t.name.trim().toLowerCase(), t.id])), [people]);
  const fileAssignees = cases.map((c) => (c.assignee ? byName.get(c.assignee.trim().toLowerCase()) ?? '' : ''));
  const fileHasAssignees = cases.length > 0 && cases.every((c) => c.assignee);
  const unknownNames = [...new Set(cases.filter((c, i) => c.assignee && !fileAssignees[i]).map((c) => c.assignee as string))];
  const assignees = useMemo(() => {
    const round = people.filter((t) => roundTesters.has(t.id)).map((t) => t.id);
    return cases.map((c, i) =>
      split === 'file'
        ? (c.assignee ? byName.get(c.assignee.trim().toLowerCase()) ?? '' : '')
        : split === 'one'
          ? oneTester
          : split === 'round'
            ? round[i % Math.max(1, round.length)]
            : perCase[i] || '',
    );
  }, [cases, split, oneTester, roundTesters, perCase, people, byName]);

  // What will happen to each case: skipped (exact ID + title already in),
  // updated (same document, wording corrected), or imported under a qualified
  // ID (same document ID, different test). Mirrors the server import rules.
  const caseBadges = useMemo(() => {
    const currentSha = check?.sha256 || tableSource?.sha256 || '';
    const sameDocument = Boolean(currentSha && knownShas.includes(currentSha));
    const documentName = check?.name || tableSource?.name || jsonMeta?.document || 'Imported cases';
    const baseOf = (e: {caseId?: string; sourceCaseId?: string}) =>
      (e.sourceCaseId || e.caseId || '').trim().toLowerCase();
    // Same rule as the server: ID + title, and module when both sides have one.
    const known = existingCases.map((e) => ({base: baseOf(e), title: normCaseTitle(e.title), module: normCaseTitle(e.module || '')}));
    const isExact = (base: string, title: string, module: string) =>
      known.some((k) => k.base === base && k.title === title && (!k.module || !module || k.module === module));
    const baseIds = new Set(known.map((k) => k.base).filter(Boolean));
    const taken = new Set(existingCases.map((e) => (e.caseId || '').trim().toLowerCase()).filter(Boolean));
    return cases.map((c) => {
      const base = (c.caseId || '').trim().toLowerCase();
      const title = normCaseTitle(c.title || '');
      const module = normCaseTitle(c.module || '');
      let badge: string | null = null;
      if (base && isExact(base, title, module)) {
        badge = sameDocument ? '↻ May update wording' : 'Skipped — already in';
      } else if (base && sameDocument && baseIds.has(base)) {
        badge = '↻ Updates existing';
      } else if (base && (baseIds.has(base) || taken.has(base))) {
        const q = qualifiedCaseId(documentName, c.caseId || '', taken);
        badge = `Imports as ${q}`;
        taken.add(q.toLowerCase());
      }
      if (base) {
        known.push({base, title, module});
        baseIds.add(base);
        taken.add(base);
      }
      return badge;
    });
  }, [cases, check, tableSource, jsonMeta, existingCases, knownShas]);

  function applyJsonCases(list: ImportedCase[], meta: {document: string; totalCases: number; parts?: number}) {
    setJsonCases(list);
    setJsonMeta(meta);
    setCheck(null);
    setIdsOk(false);
    setTitlesOk(false);
    setSkipCheck(false);
    // A file that says who tests each case is used as it is.
    if (list.length && list.every((c) => c.assignee)) setSplit('file');
    else if (split === 'file') setSplit('round');
  }

  async function pickFile(file: File) {
    setError('');
    setProblems([]);
    setDoc(null);
    setJsonCases(null);
    setJsonMeta(null);
    setCheck(null);
    setTableSource(null);
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const full = parseCasesJsonFull(await file.text());
        applyJsonCases(full.cases, {document: full.document, totalCases: full.totalCases, parts: full.parts});
        return;
      }
      const parsed = await parseImportFile(file);
      if ('cases' in parsed) return;
      setTableSource({name: file.name, sha256: await sha256Hex(file)});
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
      showError(e, 'Could not read the file');
    }
  }

  async function checkAgainst(file: File) {
    if (!jsonCases) return;
    setChecking(true);
    setError('');
    setProblems([]);
    try {
      const [parts, sha256] = await Promise.all([documentParts(file), sha256Hex(file)]);
      const text = parts.text;
      setCheck({
        name: file.name,
        sha256,
        missing: casesNotInDocument(jsonCases, text),
        missingIds: idsMissingFromCases(text, jsonCases),
        uncovered: uncoveredLines(text, jsonCases),
        titles: titleIssues(jsonCases, parts),
      });
      setIdsOk(false);
      setTitlesOk(false);
    } catch (e) {
      setCheck(null);
      setError(e instanceof Error ? e.message : 'Could not read the document');
    } finally {
      setChecking(false);
    }
  }

  /** Replace the AI's titles with the document's own, where they differ. */
  function applyDocumentTitles() {
    if (!jsonCases || !check) return;
    const fix = new Map(check.titles.differs.map((d) => [d.index, d.docTitle!]));
    setJsonCases(jsonCases.map((c, i) => (fix.has(i) ? {...c, title: fix.get(i)!} : c)));
    setCheck({...check, titles: {...check.titles, differs: []}});
  }

  async function submit() {
    if (cases.length === 0) return setError('No cases to import yet.');
    if (split === 'file' && unknownNames.length) {
      return setError(`These testers aren’t in this campaign: ${unknownNames.join(', ')}. Fix the names or share the cases out another way.`);
    }
    if (assignees.some((a) => !a)) return setError('Choose a tester for every case.');
    if (jsonCases && check && check.missing.length) {
      return setError(`${check.missing.length} ${check.missing.length === 1 ? 'case wasn’t' : 'cases weren’t'} found in ${check.name}, so nothing was imported. Ask the AI again or fix the quotes.`);
    }
    if (jsonCases && check && check.missingIds.length && !idsOk) {
      return setError(`${check.name} has ${check.missingIds.length} case ${check.missingIds.length === 1 ? 'ID' : 'IDs'} the JSON leaves out, so nothing was imported. Ask the AI for the missing cases, or tick that they aren’t test cases.`);
    }
    if (jsonCases && check && check.titles.differs.length && !titlesOk) {
      return setError(`${check.titles.differs.length} ${check.titles.differs.length === 1 ? 'title differs' : 'titles differ'} from ${check.name}, so nothing was imported. Use the document’s titles, or tick to keep the AI’s.`);
    }
    const source: CaseImportSource = jsonCases
      ? {
          document: check?.name || jsonMeta?.document || 'JSON',
          ...(check ? {sha256: check.sha256} : {}),
          totalCases: jsonMeta?.totalCases ?? cases.length,
          verified: Boolean(check && check.missing.length === 0),
          method: 'json',
        }
      : {
          document: tableSource?.name || 'Imported table',
          ...(tableSource ? {sha256: tableSource.sha256} : {}),
          totalCases: cases.length,
          verified: Boolean(tableSource),
          method: 'table',
        };
    setBusy(true);
    setError('');
    try {
      await onImport(cases.map((c, i) => ({...c, testerId: assignees[i]})), source);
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

        {/* The ways to add cases, each with what it's best for and its trade-off. */}
        <p className="mb-2 text-xs font-semibold text-slate-600">How do you want to add the cases?</p>
        <div className="mb-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="How to add cases">
          {(
            [
              {
                key: 'file',
                title: 'Upload a table (Word, Excel, CSV)',
                best: 'Documents that already list cases in a table.',
                trade: 'Needs a real table; paragraphs and bullet lists can’t be read.',
                tracked: 'Read straight from the file, fingerprint kept.',
              },
              {
                key: 'ai',
                title: 'Let an AI read any document',
                best: 'Any document, even rough: paragraphs, checklists, notes, acceptance criteria. Best results with Google Gemini — choose Gemini.',
                trade: 'An AI can miss or invent cases. Checking against the document catches both. PDFs can’t be checked here.',
                tracked: '“Checked against the document” when you upload it, otherwise “From AI, not checked”.',
              },
              {
                key: 'manual',
                title: 'One by one',
                best: 'A handful of cases, or cases with files, per tester.',
                trade: 'Slow for long lists.',
                tracked: 'Each case is assigned by name, with its date.',
              },
            ] as const
          ).map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={mode === o.key}
              onClick={() => setMode(o.key)}
              className={`rounded-xl border p-3 text-left cursor-pointer ${
                mode === o.key ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <span className="block text-sm font-bold text-slate-900">{o.title}</span>
              <span className="mt-1 block text-[11px] text-slate-700">
                <strong>Best for:</strong> {o.best}
              </span>
              <span className="block text-[11px] text-slate-600">
                <strong>Trade-off:</strong> {o.trade}
              </span>
              <span className="block text-[11px] text-emerald-800">
                <strong>Tracked as:</strong> {o.tracked}
              </span>
            </button>
          ))}
        </div>

        {mode === 'manual' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            Close this window and open the campaign’s <strong>Overview</strong> page. Under <strong>Assignments</strong>, open a
            tester and add cases one at a time, with any files they need. Each case counts as that day’s Additions on the QAT
            sheet.
          </div>
        )}

        {mode === 'manual' ? null : mode === 'file' ? (
          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center hover:border-slate-400">
            <input
              type="file"
              accept=".docx,.xlsx,.csv"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && void pickFile(e.target.files[0])}
            />
            <FileUp className="mx-auto h-6 w-6 text-slate-500" />
            <span className="mt-1 block text-sm font-semibold text-slate-800">Choose a Word, Excel or CSV file</span>
            <span className="block text-xs text-slate-500">Cases are read from the table in the document.</span>
          </label>
        ) : (
          <div className="space-y-3">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>Copy the AI instruction (it contains the exact format).</li>
              <li>
                Give it to <strong>Google Gemini</strong> with your document attached — we recommend choosing Gemini for
                this; it follows the format most reliably. ChatGPT or Claude also work if you already use them.
              </li>
              <li>Paste the JSON it returns below (or upload it as a .json file), then check it against the document.</li>
            </ol>
            <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">
              Any document works: a test case table, a test script, a checklist, bullet points, notes or acceptance
              criteria. The AI turns each check into a case and fills in the pre-condition, test data, steps, expected
              result and post-condition from what the document says. Over 100 cases, it answers in parts: reply
              “next part” until it has sent them all, then paste every part below, one after another.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copy('prompt', aiPrompt)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white cursor-pointer"
              >
                {copied === 'prompt' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'prompt' ? 'Copied' : 'Copy AI instruction'}
              </button>
            </div>
            <details className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              <summary className="cursor-pointer font-semibold">See the TestPool JSON format</summary>
              <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{QAT_JSON_EXAMPLE}</pre>
              <p className="mt-2">
                Required: <code>format</code>, and for each case <code>caseId</code> and <code>title</code>. Optional:{' '}
                <code>module</code>, <code>summary</code>, <code>precondition</code>, <code>testData</code>, <code>steps</code> (a list),{' '}
                <code>expected</code>, <code>postcondition</code>, <code>dependencies</code>, <code>assignee</code> (a tester’s exact name),
                and for checking against a document <code>document</code>, <code>totalCases</code> and a <code>quote</code> per case.
                A long document can come as several parts, each with <code>part</code> and <code>parts</code>. Any other key is refused.
              </p>
            </details>
            <textarea
              rows={6}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder={'{ "format": "testpool-qat-v3", "cases": [ … ] }   (paste every part, one after another)'}
              aria-label="JSON from the AI"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setProblems([]);
                  setDoc(null);
                  try {
                    const full = parseCasesJsonFull(jsonText);
                    applyJsonCases(full.cases, {document: full.document, totalCases: full.totalCases, parts: full.parts});
                  } catch (e) {
                    setJsonCases(null);
                    showError(e, 'Could not read the JSON');
                  }
                }}
                className="min-h-[40px] rounded-xl border border-slate-300 px-4 text-sm font-semibold cursor-pointer"
              >
                Check and read the JSON
              </button>
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-sm font-semibold">
                <FileUp className="h-4 w-4" /> Upload .json
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => e.target.files?.[0] && void pickFile(e.target.files[0])}
                />
              </label>
            </div>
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

        {jsonCases && (
          <section className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-bold text-slate-900">
              {jsonCases.length} {jsonCases.length === 1 ? 'case' : 'cases'} ready
              {jsonMeta?.document ? ` from ${jsonMeta.document}` : ''}
              {jsonMeta?.parts && jsonMeta.parts > 1 ? ` (${jsonMeta.parts} parts joined)` : ''}
            </p>
            <p className="text-xs text-slate-600">
              Upload the document you gave the AI (.docx, .xlsx or .txt): every case’s quote is looked up in it, so nothing
              made up gets in; every title is checked against the document’s title column (or, without one, against what it says for that case); case IDs in the document that the JSON leaves out are listed, and so are checks no case
              covers, so you can see what the AI skipped. The import is recorded as <strong>checked</strong> with the file’s
              fingerprint. For a PDF or scan you can import without it; it’s recorded as “From AI, not checked”.
            </p>
            <label className="mt-3 inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold">
              <FileUp className="h-4 w-4" /> {checking ? 'Checking…' : check ? 'Check another file' : 'Check against a document (optional)'}
              <input
                type="file"
                accept=".docx,.xlsx,.txt,.md,.csv"
                className="sr-only"
                disabled={checking}
                onChange={(e) => {
                  if (e.target.files?.[0]) void checkAgainst(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {check &&
              (check.missing.length === 0 ? (
                <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  <Check className="mr-1 inline h-4 w-4" />
                  All {jsonCases.length} cases were found in {check.name}. Fingerprint {check.sha256.slice(0, 12)}…
                </p>
              ) : (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <p className="font-semibold">
                    {check.missing.length} of {jsonCases.length} cases weren’t found in {check.name}:
                  </p>
                  <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5">
                    {check.missing.slice(0, 30).map((m) => (
                      <li key={m.index}>
                        Case {m.index + 1}
                        {m.caseId ? ` (${m.caseId})` : ''}: “{m.quote}”
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            {check && check.titles.differs.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <p className="font-semibold">
                  {check.titles.differs.length} of {jsonCases.length} titles differ from the title column in {check.name}:
                </p>
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                  {check.titles.differs.slice(0, 60).map((d) => (
                    <li key={d.index}>
                      <span className="font-mono-num font-bold">{d.caseId || `Case ${d.index + 1}`}</span>: AI “{d.title}” → document “{d.docTitle}”
                    </li>
                  ))}
                  {check.titles.differs.length > 60 && <li>…and {check.titles.differs.length - 60} more</li>}
                </ul>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={applyDocumentTitles}
                    className="min-h-[36px] rounded-lg bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800 cursor-pointer"
                  >
                    Use the document’s titles
                  </button>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" className="accent-rose-600" checked={titlesOk} onChange={(e) => setTitlesOk(e.target.checked)} />
                    <span>Keep the AI’s titles</span>
                  </label>
                </div>
              </div>
            )}
            {check && check.titles.differs.length === 0 && check.titles.unrelated.length > 0 && (
              <details className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" open={check.titles.unrelated.length <= 5}>
                <summary className="cursor-pointer font-semibold">
                  {check.titles.unrelated.length} {check.titles.unrelated.length === 1 ? 'title doesn’t' : 'titles don’t'} seem to match what {check.name} says for that case — have a look
                </summary>
                <p className="mt-1">
                  The document has no title column, so the AI wrote the titles. These use words that aren’t in that case’s part of the
                  document. If one is wrong, ask the AI: “The title of … doesn’t match the document. Use the document’s words.”
                </p>
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                  {check.titles.unrelated.slice(0, 60).map((u) => (
                    <li key={u.index}>
                      <span className="font-mono-num font-bold">{u.caseId || `Case ${u.index + 1}`}</span>: “{u.title}”
                      <span className="block text-amber-800/80">Document: {u.context}</span>
                    </li>
                  ))}
                  {check.titles.unrelated.length > 60 && <li>…and {check.titles.unrelated.length - 60} more</li>}
                </ul>
              </details>
            )}
            {check && check.missingIds.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <p className="font-semibold">
                  {check.name} has {check.missingIds.length} case {check.missingIds.length === 1 ? 'ID' : 'IDs'} the JSON leaves out:
                </p>
                <p className="mt-1 max-h-24 overflow-y-auto font-mono-num">{check.missingIds.join(', ')}</p>
                <p className="mt-1">Ask the AI: “You missed these cases: … Add them in the same format.” Then paste the full JSON again.</p>
                <label className="mt-2 flex cursor-pointer items-start gap-2">
                  <input type="checkbox" className="mt-0.5 accent-rose-600" checked={idsOk} onChange={(e) => setIdsOk(e.target.checked)} />
                  <span>I’ve looked: these aren’t test cases (for example, references to another document). Import without them.</span>
                </label>
              </div>
            )}
            {check && check.uncovered.length > 0 && (
              <details className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <summary className="cursor-pointer font-semibold">
                  {check.uncovered.length} {check.uncovered.length === 1 ? 'line looks' : 'lines look'} like a check no case covers — have a look
                </summary>
                <p className="mt-1">
                  Numbered or bulleted items and “verify / should / must …” lines that no case quotes or matches. Some may be
                  notes rather than cases. If any are cases, ask the AI to add them.
                </p>
                <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5">
                  {check.uncovered.slice(0, 60).map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                  {check.uncovered.length > 60 && <li>…and {check.uncovered.length - 60} more</li>}
                </ul>
              </details>
            )}
          </section>
        )}

        {cases.length > 0 && (
          <div className="mt-5 space-y-3">
            <p className="text-sm font-bold text-slate-900">
              {cases.length} {cases.length === 1 ? 'case' : 'cases'} found. Who tests them?
            </p>
            <div className="flex flex-wrap gap-2">
              {fileHasAssignees && (
                <button type="button" onClick={() => setSplit('file')} className={chip(split === 'file')}>As in the file</button>
              )}
              <button type="button" onClick={() => setSplit('round')} className={chip(split === 'round')}>Share out evenly</button>
              <button type="button" onClick={() => setSplit('one')} className={chip(split === 'one')}>All to one tester</button>
              <button type="button" onClick={() => setSplit('each')} className={chip(split === 'each')}>Choose per case</button>
            </div>
            {split === 'file' && unknownNames.length > 0 && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                Not in this campaign: {unknownNames.join(', ')}. Use a tester’s exact name, or pick another way to share the cases.
              </p>
            )}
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
                  {caseBadges[i] && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        caseBadges[i]!.startsWith('Imports as')
                          ? 'bg-amber-100 text-amber-800'
                          : caseBadges[i]!.startsWith('↻')
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {caseBadges[i]}
                    </span>
                  )}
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

        {error && (
          <div role="alert" className="mt-3 text-sm text-rose-700">
            <p className="font-semibold">{error}</p>
            {problems.length > 0 && (
              <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs">
                {problems.slice(0, 50).map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
                {problems.length > 50 && <li>…and {problems.length - 50} more</li>}
              </ul>
            )}
          </div>
        )}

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
