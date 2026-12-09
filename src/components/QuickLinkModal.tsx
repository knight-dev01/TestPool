import {ArrowRight, Check, Copy, Link2, Settings, Share2, X} from 'lucide-react';
import {useState} from 'react';
import {saveCampaignApi} from '../lib/api.ts';
import {getQuickLinkUrl} from '../lib/quickLink.ts';
import type {Campaign} from '../types/testpool.ts';

interface QuickLinkModalProps {
  campaign: Campaign;
  title?: string;
  allowRename?: boolean;
  onClose: () => void;
  onOpenCampaign: (campaignId: string) => void;
  onOpenSettings?: (campaignId: string) => void;
  onCampaignUpdated?: (updated: Campaign) => void;
}

export function QuickLinkModal({
  campaign,
  title = 'Your pool link is ready',
  allowRename = false,
  onClose,
  onOpenCampaign,
  onOpenSettings,
  onCampaignUpdated,
}: QuickLinkModalProps) {
  const [copied, setCopied] = useState(false);
  const [nameInput, setNameInput] = useState(campaign.name);
  const [savingName, setSavingName] = useState(false);
  const quickUrl = getQuickLinkUrl(campaign.inviteCode);
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  function handleCopy() {
    void navigator.clipboard?.writeText(quickUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleShare() {
    if (!canNativeShare) {
      handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: `Join ${nameInput.trim() || campaign.name} on TestPool`,
        text: `Join our QA testing pool (${campaign.inviteCode}):`,
        url: quickUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  }

  async function persistRenameIfChanged(): Promise<void> {
    const trimmed = nameInput.trim();
    if (!allowRename || !trimmed || trimmed === campaign.name) return;
    setSavingName(true);
    try {
      const res = await saveCampaignApi(campaign.id, {name: trimmed});
      onCampaignUpdated?.(res.campaign);
    } finally {
      setSavingName(false);
    }
  }

  async function handleProceed(target: 'dashboard' | 'settings') {
    await persistRenameIfChanged();
    if (target === 'settings' && onOpenSettings) {
      onOpenSettings(campaign.id);
    } else {
      onOpenCampaign(campaign.id);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-link-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl spring-modal">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4 text-slate-900" />
            </div>
            <div>
              <h2
                id="quick-link-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {title}
              </h2>
              <p className="text-xs text-slate-500">
                {campaign.companyName
                  ? `Invite testers in ${campaign.companyName} in one click`
                  : 'Share with testers to join in one click'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {allowRename && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pool Name (optional)
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Mobile Checkout Sprint"
              className="w-full min-h-[40px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-num text-xs sm:text-sm font-semibold text-slate-900 truncate">
              {quickUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Quick code:{' '}
            <span className="font-mono-num font-semibold text-slate-800">
              {campaign.inviteCode}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleShare()}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
          )}

          {onOpenSettings && (
            <button
              type="button"
              disabled={savingName}
              onClick={() => void handleProceed('settings')}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4" />
              Rules
            </button>
          )}

          <button
            type="button"
            disabled={savingName}
            onClick={() => void handleProceed('dashboard')}
            className="min-h-[42px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60"
          >
            {savingName ? 'Opening...' : 'Open Pool'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
