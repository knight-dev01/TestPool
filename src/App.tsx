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
const WorkHomePage = page(() => import('./pages/work/WorkHomePage.tsx'), 'WorkHomePage');
const WorkBoardPage = page(() => import('./pages/work/WorkBoardPage.tsx'), 'WorkBoardPage');
const WorkJoinPage = page(() => import('./pages/work/WorkJoinPage.tsx'), 'WorkJoinPage');
const TeamWorkLandingPage = page(
  () => import('./pages/work/TeamWorkLandingPage.tsx'),
  'TeamWorkLandingPage',
);
const TeamWorkSignInPage = page(
  () => import('./pages/work/TeamWorkSignInPage.tsx'),
  'TeamWorkSignInPage',
);
/** Same key as WorkJoinPage's PENDING_WORK_INVITE (kept here so the page stays lazy). */
const PENDING_WORK_INVITE = 'tp-pending-work-invite';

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
      // tp marks in-app history entries, so back arrows know it's safe to go back.
      window.history.pushState({tp: true}, '', normalized);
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

  // Signed in on /signin (e.g. right after signing in): go home, or back to
  // the Team Work invite they opened before signing in.
  useEffect(() => {
    if (user && (cleanPath === '/signin' || cleanPath === '/' || cleanPath === '/teamwork/signin')) {
      const pendingInvite = sessionStorage.getItem(PENDING_WORK_INVITE);
      if (pendingInvite) {
        sessionStorage.removeItem(PENDING_WORK_INVITE);
        const to = `/w/${encodeURIComponent(pendingInvite)}`;
        window.history.replaceState({}, '', to);
        setRoute(to);
      } else if (sessionStorage.getItem('tp-after-signin')) {
        // e.g. "Open Team Work" on the website: land there after signing in.
        const to = sessionStorage.getItem('tp-after-signin') || '/';
        sessionStorage.removeItem('tp-after-signin');
        window.history.replaceState({}, '', to);
        setRoute(to);
      } else if (cleanPath === '/signin') {
        window.history.replaceState({}, '', '/');
        setRoute('/');
      }
    }
  }, [user, cleanPath]);

  const workInviteMatch = cleanPath.match(/^\/w\/([^/]+)$/);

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
    // Team Work: /work (boards), /w/<code> (invites), /teamwork (its own site).
    'work',
    'w',
    'teamwork',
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

  // Where a Team Work sign-in should land afterwards: an explicit ?returnTo=,
  // a stored tp-after-signin (set by the landing page), else the boards list.
  const storedAfterSignin = sessionStorage.getItem('tp-after-signin');
  const workReturnTo =
    (storedAfterSignin &&
    (storedAfterSignin === '/work' ||
      storedAfterSignin.startsWith('/work/') ||
      storedAfterSignin.startsWith('/w/'))
      ? storedAfterSignin
      : undefined) || '/work';

  if (!user) {
    // Signed-out visitors to the home page get the website; Team Work has its
    // own public page + sign-in; everything else goes to the QA sign-in screen.
    // A deep link into /work lands on the Team Work page first (keeping the
    // board as returnTo), which then leads into sign-in.
    if (cleanPath === '/teamwork') {
      const rt = new URLSearchParams(route.split('?')[1] || '').get('returnTo');
      return (
        <TeamWorkLandingPage
          signedIn={false}
          returnTo={rt && (rt === '/work' || rt.startsWith('/work/') || rt.startsWith('/w/')) ? rt : undefined}
          onNavigate={navigate}
        />
      );
    }
    if (cleanPath === '/teamwork/signin') {
      return <TeamWorkSignInPage returnTo={workReturnTo} onNavigate={navigate} />;
    }
    if (cleanPath === '/work' || cleanPath.startsWith('/work/')) {
      return <TeamWorkLandingPage signedIn={false} returnTo={route} onNavigate={navigate} />;
    }
    if (cleanPath === '/' && !pendingGoogle) {
      return <SitePage onNavigate={navigate} />;
    }
    if (workInviteMatch && !pendingGoogle) {
      return <WorkJoinPage code={decodeURIComponent(workInviteMatch[1])} signedIn={false} onNavigate={navigate} />;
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

  // Team Work: its own public page + sign-in, boards, and invites.
  if (cleanPath === '/teamwork') {
    return <TeamWorkLandingPage signedIn onNavigate={navigate} />;
  }
  if (cleanPath === '/teamwork/signin') {
    return <TeamWorkSignInPage returnTo={workReturnTo} onNavigate={navigate} />;
  }
  if (workInviteMatch) {
    return <WorkJoinPage code={decodeURIComponent(workInviteMatch[1])} signedIn onNavigate={navigate} />;
  }
  if (cleanPath === '/work') {
    return <WorkHomePage onNavigate={navigate} />;
  }
  const workBoardMatch = cleanPath.match(/^\/work\/([^/]+)$/);
  if (workBoardMatch) {
    return <WorkBoardPage boardId={decodeURIComponent(workBoardMatch[1])} onNavigate={navigate} />;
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
