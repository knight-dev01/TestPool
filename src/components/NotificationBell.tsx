import {Bell, BellRing} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {fetchCampaigns} from '../lib/api.ts';
import {getAuthToken, useAuth} from '../lib/auth.ts';
import {isCompactWindow} from '../lib/sideBySide.ts';
import type {CampaignNotification} from '../types/testpool.ts';

interface BellItem {
  id: string;
  campaignId: string;
  campaignName: string;
  message: string;
  type: CampaignNotification['type'];
  actorName: string;
  createdAt: string;
}

const SEEN_KEY = 'testpool:bell-seen';

function loadSeen(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSeen(seen: Record<string, string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // ignore
  }
}

async function browserNotify(title: string, body: string, url: string): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) {
      await reg.showNotification(title, {
        body,
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        tag: `testpool-${Date.now()}`,
        data: {url},
      });
      return;
    }
    new Notification(title, {body, icon: '/favicon.ico'});
  } catch {
    // notifications are best-effort
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/**
 * Subscribes this browser for closed-tab Web Push (self-hosted VAPID) and
 * registers the subscription with the server. Idempotent.
 */
async function syncPushSubscription(): Promise<boolean> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (!keyRes.ok) return false;
    const {publicKey} = (await keyRes.json()) as {publicKey: string | null};
    if (!publicKey) return false;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }
    const token = await getAuthToken();
    if (!token) return false;
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({subscription: sub.toJSON()}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function removePushSubscription(): Promise<boolean> {
  try {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return true;
    const endpoint = sub.endpoint;
    const token = await getAuthToken();
    if (token) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
        body: JSON.stringify({endpoint}),
      }).catch(() => {});
    }
    return await sub.unsubscribe();
  } catch {
    return false;
  }
}

/**
 * In-app notification centre + optional browser notifications, built only on
 * campaign activity the server already stores — no external email/push
 * service. Polls every 30s while signed in; new events (admin responses,
 * duplicate flags, new logs, updates) badge the bell and, when browser
 * notifications are enabled, raise a system notification.
 */
export function NotificationBell({onNavigate}: {onNavigate: (path: string) => void}) {
  const {user} = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BellItem[]>([]);
  const [seen, setSeen] = useState<Record<string, string>>(loadSeen);
  const [perm, setPerm] = useState<string>(
    'Notification' in window ? Notification.permission : 'unsupported',
  );
  const [subscribed, setSubscribed] = useState(false);
  const notifiedRef = useRef<Set<string> | null>(null);
  const pollingRef = useRef(false);

  // If notifications were already granted, make sure this browser has a
  // Web Push subscription registered (covers closed-tab delivery).
  useEffect(() => {
    if (!user || !('Notification' in window) || Notification.permission !== 'granted') return;
    let active = true;
    void syncPushSubscription().then((ok) => {
      if (active) setSubscribed(ok);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function poll() {
      if (pollingRef.current) return;
      pollingRef.current = true;
      try {
        const campaigns = await fetchCampaigns();
        if (!active) return;
        const flat: BellItem[] = campaigns
          .flatMap((c) =>
            (c.notifications ?? []).map((n) => ({
              id: n.id,
              campaignId: c.id,
              campaignName: c.name,
              message: n.message,
              type: n.type,
              actorName: n.actorName,
              createdAt: n.createdAt,
            })),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const ids = new Set(flat.map((i) => i.id));
        if (notifiedRef.current === null) {
          notifiedRef.current = ids;
        } else {
          const fresh = flat.filter(
            (i) => !notifiedRef.current!.has(i.id) && i.actorName !== (user?.name ?? ''),
          );
          for (const item of fresh) {
            void browserNotify(
              'TestPool — something changed',
              `${item.campaignName}: ${item.message}`,
              `/campaign/${item.campaignId}`,
            );
          }
          notifiedRef.current = ids;
        }
        setItems(flat.slice(0, 30));
      } catch {
        // keep last good list
      } finally {
        pollingRef.current = false;
      }
    }
    void poll();
    const t = window.setInterval(() => void poll(), 30_000);
    return () => {
      active = false;
      window.clearInterval(t);
    };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user || isCompactWindow()) return null;

  const unread = items.filter((i) => i.createdAt > (seen[i.campaignId] ?? ''));

  function markAllSeen() {
    const now = new Date().toISOString();
    const next = {...seen};
    for (const i of items) next[i.campaignId] = now;
    setSeen(next);
    saveSeen(next);
  }

  function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next) markAllSeen();
  }

  async function enableBrowserNotifications() {
    if (!('Notification' in window)) {
      setPerm('unsupported');
      return;
    }
    const result = await Notification.requestPermission();
    setPerm(result);
    if (result === 'granted') {
      const ok = await syncPushSubscription();
      setSubscribed(ok);
      void browserNotify(
        'TestPool notifications on',
        'You’ll be notified here when campaigns change — including admin responses.',
        '/',
      );
    }
  }

  async function disableBrowserPush() {
    const ok = await removePushSubscription();
    if (ok) setSubscribed(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label={unread.length > 0 ? `Notifications (${unread.length} new)` : 'Notifications'}
        title="Notifications"
        className={`relative w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors ${
          open
            ? 'border-slate-900 bg-slate-900 text-white'
            : unread.length > 0
              ? 'border-amber-300 bg-amber-50 text-amber-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        {unread.length > 0 ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
        {unread.length > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-11 z-50 w-[min(92vw,340px)] bg-white border border-slate-200 rounded-2xl shadow-xl p-3 space-y-2 spring-enter">
            <div className="text-xs font-bold text-slate-900">Notifications</div>
            {items.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                Nothing yet. Admin responses, new logs and campaign changes will land here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onNavigate(`/campaign/${i.campaignId}`);
                      }}
                      className="w-full text-left py-2 cursor-pointer group"
                    >
                      <span className="block text-xs text-slate-800 group-hover:underline">
                        <span className="font-semibold">{i.campaignName}:</span> {i.message}
                      </span>
                      <span className="block text-[11px] text-slate-400 mt-0.5">
                        {new Date(i.createdAt).toLocaleString()}
                        {i.type === 'admin_comment' ? ' · Admin response' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-2 border-t border-slate-100">
              {perm === 'granted' ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-emerald-700">
                    {subscribed
                      ? 'Browser push is on — notifications arrive even with TestPool closed.'
                      : 'Browser notifications are on for open tabs. Push subscription could not be registered on this browser.'}
                  </p>
                  {subscribed && (
                    <button
                      type="button"
                      onClick={() => void disableBrowserPush()}
                      className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer"
                    >
                      Turn off browser push
                    </button>
                  )}
                </div>
              ) : perm === 'denied' ? (
                <p className="text-[11px] text-slate-500">
                  Browser notifications are blocked for this site in your browser settings.
                </p>
              ) : perm === 'unsupported' ? (
                <p className="text-[11px] text-slate-500">
                  This browser doesn’t support notifications — the bell above still works.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => void enableBrowserNotifications()}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Enable browser notifications
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
