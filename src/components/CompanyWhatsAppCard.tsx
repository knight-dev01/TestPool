import {Check, Plus, Trash2} from 'lucide-react';
import {useEffect, useState} from 'react';
import {getCompanyLinesApi, setCompanyLinesApi} from '../lib/api.ts';
import type {CompanyLine} from '../types/testpool.ts';

const MAX_LINES = 5;

/**
 * Admins: the company's labelled WhatsApp numbers for reporting work (the
 * boss, a daily-reports line, IT support…). Any admin in the company can set
 * them. Staff get a "Chat on WhatsApp" button for each, on Team Work boards
 * and their home; each button opens a chat with that number.
 */
export function CompanyWhatsAppCard() {
  const [lines, setLines] = useState<CompanyLine[]>([]);
  const [saved, setSaved] = useState<CompanyLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    getCompanyLinesApi()
      .then((v) => {
        setSaved(v);
        setLines(v.length ? v : [{number: '', label: ''}]);
      })
      .catch(() => {});
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const v = await setCompanyLinesApi(
        lines.map((l) => ({number: l.number.trim(), label: l.label.trim()})).filter((l) => l.number),
      );
      setSaved(v);
      setLines(v.length ? v : [{number: '', label: ''}]);
      setDone(true);
      window.setTimeout(() => setDone(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  const clean = (ls: CompanyLine[]) =>
    JSON.stringify(ls.map((l) => [l.number.trim(), l.label.trim()]).filter(([n]) => n));
  const changed = !saved || clean(saved) !== clean(lines);
  const input =
    'w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900';
  const set = (i: number, patch: Partial<CompanyLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? {...l, ...patch} : l)));

  return (
    <form onSubmit={save} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Company WhatsApp numbers</h3>
        <p className="text-xs text-slate-500">
          For reporting work. Your staff see a “Chat on WhatsApp” button for each number on their Team Work boards and
          their home page. Any admin can change these.
        </p>
      </div>
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              type="text"
              aria-label={`Label for number ${i + 1}`}
              value={l.label}
              onChange={(e) => set(i, {label: e.target.value})}
              placeholder="Label, e.g. Daily reports"
              maxLength={40}
              className={input}
            />
            <div className="flex gap-2 sm:contents">
              <input
                type="tel"
                inputMode="tel"
                aria-label={`WhatsApp number ${i + 1}`}
                value={l.number}
                onChange={(e) => set(i, {number: e.target.value})}
                placeholder="+234 803 123 4567"
                className={input}
              />
              <button
                type="button"
                aria-label={`Remove number ${i + 1}`}
                onClick={() =>
                  setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [{number: '', label: ''}]))
                }
                className="min-h-[42px] shrink-0 rounded-xl border border-slate-200 px-3 text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs font-semibold text-rose-600" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={busy || !changed}
          className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {done ? <Check className="w-4 h-4" /> : null}
          {done ? 'Saved' : busy ? 'Saving…' : 'Save'}
        </button>
        {lines.length < MAX_LINES && (
          <button
            type="button"
            onClick={() => setLines((ls) => [...ls, {number: '', label: ''}])}
            className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add a number
          </button>
        )}
      </div>
    </form>
  );
}
