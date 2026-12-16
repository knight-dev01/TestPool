import {CheckCircle2, ExternalLink, HardDrive} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  type CompanyDriveStatus,
  connectCompanyDriveApi,
  disconnectCompanyDriveApi,
  getCompanyDriveApi,
} from '../lib/api.ts';

const RESULT_TEXT: Record<string, {ok: boolean; text: string}> = {
  connected: {ok: true, text: 'Company Drive connected.'},
  cancelled: {ok: false, text: 'Connection cancelled.'},
  missing_access: {ok: false, text: 'Drive access was not granted. Try again and allow it.'},
  error: {ok: false, text: 'Could not connect. Try again.'},
};

// What to fix for the common failure codes.
const REASON_HINT: Record<string, string> = {
  google_invalid_client:
    'The Google client ID or secret in Vercel is wrong (they must be from the same OAuth client).',
  google_unauthorized_client: 'The OAuth client must be of type "Web application".',
  google_redirect_uri_mismatch:
    'Add https://testpool-xi.vercel.app/api/drive/callback to the OAuth client redirect URIs.',
  google_invalid_grant: 'The sign-in expired. Try again straight away.',
  state_invalid_or_expired: 'The connect link expired. Try again.',
  oauth_not_configured: 'Add GOOGLE_OAUTH_CLIENT_ID and _SECRET in Vercel, then redeploy.',
  drive_box_unticked: 'Tick the Google Drive box on the Google screen.',
  access_denied: 'Google blocked or you cancelled. Add the account as a test user or publish the app.',
  save_failed: 'Connected to Google but saving failed. Try again.',
};

/**
 * Admin: connect the company Google Drive that receives testers' evidence.
 * Testers never get access to it; TestPool files each upload into
 * TestPool / Campaign / Tester / Day N.
 */
export function CompanyDriveCard({
  onStatus,
  product = 'testpool',
}: {
  onStatus?: (status: CompanyDriveStatus) => void;
  /** Wording for where it's shown; the connection itself is the company's, shared. */
  product?: 'testpool' | 'workpool';
}) {
  const [status, setStatus] = useState<CompanyDriveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ok: boolean; text: string} | null>(null);

  useEffect(() => {
    // Result of the Google redirect (?drive=connected), shown once.
    const params = new URLSearchParams(window.location.search);
    const result = params.get('drive');
    if (result) {
      const reason = params.get('reason') || '';
      const base = RESULT_TEXT[result] ?? RESULT_TEXT.error;
      const hint = REASON_HINT[reason];
      setNotice({
        ok: base.ok,
        text: base.ok ? base.text : `${base.text}${hint ? ` ${hint}` : ''}${reason ? ` (${reason})` : ''}`,
      });
      params.delete('drive');
      params.delete('reason');
      const qs = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`,
      );
    }
    let active = true;
    getCompanyDriveApi()
      .then((s) => {
        if (!active) return;
        setStatus(s);
        onStatus?.(s);
      })
      .catch(() => active && setStatus(null));
    return () => {
      active = false;
    };
  }, [onStatus]);

  async function handleConnect() {
    setBusy(true);
    setNotice(null);
    try {
      window.location.assign(await connectCompanyDriveApi(window.location.pathname));
    } catch (err) {
      setNotice({ok: false, text: err instanceof Error ? err.message : 'Could not connect'});
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setBusy(true);
    try {
      await disconnectCompanyDriveApi();
      const next = {...(status as CompanyDriveStatus), connected: false, email: '', folderUrl: ''};
      setStatus(next);
      onStatus?.(next);
      setNotice({ok: true, text: 'Disconnected. Files stay in Drive.'});
    } catch (err) {
      setNotice({ok: false, text: err instanceof Error ? err.message : 'Could not disconnect'});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <HardDrive className="w-4 h-4 text-slate-900" />
        <span className="text-sm font-bold text-slate-900">
          {product === 'workpool' ? 'Company Google Drive' : 'Company evidence Drive'}
        </span>
        {status?.connected && (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
            Connected
          </span>
        )}
        {status?.configured && !status.connected && (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
            Not connected
          </span>
        )}
      </div>
      <p className="text-xs text-slate-600">
        {product === 'workpool'
          ? 'Proof files go to the Workpool folder (Workpool / board / person) and the “Workpool - All Boards” sheet lives there too. One connection for the company, shared with TestPool; it stays connected until someone disconnects it.'
          : 'Testers upload evidence here, sorted by campaign, tester and day. They can\'t open the folder. It stays connected until someone disconnects it.'}
      </p>
      {status?.configured && !status.connected && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <strong>Drive is disconnected.</strong>{' '}
          {product === 'workpool'
            ? 'File proof uploads and Google Sheet updates are paused. Links still work. Connect again to resume.'
            : 'Evidence uploads and automatic Google Sheet sync are paused. Connect again to resume.'}
        </div>
      )}

      {!status ? (
        <div className="text-xs text-slate-500">Checking…</div>
      ) : !status.configured ? (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Not set up on the server yet. Add the Google OAuth client to Vercel (see README).
        </div>
      ) : status.connected ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-800 truncate max-w-[220px]">
            {status.email || 'Google account'}
          </span>
          {status.folderUrl && (
            <a
              href={status.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 spring-btn"
            >
              Open folder
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDisconnect()}
            className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConnect()}
          className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer spring-btn disabled:opacity-50"
        >
          <HardDrive className="w-4 h-4" />
          {busy ? 'Opening Google…' : 'Connect company Drive'}
        </button>
      )}

      {notice && (
        <p
          className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
            notice.ok ? 'text-emerald-700' : 'text-rose-600'
          }`}
        >
          {notice.ok && <CheckCircle2 className="w-4 h-4" />}
          {notice.text}
        </p>
      )}
    </div>
  );
}
