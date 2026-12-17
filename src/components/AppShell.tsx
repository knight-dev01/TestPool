import {isCompactWindow, isInsideStudio} from '../lib/sideBySide.ts';
import {Avatar} from './Avatar.tsx';
import {CampaignClockStrip} from './LiveOps.tsx';
import {
  BookOpen,
  ChevronDown,
  Eye,
  EyeOff,
  Home,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Shield,
  Trophy,
  User,
  ClipboardCheck,
  UserRound,
} from 'lucide-react';
import type {ReactNode} from 'react';
import {useEffect, useState} from 'react';
import {fetchCampaigns, setCompanyHideMoneyApi} from '../lib/api.ts';
import {setCurrentUserHideMoney, signOutAccount, useAuth} from '../lib/auth.ts';
import {useMoneyHidden} from '../lib/money.ts';
import {PLATFORM_VERSION, WORKPOOL_VERSION} from '../lib/versioning.ts';
import type {TesterRole} from '../types/testpool.ts';
import {BrandLogo} from './BrandLogo.tsx';
import {OfflineBar} from './OfflineBar.tsx';
import {WorkpoolLogo} from './work/WorkpoolBrand.tsx';
import {wp} from '../lib/workpoolLinks.ts';
import {NotificationBell} from './NotificationBell.tsx';
import {ThemeSwitcher} from './ThemeEffects.tsx';

export type NavTab =
  | 'dashboard'
  | 'log'
  | 'leaderboard'
  | 'rules'
  | 'admin'
  | 'settings'
  | 'user'
  | 'campaigns'
  | 'guide'
  | 'work';

interface MobileTab {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  active: boolean;
  /** Highlighted centre action (log a test, new campaign, admin console). */
  primary?: boolean;
  disabled?: boolean;
}

interface AppShellProps {
  campaignId?: string;
  activeTab?: NavTab;
  userRole?: TesterRole;
  onNavigate: (path: string) => void;
  children: ReactNode;
}

