import {ExternalLink, FileSpreadsheet, RefreshCw} from 'lucide-react';
import {useState} from 'react';
import {saveCampaignApi} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  createCampaignSpreadsheet,
  getGoogleAccessToken,
  writeCampaignToSpreadsheet,
} from '../lib/googleWorkspace.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {ConfirmSyncModal} from './ConfirmSyncModal.tsx';
import {GoogleConnectControl} from './GoogleSignInButton.tsx';

interface GoogleSheetSyncBarProps {
  campaign: Campaign;
  summary: CampaignSummary;
  onCampaignUpdated: (updated: Campaign) => void;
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
  const [confirmMode, setConfirmMode] = useState<'create' | 'sync' | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function handleConfirm() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (confirmMode === 'create') {
        const created = await createCampaignSpreadsheet(campaign, summary);
        const saved = await saveCampaignApi(campaign.id, {
          googleSheetId: created.spreadsheetId,
          googleSheetUrl: created.spreadsheetUrl,
        });
        onCampaignUpdated(saved.campaign);
        setStatus('Google Sheet created and synced.');
      } else if (confirmMode === 'sync' && campaign.googleSheetId) {
        await writeCampaignToSpreadsheet(
          campaign.googleSheetId,
          campaign,
          summary,
        );
        setStatus('Scores and payouts synced to Google Sheet.');
      }
      setConfirmMode(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sync failed');
      setConfirmMode(null);
    } finally {
      setBusy(false);
    }
  }

  // Company spreadsheet sync is for the campaign's admin only.
  if (!isCompanyAdmin) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Google Drive & Sheets Sync
            </div>
            <p className="text-xs text-slate-500">
              {campaign.googleSheetUrl
                ? 'Linked to a Google Sheet in your Drive for live score & payout backups.'
                : 'Export and sync Payouts, Logs, and Rules directly to a Google Sheet.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!connected ? (
            <GoogleConnectControl
              compact
              onAuthChange={(isConn) => setConnected(isConn)}
            />
          ) : campaign.googleSheetId && campaign.googleSheetUrl ? (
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
                onClick={() => setConfirmMode('sync')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Payouts
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmMode('create')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Create Google Sheet
            </button>
          )}
        </div>
      </div>

      {status && (
        <p className="text-xs font-medium text-emerald-700 mt-3">{status}</p>
      )}
      {error && (
        <p className="text-xs font-medium text-rose-600 mt-3">{error}</p>
      )}

      {confirmMode && (
        <ConfirmSyncModal
          title={
            confirmMode === 'create'
              ? 'Create Google Sheet in Drive?'
              : 'Update Linked Google Sheet?'
          }
          description={
            confirmMode === 'create'
              ? `This will create a new spreadsheet titled "TestPool - ${campaign.name}" in your Google Drive and populate Payouts, Logs, and Rules.`
              : `This will refresh the Payouts, Logs, and Rules tabs in "TestPool - ${campaign.name}" with the latest calculated scores and payouts.`
          }
          confirmLabel={
            confirmMode === 'create' ? 'Create & Sync' : 'Confirm Sync'
          }
          busy={busy}
          onConfirm={() => void handleConfirm()}
          onCancel={() => setConfirmMode(null)}
        />
      )}
    </div>
  );
}
