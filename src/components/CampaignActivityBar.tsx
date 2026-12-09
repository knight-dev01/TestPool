import {
  Bell,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  GitBranch,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {saveCampaignApi} from '../lib/api.ts';
import {
  createEvidenceDriveFolder,
  getGoogleAccessToken,
} from '../lib/googleWorkspace.ts';
import type {Campaign} from '../types/testpool.ts';

interface CampaignActivityBarProps {
  campaign: Campaign;
  isAdmin: boolean;
  onCampaignUpdated: (updated: Campaign) => void;
}

function readSeenKey(campaignId: string): string {
  return `tp_seen_notif_${campaignId}`;
}

export function CampaignActivityBar({
  campaign,
  isAdmin,
  onCampaignUpdated,
}: CampaignActivityBarProps) {
  const [openFeed, setOpenFeed] = useState(false);
  const [openHistory, setOpenHistory] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState('');

  const [lastSeenIso, setLastSeenIso] = useState<string>(() => {
    try {
      return localStorage.getItem(readSeenKey(campaign.id)) || '';
    } catch {
      return '';
    }
  });

  const notifications = campaign.notifications ?? [];
  const versionHistory = campaign.versionHistory ?? [];
  const hasWorkspaceToken = Boolean(getGoogleAccessToken());

  const unreadCount = useMemo(() => {
    if (!lastSeenIso) return notifications.length;
    return notifications.filter((n) => n.createdAt > lastSeenIso).length;
  }, [notifications, lastSeenIso]);

  function handleToggleFeed() {
    const next = !openFeed;
    setOpenFeed(next);
    if (next) {
      setOpenHistory(false);
      const now = new Date().toISOString();
      setLastSeenIso(now);
      try {
        localStorage.setItem(readSeenKey(campaign.id), now);
      } catch {
        // ignore storage errors
      }
    }
  }

  async function handleCreateSharedFolder() {
    setCreatingFolder(true);
    setFolderError('');
    try {
      const folder = await createEvidenceDriveFolder(campaign.name);
      const res = await saveCampaignApi(campaign.id, {
        googleDriveFolderId: folder.id,
        googleDriveFolderUrl: folder.webViewLink,
      });
      onCampaignUpdated(res.campaign);
    } catch (err) {
      setFolderError(
        err instanceof Error
          ? err.message
          : 'Connect Google in Admin first to create a Drive folder',
      );
    } finally {
      setCreatingFolder(false);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 spring-card">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 flex items-center justify-center shrink-0">
            <FolderOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Shared Evidence Drive &amp; Activity Feed
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {campaign.googleDriveFolderUrl
                ? 'Team members with Drive folder authority receive Google Drive notifications when proof is uploaded, plus real-time logs below.'
                : 'Every test log requires a Google Drive evidence link. Link a Shared Drive folder in Settings for centralized team notifications.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {campaign.googleDriveFolderUrl ? (
            <a
              href={campaign.googleDriveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap spring-btn"
            >
              Open Evidence Drive
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            isAdmin &&
            hasWorkspaceToken && (
              <button
                type="button"
                disabled={creatingFolder}
                onClick={() => void handleCreateSharedFolder()}
                className="min-h-[38px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn disabled:opacity-50"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {creatingFolder
                  ? 'Creating Folder...'
                  : 'Create Evidence Folder'}
              </button>
            )
          )}

          <button
            type="button"
            onClick={handleToggleFeed}
            className={`min-h-[38px] px-3.5 py-1.5 border rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              openFeed
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Activity ({notifications.length})
            {unreadCount > 0 && !openFeed && (
              <span className="font-mono-num text-[11px] font-bold text-amber-700">
                · {unreadCount} new
              </span>
            )}
            {openFeed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setOpenHistory(!openHistory);
              setOpenFeed(false);
            }}
            className={`min-h-[38px] px-3.5 py-1.5 border rounded-xl text-xs font-semibold font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              openHistory
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />v{campaign.version ?? 1}
          </button>
        </div>
      </div>

      {folderError && (
        <p className="text-xs font-medium text-rose-600">{folderError}</p>
      )}

      {openFeed && (
        <div className="pt-3 border-t border-slate-200 space-y-2 spring-enter">
          <div className="text-xs font-bold text-slate-700">
            Recent Evidence &amp; Campaign Updates
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No activity recorded yet. Submitting a test case with a Drive link
              will appear here immediately.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50 max-h-60 overflow-y-auto">
              {notifications.slice(0, 20).map((n) => (
                <li
                  key={n.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900">
                      {n.message}
                    </span>
                    <div className="font-mono-num text-[11px] text-slate-500 mt-0.5">
                      {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {n.driveUrl && (
                    <a
                      href={n.driveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      Open Proof
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {openHistory && (
        <div className="pt-3 border-t border-slate-200 space-y-2 spring-enter">
          <div className="text-xs font-bold text-slate-700">
            Campaign Version History (Current v{campaign.version ?? 1})
          </div>
          {versionHistory.length === 0 ? (
            <p className="text-xs text-slate-500">
              v{campaign.version ?? 1} · Initial campaign setup
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50 max-h-56 overflow-y-auto">
              {versionHistory.map((entry) => (
                <li
                  key={`${entry.version}-${entry.updatedAt}`}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono-num font-bold text-slate-900 mr-2">
                      v{entry.version}
                    </span>
                    <span className="text-slate-700">{entry.summary}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      By {entry.updatedBy}
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                    {new Date(entry.updatedAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
