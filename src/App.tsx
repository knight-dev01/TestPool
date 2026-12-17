import {CuteLoader} from './components/CuteLoader.tsx';
import {ToastProvider} from './components/Toasts.tsx';
import {WorkpoolLoader} from './components/work/WorkpoolBrand.tsx';
import {Suspense, lazy, useCallback, useEffect, useState} from 'react';
import {useAuth} from './lib/auth.ts';
import {useMoneyHidden} from './lib/money.ts';
import {isCompactWindow} from './lib/sideBySide.ts';
import {isWorkpoolReturnPath, legacyWorkpoolPath, wp} from './lib/workpoolLinks.ts';

/*
 * Every page is its own chunk, loaded when first opened, so a tester opening
 * a link on their phone doesn't download the admin screens, settings or the
 * guide first.
 */
const CHUNK_RELOAD_KEY = 'tp-chunk-reload-at';

/**
 * A page chunk that no longer exists (the link was opened before a redeploy
 * changed the hashed filenames) makes the module load fail. Clear the cached
 * app files and reload once so the browser picks up the current build;
 * throttled to once a minute so a genuinely broken build can't loop.
 */
function recoverFromStaleChunk() {
  try {
    const now = Date.now();
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
    if (now - last < 60_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    return;
  }
  void (async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
    } catch {
      // still reload: a fresh fetch may be enough
    }
    window.location.reload();
  })();
}

const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType<any>>>, name: K) =>
  lazy(() =>
    load()
      .then((m) => {
        try {
          sessionStorage.removeItem(CHUNK_RELOAD_KEY);
        } catch {
          // ignore
        }
        return {default: m[name]};
      })
      .catch((err) => {
        recoverFromStaleChunk();
        throw err;
      }),
  );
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
const WorkpoolLandingPage = page(
  () => import('./pages/work/WorkpoolLandingPage.tsx'),
  'WorkpoolLandingPage',
);
const WorkpoolSignInPage = page(
  () => import('./pages/work/WorkpoolSignInPage.tsx'),
  'WorkpoolSignInPage',
);
/** Same key as WorkJoinPage's PENDING_WORK_INVITE (kept here so the page stays lazy). */
const PENDING_WORK_INVITE = 'tp-pending-work-invite';

