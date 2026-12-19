import {wp} from '../../lib/workpoolLinks.ts';
import {ShareLink} from '../../components/work/ShareLink.tsx';
import {uploadWorkFileApi} from '../../lib/api.ts';
import {addToOutbox, isNetworkError} from '../../lib/offline.ts';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileText,
  Flame,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Share2,
  RefreshCw,
  Timer,
  Trash2,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '../../components/AppShell.tsx';
import {Avatar} from '../../components/Avatar.tsx';
import {Spinner} from '../../components/CuteLoader.tsx';
import {useToast} from '../../components/Toasts.tsx';
import {WorkpoolLoader} from '../../components/work/WorkpoolBrand.tsx';
import {useLiveRefresh} from '../../lib/useLiveRefresh.ts';
import {CelebrateArt, ReviewArt} from '../../components/Illustrations.tsx';
import {WhatsAppContactCard} from '../../components/WhatsAppContactCard.tsx';
import {
  BackButton,
  dayLabel,
  ErrorNote,
  inputCls,
  labelCls,
  periodLabel,
  PointsChip,
  primaryBtn,
  REPEAT_LABEL,
  secondaryBtn,
  shortDate,
  Sheet,
  StatusPill,
  Toggle,
  useNow,
} from '../../components/work/WorkUi.tsx';
import {useAuth} from '../../lib/auth.ts';
import {formatDurationMs, formatElapsed, formatLiveElapsed, stageStartedAt, WORK_BADGES} from '../../lib/work.ts';
import {type BoardDetail, type LogInput, type TaskInput, workApi} from '../../lib/workApi.ts';
import type {
  MyWorkTask,
  WorkEvidence,
  WorkItem,
  WorkPeriodRecord,
  WorkSprint,
  WorkStage,
  WorkStanding,
  WorkTask,
  WorkTaskRepeat,
} from '../../types/work.ts';
import {WORK_STAGE_LABEL, workStageOf} from '../../types/work.ts';

interface Props {
  boardId: string;
  onNavigate: (path: string) => void;
}

type Tab = 'today' | 'board' | 'review' | 'manage';

/** Full links into a board: a task to log, or a log to review. */
const taskLink = (boardId: string, taskId: string) =>
  `${window.location.origin}/workpool/boards/${encodeURIComponent(boardId)}?task=${encodeURIComponent(taskId)}`;
const reviewItemLink = (boardId: string, itemId: string) =>
  `${window.location.origin}/workpool/boards/${encodeURIComponent(boardId)}?tab=review&item=${encodeURIComponent(itemId)}`;

/** A small sheet with one link to copy or send on WhatsApp. */
function ShareSheet({title, hint, url, message, onClose}: {title: string; hint: string; url: string; message: string; onClose: () => void}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">{hint}</p>
      <ShareLink url={url} label="link" message={message} />
    </Sheet>
  );
}

