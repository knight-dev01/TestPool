export type CurrencySymbol = '₦' | '$' | '£' | '€';

export type LeagueName = 'Bronze' | 'Silver' | 'Gold' | 'Diamond';

export type AccountRole = 'admin' | 'user';

export type TesterRole = 'admin' | 'tester';

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  accountRole: AccountRole;
  provider: 'google' | 'password';
  /** Picks the generated avatar; unset = based on the account id. */
  avatarSeed?: string;
  companyName?: string;
  companyOwnerId?: string;
  createdByAdminId?: string;
  createdAt: string;
  /** Set by the server from SUPER_ADMIN_EMAILS; never trusted from the client. */
  isSuperAdmin?: boolean;
  /** Company-wide: admins hide every money amount for everyone in the company. */
  hideMoney?: boolean;
  /** Admins: WhatsApp number (international, e.g. +2348031234567) the team can follow up on. */
  whatsapp?: string;
}

/** An admin the team can reach on WhatsApp. */
export interface CompanyLine {
  /** International format with +, e.g. +2348031234567. */
  number: string;
  /** Who answers it, e.g. "Ada (MD)", "Daily reports", "IT support". */
  label: string;
}

export interface CompanyContact {
  /** Account uid, or 'company' for the company line. */
  uid: string;
  name: string;
  /** The company's shared line (e.g. the boss or an HR desk), set by any admin. */
  isCompany?: boolean;
  /** International format with +, e.g. +2348031234567. */
  whatsapp: string;
  /** The company's primary admin (the owner/boss). */
  isOwner: boolean;
}

export type TestPriority = 'High' | 'Medium' | 'Low';

export type TestResult = 'Pass' | 'Fail';

export type TestSeverity =
  | 'Minor'
  | 'Major'
  | 'Critical'
  | 'None'
  | 'Improvement';

export type SharingMode = 'auto' | 'manual_percent' | 'manual_amount';

export interface ManualPayoutOverride {
  testerId: string;
  manualXp?: number;
  sharePercent?: number;
  participationAmount?: number;
  performanceAmount?: number;
  finalPayout?: number;
}

export type BadgeId =
  | 'first-bug'
  | 'critical-hunter'
  | '7-day-warrior'
  | 'duplicate-slayer'
  | 'improvement-star';

export interface PointsConfig {
  minorFull: number;
  minorDup: number;
  majorFull: number;
  majorDup: number;
  criticalFull: number;
  criticalDup: number;
  improvementFull: number;
  improvementDup: number;
  pass: number;
}

export interface VisibleFieldsConfig {
  scenarioId: boolean;
  /** Legacy: Test Priority was removed (v1.46.0); ignored. */
  priority?: boolean;
  prerequisite: boolean;
  steps: boolean;
  inputs: boolean;
  expectedOutput: boolean;
  actualOutput: boolean;
  device: boolean;
  screenshot: boolean;
  comments: boolean;
  moduleName?: boolean;
  releaseVersion?: boolean;
  designedMeta?: boolean;
  dependencies?: boolean;
  testTitle?: boolean;
  postCondition?: boolean;
}

export type CustomFieldType = 'text' | 'number' | 'select' | 'url';

