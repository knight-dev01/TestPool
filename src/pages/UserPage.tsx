import {WhatsAppContactCard} from '../components/WhatsAppContactCard.tsx';
import {Avatar, randomAvatarSeed} from '../components/Avatar.tsx';
import {WaitingArt} from '../components/Illustrations.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {
  ArrowRight,
  Building2,
  ExternalLink,
  LogOut,
  Plus,
  Settings,
  ShieldAlert,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  Shuffle,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {GettingStarted} from '../components/GettingStarted.tsx';
import {ResultPill, SeverityPill} from '../components/Indicators.tsx';
import {useToast} from '../components/Toasts.tsx';
import {readChoice, readParam, setParams} from '../lib/urlState.ts';
import {
  TestCaseFilterBar,
  type ResultFilter,
  type SeverityFilter,
} from '../components/TestCaseFilterBar.tsx';
import {
  deleteAccountApi,
  fetchCampaigns,
  fetchSuperAdminOverview,
  superAdminDeleteCampaign,
} from '../lib/api.ts';
import {signOutAccount, updateProfile, useAuth} from '../lib/auth.ts';
import {
  calculateCampaignSummary,
  formatCurrency,
  getInitials,
  isMoneyUndecided,
} from '../lib/calculate.ts';
import {getQuickLinkPath, parseJoinInput} from '../lib/quickLink.ts';
import {getCachedCampaigns} from '../lib/storage.ts';
import {useLiveRefresh} from '../lib/useLiveRefresh.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type AuthUser,
  type Campaign,
  type CurrencySymbol,
  type TestLog,
} from '../types/testpool.ts';
import {useMoneyHidden} from '../lib/money.ts';

interface UserPageProps {
  onNavigate: (path: string) => void;
}

