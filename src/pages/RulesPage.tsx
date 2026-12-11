import {CuteLoader} from '../components/CuteLoader.tsx';
import {RulesCarousel} from '../components/RulesCarousel.tsx';
import {ArrowLeft, ExternalLink, FolderOpen, GitBranch, HardDrive, ShieldAlert} from 'lucide-react';
import {useEffect, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {BadgeIcon, LevelIcon} from '../components/GameIcons.tsx';
import {fetchCampaign} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  BADGE_DEFINITIONS,
  LEVELS,
  formatCurrency,
  getCampaignTotalDays,
  isMoneyUndecided,
} from '../lib/calculate.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type Campaign,
} from '../types/testpool.ts';

interface RulesPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

export function RulesPage({campaignId, onNavigate}: RulesPageProps) {
  const {user} = useAuth();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);

  useEffect(() => {
    let active = true;
    fetchCampaign(campaignId)
      .then((data) => {
        if (active) setCampaign(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId]);

  const userRole =
    campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid) ? 'admin' : 'tester';

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="rules"
        userRole={userRole}
        onNavigate={onNavigate}
      >
        <CuteLoader />
      </AppShell>
    );
  }

  if (!campaign) {
    return (
      <AppShell onNavigate={onNavigate}>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto">
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Campaign Access Restricted
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            Join this campaign with its invite link first, or sign in as its owner.
          </p>
          <button
            type="button"
            onClick={() =>
              onNavigate(user?.accountRole === 'admin' ? '/' : '/my')
            }
            className="min-h-[44px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer transition-colors"
          >
            Back Home
          </button>
        </div>
      </AppShell>
    );
  }

  const totalDays = getCampaignTotalDays(campaign.startDate, campaign.endDate);
  const undecided = isMoneyUndecided(campaign) && !campaign.isLocked;
  const p = campaign.pointsConfig;
  const minUsers = campaign.minUsers ?? MIN_CAMPAIGN_USERS;
  const maxUsers = campaign.maxUsers ?? MAX_CAMPAIGN_USERS;

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="rules"
      userRole={userRole}
      onNavigate={onNavigate}
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => onNavigate(`/campaign/${campaign.id}`)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Overview
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-enter spring-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {undecided ? 'Campaign Rules — Earn Points' : 'Campaign Rules & Split Math'}
            </h1>
            <span className="font-mono-num text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
              Rules v{campaign.version ?? 1}
            </span>
          </div>
          <p className="text-sm text-slate-500 mb-5">
            {campaign.companyName || campaign.ownerName} · {campaign.name} ·{' '}
            {campaign.startDate} to {campaign.endDate} ({totalDays} days) ·{' '}
            {minUsers}–{maxUsers} users
          </p>
          {undecided && (
            <p className="text-sm font-semibold text-slate-800 bg-violet-50 border border-violet-200 rounded-xl px-4 py-3 mb-5">
              The money isn&apos;t decided yet, so the objective is simple:{' '}
              <strong>earn as many points as you can.</strong> Log tests every day,
              hit the targets below, and climb tiers — when your admin sets the
              money, your points decide your share.
            </p>
          )}

          <div className="mb-6">
            <RulesCarousel campaign={campaign} />
          </div>

          {/* Custom Fields Configured by Admin */}
          {(campaign.customFields ?? []).length > 0 && (
            <div className="mb-6">
              <h2 className="font-display text-base font-bold text-slate-900 mb-2">
                Custom Log Fields
              </h2>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50 text-xs sm:text-sm">
                {(campaign.customFields ?? []).map((cf) => (
                  <div
                    key={cf.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900">
                      {cf.label}
                    </span>
                    <span className="font-mono-num text-xs text-slate-500">
                      {cf.type}
                      {cf.required ? ' · Required' : ' · Optional'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Levels & Badges */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                Contribution Tiers
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {LEVELS.map((lvl) => (
                  <li
                    key={lvl.name}
                    className="flex items-center justify-between py-1.5 border-b border-slate-200"
                  >
                    <span className="inline-flex items-center gap-2">
                      <LevelIcon name={lvl.name} className="w-4 h-4" />
                      {lvl.name}
                    </span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {lvl.minXp}+ Pts
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                Milestones
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {BADGE_DEFINITIONS.map((b) => (
                  <li
                    key={b.id}
                    className="py-1.5 border-b border-slate-200 flex items-start gap-2"
                  >
                    <BadgeIcon
                      id={b.id}
                      className="w-4 h-4 text-slate-700 shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="font-semibold text-slate-900">
                        {b.name}
                      </span>{' '}
                      <span className="text-xs text-slate-500">
                        — {b.description}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Version History */}
          <div className="pt-5 border-t border-slate-200">
            <div className="flex items-center gap-2 mb-2.5">
              <GitBranch className="w-4 h-4 text-slate-900" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                Campaign Version History (v{campaign.version ?? 1})
              </h2>
            </div>
            {(campaign.versionHistory ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                v{campaign.version ?? 1} · Initial campaign configuration
              </p>
            ) : (
              <ul className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50 text-xs">
                {(campaign.versionHistory ?? []).map((entry) => (
                  <li
                    key={`${entry.version}-${entry.updatedAt}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-slate-900 mr-2">
                        v{entry.version}
                      </span>
                      <span className="text-slate-700">{entry.summary}</span>
                      <span className="text-slate-400 ml-2">
                        · {entry.updatedBy}
                      </span>
                    </div>
                    <span className="font-mono-num text-slate-500 shrink-0">
                      {new Date(entry.updatedAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
