import {Check} from 'lucide-react';
import {useEffect, useState} from 'react';
import {getCompanyWhatsappApi, setCompanyWhatsappApi} from '../lib/api.ts';

/**
 * Admins: the company's WhatsApp line (the boss, an HR or support desk).
 * Any admin in the company can set it; the whole team gets a "Chat on
 * WhatsApp" button for it, listed before individual admins.
 */
export function CompanyWhatsAppCard() {
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const [saved, setSaved] = useState<{number: string; label: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    getCompanyWhatsappApi()
      .then((v) => {
        setSaved(v);
        setNumber(v.number);
        setLabel(v.label);
      })
      .catch(() => {});
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const v = await setCompanyWhatsappApi(number.trim(), label.trim());
      setSaved(v);
      setNumber(v.number);
      setLabel(v.label);
      setDone(true);
      window.setTimeout(() => setDone(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  const changed = !saved || saved.number !== number.trim() || saved.label !== label.trim();
  const input =
    'w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  return (
    <form onSubmit={save} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Company WhatsApp</h3>
        <p className="text-xs text-slate-500">
          Your team gets a “Chat on WhatsApp” button to follow up here. Any admin can change it.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="tel"
          inputMode="tel"
          aria-label="Company WhatsApp number"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="+234 803 123 4567"
          className={input}
        />
        <input
          type="text"
          aria-label="Who answers it"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Who answers? e.g. Ada (MD), HR desk"
          maxLength={40}
          className={input}
        />
      </div>
      {error && <p className="text-xs font-semibold text-rose-600" role="alert">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !changed}
          className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {done ? <Check className="w-4 h-4" /> : null}
          {done ? 'Saved' : busy ? 'Saving…' : 'Save'}
        </button>
        {saved?.number && (
          <span className="text-xs text-slate-500">Leave the number empty and save to remove it.</span>
        )}
      </div>
    </form>
  );
}
