import {Check, Copy, ExternalLink, Info} from 'lucide-react';
import {useState} from 'react';
import type {TesterInfo} from '../types/testpool.ts';

/** What the admin shared for testers: notes (logins, steps) and links. */
export function TesterInfoCard({info}: {info?: TesterInfo}) {
  const [copied, setCopied] = useState(false);
  if (!info || (!info.notes.trim() && info.links.length === 0)) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-slate-900" />
          <h2 className="font-display text-base font-bold text-slate-900">Info for testers</h2>
        </div>
        {info.notes.trim() && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(info.notes);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
            className="min-h-[34px] px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
      {info.notes.trim() && (
        <pre className="whitespace-pre-wrap break-words font-mono-num text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-64 overflow-y-auto">
          {info.notes}
        </pre>
      )}
      {info.links.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {info.links.map((l) => (
            <li key={`${l.label}-${l.url}`}>
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
              >
                {l.label || new URL(l.url).host}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Admin editor for TesterInfo (Settings). */
export function TesterInfoEditor({
  value,
  onChange,
  inputClass,
}: {
  value: TesterInfo;
  onChange: (v: TesterInfo) => void;
  inputClass: string;
}) {
  const setLink = (i: number, patch: Partial<{label: string; url: string}>) =>
    onChange({...value, links: value.links.map((l, j) => (j === i ? {...l, ...patch} : l))});
  return (
    <div className="space-y-3">
      <textarea
        rows={5}
        value={value.notes}
        onChange={(e) => onChange({...value, notes: e.target.value})}
        placeholder={'Test login: qa@example.com / Test1234\nTest card: 4242 4242 4242 4242\nFocus today: checkout flow'}
        className={`${inputClass} min-h-[120px] py-2 font-mono-num`}
      />
      <p className="text-[11px] text-slate-500">
        Every tester in this campaign sees this. Use test accounts only, never real passwords.
      </p>
      <div className="space-y-2">
        {value.links.map((l, i) => (
          <div key={i} className="grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] gap-2">
            <input
              value={l.label}
              onChange={(e) => setLink(i, {label: e.target.value})}
              placeholder="Label (e.g. Staging)"
              className={inputClass}
            />
            <input
              value={l.url}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setLink(i, {url: e.target.value.replace(/\s+/g, '')})}
              placeholder="https://… or localhost:3000"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => onChange({...value, links: value.links.filter((_, j) => j !== i)})}
              className="min-h-[40px] px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer"
            >
              Remove
            </button>
          </div>
        ))}
        {value.links.length < 15 && (
          <button
            type="button"
            onClick={() => onChange({...value, links: [...value.links, {label: '', url: ''}]})}
            className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-dashed border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
          >
            + Add link
          </button>
        )}
      </div>
    </div>
  );
}