export interface CustomFieldDefinition {
  id: string;
  label: string;
  type: CustomFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface CampaignVersionEntry {
  version: number;
  updatedAt: string;
  updatedBy: string;
  summary: string;
}

export type LogReviewStatus = 'pending' | 'approved' | 'rejected' | 'changes';

export interface CampaignNotification {
  id: string;
  type:
    | 'evidence_added'
    | 'version_updated'
    | 'duplicate_flagged'
    | 'admin_comment'
    | 'tester_reply'
    | 'log_reviewed'
    | 'case_claim'
    | 'pool_updated';
  actorName: string;
  message: string;
  driveUrl?: string;
  testCaseId?: string;
  createdAt: string;
}

export interface LevelDefinition {
  name: string;
  minXp: number;
  badge: string;
}

export interface Tester {
  id: string;
  userId?: string;
  /** Copied from the account so everyone sees the same avatar. */
  avatarSeed?: string;
  email?: string;
  name: string;
  role: TesterRole;
  league: LeagueName;
  badges: BadgeId[];
  streak: number;
  joinedAt: string;
}

export interface TestLog {
  /** Set by the device for logs saved offline: the server records each one once. */
  clientRef?: string;
  /** Seconds from opening the log form to submitting (automatic; reports only). */
  durationSec?: number;
  id: string;
  campaignId: string;
  testerId: string;
  testerName: string; // Test Executed by
  date: string; // YYYY-MM-DD (Test Execution date)
  dayNumber: number;
  projectName?: string;
  moduleName?: string;
  releaseVersion?: string;
  testDesignedBy?: string;
  testDesignedDate?: string;
  dependencies?: string;
  scenarioId: string;
  testCaseId: string; // Test Case#
  testTitle?: string; // Test Title
  description: string; // Test Summary
  /** Legacy: Test Priority was removed (v1.46.0). Old logs may still carry it; never shown or collected. */
  priority?: TestPriority;
  prerequisite: string; // Pre-condition
  steps: string;
  /** Assigned task this log completes, if any. */
  assignmentTaskId?: string; // Test Steps
  inputs: string; // Test Data
  expectedOutput: string; // Expected Result
  postCondition?: string; // Post-condition
  actualOutput: string; // Actual Result
  testResult: TestResult; // Status
  severity: TestSeverity;
  isDuplicate: boolean;
  screenshotUrl: string; // Google Drive evidence link (empty only for an evidence-free Pass)
  /** Set when the file was uploaded into the admin's company Drive. */
  evidenceFileId?: string;
  /** Every uploaded evidence file for this log (first mirrors evidenceFileId). */
  evidenceFiles?: {fileId: string; name: string; mimeType: string; size?: number}[];
  /** Admin accepted this improvement as substantial (counts for the rules). */
  accepted?: boolean;
  /**
   * Review state. Only approved logs count for points, days and payouts.
   * Missing = logged before reviews existed, treated as approved.
   * 'changes' = sent back to the tester with reviewNote; their reply re-opens it.
   */
  reviewStatus?: LogReviewStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Admin response/comment on this submission (shown to the tester). */
  adminComment?: string;
  adminCommentBy?: string;
  adminCommentAt?: string;
  /** Tester's reply to the admin response. */
  testerReply?: string;
  testerReplyAt?: string;
  /** Tester's description of what the evidence shows. */
  evidenceNote?: string;
  /** Uploaded file details (company Drive uploads). */
  evidenceMeta?: {name: string; mimeType: string; size?: number};
  device: string;
  comments: string;
  customValues?: Record<string, string>;
  version?: number;
  manualXp?: number | null;
  xp: number;
  createdAt: string;
  updatedAt?: string;
  /** Where the issue is in being fixed: set by the admin. */
  fixStatus?: LogFixStatus;
  /** Set when the issue is in the gap register (the list of issues being corrected). */
  gap?: {ref: string; phase?: string; register?: string; at: string; by: string};
  /** Every review, fix status and gap register change, oldest first (last 50). */
  history?: LogHistoryEntry[];
}

export type LogFixStatus = 'in_progress' | 'retest' | 'closed';

export interface LogHistoryEntry {
  at: string;
  by: string;
  what: string;
  /** Made by the admin through the assistant (after they confirmed it). */
  via?: 'assistant';
}

export const MIN_CAMPAIGN_USERS = 5;
export const MAX_CAMPAIGN_USERS = 15;

/** Preview of a link (Open Graph tags), fetched by the server. */
export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  image: string;
  favicon: string;
  siteName: string;
  fetchedAt: string;
}

/** What the admin shares with all testers: logins, links, instructions, files. */
export interface TesterInfo {
  notes: string;
  links: {label: string; url: string}[];
  /** Attachments for every tester in the campaign (company Drive). */
  files?: AssignmentFile[];
}

/** A file the admin attached to an assigned task (stored in the company Drive). */
export interface AssignmentFile {
  /** Google Drive file id. */
  id: string;
  name: string;
  mimeType: string;
  size?: number;
}