/** /workpool/boards/:id — one Workpool board. */
export function WorkBoardPage({boardId, onNavigate}: Props) {
  const {user} = useAuth();
  const uid = user?.uid ?? '';
  const [detail, setDetail] = useState<BoardDetail | null>(null);
  const [error, setError] = useState('');
  // Deep links: ?task=<id> opens that task ready to log; ?item=<id> shows that log first in Review.
  const [linkTask] = useState(() => new URLSearchParams(window.location.search).get('task'));
  const [linkItem] = useState(() => new URLSearchParams(window.location.search).get('item'));
  const [tab, setTab] = useState<Tab | null>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'today' || t === 'board' || t === 'review' || t === 'manage' ? t : null;
  });

  // Logs waiting for an admin (the stats also count ones sent back for a fix).
  const [toReview, setToReview] = useState(0);
  const load = useCallback(async () => {
    try {
      const d = await workApi.getBoard(boardId);
      setDetail(d);
      setError('');
      if (d.board.canManage) {
        workApi
          .listItems(boardId, {status: 'pending', limit: 1000})
          .then((r) => setToReview(r.items.length))
          .catch(() => {});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the board');
    }
  }, [boardId]);

  useEffect(() => {
    void load();
  }, [load]);
  // Live points, standings and review count while the board is open.
  useLiveRefresh(load, Boolean(detail));

  const board = detail?.board;
  const admin = Boolean(board?.canManage);
  const isMember = Boolean(board?.memberIds.includes(uid));
  const tabs: {key: Tab; label: string; badge?: number}[] = [
    ...(isMember ? [{key: 'today' as Tab, label: 'My tasks'}] : []),
    {key: 'board', label: 'Leaderboard'},
    ...(admin
      ? [
          {key: 'review' as Tab, label: 'Review', badge: toReview},
          {key: 'manage' as Tab, label: 'Manage'},
        ]
      : []),
  ];
  const current: Tab =
    tab && tabs.some((t) => t.key === tab)
      ? tab
      : linkTask && isMember
        ? 'today'
        : isMember
          ? 'today'
          : admin && toReview
            ? 'review'
            : 'board';

  function pickTab(t: Tab) {
    setTab(t);
    window.history.replaceState(window.history.state, '', wp.board(boardId, t === 'today' ? undefined : t));
  }

  return (
    <AppShell activeTab="work" onNavigate={onNavigate}>
      <div className="mx-auto max-w-3xl">
        <BackButton to={wp.boards} label="All boards" onNavigate={onNavigate} />

        {error && !detail && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
        )}
        {!detail && !error && <WorkpoolLoader label="Opening the board…" />}

        {detail && board && (
          <>
            <header className="mb-3">
              <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">{board.name}</h1>
              <p className="text-xs text-slate-500 sm:text-sm">
                {board.cadence === 'ongoing'
                  ? `${periodLabel(detail.currentPeriod)} · ${shortDate(detail.summary.from)} – ${shortDate(detail.summary.to)}`
                  : `Sprint · ${shortDate(board.startDate)} – ${shortDate(board.endDate)}`}
                {' · '}
                {board.members.length} {board.members.length === 1 ? 'person' : 'people'}
                {board.archived ? ' · Closed' : ''}
              </p>
            </header>

            {tabs.length > 1 && (
              <nav
                aria-label="Board sections"
                className="sticky top-14 z-20 -mx-4 mb-4 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur sm:top-16 sm:mx-0 sm:rounded-2xl sm:border sm:px-2"
              >
                <div className="flex gap-1 overflow-x-auto">
                  {tabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => pickTab(t.key)}
                      aria-current={current === t.key ? 'page' : undefined}
                      className={`relative min-h-[40px] flex-1 whitespace-nowrap rounded-xl px-3 text-sm font-semibold cursor-pointer ${
                        current === t.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {t.label}
                      {t.badge ? (
                        <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-900">{t.badge}</span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </nav>
            )}

            {tab === 'review' && !admin && (
              <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                This was a reviewer link, but only admins in your company can review work. Ask your admin if you should
                be one. Here’s the board instead.
              </p>
            )}
            {current === 'today' && <TodayTab detail={detail} uid={uid} onChanged={load} linkTask={linkTask} />}
            {current === 'board' && <LeaderboardTab detail={detail} uid={uid} admin={admin} />}
            {current === 'review' && <ReviewTab detail={detail} onChanged={load} linkItem={linkItem} />}
            {current === 'manage' && (
              <ManageTab detail={detail} uid={uid} onChanged={load} onDeleted={() => onNavigate(wp.boards)} />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

/* ================================================================ My tasks */

function TodayTab({
  detail,
  uid,
  onChanged,
  linkTask,
}: {
  detail: BoardDetail;
  uid: string;
  onChanged: () => Promise<void>;
  linkTask?: string | null;
}) {
  const {board, summary, today} = detail;
  const now = useNow(1000);
  const myTasks = ((board.canManage ? detail.myTasks : detail.tasks) ?? []) as MyWorkTask[];
  const me = summary.standings.find((s) => s.member.id === uid);
  const [logs, setLogs] = useState<WorkItem[] | null>(null);
  const [sheet, setSheet] = useState<{task?: MyWorkTask; edit?: WorkItem} | null>(null);
  const [share, setShare] = useState<{title: string; hint: string; url: string; message: string} | null>(null);
  const [linkNote, setLinkNote] = useState('');
  // A task link: open it ready to log (once), or say why it can't be.
  const [linkUsed, setLinkUsed] = useState(false);
  useEffect(() => {
    if (!linkTask || linkUsed) return;
    setLinkUsed(true);
    const all = ((board.canManage ? detail.myTasks : detail.tasks) ?? []) as MyWorkTask[];
    const t = all.find((x) => x.id === linkTask);
    if (!t) setLinkNote('That task isn’t on your list today. It may be for someone else, or not due today.');
    else if (t.myItem && t.myItem.status !== 'changes' && t.myItem.status !== 'ongoing')
      setLinkNote(`You’ve already logged “${t.title}” for today.`);
    else setSheet({task: t});
  }, [linkTask, linkUsed, board.canManage, detail.myTasks, detail.tasks]);
  const otherAllowed = board.rules.allowOtherWork !== false && board.workTypes.length > 0;

  const loadLogs = useCallback(() => {
    workApi
      .listItems(board.id, {member: uid, limit: 30})
      .then((r) => setLogs(r.items))
      .catch(() => setLogs([]));
  }, [board.id, uid]);
  useEffect(loadLogs, [loadLogs]);

  const refresh = async () => {
    await onChanged();
    loadLogs();
  };
  // To do = not added yet, sent back for a fix, or added (Ongoing) but not
  // yet submitted for review. Only submitted/finalized tasks leave this list.
  const todo = myTasks.filter(
    (t) => !t.myItem || t.myItem.status === 'changes' || t.myItem.status === 'ongoing',
  );
  const done = myTasks.filter(
    (t) => t.myItem && t.myItem.status !== 'changes' && t.myItem.status !== 'ongoing',
  );
  const addedCount = myTasks.filter((t) => Boolean(t.myItem)).length;

  return (
    <div className="space-y-5">
      {linkNote && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{linkNote}</p>
      )}
      {me && <MyHero me={me} total={summary.standings.length} period={board.cadence === 'ongoing' ? (board.period === 'week' ? 'this week' : 'this month') : 'this sprint'} />}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">To do today</h2>
          {myTasks.length > 0 && (
            <span className="text-xs font-semibold text-slate-500">
              {addedCount}/{myTasks.length} added
            </span>
          )}
        </div>
        {myTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-500">
            No tasks assigned to you today.
            {otherAllowed ? ' You can still log other work below.' : ''}
          </div>
        ) : todo.length === 0 ? (
          <div className="flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <CelebrateArt className="h-20 w-auto shrink-0" />
            <div>
              <p className="font-display font-bold text-emerald-900">All added for today!</p>
              <p className="text-sm text-emerald-800">Your points land once an admin finalizes them.</p>
            </div>
          </div>
        ) : null}
        <ul className="mt-2 space-y-2">
          {[...todo, ...done].map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              now={now}
              onLog={() => setSheet({task: t})}
              onShare={() =>
                setShare({
                  title: 'Share this task',
                  hint: 'Anyone it’s assigned to can open it and log it straight away.',
                  url: taskLink(board.id, t.id),
                  message: `“${t.title}” on Workpool (${board.name}). Open it and add it when you’ve done it:`,
                })
              }
            />
          ))}
        </ul>
      </section>

      {otherAllowed && !board.archived && (
        <button type="button" onClick={() => setSheet({})} className={`${secondaryBtn} w-full border-dashed`}>
          <Plus className="h-4 w-4" /> Add other work
        </button>
      )}

      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-slate-500">My recent logs</h2>
        {!logs ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing logged yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {logs.map((it) => (
              <li key={it.id} className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{it.title}</p>
                    <p className="text-xs text-slate-500">
                      {dayLabel(it.date, today)} · {it.workTypeLabel}
                      {it.quantity > 1 ? ` × ${it.quantity}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusPill status={it.status} />
                    {it.status === 'approved' && <PointsChip points={it.points} />}
                  </div>
                </div>
                <StageTracker item={it} now={now} />
                {it.reviewNote && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold">{it.reviewerName || 'Admin'}:</span> {it.reviewNote}
                  </p>
                )}
                {(it.status === 'changes' || it.status === 'pending' || it.status === 'ongoing') && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSheet({edit: it, task: myTasks.find((t) => t.id === it.taskId)})}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />{' '}
                      {it.status === 'changes'
                        ? 'Fix and resend'
                        : it.status === 'ongoing'
                          ? 'Submit for review'
                          : 'Edit'}
                    </button>
                    {it.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          setShare({
                            title: 'Ask for review',
                            hint: 'Send your admin a link that opens this log on the Review tab.',
                            url: reviewItemLink(board.id, it.id),
                            message: `Please review my work “${it.title}” on Workpool (${board.name}):`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Ask for review
                      </button>
                    )}
                    {(it.status === 'pending' || it.status === 'ongoing') && (
                      <DeleteLogButton boardId={board.id} itemId={it.id} onDone={refresh} />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <WhatsAppContactCard context={board.name} />
      {share && <ShareSheet {...share} onClose={() => setShare(null)} />}

      {sheet && (
        <LogSheet
          board={board}
          today={today}
          task={sheet.task}
          edit={sheet.edit}
          onClose={() => setSheet(null)}
          onDone={async () => {
            setSheet(null);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function MyHero({me, total, period}: {me: WorkStanding; total: number; period: string}) {
  const {current, next, progress} = me.level;
  return (
    <section className="rounded-3xl bg-gradient-to-br from-emerald-700 to-emerald-900 p-5 text-white shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">Your finalized points {period}</p>
          <div className="flex flex-wrap items-center gap-2.5 mt-1">
            <p className="font-mono-num text-4xl font-bold leading-tight">{me.points}</p>
            {me.pendingPoints > 0 && (
              <span
                className="inline-flex items-center rounded-full bg-amber-300 px-3 py-1 text-sm font-extrabold text-amber-950 shadow-sm"
                title="Points on work in review — they join your score once finalized"
              >
                +{me.pendingPoints} pending
              </span>
            )}
          </div>
          <p className="text-sm text-emerald-100">
            Rank #{me.rank} of {total}
            {me.pendingCount > 0 ? ` · ${me.pendingCount} in review` : ''}
          </p>
        </div>
        {me.streak > 1 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-sm font-bold">
            <Flame className="h-4 w-4 text-orange-300" /> {me.streak}
          </span>
        )}
      </div>
      <div className="mt-4">
        <div className="mb-1 flex justify-between text-xs text-emerald-100">
          <span className="font-semibold text-white">{current.name}</span>
          <span>{next ? `${next.minPoints - me.allTimePoints} pts to ${next.name}` : 'Top level'}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-amber-300 transition-all" style={{width: `${Math.round(progress * 100)}%`}} />
        </div>
        <p className="mt-1 text-[11px] text-emerald-200">All-time: {me.allTimePoints} pts</p>
      </div>
    </section>
  );
}

function TaskRow({
  task,
  now,
  onLog,
  onShare,
}: {
  task: MyWorkTask;
  now: Date;
  onLog: () => void;
  onShare: () => void;
}) {
  const s = task.myItem?.status;
  // Submitted/finalized leave the to-do list; an added (Ongoing) case still
  // needs its Submit step, and a sent-back case needs a Fix.
  const submitted = Boolean(s && s !== 'changes' && s !== 'ongoing');
  const prog = task.progress;
  const dueMs = task.dueDate && task.repeat === 'none' ? new Date(`${task.dueDate}T23:59:59`).getTime() : NaN;
  const remainMs = Number.isFinite(dueMs) ? dueMs - now.getTime() : NaN;
  const item = task.myItem;
  const liveStart =
    s === 'pending'
      ? item?.submittedAt || item?.updatedAt || item?.createdAt
      : s === 'ongoing' || s === 'changes'
        ? item?.ongoingAt || item?.loggedAt || item?.updatedAt || item?.createdAt
        : undefined;
  const liveLabel =
    s === 'pending' ? 'In review' : s === 'changes' ? 'Fix needed' : s === 'ongoing' ? 'Ongoing' : '';
  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border bg-white p-3.5 ${
        task.overdue ? 'border-rose-200' : s === 'changes' || s === 'ongoing' ? 'border-sky-200' : 'border-slate-200'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          s === 'approved'
            ? 'bg-emerald-100 text-emerald-700'
            : s === 'pending'
              ? 'bg-amber-100 text-amber-700'
              : s === 'ongoing' || s === 'changes'
                ? 'bg-sky-100 text-sky-700'
                : 'bg-slate-100 text-slate-500'
        }`}
      >
        {submitted ? <CheckCircle2 className="h-5 w-5" /> : s ? <Timer className="h-5 w-5" /> : <ClipboardList className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${submitted ? 'text-slate-500' : 'text-slate-900'}`}>{task.title}</p>
        <p className="text-xs text-slate-500">
          {REPEAT_LABEL[task.repeat]}
          {task.dueDate ? ` · due ${shortDate(task.dueDate)}` : ''}
          {Number.isFinite(remainMs) ? (
            remainMs > 0 ? (
              <span className="font-mono-num font-bold text-sky-700"> · {formatDurationMs(remainMs)} left</span>
            ) : (
              <span className="font-mono-num font-semibold text-rose-600"> · overdue {formatDurationMs(-remainMs)}</span>
            )
          ) : task.overdue ? (
            <span className="font-semibold text-rose-600"> · overdue</span>
          ) : null}
          {task.requiresEvidence ? ' · proof needed' : ''}
        </p>
        {prog && (
          <div className="mt-1.5">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-emerald-500" style={{width: `${Math.min(100, (prog.approved / prog.target) * 100)}%`}} />
              <div className="h-full bg-amber-300" style={{width: `${Math.min(100, (prog.waiting / prog.target) * 100)}%`}} />
              <div className="h-full bg-sky-300" style={{width: `${Math.min(100, (prog.added / prog.target) * 100)}%`}} />
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {prog.approved + prog.waiting + prog.added} of {prog.target} logged
              {prog.waiting ? ` · ${prog.waiting} waiting for review` : ''}
              {prog.added ? ` · ${prog.added} added, not submitted` : ''}
              {task.completionBonus ? ` · +${task.completionBonus} bonus at ${prog.target}` : ''}
            </p>
          </div>
        )}
        {s === 'changes' && task.myItem?.reviewNote && (
          <p className="mt-1 text-xs text-sky-800">“{task.myItem.reviewNote}”</p>
        )}
        {s && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {s !== 'changes' && <StatusPill status={s} />}
            {liveStart && s !== 'approved' && (
              <span
                className="font-mono-num inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800"
                aria-label={`${liveLabel} for ${formatLiveElapsed(liveStart, now.toISOString())}`}
              >
                <Timer className="h-3 w-3" aria-hidden="true" />
                {liveLabel} {formatLiveElapsed(liveStart, now.toISOString())}
              </span>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onShare}
        aria-label={`Share “${task.title}”`}
        title="Share this task"
        className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
      >
        <Share2 className="h-4 w-4" />
      </button>
      {!submitted ? (
        <button type="button" onClick={onLog} className={`${primaryBtn} min-h-[40px] shrink-0 px-3`}>
          {s === 'changes' ? 'Fix' : s === 'ongoing' ? 'Submit' : prog ? 'Log' : 'Add'}
          <PointsChipInline points={task.points} perUnit={Boolean(prog)} />
        </button>
      ) : (
        <PointsChip points={task.myItem?.status === 'approved' ? task.myItem.points : task.points} muted={s !== 'approved'} />
      )}
    </li>
  );
}

/**
 * The one lifecycle as a tracker: Logged → Ongoing → In review → Finalized,
 * each step with how long it took ("Logged 2h ago", "In review 1d 3h").
 * A log sent back for a fix sits at Ongoing; resending re-enters In review.
 */
function StageTracker({item, now}: {item: WorkItem; now?: Date}) {
  const stage = workStageOf(item.status);
  const order: WorkStage[] = ['logged', 'ongoing', 'review', 'finalized'];
  const at = order.indexOf(stage);
  const nowIso = (now ?? new Date()).toISOString();
  const stamp = (s: WorkStage) =>
    s === 'logged'
      ? item.loggedAt || item.createdAt
      : s === 'ongoing'
        ? item.ongoingAt || item.reviewedAt || item.updatedAt
        : s === 'review'
          ? item.submittedAt || item.updatedAt
          : item.finalizedAt || item.reviewedAt || item.updatedAt;
  // Finalized freezes the clock at the finalize stamp; everything else
  // ticks live off the parent's `now` (1s) so admin and employee both see
  // the same moving timer.
  const freezeIso = item.finalizedAt || item.reviewedAt || item.updatedAt;
  const currentStart = stamp(stage);
  const loggedStart = stamp('logged');
  return (
    <>
      <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1" aria-label={`Stage: ${WORK_STAGE_LABEL[stage]}`}>
        {order.map((s, i) => {
          const done = i < at;
          const current = s === stage;
          const ts = stamp(s);
          const next = i + 1 < order.length ? stamp(order[i + 1]) : undefined;
          const chipTime = !ts
            ? ''
            : current && stage !== 'finalized'
              ? formatLiveElapsed(ts, nowIso)
              : done && next && Date.parse(next) > Date.parse(ts)
                ? formatElapsed(ts, next)
                : formatElapsed(ts, stage === 'finalized' ? freezeIso : nowIso);
          return (
            <li key={s} className="flex items-center gap-1.5">
              {i > 0 && <span className={`h-px w-3 ${done || current ? 'bg-emerald-400' : 'bg-slate-200'}`} aria-hidden="true" />}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  current
                    ? 'bg-slate-900 text-white'
                    : done
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                {WORK_STAGE_LABEL[s]}
                {(done || current) && ts && chipTime && (
                  <span className="font-mono-num font-semibold opacity-80">{chipTime}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {stage !== 'finalized' && currentStart ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700" aria-label={`${WORK_STAGE_LABEL[stage]} live timer`}>
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-500" aria-hidden="true" />
          <Timer className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
          {WORK_STAGE_LABEL[stage]} for{' '}
          <span className="font-mono-num text-sm font-bold tabular-nums text-slate-900">
            {formatLiveElapsed(currentStart, nowIso)}
          </span>
          <span className="text-[11px] font-medium text-slate-400">live</span>
        </p>
      ) : stage === 'finalized' && loggedStart && freezeIso ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
          <Timer className="h-3.5 w-3.5" aria-hidden="true" />
          Finalized · added to finalized took{' '}
          <span className="font-mono-num font-bold tabular-nums">{formatLiveElapsed(loggedStart, freezeIso)}</span>
        </p>
      ) : null}
    </>
  );
}

function PointsChipInline({points, perUnit = false}: {points: number; perUnit?: boolean}) {
  return (
    <span className="font-mono-num rounded-md bg-white/20 px-1.5 text-xs">
      +{points}
      {perUnit ? ' each' : ''}
    </span>
  );
}

function DeleteLogButton({boardId, itemId, onDone}: {boardId: string; itemId: string; onDone: () => void}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirm) {
    return (
      <button
        type="button"
        onClick={() => setConfirm(true)}
        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" /> Delete
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await workApi.deleteLog(boardId, itemId);
            onDone();
          } finally {
            setBusy(false);
          }
        }}
        className="font-semibold text-rose-600 cursor-pointer"
      >
        {busy ? 'Deleting…' : 'Yes, delete'}
      </button>
      <button type="button" onClick={() => setConfirm(false)} className="font-semibold text-slate-500 cursor-pointer">
        Keep
      </button>
    </span>
  );
}

function LogSheet({
  board,
  today,
  task,
  edit,
  onClose,
  onDone,
}: {
  board: WorkSprint;
  today: string;
  task?: MyWorkTask;
  edit?: WorkItem;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const {success: toast} = useToast();
  const fixingStatus = task?.myItem?.status;
  const fixing =
    fixingStatus === 'changes' || fixingStatus === 'ongoing' ? task?.myItem?.id : undefined;
  const editId = edit?.id || fixing;
  const submittingOngoing = edit?.status === 'ongoing' || (!edit && fixingStatus === 'ongoing');
  const [typeId, setTypeId] = useState(edit?.workTypeId || board.workTypes[0]?.id || '');
  const [title, setTitle] = useState(edit && !edit.taskId ? edit.title : '');
  const [quantity, setQuantity] = useState(edit?.quantity || task?.myItem?.quantity || 1);
  const [date, setDate] = useState(edit?.date || today);
  const [note, setNote] = useState(edit?.note || task?.myItem?.note || '');
  const [link, setLink] = useState(edit?.evidence?.find((e) => !e.fileId)?.url || '');
  const [files, setFiles] = useState<WorkEvidence[]>(edit?.evidence?.filter((e) => e.fileId) ?? []);
  const [uploading, setUploading] = useState<{name: string; pct: number} | null>(null);
  // Offline: files kept on this device until they can be uploaded.
  const [localFiles, setLocalFiles] = useState<File[]>([]);
  const [savedOffline, setSavedOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const type = board.workTypes.find((t) => t.id === typeId);
  const isTask = Boolean(task || edit?.taskId);
  const needsProof = isTask ? Boolean(task?.requiresEvidence) : Boolean(type?.requiresEvidence);
  // Quantity tasks: log how many you did, up to what's left of the target.
  const prog = task?.progress;
  const fixingQty = edit?.quantity || task?.myItem?.quantity || 0;
  const left = prog
    ? Math.max(1, prog.target - prog.approved - prog.waiting - prog.added + fixingQty)
    : 0;
  const points = task
    ? prog
      ? task.points * quantity
      : task.points
    : (type?.points ?? 0) * quantity;

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setError('');
    for (const file of Array.from(list).slice(0, 5 - files.length - localFiles.length)) {
      if (!navigator.onLine) {
        setLocalFiles((cur) => [...cur, file]);
        continue;
      }
      setUploading({name: file.name, pct: 0});
      try {
        const {fileId} = await uploadWorkFileApi(board.id, file, (pct) => setUploading({name: file.name, pct}));
        setFiles((cur) => [...cur, {url: `https://drive.google.com/file/d/${fileId}/view`, fileId, label: file.name, mimeType: file.type}]);
      } catch (err) {
        if (isNetworkError(err)) {
          setLocalFiles((cur) => [...cur, file]);
          continue;
        }
        setError(err instanceof Error ? err.message : 'Upload failed');
        break;
      }
    }
    setUploading(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const url = link.trim();
    if (uploading) {
      setError('Wait for the file to finish uploading.');
      return;
    }
    if (needsProof && !url && files.length === 0 && localFiles.length === 0) {
      setError('Add proof: a file, or a link to a ticket, document, photo or post.');
      return;
    }
    if (url && !/^https?:\/\//i.test(url)) {
      setError('The proof link should start with https://');
      return;
    }
    setBusy(true);
    setError('');
    const evidence: WorkEvidence[] = [...files, ...(url ? [{url}] : [])];
    const input: LogInput = editId
      ? {note: note.trim(), evidence, ...(isTask ? (prog ? {quantity} : {}) : {workTypeId: typeId, title: title.trim() || type?.label, quantity, date})}
      : task
        ? {taskId: task.id, note: note.trim(), evidence, date: today, ...(prog ? {quantity} : {})}
        : {workTypeId: typeId, title: title.trim() || type?.label, quantity, date, note: note.trim(), evidence};
    // No connection: keep it on this device; it's sent (files first) when back online.
    const saveOffline = async () => {
      await addToOutbox({
        kind: 'work-log',
        label: `${task?.title || edit?.title || title.trim() || type?.label || 'Work'} · ${board.name}`,
        payload: {boardId: board.id, input, ...(editId ? {editId} : {})},
        files: localFiles.map((f) => ({name: f.name, type: f.type || 'application/octet-stream', blob: f})),
      });
      setSavedOffline(true);
      window.setTimeout(() => void onDone().catch(() => onClose()), 1600);
    };
    try {
      if (!navigator.onLine) {
        await saveOffline();
        return;
      }
      // Files picked while offline upload now.
      for (const f of localFiles) {
        const {fileId} = await uploadWorkFileApi(board.id, f);
        input.evidence = [...(input.evidence ?? []), {url: `https://drive.google.com/file/d/${fileId}/view`, fileId, label: f.name, mimeType: f.type}];
      }
      if (editId) await workApi.editLog(board.id, editId, input);
      else await workApi.log(board.id, input);
      toast(editId ? (submittingOngoing ? 'Sent for review' : 'Log updated') : 'Case added — Ongoing');
      await onDone();
    } catch (err) {
      if (isNetworkError(err)) {
        try {
          await saveOffline();
          return;
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : 'Could not save it on this device');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Could not save');
      }
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={
        editId
          ? submittingOngoing
            ? 'Submit for review'
            : 'Update your log'
          : task?.progress
            ? 'Log progress'
            : task
              ? 'Add case'
              : 'Add other work'
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {savedOffline && (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong>Saved on this device.</strong> You’re offline; it will be sent automatically when you’re back online.
          </p>
        )}
        {isTask ? (
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-bold text-slate-900">{task?.title || edit?.title}</p>
            {task?.details && <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{task.details}</p>}
            {prog && (
              <div className="mt-3">
                <label htmlFor="wl-tqty" className={labelCls}>
                  How many did you do? ({prog.approved + prog.waiting + prog.added - fixingQty} of {prog.target} logged so far)
                </label>
                <input
                  id="wl-tqty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={left}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.min(left, Number(e.target.value) || 1)))}
                  className={inputCls}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {task?.points} pts each
                  {task?.completionBonus ? `, plus ${task.completionBonus} bonus when all ${prog.target} are approved` : ''}.
                </p>
              </div>
            )}
          </div>
        ) : (
          <>
            <div>
              <span className={labelCls}>What kind of work?</span>
              <div className="flex flex-wrap gap-2">
                {board.workTypes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTypeId(t.id)}
                    aria-pressed={t.id === typeId}
                    className={`min-h-[40px] rounded-xl border px-3 text-sm font-semibold cursor-pointer ${
                      t.id === typeId ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 text-slate-700'
                    }`}
                  >
                    {t.label} <span className="font-mono-num text-xs text-slate-500">+{t.points}</span>
                  </button>
                ))}
              </div>
              {type?.hint && <p className="mt-1 text-[11px] text-slate-500">{type.hint}</p>}
            </div>
            <div>
              <label htmlFor="wl-title" className={labelCls}>What did you do? (optional)</label>
              <input id="wl-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} className={inputCls} placeholder={type?.label} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wl-qty" className={labelCls}>How many?</label>
                <input
                  id="wl-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="wl-date" className={labelCls}>Day</label>
                <input
                  id="wl-date"
                  type="date"
                  value={date}
                  min={board.startDate}
                  max={today}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </>
        )}
        <div>
          <span className={labelCls}>Proof {needsProof ? '(a file or a link is required)' : '(optional)'}</span>
          {files.length > 0 && (
            <ul className="mb-2 space-y-1">
              {files.map((f) => (
                <li key={f.fileId} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                  <span className="min-w-0 flex-1 truncate">{f.label || 'File'}</span>
                  <button
                    type="button"
                    onClick={() => setFiles((cur) => cur.filter((x) => x.fileId !== f.fileId))}
                    aria-label={`Remove ${f.label || 'file'}`}
                    className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {localFiles.length > 0 && (
            <ul className="mb-2 space-y-1">
              {localFiles.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <FileText className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="text-[11px]">on this device</span>
                  <button
                    type="button"
                    onClick={() => setLocalFiles((cur) => cur.filter((_, j) => j !== i))}
                    aria-label={`Remove ${f.name}`}
                    className="rounded p-1 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {uploading && (
            <p className="mb-2 text-xs font-semibold text-slate-600">
              Uploading {uploading.name}… {uploading.pct}%
            </p>
          )}
          {files.length < 5 && (
            <label className={`${secondaryBtn} mb-2 w-full cursor-pointer border-dashed`}>
              <input
                type="file"
                multiple
                className="sr-only"
                disabled={Boolean(uploading)}
                onChange={(e) => {
                  void addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Paperclip className="h-4 w-4" /> Attach files (photo, screenshot, document)
            </label>
          )}
          <label htmlFor="wl-link" className="mb-1 block text-[11px] font-semibold text-slate-500">
            …or paste a link
          </label>
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="wl-link"
              type="url"
              inputMode="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://"
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>
        <div>
          <label htmlFor="wl-note" className={labelCls}>Note for your admin (optional)</label>
          <textarea id="wl-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className={inputCls} />
        </div>
        <ErrorNote message={error} />
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Check className="h-4 w-4" />}
          {editId
            ? submittingOngoing
              ? 'Submit for review'
              : 'Send for review again'
            : prog
              ? `Add progress · +${points} pts`
              : `Add case · +${points} pts`}
        </button>
      </form>
    </Sheet>
  );
}

/* ============================================================= Leaderboard */

function LeaderboardTab({detail, uid, admin}: {detail: BoardDetail; uid: string; admin: boolean}) {
  const {board, summary} = detail;
  const [periods, setPeriods] = useState<WorkPeriodRecord[] | null>(null);
  const [closing, setClosing] = useState(false);
  const [msg, setMsg] = useState('');
  const loadPeriods = useCallback(() => {
    workApi.periods(board.id).then((r) => setPeriods(r.periods)).catch(() => setPeriods([]));
  }, [board.id]);
  useEffect(loadPeriods, [loadPeriods]);

  const qualifyNote =
    (board.rules.minActiveDays || 0) > 0 || (board.rules.minApproved || 0) > 0
      ? `To qualify: ${[
          board.rules.minActiveDays ? `${board.rules.minActiveDays} active days` : '',
          board.rules.minApproved ? `${board.rules.minApproved} finalized tasks` : '',
        ]
          .filter(Boolean)
          .join(' and ')}.`
      : '';

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <h2 className="font-display font-bold text-slate-900">
              {board.cadence === 'ongoing' ? periodLabel(detail.currentPeriod) : 'Sprint standings'}
            </h2>
            <p className="text-xs text-slate-500">
              {summary.totalPoints} pts earned · {summary.totalApproved} finalized · {summary.activeToday} active today
            </p>
          </div>
          <Trophy className="h-6 w-6 text-amber-500" />
        </div>
        {summary.standings.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">No one on this board yet.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {summary.standings.map((s) => (
              <li key={s.member.id} className={`flex items-center gap-3 p-3.5 ${s.member.id === uid ? 'bg-emerald-50/60' : ''}`}>
                <span
                  className={`font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    s.rank === 1 ? 'bg-amber-300 text-amber-950' : s.rank === 2 ? 'bg-slate-300 text-slate-900' : s.rank === 3 ? 'bg-orange-300 text-orange-950' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {s.rank}
                </span>
                <Avatar seed={s.member.avatarSeed} fallback={s.member.id} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {s.member.name}
                    {s.member.id === uid ? ' (you)' : ''}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {s.level.current.name}
                    {s.streak > 1 ? ` · 🔥 ${s.streak}` : ''}
                    {s.member.team ? ` · ${s.member.team}` : ''}
                    {!s.qualifies ? ' · not qualified yet' : ''}
                    {(admin || s.member.id === uid) && s.pendingCount
                      ? ` · ${s.pendingCount} in review${s.pendingPoints ? ` (+${s.pendingPoints} pts)` : ''}`
                      : ''}
                  </p>
                  {s.badges.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {s.badges.map((b) => (
                        <span key={b} title={WORK_BADGES[b].description} className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                          {WORK_BADGES[b].name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="font-mono-num shrink-0 text-lg font-bold text-slate-900">{s.points}</span>
              </li>
            ))}
          </ol>
        )}
        {qualifyNote && <p className="border-t border-slate-100 p-3 text-xs text-slate-500">{qualifyNote}</p>}
      </section>

      {summary.teams.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-slate-500">Departments</h2>
          <ul className="space-y-1.5">
            {summary.teams.map((t) => (
              <li key={t.team} className="flex justify-between text-sm">
                <span className="font-semibold text-slate-800">{t.team} <span className="text-xs text-slate-500">({t.members})</span></span>
                <span className="font-mono-num font-bold">{t.points}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {board.cadence === 'ongoing' && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Past {board.period === 'week' ? 'weeks' : 'months'}
            </h2>
            {admin && (
              <button
                type="button"
                disabled={closing}
                onClick={async () => {
                  setClosing(true);
                  setMsg('');
                  try {
                    const {period} = await workApi.closePeriod(board.id);
                    setMsg(`${periodLabel(period.key)} saved.`);
                    loadPeriods();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Could not close');
                  } finally {
                    setClosing(false);
                  }
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
              >
                {closing ? 'Saving…' : `Save last ${board.period === 'week' ? 'week' : 'month'} now`}
              </button>
            )}
          </div>
          {msg && <p className="mb-2 text-xs font-semibold text-slate-600">{msg}</p>}
          {!periods ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : periods.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
              Totals are saved automatically a few days after each {board.period === 'week' ? 'week' : 'month'} ends
              {board.rules.closeGraceDays !== undefined ? ` (${board.rules.closeGraceDays} days to finish reviews)` : ''}.
            </p>
          ) : (
            <div className="space-y-2">
              {periods.map((p) => (
                <PeriodCard key={p.key} period={p} uid={uid} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function PeriodCard({period, uid}: {period: WorkPeriodRecord; uid: string}) {
  const mine = period.results.find((r) => r.memberId === uid);
  return (
    <details className="rounded-2xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer items-center justify-between gap-3 p-4">
        <span>
          <span className="block font-semibold text-slate-900">{periodLabel(period.key)}</span>
          <span className="text-xs text-slate-500">
            {period.totalPoints} pts · winner: {period.results[0]?.name || '—'}
            {mine ? ` · you: #${mine.rank}, ${mine.points} pts` : ''}
          </span>
        </span>
        <Trophy className="h-5 w-5 shrink-0 text-amber-500" />
      </summary>
      <ol className="divide-y divide-slate-100 border-t border-slate-100">
        {period.results.map((r) => (
          <li key={r.memberId} className="flex justify-between gap-3 px-4 py-2 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-mono-num mr-2 text-slate-500">#{r.rank}</span>
              {r.name}
              {!r.qualifies && <span className="text-xs text-slate-400"> (not qualified)</span>}
            </span>
            <span className="font-mono-num font-bold">{r.points}</span>
          </li>
        ))}
      </ol>
      {period.pendingAtClose > 0 && (
        <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">
          {period.pendingAtClose} log(s) were still waiting for review when this was saved.
        </p>
      )}
    </details>
  );
}

/* ================================================================== Review */

function ReviewTab({detail, onChanged, linkItem}: {detail: BoardDetail; onChanged: () => Promise<void>; linkItem?: string | null}) {
  const {board, today} = detail;
  const now = useNow(1000);
  const tasks = detail.tasks as WorkTask[];
  const [items, setItems] = useState<WorkItem[] | null>(null);
  const [ongoingItems, setOngoingItems] = useState<WorkItem[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const load = useCallback(() => {
    // A failed refresh keeps the list on screen instead of blanking it.
    workApi.listItems(board.id, {status: 'pending', limit: 200}).then((r) => setItems(r.items)).catch(() => setItems((p) => p ?? []));
    // Added (Ongoing) cases the employee has not submitted yet — visible to
    // the admin with their live timers, but nothing to approve here.
    Promise.all([
      workApi.listItems(board.id, {status: 'ongoing', limit: 200}).then((r) => r.items).catch(() => []),
      workApi.listItems(board.id, {status: 'changes', limit: 200}).then((r) => r.items).catch(() => []),
    ]).then(([a, b]) =>
      setOngoingItems([...a, ...b].sort((x, y) => x.createdAt.localeCompare(y.createdAt))),
    );
  }, [board.id]);
  useEffect(load, [load]);
  useLiveRefresh(load, items !== null);

  if (!items) return <WorkpoolLoader label="Loading work to review…" className="min-h-[180px]" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{items.length} waiting. Oldest first.</p>
        <button
          type="button"
          onClick={() => setShareOpen((v) => !v)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Link2 className="h-3.5 w-3.5" /> Ask someone to review
        </button>
      </div>
      {shareOpen && <ReviewerLinkCard board={board} compact />}
      {linkItem && !items.some((x) => x.id === linkItem) && (
        <p className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          The log in your link has already been reviewed (or was deleted). Here’s what’s still waiting.
        </p>
      )}
      {items.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
          <ReviewArt className="mx-auto h-36 w-auto" />
          <p className="mt-3 font-display text-lg font-bold text-slate-900">All caught up</p>
          <p className="text-sm text-slate-500">Nothing is waiting for review right now.</p>
        </div>
      ) : (
        [...items]
          .reverse()
          .sort((a, b) => Number(b.id === linkItem) - Number(a.id === linkItem))
          .map((it) => (
            <ReviewCard
              key={it.id}
              item={it}
              board={board}
              today={today}
              now={now}
              task={it.taskId ? tasks.find((t) => t.id === it.taskId) : undefined}
              suggested={
                it.taskId
                  ? (() => {
                      const t = tasks.find((x) => x.id === it.taskId);
                      return t ? t.points * (t.target ? it.quantity : 1) : 0;
                    })()
                  : (board.workTypes.find((t) => t.id === it.workTypeId)?.points ?? 0) * it.quantity
              }
              onDone={async () => {
                setItems((cur) => (cur ? cur.filter((x) => x.id !== it.id) : cur));
                await onChanged();
              }}
            />
          ))
      )}

      {ongoingItems.length > 0 && (
        <section className="pt-2">
          <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-slate-500">
            Added · Ongoing — not submitted yet ({ongoingItems.length})
          </h3>
          <p className="mb-2 text-xs text-slate-500">
            These cases are added and counting, but their owner hasn’t sent them for review yet.
          </p>
          <div className="space-y-3">
            {ongoingItems.map((it) => {
              const member = board.members.find((m) => m.id === it.memberId);
              return (
                <article key={it.id} className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
                  <div className="flex items-start gap-3">
                    <Avatar seed={member?.avatarSeed} fallback={it.memberId} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">{it.memberName}</p>
                      <p className="text-xs text-slate-500">
                        {dayLabel(it.date, today)} · {it.taskId ? 'Assigned task' : it.workTypeLabel}
                        {it.quantity > 1 ? ` × ${it.quantity}` : ''}
                      </p>
                    </div>
                    <StatusPill status={it.status} />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-900">{it.title}</p>
                  <StageTracker item={it} now={now} />
                  {it.status === 'changes' && it.reviewNote && (
                    <p className="mt-1 text-xs text-sky-800">Sent back: “{it.reviewNote}”</p>
                  )}
                  {it.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{it.note}</p>}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function ReviewCard({
  item,
  board,
  today,
  now,
  task,
  suggested,
  onDone,
}: {
  item: WorkItem;
  board: WorkSprint;
  today: string;
  now: Date;
  task?: WorkTask;
  suggested: number;
  onDone: () => Promise<void>;
}) {
  const {success: toast} = useToast();
  const member = board.members.find((m) => m.id === item.memberId);
  const [points, setPoints] = useState(String(suggested));
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'sendback' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision: 'finalize' | 'sendback') {
    if (decision !== 'finalize' && !note.trim()) {
      setError('Add a short note so they know why.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const p = Number(points);
      await workApi.review(
        board.id,
        item.id,
        decision,
        note.trim() || undefined,
        decision === 'finalize' && Number.isFinite(p) && p !== suggested ? p : undefined,
      );
      toast(decision === 'finalize' ? 'Work finalized' : 'Sent back to Ongoing');
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      setBusy(false);
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start gap-3">
        <Avatar seed={member?.avatarSeed} fallback={item.memberId} size={36} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">{item.memberName}</p>
          <p className="text-xs text-slate-500">
            {dayLabel(item.date, today)} · {item.taskId ? 'Assigned task' : item.workTypeLabel}
            {item.quantity > 1 || task?.target ? ` × ${item.quantity}` : ''}
            {task?.target ? ` of ${task.target}` : ''}
          </p>
        </div>
      </div>
      {task?.target && task.completionBonus ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          +{task.completionBonus} bonus is added automatically if this approval completes the {task.target} (leave the points as
          they are).
        </p>
      ) : null}
      <p className="mt-3 text-sm font-semibold text-slate-900">{item.title}</p>
      <StageTracker item={item} now={now} />
      <p className="mt-1 text-[11px] text-slate-500">
        In review for{' '}
        <span className="font-mono-num font-bold tabular-nums text-slate-700">
          {formatLiveElapsed(stageStartedAt(item, 'review'), now.toISOString())}
        </span>{' '}
        · logged {formatElapsed(item.loggedAt || item.createdAt)}
      </p>
      {item.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{item.note}</p>}
      {item.evidence?.map((ev) => (
        <a
          key={ev.url}
          href={ev.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-1.5 truncate text-sm font-semibold text-emerald-700 underline"
        >
          {ev.fileId ? <FileText className="h-4 w-4 shrink-0" /> : <Link2 className="h-4 w-4 shrink-0" />}{' '}
          {ev.label || ev.url}
        </a>
      ))}

      {mode ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            autoFocus
            placeholder="What should they fix?"
            className={inputCls}
          />
          <ErrorNote message={error} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void decide(mode)} className={`${primaryBtn} flex-1`}>
              {busy ? <Spinner /> : null}
              Send back to Ongoing
            </button>
            <button type="button" onClick={() => { setMode(null); setError(''); }} className={secondaryBtn}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <ErrorNote message={error} />
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              Points
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={10000}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                className="font-mono-num w-20 min-h-[40px] rounded-lg border border-slate-300 px-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void decide('finalize')}
              className="ml-auto inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer spring-btn"
            >
              {busy ? <Spinner /> : <Check className="h-4 w-4" />} Finalize
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode('sendback')} className={`${secondaryBtn} flex-1 min-h-[40px]`}>
              <Undo2 className="h-4 w-4" /> Send back for a fix
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/* ================================================================== Manage */

/**
 * A link that opens this board's Review tab (after sign-in), to send to a
 * manager or another admin. Only company admins can approve, so anyone else
 * who opens it just sees the board.
 */
function ReviewerLinkCard({board, compact = false}: {board: WorkSprint; compact?: boolean}) {
  const url = `${window.location.origin}${wp.board(board.id, 'review')}`;
  return (
    <section className={compact ? 'rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4' : 'rounded-2xl border border-slate-200 bg-white p-4'}>
      <h2 className="font-semibold text-slate-900">Reviewer link</h2>
      <p className="mb-3 text-xs text-slate-500">
        Send to a manager or another admin: it opens this board’s Review tab after they sign in. Only admins in your
        company can approve work.
      </p>
      <ShareLink
        url={url}
        label="reviewer link"
        message={`Please review the work waiting on "${board.name}" in Workpool:`}
      />
    </section>
  );
}

/** Admins: send this board to the company's Workpool Google Sheet. */
function SheetCard({board, onChanged}: {board: WorkSprint; onChanged: () => Promise<void>}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState(board.sheetUrl || '');
  const [at, setAt] = useState(board.sheetSyncedAt || '');
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">Google Sheet</h2>
      <p className="mb-3 text-xs text-slate-500">
        Workpool’s own sheet, “Workpool - All Boards”, in the Workpool folder of your company Google Drive. This board gets three
        tabs: Leaderboard, Logs and Months. It updates itself after approvals once it’s been created.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const r = await workApi.syncSheet(board.id);
              setUrl(r.url);
              setAt(r.syncedAt);
              await onChanged();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not update the sheet');
            } finally {
              setBusy(false);
            }
          }}
          className={secondaryBtn}
        >
          {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />} {url ? 'Update Google Sheet' : 'Send to Google Sheet'}
        </button>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-emerald-700 underline">
            Open the sheet
          </a>
        )}
      </div>
      {at && <p className="mt-2 text-[11px] text-slate-500">Last updated {new Date(at).toLocaleString()}</p>}
      <ErrorNote message={error} />
    </section>
  );
}

function ManageTab({
  detail,
  uid,
  onChanged,
  onDeleted,
}: {
  detail: BoardDetail;
  uid: string;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) {
  const {board, today} = detail;
  const now = useNow(1000);
  const tasks = (detail.tasks as WorkTask[]).filter((t) => !t.archived);
  const [taskSheet, setTaskSheet] = useState<{task?: WorkTask; bulk?: boolean} | null>(null);
  const [share, setShare] = useState<{title: string; hint: string; url: string; message: string} | null>(null);
  const inviteUrl = `${window.location.origin}${wp.join(board.inviteCode)}`;

  return (
    <div className="space-y-6">
      {/* Tasks */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Assigned tasks</h2>
          <div className="flex gap-2">
            <button type="button" onClick={() => setTaskSheet({bulk: true})} className={`${secondaryBtn} min-h-[40px] px-3`}>
              <Plus className="h-4 w-4" /> Several
            </button>
            <button type="button" onClick={() => setTaskSheet({})} className={`${primaryBtn} min-h-[40px] px-3`}>
              <Plus className="h-4 w-4" /> Task
            </button>
          </div>
        </div>
        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-500">
            No tasks yet. Add the jobs people should do each day — they’ll see them as a checklist.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {tasks.map((t) => {
              const who = t.forEveryone
                ? 'Everyone'
                : [
                    ...(t.departments ?? []),
                    ...t.assigneeIds.map((id) => board.members.find((m) => m.id === id)?.name.split(' ')[0]),
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Nobody';
              const dueMs = t.dueDate && t.repeat === 'none' ? new Date(`${t.dueDate}T23:59:59`).getTime() : NaN;
              const remainMs = Number.isFinite(dueMs) ? dueMs - now.getTime() : NaN;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setTaskSheet({task: t})}
                    className="flex w-full items-center gap-3 p-3.5 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{t.title}</p>
                      <p className="truncate text-xs text-slate-500">
                        {REPEAT_LABEL[t.repeat]}
                        {t.dueDate ? ` · due ${shortDate(t.dueDate)}` : ''}
                        {Number.isFinite(remainMs) ? (
                          remainMs > 0 ? (
                            <span className="font-mono-num font-bold text-sky-700"> · {formatDurationMs(remainMs)} left</span>
                          ) : (
                            <span className="font-mono-num font-semibold text-rose-600"> · overdue {formatDurationMs(-remainMs)}</span>
                          )
                        ) : null}{' '}
                        · {who}
                        {t.requiresEvidence ? ' · proof' : ''}
                        {t.target ? ` · target ${t.target}` : ''}
                      </p>
                    </div>
                    <PointsChip points={t.points} muted />
                    <Pencil className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setShare({
                        title: 'Share this task',
                        hint: 'People it’s assigned to open it and log it straight away. Others just see the board.',
                        url: taskLink(board.id, t.id),
                        message: `Task for you on Workpool: “${t.title}” (${board.name}). Open it and add it when you’ve done it:`,
                      })
                    }
                    className="mx-3.5 mb-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share task link
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Invite */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Invite link</h2>
        <p className="mb-3 text-xs text-slate-500">
          {board.autoJoin !== false
            ? 'Everyone in your company is already on this board. Use the link for anyone missing.'
            : 'Share this link with the people who should join.'}
        </p>
        <ShareLink
          url={inviteUrl}
          label="invite link"
          message={`Join "${board.name}" on Workpool: log your tasks and earn points.`}
          extra={
            <button
              type="button"
              onClick={async () => {
                await workApi.resetInvite(board.id);
                await onChanged();
              }}
              className={`${secondaryBtn} shrink-0 px-3`}
              title="Make a new link (the old one stops working)"
              aria-label="Make a new invite link"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          }
        />
      </section>

      {/* Reviewer link */}
      <ReviewerLinkCard board={board} />

      <SheetCard board={board} onChanged={onChanged} />
      {share && <ShareSheet {...share} onClose={() => setShare(null)} />}

      <MembersSection board={board} uid={uid} onChanged={onChanged} />
      <SettingsSection board={board} onChanged={onChanged} onDeleted={onDeleted} />

      {taskSheet && (
        <TaskSheet
          board={board}
          today={today}
          task={taskSheet.task}
          bulk={taskSheet.bulk}
          onClose={() => setTaskSheet(null)}
          onDone={async () => {
            setTaskSheet(null);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

function TaskSheet({
  board,
  today,
  task,
  bulk = false,
  onClose,
  onDone,
}: {
  board: WorkSprint;
  today: string;
  task?: WorkTask;
  /** "Add several": one task per line, sharing the settings below. */
  bulk?: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const {success: toast} = useToast();
  const [title, setTitle] = useState(task?.title || '');
  const [lines, setLines] = useState('');
  const [departments, setDepartments] = useState<Set<string>>(new Set(task?.departments || []));
  const [hasTarget, setHasTarget] = useState(Boolean(task?.target));
  const [target, setTarget] = useState(String(task?.target ?? 10));
  const [bonus, setBonus] = useState(String(task?.completionBonus ?? 0));
  const [progress, setProgress] = useState('');
  const [details, setDetails] = useState(task?.details || '');
  const [points, setPoints] = useState(String(task?.points ?? 10));
  const [repeat, setRepeat] = useState<WorkTaskRepeat>(task?.repeat || 'daily');
  const [dueDate, setDueDate] = useState(task?.dueDate || today);
  const [everyone, setEveryone] = useState(task ? Boolean(task.forEveryone) : true);
  const [assignees, setAssignees] = useState<Set<string>>(new Set(task?.assigneeIds || []));
  const [proof, setProof] = useState(Boolean(task?.requiresEvidence));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const members = useMemo(() => [...board.members].sort((a, b) => a.name.localeCompare(b.name)), [board.members]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = Number(points);
    const titles = bulk
      ? lines.split('\n').map((l) => l.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean).slice(0, 50)
      : [title.trim()].filter(Boolean);
    if (titles.length === 0) return setError(bulk ? 'Write at least one task, one per line.' : 'Give the task a name.');
    if (!Number.isFinite(p) || p < 0) return setError('Points must be 0 or more.');
    const t = Math.round(Number(target));
    if (hasTarget && (!Number.isFinite(t) || t < 1)) return setError('The target must be 1 or more.');
    if (!everyone && assignees.size === 0 && departments.size === 0) {
      return setError('Pick people or a department, or choose everyone.');
    }
    setBusy(true);
    setError('');
    const base: Omit<TaskInput, 'title'> = {
      details: details.trim(),
      points: p,
      repeat,
      ...(repeat === 'none' ? {dueDate} : {}),
      forEveryone: everyone,
      assigneeIds: everyone ? [] : [...assignees],
      departments: everyone ? [] : [...departments],
      target: hasTarget ? t : 0,
      completionBonus: hasTarget ? Math.max(0, Math.round(Number(bonus) || 0)) : 0,
      requiresEvidence: proof,
    };
    try {
      if (task) {
        await workApi.updateTask(board.id, task.id, {...base, title: titles[0]});
        toast('Task saved');
      } else {
        for (let i = 0; i < titles.length; i++) {
          if (titles.length > 1) setProgress(`Adding ${i + 1} of ${titles.length}…`);
          await workApi.createTask(board.id, {...base, title: titles[i]});
        }
        toast(titles.length > 1 ? `${titles.length} tasks added` : 'Task added');
      }
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the task');
      setProgress('');
      setBusy(false);
    }
  }

  return (
    <Sheet title={task ? 'Edit task' : bulk ? 'Add several tasks' : 'New task'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {bulk ? (
          <div>
            <label htmlFor="wt-lines" className={labelCls}>Tasks, one per line (up to 50)</label>
            <textarea
              id="wt-lines"
              value={lines}
              onChange={(e) => setLines(e.target.value)}
              rows={6}
              placeholder={'Call back yesterday’s missed calls\nUpdate the price list\nClear the shared inbox'}
              className={inputCls}
            />
            <p className="mt-1 text-[11px] text-slate-500">They all get the points, people and settings below.</p>
          </div>
        ) : (
          <div>
            <label htmlFor="wt-title" className={labelCls}>Task</label>
            <input id="wt-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="e.g. Reply to all open tickets" className={inputCls} />
          </div>
        )}
        <div>
          <label htmlFor="wt-details" className={labelCls}>Details (optional)</label>
          <textarea id="wt-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={2} maxLength={1000} className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="wt-points" className={labelCls}>{hasTarget ? 'Points each' : 'Points'}</label>
            <input id="wt-points" type="number" inputMode="numeric" min={0} max={10000} value={points} onChange={(e) => setPoints(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="wt-repeat" className={labelCls}>How often</label>
            <select id="wt-repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as WorkTaskRepeat)} className={inputCls}>
              {(Object.keys(REPEAT_LABEL) as WorkTaskRepeat[]).map((r) => (
                <option key={r} value={r}>{REPEAT_LABEL[r]}</option>
              ))}
            </select>
          </div>
        </div>
        <Toggle
          checked={hasTarget}
          onChange={setHasTarget}
          label="Quantity target"
          hint="e.g. “Resolve 10 tickets”: people log how many they did, earning points for each."
        />
        {hasTarget && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="wt-target" className={labelCls}>Target</label>
              <input id="wt-target" type="number" inputMode="numeric" min={1} max={1000} value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="wt-bonus" className={labelCls}>Bonus when complete</label>
              <input id="wt-bonus" type="number" inputMode="numeric" min={0} max={10000} value={bonus} onChange={(e) => setBonus(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}
        {repeat === 'none' && (
          <div>
            <label htmlFor="wt-due" className={labelCls}>Due</label>
            <input id="wt-due" type="date" value={dueDate} min={board.startDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </div>
        )}
        <Toggle checked={everyone} onChange={setEveryone} label="Everyone on the board" hint="Each person logs it for themselves." />
        {!everyone && (board.teams?.length ?? 0) > 0 && (
          <div>
            <span className={labelCls}>Departments</span>
            <div className="flex flex-wrap gap-2">
              {board.teams!.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={departments.has(d)}
                  onClick={() => {
                    const next = new Set(departments);
                    if (next.has(d)) next.delete(d);
                    else next.add(d);
                    setDepartments(next);
                  }}
                  className={`min-h-[38px] rounded-xl border px-3 text-sm font-semibold cursor-pointer ${
                    departments.has(d) ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Everyone in a chosen department gets it, including people moved there later.</p>
          </div>
        )}
        {!everyone && (
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
            {members.map((m) => (
              <label key={m.id} className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-slate-50">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-emerald-600"
                  checked={assignees.has(m.id)}
                  onChange={(e) => {
                    const next = new Set(assignees);
                    if (e.target.checked) next.add(m.id);
                    else next.delete(m.id);
                    setAssignees(next);
                  }}
                />
                <Avatar seed={m.avatarSeed} fallback={m.id} size={24} />
                <span className="text-sm text-slate-800">{m.name}</span>
              </label>
            ))}
          </div>
        )}
        <Toggle checked={proof} onChange={setProof} label="Proof needed" hint="They must attach a file or add a link when logging it." />
        <ErrorNote message={error} />
        {progress && <p className="text-xs font-semibold text-slate-600">{progress}</p>}
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Check className="h-4 w-4" />} {task ? 'Save task' : bulk ? 'Add tasks' : 'Add task'}
        </button>
        {task && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!confirmDelete) return setConfirmDelete(true);
              setBusy(true);
              try {
                await workApi.deleteTask(board.id, task.id);
                await onDone();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not delete');
                setBusy(false);
              }
            }}
            className="w-full text-center text-sm font-semibold text-rose-600 cursor-pointer"
          >
            {confirmDelete ? 'Tap again to delete (points already earned stay)' : 'Delete task'}
          </button>
        )}
      </form>
    </Sheet>
  );
}

function MembersSection({board, uid, onChanged}: {board: WorkSprint; uid: string; onChanged: () => Promise<void>}) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const members = [...board.members].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="p-4 pb-2">
        <h2 className="font-semibold text-slate-900">People ({members.length})</h2>
        <ErrorNote message={error} />
      </div>
      <ul className="divide-y divide-slate-100">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
            <Avatar seed={m.avatarSeed} fallback={m.id} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{m.name}{m.id === uid ? ' (you)' : ''}</p>
              <p className="truncate text-xs text-slate-500">{m.role === 'admin' ? 'Admin' : 'Member'}{m.email ? ` · ${m.email}` : ''}</p>
            </div>
            {(board.teams?.length ?? 0) > 0 && (
              <select
                value={m.team && board.teams!.includes(m.team) ? m.team : ''}
                aria-label={`${m.name}'s department`}
                onChange={async (e) => {
                  setError('');
                  try {
                    await workApi.setMemberTeam(board.id, m.id, e.target.value);
                    await onChanged();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Could not change the department');
                  }
                }}
                className="min-h-[36px] max-w-[9rem] shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">No department</option>
                {board.teams!.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
            {m.id !== uid &&
              (removing === m.id ? (
                <span className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await workApi.removeMember(board.id, m.id);
                        setRemoving(null);
                        await onChanged();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : 'Could not remove');
                      }
                    }}
                    className="font-semibold text-rose-600 cursor-pointer"
                  >
                    Remove
                  </button>
                  <button type="button" onClick={() => setRemoving(null)} className="font-semibold text-slate-500 cursor-pointer">
                    Keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setRemoving(m.id)}
                  aria-label={`Remove ${m.name}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ))}
          </li>
        ))}
      </ul>
      <p className="p-4 pt-2 text-[11px] text-slate-500">
        Removing someone keeps their past points and stops them being added back automatically.
      </p>
    </section>
  );
}

/** The board's departments: add, rename or remove. People and tasks follow a rename. */
function DepartmentsEditor({
  board,
  busy,
  onSave,
}: {
  board: WorkSprint;
  busy: boolean;
  onSave: (teams: string[], renameTeam?: {from: string; to: string}) => Promise<void> | void;
}) {
  const teams = board.teams ?? [];
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{from: string; to: string} | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const count = (d: string) => board.members.filter((m) => m.team === d).length;
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-sm font-semibold text-slate-900">Departments</p>
      <p className="mb-2 text-xs text-slate-500">
        Group people (Sales, Support…). Set each person’s department under People; tasks can go to a whole department and the
        leaderboard shows department totals.
      </p>
      {teams.length > 0 && (
        <ul className="mb-2 divide-y divide-slate-100 rounded-lg border border-slate-100">
          {teams.map((d) => (
            <li key={d} className="flex items-center gap-2 px-2.5 py-2 text-sm">
              {editing?.from === d ? (
                <>
                  <input
                    value={editing.to}
                    onChange={(e) => setEditing({from: d, to: e.target.value})}
                    maxLength={40}
                    aria-label={`New name for ${d}`}
                    className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy || !editing.to.trim() || teams.includes(editing.to.trim())}
                    onClick={async () => {
                      const to = editing.to.trim();
                      await onSave(teams.map((t) => (t === d ? to : t)), {from: d, to});
                      setEditing(null);
                    }}
                    className="text-xs font-semibold text-emerald-700 disabled:opacity-40 cursor-pointer"
                  >
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-slate-500 cursor-pointer">
                    Cancel
                  </button>
                </>
              ) : removing === d ? (
                <>
                  <span className="min-w-0 flex-1 text-xs text-slate-700">
                    Remove {d}? {count(d)} {count(d) === 1 ? 'person' : 'people'} will have no department.
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await onSave(teams.filter((t) => t !== d));
                      setRemoving(null);
                    }}
                    className="text-xs font-semibold text-rose-600 cursor-pointer"
                  >
                    Remove
                  </button>
                  <button type="button" onClick={() => setRemoving(null)} className="text-xs font-semibold text-slate-500 cursor-pointer">
                    Keep
                  </button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
                    {d} <span className="text-xs font-normal text-slate-500">({count(d)})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditing({from: d, to: d})}
                    aria-label={`Rename ${d}`}
                    className="rounded p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoving(d)}
                    aria-label={`Remove ${d}`}
                    className="rounded p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const name = draft.trim();
          if (!name || teams.includes(name)) return;
          await onSave([...teams, name]);
          setDraft('');
        }}
        className="flex gap-2"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={40}
          placeholder="Add a department, e.g. Support"
          aria-label="New department"
          className={inputCls}
        />
        <button type="submit" disabled={busy || !draft.trim() || teams.includes(draft.trim()) || teams.length >= 30} className={`${secondaryBtn} shrink-0`}>
          <Plus className="h-4 w-4" /> Add
        </button>
      </form>
    </div>
  );
}

function SettingsSection({
  board,
  onChanged,
  onDeleted,
}: {
  board: WorkSprint;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(board.name);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  async function patch(p: Parameters<typeof workApi.updateBoard>[1]) {
    setBusy(true);
    setError('');
    try {
      await workApi.updateBoard(board.id, p);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">Board settings</h2>
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Board name" className={inputCls} />
        <button type="button" disabled={busy || !name.trim() || name.trim() === board.name} onClick={() => void patch({name: name.trim()})} className={`${secondaryBtn} shrink-0`}>
          Rename
        </button>
      </div>
      {board.cadence === 'ongoing' && (
        <Toggle
          checked={board.period !== 'week'}
          onChange={(monthly) => void patch({period: monthly ? 'month' : 'week'})}
          label="Monthly totals"
          hint={board.period === 'week' ? 'Now weekly. Turn on to total by month.' : 'Points are totalled and saved each month.'}
        />
      )}
      <Toggle
        checked={board.rules.allowOtherWork !== false}
        onChange={(v) => void patch({rules: {...board.rules, allowOtherWork: v}})}
        label="Allow other work"
        hint="People can log work nobody assigned, by type, for points."
      />
      <Toggle
        checked={board.autoJoin !== false}
        onChange={(v) => void patch({autoJoin: v})}
        label="Whole company"
        hint="New staff are added automatically."
      />
      <DepartmentsEditor board={board} busy={busy} onSave={(teams, renameTeam) => patch({teams, ...(renameTeam ? {renameTeam} : {})})} />
      <ErrorNote message={error} />
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={busy} onClick={() => void patch({archived: !board.archived})} className={secondaryBtn}>
          {board.archived ? 'Reopen board' : 'Close board'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            setBusy(true);
            try {
              await workApi.deleteBoard(board.id);
              onDeleted();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not delete');
              setBusy(false);
            }
          }}
          className={`${secondaryBtn} text-rose-700`}
        >
          <Trash2 className="h-4 w-4" />
          {confirmDelete ? 'Tap again: delete forever' : 'Delete board'}
        </button>
      </div>
    </section>
  );
}
