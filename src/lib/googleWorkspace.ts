import {getApp, getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import type {User} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {buildSheetValues} from './sheetValues.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';

const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/**
 * Google access by role. Everyone gets only drive.file: access to files
 * TestPool itself creates. That covers the Sheets TestPool creates (the
 * Sheets API accepts drive.file for those), so no "all spreadsheets" scope is
 * needed and the app can be published without Google's sensitive-scope
 * review. Sheets features are still limited to admins in the app.
 */
export type WorkspaceMode = 'admin' | 'tester';
export const SCOPES_BY_MODE: Record<WorkspaceMode, string[]> = {
  admin: [DRIVE_FILE_SCOPE],
  tester: [DRIVE_FILE_SCOPE],
};

const workspaceApp = getApps().some((a) => a.name === 'workspace')
  ? getApp('workspace')
  : initializeApp(firebaseConfig, 'workspace');
const auth = getAuth(workspaceApp);

function providerFor(mode: WorkspaceMode): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  for (const scope of SCOPES_BY_MODE[mode]) p.addScope(scope);
  return p;
}

let sheetsAccessGranted = false;

/** True only after an admin-mode connection (Sheets scope requested). */
export function hasSheetsAccess(): boolean {
  return Boolean(cachedAccessToken) && sheetsAccessGranted;
}

let isSigningIn = false;
// Access token cached strictly in memory (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function signInWithGoogleWorkspace(
  mode: WorkspaceMode = 'tester',
): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, providerFor(mode));
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token');
    }
    cachedAccessToken = credential.accessToken;
    sheetsAccessGranted = mode === 'admin';
    return {user: result.user, accessToken: cachedAccessToken};
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
  sheetsAccessGranted = false;
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleUser(): User | null {
  return auth.currentUser;
}

async function requireSheetsToken(): Promise<string> {
  if (!hasSheetsAccess()) {
    throw new Error('Only admins can sync Google Sheets.');
  }
  return requireToken();
}

async function requireToken(): Promise<string> {
  if (!cachedAccessToken) {
    throw new Error('Please connect your Google account first.');
  }
  return cachedAccessToken;
}

export interface DriveFileItem {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export async function listTestPoolSpreadsheets(): Promise<DriveFileItem[]> {
  const token = await requireSheetsToken();
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
  );
  const fields = encodeURIComponent(
    'files(id,name,webViewLink,modifiedTime)',
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=15`,
    {
      headers: {Authorization: `Bearer ${token}`},
    },
  );
  if (!res.ok) {
    throw new Error(`Google Drive error (${res.status})`);
  }
  const data = (await res.json()) as {files?: DriveFileItem[]};
  return data.files ?? [];
}

/**
 * Uploads evidence to the tester's OWN Google Drive (never a shared folder, so
 * nobody can browse other testers' bugs) and shares just this one file as
 * "Anyone with the link: Viewer" so the admin can open it from the log.
 */
export async function uploadScreenshotToDrive(
  file: File,
  label = 'TestPool evidence',
): Promise<{id: string; webViewLink: string; shared: boolean}> {
  const token = await requireToken();
  const metadata = {
    name: `${label} - ${new Date().toISOString().slice(0, 16).replace('T', ' ')} - ${file.name}`,
    mimeType: file.type || 'image/png',
  };
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], {type: 'application/json'}),
  );
  form.append('file', file);
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {method: 'POST', headers: {Authorization: `Bearer ${token}`}, body: form},
  );
  if (!res.ok) {
    throw new Error(`Upload to Google Drive failed (${res.status})`);
  }
  const data = (await res.json()) as {id: string; webViewLink?: string};

  const perm = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(data.id)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({role: 'reader', type: 'anyone'}),
    },
  );

  return {
    id: data.id,
    webViewLink:
      data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    shared: perm.ok,
  };
}

export async function createCampaignSpreadsheet(
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<{spreadsheetId: string; spreadsheetUrl: string}> {
  const token = await requireSheetsToken();
  const createRes = await fetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {title: `TestPool - ${campaign.name}`},
        sheets: [
          {properties: {title: 'Payouts'}},
          {properties: {title: 'Logs'}},
          {properties: {title: 'Rules'}},
          {properties: {title: 'QAT'}},
          {properties: {title: 'Test cases'}},
        ],
      }),
    },
  );
  if (!createRes.ok) {
    throw new Error(`Failed to create Google Sheet (${createRes.status})`);
  }
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  await writeCampaignToSpreadsheet(created.spreadsheetId, campaign, summary);
  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function writeCampaignToSpreadsheet(
  spreadsheetId: string,
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<void> {
  const token = await requireSheetsToken();

  // Inspect existing sheet tabs first (never assume fixed names blindly)
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    {
      headers: {Authorization: `Bearer ${token}`},
    },
  );
  if (!metaRes.ok) {
    throw new Error(`Could not inspect Google Sheet (${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    sheets?: Array<{properties?: {title?: string}}>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  );

  // Add missing standard tabs if needed
  const needed = ['Payouts', 'Logs', 'Rules', 'QAT', 'Test cases'].filter(
    (t) => !existingTitles.has(t),
  );
  if (needed.length > 0) {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: needed.map((title) => ({addSheet: {properties: {title}}})),
        }),
      },
    );
  }

  // Clear tabs before writing clean rows
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: ['Payouts!A:Z', 'Logs!A:Z', 'Rules!A:Z', "'QAT'!A:Z", "'Test cases'!A:Z"],
      }),
    },
  );

  const {payoutsRows, logRows, rulesRows, qatRows, caseRows} = buildSheetValues(campaign, summary);
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {range: 'Payouts!A1', values: payoutsRows},
          {range: 'Logs!A1', values: logRows},
          {range: 'Rules!A1', values: rulesRows},
          {range: "'QAT'!A1", values: qatRows},
          {range: "'Test cases'!A1", values: caseRows},
        ],
      }),
    },
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to sync rows to Google Sheet (${updateRes.status})`);
  }
}

/** Move a TestPool-made spreadsheet to the Drive trash with the admin's Google sign-in. */
export async function trashSpreadsheet(spreadsheetId: string): Promise<boolean> {
  if (!cachedAccessToken || !spreadsheetId) return false;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=id`,
      {
        method: 'PATCH',
        headers: {Authorization: `Bearer ${cachedAccessToken}`, 'Content-Type': 'application/json'},
        body: JSON.stringify({trashed: true}),
      },
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