/** A test case the admin assigned to one tester. */
export interface AssignedTask {
  id: string;
  title: string;
  details?: string;
  /** Files for this task (test data, instructions, screenshots). */
  files?: AssignmentFile[];
  /** Set when the tester logs it. */
  logId?: string;
  testCaseId?: string;
  /** When the tester confirmed receipt of this assigned case (or logged it). */
  confirmedAt?: string;
  /** Day it was assigned (QAT "Additions"). Older tasks: the campaign start. */
  assignedOn?: string;
  /** 'import' when it came from an imported document. */
  source?: 'import' | 'manual';
  /** Imported case fields. */
  caseId?: string;
  /**
   * The document's original ID when `caseId` had to be qualified (the same ID
   * in another document, or repeated in one document, for a different test).
   */
  sourceCaseId?: string;
  module?: string;
  steps?: string;
  expected?: string;
  /** From the case document: they prefill the log form, and the tester can edit them. */
  prerequisite?: string;
  inputs?: string;
  postCondition?: string;
  dependencies?: string;
  /** Legacy: Priority was removed (v1.46.0); older imported cases may carry it, never shown. */
  priority?: string;
  /** The import this case came from (Campaign.importHistory). */
  importId?: string;
  /** Exact words from the source document that show the case is in it. */
  quote?: string;
  /**
   * The tester says an earlier log already covers this case (logged before
   * the case was assigned). Counts only once the admin approves the link.
   */
  claim?: {logId: string; at: string; status: 'pending' | 'rejected'; note?: string};
}

/** One import of test cases: where they came from and whether it was checked. */
export interface CaseImportRecord {
  id: string;
  at: string;
  byName: string;
  /** Source document's file name. */
  document: string;
  /** SHA-256 fingerprint of the document that was checked or read. */
  sha256?: string;
  /** How many cases the document has (as the AI or the table said). */
  totalCases: number;
  /** Cases added by this import. */
  imported: number;
  /** Cases skipped because that case (ID + title) was already in the campaign. */
  skipped: number;
  /** Cases from this same document whose wording was refreshed in place. */
  updated?: number;
  /** Every case was found in the uploaded document (or read straight from it). */
  verified: boolean;
  method: 'table' | 'json';
}

/** Private per-tester assignment: a note (e.g. their login) + tasks. */
export interface Assignment {
  note: string;
  tasks: AssignedTask[];
  updatedAt: string;
}

