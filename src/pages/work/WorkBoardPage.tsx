import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Flame,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '../../components/AppShell.tsx';
import {Avatar} from '../../components/Avatar.tsx';
import {CuteLoader, Spinner} from '../../components/CuteLoader.tsx';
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
} from '../../components/work/WorkUi.tsx';
import {useAuth} from '../../lib/auth.ts';
import {WORK_BADGES} from '../../lib/work.ts';
import {type BoardDetail, type TaskInput, workApi} from '../../lib/workApi.ts';
import type {
  MyWorkTask,
  WorkItem,
  WorkPeriodRecord,
  WorkSprint,
  WorkStanding,
  WorkTask,
  WorkTaskRepeat,
} from '../../types/work.ts';

interface Props {
  boardId: string;
  onNavigate: (path: string) => void;
}

type Tab = 'today' | 'board' | 'review' | 'manage';

/** /work/:id — one Team Work board. */
export function WorkBoardPage({boardId, onNavigate}: Props) {
  const {user} = useAuth();
  const uid = user?.uid ?? '';
  const [detail, setDetail] = useState<BoardDetail | null>(null);
  const [error, setError] = useState('');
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
  const current: Tab = tab && tabs.some((t) => t.key === tab) ? tab : isMember ? 'today' : admin && toReview ? 'review' : 'board';

  function pickTab(t: Tab) {
    setTab(t);
    window.history.replaceState(window.history.state, '', `/work/${boardId}${t === 'today' ? '' : `?tab=${t}`}`);
  }

  return (
    <AppShell activeTab="work" onNavigate={onNavigate}>
      <div className="mx-auto max-w-3xl">
        <BackButton to="/work" label="All boards" onNavigate={onNavigate} />

        {error && !detail && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
        )}
        {!detail && !error && <CuteLoader label="Opening the board…" />}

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
                className="sticky top-14 z-20 -mx-4 mb-4 border-b border-slate-200 bg-[#F8FAFC]/95 px-4 py-2 backdrop-blur sm:top-16 sm:mx-0 sm:rounded-2xl sm:border sm:px-2"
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

            {current === 'today' && <TodayTab detail={detail} uid={uid} onChanged={load} />}
            {current === 'board' && <LeaderboardTab detail={detail} uid={uid} admin={admin} />}
            {current === 'review' && <ReviewTab detail={detail} onChanged={load} />}
            {current === 'manage' && (
              <ManageTab detail={detail} uid={uid} onChanged={load} onDeleted={() => onNavigate('/work')} />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

/* ================================================================ My tasks */

function TodayTab({detail, uid, onChanged}: {detail: BoardDetail; uid: string; onChanged: () => Promise<void>}) {
  const {board, summary, today} = detail;
  const myTasks = ((board.canManage ? detail.myTasks : detail.tasks) ?? []) as MyWorkTask[];
  const me = summary.standings.find((s) => s.member.id === uid);
  const [logs, setLogs] = useState<WorkItem[] | null>(null);
  const [sheet, setSheet] = useState<{task?: MyWorkTask; edit?: WorkItem} | null>(null);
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
  const todo = myTasks.filter((t) => !t.myItem || t.myItem.status === 'changes');
  const done = myTasks.filter((t) => t.myItem && t.myItem.status !== 'changes');

  return (
    <div className="space-y-5">
      {me && <MyHero me={me} total={summary.standings.length} period={board.cadence === 'ongoing' ? (board.period === 'week' ? 'this week' : 'this month') : 'this sprint'} />}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">To do today</h2>
          {myTasks.length > 0 && (
            <span className="text-xs font-semibold text-slate-500">
              {done.length}/{myTasks.length} done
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
              <p className="font-display font-bold text-emerald-900">All done for today!</p>
              <p className="text-sm text-emerald-800">Your points land once an admin approves them.</p>
            </div>
          </div>
        ) : null}
        <ul className="mt-2 space-y-2">
          {[...todo, ...done].map((t) => (
            <TaskRow key={t.id} task={t} onLog={() => setSheet({task: t})} />
          ))}
        </ul>
      </section>

      {otherAllowed && !board.archived && (
        <button type="button" onClick={() => setSheet({})} className={`${secondaryBtn} w-full border-dashed`}>
          <Plus className="h-4 w-4" /> Log other work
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
                {it.reviewNote && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold">{it.reviewerName || 'Admin'}:</span> {it.reviewNote}
                  </p>
                )}
                {(it.status === 'changes' || it.status === 'pending') && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSheet({edit: it, task: myTasks.find((t) => t.id === it.taskId)})}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> {it.status === 'changes' ? 'Fix and resend' : 'Edit'}
                    </button>
                    {it.status === 'pending' && (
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
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">Your points {period}</p>
          <p className="font-mono-num text-4xl font-bold leading-tight">{me.points}</p>
          <p className="text-sm text-emerald-100">
            Rank #{me.rank} of {total}
            {me.pendingCount > 0 ? ` · ${me.pendingCount} waiting for review` : ''}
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

function TaskRow({task, onLog}: {task: MyWorkTask; onLog: () => void}) {
  const s = task.myItem?.status;
  const done = s && s !== 'changes';
  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border bg-white p-3.5 ${
        task.overdue ? 'border-rose-200' : s === 'changes' ? 'border-sky-200' : 'border-slate-200'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          s === 'approved' ? 'bg-emerald-100 text-emerald-700' : done ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
        }`}
      >
        {done ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardList className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${done ? 'text-slate-500' : 'text-slate-900'}`}>{task.title}</p>
        <p className="text-xs text-slate-500">
          {REPEAT_LABEL[task.repeat]}
          {task.dueDate ? ` · due ${shortDate(task.dueDate)}` : ''}
          {task.overdue ? <span className="font-semibold text-rose-600"> · overdue</span> : null}
          {task.requiresEvidence ? ' · proof needed' : ''}
        </p>
        {s === 'changes' && task.myItem?.reviewNote && (
          <p className="mt-1 text-xs text-sky-800">“{task.myItem.reviewNote}”</p>
        )}
        {s && s !== 'changes' && (
          <div className="mt-1">
            <StatusPill status={s} />
          </div>
        )}
      </div>
      {!done ? (
        <button type="button" onClick={onLog} className={`${primaryBtn} min-h-[40px] shrink-0 px-3`}>
          {s === 'changes' ? 'Fix' : 'Done'}
          <PointsChipInline points={task.points} />
        </button>
      ) : (
        <PointsChip points={task.myItem?.status === 'approved' ? task.myItem.points : task.points} muted={s !== 'approved'} />
      )}
    </li>
  );
}

function PointsChipInline({points}: {points: number}) {
  return <span className="font-mono-num rounded-md bg-white/20 px-1.5 text-xs">+{points}</span>;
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
  const fixing = task?.myItem?.status === 'changes' ? task.myItem.id : undefined;
  const editId = edit?.id || fixing;
  const [typeId, setTypeId] = useState(edit?.workTypeId || board.workTypes[0]?.id || '');
  const [title, setTitle] = useState(edit && !edit.taskId ? edit.title : '');
  const [quantity, setQuantity] = useState(edit?.quantity || 1);
  const [date, setDate] = useState(edit?.date || today);
  const [note, setNote] = useState(edit?.note || '');
  const [link, setLink] = useState(edit?.evidence?.[0]?.url || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const type = board.workTypes.find((t) => t.id === typeId);
  const isTask = Boolean(task || edit?.taskId);
  const needsProof = isTask ? Boolean(task?.requiresEvidence) : Boolean(type?.requiresEvidence);
  const points = task ? task.points : (type?.points ?? 0) * quantity;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const url = link.trim();
    if (needsProof && !url) {
      setError('Add a link to your proof (a ticket, document, photo or post).');
      return;
    }
    if (url && !/^https?:\/\//i.test(url)) {
      setError('The proof link should start with https://');
      return;
    }
    setBusy(true);
    setError('');
    const evidence = url ? [{url}] : [];
    try {
      if (editId) {
        await workApi.editLog(board.id, editId, {
          note: note.trim(),
          evidence,
          ...(isTask ? {} : {workTypeId: typeId, title: title.trim() || type?.label, quantity, date}),
        });
      } else if (task) {
        await workApi.log(board.id, {taskId: task.id, note: note.trim(), evidence, date: today});
      } else {
        await workApi.log(board.id, {
          workTypeId: typeId,
          title: title.trim() || type?.label,
          quantity,
          date,
          note: note.trim(),
          evidence,
        });
      }
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
      setBusy(false);
    }
  }

  return (
    <Sheet title={editId ? 'Update your log' : task ? 'Mark as done' : 'Log other work'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {isTask ? (
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-sm font-bold text-slate-900">{task?.title || edit?.title}</p>
            {task?.details && <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{task.details}</p>}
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
          <label htmlFor="wl-link" className={labelCls}>
            Proof link {needsProof ? '(required)' : '(optional)'}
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
          {editId ? 'Send for review again' : `Submit · +${points} pts`}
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
          board.rules.minApproved ? `${board.rules.minApproved} approved tasks` : '',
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
              {summary.totalPoints} pts earned · {summary.totalApproved} approved · {summary.activeToday} active today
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
                    {admin && s.pendingCount ? ` · ${s.pendingCount} pending` : ''}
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

      {summary.teams.length > 1 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-slate-500">Teams</h2>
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

function ReviewTab({detail, onChanged}: {detail: BoardDetail; onChanged: () => Promise<void>}) {
  const {board, today} = detail;
  const tasks = detail.tasks as WorkTask[];
  const [items, setItems] = useState<WorkItem[] | null>(null);
  const load = useCallback(() => {
    workApi.listItems(board.id, {status: 'pending', limit: 200}).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [board.id]);
  useEffect(load, [load]);

  if (!items) return <p className="text-sm text-slate-500">Loading…</p>;
  if (items.length === 0) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
        <ReviewArt className="mx-auto h-36 w-auto" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">All caught up</p>
        <p className="text-sm text-slate-500">New logs show up here for you to approve.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{items.length} waiting. Oldest first.</p>
      {[...items].reverse().map((it) => (
        <ReviewCard
          key={it.id}
          item={it}
          board={board}
          today={today}
          suggested={
            it.taskId
              ? (tasks.find((t) => t.id === it.taskId)?.points ?? 0)
              : (board.workTypes.find((t) => t.id === it.workTypeId)?.points ?? 0) * it.quantity
          }
          onDone={async () => {
            setItems((cur) => (cur ? cur.filter((x) => x.id !== it.id) : cur));
            await onChanged();
          }}
        />
      ))}
    </div>
  );
}

function ReviewCard({
  item,
  board,
  today,
  suggested,
  onDone,
}: {
  item: WorkItem;
  board: WorkSprint;
  today: string;
  suggested: number;
  onDone: () => Promise<void>;
}) {
  const member = board.members.find((m) => m.id === item.memberId);
  const [points, setPoints] = useState(String(suggested));
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'changes' | 'reject' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision: 'approve' | 'reject' | 'changes') {
    if (decision !== 'approve' && !note.trim()) {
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
        decision === 'approve' && Number.isFinite(p) && p !== suggested ? p : undefined,
      );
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
            {item.quantity > 1 ? ` × ${item.quantity}` : ''}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-900">{item.title}</p>
      {item.note && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{item.note}</p>}
      {item.evidence?.map((ev) => (
        <a
          key={ev.url}
          href={ev.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-1.5 truncate text-sm font-semibold text-emerald-700 underline"
        >
          <Link2 className="h-4 w-4 shrink-0" /> {ev.label || ev.url}
        </a>
      ))}

      {mode ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            autoFocus
            placeholder={mode === 'changes' ? 'What should they fix?' : 'Why is this not approved?'}
            className={inputCls}
          />
          <ErrorNote message={error} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void decide(mode)} className={`${primaryBtn} flex-1`}>
              {busy ? <Spinner /> : null}
              {mode === 'changes' ? 'Send back' : 'Reject'}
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
              onClick={() => void decide('approve')}
              className="ml-auto inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer spring-btn"
            >
              {busy ? <Spinner /> : <Check className="h-4 w-4" />} Approve
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode('changes')} className={`${secondaryBtn} flex-1 min-h-[40px]`}>
              <Undo2 className="h-4 w-4" /> Ask for a fix
            </button>
            <button type="button" onClick={() => setMode('reject')} className={`${secondaryBtn} flex-1 min-h-[40px] text-rose-700`}>
              <X className="h-4 w-4" /> Reject
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/* ================================================================== Manage */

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
  const tasks = (detail.tasks as WorkTask[]).filter((t) => !t.archived);
  const [taskSheet, setTaskSheet] = useState<{task?: WorkTask} | null>(null);
  const [copied, setCopied] = useState(false);
  const inviteUrl = `${window.location.origin}/w/${board.inviteCode}`;

  return (
    <div className="space-y-6">
      {/* Tasks */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Assigned tasks</h2>
          <button type="button" onClick={() => setTaskSheet({})} className={`${primaryBtn} min-h-[40px] px-3`}>
            <Plus className="h-4 w-4" /> Task
          </button>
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
                : t.assigneeIds
                    .map((id) => board.members.find((m) => m.id === id)?.name.split(' ')[0])
                    .filter(Boolean)
                    .join(', ') || 'Nobody';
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
                        {t.dueDate ? ` · due ${shortDate(t.dueDate)}` : ''} · {who}
                        {t.requiresEvidence ? ' · proof' : ''}
                      </p>
                    </div>
                    <PointsChip points={t.points} muted />
                    <Pencil className="h-4 w-4 shrink-0 text-slate-400" />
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
        <div className="flex gap-2">
          <code className="min-w-0 flex-1 truncate rounded-xl bg-slate-100 px-3 py-2.5 text-sm">{inviteUrl}</code>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(inviteUrl);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            }}
            className={`${secondaryBtn} shrink-0 px-3`}
            aria-label="Copy invite link"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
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
        </div>
      </section>

      <MembersSection board={board} uid={uid} onChanged={onChanged} />
      <SettingsSection board={board} onChanged={onChanged} onDeleted={onDeleted} />

      {taskSheet && (
        <TaskSheet
          board={board}
          today={today}
          task={taskSheet.task}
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
  onClose,
  onDone,
}: {
  board: WorkSprint;
  today: string;
  task?: WorkTask;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [title, setTitle] = useState(task?.title || '');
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
    if (!title.trim()) return setError('Give the task a name.');
    if (!Number.isFinite(p) || p < 0) return setError('Points must be 0 or more.');
    if (!everyone && assignees.size === 0) return setError('Pick at least one person, or choose everyone.');
    setBusy(true);
    setError('');
    const input: TaskInput = {
      title: title.trim(),
      details: details.trim(),
      points: p,
      repeat,
      ...(repeat === 'none' ? {dueDate} : {}),
      forEveryone: everyone,
      assigneeIds: everyone ? [] : [...assignees],
      requiresEvidence: proof,
    };
    try {
      if (task) await workApi.updateTask(board.id, task.id, input);
      else await workApi.createTask(board.id, input);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the task');
      setBusy(false);
    }
  }

  return (
    <Sheet title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="wt-title" className={labelCls}>Task</label>
          <input id="wt-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="e.g. Reply to all open tickets" className={inputCls} />
        </div>
        <div>
          <label htmlFor="wt-details" className={labelCls}>Details (optional)</label>
          <textarea id="wt-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={2} maxLength={1000} className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="wt-points" className={labelCls}>Points</label>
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
        {repeat === 'none' && (
          <div>
            <label htmlFor="wt-due" className={labelCls}>Due</label>
            <input id="wt-due" type="date" value={dueDate} min={board.startDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </div>
        )}
        <Toggle checked={everyone} onChange={setEveryone} label="Everyone on the board" hint="Each person logs it for themselves." />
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
        <Toggle checked={proof} onChange={setProof} label="Proof needed" hint="They must add a link (ticket, doc, photo) when logging it." />
        <ErrorNote message={error} />
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Check className="h-4 w-4" />} {task ? 'Save task' : 'Add task'}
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
