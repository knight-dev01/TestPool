import {getApp, getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import type {User} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {formatCurrency} from './calculate.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
];

const workspaceApp = getApps().some((a) => a.name === 'workspace')
  ? getApp('workspace')
  : initializeApp(firebaseConfig, 'workspace');
const auth = getAuth(workspaceApp);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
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

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token');
    }
    cachedAccessToken = credential.accessToken;
    return {user: result.user, accessToken: cachedAccessToken};
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleUser(): User | null {
  return auth.currentUser;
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
  const token = await requireToken();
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

export async function createEvidenceDriveFolder(
  campaignName: string,
): Promise<{id: string; webViewLink: string}> {
  const token = await requireToken();
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `TestPool Evidence - ${campaignName}`,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to create Drive folder (${res.status})`);
  }
  const data = (await res.json()) as {id: string; webViewLink?: string};
  return {
    id: data.id,
    webViewLink:
      data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`,
  };
}

export async function uploadScreenshotToDrive(
  file: File,
  folderId?: string,
): Promise<{id: string; webViewLink: string; usedFolder: boolean}> {
  const token = await requireToken();

  async function doUpload(targetFolderId?: string) {
    const metadata: {
      name: string;
      mimeType: string;
      parents?: string[];
    } = {
      name: `testpool-${Date.now()}-${file.name}`,
      mimeType: file.type || 'image/png',
    };
    if (targetFolderId) {
      metadata.parents = [targetFolderId];
    }
    const form = new FormData();
    form.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], {type: 'application/json'}),
    );
    form.append('file', file);

    return fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink',
      {
        method: 'POST',
        headers: {Authorization: `Bearer ${token}`},
        body: form,
      },
    );
  }

  let usedFolder = Boolean(folderId);
  let res = await doUpload(folderId);
  if (!res.ok && folderId && (res.status === 403 || res.status === 404)) {
    // External shared folder created outside this app's drive.file scope:
    // fall back to uploading to the user's Drive root so they still get a Drive link.
    usedFolder = false;
    res = await doUpload(undefined);
  }

  if (!res.ok) {
    throw new Error(`Failed to upload evidence to Google Drive (${res.status})`);
  }
  const data = (await res.json()) as {id: string; webViewLink?: string};
  return {
    id: data.id,
    webViewLink:
      data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    usedFolder,
  };
}

