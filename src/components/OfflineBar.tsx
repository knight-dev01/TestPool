/**
 * Offline status for both products: says when there's no connection, and
 * lists what's saved on this device waiting to be sent.
 */
import {CloudOff, RefreshCw, Trash2} from 'lucide-react';
import {useState} from 'react';
import {discardOutboxEntry, flushOutbox, useOnline, useOutbox} from '../lib/offline.ts';

export function OfflineBar() {
  const online = useOnline();
  const outbox = useOutbox();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  if (online && outbox.length === 0) return null;
  const refused = outbox.filter((e) => e.lastError);
  return (
    <div
      role="status"
      className={`border-b px-4 py-2 text-xs sm:text-sm ${
        online ? 'border-sky-200 bg-sky-50 text-sky-900' : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1">
        {!online && <CloudOff className="h-4 w-4 shrink-0" />}
        <span className="font-semibold">
          {online
            ? `${outbox.length} saved ${outbox.length === 1 ? 'log is' : 'logs are'} waiting to be sent`
            : 'You’re offline.'}
        </span>
        {!online && (
          <span>
            You can still look around and log work: it’s kept on this device and sent when you’re back online
            {outbox.length ? ` (${outbox.length} waiting)` : ''}.
          </span>
        )}
        {outbox.length > 0 && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="font-semibold underline cursor-pointer">
            {open ? 'Hide' : 'See them'}
          </button>
        )}
        {online && outbox.length > 0 && (
          <button
            type="button"
            disabled={sending}
            onClick={async () => {
              setSending(true);
              await flushOutbox();
              setSending(false);
            }}
            className="inline-flex items-center gap-1 font-semibold underline disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${sending ? 'animate-spin' : ''}`} /> Send now
          </button>
        )}
      </div>
      {open && outbox.length > 0 && (
        <ul className="mx-auto mt-2 max-w-6xl space-y-1">
          {outbox.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate">
                {e.label}
                {e.files?.length ? ` · ${e.files.length} file${e.files.length === 1 ? '' : 's'}` : ''}
                <span className="ml-1 text-slate-500">· saved {new Date(e.createdAt).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})}</span>
              </span>
              {e.lastError && (
                <>
                  <span className="text-rose-700">Not accepted: {e.lastError}</span>
                  <button
                    type="button"
                    onClick={() => void discardOutboxEntry(e.id)}
                    className="inline-flex items-center gap-1 font-semibold text-rose-700 underline cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Discard
                  </button>
                </>
              )}
            </li>
          ))}
          {refused.length > 0 && (
            <li className="px-1 text-[11px] text-slate-600">
              A log is kept until it’s sent; if the server won’t take it (for example the day is closed), discard it.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
