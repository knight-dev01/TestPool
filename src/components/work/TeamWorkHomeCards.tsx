/**
 * Team Work on the company pages: the admin's board cards (a tab beside
 * Campaigns) and a staff member's "My boards" card. Team Work is its own
 * section; these cards are its doors.
 */
import {Check, ChevronRight, ClipboardCheck, Copy, Flame, Plus, Users} from 'lucide-react';
import {useEffect, useState} from 'react';
import {type BoardListRow, workApi} from '../../lib/workApi.ts';
import {CuteLoader} from '../CuteLoader.tsx';
import {WorkLogArt} from '../Illustrations.tsx';
import {CreateBoardSheet} from './CreateBoardSheet.tsx';
import {primaryBtn, secondaryBtn, shortDate} from './WorkUi.tsx';

function useBoards() {
  const [rows, setRows] = useState<BoardListRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    workApi
      .listBoards()
      .then((r) => setRows(r.boards))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load boards'));
  }, []);
  return {rows, error};
}

function windowLabel(row: BoardListRow): string {
  const {board, summary} = row;
  return board.cadence === 'ongoing'
    ? `${board.period === 'week' ? 'This week' : 'This month'} · ${shortDate(summary.from)} – ${shortDate(summary.to)}`
    : `${shortDate(board.startDate)} – ${shortDate(board.endDate)}`;
}

/** Admin home → Team Work tab: one card per board, like campaign cards. */
export function AdminBoardsPanel({onNavigate}: {onNavigate: (path: string) => void}) {
  const {rows, error} = useBoards();
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const active = (rows ?? []).filter((r) => !r.board.archived);
  const closed = (rows ?? []).length - active.length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500 sm:text-sm">
          Daily task boards for your staff. Points add up each month.
        </p>
        <button type="button" onClick={() => setCreating(true)} className={`${primaryBtn} shrink-0`}>
          <Plus className="h-4 w-4" /> New board
        </button>
      </div>

      {error && <p className="text-sm font-semibold text-rose-600">{error}</p>}
      {!rows && !error && <CuteLoader label="Loading boards…" />}

      {rows && active.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <WorkLogArt className="h-auto w-48" />
          <p className="text-sm text-slate-600">
            No Team Work boards yet. Pick a template, add the daily tasks, and your staff can start logging today.
          </p>
          <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
            <Plus className="h-4 w-4" /> Create a board
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {active.map((row) => {
          const {board, summary} = row;
          const waiting = summary.toReview ?? 0;
          const invite = `${window.location.origin}/w/${board.inviteCode}`;
          return (
            <div key={board.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm spring-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-display text-lg font-bold text-slate-900">{board.name}</h3>
                  <p className="text-xs text-slate-500">{windowLabel(row)}</p>
                </div>
                <ClipboardCheck className="h-5 w-5 shrink-0 text-emerald-600" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
                  <Users className="h-3.5 w-3.5" /> {summary.members} {summary.members === 1 ? 'person' : 'people'}
                </span>
                <span
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    waiting ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {waiting ? `${waiting} waiting for review` : 'All reviewed'}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => onNavigate(`/work/${board.id}?tab=board`)} className={`${primaryBtn} min-h-[40px] flex-1`}>
                  Open
                </button>
                <button type="button" onClick={() => onNavigate(`/work/${board.id}?tab=review`)} className={`${secondaryBtn} min-h-[40px]`}>
                  Review{waiting ? ` (${waiting})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(invite);
                    setCopiedId(board.id);
                    window.setTimeout(() => setCopiedId(''), 2000);
                  }}
                  title="Copy the invite link"
                  aria-label={`Copy invite link for ${board.name}`}
                  className={`${secondaryBtn} min-h-[40px] px-3`}
                >
                  {copiedId === board.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {closed > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('/work')}
          className="mt-3 text-sm font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          {closed} closed {closed === 1 ? 'board' : 'boards'} →
        </button>
      )}

      {creating && (
        <CreateBoardSheet onClose={() => setCreating(false)} onCreated={(id) => onNavigate(`/work/${id}?tab=manage`)} />
      )}
    </div>
  );
}

/** Staff home: the boards they're on, with their points. Hidden when there are none. */
export function MyBoardsCard({onNavigate}: {onNavigate: (path: string) => void}) {
  const {rows} = useBoards();
  const boards = (rows ?? []).filter((r) => !r.board.archived);
  if (boards.length === 0) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center gap-2">
        <ClipboardCheck className="h-5 w-5 text-emerald-600" />
        <h2 className="font-display font-bold text-slate-900">My Team Work</h2>
      </div>
      <ul className="space-y-2">
        {boards.map((row) => (
          <li key={row.board.id}>
            <button
              type="button"
              onClick={() => onNavigate(`/work/${row.board.id}`)}
              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-slate-300 cursor-pointer spring-btn"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">{row.board.name}</p>
                <p className="text-xs text-slate-500">
                  {row.mine ? `${row.mine.points} pts · #${row.mine.rank} ${row.board.period === 'week' ? 'this week' : 'this month'}` : windowLabel(row)}
                </p>
              </div>
              {row.mine && row.mine.streak > 1 && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                  <Flame className="h-3.5 w-3.5" /> {row.mine.streak}
                </span>
              )}
              <span className="text-xs font-semibold text-emerald-700">My tasks</span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
