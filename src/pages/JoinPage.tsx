import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Copy,
  Shield,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {RulesOverlayModal} from '../components/RulesOverlayModal.tsx';
import {joinCampaignApi, lookupInvitePreview} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {formatCurrency, getCampaignTotalDays} from '../lib/calculate.ts';
import {getQuickLinkUrl} from '../lib/quickLink.ts';
import type {CampaignJoinPreview} from '../types/testpool.ts';

interface JoinPageProps {
  code: string;
  onNavigate: (path: string) => void;
}

export function JoinPage({code, onNavigate}: JoinPageProps) {
  const {user} = useAuth();
  const [preview, setPreview] = useState<CampaignJoinPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState(() => user?.name || '');
  const [joining, setJoining] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showRulesOverlay, setShowRulesOverlay] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await lookupInvitePreview(code);
        if (active) {
          setPreview(data);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Invite code not found');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [code]);

  function handleCopyQuickLink() {
    if (!preview) return;
    const url = getQuickLinkUrl(preview.inviteCode);
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter your display name');
      return;
    }

    setJoining(true);
    setError('');
    try {
      const res = await joinCampaignApi({
        campaignId: preview.id,
        name: trimmed,
      });
      onNavigate(`/campaign/${res.campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join');
    } finally {
      setJoining(false);
    }
  }

  return (
    <AppShell onNavigate={onNavigate}>
      <div className="max-w-xl mx-auto">
        <button
          type="button"
          onClick={() =>
            onNavigate(user?.accountRole === 'admin' ? '/' : '/my')
          }
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {loading ? (
          <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        ) : !preview ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
              Quick Link Not Found
            </h1>
            <p className="text-sm text-slate-600 mb-6">
              {error || `No campaign matches "${code}".`}
            </p>
            <button
              type="button"
              onClick={() =>
                onNavigate(user?.accountRole === 'admin' ? '/' : '/my')
              }
              className="min-h-[42px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer spring-btn"
            >
              Return Home
            </button>
          </div>
        ) : (
          <>
            {showRulesOverlay &&
              !preview.isAdminBlocked &&
              !preview.companyConflict && (
                <RulesOverlayModal
                  campaign={preview}
                  continueLabel="Continue to Join Form"
                  onBack={() =>
                    onNavigate(user?.accountRole === 'admin' ? '/' : '/my')
                  }
                  onContinue={() => setShowRulesOverlay(false)}
                />
              )}

            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-enter spring-card">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600 mb-1">
                    <span className="inline-flex items-center gap-1 text-slate-900">
                      <Building2 className="w-3.5 h-3.5" />
                      {preview.companyName}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono-num text-slate-500">
                      /{preview.inviteCode}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono-num text-slate-500">
                      Config v{preview.version ?? 1}
                    </span>
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mb-1">
                    {preview.name}
                  </h1>
                  <p className="text-sm text-slate-600">
                    Admin: {preview.ownerName} ·{' '}
                    {formatCurrency(preview.totalPool, preview.currency)} Pool ·{' '}
                    {preview.startDate} to {preview.endDate} (
                    {getCampaignTotalDays(preview.startDate, preview.endDate)}{' '}
                    days)
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowRulesOverlay(true)}
                    className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Rules
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyQuickLink}
                    className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Team Size & Capacity Strip */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 mb-6 text-xs">
                <div className="flex items-center gap-2 text-slate-700 font-medium">
                  <Users className="w-4 h-4 text-slate-900" />
                  <span className="font-mono-num font-bold text-slate-900">
                    {preview.currentUserCount} / {preview.maxUsers} users
                  </span>
                  <span className="text-slate-500">
                    (Min {preview.minUsers}, Max {preview.maxUsers})
                  </span>
                </div>
                <span
                  className={`font-semibold ${
                    preview.isFull ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {preview.isFull
                    ? 'Pool Full'
                    : `${preview.maxUsers - preview.currentUserCount} spots left`}
                </span>
              </div>

              {preview.isOwner ? (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Shield className="w-4 h-4" />
                    You are the Admin of {preview.companyName}
                  </div>
                  <p className="text-xs text-slate-600">
                    Admins manage campaigns and cannot participate as testers.
                    Share this quick link with 5 to {preview.maxUsers} testers
                    from your company or open your Admin Console.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/campaign/${preview.id}`)}
                    className="min-h-[44px] w-full px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer spring-btn"
                  >
                    Open Admin Overview
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : preview.isAdminBlocked || user?.accountRole === 'admin' ? (
                <div className="p-5 rounded-xl bg-amber-50 border border-amber-300 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                    <ShieldAlert className="w-4 h-4" />
                    Admin Accounts Cannot Participate
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Admin accounts only create and administer campaigns for
                    their own company. Sign in with a Staff / Tester account to
                    participate in {preview.companyName}.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="min-h-[40px] px-4 py-2 bg-white border border-amber-300 text-amber-900 text-xs font-semibold rounded-xl cursor-pointer spring-btn"
                  >
                    Back to Admin Campaigns
                  </button>
                </div>
              ) : preview.companyConflict ? (
                <div className="p-5 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
                    <Building2 className="w-4 h-4" />
                    Restricted to Your Company
                  </div>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    Your participant account is bound to{' '}
                    <strong>{preview.boundCompanyName || 'your company'}</strong>
                    . You can only participate in campaigns created within{' '}
                    <strong>{preview.boundCompanyName || 'your company'}</strong>
                    , not {preview.companyName}.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/my')}
                    className="min-h-[40px] px-4 py-2 bg-white border border-rose-300 text-rose-800 text-xs font-semibold rounded-xl cursor-pointer spring-btn"
                  >
                    Back to My User Page
                  </button>
                </div>
              ) : preview.isJoined ? (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="text-sm font-bold text-slate-900">
                    You have already joined this {preview.companyName} campaign
                    as {user?.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/campaign/${preview.id}`)}
                    className="min-h-[44px] w-full px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer spring-btn"
                  >
                    Open My Campaign Workspace
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : preview.isFull ? (
                <div className="p-5 rounded-xl bg-rose-50 border border-rose-200 text-center space-y-3">
                  <div className="text-sm font-bold text-rose-800">
                    Campaign Capacity Reached ({preview.maxUsers}/
                    {preview.maxUsers} users)
                  </div>
                  <p className="text-xs text-rose-700">
                    This campaign has reached its maximum limit of{' '}
                    {preview.maxUsers} users and is no longer accepting new
                    testers.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/my')}
                    className="min-h-[40px] px-4 py-2 bg-white border border-rose-300 text-rose-800 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Back to My User Page
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Joining <strong className="text-slate-900">{preview.companyName}</strong>{' '}
                    as <strong className="text-slate-900">{user?.email}</strong>{' '}
                    (participant role is sticky to this company)
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                      Display Name for Leaderboard
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your name"
                      className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  {error && (
                    <p className="text-sm font-medium text-rose-600" role="alert">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={joining}
                    className="w-full min-h-[46px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" />
                    {joining
                      ? 'Joining...'
                      : `Join ${preview.companyName} Campaign`}
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