function FullPageLoader() {
  // Workpool links get Workpool's own loader (ripples + buoy); the rest keep the bubbles.
  const p = typeof window === 'undefined' ? '' : window.location.pathname;
  const workpool = /^\/(workpool|work|w|teamwork)(\/|$)/.test(p);
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      {workpool ? (
        <WorkpoolLoader className="w-full max-w-md min-h-[220px]" />
      ) : (
        <CuteLoader className="w-full max-w-md min-h-[220px]" />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Suspense fallback={<FullPageLoader />}>
        <AppRoutes />
      </Suspense>
    </ToastProvider>
  );
}

function AppRoutes() {
  const {ready, user, pendingGoogle} = useAuth();
  // Full route (path + query); pathname derived below so ?edit= etc. never
  // break route matching.
  const [route, setRoute] = useState<string>(() => {
    if (typeof window === 'undefined') return '/';
    const here = window.location.pathname + window.location.search;
    // Older links (/work, /w/<code>, /teamwork) open their Workpool page.
    const moved = legacyWorkpoolPath(here);
    if (moved) window.history.replaceState(window.history.state, '', moved);
    return moved ?? here;
  });
  const pathname = route.split('?')[0];
  // Re-render every screen when amounts are shown or hidden, so the whole
  // page swaps between figures and ₦••• at once.
  useMoneyHidden();

  const navigate = useCallback((nextPath: string) => {
    const raw = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    const normalized = legacyWorkpoolPath(raw) ?? raw;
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
      const here = window.location.pathname + window.location.search;
      const moved = legacyWorkpoolPath(here);
      if (moved) window.history.replaceState(window.history.state, '', moved);
      setRoute(moved ?? here);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  // Workpool pages show the Workpool mark in the browser tab.
  useEffect(() => {
    const inWorkpool = cleanPath === '/workpool' || cleanPath.startsWith('/workpool/');
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => {
      if (link.dataset.tpHref === undefined) {
        link.dataset.tpHref = link.getAttribute('href') || '';
        link.dataset.tpType = link.getAttribute('type') || '';
      }
      const want = inWorkpool ? '/workpool-icon.svg' : link.dataset.tpHref;
      if (link.getAttribute('href') !== want) link.setAttribute('href', want);
      const type = inWorkpool ? 'image/svg+xml' : link.dataset.tpType;
      if (type) link.setAttribute('type', type);
      else link.removeAttribute('type');
    });
  }, [cleanPath]);

  // Signed in on /signin (e.g. right after signing in): go home, or back to
  // the Workpool invite they opened before signing in.
  useEffect(() => {
    if (user && (cleanPath === '/signin' || cleanPath === '/' || cleanPath === wp.signin)) {
      const pendingInvite = sessionStorage.getItem(PENDING_WORK_INVITE);
      if (pendingInvite) {
        sessionStorage.removeItem(PENDING_WORK_INVITE);
        const to = wp.join(pendingInvite);
        window.history.replaceState({}, '', to);
        setRoute(to);
      } else if (sessionStorage.getItem('tp-after-signin')) {
        // e.g. "Open Workpool" on the website: land there after signing in.
        const stored = sessionStorage.getItem('tp-after-signin') || '/';
        const to = legacyWorkpoolPath(stored) ?? stored;
        sessionStorage.removeItem('tp-after-signin');
        window.history.replaceState({}, '', to);
        setRoute(to);
      } else if (cleanPath === '/signin') {
        window.history.replaceState({}, '', '/');
        setRoute('/');
      }
    }
  }, [user, cleanPath]);

  const workInviteMatch = cleanPath.match(/^\/workpool\/join\/([^/]+)$/);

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
    // Workpool lives under /workpool; older paths redirect to it.
    'workpool',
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

  // Where a Workpool sign-in should land afterwards: an explicit ?returnTo=,
  // a stored tp-after-signin (set by the landing page), else the boards list.
  const storedRaw = sessionStorage.getItem('tp-after-signin');
  const storedAfterSignin = storedRaw ? (legacyWorkpoolPath(storedRaw) ?? storedRaw) : null;
  const workReturnTo = isWorkpoolReturnPath(storedAfterSignin) ? storedAfterSignin : wp.boards;
  const returnToParam = () => {
    const rt = new URLSearchParams(route.split('?')[1] || '').get('returnTo');
    const mapped = rt ? (legacyWorkpoolPath(rt) ?? rt) : null;
    return isWorkpoolReturnPath(mapped) ? mapped : undefined;
  };

  if (!user) {
    // Signed-out visitors to the home page get the website; Workpool has its
    // own public page + sign-in; everything else goes to the QA sign-in screen.
    // A deep link into a board (e.g. a reviewer link) lands on the Workpool
    // page first, keeping the board as returnTo, which then leads into sign-in.
    if (cleanPath === wp.home) {
      return <WorkpoolLandingPage signedIn={false} returnTo={returnToParam()} onNavigate={navigate} />;
    }
    if (cleanPath === wp.signin) {
      return <WorkpoolSignInPage returnTo={returnToParam() ?? workReturnTo} onNavigate={navigate} />;
    }
    if (cleanPath === wp.boards || cleanPath.startsWith(`${wp.boards}/`)) {
      return <WorkpoolLandingPage signedIn={false} returnTo={route} onNavigate={navigate} />;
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

  // Workpool: its own public page + sign-in, boards, and invites.
  if (cleanPath === wp.home) {
    return <WorkpoolLandingPage signedIn onNavigate={navigate} />;
  }
  if (cleanPath === wp.signin) {
    return <WorkpoolSignInPage returnTo={returnToParam() ?? workReturnTo} onNavigate={navigate} />;
  }
  if (workInviteMatch) {
    return <WorkJoinPage code={decodeURIComponent(workInviteMatch[1])} signedIn onNavigate={navigate} />;
  }
  if (cleanPath === wp.boards) {
    // Keyed by the full route so ?profile=1 opens the profile even when already here.
    return <WorkHomePage key={route} onNavigate={navigate} />;
  }
  const workBoardMatch = cleanPath.match(/^\/workpool\/boards\/([^/]+)$/);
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
