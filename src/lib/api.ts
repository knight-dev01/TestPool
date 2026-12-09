import {getAuthToken} from './auth.ts';
import {removeCampaignFromStorage, saveCachedCampaign} from './storage.ts';
import type {
  AuthUser,
  Campaign,
  CampaignJoinPreview,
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

export async function runAdminActionApi(
  campaignId: string,
  payload: {
    action:
      | 'toggle_duplicate'
      | 'update_severity'
      | 'toggle_lock'
      | 'delete_log'
      | 'set_manual_xp';
    logId?: string;
    severity?: TestSeverity;
    manualXp?: number | null;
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

export async function deleteCampaignApi(id: string): Promise<void> {
  const res = await fetch(`/api/campaign/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to delete campaign'));
  }
  removeCampaignFromStorage(id);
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

