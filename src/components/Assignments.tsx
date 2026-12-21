import {Avatar} from './Avatar.tsx';
import {Check, ChevronDown, ChevronUp, ClipboardList, Copy, ExternalLink, Paperclip, Plus, Trash2, X} from 'lucide-react';
import {useState} from 'react';
import {removeTesterApi, saveAssignmentApi, uploadAssignmentFileApi, claimCaseApi, confirmCaseApi} from '../lib/api.ts';
import {caseProgress, likeness} from '../lib/qat.ts';
import type {AssignedTask, Assignment, AssignmentFile, Campaign, TestLog} from '../types/testpool.ts';

/** Public Drive link for a file stored in the company Drive. */
function driveFileUrl(id: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

function formatFileSize(size?: number): string {
  if (!size) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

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

/** Assigned cases shown per page (tester's card and the admin's editor). */
const TASKS_PER_PAGE = 10;

/** Previous / Next with "1–10 of N"; hidden when everything fits on one page. */
function Pager({page, pages, perPage, total, onPage}: {page: number; pages: number; perPage: number; total: number; onPage: (p: number) => void}) {
  if (pages <= 1) return null;
  const btn =
    'min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} className={btn}>
        Previous
      </button>
      <span className="font-mono-num text-slate-600">
        {page * perPage + 1}–{Math.min((page + 1) * perPage, total)} of {total}
      </span>
      <button type="button" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} className={btn}>
        Next
      </button>
    </div>
  );
}

function newTaskId(): string {
  return `task-${Math.random().toString(36).slice(2, 10)}`;
}

/** How a linked submission stands (missing status = finalized, pre-review logs). */
function submissionStatus(log: Campaign['logs'][number] | undefined): {label: string; cls: string} | null {
  if (!log) return null;
  switch (log.reviewStatus) {
    case 'pending':
      return {label: 'In review', cls: 'bg-amber-100 text-amber-800'};
    case 'changes':
    case 'rejected':
      return {label: 'Fix needed', cls: 'bg-sky-100 text-sky-800'};
    default:
      return {label: 'Finalized', cls: 'bg-emerald-100 text-emerald-800'};
  }
}