export interface Campaign {
  /** Bonus-pot rules (unset = not required). */
  minBugsToQualify?: number;
  minLogsPerDay?: number;
  minImprovementsToQualify?: number;
  /** If nobody meets the rules: share the bonus pot by points (default) or keep it. */
  unclaimedPot?: 'share' | 'keep';
  /**
   * 'shared': each day's dailyPot is split equally among whoever logged that
   * day (a day nobody logs goes to the bonus pot). 'fixed' (default for older
   * campaigns): dailyRate per tester per day logged, up to maxParticipation.
   */
  allowanceMode?: 'fixed' | 'shared';
  dailyPot?: number;
  /**
   * Admin hasn't decided the money yet: testers see points only, no amounts,
   * until it's turned off. Also implied when no prize pool is set.
   */
  moneyUndecided?: boolean;
  /** Require full details on every log (default on). */
  strictLogs?: boolean;
  /**
   * Pass logs must carry evidence (a Drive file or link). Unset = required,
   * as before this setting existed. When false, evidence is optional for
   * Pass cases only — Fail/Bug logs always need evidence.
   */
  requireEvidenceForPass?: boolean;
  /**
   * QAT Done (and Pass/Fail/Improvement) count a case when its log is submitted,
   * not only once approved; a log sent back for a fix drops out until it's
   * resubmitted. Unset/false = legacy (approved/finalized only).
   */
  qatDoneWhenLogged?: boolean;
  /**
   * QAT Pts Earned counts points at submission (provisional, not final; logs
   * sent back for a fix don't count until resubmitted).
   * Unset/false = approved logs only. Standings/payouts are always
   * approved-only either way.
   */
  qatPointsWhenSubmitted?: boolean;
  /** Keyed by tester id. Testers only receive their own. */
  assignments?: Record<string, Assignment>;
  /** QAT sheet: optional admin remarks / extra additions, by tester then day. */
  qatNotes?: Record<string, Record<string, {remark?: string; additions?: number}>>;
  /** QAT sheet shows Pass and Fail/Bug columns (default true). */
  qatShowPassFail?: boolean;
  /**
   * Testers may also log cases that weren't assigned (shown as their own,
   * OWN-001…). Default on; off = only assigned cases can be logged.
   */
  allowOwnCases?: boolean;
  /**
   * Logs of imported cases (AI JSON or table) are approved as soon as they're
   * sent. Default off. Own cases still wait; admins can still reject later.
   */
  autoApproveImported?: boolean;
  /** Set by the server: only assigned cases can be logged right now. */
  ownCasesBlocked?: boolean;
  /** Every test case import, newest first: the audit trail behind QAT Count. */
  importHistory?: CaseImportRecord[];
  /** Days after the end date before it is archived (read-only). 7 at least. */
  archiveAfterDays?: number;
  /** Delete this many days after archiving. Unset: never (admin deletes by hand). */
  deleteAfterArchiveDays?: number;
  /** When true the campaign waits for the admin to click Start. */
  manualStart?: boolean;
  /** Set when the admin clicks Start (dates then begin that day). */
  startedAt?: string;
  /** Set while the admin has paused the clock: no logging, no expiry. */
  pausedAt?: string;
  /** Whole days lost to pauses; the end date was moved out by these. No logs on them. */
  pausedDates?: string[];
  testerInfo?: TesterInfo;
  /** The web app / app store link testers are testing. */
  appUrl?: string;
  appPreview?: LinkPreview;
  /** Company (primary admin uid). Older campaigns fall back to ownerId. */
  companyId?: string;
  /** Set by the server: can the current viewer manage this campaign? */
  canManage?: boolean;
  id: string;
  name: string;
  companyName?: string;
  ownerId?: string;
  ownerEmail?: string;
  ownerName: string;
  minUsers: number;
  maxUsers: number;
  projectName?: string;
  moduleName?: string;
  releaseVersion?: string;
  inviteCode: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalPool: number;
  currency: CurrencySymbol;
  dailyRate: number;
  maxParticipation: number;
  streakBonus: number;
  minDaysToQualify: number;
  minCasesToQualify: number;
  roundingStep: number;
  isLocked: boolean;
  allowEarlyTesting?: boolean;
  league: LeagueName;
  pointsConfig: PointsConfig;
  visibleFields: VisibleFieldsConfig;
  customFields?: CustomFieldDefinition[];
  soundEnabled: boolean;
  hasAdminPin: boolean;
  sharingMode?: SharingMode;
  manualOverrides?: Record<string, ManualPayoutOverride>;
  googleSheetId?: string;
  googleSheetUrl?: string;
  /** When on, the server keeps the linked Google Sheet up to date. */
  sheetAutoSync?: boolean;
  /** ISO time of the last successful server-side sheet write. */
  sheetSyncedAt?: string;
  /** Last auto-sync failure, cleared on the next success. */
  sheetSyncError?: string;
  googleDriveFolderId?: string;
  googleDriveFolderUrl?: string;
  version?: number;
  versionHistory?: CampaignVersionEntry[];
  notifications?: CampaignNotification[];
  testers: Tester[];
  logs: TestLog[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignJoinPreview {
  id: string;
  name: string;
  companyName: string;
  companyOwnerId?: string;
  ownerName: string;
  inviteCode: string;
  startDate: string;
  endDate: string;
  totalPool: number;
  moneyUndecided?: boolean;
  currency: CurrencySymbol;
  dailyRate: number;
  maxParticipation: number;
  streakBonus: number;
  minDaysToQualify: number;
  minCasesToQualify: number;
  minBugsToQualify?: number;
  minLogsPerDay?: number;
  minImprovementsToQualify?: number;
  allowanceMode?: 'fixed' | 'shared';
  dailyPot?: number;
  roundingStep: number;
  pointsConfig: PointsConfig;
  sharingMode?: SharingMode;
  minUsers: number;
  maxUsers: number;
  currentUserCount: number;
  isFull: boolean;
  isOwner: boolean;
  isJoined: boolean;
  isAdminBlocked?: boolean;
  companyConflict?: boolean;
  boundCompanyName?: string;
  isLocked: boolean;
  version?: number;
  googleDriveFolderUrl?: string;
  customFields?: CustomFieldDefinition[];
  /** Pass logs need evidence (unset = required). Mirrors Campaign. */
  requireEvidenceForPass?: boolean;
}

export interface PublicInvitePreview {
  id: string;
  companyName: string;
  campaignName: string;
  ownerName: string;
  inviteCode: string;
  startDate: string;
  endDate: string;
  minUsers: number;
  maxUsers: number;
  currentUserCount: number;
  isFull: boolean;
}

export interface ServerUserRecord extends AuthUser {
  passwordHash?: string;
  passwordSalt?: string;
  /** The company's single shared Google Sheet (server-only), if created. */
  companySheetId?: string;
  companySheetUrl?: string;
  /** The company's Workpool Google Sheet (server-only), separate from TestPool's. */
  workpoolSheetId?: string;
  workpoolSheetUrl?: string;
  /** Company WhatsApp line, on the primary admin's record; any company admin can set it. */
  companyWhatsapp?: string;
  companyWhatsappLabel?: string;
  /** Labelled company lines for reporting work (up to 5); the first mirrors companyWhatsapp. */
  companyLines?: CompanyLine[];
  /** Web Push subscriptions for closed-tab notifications (server-only). */
  pushSubscriptions?: {endpoint: string; keys: {p256dh: string; auth: string}}[];
  /** Admin's connected company Drive (server-only; refresh token encrypted). */
  companyDrive?: {
    refreshTokenEnc: string;
    email: string;
    connectedAt: string;
    rootFolderId?: string;
  };
  updatedAt: string;
}

export interface ServerCampaignRecord extends Campaign {
  /** Accounts an admin removed; they can't rejoin by invite link. */
  removedUserIds?: string[];
  adminPinHash?: string;
  adminPinSalt?: string;
  /** Set when data changes; the auto-sync worker writes the sheet and clears it. */
  sheetDirtyAt?: string;
}

export interface LocalIdentity {
  campaignId: string;
  testerId: string;
  name: string;
  role: TesterRole;
}

export interface LevelProgress {
  current: LevelDefinition;
  next: LevelDefinition | null;
  progress: number;
  xpToNext: number;
  isMax: boolean;
}

export interface QualifyCheck {
  key: 'days' | 'bugs' | 'improvements';
  label: string;
  have: number;
  need: number;
  ok: boolean;
}

export interface TesterStanding {
  tester: Tester;
  rank: number;
  daysLogged: number;
  casesCount: number;
  baseXp: number;
  streakBonusApplied: number;
  streak: number;
  /** Submitted a log today (any review state except rejected), approved or still waiting. */
  loggedToday: boolean;
  needsLogToday: boolean;
  streakBroken: boolean;
  totalXp: number;
  /** Points on logs still waiting for review (not counted in totalXp yet). */
  pendingXp: number;
  pendingCount: number;
  manualSharePercent?: number;
  isManualPayout?: boolean;
  qualifiesForPerformance: boolean;
  /** Real bugs: failed, not duplicate, not an improvement. */
  bugsCount: number;
  acceptedImprovements: number;
  /** Days with at least minLogsPerDay logs. */
  fullDays: number;
  /** Each bonus-pot rule and how far along the tester is. */
  ruleChecks: QualifyCheck[];
  participationMoney: number;
  /** Daily-pot money from days already settled (before today). */
  lockedParticipation: number;
  /** Shared daily-pot slice for today; still moves until the day ends. */
  todayParticipation: number;
  performanceShare: number;
  totalEarnings: number;
  roundedPayout: number;
  effectiveLeague: LeagueName;
  badges: BadgeId[];
  levelInfo: LevelProgress;
  logs: TestLog[];
}

export interface CampaignSummary {
  /** Bonus pot nobody earned (kept by the company). */
  unclaimed: number;
  /** True when nobody qualified and the pot was shared by points instead. */
  potSharedWithoutQualifiers: boolean;
  totalDays: number;
  effectiveLocked: boolean;
  totalParticipation: number;
  performancePot: number;
  totalQualifierXp: number;
  qualifiersCount: number;
  /** Testers who logged today (0 before the first log). */
  todayLogged: number;
  /** True while today's pot can still change as more testers log. */
  todayOpen: boolean;
  standings: TesterStanding[];
}
