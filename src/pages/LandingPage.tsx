import {TeamPoolArt, WaitingArt} from '../components/Illustrations.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {DeleteCampaignModal} from '../components/DeleteCampaignModal.tsx';
import {GettingStarted} from '../components/GettingStarted.tsx';
import {CompanyAdminsCard} from '../components/CompanyAdminsCard.tsx';
import {CompanyWhatsAppCard} from '../components/CompanyWhatsAppCard.tsx';
import {AdminBoardsPanel} from '../components/work/TeamWorkHomeCards.tsx';
import {CompanyDriveCard} from '../components/CompanyDriveCard.tsx';
import {GoogleConnectControl} from '../components/GoogleSignInButton.tsx';
import {QuickLinkModal} from '../components/QuickLinkModal.tsx';
import {StaffAccountModal} from '../components/StaffAccountModal.tsx';
import {StaffImportModal} from '../components/StaffImportModal.tsx';
import {
  addStaffToCampaignApi,
  deleteCampaignApi,
  fetchCampaigns,
  fetchMyStaffApi,
  deleteStaffAccountApi,
  saveCampaignApi,
} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  addDaysToDateStr,
  formatCurrency,
  getCampaignTotalDays,
  getLocalDateString,
  isMoneyUndecided,
  isCampaignArchived,
  campaignDeleteDate,
} from '../lib/calculate.ts';
import {
  type DriveFileItem,
  getGoogleAccessToken,
  listTestPoolSpreadsheets,
} from '../lib/googleWorkspace.ts';
import {
  getQuickLinkPath,
  getQuickLinkUrl,
  parseJoinInput,
} from '../lib/quickLink.ts';
import {
  DEFAULT_POINTS_CONFIG,
  DEFAULT_VISIBLE_FIELDS,
  generateId,
  generateInviteCode,
} from '../lib/seed.ts';
import {getCachedCampaigns} from '../lib/storage.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type AuthUser,
  type Campaign,
} from '../types/testpool.ts';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

