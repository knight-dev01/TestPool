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
    campaign && user && campaign.ownerId === user.uid ? 'admin' : 'tester';

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="rules"
        userRole={userRole}
        onNavigate={onNavigate}
      >
        <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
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
              Campaign Rules &amp; Split Math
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

          {/* Important Offline Money Rule */}
          <div className="mb-6 p-4 rounded-xl bg-slate-900 text-white text-xs sm:text-sm space-y-1">
            <div className="font-display font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              Real Money Is NOT Held or Transferred on TestPool
            </div>
            <p className="text-slate-300 leading-relaxed">
              The pool figure below is for calculation only. Your team leader
              holds the real funds offline (cash, Opay, bank transfer) and pays
              each teammate directly outside TestPool based on the calculated
              split. Admins manage campaigns and never participate as testers.
            </p>
          </div>

          {/* Pool & Rates */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Team Pool (Offline)
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900">
                {formatCurrency(campaign.totalPool, campaign.currency)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Daily Participation Rate
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900">
                {formatCurrency(campaign.dailyRate, campaign.currency)}/day
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Full-Sprint Cap
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900">
                {formatCurrency(campaign.maxParticipation, campaign.currency)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Team Capacity
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-900">
                {minUsers}–{maxUsers} users
              </div>
            </div>
          </div>

          {/* Qualification & Duplicate Policy */}
          <div className="space-y-3 text-sm text-slate-600 mb-6">
            <h2 className="font-display text-base font-bold text-slate-900">
              How Splits Are Calculated
            </h2>
            <p>
              <strong className="text-slate-900">1. Daily Participation:</strong>{' '}
              Log at least 1 evidence-backed test case on a calendar day to
              earn{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {formatCurrency(campaign.dailyRate, campaign.currency)}
              </span>
              . Complete all {totalDays} days to reach the{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {formatCurrency(campaign.maxParticipation, campaign.currency)}
              </span>{' '}
              cap plus a{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                +{campaign.streakBonus} Pts
              </span>{' '}
              full-sprint bonus.
            </p>
            <p>
              <strong className="text-slate-900">
                2. Performance Pot Split:
              </strong>{' '}
              After subtracting all testers&apos; participation totals from the{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {formatCurrency(campaign.totalPool, campaign.currency)}
              </span>{' '}
              pool, the remaining Performance Pot is divided proportionally by
              points among qualifiers who logged at least{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {campaign.minDaysToQualify} days
              </span>{' '}
              (target {campaign.minCasesToQualify} cases).
            </p>
            <p>
              <strong className="text-slate-900">
                3. Duplicate Timestamp Rule:
              </strong>{' '}
              First submitted timestamp earns full points. Duplicate findings
              receive 50% points when flagged by an Admin.
            </p>
            <p>
              <strong className="text-slate-900">4. Deadline & Rounding:</strong>{' '}
              Logging closes at{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {campaign.endDate} 11:59 PM
              </span>{' '}
              (or when locked by Admin). Final splits round to the nearest{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {formatCurrency(campaign.roundingStep, campaign.currency)}
              </span>
              .
            </p>
          </div>

          {/* Evidence & Shared Drive */}
          <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm text-slate-600">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display font-bold text-slate-900 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-slate-900" />
                Required Google Drive Evidence &amp; Notifications
              </div>
              {campaign.googleDriveFolderUrl && (
                <a
                  href={campaign.googleDriveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:underline"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Open Shared Evidence Folder
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <p className="leading-relaxed">
              Every test case requires a valid{' '}
              <span className="font-mono-num font-semibold text-slate-800">
                drive.google.com
              </span>{' '}
              or{' '}
              <span className="font-mono-num font-semibold text-slate-800">
                docs.google.com
              </span>{' '}
              proof URL. Adding evidence records an entry in the campaign
              activity feed and notifies people with authority on the shared
              Google Drive folder.
            </p>
          </div>

          {/* Points Table */}
          <h2 className="font-display text-base font-bold text-slate-900 mb-3">
            Points Scoring Table
          </h2>
          <div className="border border-slate-200 rounded-xl overflow-x-auto mb-6">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-2.5 px-4">Severity / Result</th>
                  <th className="py-2.5 px-4 text-right">Full Pts</th>
                  <th className="py-2.5 px-4 text-right">Duplicate Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono-num">
                <tr>
                  <td className="py-2.5 px-4 font-sans font-semibold text-rose-600">
                    Critical Bug
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                    {p.criticalFull} Pts
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-500">
                    {p.criticalDup} Pts
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-semibold text-amber-700">
                    Major Bug
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                    {p.majorFull} Pts
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-500">
                    {p.majorDup} Pts
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-semibold text-sky-700">
                    Improvement
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                    {p.improvementFull} Pts
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-500">
                    {p.improvementDup} Pts
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-semibold text-slate-800">
                    Minor Bug
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                    {p.minorFull} Pts
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-500">
                    {p.minorDup} Pts
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-sans font-semibold text-emerald-700">
                    Pass
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                    {p.pass} Pts
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-400">—</td>
                </tr>
              </tbody>
            </table>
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
