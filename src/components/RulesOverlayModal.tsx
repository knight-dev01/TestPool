import {ArrowLeft, BookOpen} from 'lucide-react';
import {RulesCarousel} from './RulesCarousel.tsx';
import type {Campaign, CampaignJoinPreview} from '../types/testpool.ts';

interface RulesOverlayModalProps {
  campaign?: Campaign | CampaignJoinPreview;
  continueLabel?: string;
  onContinue: () => void;
  onBack?: () => void;
}

export function RulesOverlayModal({
  campaign,
  continueLabel = 'Got it, Continue to Form',
  onContinue,
  onBack,
}: RulesOverlayModalProps) {
  const version = campaign?.version ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-overlay-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl spring-modal">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-slate-900" />
            </div>
            <div>
              <h2
                id="rules-overlay-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {campaign ? `${campaign.name} rules` : 'How TestPool works'}
              </h2>
              <p className="text-xs text-slate-500">
                Swipe through · Rules v{version}
              </p>
            </div>
          </div>
        </div>

        <RulesCarousel campaign={campaign} finishLabel={continueLabel} onFinish={onContinue} />

        <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 text-sm font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Go back
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onContinue}
            className="min-h-[40px] px-3 text-sm font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
