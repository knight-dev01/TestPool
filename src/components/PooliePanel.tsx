/**
 * Poolie: the admin's assistant for one campaign. Ask in plain words; any
 * change Poolie suggests is listed log by log and only happens when the admin
 * taps Confirm (then it runs through the normal admin actions, marked
 * "via assistant" in each log's history).
 */
import {Check, Droplet, Info, Loader2, Send, Trash2, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {askAssistantApi, assistantModelsApi, assistantPingApi, assistantStatusApi, runAdminActionApi} from '../lib/api.ts';
import {ASSISTANT_NAME, type AssistantChatMessage, type AssistantProposal} from '../lib/assistantTypes.ts';
import {PoolieMark} from './PoolieMark.tsx';
import {AI_SUGGESTIONS, QUICK, idsIn, matchIds, plural, quickAnswer} from '../lib/poolieQuick.ts';
import type {Campaign} from '../types/testpool.ts';

const POOLIE = ASSISTANT_NAME;

type Entry =
  | {role: 'user' | 'assistant'; content: string; proposals?: AssistantProposal[]; stats?: {requests: number; seconds: number}}
  | {role: 'note'; content: string};
type ProposalState = {status: 'open' | 'running' | 'done' | 'cancelled' | 'error'; message?: string};

/** What Poolie is for, in plain words: shown on a new chat and from the ⓘ button. */
function PoolieAbout() {
  const canAnswer = [
    'Its logs, failed issues, fix status, gap register, review status and history.',
    'Its QAT sheet and test cases.',
    'Its testers: names, their logs, results and points.',
  ];
  return (
    <div className="space-y-2 rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-xs text-slate-700">
      <p className="text-sm font-semibold text-slate-900">What {POOLIE} is for</p>
      <p>A quick overview of this campaign in plain words, from its live data, and help acting on it.</p>
      <p className="font-semibold text-slate-900">What it can answer (this campaign only)</p>
      <ul className="list-disc space-y-1 pl-4">
        {canAnswer.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p>
        <span className="font-semibold text-slate-900">It can also</span> match a pasted list, such as the gap register, to QAT
        IDs, and suggest changes (approve, remove approval, fix status, gap register and more). Nothing changes until you tap
        Confirm, and each change is recorded “via {POOLIE}” in the log’s history.
      </p>
      <p className="text-slate-600">
        <span className="font-semibold text-slate-900">It can’t see</span> other campaigns, Workpool, people outside this
        campaign, or company settings. Like any AI it can be wrong, so check the numbers that matter on the page.
      </p>
    </div>
  );
}

/** Models that think at length before answering: slower. Named in the model menu. */
const SLOW_MODEL = /(^|[-/_.])r1\b|reason|think|qwq|magistral|(^|\/)o[134](-|$)/i;

/** "12s" while Poolie works. */
function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{s}s</span>;
}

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
  const [about, setAbout] = useState(false);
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
  // The provider's models; the pick is kept in this browser ('' = the default).
  const [models, setModels] = useState<{defaultModel: string; auto?: boolean; list: {id: string; tools?: boolean}[]; error?: string} | null>(null);
  const [model, setModel] = useState(() => localStorage.getItem('poolie:model') || '');
  const [speed, setSpeed] = useState<{busy: boolean; text: string; slow?: boolean} | null>(null);
  async function testSpeed() {
    const name = model || models?.defaultModel || 'the default model';
    setSpeed({busy: true, text: `Timing ${name}…`});
    try {
      const r = await assistantPingApi(model || undefined);
      const slow = r.seconds > 8;
      setSpeed({
        busy: false,
        slow,
        text: `${r.model} answered in ${r.seconds}s${slow ? ' — slow; a full answer can take several times this. Try another model.' : r.seconds > 3 ? ' — fair.' : ' — fast.'}`,
      });
    } catch (e) {
      setSpeed({busy: false, slow: true, text: e instanceof Error ? e.message : 'The speed test failed'});
    }
  }
  useEffect(() => {
    if (model) localStorage.setItem('poolie:model', model);
    else localStorage.removeItem('poolie:model');
  }, [model]);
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
    if (open && enabled && !models) {
      assistantModelsApi()
        .then((m) => {
          setModels({defaultModel: m.defaultModel, auto: m.autoModel, list: m.models, error: m.error});
          // A saved pick the provider no longer offers falls back to the default.
          setModel((cur) => (cur && !m.models.some((x) => x.id === cur) ? '' : cur));
        })
        .catch((e) => setModels({defaultModel: '', list: [], error: e instanceof Error ? e.message : 'Could not load the models'}));
    }
  }, [open, enabled, models]);
  useEffect(() => {
    endRef.current?.scrollIntoView({block: 'end'});
  }, [entries, busy, open]);

  /** What Poolie sees: notes about confirmed or cancelled changes become user lines. */
  function history(list: Entry[]): AssistantChatMessage[] {
    return list.map((e) =>
      e.role === 'note' ? {role: 'user', content: `(Note from TestPool, not the admin: ${e.content})`} : {role: e.role, content: e.content},
    );
  }

  /** An instant answer: no AI request. */
  function instant(question: string, reply: string) {
    const t0 = performance.now();
    setEntries((cur) => [
      ...cur,
      {role: 'user', content: question},
      {role: 'assistant', content: reply, stats: {requests: 0, seconds: Math.round(performance.now() - t0) / 1000}},
    ]);
    setInput('');
    setError('');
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
      const out = await askAssistantApi(campaign.id, history(next), model || undefined);
      setEntries((cur) => [
        ...cur,
        {role: 'assistant', content: out.reply, ...(out.proposals.length ? {proposals: out.proposals} : {}), ...(out.stats ? {stats: out.stats} : {})},
      ]);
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
          title={`${POOLIE}: an overview of this campaign in plain words, and help acting on it (you confirm every change)`}
        >
          <PoolieMark className="h-6 w-6 text-sky-300" /> Ask {POOLIE}
        </button>
      )}
      {open && (
        <div
          role="dialog"
          aria-label={`${POOLIE}, the campaign assistant`}
          className="fixed inset-0 z-[65] flex flex-col bg-white sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(720px,calc(100vh-48px))] sm:w-[440px] sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <PoolieMark className="h-6 w-6 text-sky-600" busy={busy} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-slate-900">{POOLIE}</p>
              <p className="truncate text-[11px] text-slate-500">Campaign overview and help for {campaign.name}. Changes wait for your Confirm.</p>
            </div>
            <button
              type="button"
              onClick={() => setAbout((v) => !v)}
              title={`What ${POOLIE} is for`}
              aria-label={`What ${POOLIE} is for`}
              aria-pressed={about}
              className={`rounded-lg p-1.5 hover:bg-slate-100 cursor-pointer ${about ? 'text-sky-600' : 'text-slate-400'}`}
            >
              <Info className="h-4 w-4" />
            </button>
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

          {enabled && models && (
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2 text-xs">
              <label htmlFor="poolie-model" className="shrink-0 font-semibold text-slate-600">
                Model
              </label>
              <select
                id="poolie-model"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  setSpeed(null);
                }}
                className="min-h-[32px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">
                  {models.auto ? 'Automatic' : 'Default'} ({models.defaultModel || 'none available'})
                </option>
                {models.list
                  .filter((m) => m.id !== models.defaultModel)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                      {m.tools === true ? ' · tools' : m.tools === false ? ' · no tools' : ''}
                      {SLOW_MODEL.test(m.id) ? ' · slow (thinks first)' : ''}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => void testSpeed()}
                disabled={speed?.busy}
                title="Time the chosen model with a tiny question"
                className="shrink-0 rounded-lg border border-sky-300 px-2 py-1 font-semibold text-sky-800 disabled:opacity-60 cursor-pointer"
              >
                Test speed
              </button>
              <button
                type="button"
                onClick={() => setModels(null)}
                title="Reload the list of models"
                className="shrink-0 rounded-lg border border-slate-300 px-2 py-1 font-semibold text-slate-600 cursor-pointer"
              >
                Reload
              </button>
            </div>
          )}
          {speed && (
            <p className={`border-b border-slate-100 px-4 py-1.5 text-[11px] ${speed.busy ? 'text-slate-500' : speed.slow ? 'text-amber-800' : 'text-emerald-700'}`}>
              {speed.text}
            </p>
          )}
          {enabled && models?.error && (
            <p className="border-b border-slate-100 px-4 py-1.5 text-[11px] text-amber-800">{models.error} Only the default model is offered.</p>
          )}
          {enabled && models && (
            <p className="border-b border-slate-100 px-4 py-1.5 text-[11px] text-slate-500">
              {POOLIE} needs a model that supports tool calling to look things up. If answers don’t use your data, switch model.
            </p>
          )}

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
            {enabled === false && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {POOLIE} isn’t set up yet. Whoever runs TestPool adds three settings in Vercel for your AI provider (AI_BASE_URL,
                AI_API_KEY; AI_MODEL is optional) and redeploys.
              </p>
            )}
            {(entries.length === 0 || about) && <PoolieAbout />}
            {entries.length === 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">Instant answers (no AI, under a second)</p>
                <div className="flex flex-col gap-1.5">
                  {QUICK.map((q) => (
                    <button
                      key={q.kind}
                      type="button"
                      onClick={() => instant(q.label, quickAnswer(q.kind, campaign))}
                      className="rounded-xl border border-sky-200 bg-sky-50/50 px-3 py-2 text-left text-xs text-slate-800 hover:border-sky-300 hover:bg-sky-50 cursor-pointer"
                    >
                      <Droplet className="mr-1 inline h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                      {q.label}
                    </button>
                  ))}
                </div>
                <p className="pt-1 text-xs font-semibold text-slate-600">Ask the AI (a few seconds)</p>
                <div className="flex flex-col gap-1.5">
                  {AI_SUGGESTIONS.map((s) => (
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
                  {e.role === 'assistant' && e.stats && (
                    <p className="mt-0.5 px-1 text-[10px] text-slate-400">
                      {e.stats.requests === 0
                        ? 'Instant · no AI request'
                        : `${e.stats.seconds}s · ${e.stats.requests} AI request${e.stats.requests === 1 ? '' : 's'}${
                            e.stats.seconds >= 20 ? ' · slow? Try a smaller model in the Model menu' : ''
                          }`}
                    </p>
                  )}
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
                <PoolieMark className="h-5 w-5 text-sky-600" busy /> {POOLIE} is looking… <Elapsed />
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </p>
            )}
            <div ref={endRef} />
          </div>

          {enabled !== null && (
            <div className="flex flex-wrap gap-1.5 border-t border-slate-200 px-3 pt-2">
              {idsIn(input).length > 0 && (
                <button
                  type="button"
                  onClick={() => instant(input.trim(), matchIds(input, campaign))}
                  className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 cursor-pointer"
                >
                  <Droplet className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  Match {plural(idsIn(input).length, 'ID')} instantly
                </button>
              )}
              {entries.length > 0 &&
                QUICK.map((q) => (
                  <button
                    key={q.kind}
                    type="button"
                    onClick={() => instant(q.label, quickAnswer(q.kind, campaign))}
                    className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Droplet className="mr-1 inline h-3 w-3 text-sky-600" aria-hidden="true" />
                    {q.label}
                  </button>
                ))}
            </div>
          )}
          <form
            className="flex items-end gap-2 p-3"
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
