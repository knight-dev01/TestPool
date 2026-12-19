import {isMoneyHidden, maskAmount} from './money.ts';
import type {
  QualifyCheck,
  BadgeId,
  Campaign,
  CampaignSummary,
  CurrencySymbol,
  LeagueName,
  LevelDefinition,
  LevelProgress,
  PointsConfig,
  TestLog,
  TestResult,
  TestSeverity,
  Tester,
  TesterStanding,
} from '../types/testpool.ts';

export const LEVELS: LevelDefinition[] = [
  {name: 'Newbie', minXp: 0, badge: 'L1'},
  {name: 'Scout', minXp: 100, badge: 'L2'},
  {name: 'Hunter', minXp: 250, badge: 'L3'},
  {name: 'Guardian', minXp: 400, badge: 'L4'},
  {name: 'Champion', minXp: 600, badge: 'L5'},
];

export const LEAGUE_ORDER: LeagueName[] = [
  'Bronze',
  'Silver',
  'Gold',
  'Diamond',
];

export const LEAGUE_META: Record<
  LeagueName,
  {emoji: string; label: string; colorClass: string}
> = {
  Bronze: {
    emoji: 'BRZ',
    label: 'Bronze',
    colorClass: 'text-amber-700',
  },
  Silver: {
    emoji: 'SLV',
    label: 'Silver',
    colorClass: 'text-slate-600',
  },
  Gold: {
    emoji: 'GLD',
    label: 'Gold',
    colorClass: 'text-amber-600',
  },
  Diamond: {
    emoji: 'DMD',
    label: 'Diamond',
    colorClass: 'text-sky-700',
  },
};

export interface BadgeMeta {
  id: BadgeId;
  name: string;
  emoji: string;
  description: string;
}

export const BADGE_DEFINITIONS: BadgeMeta[] = [
  {
    id: 'first-bug',
    name: 'First Report',
    emoji: '01',
    description: 'Logged your first failed test case or defect report.',
  },
  {
    id: 'critical-hunter',
    name: 'Critical Issue',
    emoji: '02',
    description: 'Documented a Critical severity issue with proof.',
  },
  {
    id: '7-day-warrior',
    name: 'Full Sprint',
    emoji: '03',
    description: 'Logged test cases on every day of the sprint.',
  },
  {
    id: 'duplicate-slayer',
    name: 'Original Finder',
    emoji: '04',
    description: 'Logged 3+ original non-duplicate findings.',
  },
  {
    id: 'improvement-star',
    name: 'Product Note',
    emoji: '05',
    description: 'Submitted a UX or product improvement suggestion.',
  },
];

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d);
}

