/**
 * Poolie: the admin's assistant for one campaign. Ask in plain words; any
 * change Poolie suggests is listed log by log and only happens when the admin
 * taps Confirm (then it runs through the normal admin actions, marked
 * "via assistant" in each log's history).
 */
import {Check, Loader2, Send, Sparkles, Trash2, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {askAssistantApi, assistantStatusApi, runAdminActionApi} from '../lib/api.ts';
import {ASSISTANT_NAME, type AssistantChatMessage, type AssistantProposal} from '../lib/assistantTypes.ts';
import type {Campaign} from '../types/testpool.ts';

const POOLIE = ASSISTANT_NAME;

type Entry =
  | {role: 'user' | 'assistant'; content: string; proposals?: AssistantProposal[]}
  | {role: 'note'; content: string};
type ProposalState = {status: 'open' | 'running' | 'done' | 'cancelled' | 'error'; message?: string};

const SUGGESTIONS = [
  'How many failed issues are not in the gap register?',
  'Here is the gap register — match its QAT IDs to the logs:',
  'Which issues are fixed and waiting for retesting?',
  'Summarise the QAT sheet for today.',
];

/** **bold** only; everything else is plain text with line breaks. */
function Rich({text}: {text: string}) {
  return (
    <>
      {text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

export function PooliePanel({campaign, onCampaignUpdated}: {campaign: Campaign; onCampaignUpdated: (c: Campaign) => void}) {
  const storeKey = `poolie:${campaign.id}`;
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [entries, setEntries] = useState<Entry[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(storeKey) || '[]') as Entry[];
    } catch {
      return [];
    }
  });
  const [states, setStates] = useState<Record<string, ProposalState>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(entries.slice(-60)));
    } catch {
      /* storage full: the chat still works */
    }
  }, [entries, storeKey]);
  useEffect(() => {
    if (open && enabled === null) {
      assistantStatusApi()
        .then((s) => setEnabled(s.enabled))
        .catch(() => setEnabled(false));
    }
  }, [open, enabled]);
  useEffect(() => {
    endRef.current?.scrollIntoView({block: 'end'});
  }, [entries, busy, open]);

  /** What Poolie sees: notes about confirmed or cancelled changes become user lines. */
  function history(list: Entry[]): AssistantChatMessage[] {
    return list.map((e) =>
      e.role === 'note' ? {role: 'user', content: `(Note from TestPool, not the admin: ${e.content})`} : {role: e.role, content: e.content},
    );
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const next: Entry[] = [...entries, {role: 'user', content: q}];
    setEntries(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const out = await askAssistantApi(campaign.id, history(next));
      setEntries((cur) => [...cur, {role: 'assistant', content: out.reply, ...(out.proposals.length ? {proposals: out.proposals} : {})}]);
      setStates((s) => ({...s, ...Object.fromEntries(out.proposals.map((p) => [p.id, {status: 'open' as const}]))}));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Poolie could not answer');
    } finally {
      setBusy(false);
    }
  }

  async function confirm(p: AssistantProposal) {
    setStates((s) => ({...s, [p.id]: {status: 'running'}}));
    let done = 0;
    let latest: Campaign | null = null;
    try {
      for (const step of p.steps) {
        latest = await runAdminActionApi(campaign.id, {...step, via: 'assistant'} as Parameters<typeof runAdminActionApi>[1]);
        done++;
      }
      setStates((s) => ({...s, [p.id]: {status: 'done'}}));
      setEntries((cur) => [...cur, {role: 'note', content: `Confirmed and done: ${p.title}.`}]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'failed';
      setStates((s) => ({...s, [p.id]: {status: 'error', message: done ? `${done} of ${p.steps.length} steps done, then: ${msg}` : msg}}));
      setEntries((cur) => [...cur, {role: 'note', content: `Tried “${p.title}”: ${done} of ${p.steps.length} steps done, then it failed (${msg}).`}]);
    } finally {
      if (latest) onCampaignUpdated(latest);
    }
  }

  function cancel(p: AssistantProposal) {
    setStates((s) => ({...s, [p.id]: {status: 'cancelled'}}));
    setEntries((cur) => [...cur, {role: 'note', content: `The admin cancelled: ${p.title}.`}]);
  }

  // Proposals from before a reload can't be confirmed (the logs may have changed since).
  const stateOf = (p: AssistantProposal): ProposalState => states[p.id] ?? {status: 'cancelled', message: 'From an earlier session: ask again to redo it.'};

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-24 right-4 z-[55] inline-flex min-h-[48px] items-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-bold text-white shadow-lg hover:bg-slate-800 cursor-pointer sm:bottom-6"
          aria-label={`Ask ${POOLIE}, the campaign assistant`}
        >
          <Sparkles className="h-4 w-4" /> Ask {POOLIE}
        </button>
      )}
      {open && (
        <div
          role="dialog"
          aria-label={`${POOLIE}, the campaign assistant`}
          className="fixed inset-0 z-[65] flex flex-col bg-white sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(720px,calc(100vh-48px))] sm:w-[440px] sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Sparkles className="h-5 w-5 text-sky-600" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-slate-900">{POOLIE}</p>
              <p className="truncate text-[11px] text-slate-500">Your assistant for {campaign.name}. Changes wait for your Confirm.</p>
            </div>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setEntries([]);
                  setStates({});
                  setError('');
                }}
                title="Start a new chat"
                aria-label="Start a new chat"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
            {enabled === false && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {POOLIE} isn’t set up yet. Whoever runs TestPool adds three settings in Vercel for your AI provider (AI_BASE_URL,
                AI_API_KEY, AI_MODEL) and redeploys.
              </p>
            )}
            {entries.length === 0 && (
              <div className="space-y-2">
                <p className="text-slate-700">
                  Ask about this campaign’s logs, failed issues, fix status, gap register or QAT sheet. I can also suggest changes —
                  approve, remove approval, set fix status, add to the gap register — and you confirm each one.
                </p>
                <div className="flex flex-col gap-1.5">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => (s.endsWith(':') ? setInput(`${s}\n\n`) : void send(s))}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-left text-xs text-slate-700 hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {entries.map((e, i) =>
              e.role === 'note' ? (
                <p key={i} className="text-center text-[11px] italic text-slate-500">{e.content}</p>
              ) : (
                <div key={i} className={e.role === 'user' ? 'flex justify-end' : ''}>
                  <div
                    className={`max-w-[92%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 ${
                      e.role === 'user' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {e.role === 'user' && e.content.length > 600 ? `${e.content.slice(0, 600)}… (${e.content.length} characters)` : <Rich text={e.content} />}
                  </div>
                  {e.role === 'assistant' &&
                    e.proposals?.map((p) => {
                      const st = stateOf(p);
                      const all = expanded[p.id];
                      return (
                        <div key={p.id} className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
                          <p className="text-sm font-bold">{p.title}</p>
                          {p.reason && <p className="mt-0.5 text-sky-900">{p.reason}</p>}
                          <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
                            {(all ? p.items : p.items.slice(0, 12)).map((it) => (
                              <li key={it.logId}>
                                <span className="font-mono-num font-bold">{it.testCaseId}</span> · {it.testerName}
                                {it.note ? <span className="text-sky-800"> — {it.note}</span> : null}
                              </li>
                            ))}
                          </ul>
                          {p.items.length > 12 && (
                            <button type="button" onClick={() => setExpanded((x) => ({...x, [p.id]: !all}))} className="mt-1 font-semibold underline cursor-pointer">
                              {all ? 'Show fewer' : `Show all ${p.items.length}`}
                            </button>
                          )}
                          {st.status === 'open' && (
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                onClick={() => void confirm(p)}
                                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 font-bold text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                <Check className="h-4 w-4" /> Confirm
                              </button>
                              <button type="button" onClick={() => cancel(p)} className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 cursor-pointer">
                                Cancel
                              </button>
                            </div>
                          )}
                          {st.status === 'running' && (
                            <p className="mt-2 inline-flex items-center gap-1 font-semibold"><Loader2 className="h-4 w-4 animate-spin" /> Applying…</p>
                          )}
                          {st.status === 'done' && <p className="mt-2 font-semibold text-emerald-800">✓ Done</p>}
                          {st.status === 'cancelled' && <p className="mt-2 text-slate-500">{st.message || 'Cancelled — nothing changed.'}</p>}
                          {st.status === 'error' && <p className="mt-2 font-semibold text-rose-700">{st.message}</p>}
                        </div>
                      );
                    })}
                </div>
              ),
            )}
            {busy && (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> {POOLIE} is looking…
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </p>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="flex items-end gap-2 border-t border-slate-200 p-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              void send(input);
            }}
          >
            <textarea
              rows={input.includes('\n') ? 5 : 2}
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey && !input.includes('\n')) {
                  ev.preventDefault();
                  void send(input);
                }
              }}
              placeholder={`Ask ${POOLIE}, or paste a list (e.g. the gap register)…`}
              aria-label={`Message ${POOLIE}`}
              maxLength={60000}
              className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-900 text-white disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