export function LandingPage({onNavigate}: LandingPageProps) {
  const {user} = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [staffList, setStaffList] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [googleConnected, setGoogleConnected] = useState(() =>
    Boolean(getGoogleAccessToken()),
  );
  const [companyDriveConnected, setCompanyDriveConnected] = useState(false);
  const handleDriveStatus = useCallback(
    (st: {connected: boolean}) => setCompanyDriveConnected(st.connected),
    [],
  );
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  const [creatingQuick, setCreatingQuick] = useState(false);
  const [quickModalCampaign, setQuickModalCampaign] = useState<Campaign | null>(
    null,
  );
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [assignCampaignByStaff, setAssignCampaignByStaff] = useState<
    Record<string, string>
  >({});
  const [assigningStaffUid, setAssigningStaffUid] = useState<string | null>(
    null,
  );
  const [staffFeedback, setStaffFeedback] = useState('');
  // Two-tap remove: first tap arms the row, second deletes.
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  async function handleRemoveStaff(member: AuthUser) {
    if (confirmRemoveUid !== member.uid) {
      setConfirmRemoveUid(member.uid);
      return;
    }
    setRemovingUid(member.uid);
    try {
      const r = await deleteStaffAccountApi(member.uid);
      setStaffList((prev) => prev.filter((m) => m.uid !== member.uid));
      setCampaigns((prev) =>
        prev.map((c) =>
          c.testers.some((t) => t.userId === member.uid)
            ? {
                ...c,
                testers: c.testers.filter((t) => t.userId !== member.uid),
              }
            : c,
        ),
      );
      setStaffFeedback(
        `Removed ${member.name}${r.campaigns ? ` from ${r.campaigns} campaign${r.campaigns === 1 ? '' : 's'}` : ''}${r.logsRemoved ? ` and ${r.logsRemoved} log${r.logsRemoved === 1 ? '' : 's'}` : ''}.`,
      );
      window.setTimeout(() => setStaffFeedback(''), 4000);
    } catch (err) {
      setStaffFeedback(err instanceof Error ? err.message : 'Could not remove account');
    } finally {
      setRemovingUid(null);
      setConfirmRemoveUid(null);
    }
  }
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Campaigns or Team Work boards (?view=work opens the Team Work tab).
  const [homeView, setHomeView] = useState<'campaigns' | 'work'>(() =>
    new URLSearchParams(window.location.search).get('view') === 'work' ? 'work' : 'campaigns',
  );
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleteLeftovers, setDeleteLeftovers] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [list, staff] = await Promise.all([
          fetchCampaigns(),
          user?.accountRole === 'admin'
            ? fetchMyStaffApi().catch(() => [])
            : Promise.resolve([]),
        ]);
        if (active) {
          setCampaigns(list);
          setStaffList(staff);
        }
      } catch {
        const cached = Object.values(getCachedCampaigns());
        if (active) setCampaigns(cached);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user?.accountRole]);

  useEffect(() => {
    if (!googleConnected) {
      setDriveFiles([]);
      return;
    }
    let active = true;
    setLoadingDrive(true);
    listTestPoolSpreadsheets()
      .then((files) => {
        if (active) setDriveFiles(files);
      })
      .catch(() => {
        if (active) setDriveFiles([]);
      })
      .finally(() => {
        if (active) setLoadingDrive(false);
      });
    return () => {
      active = false;
    };
  }, [googleConnected]);

  const myOwnedCampaigns = useMemo(
    () => campaigns.filter((c) => c.canManage ?? c.ownerId === user?.uid),
    [campaigns, user?.uid],
  );

  const firstOwnedCampaign = myOwnedCampaigns[0] ?? null;
  const activeOwnedCampaigns = useMemo(() => myOwnedCampaigns.filter((c) => !isCampaignArchived(c)), [myOwnedCampaigns]);
  const archivedOwnedCampaigns = useMemo(() => myOwnedCampaigns.filter((c) => isCampaignArchived(c)), [myOwnedCampaigns]);
  const hasInvitedTesters = myOwnedCampaigns.some((c) =>
    c.testers.some((t) => t.role !== 'admin'),
  );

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

  async function handleInstantQuickLink() {
    setCreatingQuick(true);
    setJoinError('');
    try {
      const today = getLocalDateString();
      const endDate = addDaysToDateStr(today, 6);
      const id = generateId('camp');
      const inviteCode = generateInviteCode();
      const ownerName = user?.name?.trim() || 'Campaign Admin';
      const formattedDay = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });

      const res = await saveCampaignApi(id, {
        name: `Quick Sprint · ${formattedDay}`,
        companyName: user?.companyName || ownerName,
        ownerName,
        minUsers: MIN_CAMPAIGN_USERS,
        maxUsers: MAX_CAMPAIGN_USERS,
        inviteCode,
        startDate: today,
        endDate,
        totalPool: 0,
        moneyUndecided: true,
        currency: '₦',
        dailyRate: 0,
        maxParticipation: 0,
        streakBonus: 50,
        minDaysToQualify: 7,
        minCasesToQualify: 7,
        roundingStep: 500,
        pointsConfig: DEFAULT_POINTS_CONFIG,
        visibleFields: DEFAULT_VISIBLE_FIELDS,
      });

      setCampaigns((prev) => [res.campaign, ...prev]);
      setQuickModalCampaign(res.campaign);
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : 'Failed to generate quick link',
      );
    } finally {
      setCreatingQuick(false);
    }
  }

  function handleCopyCardLink(camp: Campaign) {
    const url = getQuickLinkUrl(camp.inviteCode);
    void navigator.clipboard?.writeText(url);
    setCopiedId(camp.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === camp.id ? null : prev));
    }, 2000);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const notes = await deleteCampaignApi(deleteTarget);
      setCampaigns((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      if (notes.length > 0) setDeleteLeftovers(notes);
      else setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete campaign',
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleAssignStaff(staffUid: string) {
    const campaignId = assignCampaignByStaff[staffUid];
    if (!campaignId) return;
    setAssigningStaffUid(staffUid);
    setStaffFeedback('');
    try {
      const updated = await addStaffToCampaignApi(campaignId, staffUid);
      setCampaigns((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
      setAssignCampaignByStaff((prev) => ({...prev, [staffUid]: ''}));
      setStaffFeedback(`Added staff member to ${updated.name}.`);
      window.setTimeout(() => setStaffFeedback(''), 3000);
    } catch (err) {
      setStaffFeedback(
        err instanceof Error ? err.message : 'Failed to assign staff',
      );
    } finally {
      setAssigningStaffUid(null);
    }
  }

  return (
    <AppShell activeTab="campaigns" onNavigate={onNavigate}>
      {!loading && user?.accountRole === 'admin' && (
        <GettingStarted
          storageKey={`testpool:onboarding-dismissed:${user.uid}`}
          title={`Welcome, ${user.name.split(' ')[0] || 'there'} — let's get ${user.companyName || 'your team'} testing`}
          subtitle="Three steps to your first testing pool. This list updates as you go."
          steps={[
            {
              id: 'team',
              title: 'Create your team account',
              description: '',
              done: true,
            },
            {
              id: 'campaign',
              title: 'Set up your first campaign',
              description:
                'Choose the dates, prize pool and scoring rules. Takes about two minutes.',
              done: myOwnedCampaigns.length > 0,
              action: {
                label: 'Create campaign',
                onClick: () => onNavigate('/campaign/new'),
              },
            },
            {
              id: 'invite',
              title: 'Invite your testers',
              description: firstOwnedCampaign
                ? `Share the invite link for ${firstOwnedCampaign.name} with 5–15 colleagues. They sign up straight into your team.`
                : 'Once your campaign exists, share its invite link with 5–15 colleagues.',
              done: hasInvitedTesters,
              action: firstOwnedCampaign
                ? {
                    label:
                      copiedId === firstOwnedCampaign.id
                        ? 'Link copied!'
                        : 'Copy invite link',
                    onClick: () => handleCopyCardLink(firstOwnedCampaign),
                  }
                : undefined,
            },
            {
              id: 'drive',
              title: 'Connect the company Drive',
              description: 'Testers upload evidence there, sorted by tester and day.',
              done: companyDriveConnected,
              optional: true,
              action: {
                label: 'Connect',
                onClick: () =>
                  document
                    .getElementById('google-drive-card')
                    ?.scrollIntoView({behavior: 'smooth', block: 'center'}),
              },
            },
          ]}
        />
      )}
      {/* Minimal Executive Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch mb-10 spring-enter">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-9 flex flex-col justify-between spring-card">
          <div>
            <div className="flex items-center gap-3.5 mb-5">
              <BrandLogo size="lg" />
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
                  {user?.companyName || 'Admin Studio'}
                </h1>
                <p className="text-sm font-medium text-slate-600">
                  Admin Studio · Signed in as {user?.name} · 5–15 testers per pool
                </p>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed mb-8">
              Get a quick link for{' '}
              <strong className="text-slate-900">
                {user?.companyName || 'your company'}
              </strong>
               and invite 5–15 testers.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={creatingQuick}
                onClick={() => void handleInstantQuickLink()}
                className="min-h-[46px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer spring-btn disabled:opacity-60"
              >
                <Link2 className="w-4 h-4" />
                {creatingQuick ? 'Creating Link...' : 'Get Quick Link'}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/campaign/new')}
                className="min-h-[46px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer spring-btn"
              >
                <Plus className="w-4 h-4" />
                Custom Campaign
              </button>
            </div>

            <form
              onSubmit={handleJoinSubmit}
              className="flex flex-1 gap-2 min-w-0"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter a code or paste quick link (e.g. abc-defg-hij)"
                aria-label="Enter a code or link"
                className="flex-1 min-w-0 min-h-[46px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl font-mono-num text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
              />
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold text-sm rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Open Link
              </button>
            </form>
            {joinError && (
              <p className="text-xs font-medium text-rose-600">{joinError}</p>
            )}
          </div>
        </div>

        {/* Right Column: Google Drive & Sheets Connection */}
        <div
          id="google-drive-card"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <FileSpreadsheet className="w-5 h-5 text-slate-900" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Google Drive &amp; Sheets
              </h2>
            </div>
            <div className="mb-5 pb-5 border-b border-slate-200">
              <CompanyDriveCard onStatus={handleDriveStatus} />
            </div>
            <div className="text-sm font-bold text-slate-900 mb-1">
              Google Sheets
            </div>
            <p className="text-xs text-slate-600 mb-3">
              Sync payouts and logs to a Sheet only you can see. Optional.
            </p>

            <GoogleConnectControl
              onAuthChange={(connected) => setGoogleConnected(connected)}
            />

            {googleConnected && (
              <div className="mt-5 pt-4 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-500 mb-2">
                  Recent Google Sheets in Drive
                </div>
                {loadingDrive ? (
                  <div className="text-xs text-slate-500">Loading files...</div>
                ) : driveFiles.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No spreadsheets created by TestPool yet. Open any campaign to
                    create one.
                  </div>
                ) : (
                  <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                    {driveFiles.slice(0, 5).map((file) => (
                      <li key={file.id}>
                        <a
                          href={
                            file.webViewLink ||
                            `https://docs.google.com/spreadsheets/d/${file.id}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-300 text-xs text-slate-800 transition-colors"
                        >
                          <span className="truncate font-medium">
                            {file.name}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="pt-4 mt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Team Capacity Rules</span>
            <span className="font-mono-num font-semibold text-slate-700">
              Min 5 · Max 15 users
            </span>
          </div>
        </div>
      </section>

      {/* Company products: QA campaigns and Team Work boards, side by side */}
      <section>
        <div role="tablist" aria-label="Products" className="mb-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1">
          {(
            [
              ['campaigns', 'Campaigns'],
              ['work', 'Team Work'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={homeView === key}
              onClick={() => {
                setHomeView(key);
                window.history.replaceState(window.history.state, '', key === 'work' ? '/?view=work' : '/');
              }}
              className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold cursor-pointer ${
                homeView === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {homeView === 'work' ? (
          <>
            <AdminBoardsPanel onNavigate={onNavigate} />
            <div className="mt-5">
              <CompanyWhatsAppCard />
            </div>
          </>
        ) : (
        <>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              My Created Campaigns
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Only campaigns created under your account appear here
            </p>
          </div>
        </div>

        {loading ? (
          <CuteLoader label="Loading your campaigns…" />
        ) : myOwnedCampaigns.length === 0 ? (
<div className="bg-white border border-slate-200 rounded-3xl p-8 flex flex-col items-center text-center gap-3">
            <TeamPoolArt className="w-48 h-auto" />
            <p className="text-sm text-slate-600 mb-1">
              You haven&apos;t created any campaigns yet. Generate an instant
              quick link or create a custom pool for 5 to 15 users.
            </p>
            <button
              type="button"
              disabled={creatingQuick}
              onClick={() => void handleInstantQuickLink()}
              className="min-h-[44px] px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-60"
            >
              Get Quick Link
            </button>
          </div>
        ) : (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeOwnedCampaigns.map((camp) => {
              const days = getCampaignTotalDays(camp.startDate, camp.endDate);
              const isCopied = copiedId === camp.id;
              const testerCount = camp.testers.filter(
                (t) => t.role !== 'admin',
              ).length;
              const minUsers = camp.minUsers ?? MIN_CAMPAIGN_USERS;
              const maxUsers = camp.maxUsers ?? MAX_CAMPAIGN_USERS;

              return (
                <div
                  key={camp.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 spring-card"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-900">
                          {camp.name}
                        </h3>
                        <div className="text-xs text-slate-500">
                          {camp.companyName || user?.companyName || camp.ownerName} · Rules v{camp.version ?? 1}
                        </div>
                      </div>
                      <span className="font-mono-num text-base font-bold text-slate-900 shrink-0">
                        {isMoneyUndecided(camp) && !camp.isLocked
                          ? 'Not set yet'
                          : formatCurrency(camp.totalPool, camp.currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span>
                        {camp.startDate} – {camp.endDate} ({days}d)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Users className="w-3.5 h-3.5" />
                        {testerCount}/{maxUsers} users (min {minUsers})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-slate-700 font-semibold">
                        /{camp.inviteCode}
                      </span>
                      {camp.googleSheetId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">
                            Sheet Linked
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/campaign/${camp.id}`)}
                      className="min-h-[40px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Admin Overview
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/campaign/${camp.id}/leaderboard`)
                      }
                      className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Trophy className="w-4 h-4 text-slate-600" />
                      Payouts
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyCardLink(camp)}
                      title="Copy quick link"
                      aria-label={`Copy quick link for ${camp.name}`}
                      className="min-h-[40px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-slate-600" />
                          Link
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setDeleteTarget(camp);
                      }}
                      title="Delete campaign"
                      aria-label={`Delete ${camp.name}`}
                      className="min-h-[40px] min-w-[40px] p-2 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-500 hover:text-rose-600 rounded-xl inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {archivedOwnedCampaigns.length > 0 && (
            <details className="mt-4 rounded-2xl border border-slate-200 bg-white">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">
                Archived campaigns ({archivedOwnedCampaigns.length}) · read-only
              </summary>
              <ul className="divide-y divide-slate-100">
                {archivedOwnedCampaigns.map((camp) => {
                  const delAt = campaignDeleteDate(camp);
                  return (
                    <li key={camp.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{camp.name}</p>
                        <p className="text-xs text-slate-500">
                          Ended {camp.endDate} · {camp.logs.length} logs
                          {delAt ? ` · deletes ${delAt}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/campaign/${camp.id}/admin`)}
                        className="min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-semibold cursor-pointer"
                      >
                        Open
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
          </>
        )}
        </>
        )}
      </section>

      {/* Admin Staff Accounts Section */}
      <section className="mt-10 space-y-4">
        <CompanyAdminsCard />
      </section>

      <section className="mt-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Staff Accounts ({user?.companyName || 'My Company'})
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Staff accounts are bound to {user?.companyName || 'your company'}{' '}
              and can only participate in your campaigns
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Users className="w-4 h-4" />
              Import list
            </button>
            <button
              type="button"
              onClick={() => setShowStaffModal(true)}
              className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Add staff
            </button>
          </div>
        </div>

        {staffFeedback && (
          <p className="text-xs sm:text-sm font-medium text-slate-700 mb-3">
            {staffFeedback}
          </p>
        )}

        {staffList.length === 0 ? (
<div className="bg-white border border-slate-200 rounded-3xl p-8 flex flex-col items-center text-center gap-3">
            <WaitingArt className="w-44 h-auto" />
            <p className="text-sm text-slate-600 mb-1">
              No staff yet. Add people or import a list.
            </p>
            <button
              type="button"
              onClick={() => setShowStaffModal(true)}
              className="min-h-[42px] px-5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Create First Staff Account
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Assigned Campaigns</th>
                    <th className="py-3 px-4 text-right">Enroll</th>
                    <th className="py-3 px-4 text-right" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {staffList.map((member) => {
                    const joinedIn = myOwnedCampaigns.filter((c) =>
                      c.testers.some((t) => t.userId === member.uid),
                    );
                    const availableToJoin = myOwnedCampaigns.filter((c) => {
                      const alreadyIn = c.testers.some(
                        (t) => t.userId === member.uid,
                      );
                      const count = c.testers.filter(
                        (t) => t.role !== 'admin',
                      ).length;
                      const max = c.maxUsers ?? MAX_CAMPAIGN_USERS;
                      return !alreadyIn && count < max;
                    });
                    const chosenCampId = assignCampaignByStaff[member.uid] || '';
                    return (
                      <tr key={member.uid} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {member.name}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                          {member.email}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {joinedIn.length === 0 ? (
                            <span className="text-slate-400">Not assigned</span>
                          ) : (
                            joinedIn.map((c) => c.name).join(' · ')
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {availableToJoin.length > 0 ? (
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                value={chosenCampId}
                                onChange={(e) =>
                                  setAssignCampaignByStaff((prev) => ({
                                    ...prev,
                                    [member.uid]: e.target.value,
                                  }))
                                }
                                aria-label={`Select campaign for ${member.name}`}
                                className="min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-xs text-slate-800 max-w-[160px]"
                              >
                                <option value="">Select campaign...</option>
                                {availableToJoin.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={
                                  !chosenCampId ||
                                  assigningStaffUid === member.uid
                                }
                                onClick={() =>
                                  void handleAssignStaff(member.uid)
                                }
                                className="min-h-[36px] px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40 transition-colors"
                              >
                                {assigningStaffUid === member.uid
                                  ? 'Adding...'
                                  : 'Add'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {myOwnedCampaigns.length === 0
                                ? 'No campaigns yet'
                                : 'All assigned / full'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {confirmRemoveUid === member.uid && (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveUid(null)}
                                className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={removingUid === member.uid}
                              onClick={() => void handleRemoveStaff(member)}
                              title="Delete this account. Their logs are removed from your campaigns."
                              className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 transition-colors ${
                                confirmRemoveUid === member.uid
                                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                  : 'bg-white border border-slate-300 text-rose-700 hover:bg-rose-50'
                              }`}
                            >
                              {removingUid === member.uid
                                ? 'Removing…'
                                : confirmRemoveUid === member.uid
                                  ? 'Yes, delete account'
                                  : 'Remove'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {quickModalCampaign && (
        <QuickLinkModal
          campaign={quickModalCampaign}
          allowRename
          onClose={() => setQuickModalCampaign(null)}
          onCampaignUpdated={(updated) => {
            setQuickModalCampaign(updated);
            setCampaigns((prev) =>
              prev.map((c) => (c.id === updated.id ? updated : c)),
            );
          }}
          onOpenCampaign={(id) => {
            setQuickModalCampaign(null);
            onNavigate(`/campaign/${id}`);
          }}
          onOpenSettings={(id) => {
            setQuickModalCampaign(null);
            onNavigate(`/campaign/${id}/settings`);
          }}
        />
      )}

      {showImportModal && (
        <StaffImportModal
          campaigns={myOwnedCampaigns}
          onClose={() => setShowImportModal(false)}
          onCreated={({staff, campaign: updatedCamp}) => {
            setStaffList((prev) => [staff, ...prev]);
            if (updatedCamp) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === updatedCamp.id ? updatedCamp : c)),
              );
            }
          }}
        />
      )}

      {showStaffModal && (
        <StaffAccountModal
          campaigns={myOwnedCampaigns}
          onClose={() => setShowStaffModal(false)}
          onCreated={({staff, campaign: updatedCamp}) => {
            setStaffList((prev) => [staff, ...prev]);
            if (updatedCamp) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === updatedCamp.id ? updatedCamp : c)),
              );
            }
          }}
        />
      )}

      {deleteTarget && (
        <DeleteCampaignModal
          campaignName={deleteTarget.name}
          deleting={deleting}
          error={deleteError}
          leftovers={deleteLeftovers}
          onCancel={() => {
            setDeleteTarget(null);
            setDeleteLeftovers([]);
          }}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </AppShell>
  );
}
