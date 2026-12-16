/**
 * Company evidence Drive.
 *
 * The campaign admin connects their (company) Google Drive once. The server
 * keeps an encrypted refresh token and does every Drive call itself, so testers
 * never get any access to that Drive: they only receive a one-time upload URL
 * for a single file. Scope is drive.file, so TestPool can only see the folders
 * and files it created.
 *
 * Layout:  TestPool / <Campaign (start → end)> / <Tester> / Day N · YYYY-MM-DD / <file>
 * Folders are found by an appProperties key, so renaming them in Drive is fine.
 */
import crypto from 'node:crypto';

const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const OAUTH_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export const COMPANY_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'email',
];

export const MAX_EVIDENCE_BYTES = 250 * 1024 * 1024; // 250 MB

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
}

export function getOAuthConfig(): OAuthConfig | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || '';
  return clientId && clientSecret ? {clientId, clientSecret} : null;
}

/** The stored connection on the admin's user record (never sent to clients). */
export interface CompanyDriveConnection {
  refreshTokenEnc: string;
  email: string;
  connectedAt: string;
  rootFolderId?: string;
}

export class DriveAuthError extends Error {}

// ---------------------------------------------------------------- secrets ---

function keyFrom(secret: string): Buffer {
  return crypto.createHash('sha256').update(`tp-drive:${secret}`).digest();
}

export function encryptSecret(plain: string, secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv, tag, enc].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function decryptSecret(sealed: string, secret: string): string {
  const [v, iv, tag, enc] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Bad sealed secret');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    keyFrom(secret),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(enc, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

/** Small signed, expiring payloads (OAuth state, upload tickets). */
export function signPayload(data: object, secret: string): string {
  const body = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyPayload<T extends {exp: number}>(
  token: string,
  secret: string,
): T | null {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    return typeof data.exp === 'number' && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ OAuth ---

export function buildConsentUrl(
  cfg: OAuthConfig,
  redirectUri: string,
  state: string,
): string {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: COMPANY_DRIVE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // always return a refresh token
    include_granted_scopes: 'true',
    state,
  });
  return `${OAUTH_AUTH_URL}?${params.toString()}`;
}

export async function exchangeCode(
  cfg: OAuthConfig,
  code: string,
  redirectUri: string,
): Promise<{refreshToken: string; accessToken: string; expiresIn: number; email: string; scope: string}> {
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !data.refresh_token || !data.access_token) {
    const err = new Error(
      `Google token exchange failed: ${String(data.error || res.status)} ${String(data.error_description || '')}`,
    ) as Error & {code?: string};
    err.code = String(data.error || `http_${res.status}`);
    throw err;
  }
  // The id_token comes straight from Google's token endpoint over TLS, so its
  // claims can be read without re-verifying the signature.
  let email = '';
  try {
    const payload = String(data.id_token || '').split('.')[1] || '';
    email = String(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).email || '');
  } catch {
    // email is cosmetic
  }
  return {
    refreshToken: String(data.refresh_token),
    accessToken: String(data.access_token),
    expiresIn: Number(data.expires_in || 3600),
    email,
    scope: String(data.scope || ''),
  };
}

export async function refreshAccessToken(
  cfg: OAuthConfig,
  refreshToken: string,
): Promise<{accessToken: string; expiresIn: number}> {
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !data.access_token) {
    if (data.error === 'invalid_grant') {
      throw new DriveAuthError('Company Drive access was removed. Reconnect it.');
    }
    throw new Error(`Could not reach Google Drive (${String(data.error || res.status)})`);
  }
  return {accessToken: String(data.access_token), expiresIn: Number(data.expires_in || 3600)};
}

export async function revokeToken(token: string): Promise<void> {
  try {
    await fetch(OAUTH_REVOKE_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({token}),
    });
  } catch {
    // best effort
  }
}

// ------------------------------------------------------------------ Drive ---

export interface DriveFileMeta {
  id: string;
  name?: string;
  mimeType?: string;
  size?: string;
  parents?: string[];
  trashed?: boolean;
  webViewLink?: string;
  appProperties?: Record<string, string>;
}

