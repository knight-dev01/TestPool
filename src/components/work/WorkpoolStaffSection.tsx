/**
 * Admins: the company's staff, seen from Workpool. The accounts are shared
 * with TestPool (one company, one set of people); this view is about boards:
 * who is on which board, add someone to a board, add or import people.
 */
import {UserPlus, Users} from 'lucide-react';
import {useEffect, useState} from 'react';
import {deleteStaffAccountApi, fetchMyStaffApi} from '../../lib/api.ts';
import {type BoardListRow, workApi} from '../../lib/workApi.ts';
import type {AuthUser} from '../../types/testpool.ts';
import {WaitingArt} from '../Illustrations.tsx';
import {StaffAccountModal} from '../StaffAccountModal.tsx';
import {StaffImportModal} from '../StaffImportModal.tsx';
import {primaryBtn, secondaryBtn} from './WorkUi.tsx';

export function WorkpoolStaffSection({
  boards,
  companyName,
  onBoardsChanged,
}: {
  boards: BoardListRow[];
  companyName?: string;
  onBoardsChanged: () => void;
}) {
  const [staff, setStaff] = useState<AuthUser[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const open = boards.filter((r) => !r.board.archived);

  useEffect(() => {
    fetchMyStaffApi()
      .then(setStaff)
      .catch(() => setStaff([]));
  }, []);

  const say = (m: string) => {
    setFeedback(m);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  async function addToBoard(member: AuthUser) {
    const boardId = pick[member.uid];
    if (!boardId) return;
    setBusyUid(member.uid);
    try {
      await workApi.addMembers(boardId, [member.uid]);
      say(`Added ${member.name} to ${open.find((r) => r.board.id === boardId)?.board.name ?? 'the board'}.`);
      setPick((p) => ({...p, [member.uid]: ''}));
      onBoardsChanged();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not add them');
    } finally {
      setBusyUid(null);
    }
  }

  async function remove(member: AuthUser) {
    if (confirmRemove !== member.uid) {
      setConfirmRemove(member.uid);
      return;
    }
    setBusyUid(member.uid);
    try {
      const r = await deleteStaffAccountApi(member.uid);
      setStaff((cur) => (cur ? cur.filter((m) => m.uid !== member.uid) : cur));
      say(`Removed ${member.name}${r.boards ? ` from ${r.boards} board${r.boards === 1 ? '' : 's'}` : ''}. Their account is deleted.`);
      onBoardsChanged();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not remove the account');
    } finally {
      setBusyUid(null);
      setConfirmRemove(null);
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Staff ({companyName || 'your company'})</h2>
          <p className="text-xs text-slate-500">
            Your company’s people. Boards set to “Whole company” include everyone automatically; add someone to any other
            board here.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setImporting(true)} className={secondaryBtn}>
            <Users className="h-4 w-4" /> Import list
          </button>
          <button type="button" onClick={() => setAdding(true)} className={primaryBtn}>
            <UserPlus className="h-4 w-4" /> Add staff
          </button>
        </div>
      </div>
      {feedback && <p className="mb-3 text-sm font-medium text-slate-700">{feedback}</p>}

      {!staff ? (
        <p className="text-sm text-slate-500">Loading staff…</p>
      ) : staff.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <WaitingArt className="h-auto w-44" />
          <p className="text-sm text-slate-600">No staff yet. Add people or import a list, then they can log work for points.</p>
          <button type="button" onClick={() => setAdding(true)} className={secondaryBtn}>
            <UserPlus className="h-4 w-4" /> Add the first person
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                  <th className="px-4 py-3">Staff member</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Boards</th>
                  <th className="px-4 py-3 text-right">Add to board</th>
                  <th className="px-4 py-3 text-right" aria-label="Remove" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staff.map((m) => {
                  const on = open.filter((r) => r.board.memberIds.includes(m.uid));
                  const canJoin = open.filter((r) => !r.board.memberIds.includes(m.uid));
                  return (
                    <tr key={m.uid} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">{m.name}</td>
                      <td className="font-mono-num whitespace-nowrap px-4 py-3 text-xs text-slate-600">{m.email}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {on.length ? on.map((r) => r.board.name).join(' · ') : <span className="text-slate-400">Not on a board</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {canJoin.length ? (
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={pick[m.uid] || ''}
                              onChange={(e) => setPick((p) => ({...p, [m.uid]: e.target.value}))}
                              aria-label={`Board for ${m.name}`}
                              className="min-h-[36px] max-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                            >
                              <option value="">Select board…</option>
                              {canJoin.map((r) => (
                                <option key={r.board.id} value={r.board.id}>
                                  {r.board.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!pick[m.uid] || busyUid === m.uid}
                              onClick={() => void addToBoard(m)}
                              className="min-h-[36px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
                            >
                              {busyUid === m.uid ? 'Adding…' : 'Add'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">{open.length ? 'On every board' : 'No boards yet'}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {confirmRemove === m.uid && (
                            <button type="button" onClick={() => setConfirmRemove(null)} className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-600 hover:underline cursor-pointer">
                              Cancel
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyUid === m.uid}
                            onClick={() => void remove(m)}
                            title="Delete this account: it leaves every board and campaign of your company."
                            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                              confirmRemove === m.uid
                                ? 'bg-rose-600 text-white hover:bg-rose-700'
                                : 'border border-slate-300 bg-white text-rose-700 hover:bg-rose-50'
                            }`}
                          >
                            {confirmRemove === m.uid ? 'Yes, delete account' : 'Remove'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && (
        <StaffAccountModal
          campaigns={[]}
          product="workpool"
          onClose={() => setAdding(false)}
          onCreated={({staff: s}) => {
            setStaff((cur) => [s, ...(cur ?? [])]);
            onBoardsChanged();
          }}
        />
      )}
      {importing && (
        <StaffImportModal
          campaigns={[]}
          onClose={() => setImporting(false)}
          onCreated={({staff: s}) => {
            setStaff((cur) => [s, ...(cur ?? [])]);
            onBoardsChanged();
          }}
        />
      )}
    </section>
  );
}
