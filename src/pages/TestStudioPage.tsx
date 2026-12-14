import {AppWindow, ArrowLeft, Columns2, ExternalLink, PictureInPicture2, RotateCw, User} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {CampaignClockStrip} from '../components/LiveOps.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {RulesOverlayModal} from '../components/RulesOverlayModal.tsx';
import {embedCheckApi, fetchCampaign, type EmbedCheck} from '../lib/api.ts';
import {openAppBeside, popOutLogWindow} from '../lib/sideBySide.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import type {Campaign} from '../types/testpool.ts';

const WIDTH_KEY = 'testpool:studio-log-width';

/**
 * Test studio: the app under test and the log form side by side, all inside
 * TestPool. The log pane is the normal log page in the compact frame.
 */
export function TestStudioPage({campaignId, onNavigate}: {campaignId: string; onNavigate: (p: string) => void}) {
  const [campaign, setCampaign] = useState<Campaign | null>(() => getCachedCampaign(campaignId));
  const [check, setCheck] = useState<EmbedCheck | null>(null);
  const [appKey, setAppKey] = useState(0);
  const [appLoaded, setAppLoaded] = useState(false);
  const [pane, setPaneState] = useState<'app' | 'log'>(() =>
    localStorage.getItem('testpool:studio-pane') === 'log' ? 'log' : 'app',
  );
  const setPane = (p: 'app' | 'log') => {
    setPaneState(p);
    localStorage.setItem('testpool:studio-pane', p);
  };
  const rulesKey = `testpool:studio-rules-seen:${campaignId}`;
  const [showRules, setShowRules] = useState(() => !sessionStorage.getItem(rulesKey));
  const [logWidth, setLogWidth] = useState(() => {
    const v = Number(localStorage.getItem(WIDTH_KEY));
    return v >= 320 && v <= 760 ? v : 420;
  });
  const dragging = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    void fetchCampaign(campaignId).then(setCampaign).catch(() => {});
    void embedCheckApi(campaignId)
      .then(setCheck)
      .catch(() => setCheck({embeddable: 'unknown', url: ''}));
  }, [campaignId]);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      const w = Math.min(760, Math.max(320, window.innerWidth - e.clientX));
      setLogWidth(w);
    };
    const up = () => {
      if (!dragging.current) return;
      dragging.current = false;
      setIsDragging(false);
      setLogWidth((w) => {
        localStorage.setItem(WIDTH_KEY, String(w));
        return w;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  if (!campaign) return <CuteLoader className="min-h-screen" />;

  const appUrl = check?.url || campaign.appUrl || '';
  const blocked = check?.embeddable === 'no';
  const logSrc = `/campaign/${encodeURIComponent(campaign.id)}/log?compact=1`;
  const tool =
    'min-h-[34px] px-2.5 rounded-lg text-xs font-semibold items-center gap-1.5 cursor-pointer text-slate-700 hover:bg-slate-100';

  const appPane = (
    <div className="relative h-full bg-white">
      {!campaign.appUrl ? (
        <Notice
          title="No app link yet"
          body="Your admin hasn't added the link to the app being tested. Use the log form on the right, or ask them to add it in Settings."
        />
      ) : !check ? (
        <CuteLoader className="h-full" label="Checking the app…" />
      ) : blocked ? (
        <Notice
          title="This app can't be shown inside TestPool"
          body={
            check.reason === 'insecure'
              ? 'The app link is not secure (http), so browsers won’t show it inside another site.'
              : 'Its security settings stop other sites from displaying it. Open it in a window beside TestPool instead; the log form stays here.'
          }
          action={
            <button
              type="button"
              onClick={() => openAppBeside(appUrl)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <AppWindow className="w-4 h-4" />
              Open app beside
            </button>
          }
        />
      ) : (
        <>
          {!appLoaded && <CuteLoader className="absolute inset-0 bg-white z-10" label="Loading the app…" />}
          <iframe
            key={appKey}
            title="App being tested"
            src={appUrl}
            onLoad={() => setAppLoaded(true)}
            allow="clipboard-read; clipboard-write; camera; microphone; geolocation; fullscreen; display-capture"
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-full border-0 block"
          />
        </>
      )}
    </div>
  );

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F8FAFC]">
      {/* Studio bar */}
      <div className="h-12 shrink-0 bg-white border-b border-slate-200 px-2 sm:px-3 flex items-center gap-1.5">
        <button type="button" onClick={() => onNavigate(`/campaign/${campaign.id}`)} className={`${tool} inline-flex`}>
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Overview</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/my')}
          title="My Page — your campaigns, submissions and profile"
          className={`${tool} inline-flex`}
        >
          <User className="w-4 h-4" />
          <span className="hidden sm:inline">My Page</span>
        </button>
        <div className="min-w-0 flex-1 flex items-center gap-2 px-1">
          <Columns2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-display text-sm font-bold text-slate-900 truncate">Test studio · {campaign.name}</span>
        </div>
        {/* Mobile: switch panes */}
        <div className="lg:hidden inline-flex p-0.5 rounded-lg bg-slate-100">
          {(['app', 'log'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPane(p)}
              className={`min-h-[32px] px-3 rounded-md text-xs font-bold cursor-pointer ${
                pane === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {p === 'app' ? 'App' : 'Log'}
            </button>
          ))}
        </div>
        {campaign.appUrl && !blocked && (
          <button
            type="button"
            onClick={() => {
              setAppLoaded(false);
              setAppKey((k) => k + 1);
            }}
            className={`${tool} hidden sm:inline-flex`}
            title="Reload the app"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        )}
        {campaign.appUrl && (
          <a href={appUrl} target="_blank" rel="noopener noreferrer" className={`${tool} hidden sm:inline-flex`} title="Open the app in a new tab">
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
        <button
          type="button"
          onClick={() => void popOutLogWindow(campaign.id)}
          className={`${tool} hidden lg:inline-flex`}
          title="Float the log form instead"
        >
          <PictureInPicture2 className="w-4 h-4" />
        </button>
      </div>
      <CampaignClockStrip campaignId={campaign.id} />

      {showRules && (
        <RulesOverlayModal
          campaign={campaign}
          continueLabel="Start testing"
          onBack={() => onNavigate(`/campaign/${campaign.id}`)}
          onContinue={() => {
            sessionStorage.setItem(rulesKey, '1');
            setShowRules(false);
          }}
        />
      )}

      {/* Panes */}
      <div className="flex-1 min-h-0 flex">
        <div className={`min-w-0 flex-1 ${pane === 'app' ? 'block' : 'hidden'} lg:block`}>{appPane}</div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize log panel"
          onPointerDown={(e) => {
            e.preventDefault();
            dragging.current = true;
            setIsDragging(true);
          }}
          className="hidden lg:flex w-2 cursor-col-resize items-center justify-center bg-slate-100 hover:bg-emerald-100 border-x border-slate-200"
        >
          <span className="w-0.5 h-8 rounded-full bg-slate-300" />
        </div>
        <div
          className={`${pane === 'log' ? 'block' : 'hidden'} lg:block w-full shrink-0 lg:w-[var(--log-w)] bg-[#F8FAFC]`}
          style={{['--log-w' as string]: `${logWidth}px`}}
        >
          <iframe title="Log a test" name="tp-compact" src={logSrc} allow="display-capture; clipboard-read; clipboard-write" className="w-full h-full border-0 block" />
        </div>
        {/* While dragging, stop the iframes from eating pointer events. */}
        {isDragging && <div className="fixed inset-0 z-50 cursor-col-resize" />}
      </div>
    </div>
  );
}

function Notice({title, body, action}: {title: string; body: string; action?: React.ReactNode}) {
  return (
    <div className="h-full flex items-center justify-center p-6">
      <div className="max-w-sm text-center space-y-3">
        <div className="font-display text-lg font-bold text-slate-900">{title}</div>
        <p className="text-sm text-slate-600">{body}</p>
        {action}
      </div>
    </div>
  );
}
