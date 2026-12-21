import {getAuthToken, refreshCurrentUser} from './auth.ts';
import {removeCampaignFromStorage, saveCachedCampaign} from './storage.ts';
import {trashSpreadsheet} from './googleWorkspace.ts';
import type {AssistantChatMessage, AssistantReply} from './assistantTypes.ts';
import type {
  AuthUser,
  Campaign,
  CampaignJoinPreview,
  CompanyContact,
  CompanyLine,
  LinkPreview,
  PublicInvitePreview,
  TestLog,
  TestSeverity,
  Tester,
} from '../types/testpool.ts';

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {error?: string};
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

async function authHeaders(extra?: Record<string, string>): Promise<HeadersInit> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {...(extra || {})};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchCampaigns(): Promise<Campaign[]> {
  const res = await fetch('/api/campaigns', {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to load campaigns'));
  }
  const data = (await res.json()) as {campaigns: Campaign[]};
  data.campaigns.forEach(saveCachedCampaign);
  return data.campaigns;
}

export async function fetchCampaign(id: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(id)}`, {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Campaign not found'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data.campaign;
}

export async function lookupInvitePreview(
  code: string,
): Promise<CampaignJoinPreview> {
  const res = await fetch(`/api/join/${encodeURIComponent(code)}`, {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Invite code not found'));
  }
  const data = (await res.json()) as {preview: CampaignJoinPreview};
  return data.preview;
}

export async function fetchPublicInvitePreview(
  code: string,
): Promise<PublicInvitePreview> {
  const res = await fetch(`/api/public/invite/${encodeURIComponent(code)}`);
  if (!res.ok) {
    throw new Error(await parseError(res, 'Invite link not found'));
  }
  const data = (await res.json()) as {invite: PublicInvitePreview};
  return data.invite;
}

export async function joinCampaignApi(payload: {
  campaignId?: string;
  inviteCode?: string;
  name?: string;
}): Promise<{campaign: Campaign; tester?: Tester; isOwner?: boolean}> {
  const res = await fetch('/api/join', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to join campaign'));
  }
  const data = (await res.json()) as {
    campaign: Campaign;
    tester?: Tester;
    isOwner?: boolean;
  };
  saveCachedCampaign(data.campaign);
  // Joining tags this tester with the campaign's company server-side; refresh
  // the signed-in user so company settings (e.g. hidden money) apply now.
  void refreshCurrentUser();
  return data;
}

export async function saveCampaignApi(
  id: string,
  payload: Partial<Campaign>,
): Promise<{campaign: Campaign}> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to save campaign'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data;
}

/** Delete a log; its evidence goes to the company Drive trash. */
export async function deleteLogApi(
  campaignId: string,
  logId: string,
): Promise<{campaign: Campaign; evidenceNotTrashed?: number}> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/admin-action`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({action: 'delete_log', logId}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete the log'));
  return (await res.json()) as {campaign: Campaign; evidenceNotTrashed?: number};
}

/** Delete several logs at once; their evidence goes to the company Drive trash. */
/** Whether Poolie (the admin assistant) has an AI provider set up. */
export async function assistantStatusApi(): Promise<{enabled: boolean; name: string}> {
  const res = await fetch('/api/assistant/status', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Could not reach the assistant'));
  return (await res.json()) as {enabled: boolean; name: string};
}

/** The AI provider's chat models Poolie can use (admins). */
export async function assistantModelsApi(): Promise<{
  enabled: boolean;
  defaultModel: string;
  /** True when AI_MODEL is empty and the default was picked automatically. */
  autoModel?: boolean;
  models: {id: string; tools?: boolean}[];
  error?: string;
}> {
  const res = await fetch('/api/assistant/models', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Could not load the models'));
  return res.json();
}

/** Times one AI model with a tiny request (seconds to answer). */
export async function assistantPingApi(model?: string): Promise<{model: string; seconds: number}> {
  const res = await fetch('/api/assistant/ping', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(model ? {model} : {}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'The speed test failed'));
  return res.json();
}

/** One chat turn with Poolie for a campaign; model = the admin's pick (empty = the default). */
export async function askAssistantApi(campaignId: string, messages: AssistantChatMessage[], model?: string): Promise<AssistantReply> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/assistant`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({messages, ...(model ? {model} : {})}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'The assistant could not answer'));
  return (await res.json()) as AssistantReply;
}

export async function deleteLogsApi(
  campaignId: string,
  logIds: string[],
): Promise<{campaign: Campaign; evidenceNotTrashed?: number}> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/admin-action`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({action: 'delete_logs', logIds}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete the logs'));
  return (await res.json()) as {campaign: Campaign; evidenceNotTrashed?: number};
}

export async function runAdminActionApi(
  campaignId: string,
  payload: {
    action:
      | 'toggle_duplicate'
      | 'toggle_accept'
      | 'update_severity'
      | 'toggle_lock'
      | 'delete_log'
      | 'set_admin_comment'
      | 'set_manual_xp'
      | 'review_log'
      | 'approve_all_pending'
      | 'delete_logs'
      | 'import_tasks'
      | 'set_qat_note'
      | 'toggle_qat_passfail'
      | 'toggle_own_cases'
      | 'toggle_auto_approve_imported'
      | 'review_claim'
      | 'link_logs'
      | 'set_retention'
      | 'approve_logs'
      | 'unapprove_logs'
      | 'set_fix_status'
      | 'set_gap_register'
      | 'clear_gap_register';
    logId?: string;
    logIds?: string[];
    severity?: TestSeverity;
    manualXp?: number | null;
    comment?: string;
    decision?: 'approve' | 'reject' | 'changes';
    tasks?: unknown[];
    source?: unknown;
    taskId?: string;
    archiveAfterDays?: number;
    deleteAfterArchiveDays?: number;
    testerId?: string;
    date?: string;
    additions?: number;
    links?: {logId: string; taskId: string}[];
    fixStatus?: string | null;
    register?: string;
    entries?: {logId: string; ref: string; phase?: string}[];
    /** Set when the admin confirmed a change Poolie proposed (shown in each log's history). */
    via?: 'assistant';
  },
): Promise<Campaign> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/admin-action`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await parseError(res, 'Admin action failed'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data.campaign;
}

export async function cloneCampaignApi(
  sourceId: string,
  payload: {
    name: string;
    startDate: string;
    endDate: string;
    ownerName?: string;
  },
): Promise<Campaign> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(sourceId)}/clone`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to clone campaign'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data.campaign;
}

export async function submitLogApi(
  payload: Partial<TestLog> & {
    campaignId: string;
    testerName: string;
    /** All uploaded evidence file ids (company Drive mode). */
    evidenceFileIds?: string[];
  },
): Promise<{campaign: Campaign; log: TestLog}> {
  const res = await fetch('/api/log', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to submit test log'));
  }
  const data = (await res.json()) as {campaign: Campaign; log: TestLog};
  saveCachedCampaign(data.campaign);
  return data;
}

/** Reply to the admin's response on your own submission. */
export async function replyToAdminApi(
  campaignId: string,
  logId: string,
  reply: string,
): Promise<{campaign: Campaign; log: TestLog}> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/log/${encodeURIComponent(logId)}/reply`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({reply}),
    },
  );
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to send reply'));
  }
  const data = (await res.json()) as {campaign: Campaign; log: TestLog};
  saveCachedCampaign(data.campaign);
  return data;
}

/**
 * Deletes the campaign everywhere: TestPool, its Drive evidence folder and
 * its Google Sheet (both moved to the Drive trash). Returns notes about
 * anything that could not be removed, for the admin to clear by hand.
 */
export async function deleteCampaignApi(
  campaign: {id: string; googleSheetId?: string; googleSheetUrl?: string},
): Promise<string[]> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaign.id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to delete campaign'));
  }
  removeCampaignFromStorage(campaign.id);
  const data = (await res.json().catch(() => ({}))) as {
    cleanup?: {
      driveFolder: string;
      looseFailed: number;
      sheet: string;
      folderUrl?: string;
    };
  };
  const c = data.cleanup;
  const notes: string[] = [];
  if (!c) return notes;
  if (c.driveFolder === 'failed') {
    notes.push(
      `The evidence folder in your company Drive couldn't be removed. Delete it in Drive${c.folderUrl ? `: ${c.folderUrl}` : '.'}`,
    );
  }
  if (c.looseFailed > 0) {
    notes.push(`${c.looseFailed} evidence file${c.looseFailed === 1 ? '' : 's'} in Drive couldn't be removed.`);
  }
  if (c.sheet === 'left' && campaign.googleSheetId) {
    const ok = await trashSpreadsheet(campaign.googleSheetId);
    if (!ok) {
      notes.push(
        `The Google Sheet couldn't be removed (sign in with Google and try again, or delete it yourself)${campaign.googleSheetUrl ? `: ${campaign.googleSheetUrl}` : '.'}`,
      );
    }
  }
  return notes;
}

