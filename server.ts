import './server/timeZone.ts';
import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type {Express, NextFunction, Request, Response} from 'express';
import firebaseAppletConfig from './firebase-applet-config.json' with {type: 'json'};
// web-push v4 is ESM-only: load it with dynamic import() (require() of it
// throws ERR_REQUIRE_ESM on runtimes without require(esm) support).
type WebPushLib = {
  generateVAPIDKeys: () => {publicKey: string; privateKey: string};
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (subscription: unknown, payload: string) => Promise<unknown>;
};
let webPushPromise: Promise<WebPushLib> | null = null;
function loadWebPush(): Promise<WebPushLib> {
  if (!webPushPromise) {
    webPushPromise = import('web-push').then(
      (m) =>
        ((m as unknown as {default?: WebPushLib}).default ??
          (m as unknown as WebPushLib)),
    );
  }
  return webPushPromise;
}
import {getStorage, storedSizeOf} from './server/storage.ts';
import {caseKeyOf, isRepeatPass, matchAssignedTask, passesLeftToday} from './src/lib/qat.ts';
import {registerWorkRoutes} from './server/workRoutes.ts';
import {getWorkStorage} from './server/workStorage.ts';
import {checkEmbeddable, fetchLinkPreview, normalizeAppUrl, type EmbedCheck} from './server/linkPreview.ts';
import {cleanPastedUrl, normalizeAppLink} from './src/lib/url.ts';
import {fixStatusLabel, isFixStatus} from './src/lib/fixStatus.ts';
import {ASSISTANT_NAME, AssistantError, assistantConfig, listProviderModels, pingModel, runAssistant, withModel} from './server/assistant.ts';
import type {AssistantChatMessage} from './src/lib/assistantTypes.ts';
import {
  DriveAuthError,
  DriveClient,
  MAX_EVIDENCE_BYTES,
  buildConsentUrl,
  clearFolderCache,
  decryptSecret,
  driveFileUrl,
  driveFolderUrl,
  encryptSecret,
  evidenceFolders,
  exchangeCode,
  getOAuthConfig,
  isGoogleUploadSessionUrl,
  refreshAccessToken,
  revokeToken,
  signPayload,
  verifyPayload,
} from './server/googleDrive.ts';
import {canOpenSpreadsheet, campaignTabPrefix, createCampaignSpreadsheetServer, writeCampaignToSpreadsheet, writeTabsToSpreadsheet} from './server/googleSheets.ts';
import {
  addDaysToDateStr,
  calculateCampaignSummary,
  calculateLogXp,
  getCampaignTotalDays,
  getActiveDays,
  getLogFieldRules,
  findMissingLogField,
  isEvidenceRequiredForResult,
  getDayNumberForDate,
  getLocalDateString,
  isAwaitingStart,
  isCampaignArchived,
  campaignDeleteDate,
  isCampaignExpiredByClock,
} from './src/lib/calculate.ts';
import {
  DEFAULT_POINTS_CONFIG,
  DEFAULT_VISIBLE_FIELDS,
  generateId,
  generateInviteCode,
} from './src/lib/seed.ts';
import {
  extractDriveFolderId,
  isValidGoogleDriveUrl,
} from './src/lib/versioning.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type AccountRole,
  type AssignedTask,
  type AuthUser,
  type Campaign,
  type CampaignJoinPreview,
  type CampaignNotification,
  type CampaignVersionEntry,
  type CompanyContact,
  type CompanyLine,
  type CurrencySymbol,
  type CustomFieldDefinition,
  type CustomFieldType,
  type ManualPayoutOverride,
  type PointsConfig,
  type PublicInvitePreview,
  type ServerCampaignRecord,
  type ServerUserRecord,
  type SharingMode,
  type TestLog,
  type TesterInfo,
  type TestResult,
  type TestSeverity,
  type VisibleFieldsConfig,
} from './src/types/testpool.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const USE_FIRESTORE = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT?.trim());

const IS_VERCEL = Boolean(process.env.VERCEL);
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || IS_VERCEL;

// Problems that make the API unusable. On a long-running server we refuse to
// start; on Vercel (no process to stop) every API call returns 503 with this
// message so the cause shows up in the browser and the function logs.
const CONFIG_ERRORS: string[] = [];

const SESSION_SECRET = (() => {
  const configured = process.env.SESSION_SECRET?.trim() || '';
  if (configured) return configured;
  if (IS_PRODUCTION) {
    // A random per-process secret logs everyone out on every restart and breaks
    // sessions across multiple instances, so refuse to run without one.
    const msg =
      'SESSION_SECRET is not set. Add it in your hosting environment variables (e.g. `openssl rand -hex 32`).';
    console.error(`FATAL: ${msg}`);
    if (!IS_VERCEL) process.exit(1);
    CONFIG_ERRORS.push(msg);
    return crypto.randomBytes(32).toString('hex');
  }
  console.warn(
    'SESSION_SECRET not set: using a random dev secret (sessions reset on restart).',
  );
  return crypto.randomBytes(32).toString('hex');
})();

if (IS_VERCEL && !USE_FIRESTORE) {
  // Vercel's filesystem is read-only and not shared between invocations.
  CONFIG_ERRORS.push(
    'Database is not configured. Set FIREBASE_SERVICE_ACCOUNT to a Firebase service account key so data is stored in Firestore.',
  );
} else if (IS_PRODUCTION && !USE_FIRESTORE) {
  console.warn(
    'WARNING: FIREBASE_SERVICE_ACCOUNT not set. Data is stored in ' +
      '.testpool-data.json on local disk. Set it to use Firestore.',
  );
}

// Super admins can see and delete every company's data. Comma-separated list.
const SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS ?? 'greatifet12@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

const WHATSAPP_FORMAT_ERROR =
  'Enter the WhatsApp number with its country code, e.g. +234 803 123 4567';

/** '' = cleared, null = invalid, else +digits in international format. */
function normalizeWhatsapp(raw: unknown): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const compact = text.replace(/[\s().-]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}

function isSuperAdminEmail(email: string | undefined): boolean {
  return Boolean(email && SUPER_ADMIN_EMAILS.has(email.toLowerCase()));
}

// Minimal fixed-window rate limiter for auth endpoints (per IP, in memory).
function rateLimit(maxRequests: number, windowMs: number) {
  const hits = new Map<string, {count: number; resetAt: number}>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, {count: 1, resetAt: now + windowMs});
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({error: 'Too many attempts. Please try again later.'});
      return;
    }
    next();
  };
}

const FIREBASE_PROJECT_ID = String(firebaseAppletConfig.projectId || '').trim();

const storage = () => getStorage(FIREBASE_PROJECT_ID);

async function getUserByUid(uid: string): Promise<ServerUserRecord | null> {
  return (await storage()).getUser(uid);
}

async function listUsers(): Promise<ServerUserRecord[]> {
  return (await storage()).listUsers();
}

async function getUserByEmail(email: string): Promise<ServerUserRecord | null> {
  return (await storage()).getUserByEmail(email);
}

async function saveUserRecord(user: ServerUserRecord): Promise<void> {
  await (await storage()).saveUser(user);
}

function sanitizeUser(user: ServerUserRecord): AuthUser {
  const {
    passwordHash: _ph,
    passwordSalt: _ps,
    updatedAt: _u,
    companyDrive: _cd,
    companySheetId: _csid,
    companySheetUrl: _csurl,
    workpoolSheetId: _wsid,
    workpoolSheetUrl: _wsurl,
    pushSubscriptions: _psub,
    companyWhatsapp: _cw,
    companyWhatsappLabel: _cwl,
    companyLines: _cl,
    ...pub
  } = user;
  return {...pub, isSuperAdmin: isSuperAdminEmail(user.email)};
}

/*
 * Companies. The admin who signed up is the company's primary admin; the
 * company ID is their uid. Co-admins are admin accounts whose companyOwnerId
 * points at the primary. Any admin in a company can manage all its campaigns.
 */
function companyIdOfUser(u: {
  uid: string;
  accountRole: AccountRole;
  companyOwnerId?: string;
}): string {
  return u.accountRole === 'admin' ? u.companyOwnerId || u.uid : u.companyOwnerId || '';
}

function campaignCompanyId(r: {companyId?: string; ownerId?: string}): string {
  return r.companyId || r.ownerId || '';
}

/**
 * The hide-money switch lives on the company's primary admin record, so it is
 * one setting per company and every member (admins and testers) inherits it.
 */
async function companyHideMoney(user: {
  uid: string;
  accountRole: AccountRole;
  companyOwnerId?: string;
  createdByAdminId?: string;
  hideMoney?: boolean;
}): Promise<boolean> {
  let companyId = companyIdOfUser(user);

  if (!companyId && user.accountRole === 'user') {
    // Fallback for accounts created before company tagging: the creator admin,
    // else the company that owns a campaign this tester belongs to. Hiding
    // wins if any linked company hides money (privacy first).
    if (user.createdByAdminId) {
      const creator = await getUserByUid(user.createdByAdminId);
      if (creator) companyId = companyIdOfUser(creator);
    }
    if (!companyId) {
      const companies = [
        ...new Set(
          (await listCampaignRecords())
            .filter((r) => r.testers.some((t) => t.userId === user.uid))
            .map(campaignCompanyId)
            .filter(Boolean),
        ),
      ];
      if (companies.length === 0) return false;
      if (companies.length === 1) {
        companyId = companies[0];
        // Self-heal the tag so later lookups are direct.
        try {
          const full = await getUserByUid(user.uid);
          if (full && !full.companyOwnerId) {
            full.companyOwnerId = companyId;
            full.updatedAt = new Date().toISOString();
            await saveUserRecord(full);
          }
        } catch {
          // best effort
        }
      } else {
        for (const cid of companies) {
          const c = await getUserByUid(cid);
          if (c?.hideMoney) return true;
        }
        return false;
      }
    }
  }

  if (!companyId) return false;
  if (companyId === user.uid) return Boolean(user.hideMoney);
  const company = await getUserByUid(companyId);
  return Boolean(company?.hideMoney);
}

/** Public profile plus the company settings the client needs on load. */
async function userWithCompanySettings(user: ServerUserRecord): Promise<AuthUser> {
  return {...sanitizeUser(user), hideMoney: await companyHideMoney(user)};
}

/**
 * Non-admin accounts that belong to this admin's company: created by them,
 * tagged with the company, or (older accounts that never got the tag) a
 * tester in one of the company's campaigns. Untagged members get tagged.
 */
async function companyMemberAccounts(admin: AuthUser): Promise<ServerUserRecord[]> {
  const companyId = companyIdOfUser(admin);
  const inCompanyCampaign = new Set<string>();
  for (const record of await listCampaignRecords()) {
    if (campaignCompanyId(record) !== companyId) continue;
    for (const t of record.testers) if (t.userId) inCompanyCampaign.add(t.userId);
  }
  const members: ServerUserRecord[] = [];
  for (const u of await listUsers()) {
    if (u.accountRole === 'admin') continue;
    const tagged = u.companyOwnerId === companyId || u.createdByAdminId === admin.uid;
    const untaggedTester = !u.companyOwnerId && inCompanyCampaign.has(u.uid);
    if (!tagged && !untaggedTester) continue;
    if (untaggedTester) {
      u.companyOwnerId = companyId;
      u.companyName = u.companyName || admin.companyName;
      u.updatedAt = new Date().toISOString();
      await saveUserRecord(u);
    }
    members.push(u);
  }
  return members;
}

function canManageCampaign(
  r: {companyId?: string; ownerId?: string},
  u: {uid: string; accountRole: AccountRole; companyOwnerId?: string} | null | undefined,
): boolean {
  if (!u) return false;
  if (r.ownerId && r.ownerId === u.uid) return true;
  return u.accountRole === 'admin' && companyIdOfUser(u) === campaignCompanyId(r);
}

function hashPassword(password: string): {salt: string; hash: string} {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {salt, hash};
}

function verifyPassword(password: string, salt: string, hash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

// ------------------------------------------------------ company Drive ------

const driveTokenCache = new Map<string, {token: string; exp: number}>();

/** A Drive client acting as the campaign owner's connected company Drive. */
async function companyDriveFor(
  ownerUid: string,
): Promise<{client: DriveClient; owner: ServerUserRecord} | null> {
  const cfg = getOAuthConfig();
  if (!cfg || !ownerUid) return null;
  const owner = await getUserByUid(ownerUid);
  const conn = owner?.companyDrive;
  if (!owner || !conn) return null;
  const getToken = async () => {
    const cached = driveTokenCache.get(ownerUid);
    if (cached && cached.exp > Date.now() + 60_000) return cached.token;
    let refreshToken: string;
    try {
      refreshToken = decryptSecret(conn.refreshTokenEnc, SESSION_SECRET);
    } catch {
      throw new DriveAuthError('Company Drive needs to be reconnected.');
    }
    const fresh = await refreshAccessToken(cfg, refreshToken);
    driveTokenCache.set(ownerUid, {
      token: fresh.accessToken,
      exp: Date.now() + fresh.expiresIn * 1000,
    });
    return fresh.accessToken;
  };
  return {client: new DriveClient(getToken), owner};
}

/**
 * One sheet per company across the whole app. Resolution order: the company
 * sheet on the primary admin's record (adopted/created once, then reused by
 * every campaign), else this campaign's existing sheet if the company token
 * can open it, else a newly created company sheet. Never creates a second
 * sheet while a reachable company sheet exists.
 */
async function ensureCompanySheet(
  record: ServerCampaignRecord,
  drive: NonNullable<Awaited<ReturnType<typeof companyDriveFor>>>,
): Promise<{id: string; url: string}> {
  const token = await drive.client.getAccessToken();
  const companyId = campaignCompanyId(record);
  const company = companyId ? await getUserByUid(companyId) : null;

  const adopt = async (id: string, url: string) => {
    if (company && company.companySheetId !== id) {
      company.companySheetId = id;
      company.companySheetUrl = url;
      company.updatedAt = new Date().toISOString();
      await saveUserRecord(company);
    }
    return {id, url};
  };

  if (company?.companySheetId && (await canOpenSpreadsheet(token, company.companySheetId))) {
    return {
      id: company.companySheetId,
      url:
        company.companySheetUrl ||
        `https://docs.google.com/spreadsheets/d/${company.companySheetId}`,
    };
  }
  if (record.googleSheetId && (await canOpenSpreadsheet(token, record.googleSheetId))) {
    return adopt(
      record.googleSheetId,
      record.googleSheetUrl ||
        `https://docs.google.com/spreadsheets/d/${record.googleSheetId}`,
    );
  }
  const created = await createCampaignSpreadsheetServer(token, 'TestPool - All Campaigns');
  return adopt(created.id, created.url);
}

/**
 * Workpool's own Google Sheet ("Workpool - All Boards"), in the Workpool
 * Drive folder, separate from TestPool's sheet; same company Google account.
 * Created once, remembered on the company record, re-found by key if lost.
 */
async function syncWorkpoolSheet(
  board: {companyId: string},
  tabs: {title: string; rows: (string | number)[][]}[],
): Promise<{url: string} | null> {
  const drive = await companyDriveFor(board.companyId);
  if (!drive) return null;
  const token = await drive.client.getAccessToken();
  const company = await getUserByUid(board.companyId);
  let id = company?.workpoolSheetId && (await canOpenSpreadsheet(token, company.workpoolSheetId)) ? company.workpoolSheetId : '';
  const key = `wp:sheet:${board.companyId}`;
  if (!id) id = (await drive.client.findFileByKey(key)) ?? '';
  if (!id) {
    const folder = await drive.client.ensureFolder(`wp:root:${board.companyId}`, 'Workpool', null);
    id = await drive.client.createSpreadsheetIn('Workpool - All Boards', folder, key);
  }
  const url = `https://docs.google.com/spreadsheets/d/${id}`;
  if (company && company.workpoolSheetId !== id) {
    company.workpoolSheetId = id;
    company.workpoolSheetUrl = url;
    company.updatedAt = new Date().toISOString();
    await saveUserRecord(company);
  }
  await writeTabsToSpreadsheet(id, token, tabs);
  return {url};
}

/** TestPool / Campaign / Tester / Day N — created on first use. */
async function ensureDayFolder(
  client: DriveClient,
  record: ServerCampaignRecord,
  tester: {uid: string; name: string},
  date: string,
): Promise<string> {
  const root = evidenceFolders.root(campaignCompanyId(record));
  const rootId = await client.ensureFolder(root.key, root.name, null);
  const camp = evidenceFolders.campaign(record);
  const campId = await client.ensureFolder(camp.key, camp.name, rootId);
  const dayNumber = getDayNumberForDate(record.startDate, date);
  const who = evidenceFolders.tester(record.id, tester.uid, tester.name);
  const testerId = await client.ensureFolder(who.key, who.name, campId);
  const day = evidenceFolders.day(record.id, tester.uid, dayNumber, date);
  return client.ensureFolder(day.key, day.name, testerId);
}

/** TestPool / Campaign / Tester / Assignments — for files attached to tasks. */
async function ensureAssignmentFolder(
  client: DriveClient,
  record: ServerCampaignRecord,
  tester: {uid: string; name: string},
): Promise<string> {
  const root = evidenceFolders.root(campaignCompanyId(record));
  const rootId = await client.ensureFolder(root.key, root.name, null);
  const camp = evidenceFolders.campaign(record);
  const campId = await client.ensureFolder(camp.key, camp.name, rootId);
  const who = evidenceFolders.tester(record.id, tester.uid, tester.name);
  const testerId = await client.ensureFolder(who.key, who.name, campId);
  return client.ensureFolder(
    `assign:${record.id}:${tester.uid}`,
    'Assignments',
    testerId,
  );
}

/** TestPool / Campaign / Shared info — for TesterInfo attachments (all testers). */
async function ensureSharedInfoFolder(
  client: DriveClient,
  record: ServerCampaignRecord,
): Promise<string> {
  const root = evidenceFolders.root(campaignCompanyId(record));
  const rootId = await client.ensureFolder(root.key, root.name, null);
  const camp = evidenceFolders.campaign(record);
  const campId = await client.ensureFolder(camp.key, camp.name, rootId);
  return client.ensureFolder(
    `sharedinfo:${record.id}`,
    'Shared info',
    campId,
  );
}

export interface CampaignCleanup {
  /** The campaign's evidence folder in the company Drive. */
  driveFolder: 'trashed' | 'none' | 'failed' | 'no_drive';
  /** Evidence files trashed one by one (ones not inside the folder). */
  looseFiles: number;
  looseFailed: number;
  /** The campaign's Google Sheet. 'left' = the server can't reach it. */
  sheet: 'trashed' | 'none' | 'left';
  folderUrl?: string;
}

/**
 * Before deleting a campaign: move its Drive evidence folder, any stray
 * evidence files and its Google Sheet to the Drive trash (Google empties
 * the trash after 30 days). Never throws; reports what it could not do.
 */
/** The company's labelled WhatsApp lines (older records: the single line). */
function companyLinesOf(company: {companyLines?: CompanyLine[]; companyWhatsapp?: string; companyWhatsappLabel?: string; companyName?: string}): CompanyLine[] {
  if (company.companyLines?.length) return company.companyLines;
  return company.companyWhatsapp
    ? [{number: company.companyWhatsapp, label: company.companyWhatsappLabel || company.companyName || 'Company'}]
    : [];
}

/**
 * Archived campaigns are read-only. The admin can still change the archive
 * settings, or delete the campaign.
 */
function refuseIfArchived(record: ServerCampaignRecord, res: Response, action = ''): boolean {
  if (!isCampaignArchived(record, getLocalDateString())) return false;
  if (action === 'set_retention') return false;
  res.status(409).json({
    error: 'This campaign is archived, so it is read-only. To reopen it, the admin can push back the archive date in its settings.',
  });
  return true;
}

async function cleanUpCampaignGoogleFiles(record: ServerCampaignRecord): Promise<CampaignCleanup> {
  const out: CampaignCleanup = {
    driveFolder: 'no_drive',
    looseFiles: 0,
    looseFailed: 0,
    sheet: record.googleSheetId ? 'left' : 'none',
  };
  let drive: Awaited<ReturnType<typeof companyDriveFor>> = null;
  try {
    drive = await companyDriveFor(campaignCompanyId(record));
  } catch {
    drive = null;
  }
  if (!drive) return out;
  const client = drive.client;
  try {
    const folderId = await client.findFolderByKey(evidenceFolders.campaign(record).key);
    if (folderId) {
      out.folderUrl = driveFolderUrl(folderId);
      await client.trashFile(folderId);
      out.driveFolder = 'trashed';
    } else {
      out.driveFolder = 'none';
    }
  } catch (err) {
    console.error('Campaign delete: could not trash Drive folder', err);
    out.driveFolder = 'failed';
  }
  // Evidence that never got filed into the folder (e.g. filing failed).
  const ids = [
    ...new Set([
      ...record.logs.map((l) => l.evidenceFileId).filter((x): x is string => Boolean(x)),
      ...record.logs.flatMap((l) => (l.evidenceFiles || []).map((f) => f.fileId)),
      ...Object.values(record.assignments || {}).flatMap((a) =>
        a.tasks.flatMap((t) => (t.files || []).map((f) => f.id)),
      ),
      ...(record.testerInfo?.files || []).map((f) => f.id),
    ]),
  ];
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(
      ids.slice(i, i + 5).map(async (fileId) => {
        try {
          const file = await client.getFile(fileId);
          if (file.trashed) return;
          await client.trashFile(fileId);
          out.looseFiles += 1;
        } catch (err) {
          if ((err as {status?: number}).status !== 404) out.looseFailed += 1;
        }
      }),
    );
  }
  if (record.googleSheetId) {
    try {
      await client.trashFile(record.googleSheetId);
      out.sheet = 'trashed';
    } catch {
      out.sheet = 'left';
    }
  }
  clearFolderCache();
  return out;
}

/**
 * Best-effort: move files to the company Drive trash (restorable there for
 * 30 days) when the record that referenced them is deleted. Returns how many
 * could not be trashed; never throws.
 */
async function trashDriveFiles(record: ServerCampaignRecord, fileIds: string[]): Promise<number> {
  const ids = [...new Set(fileIds.filter(Boolean))];
  if (!ids.length) return 0;
  let kept = 0;
  try {
    const drive = await companyDriveFor(campaignCompanyId(record));
    if (!drive) return ids.length;
    for (const id of ids) {
      try {
        await drive.client.trashFile(id);
      } catch {
        kept++;
      }
    }
  } catch {
    return ids.length;
  }
  return kept;
}

/** Clear assignment links (done marks and link requests) pointing at deleted logs. */
function unlinkDeletedLogs(record: ServerCampaignRecord, logIds: string[]) {
  const gone = new Set(logIds);
  for (const a of Object.values(record.assignments || {})) {
    for (const t of a?.tasks ?? []) {
      if (t.logId && gone.has(t.logId)) {
        delete t.logId;
        delete t.testCaseId;
      }
      if (t.claim && gone.has(t.claim.logId)) delete t.claim;
    }
  }
}

/** Every company-Drive file id referenced anywhere in a campaign. */
function allDriveFileIds(record: ServerCampaignRecord): string[] {
  return [
    ...record.logs.flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...(l.evidenceFileId ? [l.evidenceFileId] : [])]),
    ...Object.values(record.assignments || {}).flatMap((a) => (a?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id))),
    ...(record.testerInfo?.files || []).map((f) => f.id),
  ];
}

/** Rename "TC-007 · Tom · Login fails.png" and move it into its day folder. */
async function fileEvidence(
  client: DriveClient,
  record: ServerCampaignRecord,
  log: TestLog,
): Promise<void> {
  const fileIds = [
    ...new Set([
      ...(log.evidenceFiles || []).map((f) => f.fileId),
      ...(log.evidenceFileId ? [log.evidenceFileId] : []),
    ]),
  ];
  if (fileIds.length === 0) return;
  // Folder/file names use the tester's joined name, not the free-text
  // "executed by" field, so each tester has exactly one consistent folder.
  const testerName =
    record.testers.find((t) => t.id === log.testerId)?.name || log.testerName;
  const dayFolder = await ensureDayFolder(
    client,
    record,
    {uid: log.testerId, name: testerName},
    log.date,
  );
  for (const [idx, fileId] of fileIds.entries()) {
    const file = await client.getFile(fileId);
    const ext = file.appProperties?.tpExt || '';
    const currentParent = file.parents?.[0];
    const suffix = fileIds.length > 1 ? ` (${idx + 1})` : '';
    await client.updateFile(
      fileId,
      {
        name: `${log.testCaseId} · ${testerName} · ${(log.testTitle || log.description).slice(0, 60)}${suffix}${ext}`,
        appProperties: {tpLog: log.id, tpTestCase: log.testCaseId},
      },
      currentParent !== dayFolder
        ? {addParent: dayFolder, removeParent: currentParent}
        : undefined,
    );
  }
}

/** Clean the admin's "info for testers" (notes + named links). */
function sanitizeTesterInfo(raw: unknown): TesterInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as {notes?: unknown; links?: unknown; files?: unknown};
  const notes = typeof r.notes === 'string' ? r.notes.slice(0, 3000) : '';
  const links = (Array.isArray(r.links) ? r.links : [])
    .slice(0, 15)
    .map((l) => {
      const item = (l || {}) as {label?: unknown; url?: unknown};
      const url = normalizeAppLink(String(item.url || ''));
      return url
        ? {label: String(item.label || '').trim().slice(0, 60), url}
        : null;
    })
    .filter((l): l is {label: string; url: string} => Boolean(l));
  const files = (Array.isArray(r.files) ? r.files : [])
    .slice(0, 10)
    .map((raw) => {
      const f = (raw || {}) as {id?: unknown; name?: unknown; mimeType?: unknown; size?: unknown};
      const id = String(f.id || '').trim();
      if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return null;
      const size = Number(f.size);
      return {
        id,
        name: String(f.name || '').trim().slice(0, 200) || 'file',
        mimeType: String(f.mimeType || 'application/octet-stream').slice(0, 100),
        ...(Number.isFinite(size) && size > 0 && size <= MAX_EVIDENCE_BYTES
          ? {size: Math.round(size)}
          : {}),
      };
    })
    .filter((f): f is NonNullable<typeof f> => Boolean(f));
  return notes.trim() || links.length || files.length
    ? {notes, links, ...(files.length ? {files} : {})}
    : undefined;
}

