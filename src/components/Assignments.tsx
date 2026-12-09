import {Avatar} from './Avatar.tsx';
import {Check, ChevronDown, ChevronUp, ClipboardList, Copy, Plus, Trash2} from 'lucide-react';
import {useState} from 'react';
import {removeTesterApi, saveAssignmentApi} from '../lib/api.ts';
import type {AssignedTask, Assignment, Campaign} from '../types/testpool.ts';

const LOG_TASK_KEY = 'testpool:log-task';

/** Hand a chosen task to the log form (the router only matches paths). */
export function rememberTaskForLog(campaignId: string, task: AssignedTask): void {
  try {
    sessionStorage.setItem(LOG_TASK_KEY, JSON.stringify({campaignId, task}));
  } catch {
    // ignore
  }
}

/** Read (once) the task picked from "Assigned to you". */
export function takeTaskForLog(campaignId: string): AssignedTask | null {
  try {
    const raw = sessionStorage.getItem(LOG_TASK_KEY);
    sessionStorage.removeItem(LOG_TASK_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as {campaignId: string; task: AssignedTask};
    return data.campaignId === campaignId ? data.task : null;
  } catch {
    return null;
  }
}

function newTaskId(): string {
  return `task-${Math.random().toString(36).slice(2, 10)}`;
}

/** Tester: their private note and assigned test cases. */
export function MyAssignmentCard({
  campaign,
  testerId,
  onLogTask,
}: {
  campaign: Campaign;
  testerId?: string;
  onLogTask?: (task: AssignedTask) => void;
}) {
  const [copied, setCopied] = useState(false);
  const a = testerId ? campaign.assignments?.[testerId] : undefined;
  if (!a || (!a.note.trim() && a.tasks.length === 0)) return null;
  const done = a.tasks.filter((t) => t.logId).length;
  return (
    <div className="bg-white border-2 border-sky-200 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-sky-700" />
          <h2 className="font-display text-base font-bold text-slate-900">Assigned to you</h2>
        </div>
        {a.tasks.length > 0 && (
          <span className="text-xs font-semibold text-slate-600">
            {done}/{a.tasks.length} done
          </span>
        )}
      </div>
      {a.note.trim() && (
        <div className="relative">
          <pre className="whitespace-pre-wrap break-words font-mono-num text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 pr-20">
            {a.note}
          </pre>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(a.note);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
            className="absolute top-2 right-2 min-h-[32px] px-2 py-1 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      {a.tasks.length > 0 && (
        <ul className="space-y-2">
          {a.tasks.map((t) => (
            <li
              key={t.id}
              className={`flex items-start justify-between gap-3 p-3 rounded-xl border ${
                t.logId ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className={`text-sm font-semibold ${t.logId ? 'text-emerald-900' : 'text-slate-900'}`}>
                  {t.title}
                </div>
                {t.details && <div className="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">{t.details}</div>}
              </div>
              {t.logId ? (
                <span className="shrink-0 px-2 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  {t.testCaseId || 'Logged'}
                </span>
              ) : (
                onLogTask && (
                  <button
                    type="button"
                    onClick={() => onLogTask(t)}
                    className="shrink-0 min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer spring-btn"
                  >
                    Log this
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Admin: edit each tester's private note and assigned test cases. */
export function AssignmentsAdminPanel({
  campaign,
  onUpdated,
  inputClass = 'w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm',
}: {
  campaign: Campaign;
  onUpdated: (c: Campaign) => void;
  inputClass?: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Assignment>({note: '', tasks: [], updatedAt: ''});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const testers = campaign.testers.filter((t) => t.userId);

  function open(testerId: string) {
    if (openId === testerId) {
      setOpenId(null);
      return;
    }
    const a = campaign.assignments?.[testerId];
    setDraft({
      note: a?.note ?? '',
      tasks: a?.tasks.map((t) => ({...t})) ?? [],
      updatedAt: a?.updatedAt ?? '',
    });
    setMsg('');
    setOpenId(testerId);
  }

  async function save(testerId: string) {
    setBusy(true);
    setMsg('');
    try {
      const updated = await saveAssignmentApi(campaign.id, testerId, {
        note: draft.note,
        tasks: draft.tasks
          .filter((t) => t.title.trim())
          .map((t) => ({id: t.id, title: t.title, details: t.details})),
      });
      onUpdated(updated);
      setMsg('Saved. Only this tester can see it.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function remove(testerId: string) {
    if (confirmRemove !== testerId) {
      setConfirmRemove(testerId);
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const r = await removeTesterApi(campaign.id, testerId);
      onUpdated(r.campaign);
      setOpenId(null);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not remove');
    } finally {
      setBusy(false);
      setConfirmRemove(null);
    }
  }

  const setTask = (i: number, patch: Partial<AssignedTask>) =>
    setDraft((d) => ({...d, tasks: d.tasks.map((t, j) => (j === i ? {...t, ...patch} : t))}));

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center gap-2">
        <ClipboardList className="w-4 h-4 text-slate-900" />
        <h2 className="font-display text-base font-bold text-slate-900">Testers &amp; assignments</h2>
      </div>
      <p className="text-xs text-slate-600">
        Give each tester their own logins and test cases. Only they can see theirs.
      </p>
      {testers.length === 0 ? (
        <p className="text-xs text-slate-500">No testers yet. Share the invite link first.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {testers.map((t) => {
            const a = campaign.assignments?.[t.id];
            const count = a?.tasks.length ?? 0;
            const done = a?.tasks.filter((x) => x.logId).length ?? 0;
            const isOpen = openId === t.id;
            return (
              <li key={t.id} className="py-2">
                <button
                  type="button"
                  onClick={() => open(t.id)}
                  className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Avatar seed={t.avatarSeed} fallback={t.userId || t.id} size={30} />
                    <span className="text-sm font-semibold text-slate-900 truncate">{t.name}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    {count > 0 ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          done === count ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {done}/{count}
                      </span>
                    ) : a?.note ? (
                      <span className="text-[11px] font-semibold text-slate-500">Note only</span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Nothing assigned</span>
                    )}
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>
                {isOpen && (
                  <div className="mt-2 space-y-3 pb-2">
                    <textarea
                      rows={3}
                      value={draft.note}
                      onChange={(e) => setDraft({...draft, note: e.target.value})}
                      placeholder={`Private note for ${t.name}, e.g. their test login`}
                      className={`${inputClass} py-2 font-mono-num`}
                    />
                    {draft.tasks.map((task, i) => (
                      <div key={task.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-start">
                        <input
                          value={task.title}
                          onChange={(e) => setTask(i, {title: e.target.value})}
                          placeholder="Test case, e.g. Checkout with saved card"
                          className={inputClass}
                        />
                        <input
                          value={task.details ?? ''}
                          onChange={(e) => setTask(i, {details: e.target.value})}
                          placeholder="Details (optional)"
                          className={inputClass}
                        />
                        <div className="flex items-center gap-1">
                          {task.logId && (
                            <span className="px-2 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              {task.testCaseId || 'Done'}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label="Remove test case"
                            onClick={() =>
                              setDraft((d) => ({...d, tasks: d.tasks.filter((_, j) => j !== i)}))
                            }
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({...d, tasks: [...d.tasks, {id: newTaskId(), title: ''}]}))
                        }
                        className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-dashed border-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add test case
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void save(t.id)}
                        className="min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        {busy ? 'Saving…' : 'Save'}
                      </button>
                      {msg && <span className="text-xs font-semibold text-slate-600">{msg}</span>}
                    </div>
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(t.id)}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50 ${
                          confirmRemove === t.id
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-white border border-slate-300 text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        {confirmRemove === t.id ? 'Yes, remove' : 'Remove from campaign'}
                      </button>
                      {confirmRemove === t.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmRemove(null)}
                            className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                          >
                            Cancel
                          </button>
                          <span className="text-[11px] text-rose-700 w-full">
                            Their{' '}
                            {(() => {
                              const n = campaign.logs.filter((l) => l.testerId === t.id).length;
                              return `${n} log${n === 1 ? '' : 's'}`;
                            })()}{' '}
                            and assignment are deleted, and their invite link stops working for them.
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