export type DriveVisibility = 'public' | 'private' | 'not_found' | 'unknown';

export async function checkDriveLinkApi(url: string): Promise<DriveVisibility> {
  const res = await fetch('/api/drive/check', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({url}),
  });
  if (!res.ok) return 'unknown';
  const data = (await res.json()) as {visibility: DriveVisibility};
  return data.visibility;
}

export async function fetchMyStaffApi(): Promise<AuthUser[]> {
  const res = await fetch('/api/admin/staff', {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to load staff accounts'));
  }
  const data = (await res.json()) as {staff: AuthUser[]};
  return data.staff;
}

export async function createStaffAccountApi(payload: {
  name: string;
  email: string;
  password: string;
  campaignId?: string;
}): Promise<{staff: AuthUser; campaign?: Campaign}> {
  const res = await fetch('/api/admin/staff', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to create staff account'));
  }
  const data = (await res.json()) as {staff: AuthUser; campaign?: Campaign};
  if (data.campaign) {
    saveCachedCampaign(data.campaign);
  }
  return data;
}

export async function addStaffToCampaignApi(
  campaignId: string,
  staffUid: string,
): Promise<Campaign> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/add-staff`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({staffUid}),
    },
  );
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to add staff to campaign'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data.campaign;
}

export async function updateProfileApi(payload: {
  name?: string;
  companyName?: string;
  avatarSeed?: string;
  /** Admins only; '' removes it. */
  whatsapp?: string;
}): Promise<AuthUser> {
  const res = await fetch('/api/auth/profile', {
    method: 'PUT',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to update profile'));
  }
  const data = (await res.json()) as {user: AuthUser};
  return data.user;
}

/** Fresh signed-in user, including the company's hide-money setting. */
/** Admins in my company who shared a WhatsApp number (owner first). */
export async function fetchCompanyContactsApi(): Promise<CompanyContact[]> {
  const res = await fetch('/api/company/contacts', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load contacts'));
  return ((await res.json()) as {contacts: CompanyContact[]}).contacts;
}

/** The company WhatsApp line (admins). */
export async function getCompanyLinesApi(): Promise<CompanyLine[]> {
  const res = await fetch('/api/company/whatsapp', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Failed to load the WhatsApp numbers'));
  return ((await res.json()) as {lines: CompanyLine[]}).lines;
}

/** Save the company's labelled WhatsApp numbers (admins); an empty list removes them. */
export async function setCompanyLinesApi(lines: CompanyLine[]): Promise<CompanyLine[]> {
  const res = await fetch('/api/company/whatsapp', {
    method: 'PUT',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({lines}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Failed to save the WhatsApp numbers'));
  return ((await res.json()) as {lines: CompanyLine[]}).lines;
}

export async function fetchMeApi(): Promise<AuthUser> {
  const res = await fetch('/api/auth/me', {
    credentials: 'same-origin',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to load profile'));
  }
  const data = (await res.json()) as {user: AuthUser};
  return data.user;
}

/** Company-wide switch: only admins may call this, and it affects all members. */
export async function setCompanyHideMoneyApi(hidden: boolean): Promise<void> {
  const res = await fetch('/api/company/hide-money', {
    method: 'PUT',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({hidden}),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to save money visibility'));
  }
}

/** Creates the campaign sheet in the company Drive (server-side) and links it. */
export async function createCampaignSheetApi(campaignId: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/sheet`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not create the Google Sheet'));
  }
  const data = (await res.json()) as {campaign: Campaign};
  saveCachedCampaign(data.campaign);
  return data.campaign;
}

