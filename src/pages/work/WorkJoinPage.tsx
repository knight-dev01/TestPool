import {Check, Users} from 'lucide-react';
import {wp} from '../../lib/workpoolLinks.ts';
import {useEffect, useState} from 'react';
import {BackButton} from '../../components/BackButton.tsx';
import {WorkpoolLogo} from '../../components/work/WorkpoolBrand.tsx';
import {Spinner} from '../../components/CuteLoader.tsx';
import {WorkpoolLoader} from '../../components/work/WorkpoolBrand.tsx';
import {TeamPoolArt} from '../../components/Illustrations.tsx';
import {ErrorNote, primaryBtn, shortDate} from '../../components/work/WorkUi.tsx';
import {workApi} from '../../lib/workApi.ts';
import type {WorkInvitePreview} from '../../types/work.ts';

/** Remembered across sign-in so the visitor lands back on the invite. */
export const PENDING_WORK_INVITE = 'tp-pending-work-invite';

interface Props {
  code: string;
  signedIn: boolean;
  onNavigate: (path: string) => void;
}

/** /workpool/join/<code> — a Workpool board invite. */
export function WorkJoinPage({code, signedIn, onNavigate}: Props) {
  const [invite, setInvite] = useState<WorkInvitePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    workApi
      .invitePreview(code)
      .then((r) => setInvite(r.invite))
      .catch((e) => setError(e instanceof Error ? e.message : 'This invite link is not valid'));
  }, [code]);

  async function join() {
    if (!signedIn) {
      sessionStorage.setItem(PENDING_WORK_INVITE, code);
      onNavigate(wp.signin);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const {board} = await workApi.join(code);
      sessionStorage.removeItem(PENDING_WORK_INVITE);
      onNavigate(wp.board(board.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join');
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-5">
      <div className="mx-auto max-w-md">
        <div className="mb-3 flex items-center justify-between">
          <BackButton to={signedIn ? wp.boards : wp.home} label="Back" onNavigate={onNavigate} />
          <span className="flex items-center gap-2 font-display font-bold text-slate-900">
            <WorkpoolLogo size="sm" /> Workpool
          </span>
        </div>

        {!invite && !error && <WorkpoolLoader label="Opening the invite…" />}

        {error && !invite && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center">
            <p className="font-display text-lg font-bold text-slate-900">Invite not found</p>
            <p className="mt-1 text-sm text-slate-500">{error}. Ask your admin for a fresh link.</p>
          </div>
        )}

        {invite && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <TeamPoolArt className="mx-auto h-36 w-auto" />
            <p className="mt-4 text-center text-xs font-bold uppercase tracking-wider text-emerald-700">
              {invite.companyName} · Workpool
            </p>
            <h1 className="text-center font-display text-2xl font-bold text-slate-900">{invite.name}</h1>
            <p className="mt-1 text-center text-sm text-slate-500">
              {invite.ownerName} invited you.{' '}
              {invite.cadence === 'ongoing'
                ? `Points add up every ${invite.period === 'week' ? 'week' : 'month'}.`
                : `${shortDate(invite.startDate)} – ${shortDate(invite.endDate)}.`}
            </p>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-sm font-semibold text-slate-700">
              <Users className="h-4 w-4" /> {invite.memberCount} {invite.memberCount === 1 ? 'person' : 'people'} already in
            </p>
            {invite.workTypes.length > 0 && (
              <ul className="mt-4 space-y-1.5 rounded-2xl bg-slate-50 p-3">
                {invite.workTypes.slice(0, 5).map((t) => (
                  <li key={t.label} className="flex justify-between text-sm">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <Check className="h-4 w-4 text-emerald-600" /> {t.label}
                    </span>
                    <span className="font-mono-num font-semibold text-emerald-700">+{t.points}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5">
              <ErrorNote message={error} />
              <button type="button" disabled={busy} onClick={() => void join()} className={`${primaryBtn} mt-2 w-full`}>
                {busy ? <Spinner /> : null}
                {signedIn ? 'Join the board' : 'Sign in to join'}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">Points only — no money changes hands here.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
