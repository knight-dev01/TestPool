/**
 * Workpool's own profile panel: name, avatar and (admins) WhatsApp number.
 * Same account as TestPool, edited here without leaving Workpool.
 */
import {Check, Shuffle} from 'lucide-react';
import {useState} from 'react';
import {randomAvatarSeed, Avatar} from '../Avatar.tsx';
import {Spinner} from '../CuteLoader.tsx';
import {updateProfile, useAuth} from '../../lib/auth.ts';
import {ErrorNote, inputCls, labelCls, primaryBtn, secondaryBtn, Sheet} from './WorkUi.tsx';

export function WorkpoolProfileSheet({onClose}: {onClose: () => void}) {
  const {user} = useAuth();
  const isAdmin = user?.accountRole === 'admin';
  const [name, setName] = useState(user?.name ?? '');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp ?? '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Add your name.');
    setBusy(true);
    setError('');
    try {
      await updateProfile({name: name.trim(), ...(isAdmin ? {whatsapp: whatsapp.trim()} : {})});
      setDone(true);
      window.setTimeout(onClose, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;
  return (
    <Sheet title="My profile" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center gap-3">
          <Avatar seed={user.avatarSeed} fallback={user.uid} size={56} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-900">{user.email}</p>
            <p className="text-xs text-slate-500">
              {isAdmin ? 'Admin' : 'Staff'}
              {user.companyName ? ` · ${user.companyName}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void updateProfile({avatarSeed: randomAvatarSeed()}).catch(() => {})}
            className={`${secondaryBtn} min-h-[40px] px-3`}
            aria-label="New avatar"
            title="New avatar"
          >
            <Shuffle className="h-4 w-4" />
          </button>
        </div>
        <div>
          <label htmlFor="wp-name" className={labelCls}>Your name</label>
          <input id="wp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} />
        </div>
        {isAdmin && (
          <div>
            <label htmlFor="wp-wa" className={labelCls}>Your WhatsApp number (optional)</label>
            <input
              id="wp-wa"
              type="tel"
              inputMode="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+234 803 123 4567"
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-slate-500">Staff get a “Chat on WhatsApp” button for you. Leave empty to hide it.</p>
          </div>
        )}
        <p className="text-[11px] text-slate-500">One account for your company: the same sign-in works in Workpool and TestPool.</p>
        <ErrorNote message={error} />
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Check className="h-4 w-4" />} {done ? 'Saved' : 'Save'}
        </button>
      </form>
    </Sheet>
  );
}