/** Ask the server to write the linked sheet now (or on the next poll if dirty). */
export async function syncCampaignSheetApi(
  campaignId: string,
  opts: {force?: boolean} = {},
): Promise<{campaign: Campaign; synced: boolean; reason?: string}> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/sync-sheet`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({force: opts.force === true}),
    },
  );
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to sync Google Sheet'));
  }
  const data = (await res.json()) as {
    campaign: Campaign;
    synced: boolean;
    reason?: string;
  };
  saveCachedCampaign(data.campaign);
  return data;
}

export async function deleteAccountApi(): Promise<void> {
  const res = await fetch('/api/auth/account', {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to delete account'));
  }
}

export async function fetchSuperAdminOverview(): Promise<{
  users: AuthUser[];
  campaigns: Campaign[];
}> {
  const res = await fetch('/api/super-admin/overview', {
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to load super admin overview'));
  }
  return (await res.json()) as {users: AuthUser[]; campaigns: Campaign[]};
}

export async function superAdminDeleteCampaign(campaignId: string): Promise<void> {
  const res = await fetch(`/api/super-admin/campaign/${encodeURIComponent(campaignId)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to delete campaign'));
  }
}


// ------------------------------------------------ company evidence Drive ---

export interface CompanyDriveStatus {
  configured: boolean;
  connected: boolean;
  email: string;
  folderUrl: string;
}

