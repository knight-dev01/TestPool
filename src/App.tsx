import {CuteLoader} from './components/CuteLoader.tsx';
import {Suspense, lazy, useCallback, useEffect, useState} from 'react';
import {useAuth} from './lib/auth.ts';
import {useMoneyHidden} from './lib/money.ts';
import {isCompactWindow} from './lib/sideBySide.ts';

/*
 * Every page is its own chunk, loaded when first opened, so a tester opening
 * a link on their phone doesn't download the admin screens, settings or the
 * guide first.
 */
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType<any>>>, name: K) =>
  lazy(() => load().then((m) => ({default: m[name]})));
const AuthGatePage = page(() => import('./components/AuthGatePage.tsx'), 'AuthGatePage');
const SitePage = page(() => import('./pages/SitePage.tsx'), 'SitePage');
const AdminPage = page(() => import('./pages/AdminPage.tsx'), 'AdminPage');
const CreateCampaignPage = page(() => import('./pages/CreateCampaignPage.tsx'), 'CreateCampaignPage');
const DashboardPage = page(() => import('./pages/DashboardPage.tsx'), 'DashboardPage');
const GuidePage = page(() => import('./pages/GuidePage.tsx'), 'GuidePage');
const JoinPage = page(() => import('./pages/JoinPage.tsx'), 'JoinPage');
const LandingPage = page(() => import('./pages/LandingPage.tsx'), 'LandingPage');
const LeaderboardPage = page(() => import('./pages/LeaderboardPage.tsx'), 'LeaderboardPage');
const LogPage = page(() => import('./pages/LogPage.tsx'), 'LogPage');
const TestStudioPage = page(() => import('./pages/TestStudioPage.tsx'), 'TestStudioPage');
const RulesPage = page(() => import('./pages/RulesPage.tsx'), 'RulesPage');
const SettingsPage = page(() => import('./pages/SettingsPage.tsx'), 'SettingsPage');
const UserPage = page(() => import('./pages/UserPage.tsx'), 'UserPage');

function FullPageLoader() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <CuteLoader className="w-full max-w-md min-h-[220px]" />
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <AppRoutes />
    </Suspense>
  );
}

function AppRoutes() {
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

  // Signed in on /signin (e.g. right after signing in): go home.
  useEffect(() => {
    if (user && cleanPath === '/signin') {
      window.history.replaceState({}, '', '/');
      setRoute('/');
    }
  }, [user, cleanPath]);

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
    // Team Work: /work (boards) and /w/<code> (invites). Pages arrive in step 2.
    'work',
    'w',
    'signin',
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
    return <FullPageLoader />;
  }

  if (!user) {
    // Signed-out visitors to the home page get the website; everything else
    // (sign-in, invite links, deep links) goes to the sign-in screen.
    if (cleanPath === '/' && !pendingGoogle) {
      return <SitePage onNavigate={navigate} />;
    }
    return (
      <AuthGatePage pendingGoogle={pendingGoogle} inviteHint={inviteHint} />
    );
  }

  if (cleanPath === '/signin') {
    return <FullPageLoader />; // redirected home by the effect above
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