/** Tester: their private note and assigned test cases. */
export function MyAssignmentCard({
  campaign,
  testerId,
  onLogTask,
  onCampaignUpdated,
}: {
  campaign: Campaign;
  testerId?: string;
  onLogTask?: (task: AssignedTask) => void;
  /** For "link my earlier log" requests. */
  onCampaignUpdated?: (c: Campaign) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'added'>('all');
  const [page, setPage] = useState(0);

  // Clicking "Log this" is itself the receipt: mark the case confirmed right
  // away (best effort — never blocks opening the log form), then navigate.
  // Submitting the log confirms it too; this just also covers testers who
  // open the case and come back without submitting.
  function handleLogTask(task: AssignedTask) {
    if (!task.confirmedAt && onCampaignUpdated) {
      void confirmCaseApi(campaign.id, task.id)
        .then((updated) => onCampaignUpdated(updated))
        .catch(() => {
          // best effort: the server also stamps confirmation on submit
        });
    }
    onLogTask?.(task);
  }
  const a = testerId ? campaign.assignments?.[testerId] : undefined;
  if (!a || (!a.note.trim() && a.tasks.length === 0)) return null;
  // Same capture as QAT: a case counts as added when a log for it exists,
  // whether linked by "Log this" or matched by document ID / title — so
  // work logged before QAT assignments shows here too, not as still-to-log.
  // Done follows the campaign setting (caseProgress): logged counts as done
  // only with qatDoneWhenLogged on; otherwise done means finalized/approved.
  // Same lookup as the QAT sheet (caseProgress), so this card and the sheet agree.
  const progress = testerId ? caseProgress(campaign, testerId) : new Map<string, {log: TestLog; done: boolean; approved: boolean}>();
  const matchedLogByTaskId = (task: AssignedTask) => progress.get(task.id)?.log;
  const added = a.tasks.filter((t) => progress.has(t.id)).length;
  const doneCount = a.tasks.filter((t) => progress.get(t.id)?.done).length;
  const approvedCount = a.tasks.filter((t) => progress.get(t.id)?.approved).length;
  // Still-to-log cases first, then a page at a time so long imports stay short.
  const filteredTasks =
    taskFilter === 'all'
      ? [...a.tasks.filter((t) => !matchedLogByTaskId(t)), ...a.tasks.filter((t) => matchedLogByTaskId(t))]
      : a.tasks.filter((t) => (taskFilter === 'added' ? Boolean(matchedLogByTaskId(t)) : !matchedLogByTaskId(t)));
  const pages = Math.max(1, Math.ceil(filteredTasks.length / TASKS_PER_PAGE));
  const current = Math.min(page, pages - 1);
  const visibleTasks = filteredTasks.slice(current * TASKS_PER_PAGE, (current + 1) * TASKS_PER_PAGE);
  return (
    <div className="bg-white border-2 border-sky-200 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-sky-700" />
          <h2 className="font-display text-base font-bold text-slate-900">Assigned to you</h2>
        </div>
        {a.tasks.length > 0 && (
          <span className="text-xs font-semibold text-slate-600">
            {campaign.qatDoneWhenLogged === true
              ? `${doneCount}/${a.tasks.length} done · ${approvedCount} approved`
              : `${added}/${a.tasks.length} added · ${approvedCount} finalized`}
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
      {a.tasks.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter assigned test cases">
          {(
            [
              ['all', `All (${a.tasks.length})`],
              ['todo', `Still to log (${a.tasks.length - added})`],
              ['added', `Added (${added})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTaskFilter(key);
                setPage(0);
              }}
              aria-pressed={taskFilter === key}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                taskFilter === key
                  ? 'bg-sky-700 border-sky-700 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {a.tasks.length > 0 && (
        <ul className="space-y-2">
          {visibleTasks.length === 0 && (
            <li className="py-3 text-center text-xs text-slate-500">
              {taskFilter === 'todo' ? 'Everything assigned is already logged.' : 'Nothing logged yet.'}
            </li>
          )}
          {visibleTasks.map((t) => {
            const matched = matchedLogByTaskId(t);
            return (
            <li
              key={t.id}
              className={`flex items-start justify-between gap-3 p-3 rounded-xl border ${
                matched ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className={`text-sm font-semibold ${matched ? 'text-emerald-900' : 'text-slate-900'}`}>
                  {t.caseId && <span className="font-mono-num mr-1.5 text-xs text-slate-500">{t.caseId}</span>}
                  {t.title}
                  {t.module && <span className="ml-1.5 text-xs font-normal text-slate-500">· {t.module}</span>}
                </div>
                {t.details && <div className="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">{t.details}</div>}
                {(t.steps || t.expected || t.prerequisite || t.inputs || t.postCondition || t.dependencies) && (
                  <details className="mt-1 text-xs text-slate-600">
                    <summary className="cursor-pointer font-semibold text-slate-700">Steps &amp; expected result</summary>
                    {t.prerequisite && <p className="mt-1 whitespace-pre-wrap"><strong>Pre-condition:</strong> {t.prerequisite}</p>}
                    {t.dependencies && <p className="mt-1 whitespace-pre-wrap"><strong>Dependencies:</strong> {t.dependencies}</p>}
                    {t.inputs && <p className="mt-1 whitespace-pre-wrap"><strong>Test data:</strong> {t.inputs}</p>}
                    {t.steps && <p className="mt-1 whitespace-pre-wrap">{t.steps}</p>}
                    {t.expected && <p className="mt-1 whitespace-pre-wrap"><strong>Expected:</strong> {t.expected}</p>}
                    {t.postCondition && <p className="mt-1 whitespace-pre-wrap"><strong>Post-condition:</strong> {t.postCondition}</p>}
                  </details>
                )}
                {!matched && testerId && (
                  <LinkEarlierLog campaign={campaign} testerId={testerId} task={t} onUpdated={onCampaignUpdated} />
                )}
                {t.files && t.files.length > 0 && (
                  <ul className="mt-1.5 space-y-1">
                    {t.files.map((f) => (
                      <li key={f.id}>
                        <a
                          href={driveFileUrl(f.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline break-all"
                          title="Open attachment in Google Drive"
                        >
                          <Paperclip className="w-3.5 h-3.5 shrink-0" />
                          {f.name}
                          {formatFileSize(f.size) && (
                            <span className="text-slate-400 font-normal">({formatFileSize(f.size)})</span>
                          )}
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {matched ? (
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="px-2 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    {matched.testCaseId || t.testCaseId || 'Logged'}
                  </span>
                  {submissionStatus(matched) && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${submissionStatus(matched)!.cls}`}
                    >
                      {submissionStatus(matched)!.label}
                    </span>
                  )}
                </span>
              ) : (
                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  {onLogTask && (
                    <button
                      type="button"
                      onClick={() => handleLogTask(t)}
                      className="shrink-0 min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer spring-btn"
                    >
                      Log this
                    </button>
                  )}
                </span>
              )}
            </li>
            );
          })}
        </ul>
      )}
      <Pager page={current} pages={pages} perPage={TASKS_PER_PAGE} total={filteredTasks.length} onPage={setPage} />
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
  const [savedNotice, setSavedNotice] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [uploadingTaskId, setUploadingTaskId] = useState<string | null>(null);
  const [editPage, setEditPage] = useState(0);
  const testers = campaign.testers.filter((t) => t.userId);
  const editPages = Math.max(1, Math.ceil(draft.tasks.length / TASKS_PER_PAGE));
  const editCurrent = Math.min(editPage, editPages - 1);
  const editFrom = editCurrent * TASKS_PER_PAGE;

  function open(testerId: string) {
    if (openId === testerId) {
      setOpenId(null);
      return;
    }
    const a = campaign.assignments?.[testerId];
    setEditPage(0);
    setDraft({
      note: a?.note ?? '',
      tasks: a?.tasks.map((t) => ({...t, files: t.files?.map((f) => ({...f}))})) ?? [],
      updatedAt: a?.updatedAt ?? '',
    });
    setMsg('');
    setOpenId(testerId);
  }

  /** Persists one assignment snapshot; returns any server warnings. */
  async function persistAssignment(testerId: string, source: Assignment): Promise<string[]> {
    const {campaign: updated, warnings} = await saveAssignmentApi(campaign.id, testerId, {
      note: source.note,
      tasks: source.tasks
        .filter((t) => t.title.trim())
        .map((t) => ({
          id: t.id,
          title: t.title,
          details: t.details,
          files: t.files?.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType,
            size: f.size,
          })),
        })),
    });
    onUpdated(updated);
    return warnings ?? [];
  }

  async function save(testerId: string) {
    setBusy(true);
    setMsg('');
    try {
      const warnings = await persistAssignment(testerId, draft);
      // Save closes this tester's editor; confirm at panel level instead.
      const tname = testers.find((t) => t.id === testerId)?.name ?? 'Tester';
      setSavedNotice(
        warnings && warnings.length > 0
          ? `Saved for ${tname}, but: ${warnings.join(' ')}`
          : `Saved. Only ${tname} can see it.`,
      );
      setOpenId(null);
      window.setTimeout(() => setSavedNotice(''), 7000);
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

  /**
   * Uploads files for one task into the company Drive AND saves them right
   * away, so an attachment is persistent the moment it uploads — it no longer
   * depends on remembering to click Save (or surviving a panel reopen).
   */
  async function attachFiles(testerId: string, taskIndex: number, list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (picked.length === 0) return;
    setMsg('');
    setUploadingTaskId(draft.tasks[taskIndex]?.id ?? null);
    let working = draft;
    let stage: 'upload' | 'save' = 'upload';
    try {
      for (const file of picked) {
        const {fileId} = await uploadAssignmentFileApi(campaign.id, testerId, file);
        const one: AssignmentFile = {
          id: fileId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
        };
        // Append immediately (and give an untitled task the file's name as its
        // title) so a later failure can't lose earlier files and the task —
        // and its attachments — always survive the save.
        working = {
          ...working,
          tasks: working.tasks.map((t, j) =>
            j === taskIndex
              ? {
                  ...t,
                  title: t.title.trim()
                    ? t.title
                    : file.name.replace(/\.[A-Za-z0-9]{1,8}$/, '').slice(0, 120),
                  files: [...(t.files ?? []), one].slice(0, 10),
                }
              : t,
          ),
        };
        setDraft(working);
        stage = 'save';
        const warnings = await persistAssignment(testerId, working);
        stage = 'upload';
        setMsg(
          warnings.length > 0
            ? `Attached and saved, but ${warnings.join(' ')}`
            : 'File attached and saved.',
        );
      }
    } catch (err) {
      const base = err instanceof Error ? err.message : 'Could not upload file';
      setMsg(
        stage === 'save'
          ? `${base} The attachment is kept here — click Save to retry sending it.`
          : base,
      );
    } finally {
      setUploadingTaskId(null);
    }
  }

  /** Removes an attachment chip and persists the removal immediately. */
  async function removeAttachment(testerId: string, taskIndex: number, fileId: string) {
    const previous = draft;
    const working: Assignment = {
      ...draft,
      tasks: draft.tasks.map((t, j) =>
        j === taskIndex
          ? {...t, files: (t.files ?? []).filter((x) => x.id !== fileId)}
          : t,
      ),
    };
    setDraft(working);
    setBusy(true);
    setMsg('');
    try {
      const warnings = await persistAssignment(testerId, working);
      setMsg(
        warnings.length > 0
          ? `Removed, but ${warnings.join(' ')}`
          : 'Attachment removed.',
      );
    } catch (err) {
      setDraft(previous);
      setMsg(
        `Could not remove attachment: ${err instanceof Error ? err.message : 'try again'}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center gap-2">
        <ClipboardList className="w-4 h-4 text-slate-900" />
        <h2 className="font-display text-base font-bold text-slate-900">Testers &amp; assignments</h2>
      </div>
      <p className="text-xs text-slate-600">
        Give each tester their own logins and test cases, and attach files (test data,
        instructions) to any task. Only they can see theirs. Files need the company
        Google Drive connected in Settings.
      </p>
      {savedNotice && (
        <p
          className={`text-xs font-semibold rounded-xl px-3 py-2 border ${
            savedNotice.includes('but:')
              ? 'text-amber-800 bg-amber-50 border-amber-200'
              : 'text-emerald-800 bg-emerald-50 border-emerald-200'
          }`}
          role="status"
        >
          {savedNotice}
        </p>
      )}
      {testers.length === 0 ? (
        <p className="text-xs text-slate-500">No testers yet. Share the invite link first.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {testers.map((t) => {
            const a = campaign.assignments?.[t.id];
            const count = a?.tasks.length ?? 0;
            // Done follows the campaign's QAT counting setting (caseProgress):
            // logged when qatDoneWhenLogged is on, else finalized/approved —
            // the same count as the QAT sheet's "Done so far" either way.
            const prog = caseProgress(campaign, t.id);
            const done = a?.tasks.filter((x) => prog.get(x.id)?.done).length ?? 0;
            const approvedCount = a?.tasks.filter((x) => prog.get(x.id)?.approved).length ?? 0;
            const addedCount = a?.tasks.filter((x) => prog.has(x.id)).length ?? 0;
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
                        title={
                          campaign.qatDoneWhenLogged === true
                            ? `${done} done (logged) · ${approvedCount} approved`
                            : `${done} done (finalized) · ${addedCount} added`
                        }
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
                      onChange={(e) =>
                        setDraft((d) => ({...d, note: e.target.value}))
                      }
                      placeholder={`Private note for ${t.name}, e.g. their test login`}
                      className={`${inputClass} py-2 font-mono-num`}
                    />
                    {draft.tasks.slice(editFrom, editFrom + TASKS_PER_PAGE).map((task, k) => {
                      const i = editFrom + k;
                      return (
                      <div key={task.id} className="space-y-1.5">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-start">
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
                                {task.testCaseId || 'Added'}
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
                        {task.files && task.files.length > 0 && (
                          <ul className="flex flex-wrap gap-1.5">
                            {task.files.map((f) => (
                              <li
                                key={f.id}
                                className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-medium text-sky-900 max-w-full"
                              >
                                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[220px]">{f.name}</span>
                                <button
                                  type="button"
                                  aria-label={`Remove ${f.name}`}
                                  disabled={busy || Boolean(uploadingTaskId)}
                                  onClick={() => void removeAttachment(t.id, i, f.id)}
                                  className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded-full text-sky-700 hover:bg-sky-100 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <label
                          className={`inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 ${
                            uploadingTaskId === task.id || busy ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                          }`}
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          {uploadingTaskId === task.id ? 'Uploading…' : 'Attach file'}
                          <input
                            type="file"
                            multiple
                            className="sr-only"
                            disabled={uploadingTaskId === task.id || busy}
                            onChange={(e) => {
                              void attachFiles(t.id, i, e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      );
                    })}
                    <Pager page={editCurrent} pages={editPages} perPage={TASKS_PER_PAGE} total={draft.tasks.length} onPage={setEditPage} />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          // Jump to the last page so the new empty row is in view.
                          setEditPage(Math.floor(draft.tasks.length / TASKS_PER_PAGE));
                          setDraft((d) => ({...d, tasks: [...d.tasks, {id: newTaskId(), title: ''}]}));
                        }}
                        className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-dashed border-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add test case
                      </button>
                      <button
                        type="button"
                        disabled={busy || Boolean(uploadingTaskId)}
                        onClick={() => void save(t.id)}
                        className="min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        {uploadingTaskId ? 'Uploading…' : busy ? 'Saving…' : 'Save'}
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


/**
 * Tester: "I already did this case in an earlier log". Sends the link to the
 * admin; the case only counts once they approve it.
 */
function LinkEarlierLog({
  campaign,
  testerId,
  task,
  onUpdated,
}: {
  campaign: Campaign;
  testerId: string;
  task: AssignedTask;
  onUpdated?: (c: Campaign) => void;
}) {
  const [open, setOpen] = useState(false);
  const [logId, setLogId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tasks = campaign.assignments?.[testerId]?.tasks ?? [];
  const taken = new Set(
    tasks.flatMap((t) => [t.logId, t.claim?.status === 'pending' ? t.claim.logId : undefined]).filter(Boolean) as string[],
  );
  const mine = campaign.logs
    .filter((l) => l.testerId === testerId && !l.assignmentTaskId && !taken.has(l.id) && l.reviewStatus !== 'rejected')
    .map((l) => ({l, score: likeness(`${task.caseId ?? ''} ${task.title}`, `${l.testTitle ?? ''} ${l.description ?? ''}`)}))
    .sort((a, b) => b.score - a.score || b.l.date.localeCompare(a.l.date));

  if (task.claim?.status === 'pending') {
    const l = campaign.logs.find((x) => x.id === task.claim!.logId);
    return (
      <p className="mt-1.5 text-[11px] font-semibold text-amber-800">
        Waiting for your admin to confirm {l?.testCaseId ?? 'your log'} covers this case.
      </p>
    );
  }
  if (mine.length === 0 && task.claim?.status !== 'rejected') return null;
  return (
    <div className="mt-1.5">
      {task.claim?.status === 'rejected' && (
        <p className="text-[11px] text-rose-700">Not linked: {task.claim.note}</p>
      )}
      {!open ? (
        mine.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setLogId(mine[0]?.l.id ?? '');
            }}
            className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
          >
            Already logged this before it was assigned? Link my log
          </button>
        )
      ) : (
        <div className="mt-1 space-y-1.5 rounded-lg border border-sky-200 bg-sky-50 p-2">
          <label className="block text-[11px] font-semibold text-slate-700" htmlFor={`link-${task.id}`}>
            Which of your logs covers it? (closest match first)
          </label>
          <select
            id={`link-${task.id}`}
            value={logId}
            onChange={(e) => setLogId(e.target.value)}
            className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
          >
            {mine.map(({l, score}) => (
              <option key={l.id} value={l.id}>
                {l.testCaseId} · {l.testTitle || l.description} ({l.date}){score >= 0.5 ? ' · likely match' : ''}
              </option>
            ))}
          </select>
          <p className="text-[10px] text-slate-500">
            {campaign.qatDoneWhenLogged === true
              ? 'Your admin confirms it. Once they do, the case counts as done on that log’s day (logged, approved or still waiting — approval only finalizes its points), and the log keeps its points.'
              : 'Your admin confirms it. Once they do, the case counts as added (and done once finalized) on that log’s day, and the log keeps its points.'}
          </p>
          {error && <p className="text-[11px] font-semibold text-rose-700">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !logId}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  onUpdated?.(await claimCaseApi(campaign.id, task.id, logId));
                  setOpen(false);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not send it');
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[34px] rounded-lg bg-sky-700 px-3 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Sending…' : 'Send to my admin'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
