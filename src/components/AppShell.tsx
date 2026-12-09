import {
  BookOpen,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Shield,
  Trophy,
  User,
} from 'lucide-react';
import type {ReactNode} from 'react';
import {signOutAccount, useAuth} from '../lib/auth.ts';
import {PLATFORM_VERSION} from '../lib/versioning.ts';
import type {TesterRole} from '../types/testpool.ts';
import {BrandLogo} from './BrandLogo.tsx';

export type NavTab =
  | 'dashboard'
  | 'log'
  | 'leaderboard'
  | 'rules'
  | 'admin'
  | 'settings'
  | 'user'
  | 'campaigns'
  | 'guide';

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
  const basePath = campaignId ? `/campaign/${campaignId}` : '';
  const isCampaignAdmin = userRole === 'admin';
  const isAdminAccount = user?.accountRole === 'admin';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md text-slate-900 border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-6">
          {/* Zone 1: Brand mark + wordmark */}
          <button
            type="button"
            onClick={() => onNavigate(isAdminAccount ? '/' : '/my')}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <BrandLogo size="sm" />
            <span>TestPool</span>
          </button>

          {/* Zone 2: Concise single-line nav links (desktop, separated by role) */}
          {campaignId ? (
            <nav
              aria-label="Campaign Navigation"
              className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-500"
            >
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
              {isCampaignAdmin ? (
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
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/my')}
                  className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer"
                >
                  My Page
                </button>
              )}
            </nav>
          ) : (
            <nav
              aria-label="Global Navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-500"
            >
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
                    activeTab === 'user' || activeTab !== 'guide'
                      ? 'text-slate-900 font-semibold border-slate-900'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  My User Page
                </button>
              )}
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
            {user && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 pr-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/guide')}
                  className="font-mono-num text-[11px] font-semibold text-slate-500 hover:text-slate-900 px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 cursor-pointer transition-colors"
                  title="Platform narrative & version changelog"
                >
                  {PLATFORM_VERSION}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(isAdminAccount ? '/' : '/my')}
                  className="font-semibold text-slate-900 hover:underline truncate max-w-[140px] cursor-pointer"
                  title={`${user.name} (${user.email})`}
                >
                  {user.name}
                </button>
                <span className="text-slate-400">
                  · {user.accountRole === 'admin' ? 'Admin' : 'Tester'}
                  {user.companyName ? ` (${user.companyName})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void signOutAccount()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {campaignId ? (
              !isCampaignAdmin && !isAdminAccount ? (
                <button
                  type="button"
                  onClick={() => onNavigate(`${basePath}/log`)}
                  className="min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Log Test
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(`${basePath}/admin`)}
                  className="min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  Admin Console
                </button>
              )
            ) : isAdminAccount ? (
              <button
                type="button"
                onClick={() => onNavigate('/campaign/new')}
                className="min-h-[38px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer spring-btn"
              >
                <Plus className="w-4 h-4 shrink-0" />
                New Campaign
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signOutAccount()}
                className="sm:hidden min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12">
        {children}
      </main>

      {/* Mobile Bottom Thumb Bar (separated by role) */}
      {campaignId ? (
        <nav
          aria-label="Mobile Navigation"
          className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid items-center ${
            isCampaignAdmin ? 'grid-cols-5' : 'grid-cols-5'
          }`}
        >
          <button
            type="button"
            onClick={() => onNavigate(basePath)}
            className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'dashboard' ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Overview</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`${basePath}/leaderboard`)}
            className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'leaderboard' ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <Trophy className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Payouts</span>
          </button>
          {isCampaignAdmin || isAdminAccount ? (
            <button
              type="button"
              onClick={() => onNavigate(`${basePath}/rules`)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTab === 'rules' ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span className="text-[10px] font-semibold">Rules</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(`${basePath}/log`)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTab === 'log' ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              <Plus className="w-5 h-5" />
              <span className="text-[10px] font-semibold">Log</span>
            </button>
          )}
          {isCampaignAdmin ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate(`${basePath}/admin`)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  activeTab === 'admin' ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                <Shield className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Admin</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate(`${basePath}/settings`)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  activeTab === 'settings' ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                <Settings className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Settings</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate(`${basePath}/rules`)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                  activeTab === 'rules' ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                <BookOpen className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Rules</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/my')}
                className="h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer text-slate-400"
              >
                <User className="w-5 h-5" />
                <span className="text-[10px] font-semibold">My Page</span>
              </button>
            </>
          )}
        </nav>
      ) : (
        <nav
          aria-label="Mobile Global Navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center justify-around px-4"
        >
          {isAdminAccount && (
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                activeTab !== 'user' ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              <Shield className="w-5 h-5" />
              <span className="text-[10px] font-semibold">Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/my')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'user' || !isAdminAccount
                ? 'text-slate-900'
                : 'text-slate-400'
            }`}
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-semibold">My Page</span>
          </button>
          <button
            type="button"
            onClick={() => void signOutAccount()}
            className="h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer text-slate-400"
          >
            <LogOut className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Sign Out</span>
          </button>
        </nav>
      )}
    </div>
  );
}