function buildSheetValues(campaign: Campaign, summary: CampaignSummary) {
  const sharingMode = campaign.sharingMode || 'auto';
  const sharingLabel =
    sharingMode === 'manual_percent'
      ? 'Manual % Split'
      : sharingMode === 'manual_amount'
        ? 'Manual Amounts'
        : 'Automatic Formula';

  const payoutsRows: (string | number)[][] = [
    [
      'Rank',
      'Tester',
      'Role',
      'Days Logged',
      'Cases Logged',
      'Total Points',
      `Daily Allowance (${campaign.currency})`,
      'Share %',
      `Performance Share (${campaign.currency})`,
      `Exact Total (${campaign.currency})`,
      `Rounded Payout (${campaign.currency})`,
      'Calculation Mode',
    ],
    ...summary.standings.map((s) => [
      s.rank,
      s.tester.name,
      s.tester.role,
      s.daysLogged,
      s.casesCount,
      s.totalXp,
      Math.round(s.participationMoney),
      typeof s.manualSharePercent === 'number'
        ? `${s.manualSharePercent}%`
        : 'Auto',
      Math.round(s.performanceShare),
      Math.round(s.totalEarnings),
      s.roundedPayout,
      sharingLabel,
    ]),
  ];

  const sortedLogs = [...campaign.logs].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const latestLog = sortedLogs[sortedLogs.length - 1];
  const customFields = campaign.customFields ?? [];

  const logRows: (string | number)[][] = [
    [
      'TestPool',
      'Project Name:',
      campaign.projectName || campaign.name,
      '',
      'Test Designed by:',
      latestLog?.testDesignedBy || campaign.ownerName,
      '',
      'Pre-condition',
      latestLog?.prerequisite || 'See row',
    ],
    [
      '',
      'Module Name:',
      campaign.moduleName || latestLog?.moduleName || '—',
      '',
      'Test Designed date:',
      latestLog?.testDesignedDate || campaign.startDate,
      '',
      'Dependencies:',
      latestLog?.dependencies || 'See row',
    ],
    [
      '',
      'Release Version:',
      campaign.releaseVersion || latestLog?.releaseVersion || 'v1.0',
      '',
      'Campaign Config:',
      `v${campaign.version ?? 1}`,
      '',
      'Test Priority:',
      'See row',
    ],
    [
      '',
      'Shared Evidence Drive:',
      campaign.googleDriveFolderUrl || 'Individual Drive links',
      '',
      'Test Execution date:',
      `${campaign.startDate} to ${campaign.endDate}`,
    ],
    [],
    [
      'Test Case#',
      'Test Title',
      'Test Summary',
      'Test Steps',
      'Test Data',
      'Expected Result',
      'Post-condition',
      'Actual Result',
      'Status',
      'Module Name',
      'Release Version',
      'Test Designed by',
      'Test Designed date',
      'Test Executed by',
      'Test Execution date',
      'Pre-condition',
      'Dependencies',
      'Test Priority',
      'Severity',
      'Duplicate',
      'Points',
      'Google Drive Evidence',
      'Log Version',
      ...customFields.map((cf) => cf.label),
      'Submitted At',
    ],
    ...sortedLogs.map((l) => [
      l.testCaseId,
      l.testTitle || '',
      l.description,
      l.steps,
      l.inputs,
      l.expectedOutput,
      l.postCondition || '',
      l.actualOutput,
      l.testResult,
      l.moduleName || campaign.moduleName || '',
      l.releaseVersion || campaign.releaseVersion || '',
      l.testDesignedBy || l.testerName,
      l.testDesignedDate || l.date,
      l.testerName,
      l.date,
      l.prerequisite,
      l.dependencies || '',
      l.priority,
      l.severity,
      l.isDuplicate ? 'YES' : 'NO',
      l.xp,
      l.screenshotUrl || '',
      `v${l.version ?? 1}`,
      ...customFields.map((cf) => l.customValues?.[cf.id] ?? ''),
      l.createdAt,
    ]),
  ];

  const p = campaign.pointsConfig;
  const rulesRows: (string | number)[][] = [
    ['Setting', 'Value'],
    ['Campaign Name', campaign.name],
    ['Campaign Version', `v${campaign.version ?? 1}`],
    ['Project Name', campaign.projectName || campaign.name],
    ['Module Name', campaign.moduleName || '—'],
    ['Release Version', campaign.releaseVersion || 'v1.0'],
    ['Shared Evidence Drive', campaign.googleDriveFolderUrl || 'Not linked'],
    ['Custom Fields Count', customFields.length],
    ['Sharing Mode', sharingLabel],
    ['Invite Code', campaign.inviteCode],
    ['Dates', `${campaign.startDate} to ${campaign.endDate}`],
    ['Team Pool (Offline)', formatCurrency(campaign.totalPool, campaign.currency)],
    ['Daily Allowance', formatCurrency(campaign.dailyRate, campaign.currency)],
    [
      'Max Participation',
      formatCurrency(campaign.maxParticipation, campaign.currency),
    ],
    ['Full-Sprint Bonus Pts', campaign.streakBonus],
    ['Min Days to Qualify', campaign.minDaysToQualify],
    ['Rounding Step', campaign.roundingStep],
    ['Critical (Full / Dup)', `${p.criticalFull} / ${p.criticalDup}`],
    ['Major (Full / Dup)', `${p.majorFull} / ${p.majorDup}`],
    ['Improvement (Full / Dup)', `${p.improvementFull} / ${p.improvementDup}`],
    ['Minor (Full / Dup)', `${p.minorFull} / ${p.minorDup}`],
    ['Pass Pts', p.pass],
  ];

  return {payoutsRows, logRows, rulesRows};
}

export async function createCampaignSpreadsheet(
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<{spreadsheetId: string; spreadsheetUrl: string}> {
  const token = await requireToken();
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
  const token = await requireToken();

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
  const needed = ['Payouts', 'Logs', 'Rules'].filter(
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
        ranges: ['Payouts!A:Z', 'Logs!A:Z', 'Rules!A:Z'],
      }),
    },
  );

  const {payoutsRows, logRows, rulesRows} = buildSheetValues(campaign, summary);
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
        ],
      }),
    },
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to sync rows to Google Sheet (${updateRes.status})`);
  }
}