export function AppShell({
  campaignId,
  activeTab,
  userRole,
  onNavigate,
  children,
}: AppShellProps) {
  const {user} = useAuth();
  const moneyHidden = useMoneyHidden();
  const [savingMoney, setSavingMoney] = useState(false);
  const [moneyError, setMoneyError] = useState('');
  const basePath = campaignId ? `/campaign/${campaignId}` : '';
  const isCampaignAdmin = userRole === 'admin';
  const isAdminAccount = user?.accountRole === 'admin';
  const homePath = isAdminAccount ? '/' : '/my';

  async function toggleMoney() {
    if (savingMoney) return;
    const next = !moneyHidden;
    setSavingMoney(true);
    setMoneyError('');
    try {
      await setCompanyHideMoneyApi(next);
      setCurrentUserHideMoney(next);
    } catch (err) {
      setMoneyError(
        err instanceof Error ? err.message : 'Could not save money visibility',
      );
    } finally {
      setSavingMoney(false);
    }
  }

  const icon = 'w-5 h-5';
  // Mobile Log test on My Page jumps to the most recent campaign's log form.
  // The same fetch feeds the desktop campaign switcher dropdown.
  const [logTarget, setLogTarget] = useState<string | null>(null);
  const [workspaceTarget, setWorkspaceTarget] = useState<string | null>(null);
  const [switcherCampaigns, setSwitcherCampaigns] = useState<{id: string; name: string}[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchCampaigns()
      .then((cs) => {
        if (!active) return;
        setSwitcherCampaigns(cs.map((c) => ({id: c.id, name: c.name})));
        if (cs[0]) {
          setLogTarget(`/campaign/${cs[0].id}/log`);
          setWorkspaceTarget(`/campaign/${cs[0].id}`);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mobile bottom nav: always exactly 3, primary action in the middle.
  const inWork = activeTab === 'work';
  const mobileTabs: MobileTab[] = inWork
    ? [
        // Workpool stands on its own: home, guide and profile all stay inside it.
        {key: 'guide', label: 'Guide', path: '/guide?product=work', icon: <BookOpen className={icon} />, active: false},
        {key: 'boards', label: 'Home', path: wp.boards, icon: <ClipboardCheck className={icon} />, primary: true, active: false},
        {key: 'profile', label: 'Profile', path: `${wp.boards}?profile=1`, icon: <UserRound className={icon} />, active: false},
      ]
    : campaignId
    ? isCampaignAdmin
      ? [
          {key: 'dashboard', label: 'Overview', path: basePath, icon: <LayoutDashboard className={icon} />},
          {key: 'admin', label: 'Admin', path: `${basePath}/admin`, icon: <Shield className={icon} />, primary: true},
          {key: 'settings', label: 'Settings', path: `${basePath}/settings`, icon: <Settings className={icon} />},
        ].map((t) => ({...t, active: activeTab === t.key}))
      : isAdminAccount
        ? [
            {key: 'dashboard', label: 'Overview', path: basePath, icon: <LayoutDashboard className={icon} />},
            {key: 'leaderboard', label: 'Payouts', path: `${basePath}/leaderboard`, icon: <Trophy className={icon} />, primary: true},
            {key: 'rules', label: 'Rules', path: `${basePath}/rules`, icon: <BookOpen className={icon} />},
          ].map((t) => ({...t, active: activeTab === t.key}))
        : [
            {key: 'dashboard', label: 'Overview', path: basePath, icon: <LayoutDashboard className={icon} />},
            {key: 'log', label: 'Log test', path: `${basePath}/log`, icon: <Plus className={icon} />, primary: true},
            {key: 'leaderboard', label: 'Payouts', path: `${basePath}/leaderboard`, icon: <Trophy className={icon} />},
          ].map((t) => ({...t, active: activeTab === t.key}))
    : isAdminAccount
      ? [
          {key: 'campaigns', label: 'Campaigns', path: '/', icon: <Home className={icon} />, active: activeTab === 'campaigns'},
          {key: 'new', label: 'New', path: '/campaign/new', icon: <Plus className={icon} />, primary: true, active: false},
          {key: 'guide', label: 'Guide', path: '/guide', icon: <BookOpen className={icon} />, active: activeTab === 'guide'},
        ]
      : [
          {key: 'user', label: 'My Page', path: '/my', icon: <User className={icon} />, active: activeTab !== 'guide'},
          {
            key: 'log',
            label: 'Log test',
            path: logTarget ?? '/my',
            icon: <Plus className={icon} />,
            primary: true,
            active: false,
            disabled: !logTarget,
          },
          {key: 'guide', label: 'Guide', path: '/guide', icon: <BookOpen className={icon} />, active: activeTab === 'guide'},
        ];

  // Desktop campaign switcher: same position on every page, so switching
  // campaigns never depends on going home first.
  const currentCampaignName = campaignId
    ? switcherCampaigns.find((c) => c.id === campaignId)?.name || 'Campaign'
    : 'Campaigns';
  const campaignSwitcher = (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setSwitcherOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={switcherOpen}
        title="Switch campaign"
        className="inline-flex items-center gap-1 max-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-semibold cursor-pointer"
      >
        <span className="truncate">{currentCampaignName}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${switcherOpen ? 'rotate-180' : ''}`} />
      </button>
      {switcherOpen && (
        <>
          <button
            type="button"
            aria-label="Close campaign switcher"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setSwitcherOpen(false)}
          />
          <div
            role="menu"
            className="absolute left-0 top-full mt-2 z-50 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 max-h-72 overflow-y-auto spring-enter"
          >
            {switcherCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500 px-2 py-2">No campaigns yet.</p>
            ) : (
              switcherCampaigns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onNavigate(`/campaign/${c.id}`);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-sm cursor-pointer hover:bg-slate-100 ${
                    c.id === campaignId ? 'font-bold text-slate-900 bg-slate-100' : 'text-slate-700'
                  }`}
                >
                  {c.name}
                  {c.id === campaignId ? ' · current' : ''}
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );

  // Warm the Workpool boards chunk on hover/focus so clicking Workpool (nav
  // or the profile menu's product switch) opens it without a load wait.
  const prefetchBoards = () => {
    void import('../pages/work/WorkHomePage.tsx').catch(() => {});
  };

  // Mini log window (side-by-side testing): content only, plus the live clock.
  // Account menu (desktop pill and phone avatar): who you are, a switch
  // between TestPool and Workpool, the guide, and sign out.
  const productBtn = (opts: {current: boolean; logo: React.ReactNode; name: string; hint: string; to: string}) => (
    <button
      type="button"
      role="menuitem"
      onMouseEnter={() => {
        if (opts.to === wp.boards) prefetchBoards();
      }}
      onFocus={() => {
        if (opts.to === wp.boards) prefetchBoards();
      }}
      onClick={() => {
        setAvatarOpen(false);
        onNavigate(opts.to);
      }}
      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left cursor-pointer ${
        opts.current ? 'bg-slate-50' : 'hover:bg-slate-100'
      }`}
    >
      {opts.logo}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{opts.name}</span>
        <span className="block truncate text-[11px] text-slate-500">{opts.hint}</span>
      </span>
      {opts.current && (
        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Here</span>
      )}
    </button>
  );
  const accountMenu =
    avatarOpen && user ? (
      <>
        <button
          type="button"
          aria-label="Close account menu"
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setAvatarOpen(false)}
        />
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-2xl shadow-xl p-2 spring-enter"
        >
          <div className="px-3 py-2">
            <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {user.accountRole === 'admin' ? 'Admin' : 'Staff'}
              {user.companyName ? ` · ${user.companyName}` : ''}
            </p>
          </div>
          <div className="border-t border-slate-100 pt-1">
            <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Switch product</p>
            {productBtn({
              current: !inWork,
              logo: <BrandLogo size="sm" />,
              name: 'TestPool',
              hint: isAdminAccount ? 'QA campaigns · your admin home' : 'QA testing · your page',
              to: isAdminAccount ? '/' : '/my',
            })}
            {productBtn({
              current: inWork,
              logo: <WorkpoolLogo size="sm" />,
              name: 'Workpool',
              hint: 'Earn points for work done',
              to: wp.boards,
            })}
          </div>
          <div className="border-t border-slate-100 pt-1 mt-1">
            {(inWork || !isAdminAccount) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAvatarOpen(false);
                  onNavigate(inWork ? `${wp.boards}?profile=1` : '/my');
                }}
                className="w-full text-left px-3 py-2 rounded-xl text-sm text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                {inWork ? 'My profile' : 'My page & settings'}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAvatarOpen(false);
                onNavigate(inWork ? '/guide?product=work' : '/guide');
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-sm text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              How it works
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAvatarOpen(false);
                void signOutAccount();
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
          <p className="font-mono-num text-[10px] text-slate-400 px-3 pt-1.5 pb-1">
            TestPool {PLATFORM_VERSION} · Workpool {WORKPOOL_VERSION}
          </p>
        </div>
      </>
    ) : null;

  if (isCompactWindow()) {
    return (
      <div className="min-h-screen bg-[#F8FAFC]">
        {campaignId && !isInsideStudio() && <CampaignClockStrip campaignId={campaignId} />}
        <main className="px-3 py-3">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 clean zones */}
      <OfflineBar />
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md text-slate-900 border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-6">
          {/* Zone 1: Brand mark + wordmark */}
          <button
            type="button"
            onClick={() => onNavigate(inWork ? wp.boards : homePath)}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {inWork ? <WorkpoolLogo size="sm" /> : <BrandLogo size="sm" />}
            <span>{inWork ? 'Workpool' : 'TestPool'}</span>
          </button>
          {/* Version pill: always visible, opens the guide and changelog. */}
          <button
            type="button"
            onClick={() => onNavigate(activeTab === 'work' ? '/guide?product=work' : '/guide')}
            className="font-mono-num text-[11px] font-semibold text-slate-500 hover:text-slate-900 px-2 py-0.5 -ml-1 rounded-md border border-slate-200 bg-slate-50 cursor-pointer transition-colors shrink-0"
            title={activeTab === 'work' ? 'Workpool version history' : 'QA Testing version history'}
          >
            {activeTab === 'work' ? WORKPOOL_VERSION : PLATFORM_VERSION}
          </button>

          {/* Zone 2: Concise single-line nav links (desktop, separated by role) */}
          {inWork ? (
            <nav aria-label="Workpool Navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-500">
              <button
                type="button"
                onClick={() => onNavigate(wp.boards)}
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/guide?product=work')}
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer"
              >
                How it works
              </button>
            </nav>
          ) : campaignId ? (
            <nav
              aria-label="Campaign Navigation"
              className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-500"
            >
              {campaignSwitcher}
              <button
                type="button"
                onClick={() => onNavigate(basePath)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => onNavigate(`${basePath}/leaderboard`)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'leaderboard'
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Payouts
              </button>
              <button
                type="button"
                onClick={() => onNavigate(`${basePath}/rules`)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'rules'
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Rules
              </button>
              {isCampaignAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate(`${basePath}/admin`)}
                    className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                      activeTab === 'admin'
                        ? 'text-slate-900 border-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(`${basePath}/settings`)}
                    className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                      activeTab === 'settings'
                        ? 'text-slate-900 border-slate-900 font-semibold'
                        : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    Settings
                  </button>
                </>
              )}
            </nav>
          ) : (
            <nav
              aria-label="Global Navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-500"
            >
              {campaignSwitcher}
              {isAdminAccount ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    activeTab !== 'user' && activeTab !== 'guide'
                      ? 'text-slate-900 font-semibold border-slate-900'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  Admin Campaigns
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/my')}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    activeTab !== 'guide'
                      ? 'text-slate-900 font-semibold border-slate-900'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  My User Page
                </button>
              )}
              {!isAdminAccount && (
                <button
                  type="button"
                  disabled={!workspaceTarget}
                  onClick={() => workspaceTarget && onNavigate(workspaceTarget)}
                  title={
                    workspaceTarget
                      ? 'Open your most recent campaign workspace'
                      : 'Join a campaign first'
                  }
                  className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer disabled:opacity-40"
                >
                  Open my workspace
                </button>
              )}
              <button
                type="button"
                onMouseEnter={prefetchBoards}
                onFocus={prefetchBoards}
                onClick={() => onNavigate(wp.boards)}
                title="Workpool — open your boards"
                className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer"
              >
                Workpool
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/guide')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'guide'
                    ? 'text-slate-900 font-semibold border-slate-900'
                    : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                How It Works
              </button>
            </nav>
          )}

          {/* Zone 3: User indicator + Primary CTA */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAdminAccount && (
              <button
                type="button"
                onClick={() => void toggleMoney()}
                disabled={savingMoney}
                aria-pressed={moneyHidden}
                aria-label={
                  moneyError
                    ? moneyError
                    : moneyHidden
                      ? 'Show money amounts for your company'
                      : 'Hide money amounts for your company'
                }
                title={
                  moneyError
                    ? moneyError
                    : moneyHidden
                      ? 'Show money amounts for your company'
                      : 'Hide money amounts for your company'
                }
                className={`w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50 ${
                  moneyError
                    ? 'border-rose-300 bg-rose-50 text-rose-600'
                    : moneyHidden
                      ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {moneyHidden ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            )}
            <NotificationBell onNavigate={onNavigate} />
            <ThemeSwitcher />
            {user && (
              <div className="relative flex sm:hidden items-center min-w-0">
                <button
                  type="button"
                  onClick={() => setAvatarOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={avatarOpen}
                  className="cursor-pointer rounded-xl"
                  aria-label={`Account menu for ${user.name}`}
                >
                  <Avatar seed={user.avatarSeed} fallback={user.uid} size={32} />
                </button>
                {accountMenu}
              </div>
            )}
            {user && (
              <div className="hidden sm:block relative shrink-0">
                <button
                  type="button"
                  onClick={() => setAvatarOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={avatarOpen}
                  title={`${user.name} (${user.email})`}
                  className="inline-flex items-center gap-1.5 min-h-[36px] pl-1 pr-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                >
                  <Avatar seed={user.avatarSeed} fallback={user.uid} size={28} />
                  <span className="hidden lg:inline text-xs font-semibold text-slate-900 max-w-[120px] truncate">
                    {user.name}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${avatarOpen ? 'rotate-180' : ''}`} />
                </button>
                {accountMenu}
              </div>
            )}

            {campaignId ? (
              !isCampaignAdmin && !isAdminAccount ? (
                <button
                  type="button"
                  onClick={() => onNavigate(`${basePath}/log`)}
                  className="hidden md:flex min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Log Test
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(`${basePath}/admin`)}
                  className="hidden md:flex min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  Admin Console
                </button>
              )
            ) : isAdminAccount && !inWork ? (
              <button
                type="button"
                onClick={() => onNavigate('/campaign/new')}
                className="hidden md:flex min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
              >
                <Plus className="w-4 h-4 shrink-0" />
                New Campaign
              </button>
            ) : null}
          </div>
        </div>
        {campaignId && <CampaignClockStrip campaignId={campaignId} />}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12">
        {children}
      </main>

      {/* Mobile bottom tab bar (thumb zone), built from the role's tab list */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <ul
          className="grid h-16"
          style={{gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))`}}
        >
          {mobileTabs.map((tab) => {
            const active = tab.active;
            return (
              <li key={tab.key} className="h-full">
                <button
                  type="button"
                  disabled={tab.disabled}
                  onClick={() => onNavigate(tab.path)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ${
                    active ? 'text-slate-900' : 'text-slate-400 active:text-slate-700'
                  }`}
                >
                  {tab.primary ? (
                    <span className="w-10 h-8 -mt-0.5 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
                      {tab.icon}
                    </span>
                  ) : (
                    <span
                      className={`h-8 px-3 rounded-xl flex items-center justify-center ${
                        active ? 'bg-slate-100' : ''
                      }`}
                    >
                      {tab.icon}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold leading-none">
                    {tab.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
