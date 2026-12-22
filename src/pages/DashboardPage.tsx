import {matchesReviewOutcome, normalizeReviewOutcome} from '../lib/reviewOutcome.ts';
import {MyQatSheet} from '../components/QatParts.tsx';
import {ArchivedBanner} from '../components/ArchiveSettings.tsx';
import {BackButton} from '../components/BackButton.tsx';
import {payoutMethodLabel} from '../lib/terms.ts';
import {SideBySideBar} from '../components/SideBySideBar.tsx';
import {Avatar} from '../components/Avatar.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {useToast} from '../components/Toasts.tsx';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  Plus,
  Settings,
  Share2,
  Shield,
  UserPlus,
  Users,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {CelebrationPopup} from '../components/CelebrationPopup.tsx';
import {celebrationsSince, isFixedFind, readSnapshot, saveSnapshot, snapshotOf, type Celebration} from '../lib/celebrations.ts';
import {AppShell} from '../components/AppShell.tsx';
import {AdminTodayPanel, CampaignTimerCard, LiveCountdowns, StartCampaignCard} from '../components/LiveOps.tsx';
import {TesterInfoCard} from '../components/TesterInfoCard.tsx';
import {EarningsHero} from '../components/EarningsHero.tsx';
import {
  AssignmentsAdminPanel,
  MyAssignmentCard,
  rememberTaskForLog,
} from '../components/Assignments.tsx';
import {AppPreviewCard} from '../components/AppPreviewCard.tsx';
import {refreshAppPreviewApi, replyToAdminApi, startCampaignApi} from '../lib/api.ts';
import {DuplicatePill, ResultPill, SeverityPill} from '../components/Indicators.tsx';
import {CampaignActivityBar} from '../components/CampaignActivityBar.tsx';
import {BadgeIcon, LevelIcon} from '../components/GameIcons.tsx';
import {GoalRing} from '../components/GoalRings.tsx';
import {GoogleSheetSyncBar} from '../components/GoogleSheetSyncBar.tsx';
import {
  TestCaseFilterBar,
  type ResultFilter,
  type ReviewFilter,
  type SeverityFilter,
} from '../components/TestCaseFilterBar.tsx';
import {QuickLinkModal} from '../components/QuickLinkModal.tsx';
import {StaffAccountModal} from '../components/StaffAccountModal.tsx';
import {
  addStaffToCampaignApi,
  fetchCampaign,
  fetchMyStaffApi,
} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  BADGE_DEFINITIONS,
  calculateCampaignSummary,
  formatCurrency,
  formatCurrencyFinal,
  isMoneyUndecided,
  payoutRangeFor,
  getInitials,
  dailyAllowanceText,
  isAwaitingStart,
  getLocalDateString,
} from '../lib/calculate.ts';
import {useMoneyHidden} from '../lib/money.ts';
import {readChoice, readParam, setParams} from '../lib/urlState.ts';
import {getQuickLinkPath, getQuickLinkUrl} from '../lib/quickLink.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {useLiveRefresh} from '../lib/useLiveRefresh.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type AuthUser,
  type Campaign,
  type TestLog,
} from '../types/testpool.ts';

interface DashboardPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