/** Public origin of this deployment, e.g. https://testpool-xi.vercel.app */
function publicOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto =
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() ||
    req.protocol;
  const host =
    String(req.headers['x-forwarded-host'] || '').split(',')[0].trim() ||
    req.headers.host ||
    'localhost';
  return `${proto}://${host}`;
}

function safeReturnPath(value: unknown): string {
  const p = String(value || '/');
  return p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/api')
    ? p.slice(0, 200)
    : '/';
}

// ------------------------------------------------ link previews (OG) ------

let indexHtmlCache: {html: string; at: number} | null = null;

/** The built index.html (from disk locally, from the CDN on Vercel). */
async function loadIndexHtml(req: Request): Promise<string | null> {
  if (indexHtmlCache && Date.now() - indexHtmlCache.at < 5 * 60 * 1000) {
    return indexHtmlCache.html;
  }
  try {
    const html = IS_VERCEL
      ? await (await fetch(`${publicOrigin(req)}/`)).text()
      : await (await import('node:fs/promises')).readFile(
          path.resolve(process.cwd(), 'dist', 'index.html'),
          'utf8',
        );
    if (!html.includes('id="root"')) return null;
    indexHtmlCache = {html, at: Date.now()};
    return html;
  } catch (err) {
    console.error('Loading index.html for previews failed:', err);
    return null;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Replace the page's title and social-preview tags. */
function withPreviewMeta(
  html: string,
  meta: {title: string; description: string; image: string; url: string; imageAlt?: string},
): string {
  const set = (doc: string, key: string, value: string) => {
    const open = `="${key}" content="`;
    const i = doc.indexOf(open);
    if (i < 0) return doc;
    const start = i + open.length;
    const end = doc.indexOf('"', start);
    return doc.slice(0, start) + escapeHtml(value) + doc.slice(end);
  };
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  const pairs: [string, string][] = [
    ['description', meta.description],
    ['og:title', meta.title],
    ['og:description', meta.description],
    ['og:url', meta.url],
    ['og:image', meta.image],
    ['og:image:secure_url', meta.image],
    ['og:image:alt', meta.imageAlt || meta.title],
    ['twitter:title', meta.title],
    ['twitter:description', meta.description],
    ['twitter:image', meta.image],
  ];
  for (const [k, v] of pairs) out = set(out, k, v);
  return out;
}

function inviteSummary(record: ServerCampaignRecord): {title: string; description: string} {
  const preview = buildPublicInvitePreview(record);
  const days = getCampaignTotalDays(record.startDate, record.endDate);
  const when = isAwaitingStart(record)
    ? `${days}-day campaign, starts when the admin kicks off`
    : `${preview.startDate} to ${preview.endDate}`;
  const spots = preview.isFull
    ? 'This campaign is full.'
    : `${Math.max(0, preview.maxUsers - preview.currentUserCount)} spots left.`;
  const company = preview.companyName ? ` for ${preview.companyName}` : '';
  return {
    title: `Join ${preview.campaignName} on TestPool`,
    description: `${preview.ownerName} invited you to test${company}. ${when}. ${spots}`,
  };
}

interface CustomTokenPayload {
  uid: string;
  email: string;
  accountRole: AccountRole;
  exp: number;
}

function signCustomToken(user: ServerUserRecord): string {
  const payload: CustomTokenPayload = {
    uid: user.uid,
    email: user.email,
    accountRole: user.accountRole,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url',
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `tp1.${payloadB64}.${sig}`;
}

function verifyCustomToken(token: string): CustomTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'tp1') return null;
  const [, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8'),
    ) as CustomTokenPayload;
    if (!decoded.uid || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

let cachedCerts: {certs: Record<string, string>; expiresAt: number} | null =
  null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = {certs, expiresAt: now + maxAgeSec * 1000};
  return certs;
}

interface FirebaseClaims {
  sub: string;
  email?: string;
  name?: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
}

async function verifyFirebaseIdToken(
  token: string,
): Promise<FirebaseClaims | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf-8'),
    ) as {alg?: string; kid?: string};
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getFirebasePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    const valid = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
    if (!valid) return null;

    const claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8'),
    ) as FirebaseClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      claims.aud !== FIREBASE_PROJECT_ID ||
      claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      !claims.sub ||
      claims.exp <= nowSec ||
      claims.iat > nowSec + 300
    ) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

/*
 * Email/password sessions live in an HttpOnly cookie so a page refresh keeps
 * you signed in without exposing the token to scripts. SameSite=Lax means the
 * cookie is not sent on cross-site POST/PUT/DELETE requests (CSRF protection).
 */
const SESSION_COOKIE = 'tp_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // matches signCustomToken exp

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SEC * 1000,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/',
  });
}

function readSessionCookie(req: Request): string {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return '';
      }
    }
  }
  return '';
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const cookieToken = bearer ? '' : readSessionCookie(req);
  const token = bearer || cookieToken;
  if (!token) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }

  if (token.startsWith('tp1.')) {
    const verified = verifyCustomToken(token);
    if (!verified) {
      if (cookieToken) clearSessionCookie(res);
      res.status(401).json({error: 'Session expired. Please sign in again.'});
      return;
    }
    const userRecord = await getUserByUid(verified.uid);
    if (!userRecord) {
      res.status(401).json({error: 'Account not found'});
      return;
    }
    req.authUser = sanitizeUser(userRecord);
    next();
    return;
  }

  const fbClaims = await verifyFirebaseIdToken(token);
  if (!fbClaims) {
    res.status(401).json({error: 'Invalid or expired sign-in token'});
    return;
  }
  const userRecord = await getUserByUid(fbClaims.sub);
  if (!userRecord) {
    res.status(404).json({error: 'Profile setup not completed'});
    return;
  }
  req.authUser = sanitizeUser(userRecord);
  next();
}

async function getCampaignRecord(
  id: string,
): Promise<ServerCampaignRecord | null> {
  return (await storage()).getCampaign(id);
}

async function saveCampaignRecord(
  record: ServerCampaignRecord,
  opts: {skipSheetDirty?: boolean} = {},
): Promise<void> {
  // Any data change makes a linked, auto-syncing sheet stale. The client polls
  // the sync endpoint, which writes the sheet and clears this marker. Sheet
  // metadata writes pass skipSheetDirty so syncing never marks itself dirty.
  if (
    !opts.skipSheetDirty &&
    record.googleSheetId &&
    record.sheetAutoSync !== false
  ) {
    record.sheetDirtyAt = new Date().toISOString();
  }
  await (await storage()).saveCampaign(record);
}

/**
 * Saves ONLY sheet-sync metadata, applied onto a freshly re-read campaign.
 * Sync endpoints hold a record across slow Google network calls; writing that
 * stale copy back would silently erase concurrent changes (e.g. a just-saved
 * assignment attachment). Merging onto fresh state prevents the lost update.
 */
async function saveSheetMetadata(
  campaignId: string,
  patch: Partial<ServerCampaignRecord>,
): Promise<ServerCampaignRecord | null> {
  const fresh = await getCampaignRecord(campaignId);
  if (!fresh) return null;
  Object.assign(fresh, patch);
  await saveCampaignRecord(fresh, {skipSheetDirty: true});
  return fresh;
}

async function deleteCampaignRecord(id: string): Promise<boolean> {
  return (await storage()).deleteCampaign(id);
}

async function listCampaignRecords(): Promise<ServerCampaignRecord[]> {
  return (await storage()).listCampaigns();
}

function clampUserLimits(
  rawMin: unknown,
  rawMax: unknown,
): {minUsers: number; maxUsers: number} {
  const parsedMax = Number(rawMax);
  const maxUsers = Number.isFinite(parsedMax)
    ? Math.min(
        MAX_CAMPAIGN_USERS,
        Math.max(MIN_CAMPAIGN_USERS, Math.round(parsedMax)),
      )
    : MAX_CAMPAIGN_USERS;

  const parsedMin = Number(rawMin);
  let minUsers = Number.isFinite(parsedMin)
    ? Math.min(
        MAX_CAMPAIGN_USERS,
        Math.max(MIN_CAMPAIGN_USERS, Math.round(parsedMin)),
      )
    : MIN_CAMPAIGN_USERS;

  if (minUsers > maxUsers) {
    minUsers = maxUsers;
  }
  return {minUsers, maxUsers};
}

function getJoinedTesterCount(record: ServerCampaignRecord): number {
  return record.testers.filter((t) => t.role !== 'admin').length;
}

function resolveCompanyName(record: ServerCampaignRecord): string {
  return (
    record.companyName?.trim() ||
    record.projectName?.trim() ||
    record.ownerName?.trim() ||
    record.name
  );
}

async function findCampaignByCodeOrId(
  rawCodeOrId: string,
): Promise<ServerCampaignRecord | null> {
  const raw = rawCodeOrId.trim();
  if (!raw) return null;
  const store = await storage();
  return (await store.findCampaignByInviteCode(raw)) ?? (await store.getCampaign(raw));
}

function sanitizeCampaign(
  record: ServerCampaignRecord,
  viewer?: AuthUser,
): Campaign {
  const {adminPinHash: _h, adminPinSalt: _s, removedUserIds: _r, sheetDirtyAt: _d, ...publicFields} = record;
  const viewerUid = viewer?.uid;
  const isOwner = canManageCampaign(record, viewer);
  const limits = clampUserLimits(record.minUsers, record.maxUsers);
  // Assignments are private: a tester only sees their own.
  const ownTesterId = record.testers.find((t) => t.userId && t.userId === viewerUid)?.id;
  const assignments = isOwner
    ? record.assignments
    : ownTesterId && record.assignments?.[ownTesterId]
      ? {[ownTesterId]: record.assignments[ownTesterId]}
      : undefined;
  // QAT remarks are private too.
  const qatNotes = isOwner
    ? record.qatNotes
    : ownTesterId && record.qatNotes?.[ownTesterId]
      ? {[ownTesterId]: record.qatNotes[ownTesterId]}
      : undefined;
  // Mirrors the submit check, which testers can't work out from their own assignments.
  const ownCasesBlocked =
    record.allowOwnCases === false &&
    Object.values(record.assignments ?? {}).some((a) => (a?.tasks ?? []).some((t) => t.caseId));
  return {
    ...publicFields,
    assignments,
    qatNotes,
    ownCasesBlocked,
    canManage: isOwner,
    companyName: resolveCompanyName(record),
    ownerEmail: isOwner ? record.ownerEmail : undefined,
    minUsers: limits.minUsers,
    maxUsers: limits.maxUsers,
    customFields: publicFields.customFields ?? [],
    version: publicFields.version ?? 1,
    versionHistory: publicFields.versionHistory ?? [],
    testers: publicFields.testers.map((t) => ({
      ...t,
      email: isOwner || t.userId === viewerUid ? t.email : undefined,
    })),
    logs: isOwner
      ? publicFields.logs
      : redactOthersLogs(publicFields.logs, publicFields.testers, viewerUid),
    notifications: isOwner
      ? (publicFields.notifications ?? [])
      : (publicFields.notifications ?? []).map(
          ({driveUrl: _d, ...n}) => n as CampaignNotification,
        ),
    hasAdminPin: false,
  };
}

/**
 * Testers only ever receive their own logs in full. Other people's logs keep
 * just what the leaderboard needs (who, when, result, severity, points), so
 * nobody can read or copy another tester's bug details or evidence links.
 */
function redactOthersLogs(
  logs: TestLog[],
  testers: ServerCampaignRecord['testers'],
  viewerUid?: string,
): TestLog[] {
  const myTesterIds = new Set(
    testers.filter((t) => viewerUid && t.userId === viewerUid).map((t) => t.id),
  );
  return logs.map((log) =>
    myTesterIds.has(log.testerId)
      ? log
      : {
          id: log.id,
          campaignId: log.campaignId,
          testerId: log.testerId,
          testerName: log.testerName,
          date: log.date,
          dayNumber: log.dayNumber,
          scenarioId: '',
          testCaseId: '',
          description: '',
          prerequisite: '',
          steps: '',
          inputs: '',
          expectedOutput: '',
          actualOutput: '',
          testResult: log.testResult,
          severity: log.severity,
          isDuplicate: log.isDuplicate,
          screenshotUrl: '',
          device: '',
          comments: '',
          manualXp: log.manualXp,
          xp: log.xp,
          // Keep the lifecycle timing so the owner's own QAT (done-so-far,
          // done-today, points) computes from the same record as the admin's.
          reviewStatus: log.reviewStatus,
          reviewedAt: log.reviewedAt,
          createdAt: log.createdAt,
        },
  );
}

