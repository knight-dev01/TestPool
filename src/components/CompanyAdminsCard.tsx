import {Check, Copy, ShieldCheck, Trash2, UserPlus} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  addCompanyAdminApi,
  type CompanyAdmin,
  fetchCompanyAdminsApi,
  removeCompanyAdminApi,
} from '../lib/api.ts';

function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/** Admins of this company. The main admin can add or remove co-admins. */
export function CompanyAdminsCard() {
  const [admins, setAdmins] = useState<CompanyAdmin[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{text: string; driveShared: boolean} | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    try {
      const data = await fetchCompanyAdminsApi();
      setAdmins(data.admins);
      setCanEdit(data.canEdit);
    } catch {
      // card stays empty
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const password = generatePassword();
    try {
      const res = await addCompanyAdminApi({name: name.trim(), email: email.trim(), password});
      setCreated({
        text: `TestPool admin login\n${window.location.origin}\nEmail: ${res.admin.email}\nPassword: ${password}`,
        driveShared: res.driveShared,
      });
      setName('');
      setEmail('');
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add admin');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(a: CompanyAdmin) {
    setBusy(true);
    setError('');
    try {
      await removeCompanyAdminApi(a.uid);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove admin');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-900" />
          <h2 className="font-display text-base font-bold text-slate-900">Admins</h2>
        </div>
        {canEdit && !showForm && (
          <button
            type="button"
            onClick={() => {
              setShowForm(true);
              setCreated(null);
            }}
            className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add admin
          </button>
        )}
      </div>
      <p className="text-xs text-slate-600">
        Admins manage all campaigns and get the company Drive folder.
      </p>

      <ul className="divide-y divide-slate-100">
        {admins.map((a) => (
          <li key={a.uid} className="py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                {a.name}
                {a.isPrimary && (
                  <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800">
                    Main
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 truncate">{a.email}</div>
            </div>
            {canEdit && !a.isPrimary && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemove(a)}
                aria-label={`Remove ${a.name}`}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </li>
        ))}
      </ul>

      {showForm && (
        <form onSubmit={(e) => void handleAdd(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
            className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl text-sm"
          />
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl text-sm"
          />
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Adding…' : 'Add admin'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[40px] px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {created && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
          <p className="text-xs font-semibold text-emerald-800">
            Admin added.{created.driveShared ? ' Drive folder shared with them.' : ''} Send them
            their login (shown once):
          </p>
          <pre className="text-xs font-mono-num whitespace-pre-wrap text-slate-800">{created.text}</pre>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(created.text);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            }}
            className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy login'}
          </button>
        </div>
      )}

      {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
    </div>
  );
}