export function addDaysToDateStr(dateStr: string, offsetDays: number): string {
  const ms = parseDateUtc(dateStr);
  if (Number.isNaN(ms)) return dateStr;
  const next = new Date(ms + offsetDays * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCampaignTotalDays(startDate: string, endDate: string): number {
  const startMs = parseDateUtc(startDate);
  const endMs = parseDateUtc(endDate);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 1;
  }
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

export function getDayNumberForDate(startDate: string, logDate: string): number {
  const startMs = parseDateUtc(startDate);
  const logMs = parseDateUtc(logDate);
  if (Number.isNaN(startMs) || Number.isNaN(logMs)) return 1;
  const diff = Math.floor((logMs - startMs) / 86_400_000) + 1;
  return Math.max(1, diff);
}

export function calculateLogXp(
  testResult: TestResult,
  severity: TestSeverity,
  isDuplicate: boolean,
  pointsConfig: PointsConfig,
  manualXp?: number | null,
): number {
  if (typeof manualXp === 'number' && Number.isFinite(manualXp) && manualXp >= 0) {
    return Math.round(manualXp);
  }
  if (testResult === 'Pass') {
    // A repeat pass of the same case is a duplicate and earns nothing.
    return isDuplicate ? 0 : pointsConfig.pass;
  }
  switch (severity) {
    case 'Minor':
      return isDuplicate ? pointsConfig.minorDup : pointsConfig.minorFull;
    case 'Major':
      return isDuplicate ? pointsConfig.majorDup : pointsConfig.majorFull;
    case 'Critical':
      return isDuplicate ? pointsConfig.criticalDup : pointsConfig.criticalFull;
    case 'Improvement':
      return isDuplicate
        ? pointsConfig.improvementDup
        : pointsConfig.improvementFull;
    case 'None':
    default:
      return pointsConfig.pass;
  }
}

export function mround(value: number, step: number): number {
  if (!Number.isFinite(value)) return 0;
  if (!step || step <= 0) return Math.round(value);
  return Math.round(value / step) * step;
}

export function calculateLevel(totalXp: number): LevelProgress {
  let currentIndex = 0;
  for (let i = 0; i < LEVELS.length; i += 1) {
    if (totalXp >= LEVELS[i].minXp) {
      currentIndex = i;
    }
  }
  const current = LEVELS[currentIndex];
  const next =
    currentIndex < LEVELS.length - 1 ? LEVELS[currentIndex + 1] : null;
  if (!next) {
    return {
      current,
      next: null,
      progress: 1,
      xpToNext: 0,
      isMax: true,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progress = Math.min(1, Math.max(0, (totalXp - current.minXp) / span));
  return {
    current,
    next,
    progress,
    xpToNext: Math.max(0, next.minXp - totalXp),
    isMax: false,
  };
}

export function calculateBadges(
  testerLogs: TestLog[],
  daysLogged: number,
  totalDays: number,
): BadgeId[] {
  const badges: BadgeId[] = [];
  const bugLogs = testerLogs.filter((l) => l.testResult === 'Fail');
  if (bugLogs.length > 0) {
    badges.push('first-bug');
  }
  if (
    bugLogs.some((l) => l.severity === 'Critical')
  ) {
    badges.push('critical-hunter');
  }
  if (daysLogged >= Math.min(7, totalDays) && daysLogged >= totalDays) {
    badges.push('7-day-warrior');
  }
  const uniqueFindings = bugLogs.filter(
    (l) => !l.isDuplicate && l.severity !== 'None',
  );
  if (uniqueFindings.length >= 3) {
    badges.push('duplicate-slayer');
  }
  if (testerLogs.some((l) => l.severity === 'Improvement')) {
    badges.push('improvement-star');
  }
  return badges;
}

export function calculateStreakState(
  uniqueDates: string[],
  campaignStart: string,
  campaignEnd: string,
  todayStr: string,
): {
  streak: number;
  loggedToday: boolean;
  needsLogToday: boolean;
  streakBroken: boolean;
} {
  const dateSet = new Set(uniqueDates);
  const loggedToday = dateSet.has(todayStr);

  // Determine anchor day to inspect streak up to
  const inSprint = todayStr >= campaignStart && todayStr <= campaignEnd;
  const afterSprint = todayStr > campaignEnd;

  let anchor = todayStr;
  if (afterSprint) {
    anchor = campaignEnd;
  }

  const countBackwards = (startDay: string): number => {
    let count = 0;
    let cursor = startDay;
    while (dateSet.has(cursor)) {
      count += 1;
      cursor = addDaysToDateStr(cursor, -1);
    }
    return count;
  };

  if (dateSet.has(anchor)) {
    return {
      streak: countBackwards(anchor),
      loggedToday,
      needsLogToday: inSprint && !loggedToday,
      streakBroken: false,
    };
  }

  const yesterday = addDaysToDateStr(anchor, -1);
  if (dateSet.has(yesterday) && !afterSprint) {
    return {
      streak: countBackwards(yesterday),
      loggedToday,
      needsLogToday: inSprint && !loggedToday,
      streakBroken: false,
    };
  }

  // If before sprint or on day 1 with no logs yet
  if (todayStr <= campaignStart) {
    const sorted = [...dateSet].sort();
    const latest = sorted[sorted.length - 1];
    if (latest && (latest === todayStr || latest === yesterday)) {
      return {
        streak: countBackwards(latest),
        loggedToday,
        needsLogToday: !loggedToday,
        streakBroken: false,
      };
    }
    return {
      streak: 0,
      loggedToday,
      needsLogToday: todayStr === campaignStart && !loggedToday,
      streakBroken: false,
    };
  }

  return {
    streak: 0,
    loggedToday,
    needsLogToday: inSprint && !loggedToday,
    streakBroken: uniqueDates.length > 0,
  };
}

export function promoteLeague(current: LeagueName): LeagueName {
  const idx = LEAGUE_ORDER.indexOf(current);
  if (idx < 0 || idx >= LEAGUE_ORDER.length - 1) return current;
  return LEAGUE_ORDER[idx + 1];
}

/** Manual-start campaign the admin hasn't started yet. */
export function isAwaitingStart(c: {manualStart?: boolean; startedAt?: string}): boolean {
  return Boolean(c.manualStart && !c.startedAt);
}

export function isCampaignExpiredByClock(
  campaign: Campaign,
  now: Date = new Date(),
): boolean {
  if (campaign.pausedAt) return false;
  const todayStr = getLocalDateString(now);
  return todayStr > campaign.endDate;
}

/** Days testers can actually log on: the calendar run minus paused days. */
export function getActiveDays(c: {startDate: string; endDate: string; pausedDates?: string[]}): number {
  return Math.max(1, getCampaignTotalDays(c.startDate, c.endDate) - (c.pausedDates?.length ?? 0));
}

/** Only approved logs count (logs from before reviews existed have no status and count). */
/** "1h 05m", "12m 30s", "45s" for report columns. */
export function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export const MIN_ARCHIVE_DAYS = 7;

type ArchiveFields = {
  endDate: string;
  archiveAfterDays?: number;
  deleteAfterArchiveDays?: number;
  manualStart?: boolean;
  startedAt?: string;
};

/** The day a campaign becomes archived (read-only). */
export function campaignArchiveDate(c: ArchiveFields): string {
  const days = Math.max(MIN_ARCHIVE_DAYS, Math.round(c.archiveAfterDays ?? MIN_ARCHIVE_DAYS));
  return addDaysToDateStr(c.endDate, days);
}

export function isCampaignArchived(c: ArchiveFields, today: string = getLocalDateString()): boolean {
  if (isAwaitingStart(c)) return false;
  return today >= campaignArchiveDate(c);
}

/** The day an archived campaign is deleted, or null when the admin deletes it by hand. */
export function campaignDeleteDate(c: ArchiveFields): string | null {
  return c.deleteAfterArchiveDays && c.deleteAfterArchiveDays > 0
    ? addDaysToDateStr(campaignArchiveDate(c), c.deleteAfterArchiveDays)
    : null;
}

export function isLogCounted(log: Pick<TestLog, 'reviewStatus'>): boolean {
  return !log.reviewStatus || log.reviewStatus === 'approved';
}

export function calculateCampaignSummary(
  rawCampaign: Campaign,
  now: Date = new Date(),
): CampaignSummary {
  // Points, days and payouts come from approved logs only.
  const campaign: Campaign = {...rawCampaign, logs: rawCampaign.logs.filter(isLogCounted)};
  const todayStr = getLocalDateString(now);
  // "Logged today" (prompts, "haven't logged today" lists) means submitted
  // today — execution date today, or sent today — in any review state except
  // rejected. A log still waiting for review counts as logged; only points,
  // streaks and payouts wait for approval.
  const submittedToday = new Set<string>();
  for (const l of rawCampaign.logs) {
    if (l.reviewStatus === 'rejected') continue;
    const created = l.createdAt ? new Date(l.createdAt) : null;
    const createdDay =
      created && !Number.isNaN(created.getTime()) ? getLocalDateString(created) : '';
    if (l.date === todayStr || createdDay === todayStr) submittedToday.add(l.testerId);
  }
  // Points still waiting for review, per tester (shown beside approved XP;
  // never counted in it). Uses the same points maths as approved logs.
  const pendingByTester = new Map<string, {xp: number; count: number}>();
  for (const l of rawCampaign.logs) {
    if (l.reviewStatus !== 'pending') continue;
    const cur = pendingByTester.get(l.testerId) ?? {xp: 0, count: 0};
    cur.xp += calculateLogXp(l.testResult, l.severity, l.isDuplicate, campaign.pointsConfig, l.manualXp);
    cur.count += 1;
    pendingByTester.set(l.testerId, cur);
  }
  const totalDays = getActiveDays(campaign);
  const effectiveLocked =
    campaign.isLocked || isCampaignExpiredByClock(campaign, now);

  // Group logs by testerId
  const logsByTester = new Map<string, TestLog[]>();
  for (const tester of campaign.testers) {
    logsByTester.set(tester.id, []);
  }
  for (const log of campaign.logs) {
    const arr = logsByTester.get(log.testerId);
    if (arr) {
      arr.push(log);
    } else {
      logsByTester.set(log.testerId, [log]);
    }
  }

  const sharingMode = campaign.sharingMode || 'auto';
  const overrides = campaign.manualOverrides || {};

  // Shared daily pot: who logged on each day.
  const sharedAllowance = usesSharedAllowance(campaign);
  const testerIds = new Set(campaign.testers.map((t) => t.id));
  const loggersByDate = new Map<string, Set<string>>();
  for (const log of campaign.logs) {
    if (!testerIds.has(log.testerId)) continue;
    const set = loggersByDate.get(log.date) ?? new Set<string>();
    set.add(log.testerId);
    loggersByDate.set(log.date, set);
  }

  // Step 1: Compute base XP, Days Logged, Participation Money
  const prelim = campaign.testers.map((tester: Tester) => {
    const override = overrides[tester.id];
    const testerLogs = (logsByTester.get(tester.id) ?? []).map((log) => ({
      ...log,
      xp: calculateLogXp(
        log.testResult,
        log.severity,
        log.isDuplicate,
        campaign.pointsConfig,
        log.manualXp,
      ),
    }));

    const uniqueDates = Array.from(new Set(testerLogs.map((l) => l.date)));
    const daysLogged = uniqueDates.length;

    const baseXp = testerLogs.reduce((sum, l) => sum + l.xp, 0);
    const streakBonusApplied =
      daysLogged >= totalDays ? campaign.streakBonus : 0;
    const autoTotalXp = baseXp + streakBonusApplied;
    const totalXp =
      typeof override?.manualXp === 'number' &&
      Number.isFinite(override.manualXp) &&
      override.manualXp >= 0
        ? Math.round(override.manualXp)
        : autoTotalXp;

    const autoParticipation = sharedAllowance
      ? uniqueDates.reduce(
          (sum, d) => sum + (campaign.dailyPot ?? 0) / Math.max(1, loggersByDate.get(d)?.size ?? 1),
          0,
        )
      : daysLogged >= totalDays
        ? campaign.maxParticipation
        : daysLogged * campaign.dailyRate;

    // Split the daily pot into settled days and today. Past days are final;
    // today's slice moves as more teammates log, until the day ends.
    let lockedAuto = 0;
    let todayAuto = 0;
    if (sharedAllowance) {
      for (const d of uniqueDates) {
        const slice =
          (campaign.dailyPot ?? 0) /
          Math.max(1, loggersByDate.get(d)?.size ?? 1);
        if (!effectiveLocked && d >= todayStr) todayAuto += slice;
        else lockedAuto += slice;
      }
    } else {
      lockedAuto = autoParticipation;
    }

    const participationMoney =
      sharingMode === 'manual_percent'
        ? 0
        : sharingMode === 'manual_amount' &&
            typeof override?.participationAmount === 'number' &&
            Number.isFinite(override.participationAmount)
          ? Math.max(0, override.participationAmount)
          : autoParticipation;

    const lockedParticipation =
      sharingMode === 'manual_percent'
        ? 0
        : sharingMode === 'manual_amount'
          ? participationMoney
          : lockedAuto;
    const todayParticipation =
      sharingMode === 'auto' ? todayAuto : 0;

    const streakState = calculateStreakState(
      uniqueDates,
      campaign.startDate,
      campaign.endDate,
      todayStr,
    );

    // Bonus-pot rules. A "full day" has at least minLogsPerDay logs.
    const perDay = new Map<string, number>();
    for (const l of testerLogs) perDay.set(l.date, (perDay.get(l.date) ?? 0) + 1);
    const minPerDay = Math.max(1, campaign.minLogsPerDay ?? 1);
    const fullDays = [...perDay.values()].filter((n) => n >= minPerDay).length;
    const bugsCount = testerLogs.filter(
      (l) => l.testResult === 'Fail' && !l.isDuplicate && l.severity !== 'Improvement',
    ).length;
    const acceptedImprovements = testerLogs.filter(
      (l) => l.severity === 'Improvement' && l.accepted && !l.isDuplicate,
    ).length;
    const ruleChecks: QualifyCheck[] = [
      {
        key: 'days',
        label: minPerDay > 1 ? `Days with ${minPerDay}+ logs` : 'Days logged',
        have: fullDays,
        need: campaign.minDaysToQualify,
        ok: fullDays >= campaign.minDaysToQualify,
      },
    ];
    if ((campaign.minBugsToQualify ?? 0) > 0) {
      ruleChecks.push({
        key: 'bugs',
        label: 'Bugs',
        have: bugsCount,
        need: campaign.minBugsToQualify!,
        ok: bugsCount >= campaign.minBugsToQualify!,
      });
    }
    if ((campaign.minImprovementsToQualify ?? 0) > 0) {
      ruleChecks.push({
        key: 'improvements',
        label: 'Accepted ideas',
        have: acceptedImprovements,
        need: campaign.minImprovementsToQualify!,
        ok: acceptedImprovements >= campaign.minImprovementsToQualify!,
      });
    }
    const qualifiesForPerformance = ruleChecks.every((r) => r.ok);
    const levelInfo = calculateLevel(totalXp);
    const badges = calculateBadges(testerLogs, daysLogged, totalDays);

    return {
      tester,
      override,
      logs: testerLogs,
      casesCount: testerLogs.length,
      bugsCount,
      acceptedImprovements,
      fullDays,
      ruleChecks,
      daysLogged,
      streak: streakState.streak,
      loggedToday: submittedToday.has(tester.id),
      needsLogToday: streakState.needsLogToday && !submittedToday.has(tester.id),
      streakBroken: streakState.streakBroken,
      baseXp,
      streakBonusApplied,
      totalXp,
      pendingXp: pendingByTester.get(tester.id)?.xp ?? 0,
      pendingCount: pendingByTester.get(tester.id)?.count ?? 0,
      participationMoney,
      lockedParticipation,
      todayParticipation,
      qualifiesForPerformance,
      levelInfo,
      badges,
    };
  });

  // Step 2: Performance Pot & Shares
  const totalParticipation = prelim.reduce(
    (sum, item) => sum + item.participationMoney,
    0,
  );
  const performancePot = Math.max(0, campaign.totalPool - totalParticipation);
  let qualifiers = prelim.filter((p) => p.qualifiesForPerformance);
  // Nobody met the rules: share the pot by points among everyone who
  // scored, unless the admin chose to keep it.
  // Only once the campaign has ended: mid-campaign nobody can have qualified yet.
  const potSharedWithoutQualifiers =
    effectiveLocked &&
    qualifiers.length === 0 &&
    campaign.unclaimedPot !== 'keep' &&
    prelim.some((p) => p.totalXp > 0);
  if (potSharedWithoutQualifiers) qualifiers = prelim.filter((p) => p.totalXp > 0);
  const sharesPot = new Set(qualifiers.map((q) => q.tester.id));
  const totalQualifierXp = qualifiers.reduce((sum, p) => sum + p.totalXp, 0);

  // Step 3: Earnings & Rounding (Automatic vs Manual % vs Manual Amount)
  const withEarnings = prelim.map((item) => {
    const ov = item.override;
    let performanceShare = 0;
    let totalEarnings = 0;
    let roundedPayout = 0;
    let isManualPayout = false;
    let manualSharePercent: number | undefined;

    if (sharingMode === 'manual_percent') {
      const pct = Math.max(0, ov?.sharePercent ?? 0);
      manualSharePercent = pct;
      performanceShare = (campaign.totalPool * pct) / 100;
      totalEarnings = performanceShare;
      roundedPayout = mround(totalEarnings, campaign.roundingStep);
      isManualPayout = true;
    } else if (sharingMode === 'manual_amount') {
      performanceShare = Math.max(0, ov?.performanceAmount ?? 0);
      if (
        typeof ov?.finalPayout === 'number' &&
        Number.isFinite(ov.finalPayout)
      ) {
        totalEarnings = Math.max(0, ov.finalPayout);
        roundedPayout = Math.round(totalEarnings);
      } else {
        totalEarnings = item.participationMoney + performanceShare;
        roundedPayout = mround(totalEarnings, campaign.roundingStep);
      }
      isManualPayout = true;
    } else {
      performanceShare =
        !sharesPot.has(item.tester.id) || totalQualifierXp <= 0
          ? 0
          : (item.totalXp / totalQualifierXp) * performancePot;
      totalEarnings = item.participationMoney + performanceShare;
      roundedPayout = mround(totalEarnings, campaign.roundingStep);
    }

    return {
      ...item,
      performanceShare,
      totalEarnings,
      roundedPayout,
      isManualPayout,
      manualSharePercent,
    };
  });

  // Rounding to the nearest step can add up to more than the pool; if so,
  // round everyone down instead so the payouts always fit.
  if (sharingMode === 'auto') {
    const total = withEarnings.reduce((sum, i) => sum + i.roundedPayout, 0);
    if (total > campaign.totalPool) {
      const step = campaign.roundingStep > 0 ? campaign.roundingStep : 1;
      for (const i of withEarnings) i.roundedPayout = Math.floor(i.totalEarnings / step) * step;
    }
  }

  // Step 4: Sort leaderboard & assign ranks + top-3 promotion at campaign finish
  withEarnings.sort((a, b) => {
    if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
    if (b.roundedPayout !== a.roundedPayout)
      return b.roundedPayout - a.roundedPayout;
    if (b.daysLogged !== a.daysLogged) return b.daysLogged - a.daysLogged;
    if (b.casesCount !== a.casesCount) return b.casesCount - a.casesCount;
    return a.tester.name.localeCompare(b.tester.name);
  });

  const standings: TesterStanding[] = withEarnings.map((item, idx) => {
    const rank = idx + 1;
    const effectiveLeague =
      effectiveLocked && rank <= 3 && item.totalXp > 0
        ? promoteLeague(item.tester.league)
        : item.tester.league;

    return {
      rank,
      tester: item.tester,
      logs: item.logs,
      casesCount: item.casesCount,
      daysLogged: item.daysLogged,
      streak: item.streak,
      loggedToday: item.loggedToday,
      needsLogToday: item.needsLogToday,
      streakBroken: item.streakBroken,
      baseXp: item.baseXp,
      streakBonusApplied: item.streakBonusApplied,
      totalXp: item.totalXp,
      pendingXp: item.pendingXp,
      pendingCount: item.pendingCount,
      participationMoney: item.participationMoney,
      lockedParticipation: item.lockedParticipation,
      todayParticipation: item.todayParticipation,
      qualifiesForPerformance: item.qualifiesForPerformance,
      bugsCount: item.bugsCount,
      acceptedImprovements: item.acceptedImprovements,
      fullDays: item.fullDays,
      ruleChecks: item.ruleChecks,
      performanceShare: item.performanceShare,
      totalEarnings: item.totalEarnings,
      roundedPayout: item.roundedPayout,
      levelInfo: item.levelInfo,
      badges: item.badges,
      effectiveLeague,
      isManualPayout: item.isManualPayout,
      manualSharePercent: item.manualSharePercent,
    };
  });

  const unclaimed =
    sharingMode === 'auto' && effectiveLocked && qualifiers.length === 0 ? Math.round(performancePot) : 0;

  return {
    unclaimed,
    potSharedWithoutQualifiers,
    totalDays,
    totalParticipation,
    performancePot,
    totalQualifierXp,
    qualifiersCount: qualifiers.length,
    todayLogged: loggersByDate.get(todayStr)?.size ?? 0,
    todayOpen: !effectiveLocked,
    standings,
    effectiveLocked,
  };
}

/**
 * The real figure. Use this where the number is data, not a screen display
 * (Google Sheets sync, exports): masking a sheet would corrupt it.
 */
export function formatCurrencyExact(
  amount: number,
  currency: CurrencySymbol,
): string {
  const rounded = Math.round(amount);
  return `${currency}${rounded.toLocaleString('en-US')}`;
}

/** What the screen shows: the figure, or "₦•••" while amounts are hidden. */
export function formatCurrency(
  amount: number,
  currency: CurrencySymbol,
): string {
  if (isMoneyHidden()) return maskAmount(currency);
  return formatCurrencyExact(amount, currency);
}

/**
 * A settled amount. Unlike the live estimate, this one is already final for a
 * closed day (or the whole campaign), so it stays visible even while money is
 * hidden.
 */
export function formatCurrencyFinal(
  amount: number,
  currency: CurrencySymbol,
): string {
  return formatCurrencyExact(amount, currency);
}

/**
 * True while the admin has not decided the money yet: either flagged in
 * settings, or no prize pool is set at all. Testers then see points only.
 */
export function isMoneyUndecided(c: {moneyUndecided?: boolean; totalPool?: number}): boolean {
  return c.moneyUndecided === true || !(c.totalPool ?? 0 > 0);
}

/**
 * Display range for a tester's not-yet-final payout: the low end is money
 * already settled from finished days (it cannot change), the high end is the
 * current estimate against the inputted pool (today's share + bonus share if
 * the campaign ended now). Null when a single figure is correct: campaign
 * locked, manual payout, or nothing settled yet beyond the estimate.
 */
export function payoutRangeFor(
  standing:
    | {lockedParticipation: number; roundedPayout: number; isManualPayout?: boolean}
    | undefined
    | null,
  locked: boolean,
): {low: number; high: number} | null {
  if (!standing || locked || standing.isManualPayout) return null;
  const low = Math.max(0, Math.round(standing.lockedParticipation ?? 0));
  const high = Math.max(low, Math.round(standing.roundedPayout ?? 0));
  return high > low ? {low, high} : null;
}

export function usesSharedAllowance(c: {allowanceMode?: string; dailyPot?: number}): boolean {
  return c.allowanceMode === 'shared' && (c.dailyPot ?? 0) > 0;
}

/** "a share of the ₦3,420 daily pot" or "₦310", for short UI copy. */
export function dailyAllowanceText(c: Campaign): string {
  if (isMoneyUndecided(c) && !c.isLocked) return 'Not set yet';
  return usesSharedAllowance(c)
    ? `a share of the ${formatCurrency(c.dailyPot ?? 0, c.currency)} daily pot`
    : formatCurrency(c.dailyRate, c.currency);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getPooMascotMessage(
  standing: TesterStanding | undefined,
  campaign: Campaign,
  todayStr: string,
): {text: string; tone: 'alert' | 'success' | 'encourage'} {
  if (!standing) {
    return {
      text: 'Join this campaign roster to start logging test cases with Drive evidence.',
      tone: 'encourage',
    };
  }
  if (campaign.isLocked || todayStr > campaign.endDate) {
    return {
      text: `Sprint complete. Final rank #${standing.rank} with ${standing.totalXp} pts.`,
      tone: 'success',
    };
  }
  if (todayStr < campaign.startDate && !campaign.allowEarlyTesting) {
    return {
      text: `Testing opens ${campaign.startDate}. Read the rules before you start.`,
      tone: 'encourage',
    };
  }
  if (!standing.loggedToday) {
    if (standing.streak > 0) {
      return {
        text: `No log submitted today yet. Keep your ${standing.streak}-day testing record continuous.`,
        tone: 'alert',
      };
    }
    return {
      text: `Log 1 test with evidence today to earn ${dailyAllowanceText(campaign)}.`,
      tone: 'alert',
    };
  }
  if (!standing.levelInfo.isMax && standing.levelInfo.xpToNext <= 40) {
    return {
      text: `${standing.levelInfo.xpToNext} pts away from the ${standing.levelInfo.next?.name} tier.`,
      tone: 'success',
    };
  }
  return {
    text: `Today counts: your daily pot share is in, toward the ${formatCurrency(campaign.totalPool, campaign.currency)} prize pool.`,
    tone: 'success',
  };
}

/** Fields a log must fill in, and how much text counts as filled. */
export interface LogFieldRule {
  key:
    | 'testTitle'
    | 'description'
    | 'steps'
    | 'expectedOutput'
    | 'actualOutput'
    | 'device'
    | 'evidenceNote';
  label: string;
  min: number;
}

/**
 * Whether a log needs evidence attached. Fail/Bug logs always do; Pass logs
 * do unless the campaign turned "require evidence for Pass" off (unset = on,
 * the behaviour before the setting existed).
 */
export function isEvidenceRequiredForResult(
  c: {requireEvidenceForPass?: boolean},
  testResult?: string,
): boolean {
  return !(testResult === 'Pass' && c.requireEvidenceForPass === false);
}

export function getLogFieldRules(
  c: {
    strictLogs?: boolean;
    requireEvidenceForPass?: boolean;
    visibleFields: {
      testTitle?: boolean;
      steps: boolean;
      expectedOutput: boolean;
      actualOutput: boolean;
      device: boolean;
    };
  },
  testResult?: string,
): LogFieldRule[] {
  const rules: LogFieldRule[] = [{key: 'description', label: 'Test summary', min: 10}];
  if (c.strictLogs === false) return rules;
  const vf = c.visibleFields;
  if (vf.testTitle !== false) rules.unshift({key: 'testTitle', label: 'Test title', min: 5});
  if (vf.steps) rules.push({key: 'steps', label: 'Test steps', min: 10});
  if (vf.expectedOutput) rules.push({key: 'expectedOutput', label: 'Expected result', min: 3});
  if (vf.actualOutput) rules.push({key: 'actualOutput', label: 'Actual result', min: 3});
  if (vf.device) rules.push({key: 'device', label: 'Device / browser', min: 2});
  // No evidence attached to an evidence-free Pass, so nothing to describe.
  if (isEvidenceRequiredForResult(c, testResult)) {
    rules.push({key: 'evidenceNote', label: 'What the evidence shows', min: 10});
  }
  return rules;
}

/** The first rule a log breaks, with a message, or null when complete. */
export function findMissingLogField(
  rules: LogFieldRule[],
  values: Partial<Record<LogFieldRule['key'], string>>,
): {rule: LogFieldRule; message: string} | null {
  for (const rule of rules) {
    const v = (values[rule.key] || '').trim();
    if (!v) return {rule, message: `${rule.label} is required`};
    if (v.length < rule.min) {
      return {rule, message: `${rule.label}: add a bit more detail (at least ${rule.min} characters)`};
    }
  }
  return null;
}