export async function getCompanyDriveApi(): Promise<CompanyDriveStatus> {
  const res = await fetch('/api/drive/company', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Could not load Drive status'));
  return (await res.json()) as CompanyDriveStatus;
}

/** Returns Google's consent page URL; the browser then navigates there. */
export async function connectCompanyDriveApi(returnTo: string): Promise<string> {
  const res = await fetch('/api/drive/company/connect', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({returnTo}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not connect Drive'));
  return ((await res.json()) as {url: string}).url;
}

export async function disconnectCompanyDriveApi(): Promise<void> {
  const res = await fetch('/api/drive/company', {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not disconnect Drive'));
}

export async function getEvidenceTargetApi(
  campaignId: string,
): Promise<'company' | 'link'> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/evidence-target`,
    {headers: await authHeaders()},
  );
  if (!res.ok) return 'link';
  return ((await res.json()) as {mode: 'company' | 'link'}).mode;
}

const PROXY_MAX_BYTES = 4 * 1024 * 1024;

function putToGoogle(
  uploadUrl: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{id: string} | 'network'> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as {id: string});
        } catch {
          reject(new Error('Upload finished but Drive gave no file ID'));
        }
      } else {
        reject(new Error(`Upload failed (${xhr.status}). Try again.`));
      }
    };
    // status 0 = blocked or dropped before a response (e.g. CORS)
    xhr.onerror = () => resolve('network');
    xhr.send(file);
  });
}

/**
 * Uploads one evidence file into the campaign admin's company Drive.
 * The file goes from the browser straight to Google; small files fall back to
 * going through TestPool if the direct upload is blocked.
 */
export async function uploadEvidenceApi(
  campaignId: string,
  file: File,
  date: string,
  onProgress?: (pct: number) => void,
): Promise<{fileId: string}> {
  const res = await fetch('/api/evidence/upload-session', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({
      campaignId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      date,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not start upload'));
  const {uploadUrl, ticket} = (await res.json()) as {uploadUrl: string; ticket: string};

  const direct = await putToGoogle(uploadUrl, file, onProgress);
  if (direct !== 'network') return {fileId: direct.id};

  if (file.size > PROXY_MAX_BYTES) {
    throw new Error('Upload was blocked by the network. Check your connection and try again.');
  }
  const proxied = await fetch('/api/evidence/upload-proxy', {
    method: 'POST',
    headers: await authHeaders({
      'Content-Type': 'application/octet-stream',
      'X-Upload-Url': uploadUrl,
      'X-Upload-Ticket': ticket,
      'X-File-Type': file.type || 'application/octet-stream',
    }),
    body: file,
  });
  if (!proxied.ok) throw new Error(await parseError(proxied, 'Upload failed'));
  onProgress?.(100);
  return {fileId: ((await proxied.json()) as {id: string}).id};
}

/**
 * Uploads one file for a tester's assigned tasks into the company Drive.
 * Same direct-to-Google flow as evidence; accepts any safe file type.
 */
export async function uploadAssignmentFileApi(
  campaignId: string,
  testerId: string | null,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{fileId: string}> {
  const res = await fetch('/api/assignment/upload-session', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({
      campaignId,
      ...(testerId ? {testerId} : {}),
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not start upload'));
  const {uploadUrl, ticket} = (await res.json()) as {uploadUrl: string; ticket: string};

  const direct = await putToGoogle(uploadUrl, file, onProgress);
  if (direct !== 'network') return {fileId: direct.id};

  if (file.size > PROXY_MAX_BYTES) {
    throw new Error('Upload was blocked by the network. Check your connection and try again.');
  }
  const proxied = await fetch('/api/evidence/upload-proxy', {
    method: 'POST',
    headers: await authHeaders({
      'Content-Type': 'application/octet-stream',
      'X-Upload-Url': uploadUrl,
      'X-Upload-Ticket': ticket,
      'X-File-Type': file.type || 'application/octet-stream',
    }),
    body: file,
  });
  if (!proxied.ok) throw new Error(await parseError(proxied, 'Upload failed'));
  onProgress?.(100);
  return {fileId: ((await proxied.json()) as {id: string}).id};
}

/**
 * Workpool: uploads one proof file for a log into the company Drive.
 * Same direct-to-Google flow as QA evidence, with the proxy fallback.
 */
export async function uploadWorkFileApi(
  boardId: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{fileId: string}> {
  const res = await fetch('/api/work/upload-session', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({
      boardId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not start upload'));
  const {uploadUrl, ticket} = (await res.json()) as {uploadUrl: string; ticket: string};

  const direct = await putToGoogle(uploadUrl, file, onProgress);
  if (direct !== 'network') return {fileId: direct.id};

  if (file.size > PROXY_MAX_BYTES) {
    throw new Error('Upload was blocked by the network. Check your connection and try again.');
  }
  const proxied = await fetch('/api/evidence/upload-proxy', {
    method: 'POST',
    headers: await authHeaders({
      'Content-Type': 'application/octet-stream',
      'X-Upload-Url': uploadUrl,
      'X-Upload-Ticket': ticket,
      'X-File-Type': file.type || 'application/octet-stream',
    }),
    body: file,
  });
  if (!proxied.ok) throw new Error(await parseError(proxied, 'Upload failed'));
  onProgress?.(100);
  return {fileId: ((await proxied.json()) as {id: string}).id};
}

/** Tester: confirm receipt of an assigned case. */
export async function confirmCaseApi(campaignId: string, taskId: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/case-confirm`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({taskId}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not confirm the case'));
  return ((await res.json()) as {campaign: Campaign}).campaign;
}

/** Tester: link an earlier log to an assigned case (waits for the admin). */
export async function claimCaseApi(campaignId: string, taskId: string, logId: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/case-claim`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({taskId, logId}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not send the request'));
  return ((await res.json()) as {campaign: Campaign}).campaign;
}

// -------------------------------------------------------------- co-admins ---

export type CompanyAdmin = AuthUser & {isPrimary: boolean};

export async function fetchCompanyAdminsApi(): Promise<{admins: CompanyAdmin[]; canEdit: boolean}> {
  const res = await fetch('/api/admin/admins', {headers: await authHeaders()});
  if (!res.ok) throw new Error(await parseError(res, 'Could not load admins'));
  return (await res.json()) as {admins: CompanyAdmin[]; canEdit: boolean};
}

export async function addCompanyAdminApi(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{admin: AuthUser; driveShared: boolean}> {
  const res = await fetch('/api/admin/admins', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not add admin'));
  return (await res.json()) as {admin: AuthUser; driveShared: boolean};
}

export async function removeCompanyAdminApi(uid: string): Promise<void> {
  const res = await fetch(`/api/admin/admins/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove admin'));
}

// ------------------------------------------------------------ app preview ---

export async function fetchLinkPreviewApi(url: string): Promise<LinkPreview> {
  const res = await fetch('/api/link-preview', {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({url}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not preview link'));
  return ((await res.json()) as {preview: LinkPreview}).preview;
}

export async function refreshAppPreviewApi(campaignId: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/app-preview`, {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not refresh preview'));
  return ((await res.json()) as {campaign: Campaign}).campaign;
}

export async function startCampaignApi(campaignId: string): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/start`, {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not start campaign'));
  return ((await res.json()) as {campaign: Campaign}).campaign;
}

export async function saveAssignmentApi(
  campaignId: string,
  testerId: string,
  payload: {
    note: string;
    tasks: {
      id?: string;
      title: string;
      details?: string;
      files?: {id: string; name: string; mimeType: string; size?: number}[];
    }[];
  },
): Promise<{campaign: Campaign; warnings?: string[]}> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/assignments/${encodeURIComponent(testerId)}`,
    {
      method: 'POST',
      headers: await authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) throw new Error(await parseError(res, 'Could not save assignment'));
  const data = (await res.json()) as {campaign: Campaign; warnings?: string[]};
  saveCachedCampaign(data.campaign);
  return data;
}

export async function deleteStaffAccountApi(
  uid: string,
): Promise<{campaigns: number; logsRemoved: number; boards?: number}> {
  const res = await fetch(`/api/admin/staff/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove account'));
  return (await res.json()) as {campaigns: number; logsRemoved: number};
}

export async function removeTesterApi(
  campaignId: string,
  testerId: string,
): Promise<{campaign: Campaign; logsRemoved: number}> {
  const res = await fetch(
    `/api/campaign/${encodeURIComponent(campaignId)}/testers/${encodeURIComponent(testerId)}`,
    {method: 'DELETE', headers: await authHeaders()},
  );
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove tester'));
  return (await res.json()) as {campaign: Campaign; logsRemoved: number};
}

export async function campaignTimerApi(
  campaignId: string,
  action: 'pause' | 'resume' | 'restart',
  confirm?: string,
): Promise<Campaign> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/timer`, {
    method: 'POST',
    headers: await authHeaders({'Content-Type': 'application/json'}),
    body: JSON.stringify({action, confirm}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not change the campaign timer'));
  return ((await res.json()) as {campaign: Campaign}).campaign;
}

export type EmbedCheck = {embeddable: 'yes' | 'no' | 'unknown'; reason?: string; url: string};

export async function embedCheckApi(campaignId: string): Promise<EmbedCheck> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(campaignId)}/embed-check`, {
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not check the app link'));
  return (await res.json()) as EmbedCheck;
}