/** Next campaign-wide test case ID: TC-001, TC-002, ... */
/** Testers' own cases in campaigns with imported case IDs: OWN-001, OWN-002… */
function nextOwnCaseId(logs: TestLog[]): string {
  let max = 0;
  for (const l of logs) {
    const m = /^OWN-(\d+)$/i.exec(l.testCaseId || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `OWN-${String(max + 1).padStart(3, '0')}`;
}

function nextTestCaseId(logs: TestLog[]): string {
  let max = 0;
  for (const l of logs) {
    const m = /^TC-(\d+)$/i.exec(l.testCaseId || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `TC-${String(max + 1).padStart(3, '0')}`;
}

/**
 * Checks whether a Google Drive/Docs link opens without signing in. Google
 * redirects anonymous visitors of private files to its sign-in page.
 */
async function checkDriveVisibility(
  rawUrl: string,
): Promise<'public' | 'private' | 'not_found' | 'unknown'> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'unknown';
  }
  if (
    url.protocol !== 'https:' ||
    !['drive.google.com', 'docs.google.com'].includes(url.hostname)
  ) {
    return 'unknown';
  }
  try {
    const res = await fetch(url.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
      headers: {'User-Agent': 'Mozilla/5.0 (TestPool link check)'},
    });
    const location = res.headers.get('location') || '';
    if (res.status >= 300 && res.status < 400) {
      if (/accounts\.google\.com|ServiceLogin|\/signin/i.test(location)) {
        return 'private';
      }
      // Other redirects (e.g. /open?id= -> /file/d/...) : follow once.
      if (location && /^https:\/\/(drive|docs)\.google\.com\//.test(location)) {
        return location === rawUrl ? 'unknown' : checkDriveVisibility(location);
      }
      return 'unknown';
    }
    if (res.status === 200) return 'public';
    if (res.status === 401 || res.status === 403) return 'private';
    if (res.status === 404) return 'not_found';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function buildJoinPreview(
  record: ServerCampaignRecord,
  viewer: AuthUser,
): CampaignJoinPreview {
  const limits = clampUserLimits(record.minUsers, record.maxUsers);
  const currentUserCount = getJoinedTesterCount(record);
  const isOwner = canManageCampaign(record, viewer);
  const isJoined = record.testers.some((t) => t.userId === viewer.uid);
  const isAdminBlocked = viewer.accountRole === 'admin';
  const companyConflict = Boolean(
    viewer.accountRole === 'user' &&
      viewer.companyOwnerId &&
      record.ownerId &&
      viewer.companyOwnerId !== campaignCompanyId(record),
  );
  return {
    id: record.id,
    name: record.name,
    companyName: resolveCompanyName(record),
    companyOwnerId: campaignCompanyId(record),
    ownerName: record.ownerName,
    inviteCode: record.inviteCode,
    startDate: record.startDate,
    endDate: record.endDate,
    totalPool: record.totalPool,
    moneyUndecided: record.moneyUndecided,
    currency: record.currency,
    dailyRate: record.dailyRate,
    maxParticipation: record.maxParticipation,
    streakBonus: record.streakBonus,
    minDaysToQualify: record.minDaysToQualify,
    minCasesToQualify: record.minCasesToQualify,
    minBugsToQualify: record.minBugsToQualify,
    minLogsPerDay: record.minLogsPerDay,
    minImprovementsToQualify: record.minImprovementsToQualify,
    allowanceMode: record.allowanceMode,
    dailyPot: record.dailyPot,
    roundingStep: record.roundingStep,
    pointsConfig: record.pointsConfig,
    sharingMode: record.sharingMode,
    minUsers: limits.minUsers,
    maxUsers: limits.maxUsers,
    currentUserCount,
    isFull: currentUserCount >= limits.maxUsers,
    isOwner,
    isJoined,
    isAdminBlocked,
    companyConflict,
    boundCompanyName: viewer.companyName,
    isLocked: record.isLocked || isCampaignExpiredByClock(record),
    version: record.version ?? 1,
    googleDriveFolderUrl: record.googleDriveFolderUrl,
    customFields: record.customFields ?? [],
    requireEvidenceForPass: record.requireEvidenceForPass,
  };
}

function buildPublicInvitePreview(
  record: ServerCampaignRecord,
): PublicInvitePreview {
  const limits = clampUserLimits(record.minUsers, record.maxUsers);
  const currentUserCount = getJoinedTesterCount(record);
  return {
    id: record.id,
    companyName: resolveCompanyName(record),
    campaignName: record.name,
    ownerName: record.ownerName,
    inviteCode: record.inviteCode,
    startDate: record.startDate,
    endDate: record.endDate,
    minUsers: limits.minUsers,
    maxUsers: limits.maxUsers,
    currentUserCount,
    isFull: currentUserCount >= limits.maxUsers,
  };
}

function sanitizeCustomFields(
  raw: unknown,
  fallback: CustomFieldDefinition[] = [],
): CustomFieldDefinition[] {
  if (!Array.isArray(raw)) return fallback;
  const allowedTypes: CustomFieldType[] = ['text', 'number', 'select', 'url'];
  const cleaned: CustomFieldDefinition[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomFieldDefinition>;
    const label = String(obj.label || '').trim().slice(0, 48);
    if (!label) continue;
    let id = String(obj.id || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 40);
    if (!id) {
      id = `cf_${cleaned.length + 1}_${label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 16)}`;
    }
    if (seenIds.has(id)) {
      id = `${id}_${cleaned.length + 1}`;
    }
    seenIds.add(id);
    const type: CustomFieldType = allowedTypes.includes(
      obj.type as CustomFieldType,
    )
      ? (obj.type as CustomFieldType)
      : 'text';
    const options =
      type === 'select' && Array.isArray(obj.options)
        ? obj.options
            .map((o) => String(o || '').trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 15)
        : undefined;
    cleaned.push({
      id,
      label,
      type,
      required: Boolean(obj.required),
      placeholder: obj.placeholder
        ? String(obj.placeholder).trim().slice(0, 80)
        : undefined,
      ...(options && options.length > 0 ? {options} : {}),
    });
  }
  return cleaned;
}

/** Adds one line to a log's history (kept to the last 50). */
function withHistory(l: TestLog, by: string, what: string, via?: 'assistant'): TestLog {
  const entry = {at: new Date().toISOString(), by, what, ...(via ? {via} : {})};
  return {...l, history: [...(l.history ?? []), entry].slice(-50)};
}

function appendNotification(
  existing: CampaignNotification[] | undefined,
  item: Omit<CampaignNotification, 'id' | 'createdAt'>,
): CampaignNotification[] {
  const entry: CampaignNotification = {
    ...item,
    id: generateId('ntf'),
    createdAt: new Date().toISOString(),
  };
  return [entry, ...(existing || [])].slice(0, 200);
}

/* ---------------- Web Push (self-hosted, no external service) ---------------- */

let vapidCache: {publicKey: string; privateKey: string; subject: string} | null = null;

async function getVapid(): Promise<{publicKey: string; privateKey: string; subject: string}> {
  if (vapidCache) return vapidCache;
  const wp = await loadWebPush();
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@testpool.local';
  if (pub && priv) {
    vapidCache = {publicKey: pub, privateKey: priv, subject};
  } else {
    const keys = wp.generateVAPIDKeys();
    vapidCache = {publicKey: keys.publicKey, privateKey: keys.privateKey, subject};
    console.warn(
      'VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set — generated ephemeral keys. Set them in env for stable push subscriptions.',
    );
  }
  wp.setVapidDetails(vapidCache.subject, vapidCache.publicKey, vapidCache.privateKey);
  return vapidCache;
}

/**
 * Sends the campaign's newest notification as a Web Push to every member
 * (owner, co-admins, testers) except the actor. Dead subscriptions (404/410)
 * are pruned. Fire-and-forget: never blocks the triggering request.
 */
async function pushLatestNotification(
  record: ServerCampaignRecord,
  excludeUid?: string,
): Promise<void> {
  try {
    const n = record.notifications?.[0];
    if (!n) return;
    const companyId = campaignCompanyId(record);
    const memberUids = new Set<string>();
    if (record.ownerId) memberUids.add(record.ownerId);
    for (const t of record.testers) if (t.userId) memberUids.add(t.userId);
    for (const u of await listUsers()) {
      if (u.accountRole === 'admin' && companyIdOfUser(u) === companyId) {
        memberUids.add(u.uid);
      }
    }
    if (excludeUid) memberUids.delete(excludeUid);
    await pushToUids(memberUids, {
      title: 'TestPool',
      body: `${record.name}: ${n.message}`,
      url: `/campaign/${record.id}`,
      tag: n.id,
    });
  } catch (err) {
    console.error('pushLatestNotification failed:', err);
  }
}

/**
 * Tells each tester whose failed logs were just set to "Corrected and
 * finalised" that the issue they found was fixed (only them, not the team).
 */
async function pushFindsFixed(record: ServerCampaignRecord, fixedLogs: TestLog[], excludeUid?: string): Promise<void> {
  try {
    const byUid = new Map<string, string[]>();
    for (const l of fixedLogs) {
      const uid = record.testers.find((t) => t.id === l.testerId)?.userId;
      if (!uid || uid === excludeUid) continue;
      byUid.set(uid, [...(byUid.get(uid) ?? []), l.testCaseId]);
    }
    for (const [uid, ids] of byUid) {
      const shown = ids.slice(0, 3).join(', ') + (ids.length > 3 ? ` and ${ids.length - 3} more` : '');
      await pushToUids(new Set([uid]), {
        title: ids.length === 1 ? 'The issue you found was fixed' : `${ids.length} issues you found were fixed`,
        body: `${record.name}: ${shown}. Thanks for testing.`,
        url: `/campaign/${record.id}`,
        tag: `fixed-${record.id}-${uid}`,
      });
    }
  } catch (err) {
    console.error('pushFindsFixed failed:', err);
  }
}

/** Sends one Web Push to each user's devices; dead subscriptions (404/410) are pruned. */
async function pushToUids(uids: Set<string>, message: {title: string; body: string; url: string; tag: string}): Promise<void> {
  if (uids.size === 0) return;
  const wp = await loadWebPush();
  await getVapid();
  const payload = JSON.stringify(message);
  for (const uid of uids) {
    const user = await getUserByUid(uid);
    const subs = user?.pushSubscriptions || [];
    if (!user || subs.length === 0) continue;
    const valid: typeof subs = [];
    for (const sub of subs) {
      try {
        await wp.sendNotification(sub, payload);
        valid.push(sub);
      } catch (err) {
        const status = (err as {statusCode?: number}).statusCode;
        if (status === 404 || status === 410) {
          // subscription gone: prune silently
        } else {
          valid.push(sub);
          console.error('Push send failed:', err);
        }
      }
    }
    if (valid.length !== subs.length) {
      user.pushSubscriptions = valid;
      user.updatedAt = new Date().toISOString();
      await saveUserRecord(user);
    }
  }
}

function sanitizeNumber(value: unknown, fallback: number, min = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, n);
}

function sanitizeCurrency(val: unknown): CurrencySymbol {
  if (val === '₦' || val === '$' || val === '£' || val === '€') return val;
  return '₦';
}

function sanitizePointsConfig(
  raw: Partial<PointsConfig> | undefined,
  fallback: PointsConfig,
): PointsConfig {
  if (!raw) return fallback;
  return {
    minorFull: sanitizeNumber(raw.minorFull, fallback.minorFull),
    minorDup: sanitizeNumber(raw.minorDup, fallback.minorDup),
    majorFull: sanitizeNumber(raw.majorFull, fallback.majorFull),
    majorDup: sanitizeNumber(raw.majorDup, fallback.majorDup),
    criticalFull: sanitizeNumber(raw.criticalFull, fallback.criticalFull),
    criticalDup: sanitizeNumber(raw.criticalDup, fallback.criticalDup),
    improvementFull: sanitizeNumber(
      raw.improvementFull,
      fallback.improvementFull,
    ),
    improvementDup: sanitizeNumber(raw.improvementDup, fallback.improvementDup),
    pass: sanitizeNumber(raw.pass, fallback.pass),
  };
}

function sanitizeVisibleFields(
  raw: Partial<VisibleFieldsConfig> | undefined,
  fallback: VisibleFieldsConfig,
): VisibleFieldsConfig {
  if (!raw) return fallback;
  return {
    scenarioId:
      typeof raw.scenarioId === 'boolean'
        ? raw.scenarioId
        : fallback.scenarioId,
    prerequisite:
      typeof raw.prerequisite === 'boolean'
        ? raw.prerequisite
        : fallback.prerequisite,
    steps: typeof raw.steps === 'boolean' ? raw.steps : fallback.steps,
    inputs: typeof raw.inputs === 'boolean' ? raw.inputs : fallback.inputs,
    expectedOutput:
      typeof raw.expectedOutput === 'boolean'
        ? raw.expectedOutput
        : fallback.expectedOutput,
    actualOutput:
      typeof raw.actualOutput === 'boolean'
        ? raw.actualOutput
        : fallback.actualOutput,
    device: typeof raw.device === 'boolean' ? raw.device : fallback.device,
    screenshot:
      typeof raw.screenshot === 'boolean'
        ? raw.screenshot
        : fallback.screenshot,
    comments:
      typeof raw.comments === 'boolean' ? raw.comments : fallback.comments,
    moduleName:
      typeof raw.moduleName === 'boolean'
        ? raw.moduleName
        : (fallback.moduleName ?? true),
    releaseVersion:
      typeof raw.releaseVersion === 'boolean'
        ? raw.releaseVersion
        : (fallback.releaseVersion ?? true),
    designedMeta:
      typeof raw.designedMeta === 'boolean'
        ? raw.designedMeta
        : (fallback.designedMeta ?? true),
    dependencies:
      typeof raw.dependencies === 'boolean'
        ? raw.dependencies
        : (fallback.dependencies ?? true),
    testTitle:
      typeof raw.testTitle === 'boolean'
        ? raw.testTitle
        : (fallback.testTitle ?? true),
    postCondition:
      typeof raw.postCondition === 'boolean'
        ? raw.postCondition
        : (fallback.postCondition ?? true),
  };
}

function sanitizeSharingMode(val: unknown, fallback: SharingMode): SharingMode {
  if (val === 'auto' || val === 'manual_percent' || val === 'manual_amount') {
    return val;
  }
  return fallback;
}

function sanitizeManualOverrides(
  raw: Record<string, ManualPayoutOverride> | undefined,
  fallback: Record<string, ManualPayoutOverride> | undefined,
): Record<string, ManualPayoutOverride> {
  if (!raw || typeof raw !== 'object') return fallback || {};
  const cleaned: Record<string, ManualPayoutOverride> = {};
  for (const [testerId, ov] of Object.entries(raw)) {
    if (!ov || typeof ov !== 'object') continue;
    const entry: ManualPayoutOverride = {testerId};
    if (typeof ov.manualXp === 'number' && Number.isFinite(ov.manualXp)) {
      entry.manualXp = Math.max(0, Math.round(ov.manualXp));
    }
    if (
      typeof ov.sharePercent === 'number' &&
      Number.isFinite(ov.sharePercent)
    ) {
      entry.sharePercent = Math.max(0, ov.sharePercent);
    }
    if (
      typeof ov.participationAmount === 'number' &&
      Number.isFinite(ov.participationAmount)
    ) {
      entry.participationAmount = Math.max(0, ov.participationAmount);
    }
    if (
      typeof ov.performanceAmount === 'number' &&
      Number.isFinite(ov.performanceAmount)
    ) {
      entry.performanceAmount = Math.max(0, ov.performanceAmount);
    }
    if (typeof ov.finalPayout === 'number' && Number.isFinite(ov.finalPayout)) {
      entry.finalPayout = Math.max(0, ov.finalPayout);
    }
    cleaned[testerId] = entry;
  }
  return cleaned;
}

function recalculateAllLogs(record: ServerCampaignRecord): ServerCampaignRecord {
  const updatedLogs = record.logs.map((log) => ({
    ...log,
    dayNumber: getDayNumberForDate(record.startDate, log.date),
    xp: calculateLogXp(
      log.testResult,
      log.severity,
      log.isDuplicate,
      record.pointsConfig,
      log.manualXp,
    ),
  }));
  const updated: ServerCampaignRecord = {
    ...record,
    logs: updatedLogs,
    updatedAt: new Date().toISOString(),
  };
  const summary = calculateCampaignSummary(updated);
  updated.testers = updated.testers.map((t) => {
    const st = summary.standings.find((s) => s.tester.id === t.id);
    if (!st) return t;
    return {
      ...t,
      badges: st.badges,
      streak: st.streak,
      league: st.effectiveLeague,
    };
  });
  return updated;
}

/** Builds the Express app with all API routes (no frontend, no listen). */
export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // Behind a proxy (Vercel, Cloud Run, nginx) so req.ip is the client address.
  app.set('trust proxy', 1);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  if (CONFIG_ERRORS.length > 0) {
    app.use('/api', (_req: Request, res: Response) => {
      res.status(503).json({error: `Server misconfigured: ${CONFIG_ERRORS.join(' ')}`});
    });
  }
  app.use(express.json({limit: '6mb'}));
  const authLimiter = rateLimit(20, 15 * 60 * 1000);
  app.post(
    ['/api/auth/login', '/api/auth/register', '/api/auth/google'],
    authLimiter,
  );

  // ---------- PUBLIC INVITE PREVIEW FOR AUTH GATE ----------
  app.get('/api/public/invite/:code', async (req: Request, res: Response) => {
    try {
      const rawCode = String(req.params.code || '').trim();
      if (!rawCode) {
        res.status(400).json({error: 'Invite code is required'});
        return;
      }
      const match = await findCampaignByCodeOrId(rawCode);
      if (!match) {
        res.status(404).json({error: 'Invite link not found'});
        return;
      }
      res.json({invite: buildPublicInvitePreview(match)});
    } catch (err) {
      console.error('GET /api/public/invite/:code error:', err);
      res.status(500).json({error: 'Failed to resolve invite link'});
    }
  });

  // ---------- AUTH ROUTES ----------
  app.get(
    '/api/auth/me',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      res.json({
        user: {...authUser, hideMoney: await companyHideMoney(authUser)},
      });
    },
  );

  /*
   * Hide-money is a company-wide admin setting: every admin in the company can
   * flip it, and every member of the company sees the masked amounts.
   */
  app.put(
    '/api/company/hide-money',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res.status(403).json({error: 'Only company admins can change this'});
          return;
        }
        const hidden = Boolean((req.body || {}).hidden);
        const companyId = companyIdOfUser(authUser);
        const company = await getUserByUid(companyId);
        if (!company) {
          res.status(404).json({error: 'Company not found'});
          return;
        }
        company.hideMoney = hidden;
        company.updatedAt = new Date().toISOString();
        await saveUserRecord(company);
        res.json({hidden});
      } catch (err) {
        console.error('PUT /api/company/hide-money error:', err);
        res.status(500).json({error: 'Failed to save money visibility'});
      }
    },
  );

  // Web Push: public key for subscribe(), plus per-user subscription storage.
  app.get('/api/push/vapid-public-key', async (_req: Request, res: Response) => {
    try {
      const v = await getVapid();
      res.json({publicKey: v.publicKey});
    } catch {
      res.json({publicKey: null});
    }
  });

  app.post(
    '/api/push/subscribe',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const sub = (req.body || {}).subscription as
        | {endpoint?: unknown; keys?: {p256dh?: unknown; auth?: unknown}}
        | undefined;
      const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
      const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh : '';
      const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth : '';
      if (!endpoint || !p256dh || !auth) {
        res.status(400).json({error: 'Invalid push subscription'});
        return;
      }
      const user = await getUserByUid(req.authUser!.uid);
      if (!user) {
        res.status(404).json({error: 'User not found'});
        return;
      }
      const subs = (user.pushSubscriptions || []).filter((s) => s.endpoint !== endpoint);
      subs.push({endpoint, keys: {p256dh, auth}});
      user.pushSubscriptions = subs.slice(-5);
      user.updatedAt = new Date().toISOString();
      await saveUserRecord(user);
      res.json({ok: true});
    },
  );

  app.post(
    '/api/push/unsubscribe',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const endpoint = String((req.body || {}).endpoint || '');
      const user = await getUserByUid(req.authUser!.uid);
      if (!user) {
        res.status(404).json({error: 'User not found'});
        return;
      }
      user.pushSubscriptions = (user.pushSubscriptions || []).filter(
        (s) => s.endpoint !== endpoint,
      );
      user.updatedAt = new Date().toISOString();
      await saveUserRecord(user);
      res.json({ok: true});
    },
  );

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({success: true});
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        name?: string;
        email?: string;
        password?: string;
        accountRole?: AccountRole;
        companyName?: string;
        inviteCode?: string;
      };
      const name = String(body.name || '').trim().slice(0, 60);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const accountRole: AccountRole =
        body.accountRole === 'admin' ? 'admin' : 'user';
      const requestedCompanyName = String(body.companyName || '')
        .trim()
        .slice(0, 80);
      const inviteCode = String(body.inviteCode || '').trim();

      if (!name) {
        res.status(400).json({error: 'Full name is required'});
        return;
      }
      if (accountRole === 'admin' && !requestedCompanyName) {
        res.status(400).json({error: 'Company or team name is required for Admin accounts'});
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({error: 'Valid email address is required'});
        return;
      }
      if (password.length < 8) {
        res
          .status(400)
          .json({error: 'Password must be at least 8 characters long'});
        return;
      }

      const existing = await getUserByEmail(email);
      if (existing) {
        res.status(409).json({
          error: 'An account with this email already exists. Please sign in.',
        });
        return;
      }

      const uid = generateId('usr');
      let companyName =
        accountRole === 'admin' ? requestedCompanyName : undefined;
      let companyOwnerId = accountRole === 'admin' ? uid : undefined;

      if (accountRole === 'user' && inviteCode) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          companyOwnerId = campaignCompanyId(invitedCampaign);
          companyName = resolveCompanyName(invitedCampaign);
        }
      }

      const {salt, hash} = hashPassword(password);
      const nowIso = new Date().toISOString();
      const user: ServerUserRecord = {
        uid,
        email,
        name,
        accountRole,
        provider: 'password',
        ...(companyName ? {companyName} : {}),
        ...(companyOwnerId ? {companyOwnerId} : {}),
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveUserRecord(user);
      const token = signCustomToken(user);
      setSessionCookie(res, token);
      res.status(201).json({token, user: await userWithCompanySettings(user)});
    } catch (err) {
      console.error('POST /api/auth/register error:', err);
      res.status(500).json({error: 'Failed to create account'});
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        email?: string;
        password?: string;
        inviteCode?: string;
      };
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const inviteCode = String(body.inviteCode || '').trim();

      const user = await getUserByEmail(email);
      if (
        !user ||
        user.provider !== 'password' ||
        !user.passwordSalt ||
        !user.passwordHash
      ) {
        res.status(401).json({error: 'Invalid email or password'});
        return;
      }

      if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        res.status(401).json({error: 'Invalid email or password'});
        return;
      }

      if (user.accountRole === 'user' && inviteCode && !user.companyOwnerId) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          user.companyOwnerId = campaignCompanyId(invitedCampaign);
          user.companyName = resolveCompanyName(invitedCampaign);
          user.updatedAt = new Date().toISOString();
          await saveUserRecord(user);
        }
      }

      const token = signCustomToken(user);
      setSessionCookie(res, token);
      res.json({token, user: await userWithCompanySettings(user)});
    } catch (err) {
      console.error('POST /api/auth/login error:', err);
      res.status(500).json({error: 'Failed to sign in'});
    }
  });

  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({error: 'Google sign-in token is required'});
        return;
      }

      const claims = await verifyFirebaseIdToken(token);
      if (!claims || !claims.email) {
        res.status(401).json({error: 'Invalid Google sign-in token'});
        return;
      }

      const body = (req.body || {}) as {
        accountRole?: AccountRole;
        name?: string;
        companyName?: string;
        inviteCode?: string;
      };
      const existing = await getUserByUid(claims.sub);
      const nowIso = new Date().toISOString();
      const inviteCode = String(body.inviteCode || '').trim();

      if (existing) {
        if (
          existing.accountRole === 'user' &&
          inviteCode &&
          !existing.companyOwnerId
        ) {
          const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
          if (invitedCampaign && invitedCampaign.ownerId) {
            existing.companyOwnerId = campaignCompanyId(invitedCampaign);
            existing.companyName = resolveCompanyName(invitedCampaign);
            existing.updatedAt = nowIso;
            await saveUserRecord(existing);
          }
        }
        res.json({user: await userWithCompanySettings(existing)});
        return;
      }

      // New Google account with no role chosen yet (plain "Sign in with
      // Google"): let the client run the account setup step instead of
      // silently creating a tester account.
      if (body.accountRole !== 'admin' && body.accountRole !== 'user') {
        res
          .status(404)
          .json({error: 'Account setup required', needsOnboarding: true});
        return;
      }

      const accountRole: AccountRole =
        body.accountRole === 'admin' ? 'admin' : 'user';
      const displayName =
        String(body.name || claims.name || claims.email.split('@')[0] || 'User')
          .trim()
          .slice(0, 60) || 'User';
      const requestedCompanyName = String(body.companyName || '')
        .trim()
        .slice(0, 80);

      let companyName =
        accountRole === 'admin'
          ? requestedCompanyName || `${displayName}'s Team`
          : undefined;
      let companyOwnerId = accountRole === 'admin' ? claims.sub : undefined;

      if (accountRole === 'user' && inviteCode) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          companyOwnerId = campaignCompanyId(invitedCampaign);
          companyName = resolveCompanyName(invitedCampaign);
        }
      }

      const created: ServerUserRecord = {
        uid: claims.sub,
        email: claims.email.toLowerCase(),
        name: displayName,
        accountRole,
        provider: 'google',
        ...(companyName ? {companyName} : {}),
        ...(companyOwnerId ? {companyOwnerId} : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveUserRecord(created);
      res.status(201).json({user: await userWithCompanySettings(created)});
    } catch (err) {
      console.error('POST /api/auth/google error:', err);
      res.status(500).json({error: 'Google sign-in failed'});
    }
  });

  // ---------- ACCOUNT PROFILE & DELETE ----------
  app.put(
    '/api/auth/profile',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as {
          name?: string;
          companyName?: string;
          avatarSeed?: string;
          whatsapp?: string;
        };
        const user = await getUserByUid(authUser.uid);
        if (!user) {
          res.status(404).json({error: 'User not found'});
          return;
        }
        // Admins can share a WhatsApp number so their team can follow up there.
        if (body.whatsapp !== undefined && user.accountRole === 'admin') {
          const number = normalizeWhatsapp(body.whatsapp);
          if (number === null) {
            res.status(400).json({error: WHATSAPP_FORMAT_ERROR});
            return;
          }
          if (number) user.whatsapp = number;
          else delete user.whatsapp;
        }
        if (body.name !== undefined) {
          user.name = String(body.name || '').trim().slice(0, 60) || user.name;
        }
        if (body.companyName !== undefined && user.accountRole === 'admin') {
          user.companyName =
            String(body.companyName || '').trim().slice(0, 80) ||
            user.companyName;
        }
        let seedChanged = false;
        if (body.avatarSeed !== undefined) {
          const seed = String(body.avatarSeed || '').toLowerCase();
          if (!/^[a-z0-9]{1,24}$/.test(seed)) {
            res.status(400).json({error: 'Invalid avatar'});
            return;
          }
          seedChanged = seed !== user.avatarSeed;
          user.avatarSeed = seed;
        }
        user.updatedAt = new Date().toISOString();
        await saveUserRecord(user);
        // Everyone sees the same avatar: copy it onto their campaign entries.
        if (seedChanged) {
          for (const record of await listCampaignRecords()) {
            const mine = record.testers.filter((t) => t.userId === user.uid);
            if (mine.length === 0) continue;
            for (const t of mine) t.avatarSeed = user.avatarSeed;
            await saveCampaignRecord(record);
          }
        }
        res.json({user: await userWithCompanySettings(user)});
      } catch (err) {
        console.error('PUT /api/auth/profile error:', err);
        res.status(500).json({error: 'Failed to update profile'});
      }
    },
  );

  // The company WhatsApp line (boss, HR desk...). Any admin in the company can set it.
  app.get(
    '/api/company/whatsapp',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.accountRole !== 'admin') {
        res.status(403).json({error: 'Only company admins can see this'});
        return;
      }
      const company = await getUserByUid(companyIdOfUser(authUser));
      res.json({lines: company ? companyLinesOf(company) : []});
    },
  );

  app.put(
    '/api/company/whatsapp',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res.status(403).json({error: 'Only company admins can change this'});
          return;
        }
        const body = (req.body || {}) as {lines?: unknown};
        const raw = Array.isArray(body.lines) ? body.lines.slice(0, 5) : [];
        const lines: CompanyLine[] = [];
        for (const item of raw) {
          const l = (item || {}) as {number?: unknown; label?: unknown};
          const number = normalizeWhatsapp(l.number);
          if (number === null) {
            res.status(400).json({error: WHATSAPP_FORMAT_ERROR});
            return;
          }
          if (!number) continue;
          const label = String(l.label ?? '').trim().slice(0, 40);
          if (!label) {
            res.status(400).json({error: 'Give each number a label, e.g. “Daily reports” or “Ada (MD)”.'});
            return;
          }
          if (!lines.some((x) => x.number === number)) lines.push({number, label});
        }
        const company = await getUserByUid(companyIdOfUser(authUser));
        if (!company) {
          res.status(404).json({error: 'Company not found'});
          return;
        }
        if (lines.length) {
          company.companyLines = lines;
          // Keep the old single-line fields in step for older clients.
          company.companyWhatsapp = lines[0].number;
          company.companyWhatsappLabel = lines[0].label;
        } else {
          delete company.companyLines;
          delete company.companyWhatsapp;
          delete company.companyWhatsappLabel;
        }
        company.updatedAt = new Date().toISOString();
        await saveUserRecord(company);
        res.json({lines: companyLinesOf(company)});
      } catch (err) {
        console.error('PUT /api/company/whatsapp error:', err);
        res.status(500).json({error: 'Failed to save the WhatsApp line'});
      }
    },
  );

  // Admins in the viewer's company who shared a WhatsApp number, owner first.
  app.get(
    '/api/company/contacts',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const companyId = companyIdOfUser(req.authUser!);
        if (!companyId) {
          res.json({contacts: []});
          return;
        }
        const company = await getUserByUid(companyId);
        const companyLine: CompanyContact[] = (company ? companyLinesOf(company) : []).map((l, i) => ({
          uid: `company-${i}`,
          name: l.label,
          whatsapp: l.number,
          isOwner: false,
          isCompany: true,
        }));
        const people: CompanyContact[] = (await listUsers())
          .filter(
            (u) =>
              u.accountRole === 'admin' &&
              u.whatsapp &&
              (u.uid === companyId || u.companyOwnerId === companyId),
          )
          .map((u) => ({uid: u.uid, name: u.name, whatsapp: u.whatsapp!, isOwner: u.uid === companyId}))
          .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name));
        // The company line first; skip a person whose number is the same line.
        const contacts = [
          ...companyLine,
          ...people.filter((p) => !companyLine.some((c) => c.whatsapp === p.whatsapp)),
        ];
        res.json({contacts});
      } catch (err) {
        console.error('GET /api/company/contacts error:', err);
        res.status(500).json({error: 'Failed to load contacts'});
      }
    },
  );

  app.delete(
    '/api/auth/account',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        await (await storage()).deleteUser(authUser.uid);
        if (authUser.accountRole === 'admin') {
          const allComps = await listCampaignRecords();
          for (const c of allComps) {
            if (c.ownerId === authUser.uid) {
              await deleteCampaignRecord(c.id);
            }
          }
        }
        clearSessionCookie(res);
        res.json({success: true});
      } catch (err) {
        console.error('DELETE /api/auth/account error:', err);
        res.status(500).json({error: 'Failed to delete account'});
      }
    },
  );

  // ---------- SUPER ADMIN ENDPOINTS ----------
  app.get(
    '/api/super-admin/overview',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (!isSuperAdminEmail(authUser.email)) {
          res.status(403).json({error: 'Super admin access required'});
          return;
        }
        const users = (await listUsers()).map(sanitizeUser);
        const campaigns = await listCampaignRecords();
        res.json({users, campaigns});
      } catch (err) {
        console.error('GET /api/super-admin/overview error:', err);
        res.status(500).json({error: 'Failed to load super admin overview'});
      }
    },
  );

  app.delete(
    '/api/super-admin/campaign/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (!isSuperAdminEmail(authUser.email)) {
          res.status(403).json({error: 'Super admin access required'});
          return;
        }
        const id = String(req.params.id || '').trim();
        const deleted = await deleteCampaignRecord(id);
        if (!deleted) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        res.json({success: true});
      } catch (err) {
        console.error('DELETE /api/super-admin/campaign/:id error:', err);
        res.status(500).json({error: 'Failed to delete campaign'});
      }
    },
  );

  // ---------- ADMIN STAFF ACCOUNT MANAGEMENT ----------
  app.get(
    '/api/admin/staff',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res
            .status(403)
            .json({error: 'Only Admin accounts can view staff accounts'});
          return;
        }
        // Staff the company created and testers who joined by invite.
        const staff = (await companyMemberAccounts(authUser))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(sanitizeUser);
        res.json({staff});
      } catch (err) {
        console.error('GET /api/admin/staff error:', err);
        res.status(500).json({error: 'Failed to load staff accounts'});
      }
    },
  );

  app.post(
    '/api/admin/staff',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res
            .status(403)
            .json({error: 'Only Admin accounts can create staff accounts'});
          return;
        }

        const body = (req.body || {}) as {
          name?: string;
          email?: string;
          password?: string;
          campaignId?: string;
        };
        const name = String(body.name || '').trim().slice(0, 60);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const campaignId = String(body.campaignId || '').trim();

        if (!name) {
          res.status(400).json({error: 'Staff full name is required'});
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({error: 'Valid staff email address is required'});
          return;
        }
        if (password.length < 8) {
          res
            .status(400)
            .json({error: 'Password must be at least 8 characters long'});
          return;
        }

        const existingUser = await getUserByEmail(email);
        if (existingUser) {
          res.status(409).json({
            error: 'An account with this email already exists.',
          });
          return;
        }

        let targetCampaign: ServerCampaignRecord | null = null;
        if (campaignId) {
          targetCampaign = await getCampaignRecord(campaignId);
          if (!targetCampaign) {
            res.status(404).json({error: 'Selected campaign not found'});
            return;
          }
          if (!canManageCampaign(targetCampaign, authUser)) {
            res.status(403).json({
              error: 'Only the campaign owner admin can add staff to it',
            });
            return;
          }
          const limits = clampUserLimits(
            targetCampaign.minUsers,
            targetCampaign.maxUsers,
          );
          const currentCount = getJoinedTesterCount(targetCampaign);
          if (currentCount >= limits.maxUsers) {
            res.status(403).json({
              error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`,
            });
            return;
          }
        }

        const {salt, hash} = hashPassword(password);
        const nowIso = new Date().toISOString();
        const boundCompanyName = targetCampaign
          ? resolveCompanyName(targetCampaign)
          : authUser.companyName || authUser.name;
        const staffRecord: ServerUserRecord = {
          uid: generateId('usr'),
          email,
          name,
          accountRole: 'user',
          provider: 'password',
          companyOwnerId: companyIdOfUser(authUser),
          companyName: boundCompanyName,
          createdByAdminId: authUser.uid,
          passwordSalt: salt,
          passwordHash: hash,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveUserRecord(staffRecord);

        let sanitizedCampaign: Campaign | undefined;
        if (targetCampaign) {
          const limits = clampUserLimits(
            targetCampaign.minUsers,
            targetCampaign.maxUsers,
          );
          targetCampaign.testers.push({
            id: generateId('tester'),
            userId: staffRecord.uid,
            email: staffRecord.email,
            name: staffRecord.name,
            role: 'tester',
            league: targetCampaign.league,
            badges: [],
            streak: 0,
            joinedAt: nowIso,
          });
          targetCampaign.minUsers = limits.minUsers;
          targetCampaign.maxUsers = limits.maxUsers;
          targetCampaign.updatedAt = nowIso;
          await saveCampaignRecord(targetCampaign);
          sanitizedCampaign = sanitizeCampaign(targetCampaign, authUser);
        }

        res.status(201).json({
          staff: sanitizeUser(staffRecord),
          ...(sanitizedCampaign ? {campaign: sanitizedCampaign} : {}),
        });
      } catch (err) {
        console.error('POST /api/admin/staff error:', err);
        res.status(500).json({error: 'Failed to create staff account'});
      }
    },
  );

  /** Take a tester out of a campaign (their logs and assignment go too). */
  function removeTesterFromRecord(record: ServerCampaignRecord, testerId: string): number {
    const tester = record.testers.find((t) => t.id === testerId);
    if (!tester) return 0;
    const before = record.logs.length;
    record.logs = record.logs.filter((l) => l.testerId !== testerId);
    record.testers = record.testers.filter((t) => t.id !== testerId);
    if (record.assignments?.[testerId]) {
      const next = {...record.assignments};
      delete next[testerId];
      record.assignments = next;
    }
    if (tester.userId && !record.removedUserIds?.includes(tester.userId)) {
      record.removedUserIds = [...(record.removedUserIds || []), tester.userId];
    }
    record.updatedAt = new Date().toISOString();
    return before - record.logs.length;
  }

  // Admin: remove one tester from a campaign.
  app.delete(
    '/api/campaign/:id/testers/:testerId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const record = await getCampaignRecord(String(req.params.id || ''));
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const testerId = String(req.params.testerId || '');
        if (!record.testers.some((t) => t.id === testerId && t.role !== 'admin')) {
          res.status(404).json({error: 'Tester not found'});
          return;
        }
        const testerFileIds = [
          ...record.logs
            .filter((l) => l.testerId === testerId)
            .flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...(l.evidenceFileId ? [l.evidenceFileId] : [])]),
          ...(record.assignments?.[testerId]?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id)),
        ];
        const logsRemoved = removeTesterFromRecord(record, testerId);
        await saveCampaignRecord(record);
        const evidenceNotTrashed = await trashDriveFiles(record, testerFileIds);
        res.json({campaign: sanitizeCampaign(record, authUser), logsRemoved, ...(evidenceNotTrashed ? {evidenceNotTrashed} : {})});
      } catch (err) {
        console.error('DELETE /api/campaign/:id/testers error:', err);
        res.status(500).json({error: 'Failed to remove tester'});
      }
    },
  );

  // Admin: delete a staff/tester account of the company (shared by TestPool
  // and Workpool). It is signed out, taken out of the company's campaigns
  // along with its logs, and off its Workpool boards.
  app.delete(
    '/api/admin/staff/:uid',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res.status(403).json({error: 'Admins only'});
          return;
        }
        const companyId = companyIdOfUser(authUser);
        const targetUid = String(req.params.uid || '');
        const target = (await companyMemberAccounts(authUser)).find((u) => u.uid === targetUid);
        if (!target) {
          res.status(404).json({error: 'Account not found'});
          return;
        }
        let campaigns = 0;
        let logsRemoved = 0;
        for (const record of await listCampaignRecords()) {
          if (campaignCompanyId(record) !== companyId) continue;
          const tester = record.testers.find((t) => t.userId === target.uid);
          if (!tester) continue;
          const testerFileIds = [
            ...record.logs
              .filter((l) => l.testerId === tester.id)
              .flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...(l.evidenceFileId ? [l.evidenceFileId] : [])]),
            ...(record.assignments?.[tester.id]?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id)),
          ];
          logsRemoved += removeTesterFromRecord(record, tester.id);
          await saveCampaignRecord(record);
          await trashDriveFiles(record, testerFileIds);
          campaigns += 1;
        }
        // Workpool: take them off the company's boards too (closed months keep their totals).
        let boards = 0;
        try {
          const work = await getWorkStorage(FIREBASE_PROJECT_ID);
          for (const b of await work.listSprintsByCompany(companyId)) {
            if (!b.memberIds.includes(target.uid)) continue;
            await work.updateSprint(b.id, (cur) => ({
              ...cur,
              members: cur.members.filter((m) => m.id !== target.uid),
              memberIds: cur.memberIds.filter((id) => id !== target.uid),
              removedIds: [...new Set([...(cur.removedIds ?? []), target.uid])],
              updatedAt: new Date().toISOString(),
            }));
            boards += 1;
          }
        } catch (err) {
          console.error('Removing deleted account from Workpool boards failed:', err);
        }
        await (await storage()).deleteUser(target.uid);
        res.json({success: true, campaigns, logsRemoved, boards});
      } catch (err) {
        console.error('DELETE /api/admin/staff error:', err);
        res.status(500).json({error: 'Failed to remove account'});
      }
    },
  );

  app.post(
    '/api/campaign/:id/add-staff',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.accountRole !== 'admin') {
          res
            .status(403)
            .json({error: 'Only Admin accounts can enroll staff'});
          return;
        }

        const id = String(req.params.id || '').trim();
        const body = (req.body || {}) as {staffUid?: string};
        const staffUid = String(body.staffUid || '').trim();
        if (!staffUid) {
          res.status(400).json({error: 'staffUid is required'});
          return;
        }

        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({
            error: 'Only the campaign owner admin can add staff to this campaign',
          });
          return;
        }

        const staffUser = await getUserByUid(staffUid);
        if (
          !staffUser ||
          (staffUser.createdByAdminId !== authUser.uid &&
            staffUser.companyOwnerId !== companyIdOfUser(authUser))
        ) {
          res
            .status(404)
            .json({error: 'Staff account not found under your admin profile'});
          return;
        }
        if (staffUser.accountRole === 'admin') {
          res
            .status(403)
            .json({error: 'Admin accounts cannot participate in campaigns'});
          return;
        }
        if (!staffUser.companyOwnerId) {
          staffUser.companyOwnerId = companyIdOfUser(authUser);
          staffUser.companyName = resolveCompanyName(record);
          await saveUserRecord(staffUser);
        }

        if (record.removedUserIds?.includes(staffUser.uid)) {
          record.removedUserIds = record.removedUserIds.filter((u) => u !== staffUser.uid);
        }
        const existing = record.testers.find((t) => t.userId === staffUser.uid);
        if (existing) {
          res.json({campaign: sanitizeCampaign(record, authUser)});
          return;
        }

        const limits = clampUserLimits(record.minUsers, record.maxUsers);
        const currentCount = getJoinedTesterCount(record);
        if (currentCount >= limits.maxUsers) {
          res.status(403).json({
            error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`,
          });
          return;
        }

        const nowIso = new Date().toISOString();
        record.testers.push({
          id: generateId('tester'),
          userId: staffUser.uid,
          ...(staffUser.avatarSeed ? {avatarSeed: staffUser.avatarSeed} : {}),
          email: staffUser.email,
          name: staffUser.name,
          role: 'tester',
          league: record.league,
          badges: [],
          streak: 0,
          joinedAt: nowIso,
        });
        record.minUsers = limits.minUsers;
        record.maxUsers = limits.maxUsers;
        record.updatedAt = nowIso;
        await saveCampaignRecord(record);

        res.json({campaign: sanitizeCampaign(record, authUser)});
      } catch (err) {
        console.error('POST /api/campaign/:id/add-staff error:', err);
        res.status(500).json({error: 'Failed to enroll staff in campaign'});
      }
    },
  );

  // ---------- PROTECTED CAMPAIGN ROUTES ----------

  // List only campaigns created by this Admin or joined by this User (sticky to their company)
  app.get(
    '/api/campaigns',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const uid = authUser.uid;
        let records = await listCampaignRecords();
        // Admin-chosen auto-delete: campaigns past their delete date go now,
        // Drive evidence included (to the Drive trash).
        if (authUser.accountRole === 'admin') {
          const today = getLocalDateString();
          const due = records.filter((r) => {
            const at = campaignDeleteDate(r);
            return at && today >= at && canManageCampaign(r, authUser);
          });
          for (const r of due) {
            try {
              await cleanUpCampaignGoogleFiles(r);
              await deleteCampaignRecord(r.id);
            } catch (err) {
              console.error('Auto-delete failed for campaign', r.id, err);
            }
          }
          if (due.length) records = records.filter((r) => !due.includes(r));
        }
        const visible = records.filter((r) => {
          if (authUser.accountRole === 'admin') {
            return canManageCampaign(r, authUser);
          }
          const isTester = r.testers.some((t) => t.userId === uid);
          if (!isTester) return false;
          if (authUser.companyOwnerId && campaignCompanyId(r)) {
            return campaignCompanyId(r) === authUser.companyOwnerId;
          }
          return true;
        });
        res.json({campaigns: visible.map((r) => sanitizeCampaign(r, authUser))});
      } catch (err) {
        console.error('GET /api/campaigns error:', err);
        res.status(500).json({error: 'Failed to load campaigns'});
      }
    },
  );

  // Lookup campaign preview by invite code (hyphen/case insensitive) or ID
  app.get(
    '/api/join/:code',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const rawCode = String(req.params.code || '').trim();
        if (!rawCode) {
          res.status(400).json({error: 'Invite code is required'});
          return;
        }
        const match = await findCampaignByCodeOrId(rawCode);
        if (!match) {
          res
            .status(404)
            .json({error: 'Campaign not found for that invite code'});
          return;
        }
        res.json({preview: buildJoinPreview(match, authUser)});
      } catch (err) {
        console.error('GET /api/join/:code error:', err);
        res.status(500).json({error: 'Failed to look up invite code'});
      }
    },
  );

  // Join campaign as authenticated participant (blocks admins & enforces sticky company isolation)
  app.post(
    '/api/join',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as {
          campaignId?: string;
          inviteCode?: string;
          name?: string;
        };
        let record: ServerCampaignRecord | null = null;
        if (body.campaignId) {
          record = await getCampaignRecord(body.campaignId);
        } else if (body.inviteCode) {
          record = await findCampaignByCodeOrId(body.inviteCode);
        }
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }

        if (record.removedUserIds?.includes(authUser.uid)) {
          res.status(403).json({
            error: 'You were removed from this campaign. Ask the admin to add you back.',
          });
          return;
        }

        // Strict Admin ban: Admins manage campaigns and never participate as testers
        if (authUser.accountRole === 'admin' || record.ownerId === authUser.uid) {
          res.status(403).json({
            error:
              'Admin accounts cannot participate in campaigns. Only Staff / Tester accounts can join as participants.',
          });
          return;
        }

        // Strict sticky company isolation: participants can only join campaigns inside their bound company
        const freshUser = await getUserByUid(authUser.uid);
        const targetCompanyOwnerId = campaignCompanyId(record);
        const targetCompanyName = resolveCompanyName(record);
        if (
          freshUser?.companyOwnerId &&
          targetCompanyOwnerId &&
          freshUser.companyOwnerId !== targetCompanyOwnerId
        ) {
          res.status(403).json({
            error: `You can only participate within your company (${freshUser.companyName || 'assigned team'}). This campaign belongs to ${targetCompanyName}.`,
          });
          return;
        }

        if (freshUser && !freshUser.companyOwnerId && targetCompanyOwnerId) {
          freshUser.companyOwnerId = targetCompanyOwnerId;
          freshUser.companyName = targetCompanyName;
          freshUser.updatedAt = new Date().toISOString();
          await saveUserRecord(freshUser);
        }

        const trimmedName = String(body.name || authUser.name || '')
          .trim()
          .slice(0, 60);
        if (!trimmedName) {
          res.status(400).json({error: 'Please enter your name'});
          return;
        }

        const limits = clampUserLimits(record.minUsers, record.maxUsers);
        let activeTester = record.testers.find(
          (t) => t.userId === authUser.uid,
        );

        if (activeTester) {
          activeTester.name = trimmedName;
          activeTester.email = authUser.email;
        } else {
          const currentCount = getJoinedTesterCount(record);
          if (currentCount >= limits.maxUsers) {
            res.status(403).json({
              error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`,
            });
            return;
          }

          activeTester = {
            id: generateId('tester'),
            userId: authUser.uid,
            ...(authUser.avatarSeed ? {avatarSeed: authUser.avatarSeed} : {}),
            email: authUser.email,
            name: trimmedName,
            role: 'tester',
            league: record.league,
            badges: [],
            streak: 0,
            joinedAt: new Date().toISOString(),
          };
          record.testers.push(activeTester);
        }

        record.minUsers = limits.minUsers;
        record.maxUsers = limits.maxUsers;
        record.updatedAt = new Date().toISOString();
        await saveCampaignRecord(record);
        res.json({
          campaign: sanitizeCampaign(record, authUser),
          tester: activeTester,
        });
      } catch (err) {
        console.error('POST /api/join error:', err);
        res.status(500).json({error: 'Failed to join campaign'});
      }
    },
  );

  // Get single campaign by ID (owner or joined member only)
  app.get(
    '/api/campaign/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = req.authUser!.uid;
        const id = String(req.params.id || '').trim();
        if (!id) {
          res.status(400).json({error: 'Campaign ID is required'});
          return;
        }
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        const isMember =
          canManageCampaign(record, req.authUser!) ||
          record.testers.some((t) => t.userId === uid);
        if (!isMember) {
          res.status(403).json({
            error:
              'You do not have access to this campaign. Join using the invite link first.',
          });
          return;
        }
        res.json({campaign: sanitizeCampaign(record, req.authUser!)});
      } catch (err) {
        console.error('GET /api/campaign/:id error:', err);
        res.status(500).json({error: 'Failed to load campaign'});
      }
    },
  );

  /*
   * Creates the campaign's sheet in the company Drive itself, so the server
   * token that auto-syncs it also owns it (browser-created sheets can 403).
   */
  app.post(
    '/api/campaign/:id/sheet',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        const record = await getCampaignRecord(id);
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({
            error: 'Connect the company Google Drive to create the sheet there.',
          });
          return;
        }
        const summary = calculateCampaignSummary(record);
        const sheet = await ensureCompanySheet(record, drive);
        const token = await drive.client.getAccessToken();
        await writeCampaignToSpreadsheet(
          sheet.id,
          token,
          record,
          summary,
          campaignTabPrefix(record.name),
        );
        const saved = await saveSheetMetadata(record.id, {
          googleSheetId: sheet.id,
          googleSheetUrl: sheet.url,
          sheetAutoSync: true,
          sheetSyncedAt: new Date().toISOString(),
          sheetSyncError: undefined,
          sheetDirtyAt: undefined,
        });
        res.json({campaign: sanitizeCampaign(saved ?? record, authUser)});
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({error: err.message});
          return;
        }
        console.error('POST /api/campaign/:id/sheet error:', err);
        res.status(502).json({error: 'Could not create the Google Sheet. Try again.'});
      }
    },
  );

  /*
   * Keeps a linked Google Sheet up to date with the company Drive's own token,
   * so no admin browser session is needed. The client polls this while
   * auto-sync is on; a manual "Sync now" passes force to write immediately.
   */
  app.post(
    '/api/campaign/:id/sync-sheet',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({error: 'Only the campaign admin can sync its sheet'});
          return;
        }
        const sheetId = record.googleSheetId;
        if (!sheetId) {
          res.status(400).json({error: 'No Google Sheet is linked yet'});
          return;
        }
        const force = Boolean((req.body || {}).force);
        if (!force) {
          if (record.sheetAutoSync === false) {
            res.json({
              campaign: sanitizeCampaign(record, authUser),
              synced: false,
              reason: 'paused',
            });
            return;
          }
          if (!record.sheetDirtyAt) {
            res.json({
              campaign: sanitizeCampaign(record, authUser),
              synced: false,
              reason: 'clean',
            });
            return;
          }
        }

        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          const saved = await saveSheetMetadata(record.id, {
            sheetSyncError:
              'Connect the company Google Drive to sync this sheet automatically.',
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: false,
            reason: 'no-drive',
          });
          return;
        }

        try {
          const summary = calculateCampaignSummary(record);
          // One sheet per company: resolve (and migrate this campaign to) the
          // shared company sheet, then write this campaign's prefixed tabs.
          const sheet = await ensureCompanySheet(record, drive);
          const token = await drive.client.getAccessToken();
          await writeCampaignToSpreadsheet(
            sheet.id,
            token,
            record,
            summary,
            campaignTabPrefix(record.name),
          );
          // Apply metadata onto a fresh copy: the sheet write above took
          // time, and concurrent saves (e.g. assignment attachments) must
          // not be overwritten by this stale record. Only clear the dirty
          // flag if nothing changed while we were writing.
          const freshNow = await getCampaignRecord(record.id);
          const saved = await saveSheetMetadata(record.id, {
            googleSheetId: sheet.id,
            googleSheetUrl: sheet.url,
            sheetSyncedAt: new Date().toISOString(),
            sheetSyncError: undefined,
            sheetDirtyAt:
              freshNow && freshNow.sheetDirtyAt !== record.sheetDirtyAt
                ? freshNow.sheetDirtyAt
                : undefined,
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: true,
          });
        } catch (err) {
          const saved = await saveSheetMetadata(record.id, {
            sheetSyncError:
              err instanceof Error ? err.message : 'Sheet sync failed',
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: false,
            reason: 'error',
          });
        }
      } catch (err) {
        console.error('POST /api/campaign/:id/sync-sheet error:', err);
        res.status(500).json({error: 'Failed to sync Google Sheet'});
      }
    },
  );

  // Create or update campaign (Admin owner only, enforcing 5..15 user limits)
  app.post(
    '/api/campaign/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        if (!id || !/^[a-zA-Z0-9_-]{3,80}$/.test(id)) {
          res.status(400).json({error: 'Invalid campaign ID'});
          return;
        }

        const existing = await getCampaignRecord(id);
        const body = (req.body || {}) as Partial<Campaign>;

        // App under test: undefined = unchanged, '' = cleared.
        const appUrlInput =
          typeof body.appUrl === 'string' ? normalizeAppUrl(body.appUrl) : undefined;
        if (appUrlInput === null) {
          res.status(400).json({error: 'App link must be a web address (https://...)'});
          return;
        }
        const appUrlChanged =
          appUrlInput !== undefined && appUrlInput !== (existing?.appUrl || '');
        const appPreview = appUrlChanged && appUrlInput
          ? await fetchLinkPreview(appUrlInput)
          : undefined;

        if (existing) {
          if (!canManageCampaign(existing, authUser)) {
            res.status(403).json({
              error: 'Only the campaign owner admin can modify settings',
            });
            return;
          }

          const limits = clampUserLimits(
            body.minUsers ?? existing.minUsers,
            body.maxUsers ?? existing.maxUsers,
          );
          const currentCount = getJoinedTesterCount(existing);
          if (limits.maxUsers < currentCount) {
            res.status(400).json({
              error: `Max users (${limits.maxUsers}) cannot be less than the ${currentCount} users already joined.`,
            });
            return;
          }

          if (
            typeof body.googleDriveFolderUrl === 'string' &&
            body.googleDriveFolderUrl.trim() &&
            !isValidGoogleDriveUrl(body.googleDriveFolderUrl)
          ) {
            res.status(400).json({
              error:
                'Shared Google Drive folder URL must be a valid https://drive.google.com/... link',
            });
            return;
          }

          const nextDriveFolderUrl =
            typeof body.googleDriveFolderUrl === 'string'
              ? body.googleDriveFolderUrl.trim().slice(0, 300) || undefined
              : existing.googleDriveFolderUrl;
          const nextDriveFolderId =
            typeof body.googleDriveFolderId === 'string'
              ? body.googleDriveFolderId.trim().slice(0, 120) || undefined
              : nextDriveFolderUrl
                ? extractDriveFolderId(nextDriveFolderUrl) ||
                  existing.googleDriveFolderId
                : existing.googleDriveFolderId;

          const nextCustomFields =
            body.customFields !== undefined
              ? sanitizeCustomFields(body.customFields, existing.customFields)
              : existing.customFields ?? [];

          const nextSharingMode = sanitizeSharingMode(
            body.sharingMode,
            existing.sharingMode || 'auto',
          );
          const nextManualOverrides = sanitizeManualOverrides(
            body.manualOverrides,
            existing.manualOverrides,
          );
          const nextPointsConfig = sanitizePointsConfig(
            body.pointsConfig,
            existing.pointsConfig,
          );
          const nextVisibleFields = sanitizeVisibleFields(
            body.visibleFields,
            existing.visibleFields,
          );

          const changedParts: string[] = [];
          if (
            typeof body.name === 'string' &&
            body.name.trim() &&
            body.name.trim() !== existing.name
          ) {
            changedParts.push('name');
          }
          if (
            typeof body.totalPool === 'number' &&
            body.totalPool !== existing.totalPool
          ) {
            changedParts.push('pool amount');
          }
          if (
            typeof body.dailyRate === 'number' &&
            body.dailyRate !== existing.dailyRate
          ) {
            changedParts.push('daily rate');
          }
          if (
            body.pointsConfig &&
            JSON.stringify(nextPointsConfig) !==
              JSON.stringify(existing.pointsConfig)
          ) {
            changedParts.push('scoring rules');
          }
          if (
            body.visibleFields &&
            JSON.stringify(nextVisibleFields) !==
              JSON.stringify(existing.visibleFields)
          ) {
            changedParts.push('form fields');
          }
          if (
            body.customFields !== undefined &&
            JSON.stringify(nextCustomFields) !==
              JSON.stringify(existing.customFields ?? [])
          ) {
            changedParts.push('custom fields');
          }
          if (nextSharingMode !== (existing.sharingMode || 'auto')) {
            changedParts.push('sharing mode');
          }
          if (
            typeof body.googleDriveFolderUrl === 'string' &&
            nextDriveFolderUrl !== existing.googleDriveFolderUrl
          ) {
            changedParts.push('shared Drive folder');
          }
          if (
            typeof body.releaseVersion === 'string' &&
            body.releaseVersion.trim() !== (existing.releaseVersion || '')
          ) {
            changedParts.push('release version');
          }
          if (appUrlChanged) {
            changedParts.push('app link');
          }
          if (
            typeof body.requireEvidenceForPass === 'boolean' &&
            body.requireEvidenceForPass !== (existing.requireEvidenceForPass !== false)
          ) {
            changedParts.push('evidence for Pass cases');
          }
          if (
            (typeof body.qatDoneWhenLogged === 'boolean' &&
              body.qatDoneWhenLogged !== (existing.qatDoneWhenLogged === true)) ||
            (typeof body.qatPointsWhenSubmitted === 'boolean' &&
              body.qatPointsWhenSubmitted !== (existing.qatPointsWhenSubmitted === true))
          ) {
            changedParts.push('QAT counting');
          }

          const shouldBumpVersion = changedParts.length > 0;
          const prevVersion = existing.version ?? 1;
          const nextVersion = shouldBumpVersion ? prevVersion + 1 : prevVersion;
          const versionSummary = shouldBumpVersion
            ? `Updated ${changedParts.join(', ')}`
            : 'Campaign settings saved';
          const prevHistory: CampaignVersionEntry[] =
            existing.versionHistory && existing.versionHistory.length > 0
              ? existing.versionHistory
              : [
                  {
                    version: prevVersion,
                    updatedAt: existing.createdAt,
                    updatedBy: existing.ownerName,
                    summary: 'Initial campaign configuration',
                  },
                ];
          const nextHistory = shouldBumpVersion
            ? [
                {
                  version: nextVersion,
                  updatedAt: new Date().toISOString(),
                  updatedBy: authUser.name,
                  summary: versionSummary,
                },
                ...prevHistory,
              ].slice(0, 30)
            : prevHistory;

          const nextNotifications = shouldBumpVersion
            ? appendNotification(existing.notifications, {
                type: 'version_updated',
                actorName: authUser.name,
                message: `Campaign updated to v${nextVersion}: ${versionSummary}`,
              })
            : existing.notifications ?? [];

          const updated: ServerCampaignRecord = recalculateAllLogs({
            ...existing,
            minUsers: limits.minUsers,
            maxUsers: limits.maxUsers,
            name:
              typeof body.name === 'string' && body.name.trim()
                ? body.name.trim().slice(0, 80)
                : existing.name,
            companyName:
              typeof body.companyName === 'string' && body.companyName.trim()
                ? body.companyName.trim().slice(0, 80)
                : existing.companyName || authUser.companyName,
            ownerName:
              typeof body.ownerName === 'string' && body.ownerName.trim()
                ? body.ownerName.trim().slice(0, 60)
                : existing.ownerName,
            projectName:
              typeof body.projectName === 'string'
                ? body.projectName.trim().slice(0, 80)
                : existing.projectName,
            moduleName:
              typeof body.moduleName === 'string'
                ? body.moduleName.trim().slice(0, 80)
                : existing.moduleName,
            releaseVersion:
              typeof body.releaseVersion === 'string'
                ? body.releaseVersion.trim().slice(0, 40)
                : existing.releaseVersion,
            appUrl: appUrlChanged ? appUrlInput || undefined : existing.appUrl,
            appPreview: appUrlChanged ? appPreview : existing.appPreview,
            startDate:
              typeof body.startDate === 'string' && body.startDate
                ? body.startDate
                : existing.startDate,
            endDate:
              typeof body.endDate === 'string' && body.endDate
                ? body.endDate
                : existing.endDate,
            totalPool: sanitizeNumber(body.totalPool, existing.totalPool, 0),
            moneyUndecided:
              typeof body.moneyUndecided === 'boolean'
                ? body.moneyUndecided
                : existing.moneyUndecided,
            currency: body.currency
              ? sanitizeCurrency(body.currency)
              : existing.currency,
            dailyRate: sanitizeNumber(body.dailyRate, existing.dailyRate, 0),
            maxParticipation: sanitizeNumber(
              body.maxParticipation,
              existing.maxParticipation,
              0,
            ),
            streakBonus: sanitizeNumber(
              body.streakBonus,
              existing.streakBonus,
              0,
            ),
            minDaysToQualify: sanitizeNumber(
              body.minDaysToQualify,
              existing.minDaysToQualify,
              1,
            ),
            minCasesToQualify: sanitizeNumber(
              body.minCasesToQualify,
              existing.minCasesToQualify,
              1,
            ),
            minBugsToQualify: Math.min(500, Math.round(sanitizeNumber(body.minBugsToQualify, existing.minBugsToQualify ?? 0, 0))),
            minLogsPerDay: Math.min(50, Math.round(sanitizeNumber(body.minLogsPerDay, existing.minLogsPerDay ?? 1, 1))),
            minImprovementsToQualify: Math.min(50, Math.round(sanitizeNumber(body.minImprovementsToQualify, existing.minImprovementsToQualify ?? 0, 0))),
            unclaimedPot:
              body.unclaimedPot === 'keep' || body.unclaimedPot === 'share'
                ? body.unclaimedPot
                : existing.unclaimedPot,
            allowanceMode:
              body.allowanceMode === 'shared' || body.allowanceMode === 'fixed'
                ? body.allowanceMode
                : existing.allowanceMode,
            dailyPot: Math.round(sanitizeNumber(body.dailyPot, existing.dailyPot ?? 0, 0)),
            roundingStep: sanitizeNumber(
              body.roundingStep,
              existing.roundingStep,
              1,
            ),
            isLocked:
              typeof body.isLocked === 'boolean'
                ? body.isLocked
                : existing.isLocked,
            allowEarlyTesting:
              typeof body.allowEarlyTesting === 'boolean'
                ? body.allowEarlyTesting
                : existing.allowEarlyTesting,
            strictLogs:
              typeof body.strictLogs === 'boolean' ? body.strictLogs : existing.strictLogs,
            requireEvidenceForPass:
              typeof body.requireEvidenceForPass === 'boolean'
                ? body.requireEvidenceForPass
                : existing.requireEvidenceForPass,
            qatDoneWhenLogged:
              typeof body.qatDoneWhenLogged === 'boolean'
                ? body.qatDoneWhenLogged
                : existing.qatDoneWhenLogged,
            qatPointsWhenSubmitted:
              typeof body.qatPointsWhenSubmitted === 'boolean'
                ? body.qatPointsWhenSubmitted
                : existing.qatPointsWhenSubmitted,
            // Manual start can only be switched before the campaign starts.
            manualStart:
              typeof body.manualStart === 'boolean' && !existing.startedAt
                ? body.manualStart
                : existing.manualStart,
            testerInfo:
              'testerInfo' in body
                ? sanitizeTesterInfo(body.testerInfo)
                : existing.testerInfo,
            soundEnabled:
              typeof body.soundEnabled === 'boolean'
                ? body.soundEnabled
                : existing.soundEnabled,
            pointsConfig: nextPointsConfig,
            visibleFields: nextVisibleFields,
            customFields: nextCustomFields,
            sharingMode: nextSharingMode,
            manualOverrides: nextManualOverrides,
            googleSheetId:
              typeof body.googleSheetId === 'string'
                ? body.googleSheetId.trim().slice(0, 120)
                : existing.googleSheetId,
            googleSheetUrl:
              typeof body.googleSheetUrl === 'string'
                ? body.googleSheetUrl.trim().slice(0, 300)
                : existing.googleSheetUrl,
            // Auto-sync defaults on for linked sheets; admins can pause it.
            sheetAutoSync:
              typeof body.sheetAutoSync === 'boolean'
                ? body.sheetAutoSync
                : existing.sheetAutoSync,
            googleDriveFolderId: nextDriveFolderId,
            googleDriveFolderUrl: nextDriveFolderUrl,
            version: nextVersion,
            versionHistory: nextHistory,
            notifications: nextNotifications,
            hasAdminPin: false,
          });

          await saveCampaignRecord(updated);
          // Link-share any shared-info attachments so every tester can open
          // them (best effort; the card link only shows to campaign testers).
          const sharedFiles = updated.testerInfo?.files || [];
          if (sharedFiles.length > 0) {
            try {
              const drive = await companyDriveFor(campaignCompanyId(updated));
              if (drive) {
                for (const f of sharedFiles) {
                  await drive.client
                    .shareAnyoneReader(f.id)
                    .catch((err) => console.error('Sharing info file failed:', err));
                }
              }
            } catch (err) {
              console.error('Sharing info files failed:', err);
            }
          }
          if (shouldBumpVersion) void pushLatestNotification(updated, authUser.uid);
          res.json({campaign: sanitizeCampaign(updated, authUser)});
          return;
        }

        // Creating a new campaign requires an Admin account
        if (authUser.accountRole !== 'admin') {
          res.status(403).json({
            error: 'Only Admin accounts can create new testing campaigns.',
          });
          return;
        }

        if (
          typeof body.googleDriveFolderUrl === 'string' &&
          body.googleDriveFolderUrl.trim() &&
          !isValidGoogleDriveUrl(body.googleDriveFolderUrl)
        ) {
          res.status(400).json({
            error:
              'Shared Google Drive folder URL must be a valid https://drive.google.com/... link',
          });
          return;
        }

        const limits = clampUserLimits(body.minUsers, body.maxUsers);
        const name = String(body.name || 'New Testing Sprint')
          .trim()
          .slice(0, 80);
        const ownerName = String(body.ownerName || authUser.name || 'Admin')
          .trim()
          .slice(0, 60);
        const startDate =
          typeof body.startDate === 'string' && body.startDate
            ? body.startDate
            : getLocalDateString();
        const endDate =
          typeof body.endDate === 'string' && body.endDate
            ? body.endDate
            : startDate;

        const nowIso = new Date().toISOString();
        const createdFolderUrl =
          typeof body.googleDriveFolderUrl === 'string'
            ? body.googleDriveFolderUrl.trim().slice(0, 300) || undefined
            : undefined;
        const createdFolderId =
          typeof body.googleDriveFolderId === 'string'
            ? body.googleDriveFolderId.trim().slice(0, 120) || undefined
            : createdFolderUrl
              ? extractDriveFolderId(createdFolderUrl) || undefined
              : undefined;
        const createdCustomFields = sanitizeCustomFields(body.customFields, []);

        const companyName = String(
          body.companyName || authUser.companyName || ownerName || name,
        )
          .trim()
          .slice(0, 80);

        const created: ServerCampaignRecord = {
          id,
          name,
          companyName,
          ownerId: authUser.uid,
          companyId: companyIdOfUser(authUser),
          ownerEmail: authUser.email,
          ownerName,
          minUsers: limits.minUsers,
          maxUsers: limits.maxUsers,
          projectName:
            typeof body.projectName === 'string' && body.projectName.trim()
              ? body.projectName.trim().slice(0, 80)
              : name,
          moduleName:
            typeof body.moduleName === 'string'
              ? body.moduleName.trim().slice(0, 80)
              : '',
          releaseVersion:
            typeof body.releaseVersion === 'string'
              ? body.releaseVersion.trim().slice(0, 40)
              : 'v1.0',
          ...(appUrlInput ? {appUrl: appUrlInput, appPreview} : {}),
          inviteCode:
            typeof body.inviteCode === 'string' && body.inviteCode.trim()
              ? body.inviteCode.trim().toLowerCase().slice(0, 16)
              : generateInviteCode(name),
          startDate,
          endDate,
          totalPool: sanitizeNumber(body.totalPool, 50000, 0),
          moneyUndecided: typeof body.moneyUndecided === 'boolean' ? body.moneyUndecided : undefined,
          currency: sanitizeCurrency(body.currency),
          dailyRate: sanitizeNumber(body.dailyRate, 350, 0),
          maxParticipation: sanitizeNumber(body.maxParticipation, 2500, 0),
          streakBonus: sanitizeNumber(body.streakBonus, 50, 0),
          minDaysToQualify: sanitizeNumber(body.minDaysToQualify, 7, 1),
          minCasesToQualify: sanitizeNumber(body.minCasesToQualify, 7, 1),
          minBugsToQualify: Math.min(500, Math.round(sanitizeNumber(body.minBugsToQualify, 0, 0))),
          minLogsPerDay: Math.min(50, Math.round(sanitizeNumber(body.minLogsPerDay, 1, 1))),
          minImprovementsToQualify: Math.min(50, Math.round(sanitizeNumber(body.minImprovementsToQualify, 0, 0))),
          unclaimedPot: body.unclaimedPot === 'keep' ? ('keep' as const) : ('share' as const),
          allowanceMode: body.allowanceMode === 'shared' ? ('shared' as const) : ('fixed' as const),
          dailyPot: Math.round(sanitizeNumber(body.dailyPot, 0, 0)),
          roundingStep: sanitizeNumber(body.roundingStep, 500, 1),
          isLocked: false,
          ...(typeof body.requireEvidenceForPass === 'boolean'
            ? {requireEvidenceForPass: body.requireEvidenceForPass}
            : {}),
          ...(typeof body.qatDoneWhenLogged === 'boolean'
            ? {qatDoneWhenLogged: body.qatDoneWhenLogged}
            : {}),
          ...(typeof body.qatPointsWhenSubmitted === 'boolean'
            ? {qatPointsWhenSubmitted: body.qatPointsWhenSubmitted}
            : {}),
          allowEarlyTesting: Boolean(body.allowEarlyTesting),
          manualStart: body.manualStart === true,
          ...(sanitizeTesterInfo(body.testerInfo)
            ? {testerInfo: sanitizeTesterInfo(body.testerInfo)}
            : {}),
          league: 'Bronze',
          pointsConfig: sanitizePointsConfig(
            body.pointsConfig,
            DEFAULT_POINTS_CONFIG,
          ),
          visibleFields: sanitizeVisibleFields(
            body.visibleFields,
            DEFAULT_VISIBLE_FIELDS,
          ),
          customFields: createdCustomFields,
          soundEnabled: false,
          hasAdminPin: false,
          sharingMode: sanitizeSharingMode(body.sharingMode, 'auto'),
          manualOverrides: sanitizeManualOverrides(body.manualOverrides, {}),
          googleDriveFolderId: createdFolderId,
          googleDriveFolderUrl: createdFolderUrl,
          version: 1,
          versionHistory: [
            {
              version: 1,
              updatedAt: nowIso,
              updatedBy: ownerName,
              summary: 'Initial campaign configuration',
            },
          ],
          notifications: [],
          testers: [],
          logs: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await saveCampaignRecord(created);
        res.status(201).json({
          campaign: sanitizeCampaign(created, authUser),
        });
      } catch (err) {
        console.error('POST /api/campaign/:id error:', err);
        res.status(500).json({error: 'Failed to save campaign'});
      }
    },
  );

  // Delete campaign permanently (Owner Admin only)
  app.delete(
    '/api/campaign/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        if (!id) {
          res.status(400).json({error: 'Campaign ID is required'});
          return;
        }
        const existing = await getCampaignRecord(id);
        if (!existing) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (!canManageCampaign(existing, authUser)) {
          res
            .status(403)
            .json({error: 'Only the campaign owner admin can delete it'});
          return;
        }
        const cleanup = await cleanUpCampaignGoogleFiles(existing);
        await deleteCampaignRecord(id);
        res.json({deleted: true, id, cleanup});
      } catch (err) {
        console.error('DELETE /api/campaign/:id error:', err);
        res.status(500).json({error: 'Failed to delete campaign'});
      }
    },
  );

  // Poolie, the admin's assistant: is it set up (AI provider env vars)?
  app.get('/api/assistant/status', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({enabled: Boolean(assistantConfig()), name: ASSISTANT_NAME});
  });

  // The provider's chat models, so admins can pick and switch Poolie's model.
  app.get('/api/assistant/models', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const authUser = req.authUser!;
    if (authUser.accountRole !== 'admin') {
      res.status(403).json({error: 'Admins only'});
      return;
    }
    const settings = assistantConfig();
    if (!settings) {
      res.json({enabled: false, defaultModel: '', models: []});
      return;
    }
    try {
      const config = await withModel(settings);
      const models = await listProviderModels(config).catch((err: unknown) => {
        if (!settings.model) throw err;
        return null;
      });
      if (!models) {
        res.json({enabled: true, defaultModel: config.model, models: [{id: config.model}], error: "Your AI provider didn't list its models."});
        return;
      }
      // The default is always offered, even if the provider's list leaves it out.
      const all = models.some((m) => m.id === config.model) ? models : [{id: config.model}, ...models];
      res.json({enabled: true, defaultModel: config.model, autoModel: Boolean(config.autoModel), models: all});
    } catch (err) {
      res.json({
        enabled: true,
        defaultModel: settings.model,
        models: settings.model ? [{id: settings.model}] : [],
        error: err instanceof Error ? err.message : 'Could not load the models',
      });
    }
  });

  // Times one model with a tiny request, so admins can find a fast one.
  app.post('/api/assistant/ping', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.authUser!.accountRole !== 'admin') {
      res.status(403).json({error: 'Admins only'});
      return;
    }
    const settings = assistantConfig();
    if (!settings) {
      res.status(503).json({error: `${ASSISTANT_NAME} isn't set up yet.`});
      return;
    }
    try {
      const config = await withModel(settings);
      const model = String((req.body as {model?: unknown})?.model ?? '').trim() || config.model;
      if (model !== config.model) {
        const offered = await listProviderModels(config).catch(() => [] as {id: string}[]);
        if (!offered.some((m) => m.id === model)) {
          res.status(400).json({error: "That isn't one of your AI provider's models."});
          return;
        }
      }
      const slot = await (await storage()).takeRateSlot('assistant-provider', config.requestsPerMinute, 60_000);
      if (!slot.ok) {
        res.status(429).json({error: `The AI request limit for this minute is used up. Try again in about ${Math.ceil(slot.retryAfterMs / 1000)} seconds.`});
        return;
      }
      res.json({model, ...(await pingModel(config, model))});
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'The speed test failed'});
    }
  });

  // One chat turn with Poolie for a campaign. It only reads; changes come
  // back as proposals the admin's panel runs through admin-action on Confirm.
  app.post('/api/campaign/:id/assistant', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const record = await getCampaignRecord(String(req.params.id || '').trim());
      if (!record) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      if (!canManageCampaign(record, authUser)) {
        res.status(403).json({error: `Only this campaign's admins can use ${ASSISTANT_NAME}`});
        return;
      }
      const settings = assistantConfig();
      if (!settings) {
        res.status(503).json({
          error: `${ASSISTANT_NAME} isn't set up yet. In Vercel, add AI_BASE_URL and AI_API_KEY for your AI provider (AI_MODEL is optional), then redeploy.`,
        });
        return;
      }
      const config = await withModel(settings);
      // A model the admin picked must be one the provider lists.
      const picked = String((req.body as {model?: unknown})?.model ?? '').trim();
      let model = config.model;
      if (picked && picked !== config.model) {
        const offered = await listProviderModels(config).catch(() => [] as {id: string}[]);
        if (!offered.some((m) => m.id === picked)) {
          res.status(400).json({error: `“${picked.slice(0, 80)}” isn't one of your AI provider's models. Pick another, or use the default.`});
          return;
        }
        model = picked;
      }
      const raw = (req.body as {messages?: unknown})?.messages;
      const messages = (Array.isArray(raw) ? raw : [])
        .map((m) => (m || {}) as {role?: unknown; content?: unknown})
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({role: m.role, content: String(m.content).slice(0, 60_000)}) as AssistantChatMessage)
        .slice(-30);
      if (!messages.length || messages[messages.length - 1].role !== 'user') {
        res.status(400).json({error: 'Ask a question first'});
        return;
      }
      const out = await runAssistant({
        config,
        campaign: sanitizeCampaign(record, authUser),
        messages,
        adminName: authUser.name,
        today: getLocalDateString(),
        // One shared budget for the whole site: the provider's per-minute limit.
        rateGate: async () => (await storage()).takeRateSlot('assistant-provider', config.requestsPerMinute, 60_000),
        model,
      });
      res.json(out);
    } catch (err) {
      if (err instanceof AssistantError) {
        res.status(502).json({error: err.message});
        return;
      }
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      console.error('POST /api/campaign/:id/assistant error:', err);
      res.status(timedOut ? 504 : 500).json({
        error: timedOut ? 'The AI provider took too long. Try a narrower question.' : `${ASSISTANT_NAME} hit a problem: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
    }
  });

  // Admin Console actions (Owner Admin only)
  app.post(
    '/api/campaign/:id/admin-action',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res, String((req.body as {action?: unknown})?.action || ''))) return;
        if (!canManageCampaign(record, authUser)) {
          res
            .status(403)
            .json({error: 'Only the campaign owner admin can perform this'});
          return;
        }

        const body = (req.body || {}) as {
          action?: string;
          logId?: string;
          severity?: TestSeverity;
          manualXp?: number | null;
          comment?: string;
          decision?: string;
          tasks?: unknown[];
          logIds?: string[];
          source?: unknown;
          taskId?: string;
          archiveAfterDays?: number;
          deleteAfterArchiveDays?: number;
          testerId?: string;
          date?: string;
          additions?: number;
          links?: unknown;
          fixStatus?: unknown;
          register?: unknown;
          entries?: unknown;
          via?: unknown;
        };

        const nowIsoAction = new Date().toISOString();
        // Changes the admin confirmed in the assistant are marked as such in each log's history.
        const via = body.via === 'assistant' ? ('assistant' as const) : undefined;
        const viaText = via ? ' (via assistant)' : '';
        const pickIds = (v: unknown) => new Set((Array.isArray(v) ? v : []).map(String).filter(Boolean).slice(0, 1000));
        let evidenceNotTrashed = 0;
        // Failed logs set to "Corrected and finalised" now: their testers hear their find was fixed.
        const findsFixed: TestLog[] = [];
        if (body.action === 'toggle_lock') {
          record.isLocked = !record.isLocked;
          record.notifications = appendNotification(record.notifications, {
            type: 'pool_updated',
            actorName: authUser.name,
            message: record.isLocked
              ? 'Campaign locked for final payout review'
              : 'Campaign unlocked for continued logging',
          });
        } else if (body.action === 'toggle_accept' && body.logId) {
          // Only improvements can be accepted; accepted ones count for the rules.
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target || target.severity !== 'Improvement') {
            res.status(400).json({error: 'Only improvements can be accepted'});
            return;
          }
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? {...l, accepted: !l.accepted, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction}
              : l,
          );
          record.notifications = appendNotification(record.notifications, {
            type: 'version_updated',
            actorName: authUser.name,
            testCaseId: target.testCaseId,
            message: `${target.testCaseId} improvement ${!target.accepted ? 'accepted' : 'no longer accepted'}`,
          });
        } else if (body.action === 'toggle_duplicate' && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? withHistory(
                  {...l, isDuplicate: !l.isDuplicate, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction},
                  authUser.name,
                  l.isDuplicate ? 'Marked as original' : 'Marked as duplicate',
                  via,
                )
              : l,
          );
          if (target) {
            record.notifications = appendNotification(record.notifications, {
              type: 'duplicate_flagged',
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} marked as ${
                !target.isDuplicate ? 'duplicate (50% score)' : 'original (100% score)'
              }`,
            });
          }
        } else if (
          body.action === 'update_severity' &&
          body.logId &&
          body.severity
        ) {
          const allowed: TestSeverity[] = [
            'Minor',
            'Major',
            'Critical',
            'None',
            'Improvement',
          ];
          if (!allowed.includes(body.severity)) {
            res.status(400).json({error: 'Invalid severity'});
            return;
          }
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? withHistory(
                  {...l, severity: body.severity!, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction},
                  authUser.name,
                  `Severity: ${l.severity} → ${body.severity}`,
                  via,
                )
              : l,
          );
          if (target) {
            record.notifications = appendNotification(record.notifications, {
              type: 'pool_updated',
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} severity updated to ${body.severity}`,
            });
          }
        } else if (body.action === 'set_manual_xp' && body.logId) {
          const nextManualXp =
            typeof body.manualXp === 'number' &&
            Number.isFinite(body.manualXp) &&
            body.manualXp >= 0
              ? Math.round(body.manualXp)
              : null;
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? {
                  ...l,
                  manualXp: nextManualXp,
                  version: (l.version ?? 1) + 1,
                  updatedAt: nowIsoAction,
                }
              : l,
          );
        } else if (body.action === 'set_admin_comment' && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target) {
            res.status(404).json({error: 'Log not found'});
            return;
          }
          const comment = String(body.comment || '').trim().slice(0, 1000);
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? withHistory(
                  {
                    ...l,
                    ...(comment
                      ? {adminComment: comment, adminCommentBy: authUser.name, adminCommentAt: nowIsoAction}
                      : {adminComment: undefined, adminCommentBy: undefined, adminCommentAt: undefined}),
                    version: (l.version ?? 1) + 1,
                    updatedAt: nowIsoAction,
                  },
                  authUser.name,
                  comment ? `Response to tester: ${comment.slice(0, 160)}` : 'Response to tester removed',
                  via,
                )
              : l,
          );
          if (comment) {
            record.notifications = appendNotification(record.notifications, {
              type: 'admin_comment',
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} admin response: ${comment.slice(0, 160)}`,
            });
          }
        } else if (body.action === 'review_log' && body.logId) {
          // Approve / reject / send back. Only approved logs count for points.
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target) {
            res.status(404).json({error: 'Log not found'});
            return;
          }
          const decision = String(body.decision || '');
          if (!['approve', 'reject', 'changes'].includes(decision)) {
            res.status(400).json({error: 'Choose approve, reject or send back'});
            return;
          }
          const note = String(body.comment || '').trim().slice(0, 1000);
          if (decision !== 'approve' && !note) {
            res.status(400).json({error: 'Add a short reason so the tester knows why'});
            return;
          }
          const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'changes';
          record.logs = record.logs.map((l) =>
            l.id === body.logId
              ? withHistory(
                  {
                    ...l,
                    reviewStatus: status,
                    reviewedBy: authUser.name,
                    reviewedAt: nowIsoAction,
                    ...(note ? {reviewNote: note} : {reviewNote: undefined}),
                    version: (l.version ?? 1) + 1,
                    updatedAt: nowIsoAction,
                  },
                  authUser.name,
                  `${status === 'approved' ? 'Approved' : status === 'rejected' ? 'Not approved' : 'Sent back for a fix'}${note && status !== 'approved' ? `: ${note.slice(0, 200)}` : ''}`,
                  via,
                )
              : l,
          );
          const verb = status === 'approved' ? 'approved' : status === 'rejected' ? 'not approved' : 'sent back for a fix';
          record.notifications = appendNotification(record.notifications, {
            type: 'log_reviewed',
            actorName: authUser.name,
            testCaseId: target.testCaseId,
            message: `${target.testCaseId} (${target.testerName}) ${verb}${note ? `: ${note.slice(0, 140)}` : ''}`,
          });
        } else if (body.action === 'import_tasks') {
          // Imported test cases become assigned tasks (QAT "Additions" today).
          const rows = Array.isArray(body.tasks) ? body.tasks.slice(0, 2000) : [];
          const today = getLocalDateString();
          const testerIds = new Set(record.testers.filter((t) => t.role !== 'admin').map((t) => t.id));
          const next = {...(record.assignments || {})};
          // Where the cases came from (kept as the audit trail behind QAT Count).
          const src = (body.source || {}) as Record<string, unknown>;
          const importId = generateId('imp');
          // A case is identified by its document ID + title: the exact same
          // case re-imported is skipped (no count inflation), the same ID with
          // a different title is a different test and imports under a qualified
          // ID, and re-importing the same document (same fingerprint) with
          // corrected wording updates that case in place.
          const sha = String(src.sha256 || '');
          const validSha = /^[a-f0-9]{64}$/.test(sha);
          const prevImport = validSha
            ? (record.importHistory ?? []).find((h) => h.sha256 === sha)
            : undefined;
          const normTitle = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.+$/, '');
          const docSlug = (name: string) => {
            const base = name.replace(/\.[^.]+$/, '');
            const slug = base
              .split(/[^a-zA-Z0-9]+/)
              .filter(Boolean)
              .slice(0, 2)
              .join('-')
              .toUpperCase()
              .slice(0, 12);
            return slug || 'IMP';
          };
          const slug = docSlug(String(src.document || ''));
          interface ExistingCase {
            testerId: string;
            taskId: string;
            importId?: string;
            baseId: string;
            titleKey: string;
            moduleKey: string;
            displayId: string;
          }
          // Module tells apart two tests sharing an ID and title (e.g. Login
          // under Web and under Mobile). A case without a module matches any,
          // so older imports made without modules still line up.
          const sameModule = (a: string, b: string) => !a || !b || a === b;
          const existing: ExistingCase[] = [];
          for (const [tid, a] of Object.entries(next)) {
            for (const t of a?.tasks ?? []) {
              existing.push({
                testerId: tid,
                taskId: t.id,
                importId: t.importId,
                baseId: (t.sourceCaseId || t.caseId || '').trim().toLowerCase(),
                titleKey: normTitle(t.title || ''),
                moduleKey: normTitle(t.module || ''),
                displayId: (t.caseId || '').trim().toLowerCase(),
              });
            }
          }
          const takenIds = new Set(existing.map((e) => e.displayId).filter(Boolean));
          let added = 0;
          let skipped = 0;
          let updated = 0;
          // Cases this import already matched or added: a "corrected title"
          // never renames one of them.
          const claimed = new Set<string>();
          // Every ID + title the incoming rows carry, so a same-document
          // "corrected title" only renames a case whose old title is gone.
          const incomingKeys = new Set(
            rows.map((raw) => {
              const r = (raw || {}) as Record<string, unknown>;
              return `${String(r.caseId ?? '').trim().slice(0, 60).toLowerCase()}|${normTitle(String(r.title || '').trim().slice(0, 120))}|${normTitle(String(r.module ?? '').trim().slice(0, 80))}`;
            }),
          );
          const patchTask = (testerId: string, taskId: string, fields: Partial<AssignedTask>) => {
            const cur = next[testerId];
            if (!cur) return;
            next[testerId] = {
              ...cur,
              tasks: (cur.tasks ?? []).map((t) => (t.id === taskId ? {...t, ...fields} : t)),
              updatedAt: nowIsoAction,
            };
          };
          for (const raw of rows) {
            const r = (raw || {}) as Record<string, unknown>;
            const testerId = String(r.testerId || '');
            const title = String(r.title || '').trim().slice(0, 120);
            if (!testerIds.has(testerId) || !title) continue;
            const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
            const idKey = clip(r.caseId, 60).toLowerCase();
            const titleKey = normTitle(title);
            const wording: Partial<AssignedTask> = {
              ...(clip(r.module, 80) ? {module: clip(r.module, 80)} : {}),
              ...(clip(r.steps, 1200) ? {steps: clip(r.steps, 1200)} : {}),
              ...(clip(r.expected, 600) ? {expected: clip(r.expected, 600)} : {}),
              ...(clip(r.details, 600) ? {details: clip(r.details, 600)} : {}),
              ...(clip(r.prerequisite, 400) ? {prerequisite: clip(r.prerequisite, 400)} : {}),
              ...(clip(r.inputs, 600) ? {inputs: clip(r.inputs, 600)} : {}),
              ...(clip(r.postCondition, 400) ? {postCondition: clip(r.postCondition, 400)} : {}),
              ...(clip(r.dependencies, 200) ? {dependencies: clip(r.dependencies, 200)} : {}),
              ...(clip(r.quote, 300) ? {quote: clip(r.quote, 300)} : {}),
            };
            const differs = (t: AssignedTask) =>
              (t.module || '') !== (wording.module || '') ||
              (t.steps || '') !== (wording.steps || '') ||
              (t.expected || '') !== (wording.expected || '') ||
              (t.details || '') !== (wording.details || '') ||
              (t.prerequisite || '') !== (wording.prerequisite || '') ||
              (t.inputs || '') !== (wording.inputs || '') ||
              (t.postCondition || '') !== (wording.postCondition || '') ||
              (t.dependencies || '') !== (wording.dependencies || '') ||
              (t.quote || '') !== (wording.quote || '');

            // Exact same case (ID + title) already here.
            const moduleKey = normTitle(clip(r.module, 80));
            const exact = idKey
              ? existing.find(
                  (e) =>
                    e.baseId === idKey &&
                    e.titleKey === titleKey &&
                    sameModule(e.moduleKey, moduleKey),
                )
              : undefined;
            if (exact) {
              claimed.add(exact.taskId);
              const cur = next[exact.testerId]?.tasks.find((t) => t.id === exact.taskId);
              if (prevImport && cur && differs(cur)) {
                patchTask(exact.testerId, exact.taskId, wording);
                updated++;
              } else {
                skipped++;
              }
              continue;
            }
            // Same document re-imported with a corrected title: update in place.
            if (idKey && prevImport) {
              // Only a case whose old ID + title + module is gone from this
              // document, preferring the same module.
              const candidates = existing.filter(
                (e) =>
                  !claimed.has(e.taskId) &&
                  e.baseId === idKey &&
                  e.importId === prevImport.id &&
                  !incomingKeys.has(`${e.baseId}|${e.titleKey}|${e.moduleKey}`),
              );
              const mine =
                candidates.find((e) => moduleKey && e.moduleKey === moduleKey) ??
                candidates.find((e) => sameModule(e.moduleKey, moduleKey));
              if (mine) {
                claimed.add(mine.taskId);
                patchTask(mine.testerId, mine.taskId, {title, ...wording});
                mine.titleKey = titleKey;
                mine.moduleKey = moduleKey;
                updated++;
                continue;
              }
            }
            // A new case. If its document ID is already used by a different
            // test, qualify it with this document so IDs stay unique.
            let caseIdOut = clip(r.caseId, 60);
            let sourceCaseId: string | undefined;
            if (idKey && existing.some((e) => e.baseId === idKey)) {
              sourceCaseId = caseIdOut || undefined;
              let q = `${slug}-${caseIdOut}`;
              let n = 2;
              while (takenIds.has(q.toLowerCase())) q = `${slug}-${caseIdOut}-${n++}`;
              caseIdOut = q;
            }
            const newTask: AssignedTask = {
              id: generateId('task'),
              title,
              assignedOn: today,
              source: 'import' as const,
              ...(caseIdOut ? {caseId: caseIdOut} : {}),
              ...(sourceCaseId ? {sourceCaseId} : {}),
              ...wording,
              importId,
            };
            const cur = next[testerId] ?? {note: '', tasks: [], updatedAt: nowIsoAction};
            next[testerId] = {
              ...cur,
              tasks: [...(cur.tasks ?? []), newTask].slice(0, 2000),
              updatedAt: nowIsoAction,
            };
            existing.push({
              testerId,
              taskId: newTask.id,
              importId,
              baseId: idKey,
              titleKey,
              moduleKey,
              displayId: caseIdOut.toLowerCase(),
            });
            if (caseIdOut) takenIds.add(caseIdOut.toLowerCase());
            added++;
          }
          if (!added && !updated) {
            res.status(400).json({
              error: skipped
                ? `Nothing new to import: all ${skipped} cases are already in this campaign.`
                : 'Nothing to import: give each case a title and a tester',
            });
            return;
          }
          record.assignments = next;
          record.importHistory = [
            {
              id: importId,
              at: nowIsoAction,
              byName: authUser.name,
              document: String(src.document || 'Imported cases').slice(0, 200),
              ...(/^[a-f0-9]{64}$/.test(sha) ? {sha256: sha} : {}),
              totalCases: Math.max(0, Math.round(Number(src.totalCases) || rows.length)),
              imported: added,
              skipped,
              ...(updated ? {updated} : {}),
              verified: src.verified === true && validSha,
              method: src.method === 'table' ? ('table' as const) : ('json' as const),
            },
            ...(record.importHistory ?? []),
          ].slice(0, 200);
          // The whole campaign is stored as one document (~1 MiB limit in
          // Firestore, compared on the compressed stored size). Refuse a
          // save that would cross it with a clear message.
          const approxBytes = storedSizeOf(record);
          if (approxBytes > 950_000) {
            res.status(400).json({
              error: `This campaign's data is near the storage limit (${Math.round(approxBytes / 1024)} KB of ~1 MB), so this import was not saved. Finish or archive this campaign and import into a new one.`,
            });
            return;
          }
        } else if (body.action === 'set_qat_note') {
          const testerId = String(body.testerId || '');
          const day = String(body.date || '');
          if (!record.testers.some((t) => t.id === testerId) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
            res.status(400).json({error: 'Pick a tester and a day'});
            return;
          }
          const remark = String(body.comment || '').trim().slice(0, 300);
          const notes = {...(record.qatNotes || {})};
          const mine = {...(notes[testerId] || {})};
          // Manual "+ cases" additions are frozen legacy entries (no longer
          // editable in the UI): omitting `additions` keeps the saved value,
          // so editing a remark never wipes it.
          const additions =
            body.additions === undefined
              ? (mine[day]?.additions ?? 0)
              : Math.max(-500, Math.min(500, Math.round(Number(body.additions) || 0)));
          if (!remark && !additions) delete mine[day];
          else mine[day] = {...(remark ? {remark} : {}), ...(additions ? {additions} : {})};
          notes[testerId] = mine;
          record.qatNotes = notes;
        } else if (body.action === 'set_retention') {
          // Archive N days after it ends (7 at least); delete only if the admin asks.
          const days = Math.round(Number(body.archiveAfterDays));
          record.archiveAfterDays = Number.isFinite(days) ? Math.min(365, Math.max(7, days)) : 7;
          const del = Math.round(Number(body.deleteAfterArchiveDays));
          if (Number.isFinite(del) && del > 0) record.deleteAfterArchiveDays = Math.min(3650, Math.max(7, del));
          else delete record.deleteAfterArchiveDays;
        } else if (body.action === 'review_claim') {
          // Approve or turn down a tester's "this earlier log covers that case".
          const testerId = String(body.testerId || '');
          const task = record.assignments?.[testerId]?.tasks.find((t) => t.id === String(body.taskId || ''));
          if (!task?.claim || task.claim.status !== 'pending') {
            res.status(404).json({error: 'No request waiting for that case'});
            return;
          }
          const log = record.logs.find((l) => l.id === task.claim!.logId);
          const tester = record.testers.find((t) => t.id === testerId);
          if (body.decision === 'approve') {
            if (!log) {
              res.status(404).json({error: 'That log no longer exists'});
              return;
            }
            task.logId = log.id;
            task.testCaseId = log.testCaseId;
            log.assignmentTaskId = task.id;
            delete task.claim;
          } else {
            const note = String(body.comment || '').trim().slice(0, 300);
            if (!note) {
              res.status(400).json({error: 'Add a short reason so the tester knows why'});
              return;
            }
            task.claim = {...task.claim, status: 'rejected', note};
          }
          record.notifications = appendNotification(record.notifications, {
            type: 'case_claim',
            actorName: authUser.name,
            testCaseId: log?.testCaseId,
            message:
              body.decision === 'approve'
                ? `${authUser.name} confirmed ${log?.testCaseId} covers ${task.caseId || task.title} for ${tester?.name ?? 'the tester'}.`
                : `${authUser.name} didn’t link ${task.caseId || task.title} for ${tester?.name ?? 'the tester'}: ${task.claim?.note ?? ''}`,
          });
        } else if (body.action === 'link_logs') {
          // Admin ties older logs (finalized or in review) to the assigned
          // cases they cover, so QAT counts them. Each log must belong to the
          // tester the case is assigned to.
          const links = Array.isArray(body.links) ? body.links.slice(0, 500) : [];
          let linked = 0;
          for (const raw of links) {
            const lk = (raw || {}) as {logId?: unknown; taskId?: unknown};
            const log = record.logs.find((l) => l.id === String(lk.logId || ''));
            if (!log) continue;
            const task = record.assignments?.[log.testerId]?.tasks.find((t) => t.id === String(lk.taskId || ''));
            if (!task) continue;
            log.assignmentTaskId = task.id;
            log.updatedAt = nowIsoAction;
            if (!task.logId) {
              task.logId = log.id;
              task.testCaseId = log.testCaseId;
            }
            linked++;
          }
          if (!linked) {
            res.status(400).json({error: 'Nothing linked: those logs or cases were not found'});
            return;
          }
        } else if (body.action === 'toggle_own_cases') {
          record.allowOwnCases = record.allowOwnCases === false;
        } else if (body.action === 'toggle_auto_approve_imported') {
          record.autoApproveImported = !record.autoApproveImported;
        } else if (body.action === 'toggle_qat_passfail') {
          record.qatShowPassFail = record.qatShowPassFail === false;
        } else if (body.action === 'approve_all_pending') {
          const waiting = record.logs.filter((l) => l.reviewStatus === 'pending');
          record.logs = record.logs.map((l) =>
            l.reviewStatus === 'pending'
              ? withHistory(
                  {...l, reviewStatus: 'approved', reviewedBy: authUser.name, reviewedAt: nowIsoAction, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction},
                  authUser.name,
                  'Approved (approve all in review)',
                  via,
                )
              : l,
          );
          if (waiting.length) {
            record.notifications = appendNotification(record.notifications, {
              type: 'log_reviewed',
              actorName: authUser.name,
              message: `${waiting.length} ${waiting.length === 1 ? 'log' : 'logs'} approved`,
            });
          }
        } else if (body.action === 'approve_logs' || body.action === 'unapprove_logs') {
          // Approve chosen logs, or take approval away (back to In review:
          // they stop counting, and the tester isn't asked to change anything).
          const ids = pickIds(body.logIds);
          if (!ids.size) {
            res.status(400).json({error: 'Pick at least one log'});
            return;
          }
          const approve = body.action === 'approve_logs';
          const note = String(body.comment || '').trim().slice(0, 500);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id)) return l;
            const isApproved = (l.reviewStatus || 'approved') === 'approved';
            if (approve === isApproved) return l;
            changed++;
            return withHistory(
              {
                ...l,
                reviewStatus: approve ? 'approved' : 'pending',
                reviewedBy: authUser.name,
                reviewedAt: nowIsoAction,
                version: (l.version ?? 1) + 1,
                updatedAt: nowIsoAction,
              },
              authUser.name,
              (approve ? 'Approved' : 'Approval removed (back to In review)') + (note ? `: ${note}` : ''),
              via,
            );
          });
          if (!changed) {
            res.status(400).json({error: approve ? 'Those logs are already approved' : 'None of those logs are approved'});
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: 'log_reviewed',
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? 'log' : 'logs'} ${approve ? 'approved' : 'no longer approved'}${viaText}`,
          });
        } else if (body.action === 'set_fix_status') {
          const ids = pickIds(body.logIds);
          const next = body.fixStatus === null || body.fixStatus === '' || body.fixStatus === 'none' ? undefined : body.fixStatus;
          if (!ids.size || (next !== undefined && !isFixStatus(next))) {
            res.status(400).json({error: 'Pick logs and a fix status'});
            return;
          }
          const note = String(body.comment || '').trim().slice(0, 500);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id) || l.fixStatus === next) return l;
            changed++;
            if (next === 'closed' && l.testResult === 'Fail') findsFixed.push(l);
            const {fixStatus: old, ...rest} = l;
            return withHistory(
              {...rest, ...(next ? {fixStatus: next} : {}), version: (l.version ?? 1) + 1, updatedAt: nowIsoAction},
              authUser.name,
              `Fix status: ${fixStatusLabel(old)} → ${fixStatusLabel(next)}${note ? `: ${note}` : ''}`,
              via,
            );
          });
          if (!changed) {
            res.status(400).json({error: 'Those logs already have that fix status'});
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: 'version_updated',
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? 'log' : 'logs'}: ${fixStatusLabel(next)}${viaText}`,
          });
        } else if (body.action === 'set_gap_register') {
          // Mark logs as in the gap register, each with its register row and phase.
          const register = String(body.register || '').trim().slice(0, 120);
          const entries = new Map<string, {ref: string; phase?: string}>();
          for (const raw of (Array.isArray(body.entries) ? body.entries : []).slice(0, 1000)) {
            const e = (raw || {}) as {logId?: unknown; ref?: unknown; phase?: unknown};
            const logId = String(e.logId || '');
            const ref = String(e.ref || '').trim().slice(0, 300);
            const phase = String(e.phase ?? '').trim().slice(0, 20);
            if (logId && ref) entries.set(logId, {ref, ...(phase ? {phase} : {})});
          }
          if (!entries.size) {
            res.status(400).json({error: 'Give each log its gap register entry'});
            return;
          }
          let changed = 0;
          record.logs = record.logs.map((l) => {
            const e = entries.get(l.id);
            if (!e) return l;
            if (l.gap && l.gap.ref === e.ref && (l.gap.phase || '') === (e.phase || '') && (l.gap.register || '') === register) return l;
            changed++;
            return withHistory(
              {...l, gap: {...e, ...(register ? {register} : {}), at: nowIsoAction, by: authUser.name}, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction},
              authUser.name,
              `Added to the gap register${register ? ` (${register})` : ''}${e.phase ? `, phase ${e.phase}` : ''}: ${e.ref.slice(0, 160)}`,
              via,
            );
          });
          if (!changed) {
            res.status(400).json({error: 'Those logs are already in the gap register with these entries'});
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: 'version_updated',
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? 'log' : 'logs'} added to the gap register${viaText}`,
          });
        } else if (body.action === 'clear_gap_register') {
          const ids = pickIds(body.logIds);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id) || !l.gap) return l;
            changed++;
            const {gap: _g, ...rest} = l;
            return withHistory({...rest, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction}, authUser.name, 'Removed from the gap register', via);
          });
          if (!changed) {
            res.status(400).json({error: 'None of those logs are in the gap register'});
            return;
          }
        } else if (body.action === 'delete_log' && body.logId) {
          // Remove the log and move its evidence to the company Drive trash
          // (restorable there for 30 days).
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.filter((l) => l.id !== body.logId);
          unlinkDeletedLogs(record, [body.logId]);
          const fileIds = [
            ...new Set([...(target?.evidenceFiles ?? []).map((f) => f.fileId), target?.evidenceFileId].filter(Boolean) as string[]),
          ];
          if (fileIds.length) {
            const kept: string[] = [];
            try {
              const drive = await companyDriveFor(campaignCompanyId(record));
              if (!drive) throw new Error('no drive');
              for (const id of fileIds) {
                try {
                  await drive.client.trashFile(id);
                } catch {
                  kept.push(id);
                }
              }
            } catch {
              kept.push(...fileIds);
            }
            evidenceNotTrashed = kept.length;
          }
        } else if (body.action === 'delete_logs') {
          // Bulk delete: remove the selected logs, unlink them from assigned
          // cases, and move all their evidence to the Drive trash.
          const ids = [...new Set((Array.isArray(body.logIds) ? body.logIds : []).map(String).filter(Boolean))].slice(0, 200);
          if (!ids.length) {
            res.status(400).json({error: 'Pick at least one log to delete'});
            return;
          }
          const targets = record.logs.filter((l) => ids.includes(l.id));
          if (!targets.length) {
            res.status(400).json({error: 'None of those logs exist'});
            return;
          }
          const fileIds = targets.flatMap((l) => [
            ...(l.evidenceFiles || []).map((f) => f.fileId),
            ...(l.evidenceFileId ? [l.evidenceFileId] : []),
          ]);
          record.logs = record.logs.filter((l) => !ids.includes(l.id));
          unlinkDeletedLogs(record, targets.map((l) => l.id));
          evidenceNotTrashed = await trashDriveFiles(record, fileIds);
        } else {
          res.status(400).json({error: 'Unsupported admin action'});
          return;
        }

        if (
          ['toggle_lock', 'toggle_accept', 'toggle_duplicate', 'update_severity', 'set_admin_comment', 'review_log', 'approve_all_pending', 'approve_logs', 'unapprove_logs'].includes(
            body.action || '',
          )
        ) {
          void pushLatestNotification(record, authUser.uid);
        }
        if (findsFixed.length) void pushFindsFixed(record, findsFixed, authUser.uid);

        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        res.json({
          campaign: sanitizeCampaign(updated, authUser),
          ...(evidenceNotTrashed ? {evidenceNotTrashed} : {}),
        });
      } catch (err) {
        console.error('POST /api/campaign/:id/admin-action error:', err);
        res.status(500).json({
          error: `Failed to run admin action: ${err instanceof Error ? err.message : 'unknown error'}`,
        });
      }
    },
  );

  // Clone campaign settings to a new reusable campaign (Owner Admin only)
  app.post(
    '/api/campaign/:id/clone',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const id = String(req.params.id || '').trim();
        const source = await getCampaignRecord(id);
        if (!source) {
          res.status(404).json({error: 'Source campaign not found'});
          return;
        }
        if (
          !canManageCampaign(source, authUser) ||
          authUser.accountRole !== 'admin'
        ) {
          res
            .status(403)
            .json({error: 'Only the campaign owner admin can clone it'});
          return;
        }

        const body = (req.body || {}) as {
          name?: string;
          startDate?: string;
          endDate?: string;
          ownerName?: string;
        };
        const newName = (body.name || `${source.name} Round 2`)
          .trim()
          .slice(0, 80);
        const startDate = body.startDate || getLocalDateString();
        const endDate = body.endDate || startDate;
        const newId = generateId('camp');
        const nowIso = new Date().toISOString();
        const limits = clampUserLimits(source.minUsers, source.maxUsers);

        const cloned: ServerCampaignRecord = {
          ...source,
          id: newId,
          name: newName,
          ownerId: authUser.uid,
          companyId: companyIdOfUser(authUser),
          ownerEmail: authUser.email,
          ownerName: (body.ownerName || source.ownerName).trim().slice(0, 60),
          minUsers: limits.minUsers,
          maxUsers: limits.maxUsers,
          inviteCode: generateInviteCode(newName),
          startDate,
          endDate,
          isLocked: false,
          hasAdminPin: false,
          manualOverrides: {},
          googleSheetId: undefined,
          googleSheetUrl: undefined,
          version: 1,
          versionHistory: [
            {
              version: 1,
              updatedAt: nowIso,
              updatedBy: authUser.name,
              summary: `Cloned from ${source.name}`,
            },
          ],
          notifications: [],
          testers: [],
          logs: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await saveCampaignRecord(cloned);
        res
          .status(201)
          .json({campaign: sanitizeCampaign(cloned, authUser)});
      } catch (err) {
        console.error('POST /api/campaign/:id/clone error:', err);
        res.status(500).json({error: 'Failed to clone campaign'});
      }
    },
  );

  // Append test log & recalculate XP (joined User or campaign Owner Admin)
  app.post(
    '/api/log',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as Partial<TestLog> & {
          campaignId?: string;
          testerName?: string;
          evidenceFileIds?: unknown;
        };
        const campaignId = String(body.campaignId || '').trim();
        if (!campaignId) {
          res.status(400).json({error: 'campaignId is required'});
          return;
        }

        const record = await getCampaignRecord(campaignId);
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;

        const isOwner = record.ownerId === authUser.uid;
        if (authUser.accountRole === 'admin' || isOwner) {
          res.status(403).json({
            error:
              'Admin accounts cannot participate or log test cases in campaigns.',
          });
          return;
        }

        if (
          authUser.companyOwnerId &&
          record.ownerId &&
          authUser.companyOwnerId !== campaignCompanyId(record)
        ) {
          res.status(403).json({
            error: `You can only participate within your company (${authUser.companyName || 'assigned team'}).`,
          });
          return;
        }

        const tester = record.testers.find((t) => t.userId === authUser.uid);

        // An assigned case comes from the admin's document: its ID and wording
        // are fixed here, whatever the form sent, so they can't be changed.
        // A tester who logs from the normal form (no "Log this" click) is
        // linked automatically when the log's testCaseId is the case's
        // document ID or its title matches exactly one unclaimed case.
        const caseTasks = tester ? record.assignments?.[tester.id]?.tasks ?? [] : [];
        const claimedTaskIds = new Set(caseTasks.flatMap((t) => [t.logId ? t.id : undefined]).filter(Boolean) as string[]);
        const autoLinked = String(body.assignmentTaskId || '')
          ? undefined
          : matchAssignedTask(
              {testCaseId: String(body.testCaseId || ''), testTitle: String(body.testTitle || '')},
              caseTasks,
              claimedTaskIds,
            );
        const linkedCase =
          caseTasks.find((t) => t.id === String(body.assignmentTaskId || '')) ?? autoLinked;
        if (linkedCase) {
          body.testTitle = linkedCase.title;
          if (linkedCase.steps) body.steps = linkedCase.steps;
          if (linkedCase.expected) body.expectedOutput = linkedCase.expected;
          if (linkedCase.module) body.moduleName = linkedCase.module;
          // The document's set-up and data fill only what the tester left empty.
          if (linkedCase.prerequisite && !String(body.prerequisite || '').trim()) body.prerequisite = linkedCase.prerequisite;
          if (linkedCase.inputs && !String(body.inputs || '').trim()) body.inputs = linkedCase.inputs;
          if (linkedCase.postCondition && !String(body.postCondition || '').trim()) body.postCondition = linkedCase.postCondition;
          if (linkedCase.dependencies && !String(body.dependencies || '').trim()) body.dependencies = linkedCase.dependencies;
        }
        // Campaigns with imported case IDs number testers' own cases separately (OWN-001…).
        const usesDocCaseIds = Object.values(record.assignments ?? {}).some((a) => (a?.tasks ?? []).some((t) => t.caseId));
        if (!linkedCase && usesDocCaseIds && record.allowOwnCases === false) {
          res.status(400).json({
            error: 'In this campaign you can only log the cases assigned to you. Open one from “Assigned to you”.',
          });
          return;
        }
        if (!tester) {
          res.status(403).json({
            error: 'Please join this campaign before submitting test cases.',
          });
          return;
        }

        const todayStr = getLocalDateString();
        if (isAwaitingStart(record)) {
          res.status(403).json({error: 'Waiting for the admin to start the campaign'});
          return;
        }
        if (record.pausedAt) {
          res.status(403).json({error: 'The admin has paused the campaign. Logging opens again when it resumes.'});
          return;
        }
        if (record.isLocked || isCampaignExpiredByClock(record)) {
          res
            .status(403)
            .json({error: 'Campaign is locked and no longer accepts logs'});
          return;
        }

        const logDate = String(body.date || todayStr).trim();
        if ((record.pausedDates ?? []).includes(logDate)) {
          res.status(400).json({error: 'That day was paused by the admin. Pick another date.'});
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
          res.status(400).json({error: 'Invalid date format'});
          return;
        }
        if (logDate > todayStr) {
          res.status(400).json({error: 'Cannot log a future date'});
          return;
        }
        if (!record.allowEarlyTesting) {
          if (logDate < record.startDate || logDate > record.endDate) {
            res.status(400).json({
              error: `Date must be within ${record.startDate} to ${record.endDate}`,
            });
            return;
          }
        }

        const testResult: TestResult = body.testResult === 'Pass' ? 'Pass' : 'Fail';
        const evidenceRequired = isEvidenceRequiredForResult(record, testResult);

        let screenshotUrl = cleanPastedUrl(String(body.screenshotUrl || ''));
        const evidenceFileId = String(body.evidenceFileId || '').trim();
        let evidenceMeta: TestLog['evidenceMeta'];
        let evidenceFiles: TestLog['evidenceFiles'];
        let companyDrive: Awaited<ReturnType<typeof companyDriveFor>> = null;
        // Multiple uploads per log: evidenceFileIds wins, else the single id.
        const requestedIds = [
          ...new Set([
            ...(Array.isArray(body.evidenceFileIds)
              ? body.evidenceFileIds
                  .map((x) => String(x || '').trim())
                  .filter(Boolean)
              : []),
            ...(evidenceFileId ? [evidenceFileId] : []),
          ]),
        ].slice(0, 10);
        if (requestedIds.length > 0) {
          if (requestedIds.some((id) => !/^[A-Za-z0-9_-]{10,200}$/.test(id))) {
            res.status(400).json({error: 'Invalid evidence file'});
            return;
          }
          const usedIds = new Set(
            record.logs.flatMap((l) => [
              ...(l.evidenceFileId ? [l.evidenceFileId] : []),
              ...((l.evidenceFiles || []).map((f) => f.fileId)),
            ]),
          );
          if (requestedIds.some((id) => usedIds.has(id))) {
            res.status(409).json({error: 'This evidence is already attached to a log'});
            return;
          }
          companyDrive = await companyDriveFor(campaignCompanyId(record));
          if (!companyDrive) {
            res.status(400).json({
              error: 'Company Drive is not connected. Paste a Drive link instead.',
            });
            return;
          }
          const metas: NonNullable<TestLog['evidenceFiles']> = [];
          for (const fileId of requestedIds) {
            let file;
            try {
              file = await companyDrive.client.getFile(fileId);
            } catch {
              res.status(400).json({error: 'Uploaded file not found. Upload it again.'});
              return;
            }
            const props = file.appProperties || {};
            if (
              file.trashed ||
              props.tpCampaign !== campaignId ||
              props.tpUploader !== authUser.uid
            ) {
              res.status(403).json({error: 'That file was not uploaded by you for this campaign'});
              return;
            }
            metas.push({
              fileId,
              name: String(file.name || '').slice(0, 200),
              mimeType: String(file.mimeType || '').slice(0, 100),
              ...(file.size ? {size: Number(file.size)} : {}),
            });
          }
          evidenceFiles = metas;
          screenshotUrl = driveFileUrl(metas[0].fileId);
          evidenceMeta = {
            name: metas[0].name,
            mimeType: metas[0].mimeType,
            ...(metas[0].size ? {size: metas[0].size} : {}),
          };
        }
        // Evidence is always required for Fail/Bug logs. For Pass logs it is
        // required only while the campaign keeps "require evidence for Pass"
        // on; a link that is pasted must still be a valid Drive link.
        if (
          (evidenceRequired && !isValidGoogleDriveUrl(screenshotUrl)) ||
          (!evidenceRequired && screenshotUrl && !isValidGoogleDriveUrl(screenshotUrl))
        ) {
          res.status(400).json({
            error: evidenceRequired
              ? testResult === 'Pass'
                ? 'A valid Google Drive evidence link (https://drive.google.com/...) is required for Pass logs in this campaign.'
                : 'A valid Google Drive evidence link (https://drive.google.com/...) is required for every Fail/Bug test log.'
              : 'That evidence link must be a valid Google Drive link (https://drive.google.com/...) — or clear it to submit this Pass without evidence.',
          });
          return;
        }

        // IDs come from the server: an assigned case keeps its document ID
        // (e.g. TC-101); anything else is numbered TC-001… or, in campaigns
        // with imported cases, OWN-001… so it can't be mistaken for one.
        const testCaseId = linkedCase?.caseId
          ? linkedCase.caseId
          : usesDocCaseIds
            ? nextOwnCaseId(record.logs)
            : nextTestCaseId(record.logs);
        const description = String(body.description || '').trim().slice(0, 600);
        const missing = findMissingLogField(getLogFieldRules(record, testResult), {
          testTitle: String(body.testTitle || ''),
          description,
          steps: String(body.steps || ''),
          expectedOutput: String(body.expectedOutput || ''),
          actualOutput: String(body.actualOutput || ''),
          device: String(body.device || ''),
          evidenceNote: String(body.evidenceNote || ''),
        });
        if (missing) {
          res.status(400).json({error: missing.message, field: missing.rule.key});
          return;
        }

        // Validate & sanitize custom fields
        const customFields = record.customFields ?? [];
        const rawCustomValues =
          body.customValues && typeof body.customValues === 'object'
            ? body.customValues
            : {};
        const customValues: Record<string, string> = {};
        for (const field of customFields) {
          const val = String(rawCustomValues[field.id] ?? '')
            .trim()
            .slice(0, 400);
          if (field.required && !val) {
            res.status(400).json({
              error: `Custom field "${field.label}" is required.`,
            });
            return;
          }
          if (val) {
            if (field.type === 'url') {
              try {
                const parsedFieldUrl = new URL(val);
                if (
                  parsedFieldUrl.protocol !== 'https:' &&
                  parsedFieldUrl.protocol !== 'http:'
                ) {
                  res.status(400).json({
                    error: `Custom field "${field.label}" must be a valid http/https URL.`,
                  });
                  return;
                }
              } catch {
                res.status(400).json({
                  error: `Custom field "${field.label}" must be a valid URL.`,
                });
                return;
              }
            }
            customValues[field.id] = val;
          }
        }

        const allowedSeverities: TestSeverity[] = [
          'Minor',
          'Major',
          'Critical',
          'None',
          'Improvement',
        ];
        const severity: TestSeverity = allowedSeverities.includes(
          body.severity as TestSeverity,
        )
          ? (body.severity as TestSeverity)
          : testResult === 'Pass'
            ? 'None'
            : 'Minor';

        const xp = calculateLogXp(
          testResult,
          severity,
          false,
          record.pointsConfig,
        );

        const authorId = tester ? tester.id : `admin-${authUser.uid}`;
        const authorName = String(
          body.testerName || tester?.name || authUser.name,
        )
          .trim()
          .slice(0, 60);

        // A log saved offline and sent again (its first reply was lost) is
        // recorded once: the same device reference returns the saved log.
        const clientRef = String((body as {clientRef?: unknown}).clientRef || '').trim().slice(0, 60);
        if (clientRef) {
          const already = record.logs.find((l) => l.clientRef === clientRef && l.testerId === authorId);
          if (already) {
            res.status(201).json({campaign: sanitizeCampaign(record, authUser), log: already});
            return;
          }
        }

        const nowLogIso = new Date().toISOString();
        const newLog: TestLog = {
          ...(clientRef ? {clientRef} : {}),
          id: generateId('log'),
          campaignId,
          testerId: authorId,
          testerName: authorName,
          date: logDate,
          dayNumber: getDayNumberForDate(record.startDate, logDate),
          projectName: String(
            body.projectName || record.projectName || record.name,
          )
            .trim()
            .slice(0, 80),
          moduleName: String(body.moduleName || record.moduleName || '')
            .trim()
            .slice(0, 80),
          releaseVersion: String(
            body.releaseVersion || record.releaseVersion || '',
          )
            .trim()
            .slice(0, 40),
          testDesignedBy: String(body.testDesignedBy || authorName)
            .trim()
            .slice(0, 60),
          testDesignedDate: String(body.testDesignedDate || logDate)
            .trim()
            .slice(0, 20),
          dependencies: String(body.dependencies || '').trim().slice(0, 400),
          scenarioId: String(body.scenarioId || '').trim().slice(0, 60),
          testCaseId,
          testTitle: String(body.testTitle || '').trim().slice(0, 120),
          description,
          prerequisite: String(body.prerequisite || '').trim().slice(0, 400),
          steps: String(body.steps || '').trim().slice(0, 1200),
          inputs: String(body.inputs || '').trim().slice(0, 400),
          expectedOutput: String(body.expectedOutput || '').trim().slice(0, 600),
          postCondition: String(body.postCondition || '').trim().slice(0, 400),
          actualOutput: String(body.actualOutput || '').trim().slice(0, 600),
          testResult,
          severity,
          isDuplicate: false,
          screenshotUrl,
          ...(evidenceFiles?.[0] ? {evidenceFileId: evidenceFiles[0].fileId} : {}),
          ...(evidenceFiles?.length ? {evidenceFiles} : {}),
          ...(evidenceMeta ? {evidenceMeta} : {}),
          ...(String(body.evidenceNote || '').trim()
            ? {evidenceNote: String(body.evidenceNote).trim().slice(0, 600)}
            : {}),
          device: String(body.device || '').trim().slice(0, 120),
          comments: String(body.comments || '').trim().slice(0, 600),
          ...(Object.keys(customValues).length > 0 ? {customValues} : {}),
          version: 1,
          xp,
          ...(Number.isFinite(Number(body.durationSec)) &&
          Number(body.durationSec) > 0 &&
          Number(body.durationSec) <= 8 * 3600
            ? {durationSec: Math.round(Number(body.durationSec))}
            : {}),
          // Waits for an admin; an admin's own log counts straight away, and so
          // does a log of an imported case when the admin turned that on.
          ...(!tester || tester.role === 'admin'
            ? {reviewStatus: 'approved' as const}
            : record.autoApproveImported && linkedCase?.importId
              ? {reviewStatus: 'approved' as const, reviewedBy: 'Auto-approved (imported case)', reviewedAt: nowLogIso}
              : {reviewStatus: 'pending' as const}),
          createdAt: nowLogIso,
          updatedAt: nowLogIso,
        };

        // Pass-spam guard: a repeat pass of the same case is a duplicate
        // (0 points, admin can override); passes per day are capped by the
        // cases available that day when the tester has assignments.
        if (testResult === 'Pass') {
          const myTasks = record.assignments?.[authorId]?.tasks ?? [];
          const linked = myTasks.find((t) => t.id === String(body.assignmentTaskId || ''));
          const caseRef = {
            assignmentTaskId: linkedCase?.id ?? linked?.id,
            testTitle: newLog.testTitle,
            testCaseId: newLog.testCaseId,
          };
          if (isRepeatPass(record.logs, authorId, caseRef, myTasks)) {
            newLog.isDuplicate = true;
          } else if (!caseKeyOf(caseRef, myTasks).startsWith('task:')) {
            // Assigned cases count once each anyway; the cap stops a flood
            // of passes on the tester's own extra cases.
            const left = passesLeftToday(record, authorId, logDate);
            if (left !== null && left <= 0) {
              res.status(400).json({
                error:
                  'Today’s limit for passes on your own cases is reached (one per case available today). Your assigned cases can still be logged; new cases carry over to tomorrow.',
              });
              return;
            }
          }
        }

        const taskId = String(body.assignmentTaskId || '');
        const myAssignment = record.assignments?.[authorId];
        // Explicit "Log this" links, and so does a normal-form log that
        // auto-matched an unclaimed assigned case above (linkedCase).
        const task =
          (taskId ? myAssignment?.tasks.find((t) => t.id === taskId) : undefined) ??
          (linkedCase && !linkedCase.logId ? linkedCase : undefined);
        if (task && !task.logId) {
          task.logId = newLog.id;
          task.testCaseId = newLog.testCaseId;
          if (!task.confirmedAt) task.confirmedAt = nowLogIso;
          newLog.assignmentTaskId = task.id;
        }

        record.logs.unshift(newLog);
        record.notifications = appendNotification(record.notifications, {
          type: 'evidence_added',
          actorName: authorName,
          testCaseId,
          driveUrl: screenshotUrl,
          message: `${authorName} logged ${testCaseId} (${testResult}${
            severity !== 'None' ? ` · ${severity}` : ''
          })${screenshotUrl ? ' with Google Drive evidence' : ' (Pass, no evidence attached)'}`,
        });
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);

        // Name and file the evidence now that it has a test case ID. Best
        // effort: the log is already saved even if Drive is slow or down.
        if (companyDrive && (evidenceFileId || evidenceFiles?.length)) {
          await fileEvidence(companyDrive.client, record, newLog).catch((err) =>
            console.error('Filing evidence in company Drive failed:', err),
          );
        }
        void pushLatestNotification(updated, authUser.uid);

        res.status(201).json({
          campaign: sanitizeCampaign(updated, authUser),
          log: newLog,
        });
      } catch (err) {
        console.error('POST /api/log error:', err);
        res.status(500).json({error: 'Failed to save log'});
      }
    },
  );

  // Tester: reply to the admin's response on their OWN submission.
  app.post(
    '/api/campaign/:id/log/:logId/reply',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const record = await getCampaignRecord(String(req.params.id || ''));
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        const log = record.logs.find((l) => l.id === String(req.params.logId || ''));
        if (!tester || !log || log.testerId !== tester.id) {
          res.status(403).json({error: 'You can only reply on your own submissions'});
          return;
        }
        if (!log.adminComment && !log.reviewNote) {
          res.status(400).json({error: 'The admin has not responded to this submission yet'});
          return;
        }
        const reply = String((req.body || {}).reply || '').trim().slice(0, 1000);
        if (!reply) {
          res.status(400).json({error: 'Write a reply first'});
          return;
        }
        const nowIsoReply = new Date().toISOString();
        record.logs = record.logs.map((l) =>
          l.id === log.id
            ? {
                ...l,
                testerReply: reply,
                testerReplyAt: nowIsoReply,
                // Replying to "please fix" puts it back in the admin's queue.
                ...(l.reviewStatus === 'changes' ? {reviewStatus: 'pending' as const} : {}),
                version: (l.version ?? 1) + 1,
                updatedAt: nowIsoReply,
              }
            : l,
        );
        record.notifications = appendNotification(record.notifications, {
          type: 'tester_reply',
          actorName: authUser.name,
          testCaseId: log.testCaseId,
          message: `${log.testCaseId} tester reply: ${reply.slice(0, 160)}`,
        });
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        void pushLatestNotification(updated, authUser.uid);
        const savedLog = updated.logs.find((l) => l.id === log.id) ?? log;
        res.json({campaign: sanitizeCampaign(updated, authUser), log: savedLog});
      } catch (err) {
        console.error('POST /api/campaign/:id/log/:logId/reply error:', err);
        res.status(500).json({error: 'Failed to send reply'});
      }
    },
  );

  // ------------------------------------------------------------ co-admins -

  // Admins in my company (primary first).
  app.get(
    '/api/admin/admins',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.accountRole !== 'admin') {
        res.status(403).json({error: 'Admins only'});
        return;
      }
      const companyId = companyIdOfUser(authUser);
      const admins = (await listUsers())
        .filter((u) => u.accountRole === 'admin' && companyIdOfUser(u) === companyId)
        .map((u) => ({...sanitizeUser(u), isPrimary: u.uid === companyId}))
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt));
      res.json({admins, canEdit: authUser.uid === companyId});
    },
  );

  // Primary admin adds a co-admin. They can manage every company campaign.
  app.post(
    '/api/admin/admins',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const companyId = companyIdOfUser(authUser);
        if (authUser.accountRole !== 'admin' || authUser.uid !== companyId) {
          res.status(403).json({error: 'Only the main admin can add admins'});
          return;
        }
        const body = (req.body || {}) as {name?: string; email?: string; password?: string};
        const name = String(body.name || '').trim().slice(0, 60);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (!name) {
          res.status(400).json({error: 'Name is required'});
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({error: 'Valid email is required'});
          return;
        }
        if (password.length < 8) {
          res.status(400).json({error: 'Password must be at least 8 characters'});
          return;
        }
        if (await getUserByEmail(email)) {
          res.status(409).json({error: 'An account with this email already exists.'});
          return;
        }
        const {salt, hash} = hashPassword(password);
        const nowIso = new Date().toISOString();
        const admin: ServerUserRecord = {
          uid: generateId('usr'),
          email,
          name,
          accountRole: 'admin',
          provider: 'password',
          companyName: authUser.companyName || authUser.name,
          companyOwnerId: companyId,
          createdByAdminId: authUser.uid,
          passwordSalt: salt,
          passwordHash: hash,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveUserRecord(admin);

        // Give them the company evidence folder automatically.
        let driveShared = false;
        const primary = await getUserByUid(companyId);
        const rootFolderId = primary?.companyDrive?.rootFolderId;
        const drive = rootFolderId ? await companyDriveFor(companyId) : null;
        if (drive && rootFolderId) {
          driveShared = await drive.client
            .shareWith(rootFolderId, email)
            .then(() => true)
            .catch((err: unknown) => {
              console.error('Sharing TestPool folder failed:', err);
              return false;
            });
        }
        res.status(201).json({admin: sanitizeUser(admin), driveShared});
      } catch (err) {
        console.error('POST /api/admin/admins error:', err);
        res.status(500).json({error: 'Failed to add admin'});
      }
    },
  );

  // Primary admin removes a co-admin. Their campaigns stay with the company.
  app.delete(
    '/api/admin/admins/:uid',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const companyId = companyIdOfUser(authUser);
        if (authUser.accountRole !== 'admin' || authUser.uid !== companyId) {
          res.status(403).json({error: 'Only the main admin can remove admins'});
          return;
        }
        const target = await getUserByUid(String(req.params.uid || ''));
        if (
          !target ||
          target.uid === companyId ||
          target.accountRole !== 'admin' ||
          target.companyOwnerId !== companyId
        ) {
          res.status(404).json({error: 'Admin not found'});
          return;
        }
        const primary = await getUserByUid(companyId);
        const rootFolderId = primary?.companyDrive?.rootFolderId;
        const drive = rootFolderId ? await companyDriveFor(companyId) : null;
        if (drive && rootFolderId) {
          await drive.client
            .unshareWith(rootFolderId, target.email)
            .catch((err: unknown) => console.error('Unsharing folder failed:', err));
        }
        await (await storage()).deleteUser(target.uid);
        res.json({success: true});
      } catch (err) {
        console.error('DELETE /api/admin/admins error:', err);
        res.status(500).json({error: 'Failed to remove admin'});
      }
    },
  );

  // ------------------------------------------- company evidence Drive -----

  // Admin: is a company Drive connected?
  app.get(
    '/api/drive/company',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.accountRole !== 'admin') {
        res.status(403).json({error: 'Admins only'});
        return;
      }
      const user = await getUserByUid(companyIdOfUser(authUser));
      const conn = user?.companyDrive;
      res.json({
        configured: Boolean(getOAuthConfig()),
        connected: Boolean(conn),
        email: conn?.email || '',
        folderUrl: conn?.rootFolderId ? driveFolderUrl(conn.rootFolderId) : '',
      });
    },
  );

  // Admin: start connecting a company Drive (returns Google's consent URL).
  app.post(
    '/api/drive/company/connect',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.accountRole !== 'admin') {
        res.status(403).json({error: 'Admins only'});
        return;
      }
      const cfg = getOAuthConfig();
      if (!cfg) {
        res.status(503).json({
          error:
            'Company Drive is not set up on the server (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).',
        });
        return;
      }
      const state = signPayload(
        {
          uid: companyIdOfUser(authUser),
          returnTo: safeReturnPath((req.body as {returnTo?: string})?.returnTo),
          n: crypto.randomBytes(8).toString('hex'),
          exp: Date.now() + 10 * 60 * 1000,
        },
        SESSION_SECRET,
      );
      res.json({
        url: buildConsentUrl(cfg, `${publicOrigin(req)}/api/drive/callback`, state),
      });
    },
  );

  // Google redirects here after the admin approves access.
  app.get('/api/drive/callback', async (req: Request, res: Response) => {
    const state = verifyPayload<{uid: string; returnTo: string; exp: number}>(
      String(req.query.state || ''),
      SESSION_SECRET,
    );
    // Result codes are shown to the admin so failures can be diagnosed
    // without server logs. Only short, non-secret codes are passed.
    const back = (result: string, reason = '') => {
      const target = state ? safeReturnPath(state.returnTo) : '/';
      const sep = target.includes('?') ? '&' : '?';
      const why = reason
        ? `&reason=${encodeURIComponent(reason.replace(/[^a-z0-9_]/gi, '').slice(0, 40))}`
        : '';
      if (result !== 'connected') {
        console.error(`Company Drive connect failed: ${result} ${reason}`);
      }
      res.redirect(302, `${target}${sep}drive=${result}${why}`);
    };
    const cfg = getOAuthConfig();
    if (!state) return back('error', 'state_invalid_or_expired');
    if (!cfg) return back('error', 'oauth_not_configured');
    if (req.query.error || !req.query.code) {
      return back('cancelled', String(req.query.error || 'no_code'));
    }
    try {
      const user = await getUserByUid(state.uid);
      if (!user) return back('error', 'company_admin_not_found');
      if (user.accountRole !== 'admin') return back('error', 'not_admin');
      const tokens = await exchangeCode(
        cfg,
        String(req.query.code),
        `${publicOrigin(req)}/api/drive/callback`,
      );
      if (!tokens.scope.includes('drive.file')) return back('missing_access', 'drive_box_unticked');

      // Replace any previous connection.
      if (user.companyDrive) {
        try {
          await revokeToken(decryptSecret(user.companyDrive.refreshTokenEnc, SESSION_SECRET));
        } catch {
          // old token unreadable; ignore
        }
      }
      clearFolderCache();
      driveTokenCache.set(user.uid, {
        token: tokens.accessToken,
        exp: Date.now() + tokens.expiresIn * 1000,
      });
      const client = new DriveClient(async () => tokens.accessToken);
      const root = evidenceFolders.root(user.uid);
      let rootFolderId: string | undefined;
      try {
        rootFolderId = await client.ensureFolder(root.key, root.name, null);
      } catch (err) {
        console.error('Creating TestPool folder failed:', err);
      }
      user.companyDrive = {
        refreshTokenEnc: encryptSecret(tokens.refreshToken, SESSION_SECRET),
        email: tokens.email,
        connectedAt: new Date().toISOString(),
        ...(rootFolderId ? {rootFolderId} : {}),
      };
      user.updatedAt = new Date().toISOString();
      await saveUserRecord(user);
      if (rootFolderId) {
        const coAdmins = (await listUsers()).filter(
          (u) => u.accountRole === 'admin' && u.uid !== user.uid && u.companyOwnerId === user.uid,
        );
        for (const a of coAdmins) {
          await client.shareWith(rootFolderId, a.email).catch((err: unknown) =>
            console.error('Sharing TestPool folder failed:', err),
          );
        }
      }
      back('connected');
    } catch (err) {
      console.error('GET /api/drive/callback error:', err);
      const code = (err as {code?: string})?.code;
      back('error', code ? `google_${code}` : 'save_failed');
    }
  });

  // Admin: disconnect the company Drive (files stay in Drive).
  app.delete(
    '/api/drive/company',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      if (authUser.accountRole !== 'admin') {
        res.status(403).json({error: 'Admins only'});
        return;
      }
      const user = await getUserByUid(companyIdOfUser(authUser));
      if (!user) {
        res.status(404).json({error: 'Company not found'});
        return;
      }
      if (user.companyDrive) {
        try {
          await revokeToken(decryptSecret(user.companyDrive.refreshTokenEnc, SESSION_SECRET));
        } catch {
          // ignore
        }
        delete user.companyDrive;
        user.updatedAt = new Date().toISOString();
        await saveUserRecord(user);
      }
      driveTokenCache.delete(user.uid);
      clearFolderCache();
      res.json({success: true});
    },
  );

  // Where should this campaign's evidence go: company Drive or a pasted link?
  app.get(
    '/api/campaign/:id/evidence-target',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const record = await getCampaignRecord(String(req.params.id || ''));
      const uid = req.authUser!.uid;
      if (
        !record ||
        (!canManageCampaign(record, req.authUser!) &&
          !record.testers.some((t) => t.userId === uid))
      ) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      const owner = getOAuthConfig()
        ? await getUserByUid(campaignCompanyId(record))
        : null;
      res.json({mode: owner?.companyDrive ? 'company' : 'link'});
    },
  );

  // Tester: get a one-time URL to upload one evidence file to the company Drive.
  app.post(
    '/api/evidence/upload-session',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as {
          campaignId?: string;
          fileName?: string;
          mimeType?: string;
          size?: number;
          date?: string;
        };
        const record = await getCampaignRecord(String(body.campaignId || ''));
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester || authUser.accountRole === 'admin') {
          res.status(403).json({error: 'Join this campaign as a tester first'});
          return;
        }
        if (isAwaitingStart(record)) {
          res.status(403).json({error: 'Waiting for the admin to start the campaign'});
          return;
        }
        if (record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(403).json({error: 'Campaign is locked'});
          return;
        }
        const mimeType = String(body.mimeType || '')
          .toLowerCase()
          .split(';')[0]
          .trim();
        if (!/^(image|video)\/[a-z0-9.+-]+$/.test(mimeType) && mimeType !== 'application/pdf') {
          res.status(400).json({error: 'Upload an image, video or PDF'});
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({error: 'Files must be under 250 MB'});
          return;
        }
        const today = getLocalDateString();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ''))
          ? String(body.date)
          : today;

        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({error: 'Company Drive is not connected'});
          return;
        }
        const fileName = String(body.fileName || 'evidence');
        const extMatch = /\.[A-Za-z0-9]{1,8}$/.exec(fileName);
        const ext = extMatch ? extMatch[0].toLowerCase() : '';
        const parentId = await ensureDayFolder(
          drive.client,
          record,
          // same key as filing (log.testerId is the campaign tester id)
          {uid: tester.id, name: tester.name || authUser.name},
          date,
        );
        const origin = publicOrigin(req);
        const uploadUrl = await drive.client.createUploadSession({
          name: `Pending · ${tester.name} · ${date}${ext}`,
          mimeType,
          size,
          parentId,
          appProperties: {
            tpCampaign: record.id,
            tpUploader: authUser.uid,
            ...(ext ? {tpExt: ext} : {}),
          },
          origin,
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto.createHash('sha256').update(uploadUrl).digest('base64url'),
            exp: Date.now() + 60 * 60 * 1000,
          },
          SESSION_SECRET,
        );
        res.json({uploadUrl, ticket});
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({error: err.message});
          return;
        }
        console.error('POST /api/evidence/upload-session error:', err);
        res.status(502).json({error: 'Could not start the upload. Try again.'});
      }
    },
  );

  // Fallback for small files when the browser can't upload to Google directly.
  app.post(
    '/api/evidence/upload-proxy',
    express.raw({type: 'application/octet-stream', limit: '4mb'}),
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uploadUrl = String(req.headers['x-upload-url'] || '');
      const ticket = verifyPayload<{uid: string; h: string; exp: number}>(
        String(req.headers['x-upload-ticket'] || ''),
        SESSION_SECRET,
      );
      const hash = crypto.createHash('sha256').update(uploadUrl).digest('base64url');
      if (
        !ticket ||
        ticket.uid !== req.authUser!.uid ||
        ticket.h !== hash ||
        !isGoogleUploadSessionUrl(uploadUrl) ||
        !Buffer.isBuffer(req.body)
      ) {
        res.status(400).json({error: 'Upload link expired. Pick the file again.'});
        return;
      }
      try {
        const upstream = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': String(req.headers['x-file-type'] || 'application/octet-stream'),
          },
          body: new Uint8Array(req.body),
        });
        const data = (await upstream.json().catch(() => ({}))) as {id?: string};
        if (!upstream.ok || !data.id) {
          res.status(502).json({error: 'Upload failed. Try again.'});
          return;
        }
        res.json({id: data.id});
      } catch (err) {
        console.error('POST /api/evidence/upload-proxy error:', err);
        res.status(502).json({error: 'Upload failed. Try again.'});
      }
    },
  );

  // Workpool: a member gets a one-time URL to upload one proof file for their
  // log into the company Drive (TestPool / Workpool / <board> / <person>).
  // Same direct-to-Google flow and proxy fallback as QA evidence.
  app.post(
    '/api/work/upload-session',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as {boardId?: string; fileName?: string; mimeType?: string; size?: number};
        const board = await (await getWorkStorage(FIREBASE_PROJECT_ID)).getSprint(String(body.boardId || ''));
        if (!board || !board.memberIds.includes(authUser.uid)) {
          res.status(404).json({error: 'Board not found'});
          return;
        }
        if (board.archived) {
          res.status(400).json({error: 'This board is closed'});
          return;
        }
        const fileName = String(body.fileName || 'file').slice(0, 200);
        const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(fileName)?.[0] || '').toLowerCase();
        const mimeType = String(body.mimeType || 'application/octet-stream').toLowerCase();
        if (
          /\.(exe|bat|cmd|sh|php|js|jar|dmg|apk|scr|msi|com)$/.test(ext) ||
          mimeType.includes('x-msdownload') ||
          mimeType.includes('x-executable')
        ) {
          res.status(400).json({error: 'That file type cannot be uploaded'});
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({error: 'Files must be under 250 MB'});
          return;
        }
        const drive = await companyDriveFor(board.companyId);
        if (!drive) {
          res.status(409).json({
            error: 'Files need the company Google Drive, which isn’t connected yet. Add a link instead, or ask your admin to connect Drive.',
          });
          return;
        }
        // Workpool has its own top-level folder (Workpool / board / person), next to TestPool's.
        const poolId = await drive.client.ensureFolder(`wp:root:${board.companyId}`, 'Workpool', null);
        const boardFolder = await drive.client.ensureFolder(`wp:board:${board.id}`, board.name, poolId);
        const parentId = await drive.client.ensureFolder(
          `wp:member:${board.id}:${authUser.uid}`,
          authUser.name || 'Member',
          boardFolder,
        );
        const uploadUrl = await drive.client.createUploadSession({
          name: fileName,
          mimeType,
          size,
          parentId,
          appProperties: {tpWorkBoard: board.id, tpUploader: authUser.uid},
          origin: publicOrigin(req),
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto.createHash('sha256').update(uploadUrl).digest('base64url'),
            exp: Date.now() + 60 * 60 * 1000,
          },
          SESSION_SECRET,
        );
        res.json({uploadUrl, ticket});
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({error: err.message});
          return;
        }
        console.error('POST /api/work/upload-session error:', err);
        res.status(500).json({error: 'Could not start the upload'});
      }
    },
  );

  // Tester: "I already did this assigned case — it's my earlier log". The link
  // waits for the admin; once approved the case counts as done on that log's day.
  app.post(
    '/api/campaign/:id/case-claim',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const record = await getCampaignRecord(String(req.params.id || ''));
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester) {
          res.status(403).json({error: 'Only testers in this campaign can do that'});
          return;
        }
        const body = (req.body || {}) as {taskId?: string; logId?: string};
        const tasks = record.assignments?.[tester.id]?.tasks ?? [];
        const task = tasks.find((t) => t.id === String(body.taskId || ''));
        if (!task) {
          res.status(404).json({error: 'That case isn’t assigned to you'});
          return;
        }
        if (task.logId) {
          res.status(409).json({error: 'This case is already done'});
          return;
        }
        const log = record.logs.find((l) => l.id === String(body.logId || '') && l.testerId === tester.id);
        if (!log) {
          res.status(404).json({error: 'Pick one of your own logs'});
          return;
        }
        const linkedElsewhere =
          (log.assignmentTaskId && log.assignmentTaskId !== task.id) ||
          tasks.some((t) => t.id !== task.id && (t.logId === log.id || (t.claim?.status === 'pending' && t.claim.logId === log.id)));
        if (linkedElsewhere) {
          res.status(409).json({error: 'That log is already linked to another case'});
          return;
        }
        task.claim = {logId: log.id, at: new Date().toISOString(), status: 'pending'};
        record.notifications = appendNotification(record.notifications, {
          type: 'case_claim',
          actorName: tester.name,
          testCaseId: log.testCaseId,
          message: `${tester.name} says ${task.caseId || task.title} was already done in ${log.testCaseId}. Confirm it on the QAT Sheet.`,
        });
        await saveCampaignRecord(record);
        res.json({campaign: sanitizeCampaign(record, authUser)});
      } catch (err) {
        console.error('POST /api/campaign/:id/case-claim error:', err);
        res.status(500).json({error: 'Could not send the request'});
      }
    },
  );

  // Tester: confirm an assigned case (receipt). Logging the case confirms it too.
  app.post(
    '/api/campaign/:id/case-confirm',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const record = await getCampaignRecord(String(req.params.id || ''));
        if (!record) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester) {
          res.status(403).json({error: 'Only testers in this campaign can do that'});
          return;
        }
        const body = (req.body || {}) as {taskId?: string};
        const task = (record.assignments?.[tester.id]?.tasks ?? []).find((t) => t.id === String(body.taskId || ''));
        if (!task) {
          res.status(404).json({error: 'That case isn’t assigned to you'});
          return;
        }
        if (task.logId) {
          res.status(409).json({error: 'This case is already logged'});
          return;
        }
        if (!task.confirmedAt) {
          task.confirmedAt = new Date().toISOString();
          await saveCampaignRecord(record);
        }
        res.json({campaign: sanitizeCampaign(record, authUser)});
      } catch (err) {
        console.error('POST /api/campaign/:id/case-confirm error:', err);
        res.status(500).json({error: 'Could not confirm the case'});
      }
    },
  );

  // Admin: get a one-time URL to upload one file for a tester's assigned tasks.
  // The ticket works with the evidence proxy fallback too, so both upload paths
  // behave the same as evidence uploads.
  app.post(
    '/api/assignment/upload-session',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const body = (req.body || {}) as {
          campaignId?: string;
          testerId?: string;
          fileName?: string;
          mimeType?: string;
          size?: number;
        };
        const record = await getCampaignRecord(String(body.campaignId || ''));
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({error: 'Campaign not found'});
          return;
        }
        const testerIdRaw = String(body.testerId || '');
        const tester = testerIdRaw
          ? record.testers.find((t) => t.id === testerIdRaw)
          : null;
        if (testerIdRaw && !tester) {
          res.status(404).json({error: 'Tester not found'});
          return;
        }
        const fileName = String(body.fileName || 'file');
        const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(fileName)?.[0] || '').toLowerCase();
        if (/\.(exe|bat|cmd|sh|php|js|jar|dmg|apk|scr|msi|com)$/.test(ext)) {
          res.status(400).json({error: 'That file type cannot be uploaded'});
          return;
        }
        const mimeType = String(body.mimeType || 'application/octet-stream').toLowerCase();
        if (mimeType.includes('x-msdownload') || mimeType.includes('x-executable')) {
          res.status(400).json({error: 'That file type cannot be uploaded'});
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({error: 'Files must be under 250 MB'});
          return;
        }
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({
            error: 'Connect the company Google Drive (in Settings) to attach files.',
          });
          return;
        }
        const parentId = tester
          ? await ensureAssignmentFolder(drive.client, record, {
              uid: tester.id,
              name: tester.name || 'Tester',
            })
          : await ensureSharedInfoFolder(drive.client, record);
        const uploadUrl = await drive.client.createUploadSession({
          name: fileName,
          mimeType,
          size,
          parentId,
          appProperties: {
            tpCampaign: record.id,
            ...(tester
              ? {tpAssignment: tester.id}
              : {tpSharedInfo: record.id}),
            tpUploader: authUser.uid,
          },
          origin: publicOrigin(req),
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto.createHash('sha256').update(uploadUrl).digest('base64url'),
            exp: Date.now() + 60 * 60 * 1000,
          },
          SESSION_SECRET,
        );
        res.json({uploadUrl, ticket});
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({error: err.message});
          return;
        }
        console.error('POST /api/assignment/upload-session error:', err);
        res.status(502).json({error: 'Could not start the upload. Try again.'});
      }
    },
  );

  // Admin: set one tester's private assignment (note + test cases).
  app.post(
    '/api/campaign/:id/assignments/:testerId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      const record = await getCampaignRecord(String(req.params.id || ''));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      if (refuseIfArchived(record, res)) return;
      const testerId = String(req.params.testerId || '');
      if (!record.testers.some((t) => t.id === testerId)) {
        res.status(404).json({error: 'Tester not found'});
        return;
      }
      const body = (req.body || {}) as {note?: unknown; tasks?: unknown};
      const previous = record.assignments?.[testerId];
      const previousFileIds = new Set((previous?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id)));
      const fileWarnings: string[] = [];
      const sanitizeFiles = (rawFiles: unknown) => {
        if (rawFiles !== undefined && !Array.isArray(rawFiles)) {
          fileWarnings.push('An attachment list was not recognised and was skipped.');
          return undefined;
        }
        if (!Array.isArray(rawFiles)) return undefined;
        const files = rawFiles
          .slice(0, 10)
          .map((raw) => {
            const f = (raw || {}) as {
              id?: unknown;
              name?: unknown;
              mimeType?: unknown;
              size?: unknown;
            };
            const id = String(f.id || '').trim();
            if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) {
              fileWarnings.push(
                `Skipped an attachment${f.name ? ` ("${String(f.name).slice(0, 60)}")` : ''} — its upload reference was invalid. Attach it again.`,
              );
              return null;
            }
            const size = Number(f.size);
            return {
              id,
              name: String(f.name || '').trim().slice(0, 200) || 'file',
              mimeType: String(f.mimeType || 'application/octet-stream').slice(0, 100),
              ...(Number.isFinite(size) && size > 0 && size <= MAX_EVIDENCE_BYTES
                ? {size: Math.round(size)}
                : {}),
            };
          })
          .filter((f): f is NonNullable<typeof f> => Boolean(f));
        return files.length ? files : undefined;
      };
      const tasks = (Array.isArray(body.tasks) ? body.tasks : [])
        .slice(0, 50)
        .map((raw) => {
          const t = (raw || {}) as {
            id?: unknown;
            title?: unknown;
            details?: unknown;
            files?: unknown;
          };
          const title = String(t.title || '').trim().slice(0, 120);
          if (!title) return null;
          const id = /^[a-zA-Z0-9_-]{3,40}$/.test(String(t.id || ''))
            ? String(t.id)
            : generateId('task');
          const done = previous?.tasks.find((p) => p.id === id);
          const details = String(t.details || '').trim().slice(0, 600);
          const files = sanitizeFiles(t.files);
          return {
            id,
            title,
            ...(details ? {details} : {}),
            ...(files ? {files} : {}),
            ...(done?.logId ? {logId: done.logId, testCaseId: done.testCaseId} : {}),
            // QAT: keep when it was assigned and any imported case fields.
            assignedOn: done?.assignedOn || getLocalDateString(),
            ...(done?.source ? {source: done.source} : {}),
            ...(done?.caseId ? {caseId: done.caseId} : {}),
            ...(done?.sourceCaseId ? {sourceCaseId: done.sourceCaseId} : {}),
            ...(done?.confirmedAt ? {confirmedAt: done.confirmedAt} : {}),
            ...(done?.module ? {module: done.module} : {}),
            ...(done?.steps ? {steps: done.steps} : {}),
            ...(done?.expected ? {expected: done.expected} : {}),
            ...(done?.prerequisite ? {prerequisite: done.prerequisite} : {}),
            ...(done?.inputs ? {inputs: done.inputs} : {}),
            ...(done?.postCondition ? {postCondition: done.postCondition} : {}),
            ...(done?.dependencies ? {dependencies: done.dependencies} : {}),
            // Keep where it came from and any "already done" request.
            ...(done?.importId ? {importId: done.importId} : {}),
            ...(done?.quote ? {quote: done.quote} : {}),
            ...(done?.claim && !done.logId ? {claim: done.claim} : {}),
          };
        })
        .filter((t): t is NonNullable<typeof t> => Boolean(t));
      const note = typeof body.note === 'string' ? body.note.slice(0, 2000) : '';
      const next = {...(record.assignments || {})};
      if (!note.trim() && tasks.length === 0) {
        delete next[testerId];
      } else {
        next[testerId] = {note, tasks, updatedAt: new Date().toISOString()};
      }
      record.assignments = next;
      await saveCampaignRecord(record);
      // Files removed from tasks go to the Drive trash (unless still used elsewhere).
      const stillUsed = new Set(allDriveFileIds(record));
      const removedFileIds = [...previousFileIds].filter((id) => !stillUsed.has(id));
      if (removedFileIds.length) await trashDriveFiles(record, removedFileIds);
      // Share attached files so their tester can actually open them:
      // read-only to the tester's email AND anyone-with-the-link (the link is
      // only ever shown inside that tester's own assignment). Retried on
      // every save; a file warns only if neither share succeeded.
      const warnings: string[] = [...fileWarnings];
      const assignedTester = record.testers.find((t) => t.id === testerId);
      const allFiles = tasks.flatMap((t) => t.files || []);
      if (allFiles.length > 0) {
        try {
          const drive = await companyDriveFor(campaignCompanyId(record));
          if (!drive) {
            warnings.push(
              `${allFiles.length} attached file(s) were saved but not shared — the company Drive is not connected.`,
            );
          } else {
            for (const f of allFiles) {
              let shared = false;
              if (assignedTester?.email) {
                try {
                  await drive.client.shareReader(f.id, assignedTester.email);
                  shared = true;
                } catch (err) {
                  const m = err instanceof Error ? err.message : String(err);
                  if (/already/i.test(m)) shared = true;
                }
              }
              try {
                await drive.client.shareAnyoneReader(f.id);
                shared = true;
              } catch (err) {
                const m = err instanceof Error ? err.message : String(err);
                if (/already/i.test(m)) shared = true;
                else console.error('Link-sharing assignment file failed:', err);
              }
              if (!shared) {
                warnings.push(
                  `Could not share "${f.name}" — the tester may not be able to open it. Try saving again.`,
                );
              }
            }
          }
        } catch (err) {
          console.error('Sharing assignment files failed:', err);
          warnings.push('Attached files were saved but sharing failed. Try saving again.');
        }
      }
      res.json({
        campaign: sanitizeCampaign(record, authUser),
        ...(warnings.length > 0 ? {warnings} : {}),
      });
    },
  );

  // Admin: start a manual-start campaign now. Day 1 becomes today and the
  // campaign keeps its planned length.
  app.post(
    '/api/campaign/:id/start',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      const record = await getCampaignRecord(String(req.params.id || ''));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      if (refuseIfArchived(record, res)) return;
      if (!isAwaitingStart(record)) {
        res.status(409).json({error: 'Campaign has already started'});
        return;
      }
      const days = Math.max(1, getCampaignTotalDays(record.startDate, record.endDate));
      const today = getLocalDateString();
      record.startDate = today;
      record.endDate = addDaysToDateStr(today, days - 1);
      record.startedAt = new Date().toISOString();
      record.notifications = appendNotification(record.notifications, {
        type: 'version_updated',
        actorName: authUser.name,
        message: `${authUser.name} started the campaign: ${days} day${days === 1 ? '' : 's'}, ${record.startDate} to ${record.endDate}`,
      });
      await saveCampaignRecord(record);
      void pushLatestNotification(record, authUser.uid);
      res.json({campaign: sanitizeCampaign(record, authUser)});
    },
  );

  // Admin: pause / resume the clock, or restart the campaign from today.
  app.post(
    '/api/campaign/:id/timer',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      const record = await getCampaignRecord(String(req.params.id || ''));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      if (refuseIfArchived(record, res)) return;
      const body = (req.body || {}) as {action?: string; confirm?: string};
      const today = getLocalDateString();
      let message = '';
      if (body.action === 'pause') {
        if (record.pausedAt) {
          res.status(409).json({error: 'Already paused'});
          return;
        }
        if (isAwaitingStart(record) || record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(409).json({error: 'Only a running campaign can be paused'});
          return;
        }
        record.pausedAt = new Date().toISOString();
        message = `${authUser.name} paused the campaign. Logging is closed until it resumes.`;
      } else if (body.action === 'resume') {
        if (!record.pausedAt) {
          res.status(409).json({error: 'The campaign is not paused'});
          return;
        }
        // Whole days strictly between the pause day and today were lost:
        // push the end date out by that many and keep them log-free.
        const pauseDay = getLocalDateString(new Date(record.pausedAt));
        const lost: string[] = [];
        for (let d = addDaysToDateStr(pauseDay, 1); d < today && lost.length < 366; d = addDaysToDateStr(d, 1)) {
          if (d >= record.startDate) lost.push(d);
        }
        record.pausedDates = [...new Set([...(record.pausedDates ?? []), ...lost])].sort();
        if (lost.length > 0) record.endDate = addDaysToDateStr(record.endDate, lost.length);
        // Paused past the old end: give back at least today.
        if (record.endDate < today) record.endDate = today;
        delete record.pausedAt;
        message =
          lost.length > 0
            ? `${authUser.name} resumed the campaign. ${lost.length} paused day${lost.length === 1 ? '' : 's'} added: it now ends ${record.endDate}.`
            : `${authUser.name} resumed the campaign.`;
      } else if (body.action === 'restart') {
        if (String(body.confirm || '') !== 'RESTART') {
          res.status(400).json({error: 'Type RESTART to confirm'});
          return;
        }
        const days = Math.max(1, getActiveDays(record));
        record.startDate = today;
        record.endDate = addDaysToDateStr(today, days - 1);
        record.startedAt = new Date().toISOString();
        delete record.pausedAt;
        record.pausedDates = [];
        record.isLocked = false;
        record.logs = [];
        record.manualOverrides = {};
        record.testers = record.testers.map((t) => ({...t, streak: 0, badges: []}));
        message = `${authUser.name} restarted the campaign: ${days} day${days === 1 ? '' : 's'}, ${record.startDate} to ${record.endDate}. All logs were cleared.`;
      } else {
        res.status(400).json({error: 'Unknown action'});
        return;
      }
      record.notifications = appendNotification(record.notifications, {
        type: 'pool_updated',
        actorName: authUser.name,
        message,
      });
      await saveCampaignRecord(record);
      void pushLatestNotification(record, authUser.uid);
      res.json({campaign: sanitizeCampaign(record, authUser)});
    },
  );

  // Test studio: can the campaign's app be shown inside TestPool?
  const embedCache = new Map<string, {at: number; result: EmbedCheck}>();
  app.get(
    '/api/campaign/:id/embed-check',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const authUser = req.authUser!;
      const record = await getCampaignRecord(String(req.params.id || ''));
      const isMember =
        record &&
        (canManageCampaign(record, authUser) || record.testers.some((t) => t.userId === authUser.uid));
      if (!record || !isMember) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      const url = record.appUrl ? normalizeAppUrl(record.appUrl) : null;
      if (!url) {
        res.json({embeddable: 'no', reason: 'no_app', url: ''});
        return;
      }
      const hit = embedCache.get(url);
      if (hit && Date.now() - hit.at < 10 * 60 * 1000) {
        res.json(hit.result);
        return;
      }
      const origin = `${req.protocol}://${req.get('host')}`;
      const result = await checkEmbeddable(url, process.env.PUBLIC_ORIGIN || origin);
      embedCache.set(url, {at: Date.now(), result});
      res.json(result);
    },
  );

  // Admin: preview a link while typing it (campaign form).
  app.post(
    '/api/link-preview',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (req.authUser!.accountRole !== 'admin') {
        res.status(403).json({error: 'Admins only'});
        return;
      }
      const url = normalizeAppUrl(String((req.body as {url?: string})?.url || ''));
      if (!url) {
        res.status(400).json({error: 'Enter a web address'});
        return;
      }
      res.json({preview: await fetchLinkPreview(url)});
    },
  );

  // Admin: re-fetch a campaign's app preview (site changed its image, etc.).
  app.post(
    '/api/campaign/:id/app-preview',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const record = await getCampaignRecord(String(req.params.id || ''));
      if (!record || !canManageCampaign(record, req.authUser!)) {
        res.status(404).json({error: 'Campaign not found'});
        return;
      }
      if (!record.appUrl) {
        res.status(400).json({error: 'No app link set'});
        return;
      }
      record.appPreview = await fetchLinkPreview(record.appUrl);
      await saveCampaignRecord(record);
      res.json({campaign: sanitizeCampaign(record, req.authUser!)});
    },
  );

  // Is a Drive evidence link viewable by the admin (i.e. not private)?
  app.post(
    '/api/drive/check',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const url = String((req.body as {url?: string})?.url || '').trim();
      if (!isValidGoogleDriveUrl(url)) {
        res.status(400).json({error: 'Not a Google Drive link'});
        return;
      }
      res.json({visibility: await checkDriveVisibility(url)});
    },
  );

  // Invite links get their own preview (WhatsApp, Slack, X read these tags;
  // they don't run JavaScript). Only public invite details are used.
  app.get(['/join/:code', '/j/:code'], async (req: Request, res: Response, next: NextFunction) => {
    if (!IS_PRODUCTION) return next(); // dev: Vite serves the page
    const html = await loadIndexHtml(req);
    if (!html) return next();
    const origin = publicOrigin(req);
    const code = String(req.params.code || '').trim();
    let title = "You're invited to a TestPool campaign";
    let description = 'Join your team on TestPool: log tests, earn points and split the pool fairly.';
    try {
      const record = code ? await findCampaignByCodeOrId(code) : null;
      if (record) ({title, description} = inviteSummary(record));
    } catch (err) {
      console.error('Invite preview lookup failed:', err);
    }
    res
      .status(200)
      .set('Content-Type', 'text/html; charset=utf-8')
      .set('Cache-Control', 'public, max-age=0, s-maxage=300')
      .send(
        withPreviewMeta(html, {
          title,
          description,
          image: `${origin}/og-invite.png`,
          imageAlt: "TestPool: you're invited to test with your team",
          url: `${origin}${req.path}`,
        }),
      );
  });

  // ---------- WORKPOOL (points for work done; see server/workRoutes.ts) ----------
  registerWorkRoutes(app, {
    projectId: FIREBASE_PROJECT_ID,
    requireAuth,
    getUser: getUserByUid,
    saveUser: saveUserRecord,
    companyIdOfUser,
    companyMembers: companyMemberAccounts,
    syncSheet: syncWorkpoolSheet,
    trashFiles: async (companyId, fileIds) => {
      const drive = await companyDriveFor(companyId);
      if (!drive) return;
      for (const id of [...new Set(fileIds.filter(Boolean))]) {
        try {
          await drive.client.trashFile(id);
        } catch {
          // best effort per file
        }
      }
    },
  });

  // Workpool: older links move to their current address, keeping the query.
  const moveTo = (to: (req: Request) => string) => (req: Request, res: Response) => {
    const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    res.redirect(301, `${to(req)}${q}`);
  };
  app.get('/teamwork', moveTo(() => '/workpool'));
  app.get('/teamwork/signin', moveTo(() => '/workpool/signin'));
  app.get('/work', moveTo(() => '/workpool/boards'));
  app.get('/work/:id', moveTo((req) => `/workpool/boards/${encodeURIComponent(String(req.params.id))}`));
  app.get('/w/:code', moveTo((req) => `/workpool/join/${encodeURIComponent(String(req.params.code))}`));

  const sendWorkpoolPreview = async (
    req: Request,
    res: Response,
    next: NextFunction,
    meta: {title: string; description: string; imageAlt: string},
  ) => {
    const html = await loadIndexHtml(req);
    if (!html) return next();
    const origin = publicOrigin(req);
    res
      .status(200)
      .set('Content-Type', 'text/html; charset=utf-8')
      .set('Cache-Control', 'public, max-age=0, s-maxage=300')
      .send(withPreviewMeta(html, {...meta, image: `${origin}/og-workpool.png`, url: `${origin}${req.path}`}));
  };

  // Workpool's own page gets its own link preview.
  app.get('/workpool', async (req: Request, res: Response, next: NextFunction) => {
    if (!IS_PRODUCTION) return next(); // dev: Vite serves the page
    await sendWorkpoolPreview(req, res, next, {
      title: 'Workpool — earn points for work done',
      description: 'Earn points for work done. Log what you finished, get it approved, and watch your points add up each month.',
      imageAlt: 'Workpool: daily task boards with points',
    });
  });

  // Workpool board invites (/workpool/join/<code>) get their own preview card.
  app.get('/workpool/join/:code', async (req: Request, res: Response, next: NextFunction) => {
    if (!IS_PRODUCTION) return next(); // dev: Vite serves the page
    let title = "You're invited to a Workpool board";
    let description = 'Earn points for the work you do: log it, get it approved, climb the board with your team.';
    try {
      const code = String(req.params.code || '').trim();
      const board = code ? await (await getWorkStorage(FIREBASE_PROJECT_ID)).findSprintByInvite(code) : null;
      if (board && !board.archived) {
        const company = board.companyName ? ` at ${board.companyName}` : '';
        title = `Join ${board.name} on Workpool`;
        description =
          board.cadence === 'ongoing'
            ? `${board.ownerName} invited you${company}. Log your tasks every day and earn points; totals are counted every ${board.period === 'week' ? 'week' : 'month'}.`
            : `${board.ownerName} invited you${company}. Log your tasks from ${board.startDate} to ${board.endDate} and earn points.`;
      }
    } catch (err) {
      console.error('Workpool invite preview lookup failed:', err);
    }
    await sendWorkpoolPreview(req, res, next, {title, description, imageAlt: "Workpool: you're invited"});
  });

  // Unknown API routes get a JSON 404 rather than falling through to the SPA.
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({error: 'Not found'});
  });

  return app;
}

/** Long-running server: API plus the Vite dev server or the built frontend. */
async function startServer(): Promise<void> {
  const app = createApiApp();
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    // extensions: /privacy serves privacy.html (Vercel does this via cleanUrls)
    app.use(express.static(distDir, {extensions: ['html']}));
    app.get('*', (req: Request, res: Response) => {
      // A missing script/style/file must 404, not return index.html: serving
      // HTML where JavaScript is expected breaks module loads outright.
      if (req.path.startsWith('/assets/') || /\.[A-Za-z0-9]{1,10}$/.test(req.path)) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TestPool server listening on http://localhost:${PORT}`);
  });
}

// On Vercel the app is imported by the api/ function instead of listening.
if (!IS_VERCEL) {
  void startServer();
}

export default IS_VERCEL ? createApiApp() : undefined;
