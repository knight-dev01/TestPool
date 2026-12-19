import {ArrowRight, Check, ClipboardCheck, Clock, Copy, Flame, Plus, Trophy, UserRound, Users} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '../../components/AppShell.tsx';
import {CompanyAdminsCard} from '../../components/CompanyAdminsCard.tsx';
import {CompanyDriveCard} from '../../components/CompanyDriveCard.tsx';
import {CompanyWhatsAppCard} from '../../components/CompanyWhatsAppCard.tsx';
import {WorkLogArt} from '../../components/Illustrations.tsx';
import {WhatsAppContactCard} from '../../components/WhatsAppContactCard.tsx';
import {CreateBoardSheet} from '../../components/work/CreateBoardSheet.tsx';
import {WorkpoolLoader, WorkpoolLogo, WorkpoolWave} from '../../components/work/WorkpoolBrand.tsx';
import {useLiveRefresh} from '../../lib/useLiveRefresh.ts';
import {WorkpoolProfileSheet} from '../../components/work/WorkpoolProfileSheet.tsx';
import {WorkpoolStaffSection} from '../../components/work/WorkpoolStaffSection.tsx';
import {ErrorNote, primaryBtn, secondaryBtn, shortDate} from '../../components/work/WorkUi.tsx';
import {useAuth} from '../../lib/auth.ts';
import {type BoardListRow, workApi} from '../../lib/workApi.ts';
import {wp} from '../../lib/workpoolLinks.ts';

interface Props {
  onNavigate: (path: string) => void;
}

