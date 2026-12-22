import {Award, CheckCircle2, Flame, TrendingUp, Trophy, Wrench, X} from 'lucide-react';
import type {Celebration, CelebrationKind} from '../lib/celebrations.ts';
import {CelebrateArt} from './Illustrations.tsx';

const ICON: Record<CelebrationKind, typeof Award> = {
  approved: CheckCircle2,
  fixed: Wrench,
  badge: Award,
  tier: Trophy,
  rank: TrendingUp,
  streak: Flame,
};

const TONE: Record<CelebrationKind, string> = {
  approved: 'bg-emerald-50 text-emerald-700',
  fixed: 'bg-violet-50 text-violet-700',
  badge: 'bg-amber-50 text-amber-700',
  tier: 'bg-amber-50 text-amber-700',
  rank: 'bg-sky-50 text-sky-700',
  streak: 'bg-orange-50 text-orange-700',
};

/** "Since your last visit": the good things that happened, shown once. */
export function CelebrationPopup({items, onClose}: {items: Celebration[]; onClose: () => void}) {
  const big = items.some((c) => c.big);
  const heading = items.length === 1 ? items[0].title : 'Since your last visit';
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="celebrate-title"
      onClick={onClose}
    >
      <div className="relative bg-white border border-slate-200 rounded-2xl p-5 max-w-sm w-full shadow-xl spring-modal text-center" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer">
          <X className="w-5 h-5" />
        </button>
        {big && <CelebrateArt className="mx-auto w-44 h-auto" eager />}
        <h2 id="celebrate-title" className="mt-1 font-display text-lg font-bold text-slate-900">
          {heading}
        </h2>
        {items.length === 1 && items[0].detail && <p className="mt-1 text-sm text-slate-600">{items[0].detail}</p>}
        {items.length > 1 && (
          <ul className="mt-3 space-y-2 text-left">
            {items.map((c, i) => {
              const Icon = ICON[c.kind];
              return (
                <li key={`${c.kind}-${i}`} className="flex items-start gap-2.5 rounded-xl border border-slate-100 px-3 py-2">
                  <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${TONE[c.kind]}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{c.title}</span>
                    {c.detail && <span className="block text-xs text-slate-600">{c.detail}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <button
          type="button"
          onClick={onClose}
          autoFocus
          className="mt-4 min-h-[44px] w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
        >
          Nice, keep going
        </button>
      </div>
    </div>
  );
}