export function UserPage({onNavigate}: UserPageProps) {
  const {user} = useAuth();
  const {success: toast} = useToast();
  const moneyHidden = useMoneyHidden();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [recentVisible, setRecentVisible] = useState(25);
  // Filters for my submitted test cases across campaigns.
  const [histSearch, setHistSearch] = useState(() => readParam('histq') ?? '');
  const [histResult, setHistResult] = useState<ResultFilter>(() =>
    readChoice('histresult', ['all', 'Pass', 'Fail'] as const, 'all'),
  );
  const [histSeverity, setHistSeverity] = useState<SeverityFilter>(() =>
    readChoice('histseverity', ['all', 'Critical', 'Major', 'Minor', 'Improvement', 'None'] as const, 'all'),
  );
  const [histCampaign, setHistCampaign] = useState(() => readParam('histcampaign') ?? 'all');
  useEffect(() => {
    setParams({
      histq: histSearch.trim() || null,
      histresult: histResult === 'all' ? null : histResult,
      histseverity: histSeverity === 'all' ? null : histSeverity,
      histcampaign: histCampaign === 'all' ? null : histCampaign,
    });
  }, [histSearch, histResult, histSeverity, histCampaign]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');

  // Profile & Delete account state
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [newName, setNewName] = useState(() => user?.name || '');
  const [newCompanyName, setNewCompanyName] = useState(
    () => user?.companyName || '',
  );
  const [newWhatsapp, setNewWhatsapp] = useState(() => user?.whatsapp || '');
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [error, setError] = useState('');

  // Super admin state
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const [superAdminData, setSuperAdminData] = useState<{
    users: AuthUser[];
    campaigns: Campaign[];
  } | null>(null);
  const [loadingSuperAdmin, setLoadingSuperAdmin] = useState(false);

  // Live totals across campaigns.
  useLiveRefresh(() => fetchCampaigns().then(setCampaigns), !loading);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const list = await fetchCampaigns();
        if (active) setCampaigns(list);
      } catch {
        const cached = Object.values(getCachedCampaigns());
        if (active) setCampaigns(cached);
      } finally {
        if (active) setLoading(false);
      }

      if (user?.isSuperAdmin) {
        setLoadingSuperAdmin(true);
        fetchSuperAdminOverview()
          .then((data) => {
            if (active) setSuperAdminData(data);
          })
          .catch(() => {})
          .finally(() => {
            if (active) setLoadingSuperAdmin(false);
          });
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user?.email]);

  const [shufflingAvatar, setShufflingAvatar] = useState(false);
  async function shuffleAvatar() {
    setShufflingAvatar(true);
    try {
      await updateProfile({avatarSeed: randomAvatarSeed()});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change avatar');
    } finally {
      setShufflingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setUpdating(true);
    setError('');
    setProfileMsg('');
    try {
      await updateProfile({
        name: newName.trim(),
        companyName: newCompanyName.trim() || undefined,
        ...(user?.accountRole === 'admin' ? {whatsapp: newWhatsapp.trim()} : {}),
      });
      setProfileMsg('Profile updated successfully.');
      toast('Profile saved');
      window.setTimeout(() => {
        setProfileMsg('');
        setShowSettingsModal(false);
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setUpdating(false);
    }
  }

  async function handleDeleteAccountConfirm() {
    setDeleting(true);
    setError('');
    try {
      await deleteAccountApi();
      await signOutAccount();
      onNavigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete account');
      setDeleting(false);
    }
  }

  const joinedCampaigns = useMemo(() => {
    if (!user) return [];
    return campaigns.filter((c) =>
      c.testers.some((t) => t.userId === user.uid),
    );
  }, [campaigns, user]);

  const enrichedEntries = useMemo(() => {
    if (!user) return [];
    return joinedCampaigns.map((camp) => {
      const summary = calculateCampaignSummary(camp);
      const standing = summary.standings.find(
        (s) => s.tester.userId === user.uid,
      );
      const testerCount = camp.testers.filter((t) => t.role !== 'admin').length;
      const minUsers = camp.minUsers ?? MIN_CAMPAIGN_USERS;
      const maxUsers = camp.maxUsers ?? MAX_CAMPAIGN_USERS;
      return {
        campaign: camp,
        summary,
        standing,
        testerCount,
        minUsers,
        maxUsers,
      };
    });
  }, [joinedCampaigns, user]);

  const myRecentLogs = useMemo(() => {
    if (!user) return [] as Array<{campaign: Campaign; log: TestLog}>;
    const rows: Array<{campaign: Campaign; log: TestLog}> = [];
    // Every log sent, in any review state (standings only hold approved ones).
    for (const entry of enrichedEntries) {
      const testerId = entry.standing?.tester.id;
      if (!testerId) continue;
      for (const log of entry.campaign.logs) {
        if (log.testerId === testerId) rows.push({campaign: entry.campaign, log});
      }
    }
    rows.sort((a, b) => b.log.createdAt.localeCompare(a.log.createdAt));
    return rows;
  }, [enrichedEntries, user]);

  const filteredRecentLogs = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return myRecentLogs.filter(
      ({campaign, log}) =>
        (histCampaign === 'all' || campaign.id === histCampaign) &&
        (histResult === 'all' || log.testResult === histResult) &&
        (histSeverity === 'all' || log.severity === histSeverity) &&
        (!q ||
          log.testCaseId.toLowerCase().includes(q) ||
          (log.testTitle || '').toLowerCase().includes(q) ||
          (log.moduleName || '').toLowerCase().includes(q) ||
          campaign.name.toLowerCase().includes(q) ||
          log.description.toLowerCase().includes(q) ||
          log.severity.toLowerCase().includes(q)),
    );
  }, [myRecentLogs, histSearch, histResult, histSeverity, histCampaign]);

  const totals = useMemo(() => {
    let xp = 0;
    let pendingXp = 0;
    let cases = 0;
    const payoutByCurrency = new Map<string, number>();
    let anyUndecided = false;
    for (const entry of enrichedEntries) {
      if (entry.standing) {
        xp += entry.standing.totalXp;
        pendingXp += entry.standing.pendingXp;
        cases += entry.standing.casesCount;
        if (isMoneyUndecided(entry.campaign) && !entry.campaign.isLocked) {
          anyUndecided = true;
          continue;
        }
        const curr = entry.campaign.currency;
        payoutByCurrency.set(
          curr,
          (payoutByCurrency.get(curr) ?? 0) + entry.standing.roundedPayout,
        );
      }
    }
    const payoutSummary =
      payoutByCurrency.size === 0
        ? anyUndecided
          ? 'Not set yet'
          : '0'
        : Array.from(payoutByCurrency.entries())
            .map(([curr, amt]) => formatCurrency(amt, curr as CurrencySymbol))
            .join(' + ');
    return {xp, pendingXp, cases, payoutSummary};
  }, [enrichedEntries, moneyHidden]);

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseJoinInput(joinCode);
    if (!parsed) {
      setJoinError('Paste a quick link or enter an invite code');
      return;
    }
    setJoinError('');
    if (parsed.type === 'campaign') {
      onNavigate(`/campaign/${encodeURIComponent(parsed.campaignId)}`);
    } else {
      onNavigate(getQuickLinkPath(parsed.code));
    }
  }

  return (
    <AppShell activeTab="user" onNavigate={onNavigate}>
      {user?.accountRole === 'user' && (
        <div className="mb-4 space-y-4">
          <WhatsAppContactCard />
        </div>
      )}
      {!loading && user?.accountRole === 'user' && (
        <GettingStarted
          storageKey={`testpool:onboarding-dismissed:${user.uid}`}
          title={`Welcome, ${user.name.split(' ')[0] || 'there'}!`}
          subtitle="Two steps and you're in the running for this pool."
          steps={[
            {
              id: 'join',
              title: "Join your team's campaign",
              description:
                'Paste the invite link or code your admin sent you into the box below.',
              done: joinedCampaigns.length > 0,
              action: {
                label: 'Enter invite',
                onClick: () => {
                  const input = document.getElementById('user-join-code');
                  input?.scrollIntoView({behavior: 'smooth', block: 'center'});
                  input?.focus({preventScroll: true});
                },
              },
            },
            {
              id: 'rules',
              title: 'Read how scoring works',
              description:
                'See how points, streaks and the payout split are calculated before you start.',
              done: false,
              optional: true,
              action: joinedCampaigns[0]
                ? {
                    label: 'View rules',
                    onClick: () =>
                      onNavigate(
                        `/campaign/${encodeURIComponent(joinedCampaigns[0].id)}/rules`,
                      ),
                  }
                : undefined,
            },
            {
              id: 'log',
              title: 'Log your first test case',
              description:
                'Record what you tested, the result and a Drive link to your evidence. Log daily to build a streak.',
              done: myRecentLogs.length > 0,
              action: joinedCampaigns[0]
                ? {
                    label: 'Log a test',
                    onClick: () =>
                      onNavigate(
                        `/campaign/${encodeURIComponent(joinedCampaigns[0].id)}/log`,
                      ),
                  }
                : undefined,
            },
          ]}
        />
      )}
      {/* Personal Profile & Stats Header */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 mb-6 spring-enter spring-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-5 border-b border-slate-200">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <Avatar
                seed={user?.avatarSeed}
                fallback={user?.uid || 'tp'}
                size={64}
                className="spring-enter"
              />
              <button
                type="button"
                disabled={shufflingAvatar}
                onClick={() => void shuffleAvatar()}
                title="Shuffle my avatar"
                aria-label="Shuffle my avatar"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                <Shuffle className={`w-3.5 h-3.5 ${shufflingAvatar ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 truncate">
                {user?.name || 'Tester Workspace'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 truncate">
                {user?.email} · {user?.accountRole === 'admin' ? 'Admin' : 'Participant'}
                {user?.companyName ? ` (${user.companyName})` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNewName(user?.name || '');
                setNewCompanyName(user?.companyName || '');
                setNewWhatsapp(user?.whatsapp || '');
                setShowSettingsModal(true);
              }}
              className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn"
            >
              <Settings className="w-4 h-4" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="mb-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
          <Building2 className="w-4 h-4 text-slate-900 shrink-0 mt-0.5" />
          <div>
            {user?.companyName ? (
              <>
                <span className="font-semibold text-slate-900">
                  Company: {user.companyName}
                </span>{' '}
                — You can only participate within {user.companyName}. Real money
                splits are paid offline by your team leader outside TestPool.
              </>
            ) : (
              <>
                Join your team&apos;s invite link below. Your account will bind
                to that company so you only participate within your team. Real
                money is settled offline outside TestPool.
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500 mb-0.5">Joined Campaigns</div>
            <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
              {enrichedEntries.length}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500 mb-0.5">My Cases Logged</div>
            <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
              {myRecentLogs.filter((r) => r.log.reviewStatus !== 'rejected').length}
            </div>
            {myRecentLogs.some((r) => r.log.reviewStatus === 'pending' || r.log.reviewStatus === 'changes') && (
              <div className="text-[11px] text-slate-500">{totals.cases} approved</div>
            )}
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500 mb-0.5">My Total Score</div>
            <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
              {totals.xp}
              <span className="text-xs font-normal text-slate-500 ml-1">Pts</span>
            </div>
            {totals.pendingXp > 0 && (
              <div className="text-[11px] font-semibold text-amber-700">
                +{totals.pendingXp} pts pending review
              </div>
            )}
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500 mb-0.5">
              Payouts so far
            </div>
            <div className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900">
              {totals.payoutSummary}
            </div>
          </div>
        </div>

        {/* Join an Admin's Campaign */}
        <form onSubmit={handleJoinSubmit} className="space-y-2">
          <label
            htmlFor="user-join-code"
            className="block text-xs font-semibold text-slate-700"
          >
            Join an Admin&apos;s Campaign via Quick Link or Code
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="user-join-code"
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste quick link or invite code (e.g. abc-defg-hij)"
              className="flex-1 min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl font-mono-num text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <UserCheck className="w-4 h-4" />
              Join Campaign
            </button>
          </div>
          {joinError && (
            <p className="text-xs font-medium text-rose-600">{joinError}</p>
          )}
        </form>
      </section>

      {/* My Joined Campaigns */}
      <section className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              My Joined Campaigns
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Each campaign holds 5 to 15 testers invited by its Admin
            </p>
          </div>
        </div>

        {loading ? (
          <CuteLoader label="Loading your campaigns…" />
        ) : enrichedEntries.length === 0 ? (
<div className="bg-white border border-slate-200 rounded-3xl p-8 flex flex-col items-center text-center gap-3">
            <WaitingArt className="w-48 h-auto" />
            <p className="text-sm text-slate-600">
              You haven&apos;t joined any testing campaigns yet. Paste a quick
              link or invite code from your campaign admin above.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {enrichedEntries.map(
              ({
                campaign: camp,
                summary,
                standing,
                testerCount,
                minUsers,
                maxUsers,
              }) => (
                <div
                  key={camp.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 spring-card"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-1.5">
                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-900">
                          {camp.name}
                        </h3>
                        <div className="text-xs text-slate-500">
                          {camp.companyName || camp.ownerName} · Admin:{' '}
                          {camp.ownerName} · {camp.startDate} to {camp.endDate}
                        </div>
                      </div>
                      <span className="font-mono-num text-base font-bold text-slate-900 shrink-0">
                        {isMoneyUndecided(camp) && !camp.isLocked
                          ? 'Not set yet'
                          : formatCurrency(camp.totalPool, camp.currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 mt-3">
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        {testerCount}/{maxUsers} users (min {minUsers})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-semibold text-slate-900">
                        Rank #{standing?.rank ?? '-'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-semibold text-slate-900">
                        {standing?.totalXp ?? 0} Pts
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-bold text-slate-900">
                        {isMoneyUndecided(camp) && !camp.isLocked ? (
                          'Money not set yet'
                        ) : (
                          <>
                            Est.{' '}
                            {formatCurrency(
                              standing?.roundedPayout ?? 0,
                              camp.currency,
                            )}
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/campaign/${camp.id}`)}
                      className="min-h-[40px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Open My Workspace
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={summary.effectiveLocked}
                      onClick={() => onNavigate(`/campaign/${camp.id}/log`)}
                      className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      Log Test
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/campaign/${camp.id}/leaderboard`)
                      }
                      className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Trophy className="w-4 h-4 text-slate-600" />
                      Payouts
                    </button>
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </section>

      {/* Personal Test Case History Across Campaigns */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-bold text-slate-900">
            My Submitted Test Cases
          </h2>
          <span className="font-mono-num text-xs text-slate-500">
            {filteredRecentLogs.length === myRecentLogs.length
              ? `${myRecentLogs.length} total`
              : `${filteredRecentLogs.length} of ${myRecentLogs.length}`}
          </span>
        </div>

        {myRecentLogs.length > 0 && (
          <div className="mb-3">
            <TestCaseFilterBar
              search={histSearch}
              onSearch={(v) => {
                setHistSearch(v);
                setRecentVisible(25);
              }}
              result={histResult}
              onResult={(v) => {
                setHistResult(v);
                setRecentVisible(25);
              }}
              severity={histSeverity}
              onSeverity={(v) => {
                setHistSeverity(v);
                setRecentVisible(25);
              }}
              campaigns={enrichedEntries.map((e) => ({id: e.campaign.id, name: e.campaign.name}))}
              campaignId={histCampaign}
              onCampaign={(v) => {
                setHistCampaign(v);
                setRecentVisible(25);
              }}
              onClear={() => {
                setHistSearch('');
                setHistResult('all');
                setHistSeverity('all');
                setHistCampaign('all');
                setRecentVisible(25);
              }}
              placeholder="Search your test cases by Test Case#, title, module, campaign…"
            />
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {myRecentLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No test cases submitted yet. Join a campaign and log your first
              test case.
            </div>
          ) : filteredRecentLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No test cases match these filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-3 px-4">Campaign</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Test Case#</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-4">Result</th>
                    <th className="py-3 px-4">Drive Proof</th>
                    <th className="py-3 px-4 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredRecentLogs.slice(0, recentVisible).map(({campaign, log}) => (
                    <tr
                      key={log.id}
                      onClick={() => onNavigate(`/campaign/${campaign.id}`)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {campaign.name}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                        {log.date}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs font-bold text-slate-900 whitespace-nowrap">
                        {log.testCaseId}{' '}
                        <span className="font-normal text-slate-400">
                          v{log.version ?? 1}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-sm truncate">
                        {log.testTitle ? `${log.testTitle} — ` : ''}
                        {log.description}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className="inline-flex gap-1">
                          <ResultPill result={log.testResult} />
                          <SeverityPill severity={log.severity} />
                        </span>
                      </td>
                      <td
                        className="py-3 px-4 text-xs whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {log.screenshotUrl &&
                        !log.screenshotUrl.startsWith('data:image/') ? (
                          <a
                            href={log.screenshotUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-slate-800 hover:underline"
                          >
                            Drive
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                        {log.reviewStatus === 'rejected' || log.reviewStatus === 'changes' ? (
                          <span className="font-sans text-xs text-sky-700">
                            Fix needed{' '}
                            <span className="font-mono-num text-slate-500">+{log.xp}</span>
                          </span>
                        ) : log.reviewStatus === 'pending' ? (
                          <span className="font-sans text-xs text-amber-700">
                            In review{' '}
                            <span className="font-mono-num text-slate-500">+{log.xp}</span>
                          </span>
                        ) : (
                          `+${log.xp}`
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {filteredRecentLogs.length > recentVisible && (
            <button
              type="button"
              onClick={() => setRecentVisible((n) => n + 25)}
              className="mt-3 min-h-[38px] px-4 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              Show more ({filteredRecentLogs.length - recentVisible} more)
            </button>
          )}
        </div>
      </section>

      {/* Super Admin Panel (visible to SUPER_ADMIN_EMAILS only) */}
      {isSuperAdmin && (
        <details className="mt-10 pt-8 border-t border-slate-200">
          <summary className="flex items-center justify-between mb-4 cursor-pointer list-none">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-600" />
                Super Admin Console
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Platform-wide oversight for internal software testings &amp; user management
              </p>
            </div>
          </summary>

          {loadingSuperAdmin ? (
            <div className="p-8 text-center text-sm text-slate-500 bg-white border border-slate-200 rounded-2xl">
              Loading platform overview...
            </div>
          ) : !superAdminData ? (
            <div className="p-8 text-center text-sm text-rose-600 bg-white border border-slate-200 rounded-2xl">
              Failed to load super admin overview.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                  All Platform Users ({superAdminData.users.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {superAdminData.users.map((u) => (
                    <div
                      key={u.uid}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {u.name} ({u.email})
                        </div>
                        <div className="text-slate-500">
                          Role: {u.accountRole} {u.companyName ? `· Company: ${u.companyName}` : ''}
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        {u.uid}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="font-display text-base font-bold text-slate-900 mb-3">
                  All Testing Campaigns ({superAdminData.campaigns.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {superAdminData.campaigns.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {c.name}
                        </div>
                        <div className="text-slate-500">
                          {c.companyName || c.ownerName} · Pool:{' '}
                          {isMoneyUndecided(c) && !c.isLocked
                            ? 'Pool: Not set yet'
                            : `Pool: ${formatCurrency(c.totalPool, c.currency)}`}{' '}
                          · /{c.inviteCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Delete campaign ${c.name}?`)) {
                            superAdminDeleteCampaign(c.id)
                              .then(() => {
                                setSuperAdminData((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        campaigns: prev.campaigns.filter(
                                          (x) => x.id !== c.id,
                                        ),
                                      }
                                    : null,
                                );
                              })
                              .catch((err) => alert(err.message));
                          }
                        }}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete campaign"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </details>
      )}

      {/* Settings Modal (Update Profile & Company Name for internal testings) */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl spring-modal">
            <h2 className="font-display text-lg font-bold text-slate-900 mb-1">
              Account Settings &amp; Company Name
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Update your personal name and company name for internal testing tracking.
            </p>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900"
                />
              </div>

              {user?.accountRole === 'admin' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Company / Team Name (Internal Testings)
                  </label>
                  <input
                    type="text"
                    required
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    placeholder="e.g. Acme Internal QA"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900"
                  />
                </div>
              )}

              {user?.accountRole === 'admin' && (
                <div>
                  <label htmlFor="admin-whatsapp" className="block text-xs font-semibold text-slate-600 mb-1">
                    WhatsApp number (optional)
                  </label>
                  <input
                    id="admin-whatsapp"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={newWhatsapp}
                    onChange={(e) => setNewWhatsapp(e.target.value)}
                    placeholder="+234 803 123 4567"
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Your team gets a “Chat on WhatsApp” button to follow up with you. Include the country code. Leave empty to hide it.
                  </p>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600" role="alert">
                  {error}
                </p>
              )}
              {profileMsg && (
                <p className="text-xs font-semibold text-emerald-700">
                  {profileMsg}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowDeleteModal(true);
                  }}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Delete Account...
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSettingsModal(false)}
                    className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updating}
                    className="min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {updating ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl spring-modal">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-3">
              <Trash2 className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 mb-1">
              Delete Your Account?
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mb-5 leading-relaxed">
              This can't be undone. Your account and campaigns will be deleted.
            </p>

            {error && (
              <p className="text-xs font-medium text-rose-600 mb-4" role="alert">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteAccountConfirm()}
                className="min-h-[40px] px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting Account...' : 'Yes, Delete My Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

