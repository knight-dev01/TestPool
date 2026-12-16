import {ExternalLink, FileSpreadsheet, RefreshCw} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {createCampaignSheetApi, getCompanyDriveApi, saveCampaignApi, syncCampaignSheetApi} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  createCampaignSpreadsheet,
  getGoogleAccessToken,
} from '../lib/googleWorkspace.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {ConfirmSyncModal} from './ConfirmSyncModal.tsx';
import {GoogleConnectControl} from './GoogleSignInButton.tsx';

interface GoogleSheetSyncBarProps {
  campaign: Campaign;
  summary: CampaignSummary;
  onCampaignUpdated: (updated: Campaign) => void;
}

/** "just now", "12 min ago", or a full timestamp for old syncs. */
function formatSyncedAt(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diff = Date.now() - then;
  if (diff < 45_000) return 'just now';
  if (diff < 60 * 60_000) return `${Math.max(1, Math.round(diff / 60_000))} min ago`;
  return new Date(iso).toLocaleString();
}

export function GoogleSheetSyncBar({
  campaign,
  summary,
  onCampaignUpdated,
}: GoogleSheetSyncBarProps) {
  const {user} = useAuth();
  const isCompanyAdmin = Boolean(
    user && user.accountRole === 'admin' && (campaign.canManage ?? campaign.ownerId === user.uid),
  );
  const [connected, setConnected] = useState(() =>
    Boolean(getGoogleAccessToken()),
  );
  // The company Drive (server-side, refresh token) is the lasting connection;
  // the browser sign-in above lives in memory only and is just a fallback.
  const [companyDrive, setCompanyDrive] = useState<{configured: boolean; connected: boolean} | null>(null);
  useEffect(() => {
    let active = true;
    getCompanyDriveApi()
      .then((s) => active && setCompanyDrive(s))
      .catch(() => active && setCompanyDrive(null));
    return () => {
      active = false;
    };
  }, []);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const pollBusy = useRef(false);
  const onUpdated = useRef(onCampaignUpdated);
  onUpdated.current = onCampaignUpdated;

  const autoSync = campaign.sheetAutoSync !== false;

  // Poll the server while auto-sync is on. The server only writes when there
  // are new changes, so most polls are a cheap no-op.
  useEffect(() => {
    if (!isCompanyAdmin || !campaign.googleSheetId || !autoSync) return;
    let active = true;
    async function poll() {
      if (pollBusy.current) return;
      pollBusy.current = true;
      try {
        const res = await syncCampaignSheetApi(campaign.id);
        if (!active) return;
        onUpdated.current(res.campaign);
        setError(res.campaign.sheetSyncError || '');
      } catch {
        // Keep the last good state; the next poll retries.
      } finally {
        pollBusy.current = false;
      }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isCompanyAdmin, campaign.id, campaign.googleSheetId, autoSync]);

  async function handleCreate() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      // Prefer creating the sheet in the company Drive (server-side) so the
      // auto-sync token owns it; fall back to the browser sign-in flow.
      try {
        const saved = await createCampaignSheetApi(campaign.id);
        onCampaignUpdated(saved);
        setStatus('Google Sheet created in the company Drive. Auto-sync is on.');
      } catch {
        const created = await createCampaignSpreadsheet(campaign, summary);
        const saved = await saveCampaignApi(campaign.id, {
          googleSheetId: created.spreadsheetId,
          googleSheetUrl: created.spreadsheetUrl,
          sheetAutoSync: true,
        });
        onCampaignUpdated(saved.campaign);
        setStatus('Google Sheet created. Auto-sync is on.');
      }
      setConfirmCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sync failed');
      setConfirmCreate(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncNow() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const res = await syncCampaignSheetApi(campaign.id, {force: true});
      onCampaignUpdated(res.campaign);
      if (res.synced) {
        setStatus('Scores and payouts synced to Google Sheet.');
      } else {
        setError(res.campaign.sheetSyncError || 'Could not sync the sheet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sync failed');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAutoSync(next: boolean) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const saved = await saveCampaignApi(campaign.id, {sheetAutoSync: next});
      onCampaignUpdated(saved.campaign);
      if (next) {
        const res = await syncCampaignSheetApi(campaign.id, {force: true});
        onCampaignUpdated(res.campaign);
        setStatus(
          res.synced
            ? 'Auto-sync on. Changes now sync automatically.'
            : 'Auto-sync on. See the message below if it could not sync.',
        );
        if (!res.synced && res.campaign.sheetSyncError) {
          setError(res.campaign.sheetSyncError);
        }
      } else {
        setStatus('Auto-sync paused. Use Sync now to update the sheet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update auto-sync');
    } finally {
      setBusy(false);
    }
  }

  // Company spreadsheet sync is for the campaign's admin only.
  if (!isCompanyAdmin) return null;

  const linked = Boolean(campaign.googleSheetId && campaign.googleSheetUrl);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Google Drive &amp; Sheets Sync
            </div>
            <p className="text-xs text-slate-500">
              {linked
                ? 'One shared sheet for all campaigns in your company Drive. This campaign has its own Payouts, Logs, and Rules tabs.'
                : 'One shared sheet for all campaigns: each campaign gets its own Payouts, Logs, and Rules tabs.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {linked ? (
            <>
              <a
                href={campaign.googleSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                Open Sheet
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSyncNow()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Sync now
              </button>
            </>
          ) : !connected && !companyDrive?.connected ? (
            <GoogleConnectControl
              compact
              onAuthChange={(isConn) => setConnected(isConn)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setConfirmCreate(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Create Google Sheet
            </button>
          )}
        </div>
      </div>

      {companyDrive?.configured && !companyDrive.connected && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <strong>Company Drive is disconnected.</strong> {linked ? 'Automatic sync is paused. ' : ''}Reconnect it on the admin
          home (Google Drive &amp; Sheets) so evidence uploads and sheet sync keep working without signing in again.
        </p>
      )}
      {linked && (
        <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSync}
              disabled={busy}
              onChange={(e) => void toggleAutoSync(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
            />
            Auto-sync changes to this sheet
          </label>
          <span className="text-[11px] text-slate-500">
            {campaign.sheetSyncError
              ? campaign.sheetSyncError
              : campaign.sheetSyncedAt
                ? `Last synced ${formatSyncedAt(campaign.sheetSyncedAt)}`
                : autoSync
                  ? 'Waiting for the first sync…'
                  : 'Auto-sync is paused'}
          </span>
        </div>
      )}

      {status && (
        <p className="text-xs font-medium text-emerald-700 mt-3">{status}</p>
      )}
      {error && (
        <p className="text-xs font-medium text-rose-600 mt-3">{error}</p>
      )}

      {confirmCreate && (
        <ConfirmSyncModal
          title="Create Google Sheet in Drive?"
          description="This will create (or reuse) your company's one shared TestPool sheet in the company Drive and add this campaign's Payouts, Logs, and Rules tabs to it."
          confirmLabel="Create & Sync"
          busy={busy}
          onConfirm={() => void handleCreate()}
          onCancel={() => setConfirmCreate(false)}
        />
      )}
    </div>
  );
}
