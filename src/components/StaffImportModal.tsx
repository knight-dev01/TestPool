import {Copy, Upload, X} from 'lucide-react';
import {useState} from 'react';
import {createStaffAccountApi} from '../lib/api.ts';
import type {AuthUser, Campaign} from '../types/testpool.ts';

interface Row {
  name: string;
  email: string;
  password: string;
  status: 'pending' | 'ok' | 'error';
  message?: string;
}

/** 12-char password without look-alike characters. */
function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/** Accepts CSV/TSV or "Name <email>" lines; a header row is skipped. */
function parseList(text: string): Array<{name: string; email: string}> {
  const out: Array<{name: string; email: string}> = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const email = line.match(/[^\s,;<>"]+@[^\s,;<>"]+\.[^\s,;<>"]+/)?.[0];
    if (!email) continue; // header or junk
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const name =
      line
        .replace(email, '')
        .replace(/[<>",;\t]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ') || email.split('@')[0];
    out.push({name: name.slice(0, 60), email: key});
  }
  return out;
}

export function StaffImportModal({
  campaigns,
  onClose,
  onCreated,
}: {
  campaigns: Campaign[];
  onClose: () => void;
  onCreated: (result: {staff: AuthUser; campaign?: Campaign}) => void;
}) {
  const [text, setText] = useState('');
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? '');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const parsed = parseList(text);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) setText(await file.text());
  }

  async function runImport() {
    const initial: Row[] = parsed.map((p) => ({
      ...p,
      password: generatePassword(),
      status: 'pending',
    }));
    setRows(initial);
    setRunning(true);
    const next = [...initial];
    for (let i = 0; i < next.length; i++) {
      try {
        const res = await createStaffAccountApi({
          name: next[i].name,
          email: next[i].email,
          password: next[i].password,
          campaignId: campaignId || undefined,
        });
        next[i] = {...next[i], status: 'ok'};
        onCreated(res);
      } catch (err) {
        next[i] = {
          ...next[i],
          status: 'error',
          message: err instanceof Error ? err.message : 'Failed',
        };
      }
      setRows([...next]);
    }
    setRunning(false);
  }

  const created = rows?.filter((r) => r.status === 'ok') ?? [];
  const loginText = created
    .map((r) => `${r.name} — ${r.email} — password: ${r.password}`)
    .join('\n');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-import-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 spring-modal">
        <div className="flex items-center justify-between mb-4">
          <h2 id="staff-import-title" className="font-display text-lg font-bold text-slate-900">
            Import staff list
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!rows ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              One person per line: <span className="font-mono-num">Name, email</span>. Paste or upload a CSV.
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              placeholder={'Ifet Great, ifet@company.com\nTester Two, two@company.com'}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono-num focus:outline-none focus:border-slate-900"
            />
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                Upload CSV
                <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => void handleFile(e)} className="sr-only" />
              </label>
              <span className="text-xs font-semibold text-slate-600">
                {parsed.length} {parsed.length === 1 ? 'person' : 'people'} found
              </span>
            </div>
            {campaigns.length > 0 && (
              <div>
                <label htmlFor="import-campaign" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Add to campaign
                </label>
                <select
                  id="import-campaign"
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  className="w-full min-h-[44px] px-3 border border-slate-300 rounded-xl text-sm bg-white"
                >
                  <option value="">None (accounts only)</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              disabled={parsed.length === 0}
              onClick={() => void runImport()}
              className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              Create {parsed.length || ''} accounts
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="divide-y divide-slate-100 text-sm">
              {rows.map((r) => (
                <li key={r.email} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{r.name}</div>
                    <div className="text-xs text-slate-500 truncate">{r.email}</div>
                    {r.message && <div className="text-xs text-rose-600">{r.message}</div>}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                      r.status === 'ok'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.status === 'error'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.status === 'ok' ? 'Created' : r.status === 'error' ? 'Failed' : '…'}
                  </span>
                </li>
              ))}
            </ul>
            {!running && created.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <p className="text-xs font-semibold text-amber-900">
                  Copy these logins now — passwords aren't shown again.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(loginText);
                    setCopied(true);
                  }}
                  className="w-full min-h-[44px] bg-white border border-amber-300 rounded-xl text-sm font-semibold text-slate-900 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  {copied ? 'Copied' : `Copy ${created.length} logins`}
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={running}
              onClick={onClose}
              className="w-full min-h-[46px] bg-slate-900 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {running ? 'Creating…' : 'Done'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