export function DashboardPage({campaignId, onNavigate}: DashboardPageProps) {
  const {user} = useAuth();
  const {success: toast} = useToast();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [myStaff, setMyStaff] = useState<AuthUser[]>([]);
  const [selectedStaffUid, setSelectedStaffUid] = useState('');
  const [addingStaff, setAddingStaff] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [responsesVisible, setResponsesVisible] = useState(5);
  const [submissionsVisible, setSubmissionsVisible] = useState(10);
  // Filters for my own submitted test cases.
  const [subSearch, setSubSearch] = useState(() => readParam('subq') ?? '');
  const [subResult, setSubResult] = useState<ResultFilter>(() =>
    readChoice('subresult', ['all', 'Pass', 'Fail'] as const, 'all'),
  );
  const [subSeverity, setSubSeverity] = useState<SeverityFilter>(() =>
    readChoice('subseverity', ['all', 'Critical', 'Major', 'Minor', 'Improvement', 'None'] as const, 'all'),
  );
  const [subReview, setSubReview] = useState<ReviewFilter>(() => normalizeReviewOutcome(readParam('subreview') ?? 'all'));
  useEffect(() => {
    setParams({
      subq: subSearch.trim() || null,
      subresult: subResult === 'all' ? null : subResult,
      subseverity: subSeverity === 'all' ? null : subSeverity,
      subreview: subReview === 'all' ? null : subReview,
    });
  }, [subSearch, subResult, subSeverity, subReview]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchCampaign(campaignId);
        if (active) {
          setCampaign(data);
          setUpdatedAt(new Date());
          setError('');
        }
        if (user?.accountRole === 'admin') {
          const staff = await fetchMyStaffApi().catch(() => []);
          if (active) setMyStaff(staff);
        }
      } catch (err) {
        if (active && !campaign) {
          setError(
            err instanceof Error ? err.message : 'Failed to load campaign',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [campaignId, user?.accountRole]);

  const summary = useMemo(
    () => (campaign ? calculateCampaignSummary(campaign) : null),
    [campaign],
  );
  const moneyHidden = useMoneyHidden();
  const moneyLocked = summary?.effectiveLocked ?? false;
  const moneyUndecided = Boolean(campaign && isMoneyUndecided(campaign)) && !moneyLocked;
  const fmtMoney = (n: number) =>
    formatCurrency(n, campaign?.currency ?? '₦');
  const fmtReveal = (n: number) =>
    formatCurrencyFinal(n, campaign?.currency ?? '₦');

  // Keep the live view fresh without a manual reload — for admins AND testers,
  // so a newly saved assignment (or Money-not-decided change) appears on its own.
  const canPollCampaign = Boolean(campaign && user);
  useLiveRefresh(
    () =>
      fetchCampaign(campaignId).then((data) => {
        setCampaign(data);
        setUpdatedAt(new Date());
      }),
    canPollCampaign,
  );

  const isAdmin = Boolean(campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid));

  const myStanding = useMemo(() => {
    if (!summary || !user) return undefined;
    return summary.standings.find((s) => s.tester.userId === user.uid);
  }, [summary, user]);

  // "Since your last visit": approvals, fixed finds, badges, rank and streak milestones.
  const [celebrations, setCelebrations] = useState<Celebration[]>([]);
  const myLogs = useMemo(
    () => (campaign && myStanding ? campaign.logs.filter((l) => l.testerId === myStanding.tester.id) : []),
    [campaign, myStanding],
  );
  const myFixedCount = useMemo(() => myLogs.filter(isFixedFind).length, [myLogs]);
  useEffect(() => {
    if (!campaign || !myStanding) return;
    const now = snapshotOf(myStanding, myLogs);
    const found = celebrationsSince(readSnapshot(campaign.id, myStanding.tester.id), now, myLogs);
    saveSnapshot(campaign.id, myStanding.tester.id, now);
    if (found.length) setCelebrations((prev) => [...prev, ...found]);
  }, [campaign, myStanding, myLogs]);

  // My submitted test cases, newest first, with the filter bar applied.
  const myFilteredLogs = useMemo(() => {
    if (!campaign || !myStanding) return [];
    const q = subSearch.trim().toLowerCase();
    return campaign.logs
      .filter((l) => l.testerId === myStanding.tester.id)
      .filter((l) => subResult === 'all' || l.testResult === subResult)
      .filter((l) => subSeverity === 'all' || l.severity === subSeverity)
      .filter((l) => matchesReviewOutcome(l, subReview))
      .filter(
        (l) =>
          !q ||
          l.testCaseId.toLowerCase().includes(q) ||
          (l.testTitle || '').toLowerCase().includes(q) ||
          (l.moduleName || '').toLowerCase().includes(q) ||
          l.description.toLowerCase().includes(q) ||
          l.severity.toLowerCase().includes(q),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [campaign, myStanding, subSearch, subResult, subSeverity, subReview]);

  async function handleReply(logId: string) {
    if (!campaign) return;
    const text = (replyDrafts[logId] || '').trim();
    if (!text || replyBusyId) return;
    setReplyBusyId(logId);
    try {
      const result = await replyToAdminApi(campaign.id, logId, text);
      setCampaign(result.campaign);
      setReplyDrafts((d) => ({...d, [logId]: ''}));
    } catch {
      // keep draft so the tester can retry
    } finally {
      setReplyBusyId(null);
    }
  }

  function handleCopyInvite() {
    if (!campaign) return;
    const url = getQuickLinkUrl(campaign.inviteCode);
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleAddExistingStaff() {
    if (!campaign || !selectedStaffUid) return;
    setAddingStaff(true);
    setStaffError('');
    try {
      const updated = await addStaffToCampaignApi(campaign.id, selectedStaffUid);
      setCampaign(updated);
      setSelectedStaffUid('');
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Failed to enroll staff member',
      );
    } finally {
      setAddingStaff(false);
    }
  }

  const logsByDay = useMemo(() => {
    if (!myStanding || !campaign) return [];
    const groups = new Map<
      number,
      {dayNumber: number; date: string; logs: TestLog[]}
    >();
    // Every log the tester sent, in any review state (standings only hold approved ones).
    const mine = campaign.logs.filter((l) => l.testerId === myStanding.tester.id);
    const sorted = [...mine].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    for (const log of sorted) {
      const existing = groups.get(log.dayNumber);
      if (existing) {
        existing.logs.push(log);
      } else {
        groups.set(log.dayNumber, {
          dayNumber: log.dayNumber,
          date: log.date,
          logs: [log],
        });
      }
    }
    return Array.from(groups.values()).sort(
      (a, b) => b.dayNumber - a.dayNumber,
    );
  }, [myStanding, campaign]);
  const mySentCount = logsByDay.reduce((n, g) => n + g.logs.length, 0);
  // Today's log is in, but it only earns once approved.
  const todayApproved = Boolean(
    myStanding?.logs.some((l) => l.date === getLocalDateString()),
  );

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="dashboard"
        onNavigate={onNavigate}
      >
        <CuteLoader className="min-h-[320px]" />
      </AppShell>
    );
  }

  if (!campaign || !summary) {
    return (
      <AppShell onNavigate={onNavigate}>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto">
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Campaign Access Restricted
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'Join this campaign using its quick link first.'}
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

  const testerCount = campaign.testers.filter((t) => t.role !== 'admin').length;
  const minUsers = campaign.minUsers ?? MIN_CAMPAIGN_USERS;
  const maxUsers = campaign.maxUsers ?? MAX_CAMPAIGN_USERS;
  const needsMoreUsers = testerCount < minUsers;
  const sharingModeLabel = payoutMethodLabel(campaign.sharingMode);
  const levelName = myStanding?.levelInfo.current.name ?? 'Newbie';

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="dashboard"
      userRole={isAdmin ? 'admin' : 'tester'}
      onNavigate={onNavigate}
    >
      <BackButton to="/" label="Home" onNavigate={onNavigate} />
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 spring-enter">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {campaign.name}
            </h1>
            <span className="font-mono-num text-xs font-semibold text-slate-500">
              Rules v{campaign.version ?? 1}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            {campaign.companyName || `${campaign.ownerName}'s Team`} · Prize pool{' '}
            {moneyUndecided && !campaign.canManage
              ? 'Not set yet'
              : formatCurrency(campaign.totalPool, campaign.currency)}{' '}
            · {campaign.startDate} to {campaign.endDate} ·{' '}
            {isAwaitingStart(campaign)
              ? 'Not started'
              : summary.effectiveLocked
                ? 'Locked'
                : 'Active'}{' '}
            ·{' '}
            <span className="font-semibold text-slate-700">
              {isAdmin ? 'Admin Console' : 'Tester Workspace'}
            </span>
          </p>
        </div>

        {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Quick Link Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                /{campaign.inviteCode}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
        </div>
        )}
      </div>


      {/* Team Minimum/Maximum Status Notice */}
      {needsMoreUsers && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900">
            <span className="font-bold">
              Team Roster: {testerCount} / {maxUsers} users joined
            </span>{' '}
            — Minimum {minUsers} users required (
            {Math.max(0, minUsers - testerCount)} more needed).
          </div>
        </div>
      )}

      {/* Shared Drive Evidence, Notifications & Versioning */}
      <div className="mb-6">
        <CampaignActivityBar
          campaign={campaign}
          isAdmin={isAdmin}
          onCampaignUpdated={(updated) => setCampaign(updated)}
        />
      </div>

      {/* ==================== ADMIN CAMPAIGN VIEW ==================== */}
      {isAdmin ? (
        <div className="space-y-6">
          {isAwaitingStart(campaign) && (
            <StartCampaignCard
              campaign={campaign}
              onStart={async () => setCampaign(await startCampaignApi(campaign.id))}
            />
          )}
          {!isAwaitingStart(campaign) && (
            <CampaignTimerCard campaign={campaign} onUpdated={(c) => setCampaign(c)} />
          )}
          {campaign.appUrl ? (
            <AppPreviewCard
              url={campaign.appUrl}
              preview={campaign.appPreview}
              action={
                <button
                  type="button"
                  onClick={() =>
                    void refreshAppPreviewApi(campaign.id)
                      .then(setCampaign)
                      .catch(() => undefined)
                  }
                  className="min-h-[42px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Refresh preview
                </button>
              }
            />
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(`/campaign/${campaign.id}/settings`)}
              className="w-full min-h-[56px] px-4 py-3 bg-white hover:bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl text-sm font-semibold text-slate-700 cursor-pointer"
            >
              + Add the link to the app testers should test
            </button>
          )}
          <TesterInfoCard info={campaign.testerInfo} />
          {summary && (
            <AdminTodayPanel
              campaign={campaign}
              summary={summary}
              updatedAt={updatedAt}
            />
          )}
          <AssignmentsAdminPanel campaign={campaign} onUpdated={setCampaign} />
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Campaign Administration
                </h2>
                <p className="text-xs text-slate-500">
                  Only you ({campaign.ownerName}) administer this pool ·{' '}
                  {testerCount}/{maxUsers} users joined (min {minUsers})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate(`/campaign/${campaign.id}/admin`)}
                  className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Shield className="w-4 h-4" />
                  Review Logs &amp; Payouts
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/campaign/${campaign.id}/settings`)
                  }
                  className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  Settings
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-200">
              <div>
                <div className="text-xs text-slate-500">Team Users</div>
                <div className="font-mono-num text-lg font-bold text-slate-900">
                  {testerCount} / {maxUsers}
                </div>
                <div className="text-[11px] text-slate-500">
                  Min {minUsers} required
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Team Logs</div>
                <div className="font-mono-num text-lg font-bold text-slate-900">
                  {campaign.logs.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Bonus pot</div>
                <div className="font-mono-num text-lg font-bold text-slate-900">
                  {formatCurrency(summary.performancePot, campaign.currency)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Sharing Mode</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">
                  {sharingModeLabel}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <GoogleSheetSyncBar
                campaign={campaign}
                summary={summary}
                onCampaignUpdated={(updated) => setCampaign(updated)}
              />
            </div>
          </section>

          {/* Joined Users Roster Table */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-900" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Joined Users ({testerCount} / {maxUsers})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const unjoinedStaff = myStaff.filter(
                    (s) => !campaign.testers.some((t) => t.userId === s.uid),
                  );
                  const isFull = testerCount >= maxUsers;
                  return (
                    <>
                      {unjoinedStaff.length > 0 && !isFull && (
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            value={selectedStaffUid}
                            onChange={(e) => setSelectedStaffUid(e.target.value)}
                            aria-label="Select existing staff member"
                            className="min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-xs text-slate-800 max-w-[170px]"
                          >
                            <option value="">Add existing staff...</option>
                            {unjoinedStaff.map((s) => (
                              <option key={s.uid} value={s.uid}>
                                {s.name} ({s.email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selectedStaffUid || addingStaff}
                            onClick={() => void handleAddExistingStaff()}
                            className="min-h-[36px] px-3 py-1 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40 transition-colors"
                          >
                            {addingStaff ? 'Adding...' : 'Add'}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={isFull}
                        onClick={() => setShowStaffModal(true)}
                        className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        {isFull ? 'Team Full' : 'Create Staff Account'}
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/campaign/${campaign.id}/leaderboard`)
                  }
                  className="text-xs font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 cursor-pointer ml-1"
                >
                  Full Payout Standings
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {staffError && (
              <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-medium text-rose-700">
                {staffError}
              </div>
            )}

            {summary.standings.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No users have joined yet. Share your quick link{' '}
                <span className="font-mono-num font-semibold text-slate-900">
                  {getQuickLinkPath(campaign.inviteCode)}
                </span>{' '}
                to invite {minUsers} to {maxUsers} testers.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4 text-right">Days</th>
                      <th className="py-3 px-4 text-right">Approved cases</th>
                      <th className="py-3 px-4 text-right">Points</th>
                      <th className="py-3 px-4 text-right">Est. Split</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {summary.standings.map((st) => (
                      <tr key={st.tester.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono-num font-bold text-slate-600">
                          #{st.rank}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {st.tester.name}
                          </div>
                          {st.tester.email && (
                            <div className="text-xs text-slate-500">
                              {st.tester.email}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                          {st.daysLogged}/{summary.totalDays}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                          {st.casesCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                          {st.totalXp}
                          {st.pendingXp > 0 && (
                            <div className="font-mono-num text-[10px] font-semibold text-amber-700">
                              +{st.pendingXp} in review
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(st.roundedPayout, campaign.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ==================== USER (TESTER) CAMPAIGN WORKSPACE ==================== */
        <>
          <EarningsHero
            campaign={campaign}
            standing={myStanding}
            locked={summary.effectiveLocked}
            todayLogged={summary.todayLogged}
            onLog={() => onNavigate(`/campaign/${campaign.id}/log`)}
          />
          <ArchivedBanner campaign={campaign} />
          {/* The tester's own QAT sheet, any day (when cases are assigned). */}
          {myStanding && <MyQatSheet campaign={campaign} testerId={myStanding.tester.id} />}
          {/* Logs waiting for review: explains why points haven't moved yet. */}
          {myStanding &&
            (() => {
              const waiting = campaign.logs.filter(
                (l) => l.testerId === myStanding.tester.id && l.reviewStatus === 'pending',
              ).length;
              return waiting > 0 ? (
                <p className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <strong>{waiting}</strong> of your {waiting === 1 ? 'log is' : 'logs are'} waiting for your admin&apos;s
                  review. Points count once approved.
                </p>
              ) : null;
            })()}
          {/* Admin responses and review decisions on this tester's own submissions. */}
          {myStanding &&
            campaign.logs.some(
              (l) => l.testerId === myStanding.tester.id && hasFeedback(l),
            ) && (
              <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-amber-700" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Admin responses
                  </h2>
                </div>
                <ul className="space-y-2">
                  {campaign.logs
                    .filter((l) => l.testerId === myStanding.tester.id && hasFeedback(l))
                    .slice(0, responsesVisible)
                    .map((l) => (
                      <li
                        key={l.id}
                        className="bg-white border border-amber-200 rounded-xl p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="font-mono-num font-bold text-slate-900">
                            {l.testCaseId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              l.isDuplicate
                                ? 'bg-violet-100 text-violet-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {l.isDuplicate ? 'Duplicate' : 'Original'}
                          </span>
                          {l.reviewStatus && l.reviewStatus !== 'pending' && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                l.reviewStatus === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {l.reviewStatus === 'approved' ? 'Finalized' : 'Fix needed'}
                            </span>
                          )}
                          {l.severity === 'Improvement' && l.accepted && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              ✓ Accepted
                            </span>
                          )}
                        </div>
                        {l.reviewNote && l.reviewNote !== l.adminComment && (
                          <p className="text-slate-800 whitespace-pre-wrap break-words">
                            {l.reviewNote}
                            <span className="block text-[11px] text-slate-500 mt-0.5">— {l.reviewedBy || 'Admin'}</span>
                          </p>
                        )}
                        {l.reviewStatus === 'changes' && (
                          <p className="text-[11px] font-semibold text-sky-800">Reply below once fixed — it goes back to your admin.</p>
                        )}
                        {l.adminComment && (
                        <>
                        <p className="text-slate-800 whitespace-pre-wrap break-words">
                          {l.adminComment}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          — {l.adminCommentBy || 'Admin'}
                          {l.adminCommentAt
                            ? ` · ${new Date(l.adminCommentAt).toLocaleString()}`
                            : ''}
                        </p>
                        </>
                        )}
                        {l.testerReply && (
                          <p className="mt-2 text-xs text-slate-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5">
                            <strong>Your reply:</strong> {l.testerReply}
                            {l.testerReplyAt
                              ? ` · ${new Date(l.testerReplyAt).toLocaleString()}`
                              : ''}
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="text"
                            value={replyDrafts[l.id] ?? ''}
                            onChange={(e) =>
                              setReplyDrafts((d) => ({...d, [l.id]: e.target.value}))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleReply(l.id);
                            }}
                            placeholder={l.testerReply ? 'Edit your reply…' : 'Reply to admin…'}
                            maxLength={1000}
                            className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-sm"
                          />
                          <button
                            type="button"
                            disabled={replyBusyId === l.id || !(replyDrafts[l.id] || '').trim()}
                            onClick={() => void handleReply(l.id)}
                            className="shrink-0 min-h-[38px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-40"
                          >
                            {replyBusyId === l.id ? 'Sending…' : l.testerReply ? 'Update reply' : 'Reply'}
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
                {campaign.logs.filter(
                  (l) => l.testerId === myStanding.tester.id && hasFeedback(l),
                ).length > responsesVisible && (
                  <button
                    type="button"
                    onClick={() => setResponsesVisible((n) => n + 5)}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Show more responses
                  </button>
                )}
              </div>
            )}
          {/* Assignments + attached files first, so testers never miss them. */}
          <div className="mb-4 empty:hidden">
            <MyAssignmentCard
              campaign={campaign}
              testerId={campaign.testers.find((t) => t.userId === user?.uid)?.id}
              onCampaignUpdated={setCampaign}
              onLogTask={(task) => {
                rememberTaskForLog(campaign.id, task);
                onNavigate(`/campaign/${campaign.id}/log`);
              }}
            />
          </div>
          {/* Own submissions with edit (rewrite text; evidence locked). */}
          {myStanding &&
            campaign.logs.some((l) => l.testerId === myStanding.tester.id) && (
              <div className="mb-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5 spring-card">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Your submissions
                  </h2>
                  <span className="text-[11px] text-slate-500">
                    {myFilteredLogs.length} test case{myFilteredLogs.length === 1 ? '' : 's'} shown
                  </span>
                </div>
                <TestCaseFilterBar
                  search={subSearch}
                  onSearch={(v) => {
                    setSubSearch(v);
                    setSubmissionsVisible(10);
                  }}
                  result={subResult}
                  onResult={(v) => {
                    setSubResult(v);
                    setSubmissionsVisible(10);
                  }}
                  severity={subSeverity}
                  onSeverity={(v) => {
                    setSubSeverity(v);
                    setSubmissionsVisible(10);
                  }}
                  review={subReview}
                  onReview={(v) => {
                    setSubReview(v);
                    setSubmissionsVisible(10);
                  }}
                  onClear={() => {
                    setSubSearch('');
                    setSubResult('all');
                    setSubSeverity('all');
                    setSubReview('all');
                    setSubmissionsVisible(10);
                  }}
                  placeholder="Search your test cases by Test Case#, title, module…"
                />
                <ul className="divide-y divide-slate-100">
                  {myFilteredLogs.length === 0 && (
                    <li className="py-4 text-center text-sm text-slate-500">
                      No submissions match these filters.
                    </li>
                  )}
                  {myFilteredLogs
                    .slice(0, submissionsVisible)
                    .map((l) => (
                      <li key={l.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-xs font-bold text-slate-900">
                              {l.testCaseId}
                            </span>
                            <ResultPill result={l.testResult} />
                            <SeverityPill severity={l.severity} />
                            {l.isDuplicate && <DuplicatePill />}
                            {l.adminComment && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                Admin responded
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                            {l.testTitle || l.description}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {l.date} · +{l.xp} pts · v{l.version ?? 1}
                          </p>
                        </div>
                      </li>
                    ))}
                </ul>
                {myFilteredLogs.length > submissionsVisible && (
                  <button
                    type="button"
                    onClick={() => setSubmissionsVisible((n) => n + 10)}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Show more submissions
                  </button>
                )}
              </div>
            )}
          <div className="mb-4">
            <SideBySideBar
              campaignId={campaign.id}
              appUrl={campaign.appUrl}
              onOpenStudio={() => onNavigate(`/campaign/${campaign.id}/test`)}
            />
          </div>
          {campaign.appUrl && (
            <div className="mb-4">
              <AppPreviewCard url={campaign.appUrl} preview={campaign.appPreview} />
            </div>
          )}
          <div className="mb-6">
            <LiveCountdowns campaign={campaign} />
          </div>
          {campaign.testerInfo && (
            <details className="mb-6 rounded-2xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                Shared info from your admin
              </summary>
              <div className="mt-3">
                <TesterInfoCard info={campaign.testerInfo} />
              </div>
            </details>
          )}
          {/* Personal 4-Metric KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 spring-card">
              <div className="text-xs font-medium text-slate-500 mb-1">
                My Days Logged
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
                {myStanding?.daysLogged ?? 0}
                <span className="text-sm font-normal text-slate-500 ml-1">
                  / {summary.totalDays}
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 spring-card">
              <div className="text-xs font-medium text-slate-500 mb-1">
                My Score
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
                {myStanding?.totalXp ?? 0}
                <span className="text-sm font-normal text-slate-500 ml-1">
                  Pts
                </span>
              </div>
              {(myStanding?.pendingXp ?? 0) > 0 && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  +{myStanding!.pendingXp} pts in review
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 spring-card">
              <div className="text-xs font-medium text-slate-500 mb-1">
                {moneyHidden && !moneyLocked ? 'Daily pot (settled)' : 'From the daily pot'}
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
                {moneyUndecided
                  ? '—'
                  : moneyHidden
                    ? moneyLocked
                      ? fmtReveal(myStanding?.participationMoney ?? 0)
                      : fmtReveal(myStanding?.lockedParticipation ?? 0)
                    : fmtMoney(myStanding?.participationMoney ?? 0)}
              </div>
              {moneyUndecided && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Money not set yet — points decide it
                </div>
              )}
              {!moneyHidden && !moneyUndecided && (myStanding?.todayParticipation ?? 0) > 0 && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {fmtMoney(myStanding?.lockedParticipation ?? 0)} settled ·{' '}
                  {fmtMoney(myStanding?.todayParticipation ?? 0)} today
                </div>
              )}
              {moneyHidden && !moneyLocked && !moneyUndecided && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Settled days only · today is revealed when it closes
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 spring-card">
              <div className="text-xs font-medium text-slate-700 mb-1">
                {moneyUndecided
                  ? 'Points so far'
                  : moneyHidden
                    ? moneyLocked
                      ? 'Final payout'
                      : 'Settled so far'
                    : 'Payout so far'}
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
                {moneyUndecided
                  ? `${myStanding?.totalXp ?? 0} pts`
                  : moneyHidden
                    ? moneyLocked
                      ? fmtReveal(myStanding?.roundedPayout ?? 0)
                      : fmtReveal(myStanding?.lockedParticipation ?? 0)
                    : (() => {
                        const range = payoutRangeFor(myStanding, moneyLocked);
                        return range
                          ? `${fmtMoney(range.low)} – ${fmtMoney(range.high)}`
                          : fmtMoney(myStanding?.roundedPayout ?? 0);
                      })()}
              </div>
              {moneyUndecided && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Money not set yet — points decide it
                </div>
              )}
              {!moneyHidden &&
                !moneyLocked &&
                !moneyUndecided &&
                payoutRangeFor(myStanding, moneyLocked) && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Settled – current estimate from the pool
                  </div>
                )}
              {moneyHidden && !moneyLocked && !moneyUndecided && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Final payout revealed when the campaign ends
                </div>
              )}
            </div>
          </div>

          {/* Main Two-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start mb-8">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 spring-card">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      seed={user?.avatarSeed || myStanding?.tester.avatarSeed}
                      fallback={user?.uid || myStanding?.tester.id || 'tp'}
                      size={44}
                    />
                    <div className="min-w-0">
                      <div className="font-display text-lg font-bold text-slate-900 truncate">
                        {myStanding?.tester.name || user?.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                        <LevelIcon
                          name={levelName}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span>{levelName}</span>
                        {myStanding && (
                          <span>
                            · Rank #{myStanding.rank} of{' '}
                            {summary.standings.length} ({testerCount}/{maxUsers}{' '}
                            users)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-sm font-bold text-slate-900">
                      {myStanding?.totalXp ?? 0}
                      {myStanding?.levelInfo.next
                        ? ` / ${myStanding.levelInfo.next.minXp} Pts`
                        : ' Pts'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {myStanding?.levelInfo.isMax
                        ? 'Top tier reached'
                        : `${myStanding?.levelInfo.xpToNext ?? 100} Pts to ${myStanding?.levelInfo.next?.name ?? 'Scout'}`}
                    </div>
                  </div>
                </div>

                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round((myStanding?.levelInfo.progress ?? 0) * 100)}%`,
                    }}
                  />
                </div>

                {myStanding && (
                  <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                      {moneyUndecided ? (
                        <>Money not decided yet — your points decide it</>
                      ) : myStanding.isManualPayout ? (
                        <>
                          Manual payout ({sharingModeLabel})
                          {typeof myStanding.manualSharePercent === 'number'
                            ? ` · ${myStanding.manualSharePercent}% of pool`
                            : ''}
                          {moneyHidden && !moneyLocked
                            ? ' · revealed when the campaign ends'
                            : ''}
                        </>
                      ) : moneyHidden && !moneyLocked ? (
                        <>Final payout is revealed when the campaign ends</>
                      ) : (
                        <>
                          Daily pot{' '}
                          <strong className="font-mono-num text-slate-900">
                            {moneyHidden
                              ? fmtReveal(myStanding.participationMoney)
                              : fmtMoney(myStanding.participationMoney)}
                          </strong>{' '}
                          + Bonus{' '}
                          <strong className="font-mono-num text-slate-900">
                            {moneyHidden
                              ? fmtReveal(myStanding.performanceShare)
                              : fmtMoney(myStanding.performanceShare)}
                          </strong>{' '}
                          ({myStanding.qualifiesForPerformance
                            ? 'bonus targets reached'
                            : `bonus needs ${myStanding.ruleChecks
                                .filter((r) => !r.ok)
                                .map((r) => `${r.label.toLowerCase()} ${r.have}/${r.need}`)
                                .join(', ')}`})
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/campaign/${campaign.id}/leaderboard`)
                      }
                      className="font-semibold text-slate-900 hover:underline cursor-pointer"
                    >
                      View Payout Standings
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={summary.effectiveLocked}
                onClick={() => onNavigate(`/campaign/${campaign.id}/log`)}
                className="w-full min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white font-display text-base font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus className="w-5 h-5" />
                {summary.effectiveLocked
                  ? 'Campaign Locked'
                  : 'Log a test'}
              </button>
            </div>

            {/* Right Column: Goal Rings + Milestones */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 spring-card">
                <GoalRing
                  value={myStanding?.loggedToday ? 1 : 0}
                  max={1}
                  label="Daily Target"
                  sublabel={
                    myStanding?.loggedToday && !todayApproved
                      ? 'Today logged: waiting for your admin to approve it before it earns.'
                      : moneyUndecided
                      ? myStanding?.loggedToday
                        ? 'Today logged: points earned. Keep the streak going.'
                        : 'Log 1 test today to earn points and protect your streak.'
                      : myStanding?.loggedToday
                        ? `Today logged: you get ${dailyAllowanceText(campaign)}.`
                        : `Log 1 test today for ${dailyAllowanceText(campaign)}.`
                  }
                  color={myStanding?.loggedToday ? '#0F172A' : '#D97706'}
                />

                <div className="h-px bg-slate-200" />

                <GoalRing
                  value={myStanding?.daysLogged ?? 0}
                  max={summary.totalDays}
                  label="Days logged"
                  sublabel={
                    (myStanding?.daysLogged ?? 0) >= summary.totalDays
                      ? `Every day logged: +${campaign.streakBonus} bonus points.`
                      : moneyUndecided
                        ? `Log ${campaign.minDaysToQualify} days and reach the other bonus targets — your points decide your share when the money is set.`
                        : moneyHidden
                          ? `Log ${campaign.minDaysToQualify} days and reach the other bonus targets to share the bonus pot.`
                          : `Log ${campaign.minDaysToQualify} days and reach the other bonus targets to share the ${formatCurrency(summary.performancePot, campaign.currency)} bonus pot.`
                  }
                  color="#334155"
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Milestones
                  </h2>
                  <span className="font-mono-num text-xs text-slate-500">
                    {myStanding?.badges.length ?? 0}/{BADGE_DEFINITIONS.length}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {BADGE_DEFINITIONS.map((b) => {
                    const earned = myStanding?.badges.includes(b.id) ?? false;
                    return (
                      <div
                        key={b.id}
                        title={`${b.name}: ${b.description}`}
                        className={`flex flex-col items-center text-center p-2 rounded-xl border ${
                          earned
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <BadgeIcon id={b.id} className="w-4 h-4 mb-1" />
                        <span
                          className={`text-[10px] font-medium leading-tight ${
                            earned ? 'text-white' : 'text-slate-500'
                          }`}
                        >
                          {b.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {myFixedCount > 0 && (
                  <p className="mt-3 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-xs font-semibold text-violet-900">
                    {myFixedCount} {myFixedCount === 1 ? 'issue you found has' : 'issues you found have'} been fixed. Your testing made the product better.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* My Logs Grouped By Day */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                My Submitted Test Cases
              </h2>
              <span className="font-mono-num text-xs text-slate-500">
                {mySentCount} sent · {myStanding?.casesCount ?? 0} approved
              </span>
            </div>

            {logsByDay.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <p className="text-sm text-slate-600 mb-4">
                  No test logs submitted in this campaign yet.
                </p>
                <button
                  type="button"
                  disabled={summary.effectiveLocked}
                  onClick={() => onNavigate(`/campaign/${campaign.id}/log`)}
                  className="min-h-[40px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50"
                >
                  Log First Test Case
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {logsByDay.map((group) => (
                  <div key={group.dayNumber}>
                    <div className="text-xs font-semibold text-slate-500 mb-2">
                      Day {group.dayNumber} · {group.date} · {group.logs.length}{' '}
                      {group.logs.length === 1 ? 'case' : 'cases'}
                    </div>
                    <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
                      {group.logs.map((log) => (
                        <div
                          key={log.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900">
                              <span className="font-mono-num">
                                {log.testCaseId}
                              </span>
                              {log.testTitle && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-slate-900">
                                    {log.testTitle}
                                  </span>
                                </>
                              )}
                              {log.moduleName && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-xs font-medium text-slate-500">
                                    {log.moduleName}
                                  </span>
                                </>
                              )}
                              <span className="text-slate-300">·</span>
                              <SeverityPill severity={log.severity} />
                              <ResultPill result={log.testResult} />
                              {log.isDuplicate && <DuplicatePill />}
                              <span className="text-slate-300">·</span>
                              <span className="font-mono-num text-[11px] text-slate-500">
                                v{log.version ?? 1}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">
                              {log.description}
                            </p>
                            {log.screenshotUrl &&
                              !log.screenshotUrl.startsWith('data:image/') && (
                                <a
                                  href={log.screenshotUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:underline"
                                >
                                  Drive Proof
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                          </div>

                          <div className="shrink-0 text-left sm:text-right">
                            {log.reviewStatus === 'rejected' || log.reviewStatus === 'changes' ? (
                              <div className="text-xs font-bold text-sky-700">
                                Fix needed
                                <span className="font-mono-num font-semibold text-slate-500"> · +{log.xp} Pts</span>
                              </div>
                            ) : log.reviewStatus === 'pending' ? (
                              <div className="text-xs font-bold text-amber-700">
                                In review
                                <span className="font-mono-num font-semibold text-slate-500"> · +{log.xp} Pts</span>
                              </div>
                            ) : (
                              <div className="font-mono-num text-sm font-bold text-slate-900">
                                +{log.xp} Pts
                              </div>
                            )}
                            <div className="font-mono-num text-[11px] text-slate-500">
                              {new Date(log.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {showStaffModal && (
        <StaffAccountModal
          fixedCampaign={campaign}
          onClose={() => setShowStaffModal(false)}
          onCreated={({staff, campaign: updatedCamp}) => {
            setMyStaff((prev) => [staff, ...prev]);
            if (updatedCamp) {
              setCampaign(updatedCamp);
            }
          }}
        />
      )}

      {celebrations.length > 0 && <CelebrationPopup items={celebrations} onClose={() => setCelebrations([])} />}

      {showShareModal && (
        <QuickLinkModal
          campaign={campaign}
          title="Share Quick Link"
          onClose={() => setShowShareModal(false)}
          onOpenCampaign={() => setShowShareModal(false)}
          onOpenSettings={
            isAdmin
              ? (id) => {
                  setShowShareModal(false);
                  onNavigate(`/campaign/${id}/settings`);
                }
              : undefined
          }
        />
      )}
    </AppShell>
  );
}

/** A log the tester should hear about: an admin response, or a reject / send-back. */
function hasFeedback(l: TestLog): boolean {
  return Boolean(l.adminComment || l.reviewNote || l.reviewStatus === 'rejected' || l.reviewStatus === 'changes');
}
