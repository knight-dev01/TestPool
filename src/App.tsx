import {CuteLoader} from './components/CuteLoader.tsx';
import {useCallback, useEffect, useState} from 'react';
import {AuthGatePage} from './components/AuthGatePage.tsx';
import {useAuth} from './lib/auth.ts';
import {useMoneyHidden} from './lib/money.ts';
import {AdminPage} from './pages/AdminPage.tsx';
import {CreateCampaignPage} from './pages/CreateCampaignPage.tsx';
import {DashboardPage} from './pages/DashboardPage.tsx';
import {GuidePage} from './pages/GuidePage.tsx';
import {JoinPage} from './pages/JoinPage.tsx';
import {LandingPage} from './pages/LandingPage.tsx';
import {LeaderboardPage} from './pages/LeaderboardPage.tsx';
import {LogPage} from './pages/LogPage.tsx';
import {TestStudioPage} from './pages/TestStudioPage.tsx';
import {isCompactWindow} from './lib/sideBySide.ts';
import {RulesPage} from './pages/RulesPage.tsx';
import {SettingsPage} from './pages/SettingsPage.tsx';
import {UserPage} from './pages/UserPage.tsx';

export default function App() {
  const {ready, user, pendingGoogle} = useAuth();
  // Full route (path + query); pathname derived below so ?edit= etc. never
  // break route matching.
  const [route, setRoute] = useState<string>(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search,
  );
  const pathname = route.split('?')[0];
  // Re-render every screen when amounts are shown or hidden, so the whole
  // page swaps between figures and ₦••• at once.
  useMoneyHidden();

  const navigate = useCallback((nextPath: string) => {
    const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    const current = window.location.pathname + window.location.search;
    if (normalized !== current) {
      window.history.pushState({}, '', normalized);
      setRoute(normalized);
      window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  // Extract invite code hint if arriving on a quick link while signed out
  const joinMatch = cleanPath.match(/^\/(?:join|j)\/([^/]+)$/);
  const quickLinkMatch = cleanPath.match(/^\/([^/]+)$/);
  const reserved = new Set([
    'campaign',
    'join',
    'j',
    'api',
    'assets',
    'src',
    'my',
    'user',
    'guide',
    'changelog',
  ]);
  const quickSegment =
    quickLinkMatch &&
    !reserved.has(decodeURIComponent(quickLinkMatch[1]).toLowerCase()) &&
    !quickLinkMatch[1].includes('.')
      ? decodeURIComponent(quickLinkMatch[1])
      : undefined;
  const inviteHint = joinMatch
    ? decodeURIComponent(joinMatch[1])
    : quickSegment;

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <CuteLoader className="w-full max-w-md min-h-[220px]" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGatePage pendingGoogle={pendingGoogle} inviteHint={inviteHint} />
    );
  }

  if (cleanPath === '/guide' || cleanPath === '/changelog') {
    return <GuidePage onNavigate={navigate} />;
  }

  if (cleanPath === '/my' || cleanPath === '/user') {
    return <UserPage onNavigate={navigate} />;
  }

  if (cleanPath === '/') {
    return user.accountRole === 'user' ? (
      <UserPage onNavigate={navigate} />
    ) : (
      <LandingPage onNavigate={navigate} />
    );
  }

  if (cleanPath === '/campaign/new') {
    return <CreateCampaignPage onNavigate={navigate} />;
  }

  if (joinMatch) {
    return (
      <JoinPage
        code={decodeURIComponent(joinMatch[1])}
        onNavigate={navigate}
      />
    );
  }

  const campaignSubMatch = cleanPath.match(
    /^\/campaign\/([^/]+)\/(log|leaderboard|settings|admin|rules|test)$/,
  );
  if (campaignSubMatch) {
    const campaignId = decodeURIComponent(campaignSubMatch[1]);
    const sub = campaignSubMatch[2];
    if (sub === 'log') {
      // Testers log in the test studio (app + form side by side) by default;
      // the studio's own log pane loads this route in its compact frame.
      if (!isCompactWindow() && user.accountRole !== 'admin') {
        return <TestStudioPage campaignId={campaignId} onNavigate={navigate} />;
      }
      return <LogPage campaignId={campaignId} onNavigate={navigate} />;
    }
    if (sub === 'test') {
      return <TestStudioPage campaignId={campaignId} onNavigate={navigate} />;
    }
    if (sub === 'leaderboard') {
      return <LeaderboardPage campaignId={campaignId} onNavigate={navigate} />;
    }
    if (sub === 'settings') {
      return <SettingsPage campaignId={campaignId} onNavigate={navigate} />;
    }
    if (sub === 'admin') {
      return <AdminPage campaignId={campaignId} onNavigate={navigate} />;
    }
    if (sub === 'rules') {
      return <RulesPage campaignId={campaignId} onNavigate={navigate} />;
    }
  }

  const campaignDashMatch = cleanPath.match(/^\/campaign\/([^/]+)$/);
  if (campaignDashMatch) {
    return (
      <DashboardPage
        campaignId={decodeURIComponent(campaignDashMatch[1])}
        onNavigate={navigate}
      />
    );
  }

  if (quickSegment) {
    return <JoinPage code={quickSegment} onNavigate={navigate} />;
  }

  return user.accountRole === 'user' ? (
    <UserPage onNavigate={navigate} />
  ) : (
    <LandingPage onNavigate={navigate} />
  );
}
