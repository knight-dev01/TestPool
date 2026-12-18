/** Small building blocks shared by the Workpool screens (mobile first). */
import {X} from 'lucide-react';
import {type ReactNode, useEffect, useState} from 'react';
import type {WorkItemStatus, WorkTaskRepeat} from '../../types/work.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** '2026-12-15' → '15 Dec'. */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : date;
}

/** 'Today', 'Yesterday' or '15 Dec'. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  const t = new Date(`${today}T00:00:00`);
  t.setDate(t.getDate() - 1);
  const y = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  return date === y ? 'Yesterday' : shortDate(date);
}

/** Period keys: '2026-12' → 'December 2026', 'w-2026-12-14' → 'Week of 14 Dec', 'sprint' → 'Whole sprint'. */
export function periodLabel(key: string): string {
  if (key === 'sprint') return 'Whole sprint';
  if (key.startsWith('w-')) return `Week of ${shortDate(key.slice(2))}`;
  const [y, m] = key.split('-').map(Number);
  return m ? `${MONTHS_LONG[m - 1]} ${y}` : key;
}

export const REPEAT_LABEL: Record<WorkTaskRepeat, string> = {
  none: 'One-off',
  daily: 'Every day',
  weekdays: 'Weekdays',
  weekly: 'Every week',
};

const STATUS: Record<WorkItemStatus, {label: string; cls: string}> = {
  pending: {label: 'In review', cls: 'bg-amber-50 text-amber-800 border-amber-200'},
  approved: {label: 'Finalized', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200'},
  rejected: {label: 'Ongoing', cls: 'bg-sky-50 text-sky-800 border-sky-200'},
  changes: {label: 'Ongoing', cls: 'bg-sky-50 text-sky-800 border-sky-200'},
  ongoing: {label: 'Ongoing', cls: 'bg-sky-50 text-sky-800 border-sky-200'},
};

/** Re-renders every `ms` milliseconds; returns the current time (live timers). */
export function useNow(ms = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

export function StatusPill({status}: {status: WorkItemStatus}) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}

export function PointsChip({points, muted}: {points: number; muted?: boolean}) {
  return (
    <span
      className={`font-mono-num inline-flex shrink-0 items-center rounded-lg px-2 py-0.5 text-xs font-bold ${
        muted ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-800'
      }`}
    >
      +{points} pts
    </span>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-slate-900/40 cursor-default" onClick={onClose} />
      <div className="relative w-full max-h-[92vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:max-w-lg sm:rounded-3xl sm:pb-5 spring-enter">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-full p-2 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const inputCls =
  'w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-base sm:text-sm focus:outline-none focus:border-slate-900';
export const labelCls = 'mb-1 block text-xs font-semibold text-slate-600';
export const primaryBtn =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer spring-btn';
export const secondaryBtn =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer spring-btn';

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
      <span>
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-emerald-600"
      />
    </label>
  );
}

export function ErrorNote({message}: {message: string}) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm font-semibold text-rose-600">
      {message}
    </p>
  );
}


export {BackButton} from '../BackButton.tsx';