/** An invite code from a pasted link (/workpool/join/<code>, older /w/<code>) or a bare code. */
function inviteCodeFrom(raw: string): string {
  const v = raw.trim();
  const m = v.match(/\/(?:workpool\/join|w)\/([^/?#\s]+)/i);
  if (m) return decodeURIComponent(m[1]);
  return /^[A-Za-z0-9-]{4,40}$/.test(v) ? v : '';
}

/**
 * /workpool/boards — Workpool's home, built like the TestPool admin home but
 * standing on its own: a company card with the main actions, this period at a
 * glance, the boards as cards, and (admins) staff, admins and WhatsApp
 * numbers. Only the company's accounts and details are shared with TestPool.
 */
export function WorkHomePage({onNavigate}: Props) {
  const {user} = useAuth();
  const isAdmin = user?.accountRole === 'admin';
  const [rows, setRows] = useState<BoardListRow[] | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [profile, setProfile] = useState(() => new URLSearchParams(window.location.search).has('profile'));
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');

  const load = useCallback(() => {
    workApi
      .listBoards()
      .then((r) => setRows(r.boards))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load boards'));
  }, []);
  useEffect(load, [load]);
  useLiveRefresh(load, rows !== null);

  const active = useMemo(() => (rows ?? []).filter((r) => !r.board.archived), [rows]);
  const archived = (rows ?? []).filter((r) => r.board.archived);
  const totals = useMemo(
    () => ({
      points: active.reduce((n, r) => n + r.summary.totalPoints, 0),
      toReview: active.reduce((n, r) => n + (r.summary.toReview ?? 0), 0),
      activeToday: active.reduce((n, r) => n + r.summary.activeToday, 0),
      myPoints: active.reduce((n, r) => n + (r.mine?.points ?? 0), 0),
      bestRank: active.reduce<number | null>((best, r) => (r.mine && (best === null || r.mine.rank < best) ? r.mine.rank : best), null),
      streak: active.reduce((n, r) => Math.max(n, r.mine?.streak ?? 0), 0),
      waiting: active.reduce((n, r) => n + (r.mine?.pendingCount ?? 0), 0),
    }),
    [active],
  );

  function join(e: React.FormEvent) {
    e.preventDefault();
    const c = inviteCodeFrom(code);
    if (!c) {
      setCodeError('Paste the invite link your admin sent (it contains /workpool/join/).');
      return;
    }
    onNavigate(wp.join(c));
  }

  function closeProfile() {
    setProfile(false);
    if (window.location.search.includes('profile')) window.history.replaceState(window.history.state, '', wp.boards);
  }

  const stat = (label: string, value: string | number, icon: React.ReactNode, cls = 'text-slate-900') => (
    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
        {icon}
        {label}
      </div>
      <p className={`font-mono-num mt-0.5 text-xl font-bold ${cls}`}>{value}</p>
    </div>
  );

  return (
    <AppShell activeTab="work" onNavigate={onNavigate}>
      <div className="mx-auto max-w-6xl space-y-8 spring-enter">
        {/* Company card + this period at a glance */}
        <section className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 pb-7 shadow-sm sm:p-7 sm:pb-9">
            <div className="flex items-center gap-3">
              <WorkpoolLogo size="lg" />
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  {user?.companyName || 'Workpool'}
                </h1>
                <p className="truncate text-xs text-slate-500 sm:text-sm">
                  Workpool · {isAdmin ? 'Admin' : 'Staff'} · Signed in as {user?.name}
                </p>
              </div>
            </div>
            <p className="mt-4 text-base font-semibold text-emerald-800">Earn points for work done.</p>
            <p className="mt-1 max-w-xl text-sm text-slate-600">
              {isAdmin
                ? 'Set up boards with the tasks your team does. People log what they finish, you approve it, and points add up to totals you can reward.'
                : 'Log the tasks you finish. Once your admin approves them, the points are yours and add up through the month.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {isAdmin ? (
                <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
                  <Plus className="h-4 w-4" /> New board
                </button>
              ) : (
                active[0] && (
                  <button type="button" onClick={() => onNavigate(wp.board(active[0].board.id))} className={primaryBtn}>
                    <ClipboardCheck className="h-4 w-4" /> My tasks today
                  </button>
                )
              )}
              <button type="button" onClick={() => setProfile(true)} className={secondaryBtn}>
                <UserRound className="h-4 w-4" /> My profile
              </button>
            </div>
            <form onSubmit={join} className="mt-5 flex gap-2">
              <input
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeError('');
                }}
                placeholder="Paste a board invite link to join"
                aria-label="Board invite link"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
              <button type="submit" className={`${secondaryBtn} shrink-0`}>
                Join <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            {codeError && <p className="mt-1.5 text-xs font-semibold text-rose-600">{codeError}</p>}
            <WorkpoolWave className="absolute inset-x-0 bottom-0 opacity-60" />
          </div>

          <aside className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">{isAdmin ? 'This period at a glance' : 'Your points'}</h2>
            <p className="mb-3 text-xs text-slate-500">{isAdmin ? 'Across all open boards.' : 'Across your boards this period.'}</p>
            {!rows ? (
              <WorkpoolLoader className="min-h-[160px] border-none bg-transparent" label="Counting…" />
            ) : isAdmin ? (
              <div className="grid grid-cols-2 gap-2">
                {stat('Boards', active.length, <ClipboardCheck className="h-3.5 w-3.5" />)}
                {stat('Points earned', totals.points, <Trophy className="h-3.5 w-3.5" />, 'text-emerald-700')}
                {stat('In review', totals.toReview, <Clock className="h-3.5 w-3.5" />, totals.toReview ? 'text-amber-700' : 'text-slate-900')}
                {stat('Active today', totals.activeToday, <Users className="h-3.5 w-3.5" />)}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {stat('Points', totals.myPoints, <Trophy className="h-3.5 w-3.5" />, 'text-emerald-700')}
                {stat('Best rank', totals.bestRank ? `#${totals.bestRank}` : '—', <Users className="h-3.5 w-3.5" />)}
                {stat('Streak', totals.streak ? `${totals.streak} days` : '—', <Flame className="h-3.5 w-3.5" />, 'text-orange-600')}
                {stat('In review', totals.waiting, <Clock className="h-3.5 w-3.5" />, totals.waiting ? 'text-amber-700' : 'text-slate-900')}
              </div>
            )}
            {isAdmin && totals.toReview > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {totals.toReview} {totals.toReview === 1 ? 'log is' : 'logs are'} waiting. Points land once you approve them.
              </p>
            )}
          </aside>
        </section>

        {/* Boards */}
        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">{isAdmin ? 'Your boards' : 'My boards'}</h2>
              <p className="text-xs text-slate-500">
                {isAdmin ? 'Each board is a set of tasks your team logs for points.' : 'Open a board to see today’s tasks.'}
              </p>
            </div>
            {isAdmin && active.length > 0 && (
              <button type="button" onClick={() => setCreating(true)} className={`${secondaryBtn} shrink-0`}>
                <Plus className="h-4 w-4" /> New board
              </button>
            )}
          </div>

          <ErrorNote message={error} />
          {!rows && !error && <WorkpoolLoader label="Loading boards…" />}

          {rows && active.length === 0 && (
            <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
              <WorkLogArt className="mx-auto h-40 w-auto" />
              <h3 className="mt-3 font-display text-lg font-bold text-slate-900">{isAdmin ? 'Start your first board' : 'No board yet'}</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                {isAdmin
                  ? 'Pick a template, assign tasks, and everyone in your company can start earning points today.'
                  : 'When your admin sets up a Workpool board, it shows up here automatically, or paste an invite link above.'}
              </p>
              {isAdmin && (
                <button type="button" onClick={() => setCreating(true)} className={`${primaryBtn} mt-4`}>
                  <Plus className="h-4 w-4" /> Create a board
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {active.map((r) => (
              <BoardCard key={r.board.id} row={r} isAdmin={isAdmin} onNavigate={onNavigate} />
            ))}
          </div>

          {archived.length > 0 && (
            <details className="mt-6 rounded-2xl border border-slate-200 bg-white">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">Closed boards ({archived.length})</summary>
              <div className="grid grid-cols-1 gap-4 p-4 pt-0 opacity-80 md:grid-cols-2">
                {archived.map((r) => (
                  <BoardCard key={r.board.id} row={r} isAdmin={isAdmin} onNavigate={onNavigate} />
                ))}
              </div>
            </details>
          )}
        </section>

        {/* Staff side: their admins on WhatsApp, for reporting work. */}
        {!isAdmin && <WhatsAppContactCard context="Workpool" />}

        {/* Admins: the company's people, admins and WhatsApp numbers, all from Workpool. */}
        {isAdmin && (
          <>
            <WorkpoolStaffSection boards={rows ?? []} companyName={user?.companyName} onBoardsChanged={load} />
            <section className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <CompanyDriveCard product="workpool" />
              </div>
              <CompanyWhatsAppCard />
              <CompanyAdminsCard />
            </section>
          </>
        )}
      </div>

      {creating && (
        <CreateBoardSheet onClose={() => setCreating(false)} onCreated={(id) => onNavigate(wp.board(id, 'manage'))} />
      )}
      {profile && <WorkpoolProfileSheet onClose={closeProfile} />}
    </AppShell>
  );
}

function BoardCard({row, isAdmin, onNavigate}: {row: BoardListRow; isAdmin: boolean; onNavigate: (p: string) => void}) {
  const {board, summary, mine} = row;
  const [copied, setCopied] = useState(false);
  const when =
    board.cadence === 'ongoing'
      ? `${board.period === 'week' ? 'This week' : 'This month'} · ${shortDate(summary.from)} – ${shortDate(summary.to)}`
      : `Sprint · ${shortDate(board.startDate)} – ${shortDate(board.endDate)}`;
  const inviteUrl = `${window.location.origin}${wp.join(board.inviteCode)}`;
  const toReview = summary.toReview ?? 0;
  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm spring-card">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-bold text-slate-900">{board.name}</h3>
            <p className="text-xs text-slate-500">{when}</p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              board.archived ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {board.archived ? 'Closed' : 'Open'}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            [summary.members, 'people', 'text-slate-900'],
            [summary.totalPoints, 'points earned', 'text-emerald-700'],
            [summary.activeToday, 'active today', 'text-slate-900'],
          ].map(([v, l, cls]) => (
            <div key={String(l)} className="rounded-xl bg-slate-50 px-2 py-2">
              <p className={`font-mono-num text-base font-bold ${cls}`}>{v}</p>
              <p className="text-[10px] text-slate-500">{l}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {mine && (
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
              You: <span className="font-mono-num">{mine.points}</span> pts · #{mine.rank}
              {mine.pendingPoints ? (
                <>
                  {' '}· <span className="font-mono-num">+{mine.pendingPoints}</span> pending
                </>
              ) : null}
            </span>
          )}
          {mine && mine.streak > 1 && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2.5 py-1 font-semibold text-orange-700">
              <Flame className="h-3.5 w-3.5" /> {mine.streak}-day streak
            </span>
          )}
          {isAdmin && (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold ${
                toReview ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Clock className="h-3.5 w-3.5" /> {toReview ? `${toReview} waiting for review` : 'All reviewed'}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onNavigate(wp.board(board.id))} className={`${primaryBtn} min-h-[40px] flex-1`}>
          {isAdmin ? 'Open' : 'My tasks'}
        </button>
        {isAdmin && (
          <button type="button" onClick={() => onNavigate(wp.board(board.id, 'review'))} className={`${secondaryBtn} min-h-[40px]`}>
            Review{toReview ? ` (${toReview})` : ''}
          </button>
        )}
        {isAdmin && !board.archived && (
          <>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(inviteUrl);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }}
              aria-label={`Copy invite link for ${board.name}`}
              title="Copy invite link"
              className={`${secondaryBtn} min-h-[40px] px-3`}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Join "${board.name}" on Workpool and earn points for your work: ${inviteUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Send ${board.name} invite on WhatsApp`}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#25D366] px-3 text-sm font-bold text-white hover:bg-[#1ebe5b]"
            >
              WhatsApp
            </a>
          </>
        )}
      </div>
    </article>
  );
}