const folderCache = new Map<string, {id: string; at: number}>();
const folderLocks = new Map<string, Promise<string>>();
const FOLDER_CACHE_MS = 10 * 60 * 1000;

/** Forget cached folder IDs (after connecting or disconnecting a Drive). */
export function clearFolderCache(): void {
  folderCache.clear();
}

function q(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function safeDriveName(name: string, max = 120): string {
  return name.replace(/[\u0000-\u001f\\/]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || 'evidence';
}

export class DriveClient {
  private readonly getToken: () => Promise<string>;

  constructor(getToken: () => Promise<string>) {
    this.getToken = getToken;
  }

  /** The current bearer token, for API calls outside the Drive endpoints. */
  async getAccessToken(): Promise<string> {
    return this.getToken();
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? {'Content-Type': 'application/json'} : {}),
        ...(init.headers || {}),
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`Drive ${res.status}: ${text.slice(0, 200)}`) as Error & {status?: number};
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  }

  async findFolderByKey(key: string): Promise<string | null> {
    const query = `appProperties has { key='tpKey' and value='${q(key)}' } and mimeType='${FOLDER_MIME}' and trashed=false`;
    const data = await this.call<{files?: DriveFileMeta[]}>(
      `${DRIVE_API}/files?${new URLSearchParams({q: query, fields: 'files(id)', pageSize: '1', spaces: 'drive'})}`,
    );
    return data.files?.[0]?.id ?? null;
  }

  async createFolder(name: string, parentId: string | null, key: string): Promise<string> {
    const data = await this.call<DriveFileMeta>(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      body: JSON.stringify({
        name: safeDriveName(name),
        mimeType: FOLDER_MIME,
        ...(parentId ? {parents: [parentId]} : {}),
        appProperties: {tpKey: key},
      }),
    });
    return data.id;
  }

  /** Find-or-create a folder by key; serialised per key to avoid duplicates. */
  async ensureFolder(key: string, name: string, parentId: string | null): Promise<string> {
    const cached = folderCache.get(key);
    if (cached && Date.now() - cached.at < FOLDER_CACHE_MS) return cached.id;
    const pending = folderLocks.get(key);
    if (pending) return pending;
    const p = (async () => {
      const id = (await this.findFolderByKey(key)) ?? (await this.createFolder(name, parentId, key));
      folderCache.set(key, {id, at: Date.now()});
      return id;
    })().finally(() => folderLocks.delete(key));
    folderLocks.set(key, p);
    return p;
  }

  /**
   * Starts a resumable upload and returns its session URL. The browser PUTs
   * the file bytes to that URL directly; the URL only allows uploading this one
   * file. Passing the page's Origin lets the browser read the response (CORS).
   */
  async createUploadSession(opts: {
    name: string;
    mimeType: string;
    size: number;
    parentId: string;
    appProperties: Record<string, string>;
    origin?: string;
  }): Promise<string> {
    const token = await this.getToken();
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': opts.mimeType,
          'X-Upload-Content-Length': String(opts.size),
          ...(opts.origin ? {Origin: opts.origin} : {}),
        },
        body: JSON.stringify({
          name: safeDriveName(opts.name),
          parents: [opts.parentId],
          appProperties: opts.appProperties,
        }),
      },
    );
    const location = res.headers.get('location');
    if (!res.ok || !location) {
      const text = await res.text().catch(() => '');
      throw new Error(`Drive upload could not start (${res.status}): ${text.slice(0, 200)}`);
    }
    return location;
  }

  /** Give someone edit access to a folder TestPool created (e.g. a co-admin). */
  async shareWith(fileId: string, email: string): Promise<void> {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=true&fields=id`,
      {method: 'POST', body: JSON.stringify({role: 'writer', type: 'user', emailAddress: email})},
    );
  }

  /** Give someone read access to one file TestPool created (e.g. an assigned tester). */
  async shareReader(fileId: string, email: string): Promise<void> {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&fields=id`,
      {method: 'POST', body: JSON.stringify({role: 'reader', type: 'user', emailAddress: email})},
    );
  }

  /**
   * Anyone-with-the-link read access. Assignment attachments use this too, so
   * a tester can open them even when their browser Google account differs
   * from the email on file (the link itself is only shown to that tester).
   */
  async shareAnyoneReader(fileId: string): Promise<void> {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&fields=id`,
      {method: 'POST', body: JSON.stringify({role: 'reader', type: 'anyone'})},
    );
  }

  /** Create an empty Google Sheet inside a folder; returns its id. */
  async createSpreadsheetIn(name: string, parentId: string, key: string): Promise<string> {
    const data = await this.call<DriveFileMeta>(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      body: JSON.stringify({
        name: safeDriveName(name),
        mimeType: 'application/vnd.google-apps.spreadsheet',
        parents: [parentId],
        appProperties: {tpKey: key},
      }),
    });
    return data.id;
  }

  /** A file TestPool created, found by its key (not trashed), or null. */
  async findFileByKey(key: string): Promise<string | null> {
    const query = `appProperties has { key='tpKey' and value='${q(key)}' } and trashed=false`;
    const data = await this.call<{files?: DriveFileMeta[]}>(
      `${DRIVE_API}/files?${new URLSearchParams({q: query, fields: 'files(id)', pageSize: '1', spaces: 'drive'})}`,
    );
    return data.files?.[0]?.id ?? null;
  }

  /** Move a file or folder (and everything in it) to the Drive trash. */
  async trashFile(fileId: string): Promise<void> {
    await this.call(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: 'PATCH',
      body: JSON.stringify({trashed: true}),
    });
  }

  /** Remove a person's access (by email) from a folder TestPool created. */
  async unshareWith(fileId: string, email: string): Promise<void> {
    const data = await this.call<{permissions?: {id: string; emailAddress?: string; role?: string}[]}>(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,emailAddress,role)`,
    );
    const target = email.toLowerCase();
    for (const perm of data.permissions ?? []) {
      if (perm.role !== 'owner' && perm.emailAddress?.toLowerCase() === target) {
        const token = await this.getToken();
        await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions/${perm.id}`, {
          method: 'DELETE',
          headers: {Authorization: `Bearer ${token}`},
        });
      }
    }
  }

  getFile(id: string): Promise<DriveFileMeta> {
    return this.call<DriveFileMeta>(
      `${DRIVE_API}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,size,parents,trashed,webViewLink,appProperties`,
    );
  }

  updateFile(
    id: string,
    patch: {name?: string; appProperties?: Record<string, string>},
    move?: {addParent: string; removeParent?: string},
  ): Promise<DriveFileMeta> {
    const params = new URLSearchParams({fields: 'id,name,parents'});
    if (move) {
      params.set('addParents', move.addParent);
      if (move.removeParent) params.set('removeParents', move.removeParent);
    }
    return this.call<DriveFileMeta>(`${DRIVE_API}/files/${encodeURIComponent(id)}?${params}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(patch.name ? {name: safeDriveName(patch.name, 180)} : {}),
        ...(patch.appProperties ? {appProperties: patch.appProperties} : {}),
      }),
    });
  }
}

/** Folder keys and names for a campaign's evidence. */
export const evidenceFolders = {
  root: (ownerUid: string) => ({key: `root:${ownerUid}`, name: 'TestPool'}),
  campaign: (c: {id: string; name: string; startDate: string; endDate: string}) => ({
    key: `camp:${c.id}`,
    name: `${c.name} (${c.startDate} → ${c.endDate})`,
  }),
  tester: (campaignId: string, testerUid: string, testerName: string) => ({
    key: `tester:${campaignId}:${testerUid}`,
    name: testerName || 'Tester',
  }),
  day: (campaignId: string, testerUid: string, dayNumber: number, date: string) => ({
    key: `day:${campaignId}:${testerUid}:${dayNumber}`,
    name: `Day ${dayNumber} · ${date}`,
  }),
};

export function driveFileUrl(id: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

export function driveFolderUrl(id: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
}

export function isGoogleUploadSessionUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'www.googleapis.com' &&
      u.pathname.startsWith('/upload/drive/v3/files') &&
      u.searchParams.get('uploadType') === 'resumable' &&
      u.searchParams.has('upload_id')
    );
  } catch {
    return false;
  }
}
