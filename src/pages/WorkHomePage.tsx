import {ChevronRight, Clock, Flame, Plus, Users} from 'lucide-react';
import {useEffect, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {CuteLoader, Spinner} from '../components/CuteLoader.tsx';
import {WorkLogArt} from '../components/Illustrations.tsx';
import {
  BackButton,
  ErrorNote,
  inputCls,
  labelCls,
  primaryBtn,
  shortDate,
  Sheet,
  Toggle,
} from '../components/work/WorkUi.tsx';
import {useAuth} from '../lib/auth.ts';
import {type BoardListRow, workApi} from '../lib/workApi.ts';
import {WORK_TEMPLATES} from '../lib/workTemplates.ts';

interface Props {
  onNavigate: (path: string) => void;
}

/** /work — the company's Team Work boards. */
export function WorkHomePage({onNavigate}: Props) {
  const {user} = useAuth();
  const isAdmin = user?.accountRole === 'admin';
  const [rows, setRows] = useState<BoardListRow[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    workApi
      .listBoards()
      .then((r) => setRows(r.boards))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load boards'));
  }, []);

  const active = (rows ?? []).filter((r) => !r.board.archived);
  const archived = (rows ?? []).filter((r) => r.board.archived);

  return (
    <AppShell activeTab="work" onNavigate={onNavigate}>
      <div className="mx-auto max-w-3xl">
        <BackButton to="/" label="Home" onNavigate={onNavigate} />
        <div className="mb-5 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Team Work</p>
            <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">Daily task boards</h1>
            <p className="mt-1 text-sm text-slate-500">Log your tasks, get them approved, earn points for the month.</p>
          </div>
          {isAdmin && (
            <button type="button" onClick={() => setCreating(true)} className={`${primaryBtn} shrink-0`}>
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New board</span>
              <span className="sm:hidden">New</span>
            </button>
          )}
        </div>

        <ErrorNote message={error} />
        {!rows && !error && <CuteLoader label="Loading boards…" />}

        {rows && active.length === 0 && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
            <WorkLogArt className="mx-auto h-40 w-auto" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              {isAdmin ? 'Start your first board' : 'No board yet'}
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
              {isAdmin
                ? 'Pick a template, assign tasks, and everyone in your company can start logging today.'
                : 'When your admin sets up a Team Work board, it shows up here automatically.'}
            </p>
            {isAdmin && (
              <button type="button" onClick={() => setCreating(true)} className={`${primaryBtn} mt-4`}>
                <Plus className="h-4 w-4" /> Create a board
              </button>
            )}
          </div>
        )}

        <div className="space-y-3">
          {active.map((r) => (
            <BoardCard key={r.board.id} row={r} isAdmin={isAdmin} onOpen={() => onNavigate(`/work/${r.board.id}`)} />
          ))}
        </div>

        {archived.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-semibold text-slate-500">
              Closed boards ({archived.length})
            </summary>
            <div className="mt-3 space-y-3 opacity-75">
              {archived.map((r) => (
                <BoardCard key={r.board.id} row={r} isAdmin={isAdmin} onOpen={() => onNavigate(`/work/${r.board.id}`)} />
              ))}
            </div>
          </details>
        )}
      </div>

      {creating && (
        <CreateBoardSheet
          onClose={() => setCreating(false)}
          onCreated={(id) => onNavigate(`/work/${id}?tab=manage`)}
        />
      )}
    </AppShell>
  );
}

function BoardCard({row, isAdmin, onOpen}: {row: BoardListRow; isAdmin: boolean; onOpen: () => void}) {
  const {board, summary, mine} = row;
  const window =
    board.cadence === 'ongoing'
      ? `${board.period === 'week' ? 'This week' : 'This month'} · ${shortDate(summary.from)} – ${shortDate(summary.to)}`
      : `${shortDate(board.startDate)} – ${shortDate(board.endDate)}`;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 hover:shadow cursor-pointer spring-btn"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-lg font-bold text-slate-900">{board.name}</h2>
          <p className="text-xs text-slate-500">{window}</p>
        </div>
        <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-slate-400" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {mine && (
          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
            You: <span className="font-mono-num">{mine.points}</span> pts · #{mine.rank}
          </span>
        )}
        {mine && mine.streak > 1 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2.5 py-1 font-semibold text-orange-700">
            <Flame className="h-3.5 w-3.5" /> {mine.streak}-day streak
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
          <Users className="h-3.5 w-3.5" /> {summary.members} {summary.members === 1 ? 'person' : 'people'} · {summary.activeToday} active today
        </span>
        {isAdmin && summary.totalPending > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
            <Clock className="h-3.5 w-3.5" /> {summary.totalPending} open logs
          </span>
        )}
      </div>
    </button>
  );
}

function CreateBoardSheet({onClose, onCreated}: {onClose: () => void; onCreated: (id: string) => void}) {
  const [templateId, setTemplateId] = useState(WORK_TEMPLATES[0]?.id ?? 'blank');
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<'month' | 'week'>('month');
  const [everyone, setEveryone] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const template = WORK_TEMPLATES.find((t) => t.id === templateId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const {board} = await workApi.createBoard({
        name: name.trim() || template?.name || 'Team board',
        templateId,
        cadence: 'ongoing',
        period,
        autoJoin: everyone,
        ...(everyone ? {} : {memberIds: []}),
      });
      onCreated(board.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the board');
      setBusy(false);
    }
  }

  return (
    <Sheet title="New Team Work board" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className={labelCls}>Start from</span>
          <div className="grid grid-cols-2 gap-2">
            {WORK_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplateId(t.id)}
                aria-pressed={t.id === templateId}
                className={`rounded-xl border p-3 text-left cursor-pointer ${
                  t.id === templateId ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="block text-sm font-bold text-slate-900">{t.name}</span>
                <span className="block text-[11px] leading-snug text-slate-500">{t.blurb}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="wb-name" className={labelCls}>Board name</label>
          <input
            id="wb-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={template?.name || 'e.g. Support team'}
            maxLength={80}
            className={inputCls}
          />
        </div>
        <div>
          <span className={labelCls}>Points add up per</span>
          <div className="grid grid-cols-2 gap-2">
            {(['month', 'week'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                  period === p ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700'
                }`}
              >
                {p === 'month' ? 'Month (recommended)' : 'Week'}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Totals are saved at the end of each {period}, so you can reward them. All-time points keep growing.
          </p>
        </div>
        <Toggle
          checked={everyone}
          onChange={setEveryone}
          label="Everyone in the company"
          hint={everyone ? 'All staff are added now, and new staff join automatically.' : 'Start empty; share the invite link with who you want.'}
        />
        <ErrorNote message={error} />
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy ? <Spinner /> : <Plus className="h-4 w-4" />}
          Create board
        </button>
        <p className="text-center text-[11px] text-slate-500">Next you’ll add the tasks people should log.</p>
      </form>
    </Sheet>
  );
}
