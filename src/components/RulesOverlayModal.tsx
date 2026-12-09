import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  ShieldCheck,
} from 'lucide-react';
import {formatCurrency, getCampaignTotalDays} from '../lib/calculate.ts';
import {DEFAULT_POINTS_CONFIG} from '../lib/seed.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type Campaign,
  type CampaignJoinPreview,
} from '../types/testpool.ts';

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
  const p = campaign?.pointsConfig ?? DEFAULT_POINTS_CONFIG;
  const currency = campaign?.currency ?? '₦';
  const totalPool = campaign?.totalPool ?? 50000;
  const dailyRate = campaign?.dailyRate ?? 350;
  const maxParticipation = campaign?.maxParticipation ?? 2500;
  const minDays = campaign?.minDaysToQualify ?? 7;
  const minCases = campaign?.minCasesToQualify ?? 7;
  const streakBonus = campaign?.streakBonus ?? 50;
  const roundingStep = campaign?.roundingStep ?? 500;
  const minUsers = campaign?.minUsers ?? MIN_CAMPAIGN_USERS;
  const maxUsers = campaign?.maxUsers ?? MAX_CAMPAIGN_USERS;
  const version = campaign?.version ?? 1;
  const customFields = campaign?.customFields ?? [];
  const totalDays = campaign
    ? getCampaignTotalDays(campaign.startDate, campaign.endDate)
    : 7;

  const sharingLabel =
    campaign?.sharingMode === 'manual_percent'
      ? 'Manual % Split'
      : campaign?.sharingMode === 'manual_amount'
        ? 'Manual Amounts'
        : 'Automatic Split';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-overlay-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-xl w-full max-h-[88vh] overflow-y-auto shadow-xl spring-modal">
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-slate-900" />
            </div>
            <div>
              <h2
                id="rules-overlay-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {campaign
                  ? `${campaign.name} — Rules Set (v${version})`
                  : 'TestPool Rules & Split Formula'}
              </h2>
              <p className="text-xs text-slate-500">
                Review before submitting · {sharingLabel} · Offline Team Split
              </p>
            </div>
          </div>
        </div>

        {/* Important Rule Banner */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 mb-4 flex items-start gap-2.5 text-xs">
          <ShieldCheck className="w-4 h-4 text-slate-900 shrink-0 mt-0.5" />
          <div className="text-slate-700 leading-relaxed">
            <strong className="text-slate-900">
              No real money is held or transferred on TestPool.
            </strong>{' '}
            The pool figure is used only to calculate each team member&apos;s fair
            share. Your team leader settles payouts directly outside the app.
          </div>
        </div>

        {/* Key Financial, Qualification & Team Capacity Rules */}
        <div className="grid grid-cols-2 gap-3 mb-4 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 mb-0.5">Team Pool Target</div>
            <div className="font-mono-num font-bold text-slate-900 text-base">
              {formatCurrency(totalPool, currency)}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 mb-0.5">Daily Allowance &amp; Cap</div>
            <div className="font-mono-num font-bold text-slate-900 text-base">
              {formatCurrency(dailyRate, currency)}/day
              <span className="text-[11px] font-normal text-slate-500 block">
                Full sprint cap {formatCurrency(maxParticipation, currency)}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 mb-0.5">Qualification</div>
            <div className="font-mono-num font-bold text-slate-900 text-sm">
              {[
                `${minDays} days`,
                (campaign?.minLogsPerDay ?? 1) > 1 ? `${campaign?.minLogsPerDay}+ logs a day` : '',
                (campaign?.minBugsToQualify ?? 0) > 0 ? `${campaign?.minBugsToQualify} bugs` : `${minCases} cases`,
                (campaign?.minImprovementsToQualify ?? 0) > 0
                  ? `${campaign?.minImprovementsToQualify} accepted improvement${campaign?.minImprovementsToQualify === 1 ? '' : 's'}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              <span className="text-[11px] font-normal text-slate-500 block">
                +{streakBonus} Pts for all {totalDays} days
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-slate-500 mb-0.5">Team Size &amp; Rounding</div>
            <div className="font-mono-num font-bold text-slate-900 text-sm">
              {minUsers}–{maxUsers} users
              <span className="text-[11px] font-normal text-slate-500 block">
                50% dup Pts · Rounded {formatCurrency(roundingStep, currency)}
              </span>
            </div>
          </div>
        </div>

        {campaign?.googleDriveFolderUrl && (
          <div className="p-3 rounded-xl border border-slate-200 bg-white mb-4 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700 min-w-0">
              <FolderOpen className="w-4 h-4 text-slate-900 shrink-0" />
              <span className="truncate font-medium">
                Shared Evidence Google Drive Folder linked
              </span>
            </div>
            <a
              href={campaign.googleDriveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Open Drive
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {/* Scoring Table */}
        <div className="mb-4">
          <div className="text-xs font-bold text-slate-700 mb-2">
            Scoring Table (Original / Duplicate)
          </div>
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 text-xs">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-rose-600">Critical Bug</span>
              <span className="font-mono-num font-bold text-slate-900">
                {p.criticalFull} Pts / {p.criticalDup} Pts
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-amber-700">Major Bug</span>
              <span className="font-mono-num font-bold text-slate-900">
                {p.majorFull} Pts / {p.majorDup} Pts
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-sky-700">Improvement</span>
              <span className="font-mono-num font-bold text-slate-900">
                {p.improvementFull} Pts / {p.improvementDup} Pts
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-slate-700">Minor Bug</span>
              <span className="font-mono-num font-bold text-slate-900">
                {p.minorFull} Pts / {p.minorDup} Pts
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-emerald-700">Pass</span>
              <span className="font-mono-num font-bold text-slate-900">
                {p.pass} Pts
              </span>
            </div>
          </div>
        </div>

        <ul className="space-y-1.5 text-xs text-slate-600 mb-5 leading-relaxed">
          <li>
            1. <strong className="text-slate-900">Google Drive Proof:</strong>{' '}
            Every test case requires a valid{' '}
            <span className="font-mono-num">drive.google.com</span> or{' '}
            <span className="font-mono-num">docs.google.com</span> evidence link.
          </li>
          <li>
            2. <strong className="text-slate-900">Timestamp Proof:</strong>{' '}
            First submitted timestamp wins full points; duplicate reports
            receive 50% when flagged by an Admin.
          </li>
          <li>
            3. <strong className="text-slate-900">Campaign Team Size:</strong>{' '}
            Supports {minUsers} (minimum) to {maxUsers} (maximum) team members
            {customFields.length > 0
              ? ` · ${customFields.length} custom field${customFields.length > 1 ? 's' : ''} enabled`
              : ''}
            .
          </li>
          <li>
            4. <strong className="text-slate-900">Submission Window:</strong>{' '}
            {campaign
              ? `Logs accepted from ${campaign.startDate} to ${campaign.endDate} (no future dates).`
              : 'No future dates allowed; admins can adjust settings or lock campaigns anytime.'}
          </li>
        </ul>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn"
            >
              <ArrowLeft className="w-4 h-4" />
              Go Back
            </button>
          )}
          <button
            type="button"
            onClick={onContinue}
            className="min-h-[42px] flex-1 sm:flex-none px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer spring-btn"
          >
            <CheckCircle2 className="w-4 h-4" />
            {continueLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
