// server/timeZone.ts
var DEFAULT_TIME_ZONE = "Africa/Lagos";
function applyTeamTimeZone(env = process.env) {
  const wanted = (env.TESTPOOL_TIME_ZONE || "").trim() || DEFAULT_TIME_ZONE;
  let zone = DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: wanted });
    zone = wanted;
  } catch {
    console.warn(`TESTPOOL_TIME_ZONE "${wanted}" is not a valid time zone; using ${DEFAULT_TIME_ZONE}.`);
  }
  env.TZ = zone;
  return zone;
}
applyTeamTimeZone();

// server.ts
import crypto2 from "node:crypto";
import path3 from "node:path";
import dotenv from "dotenv";
import express from "express";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0382001148",
  appId: "1:828807068817:web:81d6bb09024d7840085330",
  apiKey: "AIzaSyDUyY6jObbIycqRpoxM-HWZj7qsl5-Yn_I",
  authDomain: "gen-lang-client-0382001148.firebaseapp.com",
  storageBucket: "gen-lang-client-0382001148.firebasestorage.app",
  messagingSenderId: "828807068817",
  measurementId: "",
  oAuthClientId: "828807068817-bbonct56cad136vsom64558pujqjjep2.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/storage.ts
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
function slidingWindow(hits, now, limit, windowMs) {
  const kept = hits.filter((t) => typeof t === "number" && t > now - windowMs).sort((a, b) => a - b);
  if (kept.length >= limit) return { ok: false, hits: kept, retryAfterMs: Math.max(1, kept[kept.length - limit] + windowMs - now) };
  return { ok: true, hits: [...kept, now], retryAfterMs: 0 };
}
function normalizeInviteCode(code) {
  return code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}
function byUpdatedDesc(a, b) {
  return b.updatedAt.localeCompare(a.updatedAt);
}
var USERS = "users";
var CAMPAIGNS = "campaigns";
var ENC_PREFIX = "gz1:";
function encodeRecordData(value) {
  return ENC_PREFIX + gzipSync(JSON.stringify(value), { level: 9 }).toString("base64");
}
function storedSizeOf(value) {
  return encodeRecordData(value).length;
}
function parseServiceAccount(raw) {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf-8");
  const parsed = JSON.parse(text);
  if (parsed.private_key) {
    parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  }
  return parsed;
}
async function createFirestoreStorage(serviceAccountRaw, projectId) {
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  const account = parseServiceAccount(serviceAccountRaw);
  const app = getApps().find((a) => a.name === "testpool-server") ?? initializeApp(
    {
      credential: cert(account),
      projectId: account.project_id || projectId
    },
    "testpool-server"
  );
  const db = getFirestore(app);
  const decode = (doc) => {
    const data = doc.exists ? doc.get("data") : null;
    if (typeof data !== "string") return null;
    return data.startsWith(ENC_PREFIX) ? JSON.parse(gunzipSync(Buffer.from(data.slice(ENC_PREFIX.length), "base64")).toString("utf-8")) : JSON.parse(data);
  };
  return {
    kind: "firestore",
    async getUser(uid) {
      return decode(await db.collection(USERS).doc(uid).get());
    },
    async getUserByEmail(email) {
      const snap = await db.collection(USERS).where("email", "==", email.trim().toLowerCase()).limit(1).get();
      return snap.empty ? null : decode(snap.docs[0]);
    },
    async listUsers() {
      const snap = await db.collection(USERS).get();
      return snap.docs.map((d) => decode(d)).filter((u) => u !== null);
    },
    async saveUser(user) {
      await db.collection(USERS).doc(user.uid).set({
        data: encodeRecordData(user),
        email: user.email.trim().toLowerCase(),
        updatedAt: user.updatedAt ?? (/* @__PURE__ */ new Date()).toISOString()
      });
    },
    async deleteUser(uid) {
      await db.collection(USERS).doc(uid).delete();
    },
    async getCampaign(id) {
      return decode(
        await db.collection(CAMPAIGNS).doc(id).get()
      );
    },
    async findCampaignByInviteCode(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      const snap = await db.collection(CAMPAIGNS).where("inviteKey", "==", key).limit(1).get();
      return snap.empty ? null : decode(snap.docs[0]);
    },
    async listCampaigns() {
      const snap = await db.collection(CAMPAIGNS).get();
      return snap.docs.map((d) => decode(d)).filter((c) => c !== null).sort(byUpdatedDesc);
    },
    async saveCampaign(record) {
      const data = encodeRecordData(record);
      if (data.length > 1e6) {
        throw new Error(
          `Campaign data too large to save (${Math.round(data.length / 1024)} KB of ~1 MB). Archive or finish this campaign.`
        );
      }
      await db.collection(CAMPAIGNS).doc(record.id).set({
        data,
        inviteKey: normalizeInviteCode(record.inviteCode || ""),
        ownerId: record.ownerId ?? null,
        updatedAt: record.updatedAt
      });
    },
    async deleteCampaign(id) {
      const ref = db.collection(CAMPAIGNS).doc(id);
      if (!(await ref.get()).exists) return false;
      await ref.delete();
      return true;
    },
    async takeRateSlot(key, limit, windowMs) {
      const ref = db.collection("rateLimits").doc(key);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const hits = snap.exists ? snap.get("hits") : [];
        const r = slidingWindow(Array.isArray(hits) ? hits : [], Date.now(), limit, windowMs);
        if (r.ok) tx.set(ref, { hits: r.hits, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
        return { ok: r.ok, retryAfterMs: r.retryAfterMs };
      });
    }
  };
}
function createLocalFileStorage(file) {
  const read = () => {
    try {
      if (!fs.existsSync(file)) return { campaigns: {}, users: {} };
      const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
      return {
        campaigns: parsed?.campaigns || {},
        users: parsed?.users || {}
      };
    } catch {
      return { campaigns: {}, users: {} };
    }
  };
  const write = (store) => fs.writeFileSync(file, JSON.stringify(store, null, 2), "utf-8");
  return {
    kind: "local-file",
    async getUser(uid) {
      return read().users[uid] ?? null;
    },
    async getUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      return Object.values(read().users).find(
        (u) => u.email.toLowerCase() === normalized
      ) ?? null;
    },
    async listUsers() {
      return Object.values(read().users);
    },
    async saveUser(user) {
      const store = read();
      store.users[user.uid] = user;
      write(store);
    },
    async deleteUser(uid) {
      const store = read();
      if (store.users[uid]) {
        delete store.users[uid];
        write(store);
      }
    },
    async getCampaign(id) {
      return read().campaigns[id] ?? null;
    },
    async findCampaignByInviteCode(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      return Object.values(read().campaigns).find(
        (c) => normalizeInviteCode(c.inviteCode || "") === key
      ) ?? null;
    },
    async listCampaigns() {
      return Object.values(read().campaigns).sort(byUpdatedDesc);
    },
    async saveCampaign(record) {
      const store = read();
      store.campaigns[record.id] = record;
      write(store);
    },
    async deleteCampaign(id) {
      const store = read();
      if (!store.campaigns[id]) return false;
      delete store.campaigns[id];
      write(store);
      return true;
    },
    async takeRateSlot(key, limit, windowMs) {
      const r = slidingWindow(localRateHits.get(key) ?? [], Date.now(), limit, windowMs);
      if (r.ok) localRateHits.set(key, r.hits);
      return { ok: r.ok, retryAfterMs: r.retryAfterMs };
    }
  };
}
var localRateHits = /* @__PURE__ */ new Map();
var storagePromise = null;
function getStorage(projectId) {
  if (!storagePromise) {
    const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT?.trim() || "";
    storagePromise = serviceAccount ? createFirestoreStorage(serviceAccount, projectId) : Promise.resolve(
      createLocalFileStorage(
        path.resolve(process.cwd(), ".testpool-data.json")
      )
    );
    storagePromise.catch(() => {
      storagePromise = null;
    });
  }
  return storagePromise;
}

// src/lib/money.ts
import { useEffect, useState } from "react";

// src/lib/calculate.ts
var LEVELS = [
  { name: "Newbie", minXp: 0, badge: "L1" },
  { name: "Scout", minXp: 100, badge: "L2" },
  { name: "Hunter", minXp: 250, badge: "L3" },
  { name: "Guardian", minXp: 400, badge: "L4" },
  { name: "Champion", minXp: 600, badge: "L5" }
];
var LEAGUE_ORDER = [
  "Bronze",
  "Silver",
  "Gold",
  "Diamond"
];
function getLocalDateString(date = /* @__PURE__ */ new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function parseDateUtc(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d);
}
function addDaysToDateStr(dateStr, offsetDays) {
  const ms = parseDateUtc(dateStr);
  if (Number.isNaN(ms)) return dateStr;
  const next = new Date(ms + offsetDays * 864e5);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function getCampaignTotalDays(startDate, endDate) {
  const startMs = parseDateUtc(startDate);
  const endMs = parseDateUtc(endDate);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 1;
  }
  return Math.floor((endMs - startMs) / 864e5) + 1;
}
function getDayNumberForDate(startDate, logDate) {
  const startMs = parseDateUtc(startDate);
  const logMs = parseDateUtc(logDate);
  if (Number.isNaN(startMs) || Number.isNaN(logMs)) return 1;
  const diff = Math.floor((logMs - startMs) / 864e5) + 1;
  return Math.max(1, diff);
}
function calculateLogXp(testResult, severity, isDuplicate, pointsConfig, manualXp) {
  if (typeof manualXp === "number" && Number.isFinite(manualXp) && manualXp >= 0) {
    return Math.round(manualXp);
  }
  if (testResult === "Pass") {
    return isDuplicate ? 0 : pointsConfig.pass;
  }
  switch (severity) {
    case "Minor":
      return isDuplicate ? pointsConfig.minorDup : pointsConfig.minorFull;
    case "Major":
      return isDuplicate ? pointsConfig.majorDup : pointsConfig.majorFull;
    case "Critical":
      return isDuplicate ? pointsConfig.criticalDup : pointsConfig.criticalFull;
    case "Improvement":
      return isDuplicate ? pointsConfig.improvementDup : pointsConfig.improvementFull;
    case "None":
    default:
      return pointsConfig.pass;
  }
}
function mround(value, step) {
  if (!Number.isFinite(value)) return 0;
  if (!step || step <= 0) return Math.round(value);
  return Math.round(value / step) * step;
}
function calculateLevel(totalXp) {
  let currentIndex = 0;
  for (let i = 0; i < LEVELS.length; i += 1) {
    if (totalXp >= LEVELS[i].minXp) {
      currentIndex = i;
    }
  }
  const current = LEVELS[currentIndex];
  const next = currentIndex < LEVELS.length - 1 ? LEVELS[currentIndex + 1] : null;
  if (!next) {
    return {
      current,
      next: null,
      progress: 1,
      xpToNext: 0,
      isMax: true
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progress = Math.min(1, Math.max(0, (totalXp - current.minXp) / span));
  return {
    current,
    next,
    progress,
    xpToNext: Math.max(0, next.minXp - totalXp),
    isMax: false
  };
}
function calculateBadges(testerLogs, daysLogged, totalDays) {
  const badges = [];
  const bugLogs = testerLogs.filter((l) => l.testResult === "Fail");
  if (bugLogs.length > 0) {
    badges.push("first-bug");
  }
  if (bugLogs.some((l) => l.severity === "Critical")) {
    badges.push("critical-hunter");
  }
  if (daysLogged >= Math.min(7, totalDays) && daysLogged >= totalDays) {
    badges.push("7-day-warrior");
  }
  const uniqueFindings = bugLogs.filter(
    (l) => !l.isDuplicate && l.severity !== "None"
  );
  if (uniqueFindings.length >= 3) {
    badges.push("duplicate-slayer");
  }
  if (testerLogs.some((l) => l.severity === "Improvement")) {
    badges.push("improvement-star");
  }
  return badges;
}
function calculateStreakState(uniqueDates, campaignStart, campaignEnd, todayStr) {
  const dateSet = new Set(uniqueDates);
  const loggedToday = dateSet.has(todayStr);
  const inSprint = todayStr >= campaignStart && todayStr <= campaignEnd;
  const afterSprint = todayStr > campaignEnd;
  let anchor = todayStr;
  if (afterSprint) {
    anchor = campaignEnd;
  }
  const countBackwards = (startDay) => {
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
      streakBroken: false
    };
  }
  const yesterday = addDaysToDateStr(anchor, -1);
  if (dateSet.has(yesterday) && !afterSprint) {
    return {
      streak: countBackwards(yesterday),
      loggedToday,
      needsLogToday: inSprint && !loggedToday,
      streakBroken: false
    };
  }
  if (todayStr <= campaignStart) {
    const sorted = [...dateSet].sort();
    const latest = sorted[sorted.length - 1];
    if (latest && (latest === todayStr || latest === yesterday)) {
      return {
        streak: countBackwards(latest),
        loggedToday,
        needsLogToday: !loggedToday,
        streakBroken: false
      };
    }
    return {
      streak: 0,
      loggedToday,
      needsLogToday: todayStr === campaignStart && !loggedToday,
      streakBroken: false
    };
  }
  return {
    streak: 0,
    loggedToday,
    needsLogToday: inSprint && !loggedToday,
    streakBroken: uniqueDates.length > 0
  };
}
function promoteLeague(current) {
  const idx = LEAGUE_ORDER.indexOf(current);
  if (idx < 0 || idx >= LEAGUE_ORDER.length - 1) return current;
  return LEAGUE_ORDER[idx + 1];
}
function isAwaitingStart(c) {
  return Boolean(c.manualStart && !c.startedAt);
}
function isCampaignExpiredByClock(campaign, now = /* @__PURE__ */ new Date()) {
  if (campaign.pausedAt) return false;
  const todayStr = getLocalDateString(now);
  return todayStr > campaign.endDate;
}
function getActiveDays(c) {
  return Math.max(1, getCampaignTotalDays(c.startDate, c.endDate) - (c.pausedDates?.length ?? 0));
}
var MIN_ARCHIVE_DAYS = 7;
function campaignArchiveDate(c) {
  const days = Math.max(MIN_ARCHIVE_DAYS, Math.round(c.archiveAfterDays ?? MIN_ARCHIVE_DAYS));
  return addDaysToDateStr(c.endDate, days);
}
function isCampaignArchived(c, today = getLocalDateString()) {
  if (isAwaitingStart(c)) return false;
  return today >= campaignArchiveDate(c);
}
function campaignDeleteDate(c) {
  return c.deleteAfterArchiveDays && c.deleteAfterArchiveDays > 0 ? addDaysToDateStr(campaignArchiveDate(c), c.deleteAfterArchiveDays) : null;
}
function isLogCounted(log) {
  return !log.reviewStatus || log.reviewStatus === "approved";
}
function calculateCampaignSummary(rawCampaign, now = /* @__PURE__ */ new Date()) {
  const campaign = { ...rawCampaign, logs: rawCampaign.logs.filter(isLogCounted) };
  const todayStr = getLocalDateString(now);
  const submittedToday = /* @__PURE__ */ new Set();
  for (const l of rawCampaign.logs) {
    if (l.reviewStatus === "rejected") continue;
    const created = l.createdAt ? new Date(l.createdAt) : null;
    const createdDay = created && !Number.isNaN(created.getTime()) ? getLocalDateString(created) : "";
    if (l.date === todayStr || createdDay === todayStr) submittedToday.add(l.testerId);
  }
  const pendingByTester = /* @__PURE__ */ new Map();
  for (const l of rawCampaign.logs) {
    if (l.reviewStatus !== "pending") continue;
    const cur = pendingByTester.get(l.testerId) ?? { xp: 0, count: 0 };
    cur.xp += calculateLogXp(l.testResult, l.severity, l.isDuplicate, campaign.pointsConfig, l.manualXp);
    cur.count += 1;
    pendingByTester.set(l.testerId, cur);
  }
  const totalDays = getActiveDays(campaign);
  const effectiveLocked = campaign.isLocked || isCampaignExpiredByClock(campaign, now);
  const logsByTester = /* @__PURE__ */ new Map();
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
  const sharingMode = campaign.sharingMode || "auto";
  const overrides = campaign.manualOverrides || {};
  const sharedAllowance = usesSharedAllowance(campaign);
  const testerIds = new Set(campaign.testers.map((t) => t.id));
  const loggersByDate = /* @__PURE__ */ new Map();
  for (const log of campaign.logs) {
    if (!testerIds.has(log.testerId)) continue;
    const set = loggersByDate.get(log.date) ?? /* @__PURE__ */ new Set();
    set.add(log.testerId);
    loggersByDate.set(log.date, set);
  }
  const prelim = campaign.testers.map((tester) => {
    const override = overrides[tester.id];
    const testerLogs = (logsByTester.get(tester.id) ?? []).map((log) => ({
      ...log,
      xp: calculateLogXp(
        log.testResult,
        log.severity,
        log.isDuplicate,
        campaign.pointsConfig,
        log.manualXp
      )
    }));
    const uniqueDates = Array.from(new Set(testerLogs.map((l) => l.date)));
    const daysLogged = uniqueDates.length;
    const baseXp = testerLogs.reduce((sum, l) => sum + l.xp, 0);
    const streakBonusApplied = daysLogged >= totalDays ? campaign.streakBonus : 0;
    const autoTotalXp = baseXp + streakBonusApplied;
    const totalXp = typeof override?.manualXp === "number" && Number.isFinite(override.manualXp) && override.manualXp >= 0 ? Math.round(override.manualXp) : autoTotalXp;
    const autoParticipation = sharedAllowance ? uniqueDates.reduce(
      (sum, d) => sum + (campaign.dailyPot ?? 0) / Math.max(1, loggersByDate.get(d)?.size ?? 1),
      0
    ) : daysLogged >= totalDays ? campaign.maxParticipation : daysLogged * campaign.dailyRate;
    let lockedAuto = 0;
    let todayAuto = 0;
    if (sharedAllowance) {
      for (const d of uniqueDates) {
        const slice = (campaign.dailyPot ?? 0) / Math.max(1, loggersByDate.get(d)?.size ?? 1);
        if (!effectiveLocked && d >= todayStr) todayAuto += slice;
        else lockedAuto += slice;
      }
    } else {
      lockedAuto = autoParticipation;
    }
    const participationMoney = sharingMode === "manual_percent" ? 0 : sharingMode === "manual_amount" && typeof override?.participationAmount === "number" && Number.isFinite(override.participationAmount) ? Math.max(0, override.participationAmount) : autoParticipation;
    const lockedParticipation = sharingMode === "manual_percent" ? 0 : sharingMode === "manual_amount" ? participationMoney : lockedAuto;
    const todayParticipation = sharingMode === "auto" ? todayAuto : 0;
    const streakState = calculateStreakState(
      uniqueDates,
      campaign.startDate,
      campaign.endDate,
      todayStr
    );
    const perDay = /* @__PURE__ */ new Map();
    for (const l of testerLogs) perDay.set(l.date, (perDay.get(l.date) ?? 0) + 1);
    const minPerDay = Math.max(1, campaign.minLogsPerDay ?? 1);
    const fullDays = [...perDay.values()].filter((n) => n >= minPerDay).length;
    const bugsCount = testerLogs.filter(
      (l) => l.testResult === "Fail" && !l.isDuplicate && l.severity !== "Improvement"
    ).length;
    const acceptedImprovements = testerLogs.filter(
      (l) => l.severity === "Improvement" && l.accepted && !l.isDuplicate
    ).length;
    const ruleChecks = [
      {
        key: "days",
        label: minPerDay > 1 ? `Days with ${minPerDay}+ logs` : "Days logged",
        have: fullDays,
        need: campaign.minDaysToQualify,
        ok: fullDays >= campaign.minDaysToQualify
      }
    ];
    if ((campaign.minBugsToQualify ?? 0) > 0) {
      ruleChecks.push({
        key: "bugs",
        label: "Bugs",
        have: bugsCount,
        need: campaign.minBugsToQualify,
        ok: bugsCount >= campaign.minBugsToQualify
      });
    }
    if ((campaign.minImprovementsToQualify ?? 0) > 0) {
      ruleChecks.push({
        key: "improvements",
        label: "Accepted ideas",
        have: acceptedImprovements,
        need: campaign.minImprovementsToQualify,
        ok: acceptedImprovements >= campaign.minImprovementsToQualify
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
      badges
    };
  });
  const totalParticipation = prelim.reduce(
    (sum, item) => sum + item.participationMoney,
    0
  );
  const performancePot = Math.max(0, campaign.totalPool - totalParticipation);
  let qualifiers = prelim.filter((p) => p.qualifiesForPerformance);
  const potSharedWithoutQualifiers = effectiveLocked && qualifiers.length === 0 && campaign.unclaimedPot !== "keep" && prelim.some((p) => p.totalXp > 0);
  if (potSharedWithoutQualifiers) qualifiers = prelim.filter((p) => p.totalXp > 0);
  const sharesPot = new Set(qualifiers.map((q2) => q2.tester.id));
  const totalQualifierXp = qualifiers.reduce((sum, p) => sum + p.totalXp, 0);
  const withEarnings = prelim.map((item) => {
    const ov = item.override;
    let performanceShare = 0;
    let totalEarnings = 0;
    let roundedPayout = 0;
    let isManualPayout = false;
    let manualSharePercent;
    if (sharingMode === "manual_percent") {
      const pct = Math.max(0, ov?.sharePercent ?? 0);
      manualSharePercent = pct;
      performanceShare = campaign.totalPool * pct / 100;
      totalEarnings = performanceShare;
      roundedPayout = mround(totalEarnings, campaign.roundingStep);
      isManualPayout = true;
    } else if (sharingMode === "manual_amount") {
      performanceShare = Math.max(0, ov?.performanceAmount ?? 0);
      if (typeof ov?.finalPayout === "number" && Number.isFinite(ov.finalPayout)) {
        totalEarnings = Math.max(0, ov.finalPayout);
        roundedPayout = Math.round(totalEarnings);
      } else {
        totalEarnings = item.participationMoney + performanceShare;
        roundedPayout = mround(totalEarnings, campaign.roundingStep);
      }
      isManualPayout = true;
    } else {
      performanceShare = !sharesPot.has(item.tester.id) || totalQualifierXp <= 0 ? 0 : item.totalXp / totalQualifierXp * performancePot;
      totalEarnings = item.participationMoney + performanceShare;
      roundedPayout = mround(totalEarnings, campaign.roundingStep);
    }
    return {
      ...item,
      performanceShare,
      totalEarnings,
      roundedPayout,
      isManualPayout,
      manualSharePercent
    };
  });
  if (sharingMode === "auto") {
    const total = withEarnings.reduce((sum, i) => sum + i.roundedPayout, 0);
    if (total > campaign.totalPool) {
      const step = campaign.roundingStep > 0 ? campaign.roundingStep : 1;
      for (const i of withEarnings) i.roundedPayout = Math.floor(i.totalEarnings / step) * step;
    }
  }
  withEarnings.sort((a, b) => {
    if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
    if (b.roundedPayout !== a.roundedPayout)
      return b.roundedPayout - a.roundedPayout;
    if (b.daysLogged !== a.daysLogged) return b.daysLogged - a.daysLogged;
    if (b.casesCount !== a.casesCount) return b.casesCount - a.casesCount;
    return a.tester.name.localeCompare(b.tester.name);
  });
  const standings = withEarnings.map((item, idx) => {
    const rank = idx + 1;
    const effectiveLeague = effectiveLocked && rank <= 3 && item.totalXp > 0 ? promoteLeague(item.tester.league) : item.tester.league;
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
      manualSharePercent: item.manualSharePercent
    };
  });
  const unclaimed = sharingMode === "auto" && effectiveLocked && qualifiers.length === 0 ? Math.round(performancePot) : 0;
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
    effectiveLocked
  };
}
function formatCurrencyExact(amount, currency) {
  const rounded = Math.round(amount);
  return `${currency}${rounded.toLocaleString("en-US")}`;
}
function usesSharedAllowance(c) {
  return c.allowanceMode === "shared" && (c.dailyPot ?? 0) > 0;
}
function isEvidenceRequiredForResult(c, testResult) {
  return !(testResult === "Pass" && c.requireEvidenceForPass === false);
}
function getLogFieldRules(c, testResult) {
  const rules = [{ key: "description", label: "Test summary", min: 10 }];
  if (c.strictLogs === false) return rules;
  const vf = c.visibleFields;
  if (vf.testTitle !== false) rules.unshift({ key: "testTitle", label: "Test title", min: 5 });
  if (vf.steps) rules.push({ key: "steps", label: "Test steps", min: 10 });
  if (vf.expectedOutput) rules.push({ key: "expectedOutput", label: "Expected result", min: 3 });
  if (vf.actualOutput) rules.push({ key: "actualOutput", label: "Actual result", min: 3 });
  if (vf.device) rules.push({ key: "device", label: "Device / browser", min: 2 });
  if (isEvidenceRequiredForResult(c, testResult)) {
    rules.push({ key: "evidenceNote", label: "What the evidence shows", min: 10 });
  }
  return rules;
}
function findMissingLogField(rules, values) {
  for (const rule of rules) {
    const v = (values[rule.key] || "").trim();
    if (!v) return { rule, message: `${rule.label} is required` };
    if (v.length < rule.min) {
      return { rule, message: `${rule.label}: add a bit more detail (at least ${rule.min} characters)` };
    }
  }
  return null;
}

// src/lib/qat.ts
function logStage(l) {
  switch (l.reviewStatus) {
    case "pending":
      return "review";
    case "changes":
    case "rejected":
      return "fix";
    case "approved":
    default:
      return "finalized";
  }
}
var LOG_STAGE_LABEL = {
  logged: "Logged",
  review: "In review",
  finalized: "Finalized",
  fix: "Fix needed"
};
function logCountDay(l) {
  return l.date;
}
function isLogSubmitted(l) {
  return l.reviewStatus === "pending" || isLogCounted(l);
}
function clampToCampaign(c, d) {
  if (d < c.startDate) return c.startDate;
  return c.endDate && d > c.endDate ? c.endDate : d;
}
function assignedDay(c, assignedOn) {
  return clampToCampaign(c, assignedOn && assignedOn > c.startDate ? assignedOn : c.startDate);
}
var norm = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");
function matchAssignedTask(log, tasks, claimedTaskIds = /* @__PURE__ */ new Set()) {
  const wantedId = norm(log.testCaseId || "");
  if (wantedId) {
    const byId = tasks.find(
      (t) => norm(t.caseId || "") === wantedId || norm(t.sourceCaseId || "") === wantedId
    );
    if (byId) return byId;
    const byDisplay = tasks.find((t) => norm(t.caseId || t.sourceCaseId || "") === wantedId);
    if (byDisplay) return byDisplay;
  }
  const title = norm(log.testTitle || "");
  if (!title) return void 0;
  const byCaseIdTitle = tasks.filter((t) => t.caseId && norm(t.caseId) === title);
  if (byCaseIdTitle.length === 1) return byCaseIdTitle[0];
  const byTitle = tasks.filter((t) => norm(t.title) === title);
  if (byTitle.length === 1 && !claimedTaskIds.has(byTitle[0].id)) return byTitle[0];
  return void 0;
}
function caseKeyOf(log, tasks) {
  if (log.assignmentTaskId && tasks.some((t) => t.id === log.assignmentTaskId)) {
    return `task:${log.assignmentTaskId}`;
  }
  const matched = matchAssignedTask(log, tasks);
  if (matched) return `task:${matched.id}`;
  return `title:${norm(log.testTitle || "")}`;
}
function makeKeyOfLog(tasks) {
  const linkedTaskByLogId = /* @__PURE__ */ new Map();
  for (const task of tasks) if (task.logId) linkedTaskByLogId.set(task.logId, task.id);
  return (l) => linkedTaskByLogId.has(l.id) ? `task:${linkedTaskByLogId.get(l.id)}` : caseKeyOf(l, tasks);
}
function qatLogDay(c, tasks, keyOf, l) {
  const k = keyOf(l);
  const d = logCountDay(l);
  if (k.startsWith("task:")) {
    const task = tasks.find((t) => t.id === k.slice(5));
    if (task) {
      const floor = assignedDay(c, task.assignedOn);
      return clampToCampaign(c, d < floor ? floor : d);
    }
  }
  return clampToCampaign(c, d);
}
function qatResultOf(l) {
  if (l.testResult === "Pass") return "Pass";
  return l.severity === "Improvement" ? "Improvement" : "Fail";
}
function countsAsDone(c, l) {
  return c.qatDoneWhenLogged === true ? isLogSubmitted(l) : isLogCounted(l);
}
function countsForPoints(c, l) {
  return c.qatPointsWhenSubmitted === true ? isLogSubmitted(l) : isLogCounted(l);
}
function qatLedger(c, testerId) {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  const caseKeyOfLog = makeKeyOfLog(tasks);
  const keyOf = (l) => {
    const k = caseKeyOfLog(l);
    return k === "title:" ? `log:${l.id}` : k;
  };
  const sorted = c.logs.filter((l) => l.testerId === testerId).sort((a, b) => logCountDay(a).localeCompare(logCountDay(b)) || a.createdAt.localeCompare(b.createdAt));
  const done = /* @__PURE__ */ new Map();
  const approved = /* @__PURE__ */ new Map();
  const logs = sorted.map((log) => {
    const key = keyOf(log);
    const assigned = key.startsWith("task:");
    const day = qatLogDay(c, tasks, keyOf, log);
    const entry = { key, assigned, day, log, result: qatResultOf(log) };
    if (isLogCounted(log) && !approved.has(key)) approved.set(key, entry);
    let role;
    if (log.reviewStatus === "rejected") role = "rejected";
    else if (log.reviewStatus === "changes") role = "sentBack";
    else if (countsAsDone(c, log)) {
      role = done.has(key) ? "repeat" : assigned ? "done" : "own";
      if (!done.has(key)) done.set(key, entry);
    } else role = "waiting";
    return { log, key, assigned, day, role };
  });
  for (const e of logs) if (e.role === "waiting" && done.has(e.key)) e.role = "repeat";
  return { tasks, keyOf, logs, done, approved };
}
function qatRowFromLedger(c, t, L, day) {
  const notes = c.qatNotes?.[t.id] ?? {};
  const extraUpTo = (d) => Object.entries(notes).reduce((n, [k, v]) => k <= d ? n + (v.additions ?? 0) : n, 0);
  const assignedUpTo = (d) => L.tasks.filter((x) => assignedDay(c, x.assignedOn) <= d).length + extraUpTo(d);
  const cases = [...L.done.values()];
  const doneUpTo = (d) => cases.filter((x) => x.assigned && x.day <= d).length;
  const casesToday = cases.filter((x) => x.day === day);
  const casesSoFar = cases.filter((x) => x.day <= day);
  const xpOf = (l) => calculateLogXp(l.testResult, l.severity, l.isDuplicate, c.pointsConfig, l.manualXp);
  const pointLogs = L.logs.filter((e) => countsForPoints(c, e.log));
  const done = casesToday.filter((x) => x.assigned).length;
  const waiting = new Set(
    L.logs.filter((e) => e.assigned && e.log.reviewStatus === "pending" && e.day <= day).filter((e) => {
      const a = L.approved.get(e.key);
      return !(a && a.day <= day);
    }).map((e) => e.key)
  ).size;
  const prev = addDaysToDateStr(day, -1);
  const broughtForward = day <= c.startDate ? 0 : Math.max(0, assignedUpTo(prev) - doneUpTo(prev));
  const additions = assignedUpTo(day) - (day <= c.startDate ? 0 : assignedUpTo(prev));
  const available = broughtForward + additions;
  const qatCount = assignedUpTo(day);
  const doneToDate = doneUpTo(day);
  return {
    testerId: t.id,
    name: t.name,
    qatCount,
    broughtForward,
    additions,
    available,
    done,
    carriedForward: Math.max(0, available - done),
    pass: casesToday.filter((x) => x.result === "Pass").length,
    fail: casesToday.filter((x) => x.result === "Fail").length,
    improvement: casesToday.filter((x) => x.result === "Improvement").length,
    passToDate: casesSoFar.filter((x) => x.result === "Pass").length,
    failToDate: casesSoFar.filter((x) => x.result === "Fail").length,
    improvementToDate: casesSoFar.filter((x) => x.result === "Improvement").length,
    extrasToDate: casesSoFar.filter((x) => !x.assigned).length,
    pointsToDate: pointLogs.filter((e) => e.day <= day).reduce((n, e) => n + xpOf(e.log), 0),
    allDoneToDate: casesSoFar.length,
    remark: notes[day]?.remark ?? "",
    points: pointLogs.filter((e) => e.day === day).reduce((n, e) => n + xpOf(e.log), 0),
    completion: qatCount > 0 ? Math.min(100, Math.round(doneToDate / qatCount * 100)) : null,
    extras: casesToday.filter((x) => !x.assigned).length,
    doneToDate,
    leftToDo: Math.max(0, qatCount - doneToDate),
    waiting,
    logged: L.logs.filter((e) => e.day === day && e.role !== "rejected").length
  };
}
function qatTesters(c) {
  return c.testers.filter((t) => t.role !== "admin");
}
function qatRowsForDay(c, day) {
  return qatTesters(c).map((t) => qatRowFromLedger(c, t, qatLedger(c, t.id), day));
}
function qatRowsForDays(c, days) {
  const ledgers = qatTesters(c).map((t) => ({ t, L: qatLedger(c, t.id) }));
  return new Map(days.map((d) => [d, ledgers.map(({ t, L }) => qatRowFromLedger(c, t, L, d))]));
}
function passesLeftToday(c, testerId, day) {
  const tasks = c.assignments?.[testerId]?.tasks ?? [];
  if (tasks.length === 0) return null;
  const row = qatRowsForDay(c, day).find((r) => r.testerId === testerId);
  if (!row) return null;
  const passesToday = c.logs.filter(
    (l) => l.testerId === testerId && l.date === day && l.testResult === "Pass" && !l.isDuplicate && l.reviewStatus !== "rejected"
  ).length;
  return Math.max(0, row.available - passesToday);
}
function isRepeatPass(logs, testerId, log, tasks) {
  const key = caseKeyOf(log, tasks);
  if (key === "title:") return false;
  return logs.some(
    (l) => l.testerId === testerId && l.testResult === "Pass" && l.reviewStatus !== "rejected" && caseKeyOf(l, tasks) === key
  );
}
var dayIndex = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
function qatOverview(rows, c, day) {
  const assigned = rows.reduce((n, r) => n + r.qatCount, 0);
  const done = rows.reduce((n, r) => n + r.doneToDate, 0);
  const totalDays = c.endDate && c.endDate >= c.startDate ? dayIndex(c.startDate, c.endDate) + 1 : 0;
  const expected = totalDays ? Math.min(100, Math.max(0, Math.round((dayIndex(c.startDate, day) + 1) / totalDays * 100))) : 100;
  const completion = assigned ? Math.min(100, Math.round(done / assigned * 100)) : null;
  const status = completion === null ? "no-cases" : completion >= 100 ? "complete" : completion >= expected - 10 ? "on-track" : "behind";
  return {
    assigned,
    allDone: rows.reduce((n, r) => n + r.allDoneToDate, 0),
    done,
    waiting: rows.reduce((n, r) => n + r.waiting, 0),
    carriedForward: rows.reduce((n, r) => n + r.carriedForward, 0),
    broughtForward: rows.reduce((n, r) => n + r.broughtForward, 0),
    additions: rows.reduce((n, r) => n + r.additions, 0),
    available: rows.reduce((n, r) => n + r.available, 0),
    doneToday: rows.reduce((n, r) => n + r.done, 0),
    completion,
    expected,
    status,
    behind: rows.filter((r) => r.completion !== null && r.completion < 100 && r.completion < expected - 10).map((r) => ({ testerId: r.testerId, name: r.name, completion: r.completion })),
    leftToDo: rows.reduce((n, r) => n + r.leftToDo, 0)
  };
}

// src/lib/seed.ts
var DEFAULT_POINTS_CONFIG = {
  minorFull: 10,
  minorDup: 5,
  majorFull: 40,
  majorDup: 20,
  criticalFull: 100,
  criticalDup: 50,
  improvementFull: 20,
  improvementDup: 10,
  pass: 0
};
var DEFAULT_VISIBLE_FIELDS = {
  scenarioId: true,
  prerequisite: true,
  steps: true,
  inputs: true,
  expectedOutput: true,
  actualOutput: true,
  device: true,
  screenshot: true,
  comments: true,
  moduleName: true,
  releaseVersion: true,
  designedMeta: true,
  dependencies: true,
  testTitle: true,
  postCondition: true
};
var CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function randomSegment(length) {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}
function generateInviteCode(_seedName) {
  return `${randomSegment(3)}-${randomSegment(4)}-${randomSegment(3)}`;
}
function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

// src/types/work.ts
function workStageOf(status) {
  switch (status) {
    case "approved":
      return "finalized";
    case "pending":
      return "review";
    case "ongoing":
    case "changes":
    case "rejected":
      return "ongoing";
    default:
      return "logged";
  }
}

// src/lib/work.ts
var WORK_LIMITS = {
  maxMembers: 200,
  maxWorkTypes: 20,
  maxSprintDays: 92,
  maxTitle: 140,
  maxNote: 2e3,
  maxQuantity: 999,
  maxEvidence: 5,
  defaultMaxPerDay: 50,
  /** Per-day history kept in stats; older days only live in all-time totals. */
  historyDays: 400
};
var WORK_LEVELS = [
  { name: "Starter", minPoints: 0 },
  { name: "Contributor", minPoints: 100 },
  { name: "Achiever", minPoints: 300 },
  { name: "Star", minPoints: 600 },
  { name: "Legend", minPoints: 1e3 },
  { name: "Icon", minPoints: 2500 },
  { name: "Hall of Fame", minPoints: 5e3 }
];
function emptyStats(memberId) {
  return {
    memberId,
    approvedPoints: 0,
    approvedCount: 0,
    pendingCount: 0,
    pendingPoints: 0,
    rejectedCount: 0,
    days: {},
    dayPoints: {},
    dayApproved: {},
    byType: {}
  };
}
function normalizeStats(s) {
  return { ...emptyStats(s.memberId), ...s };
}
function applyItemToStats(stats, item, sign, today = getLocalDateString()) {
  const base = normalizeStats(stats);
  const next = {
    ...base,
    days: { ...base.days },
    dayPoints: { ...base.dayPoints },
    dayApproved: { ...base.dayApproved },
    byType: { ...base.byType }
  };
  const bump = (rec, key, by) => {
    const v = (rec[key] || 0) + by;
    if (v > 0) rec[key] = v;
    else delete rec[key];
  };
  const stage = workStageOf(item.status);
  if (stage === "finalized") {
    next.approvedPoints = Math.max(0, next.approvedPoints + sign * item.points);
    next.approvedCount = Math.max(0, next.approvedCount + sign);
    bump(next.byType, item.workTypeId, sign * item.quantity);
    bump(next.dayPoints, item.date, sign * item.points);
    bump(next.dayApproved, item.date, sign);
  } else if (stage === "review") {
    next.pendingCount = Math.max(0, next.pendingCount + sign);
    next.pendingPoints = Math.max(0, next.pendingPoints + sign * (item.potentialPoints || 0));
  }
  bump(next.days, item.date, sign);
  if (sign === 1) next.lastActivityAt = item.updatedAt;
  const cutoff = addDaysToDateStr(today, -WORK_LIMITS.historyDays);
  for (const rec of [next.days, next.dayPoints, next.dayApproved]) {
    for (const d of Object.keys(rec)) if (d < cutoff) delete rec[d];
  }
  return next;
}
function statsFromItems(memberId, items, today) {
  return items.filter((i) => i.memberId === memberId).reduce((s, i) => applyItemToStats(s, i, 1, today), emptyStats(memberId));
}
function workLevel(points) {
  let idx = 0;
  WORK_LEVELS.forEach((l, i) => {
    if (points >= l.minPoints) idx = i;
  });
  const current = WORK_LEVELS[idx];
  const next = WORK_LEVELS[idx + 1] ?? null;
  const progress = next ? Math.min(1, Math.max(0, (points - current.minPoints) / (next.minPoints - current.minPoints))) : 1;
  return { current, next, progress };
}
function workStreak(days, today) {
  let day = days[today] ? today : addDaysToDateStr(today, -1);
  let streak = 0;
  while (days[day]) {
    streak += 1;
    day = addDaysToDateStr(day, -1);
  }
  return streak;
}
function weekStart(date) {
  const ms = parseDateUtc(date);
  if (Number.isNaN(ms)) return date;
  const dow = new Date(ms).getUTCDay();
  return addDaysToDateStr(date, -((dow + 6) % 7));
}
function monthEnd(date) {
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}
function boardWindow(s, today) {
  if (s.cadence !== "ongoing") return { from: s.startDate, to: s.endDate };
  const from = s.period === "month" ? `${today.slice(0, 7)}-01` : weekStart(today);
  const to = s.period === "month" ? monthEnd(today) : addDaysToDateStr(from, 6);
  return { from: from < s.startDate ? s.startDate : from, to };
}
function sprintStatus(s, today) {
  if (today < s.startDate) return "upcoming";
  if (s.cadence === "ongoing") return s.archived ? "ended" : "active";
  if (today > s.endDate) return "ended";
  return "active";
}
function sumRange(rec, from, to) {
  let n = 0;
  for (const [d, v] of Object.entries(rec)) if (d >= from && d <= to) n += v;
  return n;
}
function countRange(rec, from, to) {
  let n = 0;
  for (const [d, v] of Object.entries(rec)) if (d >= from && d <= to && v > 0) n += 1;
  return n;
}
function summarizeSprint(sprint, allStats, today = getLocalDateString(), windowOverride) {
  const status = sprintStatus(sprint, today);
  const { from, to } = windowOverride ?? boardWindow(sprint, today);
  const totalDays = getCampaignTotalDays(from, to);
  const lastDay = windowOverride || status === "ended" && sprint.cadence !== "ongoing" ? to : today;
  const dayNumber = status === "upcoming" ? 0 : Math.min(totalDays, getDayNumberForDate(from, lastDay));
  const byId = new Map(allStats.map((s) => [s.memberId, normalizeStats(s)]));
  const rules = sprint.rules || {};
  const rows = sprint.members.filter((m) => m.role === "member").map((member) => {
    const st = byId.get(member.id) ?? emptyStats(member.id);
    const points = sumRange(st.dayPoints, from, to);
    const approvedCount = sumRange(st.dayApproved, from, to);
    const activeDays = countRange(st.days, from, to);
    const streak = workStreak(st.days, lastDay);
    const qualifies = activeDays >= (rules.minActiveDays || 0) && approvedCount >= (rules.minApproved || 0);
    const badges = [];
    if (st.approvedCount > 0) badges.push("first-approval");
    if (streak >= 3) badges.push("on-a-roll");
    if (dayNumber >= 3 && activeDays >= dayNumber) badges.push("full-sprint");
    if (Object.keys(st.byType).length >= 3) badges.push("all-rounder");
    const row = {
      member,
      rank: 0,
      points,
      allTimePoints: st.approvedPoints,
      pendingCount: st.pendingCount,
      pendingPoints: st.pendingPoints,
      approvedCount,
      activeDays,
      streak,
      loggedToday: Boolean(st.days[today]),
      qualifies,
      level: workLevel(st.approvedPoints),
      badges
    };
    return row;
  });
  rows.sort(
    (a, b) => Number(b.qualifies) - Number(a.qualifies) || b.points - a.points || b.approvedCount - a.approvedCount || a.member.name.localeCompare(b.member.name)
  );
  let prev = null;
  rows.forEach((r, i) => {
    r.rank = prev && prev.points === r.points && prev.qualifies === r.qualifies ? prev.rank : i + 1;
    if (r.rank <= 3 && r.points > 0 && r.qualifies) r.badges.push("top-three");
    prev = r;
  });
  const teamMap = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!r.member.team) continue;
    const t = teamMap.get(r.member.team) ?? { points: 0, members: 0 };
    t.points += r.points;
    t.members += 1;
    teamMap.set(r.member.team, t);
  }
  return {
    from,
    to,
    totalDays,
    dayNumber,
    status,
    totalPoints: rows.reduce((n, r) => n + r.points, 0),
    totalApproved: rows.reduce((n, r) => n + r.approvedCount, 0),
    totalPending: rows.reduce((n, r) => n + r.pendingCount, 0),
    totalPendingPoints: rows.reduce((n, r) => n + r.pendingPoints, 0),
    activeToday: rows.filter((r) => r.loggedToday).length,
    standings: rows,
    teams: [...teamMap.entries()].map(([team, t]) => ({ team, ...t })).sort((a, b) => b.points - a.points)
  };
}
var DEFAULT_CLOSE_GRACE_DAYS = 3;
function periodKey(s, date) {
  if (s.cadence !== "ongoing") return "sprint";
  return s.period === "month" ? date.slice(0, 7) : `w-${weekStart(date)}`;
}
function periodsDueToClose(s, today, closedKeys) {
  const grace = s.rules?.closeGraceDays ?? DEFAULT_CLOSE_GRACE_DAYS;
  const settled = (to) => addDaysToDateStr(to, grace) < today;
  if (s.cadence !== "ongoing") {
    return !closedKeys.has("sprint") && s.endDate && settled(s.endDate) ? [{ key: "sprint", from: s.startDate, to: s.endDate }] : [];
  }
  const due = [];
  let cursor = addDaysToDateStr(boardWindow({ ...s, cadence: "ongoing" }, today).from, -1);
  for (let i = 0; i < 12 && cursor >= s.startDate; i += 1) {
    const w = boardWindow({ ...s, cadence: "ongoing" }, cursor);
    const key = periodKey(s, cursor);
    if (!closedKeys.has(key) && settled(w.to)) due.push({ key, ...w });
    cursor = addDaysToDateStr(w.from, -1);
  }
  return due.reverse();
}
function isDateOpen(s, date, closedKeys) {
  return !closedKeys.has(periodKey(s, date));
}
function buildPeriodRecord(sprint, allStats, window2, closedBy, today = getLocalDateString()) {
  const summary = summarizeSprint(sprint, allStats, today, window2);
  return {
    key: window2.key,
    from: window2.from,
    to: window2.to,
    closedAt: (/* @__PURE__ */ new Date()).toISOString(),
    closedBy,
    totalPoints: summary.totalPoints,
    totalApproved: summary.totalApproved,
    pendingAtClose: summary.totalPending,
    results: summary.standings.map((r) => ({
      memberId: r.member.id,
      name: r.member.name,
      ...r.member.team ? { team: r.member.team } : {},
      rank: r.rank,
      points: r.points,
      approvedCount: r.approvedCount,
      activeDays: r.activeDays,
      qualifies: r.qualifies,
      allTimePoints: r.allTimePoints
    }))
  };
}
function isAssignedTo(task, memberId, department) {
  return Boolean(task.forEveryone) || task.assigneeIds.includes(memberId) || Boolean(department && task.departments?.includes(department));
}
function suggestedTaskPoints(task, quantity, approvedBefore = 0) {
  if (!task.target) return task.points;
  const bonus = task.completionBonus && approvedBefore < task.target && approvedBefore + quantity >= task.target ? task.completionBonus : 0;
  return task.points * quantity + bonus;
}
function taskOccurrence(task, date) {
  switch (task.repeat) {
    case "daily":
      return date;
    case "weekdays": {
      const dow = new Date(parseDateUtc(date)).getUTCDay();
      return dow === 0 || dow === 6 ? null : date;
    }
    case "weekly":
      return `w-${weekStart(date)}`;
    default:
      return "once";
  }
}
function taskItemId(taskId, memberId, occurrence) {
  return `t_${taskId}_${memberId}_${occurrence}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 300);
}
function isTaskOverdue(task, today) {
  return task.repeat === "none" && Boolean(task.dueDate) && today > task.dueDate;
}

// src/lib/workTemplates.ts
var WORK_TEMPLATES = [
  {
    id: "support",
    name: "Customer support",
    blurb: "Tickets, calls and happy customers.",
    art: "headset",
    workTypes: [
      { label: "Ticket resolved", points: 10, hint: "Paste the ticket link", icon: "ticket" },
      { label: "Call handled", points: 8, icon: "phone" },
      { label: "Escalation solved", points: 25, hint: "What was the issue?", requiresEvidence: true, icon: "flame" },
      { label: "5-star rating", points: 15, requiresEvidence: true, icon: "star" },
      { label: "Help article written", points: 30, icon: "book" }
    ],
    rules: { minActiveDays: 0, minApproved: 0 }
  },
  {
    id: "sales",
    name: "Sales & outreach",
    blurb: "Calls, meetings, demos and deals.",
    art: "handshake",
    workTypes: [
      { label: "Prospect call", points: 5, icon: "phone" },
      { label: "Meeting booked", points: 20, icon: "calendar" },
      { label: "Demo given", points: 30, icon: "presentation" },
      { label: "Deal closed", points: 100, requiresEvidence: true, icon: "trophy" },
      { label: "Referral brought in", points: 40, icon: "users" }
    ],
    rules: { minActiveDays: 0, minApproved: 0 }
  },
  {
    id: "content",
    name: "Content & social",
    blurb: "Posts, videos, designs and articles.",
    art: "megaphone",
    workTypes: [
      { label: "Post published", points: 10, hint: "Link the post", requiresEvidence: true, icon: "send" },
      { label: "Design made", points: 15, requiresEvidence: true, icon: "palette" },
      { label: "Video made", points: 40, requiresEvidence: true, icon: "video" },
      { label: "Article written", points: 35, requiresEvidence: true, icon: "book" },
      { label: "Idea pitched", points: 5, icon: "lightbulb" }
    ],
    rules: { minActiveDays: 0, minApproved: 0 }
  },
  {
    id: "interns",
    name: "Interns & trainees",
    blurb: "Tasks, learning and showing up.",
    art: "graduate",
    workTypes: [
      { label: "Task completed", points: 10, icon: "check" },
      { label: "Course or module done", points: 20, requiresEvidence: true, icon: "graduation" },
      { label: "Presentation given", points: 30, icon: "presentation" },
      { label: "Helped a teammate", points: 5, icon: "heart" },
      { label: "Daily report sent", points: 3, icon: "clipboard" }
    ],
    rules: { minActiveDays: 0, minApproved: 0 }
  },
  {
    id: "operations",
    name: "Operations",
    blurb: "Orders, deliveries, checks and fixes.",
    art: "boxes",
    workTypes: [
      { label: "Order processed", points: 5, icon: "package" },
      { label: "Delivery completed", points: 10, icon: "truck" },
      { label: "Quality check done", points: 8, icon: "check" },
      { label: "Problem fixed", points: 25, hint: "What did you fix?", icon: "wrench" },
      { label: "Process improved", points: 40, icon: "lightbulb" }
    ],
    rules: { minActiveDays: 0, minApproved: 0 }
  },
  {
    id: "blank",
    name: "Start from scratch",
    blurb: "Make your own work types.",
    art: "sparkle",
    workTypes: [{ label: "Task completed", points: 10, icon: "check" }],
    rules: { minActiveDays: 0, minApproved: 0 }
  }
];
function findWorkTemplate(id) {
  return WORK_TEMPLATES.find((t) => t.id === id);
}

// server/workStorage.ts
import fs2 from "node:fs";
import path2 from "node:path";
var WorkError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
var clean = (value) => JSON.parse(JSON.stringify(value));
var byNewest = (a, b) => b.createdAt.localeCompare(a.createdAt);
function matchesFilter(item, f) {
  if (f.memberId && item.memberId !== f.memberId) return false;
  if (f.status && item.status !== f.status) return false;
  if (f.taskId && item.taskId !== f.taskId) return false;
  if (f.from && item.date < f.from) return false;
  if (f.to && item.date > f.to) return false;
  return true;
}
var MAX_LIST = 1e3;
var SPRINTS = "workSprints";
function createFirestoreWorkStorage(db) {
  const sprintRef = (id) => db.collection(SPRINTS).doc(id);
  const sub = (id, name) => sprintRef(id).collection(name);
  const toSprintDoc = (s) => clean({ ...s, canManage: void 0, inviteKey: normalizeInviteCode(s.inviteCode) });
  const fromSprintDoc = (d) => {
    if (!d.exists) return null;
    const { inviteKey: _k, ...rest } = d.data();
    return rest;
  };
  return {
    kind: "firestore",
    async getSprint(id) {
      return fromSprintDoc(await sprintRef(id).get());
    },
    async findSprintByInvite(code) {
      const key = normalizeInviteCode(code);
      if (!key) return null;
      const snap = await db.collection(SPRINTS).where("inviteKey", "==", key).limit(1).get();
      return snap.empty ? null : fromSprintDoc(snap.docs[0]);
    },
    async listSprintsByCompany(companyId) {
      const snap = await db.collection(SPRINTS).where("companyId", "==", companyId).get();
      return snap.docs.map((d) => fromSprintDoc(d)).sort(byNewest);
    },
    async listSprintsByMember(uid) {
      const snap = await db.collection(SPRINTS).where("memberIds", "array-contains", uid).get();
      return snap.docs.map((d) => fromSprintDoc(d)).sort(byNewest);
    },
    async createSprint(sprint) {
      await sprintRef(sprint.id).create(toSprintDoc(sprint));
    },
    async updateSprint(id, fn2) {
      return db.runTransaction(async (tx) => {
        const current = fromSprintDoc(await tx.get(sprintRef(id)));
        if (!current) return null;
        const next = fn2(current);
        if (!next) return current;
        tx.set(sprintRef(id), toSprintDoc(next));
        return next;
      });
    },
    async deleteSprint(id) {
      const ref = sprintRef(id);
      if (!(await ref.get()).exists) return false;
      await db.recursiveDelete(ref);
      return true;
    },
    async getItem(sprintId, itemId) {
      const d = await sub(sprintId, "items").doc(itemId).get();
      return d.exists ? d.data() : null;
    },
    async listItems(sprintId, f = {}) {
      let q2 = sub(sprintId, "items");
      if (f.memberId) q2 = q2.where("memberId", "==", f.memberId);
      if (f.status) q2 = q2.where("status", "==", f.status);
      if (f.taskId) q2 = q2.where("taskId", "==", f.taskId);
      const snap = await q2.get();
      const out = snap.docs.map((d) => d.data()).filter((i) => matchesFilter(i, f)).sort(byNewest);
      return f.limit ? out.slice(0, Math.min(f.limit, MAX_LIST)) : out;
    },
    async mutateItem(sprintId, itemId, memberId, fn2, applyStats) {
      const itemRef = sub(sprintId, "items").doc(itemId);
      const statsRef = sub(sprintId, "stats").doc(memberId);
      return db.runTransaction(async (tx) => {
        const [iSnap, sSnap] = await tx.getAll(itemRef, statsRef);
        const before = iSnap.exists ? iSnap.data() : null;
        const stats = sSnap.exists ? normalizeStats(sSnap.data()) : emptyStats(memberId);
        const after = fn2(before, stats);
        if (after) tx.set(itemRef, clean(after));
        else if (before) tx.delete(itemRef);
        tx.set(statsRef, clean(applyStats(stats, before, after)));
        return after;
      });
    },
    async listStats(sprintId) {
      const snap = await sub(sprintId, "stats").get();
      return snap.docs.map((d) => normalizeStats(d.data()));
    },
    async getStats(sprintId, memberId) {
      const d = await sub(sprintId, "stats").doc(memberId).get();
      return d.exists ? normalizeStats(d.data()) : emptyStats(memberId);
    },
    async replaceStats(sprintId, stats) {
      const existing = await sub(sprintId, "stats").get();
      const batch = db.batch();
      const keep = new Set(stats.map((s) => s.memberId));
      existing.docs.forEach((d) => {
        if (!keep.has(d.id)) batch.delete(d.ref);
      });
      stats.forEach((s) => batch.set(sub(sprintId, "stats").doc(s.memberId), clean(s)));
      await batch.commit();
    },
    async listTasks(sprintId) {
      const snap = await sub(sprintId, "tasks").get();
      return snap.docs.map((d) => d.data()).sort(byNewest);
    },
    async getTask(sprintId, taskId) {
      const d = await sub(sprintId, "tasks").doc(taskId).get();
      return d.exists ? d.data() : null;
    },
    async saveTask(task) {
      await sub(task.sprintId, "tasks").doc(task.id).set(clean(task));
    },
    async deleteTask(sprintId, taskId) {
      const ref = sub(sprintId, "tasks").doc(taskId);
      if (!(await ref.get()).exists) return false;
      await ref.delete();
      return true;
    },
    async listPeriods(sprintId) {
      const snap = await sub(sprintId, "periods").get();
      return snap.docs.map((d) => d.data()).sort((a, b) => b.from.localeCompare(a.from));
    },
    async savePeriod(sprintId, record, overwrite = false) {
      const ref = sub(sprintId, "periods").doc(record.key);
      if (overwrite) {
        await ref.set(clean(record));
        return true;
      }
      try {
        await ref.create(clean(record));
        return true;
      } catch {
        return false;
      }
    }
  };
}
function createLocalWorkStorage(file) {
  const read = () => {
    try {
      return fs2.existsSync(file) ? JSON.parse(fs2.readFileSync(file, "utf-8")) : {};
    } catch {
      return {};
    }
  };
  const write = (all) => fs2.writeFileSync(file, JSON.stringify(all, null, 2), "utf-8");
  const edit = (fn2) => {
    const all = read();
    const out = fn2(all);
    write(all);
    return out;
  };
  const sprints = () => Object.values(read()).map((b) => b.sprint);
  const board = (all, id) => {
    const b = all[id];
    if (!b) throw new WorkError(404, "Board not found");
    return b;
  };
  return {
    kind: "local-file",
    async getSprint(id) {
      return read()[id]?.sprint ?? null;
    },
    async findSprintByInvite(code) {
      const key = normalizeInviteCode(code);
      return sprints().find((s) => key && normalizeInviteCode(s.inviteCode) === key) ?? null;
    },
    async listSprintsByCompany(companyId) {
      return sprints().filter((s) => s.companyId === companyId).sort(byNewest);
    },
    async listSprintsByMember(uid) {
      return sprints().filter((s) => s.memberIds.includes(uid)).sort(byNewest);
    },
    async createSprint(sprint) {
      edit((all) => {
        if (all[sprint.id]) throw new WorkError(409, "Board already exists");
        all[sprint.id] = { sprint: clean(sprint), items: {}, stats: {}, tasks: {}, periods: {} };
      });
    },
    async updateSprint(id, fn2) {
      return edit((all) => {
        const b = all[id];
        if (!b) return null;
        const next = fn2(b.sprint);
        if (next) b.sprint = clean({ ...next, canManage: void 0 });
        return next ?? b.sprint;
      });
    },
    async deleteSprint(id) {
      return edit((all) => {
        if (!all[id]) return false;
        delete all[id];
        return true;
      });
    },
    async getItem(sprintId, itemId) {
      return read()[sprintId]?.items[itemId] ?? null;
    },
    async listItems(sprintId, f = {}) {
      const out = Object.values(read()[sprintId]?.items ?? {}).filter((i) => matchesFilter(i, f)).sort(byNewest);
      return f.limit ? out.slice(0, Math.min(f.limit, MAX_LIST)) : out;
    },
    async mutateItem(sprintId, itemId, memberId, fn2, applyStats) {
      return edit((all) => {
        const b = board(all, sprintId);
        const before = b.items[itemId] ?? null;
        const stats = b.stats[memberId] ? normalizeStats(b.stats[memberId]) : emptyStats(memberId);
        const after = fn2(before, stats);
        if (after) b.items[itemId] = clean(after);
        else delete b.items[itemId];
        b.stats[memberId] = applyStats(stats, before, after);
        return after;
      });
    },
    async listStats(sprintId) {
      return Object.values(read()[sprintId]?.stats ?? {}).map(normalizeStats);
    },
    async getStats(sprintId, memberId) {
      const s = read()[sprintId]?.stats[memberId];
      return s ? normalizeStats(s) : emptyStats(memberId);
    },
    async replaceStats(sprintId, stats) {
      edit((all) => {
        board(all, sprintId).stats = Object.fromEntries(stats.map((s) => [s.memberId, s]));
      });
    },
    async listTasks(sprintId) {
      return Object.values(read()[sprintId]?.tasks ?? {}).sort(byNewest);
    },
    async getTask(sprintId, taskId) {
      return read()[sprintId]?.tasks[taskId] ?? null;
    },
    async saveTask(task) {
      edit((all) => {
        board(all, task.sprintId).tasks[task.id] = clean(task);
      });
    },
    async deleteTask(sprintId, taskId) {
      return edit((all) => {
        const b = all[sprintId];
        if (!b?.tasks[taskId]) return false;
        delete b.tasks[taskId];
        return true;
      });
    },
    async listPeriods(sprintId) {
      return Object.values(read()[sprintId]?.periods ?? {}).sort(
        (a, b) => b.from.localeCompare(a.from)
      );
    },
    async savePeriod(sprintId, record, overwrite = false) {
      return edit((all) => {
        const b = board(all, sprintId);
        if (b.periods[record.key] && !overwrite) return false;
        b.periods[record.key] = clean(record);
        return true;
      });
    }
  };
}
var workStoragePromise = null;
function getWorkStorage(projectId) {
  if (!workStoragePromise) {
    workStoragePromise = (async () => {
      const base = await getStorage(projectId);
      if (base.kind === "firestore") {
        const { getApp } = await import("firebase-admin/app");
        const { getFirestore } = await import("firebase-admin/firestore");
        return createFirestoreWorkStorage(getFirestore(getApp("testpool-server")));
      }
      return createLocalWorkStorage(path2.resolve(process.cwd(), ".testpool-work.json"));
    })();
    workStoragePromise.catch(() => {
      workStoragePromise = null;
    });
  }
  return workStoragePromise;
}

// server/googleDrive.ts
import crypto from "node:crypto";
var OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
var OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
var OAUTH_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
var DRIVE_API = "https://www.googleapis.com/drive/v3";
var DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
var FOLDER_MIME = "application/vnd.google-apps.folder";
var COMPANY_DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "openid",
  "email"
];
var MAX_EVIDENCE_BYTES = 250 * 1024 * 1024;
function getOAuthConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || "";
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
var DriveAuthError = class extends Error {
};
function keyFrom(secret) {
  return crypto.createHash("sha256").update(`tp-drive:${secret}`).digest();
}
function encryptSecret(plain, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, enc].map((p) => typeof p === "string" ? p : p.toString("base64url")).join(".");
}
function decryptSecret(sealed, secret) {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Bad sealed secret");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    keyFrom(secret),
    Buffer.from(iv, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(enc, "base64url")),
    decipher.final()
  ]).toString("utf8");
}
function signPayload(data, secret) {
  const body = Buffer.from(JSON.stringify(data)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifyPayload(token, secret) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return typeof data.exp === "number" && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}
function buildConsentUrl(cfg, redirectUri, state) {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: COMPANY_DRIVE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    // always return a refresh token
    include_granted_scopes: "true",
    state
  });
  return `${OAUTH_AUTH_URL}?${params.toString()}`;
}
async function exchangeCode(cfg, code, redirectUri) {
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.refresh_token || !data.access_token) {
    const err = new Error(
      `Google token exchange failed: ${String(data.error || res.status)} ${String(data.error_description || "")}`
    );
    err.code = String(data.error || `http_${res.status}`);
    throw err;
  }
  let email = "";
  try {
    const payload = String(data.id_token || "").split(".")[1] || "";
    email = String(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).email || "");
  } catch {
  }
  return {
    refreshToken: String(data.refresh_token),
    accessToken: String(data.access_token),
    expiresIn: Number(data.expires_in || 3600),
    email,
    scope: String(data.scope || "")
  };
}
async function refreshAccessToken(cfg, refreshToken) {
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    if (data.error === "invalid_grant") {
      throw new DriveAuthError("Company Drive access was removed. Reconnect it.");
    }
    throw new Error(`Could not reach Google Drive (${String(data.error || res.status)})`);
  }
  return { accessToken: String(data.access_token), expiresIn: Number(data.expires_in || 3600) };
}
async function revokeToken(token) {
  try {
    await fetch(OAUTH_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token })
    });
  } catch {
  }
}
var folderCache = /* @__PURE__ */ new Map();
var folderLocks = /* @__PURE__ */ new Map();
var FOLDER_CACHE_MS = 10 * 60 * 1e3;
function clearFolderCache() {
  folderCache.clear();
}
function q(value) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}
function safeDriveName(name, max = 120) {
  return name.replace(/[\u0000-\u001f\\/]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || "evidence";
}
var DriveClient = class {
  constructor(getToken) {
    this.getToken = getToken;
  }
  /** The current bearer token, for API calls outside the Drive endpoints. */
  async getAccessToken() {
    return this.getToken();
  }
  async call(url, init = {}) {
    const token = await this.getToken();
    const res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...init.body ? { "Content-Type": "application/json" } : {},
        ...init.headers || {}
      }
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`Drive ${res.status}: ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  }
  async findFolderByKey(key) {
    const query = `appProperties has { key='tpKey' and value='${q(key)}' } and mimeType='${FOLDER_MIME}' and trashed=false`;
    const data = await this.call(
      `${DRIVE_API}/files?${new URLSearchParams({ q: query, fields: "files(id)", pageSize: "1", spaces: "drive" })}`
    );
    return data.files?.[0]?.id ?? null;
  }
  async createFolder(name, parentId, key) {
    const data = await this.call(`${DRIVE_API}/files?fields=id`, {
      method: "POST",
      body: JSON.stringify({
        name: safeDriveName(name),
        mimeType: FOLDER_MIME,
        ...parentId ? { parents: [parentId] } : {},
        appProperties: { tpKey: key }
      })
    });
    return data.id;
  }
  /** Find-or-create a folder by key; serialised per key to avoid duplicates. */
  async ensureFolder(key, name, parentId) {
    const cached = folderCache.get(key);
    if (cached && Date.now() - cached.at < FOLDER_CACHE_MS) return cached.id;
    const pending = folderLocks.get(key);
    if (pending) return pending;
    const p = (async () => {
      const id = await this.findFolderByKey(key) ?? await this.createFolder(name, parentId, key);
      folderCache.set(key, { id, at: Date.now() });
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
  async createUploadSession(opts) {
    const token = await this.getToken();
    const res = await fetch(
      `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": opts.mimeType,
          "X-Upload-Content-Length": String(opts.size),
          ...opts.origin ? { Origin: opts.origin } : {}
        },
        body: JSON.stringify({
          name: safeDriveName(opts.name),
          parents: [opts.parentId],
          appProperties: opts.appProperties
        })
      }
    );
    const location = res.headers.get("location");
    if (!res.ok || !location) {
      const text = await res.text().catch(() => "");
      throw new Error(`Drive upload could not start (${res.status}): ${text.slice(0, 200)}`);
    }
    return location;
  }
  /** Give someone edit access to a folder TestPool created (e.g. a co-admin). */
  async shareWith(fileId, email) {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=true&fields=id`,
      { method: "POST", body: JSON.stringify({ role: "writer", type: "user", emailAddress: email }) }
    );
  }
  /** Give someone read access to one file TestPool created (e.g. an assigned tester). */
  async shareReader(fileId, email) {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&fields=id`,
      { method: "POST", body: JSON.stringify({ role: "reader", type: "user", emailAddress: email }) }
    );
  }
  /**
   * Anyone-with-the-link read access. Assignment attachments use this too, so
   * a tester can open them even when their browser Google account differs
   * from the email on file (the link itself is only shown to that tester).
   */
  async shareAnyoneReader(fileId) {
    await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&fields=id`,
      { method: "POST", body: JSON.stringify({ role: "reader", type: "anyone" }) }
    );
  }
  /** Create an empty Google Sheet inside a folder; returns its id. */
  async createSpreadsheetIn(name, parentId, key) {
    const data = await this.call(`${DRIVE_API}/files?fields=id`, {
      method: "POST",
      body: JSON.stringify({
        name: safeDriveName(name),
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [parentId],
        appProperties: { tpKey: key }
      })
    });
    return data.id;
  }
  /** A file TestPool created, found by its key (not trashed), or null. */
  async findFileByKey(key) {
    const query = `appProperties has { key='tpKey' and value='${q(key)}' } and trashed=false`;
    const data = await this.call(
      `${DRIVE_API}/files?${new URLSearchParams({ q: query, fields: "files(id)", pageSize: "1", spaces: "drive" })}`
    );
    return data.files?.[0]?.id ?? null;
  }
  /** Move a file or folder (and everything in it) to the Drive trash. */
  async trashFile(fileId) {
    await this.call(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: "PATCH",
      body: JSON.stringify({ trashed: true })
    });
  }
  /** Remove a person's access (by email) from a folder TestPool created. */
  async unshareWith(fileId, email) {
    const data = await this.call(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,emailAddress,role)`
    );
    const target = email.toLowerCase();
    for (const perm of data.permissions ?? []) {
      if (perm.role !== "owner" && perm.emailAddress?.toLowerCase() === target) {
        const token = await this.getToken();
        await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions/${perm.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` }
        });
      }
    }
  }
  getFile(id) {
    return this.call(
      `${DRIVE_API}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,size,parents,trashed,webViewLink,appProperties`
    );
  }
  updateFile(id, patch, move) {
    const params = new URLSearchParams({ fields: "id,name,parents" });
    if (move) {
      params.set("addParents", move.addParent);
      if (move.removeParent) params.set("removeParents", move.removeParent);
    }
    return this.call(`${DRIVE_API}/files/${encodeURIComponent(id)}?${params}`, {
      method: "PATCH",
      body: JSON.stringify({
        ...patch.name ? { name: safeDriveName(patch.name, 180) } : {},
        ...patch.appProperties ? { appProperties: patch.appProperties } : {}
      })
    });
  }
};
var evidenceFolders = {
  root: (ownerUid) => ({ key: `root:${ownerUid}`, name: "TestPool" }),
  campaign: (c) => ({
    key: `camp:${c.id}`,
    name: `${c.name} (${c.startDate} \u2192 ${c.endDate})`
  }),
  tester: (campaignId, testerUid, testerName) => ({
    key: `tester:${campaignId}:${testerUid}`,
    name: testerName || "Tester"
  }),
  day: (campaignId, testerUid, dayNumber, date) => ({
    key: `day:${campaignId}:${testerUid}:${dayNumber}`,
    name: `Day ${dayNumber} \xB7 ${date}`
  })
};
function driveFileUrl(id) {
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}
function driveFolderUrl(id) {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
}
function isGoogleUploadSessionUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "www.googleapis.com" && u.pathname.startsWith("/upload/drive/v3/files") && u.searchParams.get("uploadType") === "resumable" && u.searchParams.has("upload_id");
  } catch {
    return false;
  }
}

// src/lib/fixStatus.ts
var FIX_STATUSES = ["in_progress", "retest", "closed"];
var FIX_STATUS_LABEL = {
  in_progress: "Correction in progress",
  retest: "Fixed \u2013 requires retesting",
  closed: "Corrected and finalised"
};
function fixStatusLabel(s) {
  return s ? FIX_STATUS_LABEL[s] : "No fix status";
}
function isFixStatus(v) {
  return typeof v === "string" && FIX_STATUSES.includes(v);
}

// src/lib/sheetValues.ts
var QAT_SHEET_HEADER = [
  "Date",
  "QAT Name",
  "QAT Count",
  "QAT Brought Forward",
  "Additions",
  "Available",
  "Logged",
  "Waiting Review",
  "QAT Done",
  "Own Cases",
  "Carried Forward",
  "Pass Count",
  "Fail Count",
  "Improvement Count",
  "Remark",
  "Pts Earned",
  "Percentage Completion",
  // Running totals up to that day, so each tester's newest row is where they stand now.
  "Done So Far",
  "Assigned Done So Far",
  "Pass So Far",
  "Fail So Far",
  "Improvement So Far",
  "Own Cases So Far",
  "Pts So Far"
];
function buildQatRows(campaign, today = getLocalDateString()) {
  const latest = [
    today,
    ...campaign.logs.map((l) => l.date),
    ...Object.values(campaign.assignments ?? {}).flatMap((a) => (a?.tasks ?? []).map((t) => t.assignedOn ?? ""))
  ].reduce((a, b) => b > a ? b : a);
  const last = campaign.endDate && campaign.endDate < latest ? campaign.endDate : latest;
  const rows = [QAT_SHEET_HEADER];
  const days = [];
  for (let d = campaign.startDate, n = 0; d <= last && n < 400; d = addDaysToDateStr(d, 1), n++) days.push(d);
  const byDay = qatRowsForDays(campaign, days);
  for (const d of days) {
    for (const r of byDay.get(d) ?? []) {
      rows.push([
        d,
        r.name,
        r.qatCount,
        r.broughtForward,
        r.additions,
        r.available,
        r.logged,
        r.waiting,
        r.done,
        r.extras,
        r.carriedForward,
        r.pass,
        r.fail,
        r.improvement,
        r.remark,
        r.points,
        r.completion === null ? "" : `${r.completion}%`,
        r.allDoneToDate,
        r.doneToDate,
        r.passToDate,
        r.failToDate,
        r.improvementToDate,
        r.extrasToDate,
        r.pointsToDate
      ]);
    }
  }
  return rows;
}
function buildCaseRows(campaign) {
  const rows = [
    ["Case ID", "Title", "Module", "Tester", "Assigned On", "Source", "Source document", "Checked against document", "Quote from document", "Status", "Result", "Done On", "Log #"]
  ];
  const whenLogged = campaign.qatDoneWhenLogged === true;
  for (const t of campaign.testers) {
    if (t.role === "admin") continue;
    const L = qatLedger(campaign, t.id);
    for (const task of L.tasks) {
      const key = `task:${task.id}`;
      const done = L.done.get(key);
      const approved = L.approved.get(key);
      const mine = L.logs.filter((e) => e.key === key);
      const waiting = mine.find((e) => e.log.reviewStatus === "pending");
      const sent = mine.find((e) => e.log.reviewStatus === "changes");
      const status = done ? whenLogged ? approved ? "Done \u2014 approved" : "Done \u2014 in review" : "Done" : waiting ? "Waiting review" : sent ? "Sent back" : "To do";
      const record = campaign.importHistory?.find((r) => r.id === task.importId);
      rows.push([
        task.caseId || "",
        task.title,
        task.module || "",
        t.name,
        task.assignedOn || campaign.startDate,
        task.source === "import" ? "Imported" : "Assigned",
        record?.document ?? "",
        record ? record.verified ? "Yes" : "No" : "",
        task.quote ?? "",
        status,
        done?.result ?? "",
        done?.day ?? "",
        (done?.log ?? waiting?.log ?? sent?.log)?.testCaseId || ""
      ]);
    }
  }
  return rows;
}
function qatRoleLabel(e, result) {
  switch (e?.role) {
    case "done":
      return `QAT Done \u2014 ${result}`;
    case "own":
      return `Own case \u2014 ${result}`;
    case "repeat":
      return "Repeat \u2014 case already counted";
    case "waiting":
      return "Waiting review \u2014 not counted yet";
    case "sentBack":
      return "Sent back \u2014 not counted";
    case "rejected":
      return "Rejected \u2014 not counted";
    default:
      return "Not in QAT (admin)";
  }
}
function buildSheetValues(campaign, summary) {
  const sharingMode = campaign.sharingMode || "auto";
  const sharingLabel = sharingMode === "manual_percent" ? "Manual % Split" : sharingMode === "manual_amount" ? "Manual Amounts" : "Automatic Formula";
  const payoutsRows = [
    [
      "Rank",
      "Tester",
      "Role",
      "Days Logged",
      "Approved Logs",
      "Total Points",
      `Daily Allowance (${campaign.currency})`,
      "Share %",
      `Performance Share (${campaign.currency})`,
      `Exact Total (${campaign.currency})`,
      `Rounded Payout (${campaign.currency})`,
      "Calculation Mode"
    ],
    ...summary.standings.map((s) => [
      s.rank,
      s.tester.name,
      s.tester.role,
      s.daysLogged,
      s.casesCount,
      s.totalXp,
      Math.round(s.participationMoney),
      typeof s.manualSharePercent === "number" ? `${s.manualSharePercent}%` : "Auto",
      Math.round(s.performanceShare),
      Math.round(s.totalEarnings),
      s.roundedPayout,
      sharingLabel
    ])
  ];
  const sortedLogs = [...campaign.logs].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt)
  );
  const latestLog = sortedLogs[sortedLogs.length - 1];
  const ledgerByLog = /* @__PURE__ */ new Map();
  for (const t of campaign.testers) {
    if (t.role === "admin") continue;
    for (const e of qatLedger(campaign, t.id).logs) ledgerByLog.set(e.log.id, e);
  }
  const customFields = campaign.customFields ?? [];
  const logRows = [
    [
      "TestPool",
      "Project Name:",
      campaign.projectName || campaign.name,
      "",
      "Test Designed by:",
      latestLog?.testDesignedBy || campaign.ownerName,
      "",
      "Pre-condition",
      latestLog?.prerequisite || "See row"
    ],
    [
      "",
      "Module Name:",
      campaign.moduleName || latestLog?.moduleName || "\u2014",
      "",
      "Test Designed date:",
      latestLog?.testDesignedDate || campaign.startDate,
      "",
      "Dependencies:",
      latestLog?.dependencies || "See row"
    ],
    [
      "",
      "Release Version:",
      campaign.releaseVersion || latestLog?.releaseVersion || "v1.0",
      "",
      "Campaign Config:",
      `v${campaign.version ?? 1}`
    ],
    [
      "",
      "Shared Evidence Drive:",
      campaign.googleDriveFolderUrl || "Individual Drive links",
      "",
      "Test Execution date:",
      `${campaign.startDate} to ${campaign.endDate}`
    ],
    [],
    [
      "Test Case#",
      "Test Title",
      "Test Summary",
      "Test Steps",
      "Test Data",
      "Expected Result",
      "Post-condition",
      "Actual Result",
      "Status",
      "Review Status",
      "Fix Status",
      "Gap Register",
      "QAT Day",
      "Counts in QAT as",
      "Module Name",
      "Release Version",
      "Test Designed by",
      "Test Designed date",
      "Test Executed by",
      "Test Execution date",
      "Pre-condition",
      "Dependencies",
      "Severity",
      "Duplicate",
      "Points",
      "Google Drive Evidence",
      "Evidence Shows",
      "Log Version",
      ...customFields.map((cf) => cf.label),
      "Submitted At"
    ],
    ...sortedLogs.map((l) => [
      l.testCaseId,
      l.testTitle || "",
      l.description,
      l.steps,
      l.inputs,
      l.expectedOutput,
      l.postCondition || "",
      l.actualOutput,
      l.testResult,
      LOG_STAGE_LABEL[logStage(l)],
      l.fixStatus ? FIX_STATUS_LABEL[l.fixStatus] : "",
      l.gap ? `${l.gap.phase ? `Phase ${l.gap.phase}: ` : ""}${l.gap.ref}` : l.testResult === "Fail" ? "Not in register" : "",
      ledgerByLog.get(l.id)?.day ?? "",
      qatRoleLabel(ledgerByLog.get(l.id), l.testResult === "Pass" ? "Pass" : l.severity === "Improvement" ? "Improvement" : "Fail"),
      l.moduleName || campaign.moduleName || "",
      l.releaseVersion || campaign.releaseVersion || "",
      l.testDesignedBy || l.testerName,
      l.testDesignedDate || l.date,
      l.testerName,
      l.date,
      l.prerequisite,
      l.dependencies || "",
      l.severity,
      l.isDuplicate ? "YES" : "NO",
      calculateLogXp(l.testResult, l.severity, l.isDuplicate, campaign.pointsConfig, l.manualXp),
      [
        l.screenshotUrl || "",
        ...(l.evidenceFiles || []).slice(1).map(
          (f) => f.fileId ? `https://drive.google.com/file/d/${encodeURIComponent(f.fileId)}/view` : ""
        )
      ].filter(Boolean).join(" "),
      l.evidenceNote || "",
      `v${l.version ?? 1}`,
      ...customFields.map((cf) => l.customValues?.[cf.id] ?? ""),
      l.createdAt
    ])
  ];
  const p = campaign.pointsConfig;
  const rulesRows = [
    ["Setting", "Value"],
    ["Campaign Name", campaign.name],
    ["Campaign Version", `v${campaign.version ?? 1}`],
    ["Project Name", campaign.projectName || campaign.name],
    ["Module Name", campaign.moduleName || "\u2014"],
    ["Release Version", campaign.releaseVersion || "v1.0"],
    ["Shared Evidence Drive", campaign.googleDriveFolderUrl || "Not linked"],
    ["Custom Fields Count", customFields.length],
    ["Sharing Mode", sharingLabel],
    ["Invite Code", campaign.inviteCode],
    ["Dates", `${campaign.startDate} to ${campaign.endDate}`],
    ["Team Pool (Offline)", formatCurrencyExact(campaign.totalPool, campaign.currency)],
    [
      "Daily Allowance",
      campaign.allowanceMode === "shared" && (campaign.dailyPot ?? 0) > 0 ? `${formatCurrencyExact(campaign.dailyPot ?? 0, campaign.currency)} daily pot, shared by that day's loggers` : formatCurrencyExact(campaign.dailyRate, campaign.currency)
    ],
    [
      "Max Participation",
      formatCurrencyExact(campaign.maxParticipation, campaign.currency)
    ],
    ["Full-Sprint Bonus Pts", campaign.streakBonus],
    ["Min Days to Qualify", campaign.minDaysToQualify],
    ["Rounding Step", campaign.roundingStep],
    ["Critical (Full / Dup)", `${p.criticalFull} / ${p.criticalDup}`],
    ["Major (Full / Dup)", `${p.majorFull} / ${p.majorDup}`],
    ["Improvement (Full / Dup)", `${p.improvementFull} / ${p.improvementDup}`],
    ["Minor (Full / Dup)", `${p.minorFull} / ${p.minorDup}`],
    ["Pass Pts", p.pass],
    ["Evidence required for Pass cases", campaign.requireEvidenceForPass === false ? "No (optional for Pass)" : "Yes"],
    ["QAT Done counts", campaign.qatDoneWhenLogged === true ? "When logged" : "When approved"],
    ["QAT Pts Earned counts", campaign.qatPointsWhenSubmitted === true ? "When submitted (not final)" : "When approved"],
    ["QAT Pass / Fail / Improvement", "Per case: each case in QAT Done or Own Cases, by its counting log. They add up to QAT Done + Own Cases each day"],
    ["QAT days", "Work dated before the start counts on day one, after the end on the last day; the Logs tab shows each log\u2019s QAT Day"]
  ];
  return { payoutsRows, logRows, rulesRows, qatRows: buildQatRows(campaign), caseRows: buildCaseRows(campaign) };
}

// server/googleSheets.ts
var SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
var TABS = ["Payouts", "Logs", "Rules", "QAT", "Test cases"];
function tabRange(tab, start = "A1") {
  return `'${tab.replace(/'/g, "''")}'!${start}`;
}
function campaignTabPrefix(name) {
  return name.replace(/[\[\]:*?/\\]+/g, "-").trim().slice(0, 60) || "Campaign";
}
function tabsFor(prefix) {
  return prefix ? TABS.map((t) => `${prefix} \xB7 ${t}`) : TABS;
}
async function canOpenSpreadsheet(token, spreadsheetId) {
  try {
    const res = await fetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return res.ok;
  } catch {
    return false;
  }
}
async function createCampaignSpreadsheetServer(token, title) {
  const res = await fetch(SHEETS_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      properties: { title },
      sheets: TABS.map((t) => ({ properties: { title: t } }))
    })
  });
  if (!res.ok) {
    throw new Error(`Could not create a Google Sheet in the company Drive (${res.status}).`);
  }
  const data = await res.json();
  if (!data.spreadsheetId) {
    throw new Error("Google did not return a spreadsheet id.");
  }
  return {
    id: data.spreadsheetId,
    url: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`
  };
}
async function writeCampaignToSpreadsheet(spreadsheetId, token, campaign, summary, tabPrefix) {
  const auth = { Authorization: `Bearer ${token}` };
  const tabs = tabsFor(tabPrefix);
  const metaRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    { headers: auth }
  );
  if (!metaRes.ok) {
    throw new Error(`Could not open the linked Google Sheet (${metaRes.status}).`);
  }
  const meta = await metaRes.json();
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter((t) => Boolean(t))
  );
  const needed = tabs.filter((title) => !existingTitles.has(title));
  if (needed.length > 0) {
    const addRes = await fetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({
          requests: needed.map((title) => ({ addSheet: { properties: { title } } }))
        })
      }
    );
    if (!addRes.ok) {
      throw new Error(`Could not add sheet tabs (${addRes.status}).`);
    }
  }
  const clearRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ ranges: tabs.map((t) => tabRange(t, "A:AZ")) })
    }
  );
  if (!clearRes.ok) {
    throw new Error(`Could not clear the sheet before syncing (${clearRes.status}).`);
  }
  const { payoutsRows, logRows, rulesRows, qatRows, caseRows } = buildSheetValues(campaign, summary);
  const updateRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: [
          { range: tabRange(tabs[0]), values: payoutsRows },
          { range: tabRange(tabs[1]), values: logRows },
          { range: tabRange(tabs[2]), values: rulesRows },
          { range: tabRange(tabs[3]), values: qatRows },
          { range: tabRange(tabs[4]), values: caseRows }
        ]
      })
    }
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to write rows to the Google Sheet (${updateRes.status}).`);
  }
}
async function writeTabsToSpreadsheet(spreadsheetId, token, tabs) {
  const auth = { Authorization: `Bearer ${token}` };
  const base = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}`;
  const metaRes = await fetch(`${base}?fields=sheets.properties.title`, { headers: auth });
  if (!metaRes.ok) throw new Error(`Could not open the Workpool Google Sheet (${metaRes.status}).`);
  const meta = await metaRes.json();
  const existing = new Set((meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean));
  const missing = tabs.map((t) => t.title).filter((t) => !existing.has(t));
  if (missing.length) {
    const r = await fetch(`${base}:batchUpdate`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) })
    });
    if (!r.ok) throw new Error(`Could not add sheet tabs (${r.status}).`);
  }
  const clear = await fetch(`${base}/values:batchClear`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ ranges: tabs.map((t) => tabRange(t.title, "A:AZ")) })
  });
  if (!clear.ok) throw new Error(`Could not clear the sheet before writing (${clear.status}).`);
  const write = await fetch(`${base}/values:batchUpdate`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      data: tabs.map((t) => ({ range: tabRange(t.title), values: t.rows }))
    })
  });
  if (!write.ok) throw new Error(`Failed to write the Workpool Google Sheet (${write.status}).`);
}

// server/workSheets.ts
var STATUS = {
  pending: "In review",
  approved: "Finalized",
  rejected: "Ongoing",
  changes: "Ongoing",
  ongoing: "Ongoing"
};
function boardSheetTabs(board, summary, items, periods) {
  const prefix = campaignTabPrefix(board.name);
  const dept = (id) => board.members.find((m) => m.id === id)?.team ?? "";
  const leaderboard = [
    [`${board.name} \xB7 ${summary.from} to ${summary.to}`],
    ["Rank", "Name", "Department", "Points", "Approved logs", "Waiting", "Active days", "Streak", "Level", "All-time points", "Qualifies"],
    ...summary.standings.map((s) => [
      s.rank,
      s.member.name,
      s.member.team ?? "",
      s.points,
      s.approvedCount,
      s.pendingCount,
      s.activeDays,
      s.streak,
      s.level.current.name,
      s.allTimePoints,
      s.qualifies ? "Yes" : "No"
    ])
  ];
  if (summary.teams.length) {
    leaderboard.push([], ["Department", "Points", "People"]);
    for (const t of summary.teams) leaderboard.push([t.team, t.points, t.members]);
  }
  const logs = [
    ["Day", "Person", "Department", "Task / type", "Title", "Quantity", "Status", "Points", "Reviewed by", "Review note", "Note", "Proof", "Logged at"],
    ...[...items].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)).map((i) => [
      i.date,
      i.memberName,
      dept(i.memberId),
      i.workTypeLabel,
      i.title,
      i.quantity,
      STATUS[i.status],
      i.status === "approved" ? i.points : 0,
      i.reviewerName ?? "",
      i.reviewNote ?? "",
      i.note ?? "",
      (i.evidence ?? []).map((e) => e.url).join(" "),
      i.createdAt
    ])
  ];
  const months = [
    ["Period", "From", "To", "Rank", "Name", "Department", "Points", "Approved logs", "Active days", "Qualifies", "All-time points"]
  ];
  for (const p of periods) {
    for (const r of p.results) {
      months.push([p.key, p.from, p.to, r.rank, r.name, r.team ?? "", r.points, r.approvedCount, r.activeDays, r.qualifies ? "Yes" : "No", r.allTimePoints]);
    }
  }
  if (months.length === 1) months.push(["No closed periods yet: totals are saved here when each week or month closes."]);
  return [
    { title: `${prefix} \xB7 Leaderboard`, rows: leaderboard },
    { title: `${prefix} \xB7 Logs`, rows: logs },
    { title: `${prefix} \xB7 Months`, rows: months }
  ];
}

// server/workRoutes.ts
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var str = (v, max) => String(v ?? "").trim().slice(0, max);
var int = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
var isDate = (v) => typeof v === "string" && DATE_RE.test(v);
function readWorkTypes(raw, existing = []) {
  if (!Array.isArray(raw)) throw new WorkError(400, "Add at least one work type");
  const types = raw.slice(0, WORK_LIMITS.maxWorkTypes).map((t) => {
    const label = str(t?.label, 60);
    if (!label) throw new WorkError(400, "Every work type needs a name");
    const keep = existing.find((e) => e.id === t?.id);
    return {
      id: keep?.id || generateId("wt"),
      label,
      points: int(t?.points, 0, 1e4, 10),
      ...str(t?.hint, 120) ? { hint: str(t?.hint, 120) } : {},
      ...t?.requiresEvidence ? { requiresEvidence: true } : {},
      ...str(t?.icon, 30) ? { icon: str(t?.icon, 30) } : {}
    };
  });
  if (types.length === 0) throw new WorkError(400, "Add at least one work type");
  return types;
}
function readRules(raw, base = {}) {
  const r = raw ?? {};
  return {
    minActiveDays: int(r.minActiveDays ?? base.minActiveDays, 0, 366, 0),
    minApproved: int(r.minApproved ?? base.minApproved, 0, 1e4, 0),
    maxPerDay: int(r.maxPerDay ?? base.maxPerDay, 1, 500, WORK_LIMITS.defaultMaxPerDay),
    closeGraceDays: int(r.closeGraceDays ?? base.closeGraceDays, 0, 14, 3),
    allowOtherWork: (r.allowOtherWork ?? base.allowOtherWork) !== false
  };
}
function readSchedule(body, current) {
  const cadence = (body.cadence ?? current?.cadence ?? "ongoing") === "sprint" ? "sprint" : "ongoing";
  const period = (body.period ?? current?.period ?? "month") === "week" ? "week" : "month";
  const startDate = body.startDate ?? current?.startDate ?? getLocalDateString();
  if (!isDate(startDate)) throw new WorkError(400, "Pick a start date");
  let endDate = "";
  if (cadence === "sprint") {
    endDate = body.endDate ?? current?.endDate;
    if (!isDate(endDate) || endDate < startDate) throw new WorkError(400, "Pick an end date after the start");
    if (getCampaignTotalDays(startDate, endDate) > WORK_LIMITS.maxSprintDays) {
      throw new WorkError(400, `A sprint can be at most ${WORK_LIMITS.maxSprintDays} days. Use an everyday board for longer.`);
    }
  }
  return { cadence, ...cadence === "ongoing" ? { period } : {}, startDate, endDate };
}
function readEvidence(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, WORK_LIMITS.maxEvidence).flatMap((e) => {
    const fileId = /^[A-Za-z0-9_-]{10,200}$/.test(str(e?.fileId, 200)) ? str(e?.fileId, 200) : "";
    const url = fileId ? driveFileUrl(fileId) : str(e?.url, 2e3);
    if (!/^https:\/\//i.test(url)) return [];
    return [
      {
        url,
        ...str(e?.label, 120) ? { label: str(e?.label, 120) } : {},
        ...fileId ? { fileId } : {},
        ...str(e?.mimeType, 100) ? { mimeType: str(e?.mimeType, 100) } : {}
      }
    ];
  });
}
function readTask(body, board, base) {
  const title = str(body.title ?? base?.title, WORK_LIMITS.maxTitle);
  if (!title) throw new WorkError(400, "Give the task a title");
  const repeats = ["none", "daily", "weekdays", "weekly"];
  const repeat = repeats.includes(body.repeat) ? body.repeat : base?.repeat ?? "none";
  const forEveryone = Boolean(body.forEveryone ?? base?.forEveryone);
  const memberIds = new Set(board.members.filter((m) => m.role === "member").map((m) => m.id));
  const assigneeIds = forEveryone ? [] : (Array.isArray(body.assigneeIds) ? body.assigneeIds : base?.assigneeIds ?? []).map((v) => String(v)).filter((id) => memberIds.has(id));
  const boardDepartments = new Set(board.teams ?? []);
  const departments = forEveryone ? [] : [
    ...new Set(
      (Array.isArray(body.departments) ? body.departments : base?.departments ?? []).map((v) => str(v, 40)).filter((d) => boardDepartments.has(d))
    )
  ];
  if (!forEveryone && assigneeIds.length === 0 && departments.length === 0) {
    throw new WorkError(400, "Assign the task to someone or a department");
  }
  const target = int(body.target ?? base?.target, 0, WORK_LIMITS.maxQuantity, 0);
  const completionBonus = target ? int(body.completionBonus ?? base?.completionBonus, 0, 1e4, 0) : 0;
  const workTypeId = str(body.workTypeId ?? base?.workTypeId, 60);
  const dueDate = body.dueDate ?? base?.dueDate;
  const details = str(body.details ?? base?.details, WORK_LIMITS.maxNote);
  return {
    title,
    ...details ? { details } : {},
    ...workTypeId && board.workTypes.some((t) => t.id === workTypeId) ? { workTypeId } : {},
    points: int(body.points ?? base?.points, 0, 1e4, 10),
    assigneeIds,
    ...forEveryone ? { forEveryone: true } : {},
    ...departments.length ? { departments } : {},
    ...target ? { target } : {},
    ...completionBonus ? { completionBonus } : {},
    repeat,
    ...repeat === "none" && isDate(dueDate) ? { dueDate } : {},
    ...body.requiresEvidence ?? base?.requiresEvidence ? { requiresEvidence: true } : {},
    ...base?.files ? { files: base.files } : {},
    ...body.archived ?? base?.archived ? { archived: true } : {}
  };
}
function readRename(raw) {
  const r = raw ?? {};
  const from = str(r.from, 40);
  const to = str(r.to, 40);
  return from && to && from !== to ? { from, to } : null;
}
function statsDelta(stats, before, after) {
  let s = stats;
  if (before) s = applyItemToStats(s, before, -1);
  if (after) s = applyItemToStats(s, after, 1);
  return s;
}
function registerWorkRoutes(app, deps) {
  const store = () => getWorkStorage(deps.projectId);
  const handle = (fn2) => async (req, res) => {
    try {
      await fn2(req, res, await store());
    } catch (err) {
      if (err instanceof WorkError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error(`${req.method} ${req.path} error:`, err);
      res.status(500).json({ error: "Something went wrong. Please try again." });
    }
  };
  const canManage = (board, user) => Boolean(user.isSuperAdmin) || user.accountRole === "admin" && deps.companyIdOfUser(user) === board.companyId;
  const isMember = (board, uid) => board.members.some((m) => m.id === uid && m.role === "member");
  async function loadBoard(db, req, manage = false) {
    const user = req.authUser;
    const board = await db.getSprint(String(req.params.id));
    if (!board) throw new WorkError(404, "Board not found");
    const admin = canManage(board, user);
    if (manage && !admin) throw new WorkError(403, "Only company admins can do that");
    if (!admin && !board.memberIds.includes(user.uid)) throw new WorkError(403, "You are not on this board");
    return { board, user, admin };
  }
  const forViewer = (board, admin) => ({
    ...board,
    canManage: admin,
    members: admin ? board.members : board.members.map(({ email: _e, ...m }) => m),
    ...admin ? {} : { removedIds: void 0, sheetUrl: void 0, sheetSyncedAt: void 0 }
  });
  async function closeDuePeriods(db, board, today) {
    const closed = new Set((await db.listPeriods(board.id)).map((p) => p.key));
    const due = periodsDueToClose(board, today, closed);
    if (due.length === 0) return closed;
    const stats = await db.listStats(board.id);
    for (const w of due) {
      if (await db.savePeriod(board.id, buildPeriodRecord(board, stats, w, "auto", today))) {
        closed.add(w.key);
      }
    }
    return closed;
  }
  async function occurrenceLogs(db, boardId, taskId, uid, occurrence) {
    return (await db.listItems(boardId, { memberId: uid, taskId, limit: 1e3 })).filter(
      (i) => i.occurrence === occurrence && i.status !== "rejected"
    );
  }
  async function tasksForMember(db, board, uid, today) {
    const department = board.members.find((m) => m.id === uid)?.team;
    const tasks = (await db.listTasks(board.id)).filter((t) => !t.archived && isAssignedTo(t, uid, department));
    const out = [];
    await Promise.all(
      tasks.map(async (t) => {
        const occurrence = taskOccurrence(t, today);
        if (!occurrence) return;
        if (t.target) {
          const logs = await occurrenceLogs(db, board.id, t.id, uid, occurrence);
          const approved = logs.filter((i) => i.status === "approved").reduce((n, i) => n + i.quantity, 0);
          const waiting = logs.filter((i) => i.status === "pending").reduce((n, i) => n + i.quantity, 0);
          const addedQty = logs.filter((i) => i.status === "ongoing" || i.status === "changes").reduce((n, i) => n + i.quantity, 0);
          const fix = logs.find((i) => i.status === "changes");
          const addedItem = [...logs].filter((i) => i.status === "ongoing").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          const latest = [...logs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          const shown = fix ?? addedItem ?? (approved + waiting >= t.target ? latest : void 0);
          out.push({
            ...t,
            occurrence,
            progress: { approved, waiting, added: addedQty, target: t.target },
            ...shown ? {
              myItem: {
                id: shown.id,
                status: shown.status,
                points: shown.points,
                quantity: shown.quantity,
                createdAt: shown.createdAt,
                updatedAt: shown.updatedAt,
                ...shown.note ? { note: shown.note } : {},
                ...shown.reviewNote ? { reviewNote: shown.reviewNote } : {},
                ...shown.loggedAt ? { loggedAt: shown.loggedAt } : {},
                ...shown.ongoingAt ? { ongoingAt: shown.ongoingAt } : {},
                ...shown.submittedAt ? { submittedAt: shown.submittedAt } : {},
                ...shown.finalizedAt ? { finalizedAt: shown.finalizedAt } : {},
                ...shown.reviewedAt ? { reviewedAt: shown.reviewedAt } : {}
              }
            } : {},
            overdue: approved + waiting + addedQty < t.target && isTaskOverdue(t, today)
          });
          return;
        }
        const item = await db.getItem(board.id, taskItemId(t.id, uid, occurrence));
        out.push({
          ...t,
          occurrence,
          ...item ? {
            myItem: {
              id: item.id,
              status: item.status,
              points: item.points,
              quantity: item.quantity,
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
              ...item.note ? { note: item.note } : {},
              ...item.reviewNote ? { reviewNote: item.reviewNote } : {},
              ...item.loggedAt ? { loggedAt: item.loggedAt } : {},
              ...item.ongoingAt ? { ongoingAt: item.ongoingAt } : {},
              ...item.submittedAt ? { submittedAt: item.submittedAt } : {},
              ...item.finalizedAt ? { finalizedAt: item.finalizedAt } : {},
              ...item.reviewedAt ? { reviewedAt: item.reviewedAt } : {}
            }
          } : {},
          overdue: !item && isTaskOverdue(t, today)
        });
      })
    );
    const rank = (t) => t.myItem ? t.myItem.status === "changes" || t.myItem.status === "ongoing" ? 1 : 3 : t.overdue ? 0 : 2;
    return out.sort((a, b) => rank(a) - rank(b) || (a.dueDate || "9").localeCompare(b.dueDate || "9"));
  }
  app.get("/api/public/work-invite/:code", handle(async (req, res, db) => {
    const board = await db.findSprintByInvite(String(req.params.code));
    if (!board || board.archived) throw new WorkError(404, "Invite link not found");
    const preview = {
      id: board.id,
      name: board.name,
      companyName: board.companyName || "",
      ownerName: board.ownerName,
      inviteCode: board.inviteCode,
      cadence: board.cadence,
      ...board.period ? { period: board.period } : {},
      startDate: board.startDate,
      endDate: board.endDate,
      memberCount: board.members.filter((m) => m.role === "member").length,
      workTypes: board.workTypes.map((t) => ({ label: t.label, points: t.points }))
    };
    res.json({ invite: preview });
  }));
  app.get("/api/work/boards", deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser;
    const today = getLocalDateString();
    const companyId = deps.companyIdOfUser(user);
    let boards;
    if (user.accountRole === "admin" && companyId) {
      boards = await db.listSprintsByCompany(companyId);
    } else {
      boards = await db.listSprintsByMember(user.uid);
      if (companyId) {
        const missing = (await db.listSprintsByCompany(companyId)).filter(
          (b) => b.autoJoin && !b.archived && !b.memberIds.includes(user.uid) && !b.removedIds?.includes(user.uid)
        );
        for (const m of missing) {
          const joined = await db.updateSprint(
            m.id,
            (b) => b.memberIds.includes(user.uid) || b.removedIds?.includes(user.uid) || b.members.length >= WORK_LIMITS.maxMembers ? null : addMembers(b, [memberFrom(user)])
          );
          if (joined?.memberIds.includes(user.uid)) boards.push(joined);
        }
      }
    }
    const rows = await Promise.all(
      boards.map(async (b) => {
        const admin = canManage(b, user);
        const summary = summarizeSprint(b, await db.listStats(b.id), today);
        const mine = summary.standings.find((s) => s.member.id === user.uid);
        return {
          board: forViewer(b, admin),
          summary: {
            status: summary.status,
            from: summary.from,
            to: summary.to,
            totalPoints: summary.totalPoints,
            totalPending: summary.totalPending,
            activeToday: summary.activeToday,
            members: summary.standings.length,
            // Admins: logs waiting for them (stats also count ones sent back for a fix).
            ...admin ? { toReview: (await db.listItems(b.id, { status: "pending", limit: 1e3 })).length } : {}
          },
          ...mine ? { mine } : {}
        };
      })
    );
    res.json({ boards: rows, today });
  }));
  app.post("/api/work/boards", deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser;
    if (user.accountRole !== "admin") throw new WorkError(403, "Only company admins can create boards");
    const body = req.body ?? {};
    const name = str(body.name, 80);
    if (!name) throw new WorkError(400, "Give the board a name");
    const template = findWorkTemplate(str(body.templateId, 40));
    const workTypes = readWorkTypes(body.workTypes ?? template?.workTypes);
    const schedule = readSchedule(body);
    let inviteCode = generateInviteCode();
    while (await db.findSprintByInvite(inviteCode)) inviteCode = generateInviteCode();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const teams = Array.isArray(body.teams) ? [...new Set(body.teams.map((t) => str(t, 40)).filter(Boolean))].slice(0, 30) : [];
    const board = {
      id: generateId("wb"),
      companyId: deps.companyIdOfUser(user),
      ...user.companyName ? { companyName: user.companyName } : {},
      ownerId: user.uid,
      ownerName: user.name,
      name,
      ...str(body.description, 500) ? { description: str(body.description, 500) } : {},
      ...template ? { templateId: template.id } : {},
      ...schedule,
      inviteCode,
      workTypes,
      ...teams.length ? { teams } : {},
      rules: readRules(body.rules, template?.rules),
      members: [],
      memberIds: [],
      autoJoin: body.autoJoin !== false,
      createdAt: now,
      updatedAt: now
    };
    const staff = await deps.companyMembers(user);
    const picked = Array.isArray(body.memberIds) ? new Set(body.memberIds.map(String)) : null;
    const startWith = board.autoJoin ? staff : staff.filter((u) => picked?.has(u.uid));
    if (startWith.length > WORK_LIMITS.maxMembers) {
      throw new WorkError(400, `A board can have at most ${WORK_LIMITS.maxMembers} people`);
    }
    board.members = startWith.map((u) => memberFrom(u));
    board.memberIds = board.members.map((m) => m.id);
    await db.createSprint(board);
    res.status(201).json({ board: forViewer(board, true) });
  }));
  app.get("/api/work/boards/:id", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user, admin } = await loadBoard(db, req);
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    const summary = summarizeSprint(board, await db.listStats(board.id), today);
    const tasks = admin ? await db.listTasks(board.id) : await tasksForMember(db, board, user.uid, today);
    res.json({
      board: forViewer(board, admin),
      summary,
      tasks,
      // Members on the board also get their own to-do list when the viewer is an admin who is also a member.
      ...admin && isMember(board, user.uid) ? { myTasks: await tasksForMember(db, board, user.uid, today) } : {},
      closedPeriods: [...closed],
      currentPeriod: board.cadence === "ongoing" ? periodKey(board, today) : "sprint",
      today
    });
  }));
  app.patch("/api/work/boards/:id", deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const body = req.body ?? {};
    const updated = await db.updateSprint(String(req.params.id), (b) => {
      const next = { ...b, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      if (body.name !== void 0) {
        next.name = str(body.name, 80);
        if (!next.name) throw new WorkError(400, "Give the board a name");
      }
      if (body.description !== void 0) next.description = str(body.description, 500);
      if (body.workTypes !== void 0) next.workTypes = readWorkTypes(body.workTypes, b.workTypes);
      if (body.rules !== void 0) next.rules = readRules(body.rules, b.rules);
      if (["cadence", "period", "startDate", "endDate"].some((k) => body[k] !== void 0)) {
        Object.assign(next, readSchedule(body, b));
        if (next.cadence === "ongoing") next.endDate = "";
        else delete next.period;
      }
      if (body.teams !== void 0 && Array.isArray(body.teams)) {
        next.teams = [...new Set(body.teams.map((t) => str(t, 40)).filter(Boolean))].slice(0, 30);
        const rename = readRename(body.renameTeam);
        const kept = new Set(next.teams);
        next.members = b.members.map((m) => {
          if (!m.team) return m;
          const team = rename && m.team === rename.from ? rename.to : m.team;
          return kept.has(team) ? { ...m, team } : { ...m, team: void 0 };
        });
      }
      if (body.archived !== void 0) next.archived = Boolean(body.archived);
      if (body.autoJoin !== void 0) next.autoJoin = Boolean(body.autoJoin);
      return next;
    });
    if (body.teams !== void 0 && updated) {
      const rename = readRename(body.renameTeam);
      const kept = new Set(updated.teams ?? []);
      for (const t of await db.listTasks(updated.id)) {
        if (!t.departments?.length) continue;
        const departments = [...new Set(t.departments.map((d) => rename && d === rename.from ? rename.to : d))].filter((d) => kept.has(d));
        if (departments.join("|") === t.departments.join("|")) continue;
        const { departments: _old, ...rest } = t;
        await db.saveTask({ ...rest, ...departments.length ? { departments } : {}, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
      }
    }
    res.json({ board: forViewer(updated, true) });
  }));
  app.delete("/api/work/boards/:id", deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    await db.deleteSprint(String(req.params.id));
    res.json({ ok: true });
  }));
  app.post("/api/work/boards/:id/invite/reset", deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    let code = generateInviteCode();
    while (await db.findSprintByInvite(code)) code = generateInviteCode();
    const updated = await db.updateSprint(String(req.params.id), (b) => ({
      ...b,
      inviteCode: code,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }));
    res.json({ board: forViewer(updated, true) });
  }));
  const memberFrom = (u, team) => ({
    id: u.uid,
    name: u.name,
    email: u.email,
    ...u.avatarSeed ? { avatarSeed: u.avatarSeed } : {},
    role: "member",
    ...team ? { team } : {},
    joinedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  const addMembers = (b, members) => {
    const fresh = members.filter((m) => !b.memberIds.includes(m.id));
    if (b.members.length + fresh.length > WORK_LIMITS.maxMembers) {
      throw new WorkError(400, `A board can have at most ${WORK_LIMITS.maxMembers} people`);
    }
    const added = new Set(members.map((m) => m.id));
    return {
      ...b,
      members: [...b.members, ...fresh],
      memberIds: [...b.memberIds, ...fresh.map((m) => m.id)],
      ...b.removedIds ? { removedIds: b.removedIds.filter((id) => !added.has(id)) } : {},
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  };
  app.post("/api/work/join/:code", deps.requireAuth, handle(async (req, res, db) => {
    const user = req.authUser;
    const found = await db.findSprintByInvite(String(req.params.code));
    if (!found || found.archived) throw new WorkError(404, "Invite link not found");
    if (found.memberIds.includes(user.uid)) {
      res.json({ board: forViewer(found, canManage(found, user)), alreadyJoined: true });
      return;
    }
    if (user.accountRole === "admin" && deps.companyIdOfUser(user) !== found.companyId) {
      throw new WorkError(403, "Admin accounts can only join their own company\u2019s boards");
    }
    const record = await deps.getUser(user.uid);
    if (record && user.accountRole === "user") {
      if (record.companyOwnerId && record.companyOwnerId !== found.companyId) {
        throw new WorkError(409, "Your account belongs to another company");
      }
      if (!record.companyOwnerId) {
        record.companyOwnerId = found.companyId;
        if (found.companyName) record.companyName = found.companyName;
        record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await deps.saveUser(record);
      }
    }
    const updated = await db.updateSprint(
      found.id,
      (b) => b.memberIds.includes(user.uid) ? null : addMembers(b, [memberFrom(user)])
    );
    res.json({ board: forViewer(updated, canManage(updated, user)) });
  }));
  app.post("/api/work/boards/:id/members", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req, true);
    const body = req.body ?? {};
    const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map(String))].slice(0, 200) : [];
    const team = str(body.team, 40) || void 0;
    const users = (await Promise.all(ids.map((id) => deps.getUser(id)))).filter(
      (u) => Boolean(u) && deps.companyIdOfUser(u) === board.companyId
    );
    if (users.length === 0) throw new WorkError(400, "Pick people from your company");
    const updated = await db.updateSprint(board.id, (b) => addMembers(b, users.map((u) => memberFrom(u, team))));
    res.json({ board: forViewer(updated, true) });
  }));
  app.patch("/api/work/boards/:id/members/:uid", deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const body = req.body ?? {};
    const uid = String(req.params.uid);
    const updated = await db.updateSprint(String(req.params.id), (b) => {
      if (!b.memberIds.includes(uid)) throw new WorkError(404, "Not on this board");
      const wanted = str(body.team, 40);
      if (wanted && b.teams?.length && !b.teams.includes(wanted)) {
        throw new WorkError(400, "Add that department in the board settings first");
      }
      return {
        ...b,
        members: b.members.map(
          (m) => m.id === uid ? { ...m, ...str(body.team, 40) ? { team: str(body.team, 40) } : { team: void 0 } } : m
        ),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    });
    res.json({ board: forViewer(updated, true) });
  }));
  app.delete("/api/work/boards/:id/members/:uid", deps.requireAuth, handle(async (req, res, db) => {
    await loadBoard(db, req, true);
    const uid = String(req.params.uid);
    const updated = await db.updateSprint(String(req.params.id), (b) => ({
      ...b,
      members: b.members.filter((m) => m.id !== uid),
      memberIds: b.memberIds.filter((id) => id !== uid),
      removedIds: [.../* @__PURE__ */ new Set([...b.removedIds ?? [], uid])],
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }));
    res.json({ board: forViewer(updated, true) });
  }));
  app.post("/api/work/boards/:id/tasks", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user } = await loadBoard(db, req, true);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const task = {
      id: generateId("wk"),
      sprintId: board.id,
      ...readTask(req.body ?? {}, board),
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now
    };
    await db.saveTask(task);
    res.status(201).json({ task });
  }));
  app.patch("/api/work/boards/:id/tasks/:taskId", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req, true);
    const current = await db.getTask(board.id, String(req.params.taskId));
    if (!current) throw new WorkError(404, "Task not found");
    const {
      details: _d,
      workTypeId: _w,
      dueDate: _due,
      forEveryone: _f,
      requiresEvidence: _r,
      archived: _a,
      departments: _dp,
      target: _tg,
      completionBonus: _cb,
      ...kept
    } = current;
    const task = {
      ...kept,
      ...readTask(req.body ?? {}, board, current),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await db.saveTask(task);
    res.json({ task });
  }));
  app.delete("/api/work/boards/:id/tasks/:taskId", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req, true);
    if (!await db.deleteTask(board.id, String(req.params.taskId))) throw new WorkError(404, "Task not found");
    res.json({ ok: true });
  }));
  app.get("/api/work/boards/:id/items", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user, admin } = await loadBoard(db, req);
    const q2 = req.query;
    const memberId = admin ? q2.member || void 0 : user.uid;
    const status = ["pending", "approved", "rejected", "changes", "ongoing"].includes(q2.status || "") ? q2.status : void 0;
    const items = await db.listItems(board.id, {
      memberId,
      status,
      ...isDate(q2.from) ? { from: q2.from } : {},
      ...isDate(q2.to) ? { to: q2.to } : {},
      ...q2.task ? { taskId: q2.task } : {},
      limit: int(q2.limit, 1, 1e3, 200)
    });
    res.json({ items });
  }));
  function checkWorkDate(board, date, today, closed) {
    if (!isDate(date)) throw new WorkError(400, "Pick the day you did it");
    if (board.archived) throw new WorkError(400, "This board is closed");
    if (date < board.startDate) throw new WorkError(400, "That day is before the board started");
    if (date > addDaysToDateStr(today, 1)) throw new WorkError(400, "You can\u2019t log work for a future day");
    if (board.cadence === "sprint" && date > board.endDate) throw new WorkError(400, "That day is after the sprint ended");
    if (!isDateOpen(board, date, closed)) {
      throw new WorkError(400, "That period is closed and its totals are final");
    }
  }
  app.post("/api/work/boards/:id/items", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user } = await loadBoard(db, req);
    if (!isMember(board, user.uid)) throw new WorkError(403, "Only board members can log work");
    const body = req.body ?? {};
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    const date = isDate(body.date) ? body.date : today;
    checkWorkDate(board, date, today, closed);
    const note = str(body.note, WORK_LIMITS.maxNote);
    const evidence = readEvidence(body.evidence);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const clientRef = str(body.clientRef, 60);
    if (clientRef) {
      const already = (await db.listItems(board.id, { memberId: user.uid, limit: 1e3 })).find((i) => i.clientRef === clientRef);
      if (already) {
        res.status(201).json({ item: already });
        return;
      }
    }
    let itemId;
    let potentialPoints = 0;
    let base;
    const taskId = str(body.taskId, 80);
    if (taskId) {
      const task = await db.getTask(board.id, taskId);
      if (!task || task.archived) throw new WorkError(404, "Task not found");
      const department = board.members.find((m) => m.id === user.uid)?.team;
      if (!isAssignedTo(task, user.uid, department)) throw new WorkError(403, "This task isn\u2019t assigned to you");
      const occurrence = taskOccurrence(task, date);
      if (!occurrence) throw new WorkError(400, "This task only runs on weekdays");
      if (task.requiresEvidence && evidence.length === 0) throw new WorkError(400, "Add a file or link as proof");
      let quantity = 1;
      if (task.target) {
        const occ = await occurrenceLogs(db, board.id, task.id, user.uid, occurrence);
        const logged = occ.reduce((n, i) => n + i.quantity, 0);
        const left = task.target - logged;
        if (left <= 0) throw new WorkError(409, `You\u2019ve already logged all ${task.target} for this task`);
        quantity = int(body.quantity, 1, left, 1);
        const approvedBefore = occ.filter((i) => i.status === "approved").reduce((n, i) => n + i.quantity, 0);
        potentialPoints = suggestedTaskPoints(task, quantity, approvedBefore);
        itemId = generateId("wi");
      } else {
        potentialPoints = suggestedTaskPoints(task, 1, 0);
        itemId = taskItemId(task.id, user.uid, occurrence);
      }
      base = {
        taskId: task.id,
        occurrence,
        workTypeId: task.workTypeId || "task",
        workTypeLabel: task.title,
        title: str(body.title, WORK_LIMITS.maxTitle) || task.title,
        quantity
      };
    } else {
      if (board.rules.allowOtherWork === false) throw new WorkError(400, "On this board only assigned tasks earn points");
      const type = board.workTypes.find((t) => t.id === str(body.workTypeId, 60));
      if (!type) throw new WorkError(400, "Pick what kind of work it was");
      if (type.requiresEvidence && evidence.length === 0) throw new WorkError(400, "Add a file or link as proof");
      itemId = generateId("wi");
      const otherQty = int(body.quantity, 1, WORK_LIMITS.maxQuantity, 1);
      potentialPoints = type.points * otherQty;
      base = {
        workTypeId: type.id,
        workTypeLabel: type.label,
        title: str(body.title, WORK_LIMITS.maxTitle) || type.label,
        quantity: otherQty
      };
    }
    const maxPerDay = board.rules.maxPerDay || WORK_LIMITS.defaultMaxPerDay;
    const item = await db.mutateItem(board.id, itemId, user.uid, (current, stats) => {
      if (current && current.status !== "rejected") {
        throw new WorkError(409, current.status === "changes" ? "You already logged this. Open it to make the changes asked for." : current.status === "ongoing" ? "You already added this case. Submit it for review from your recent logs." : "You already logged this task");
      }
      if ((stats.days[date] || 0) >= maxPerDay) {
        throw new WorkError(429, `That\u2019s the most you can log in one day (${maxPerDay})`);
      }
      return {
        id: itemId,
        sprintId: board.id,
        memberId: user.uid,
        memberName: user.name,
        ...base,
        ...note ? { note } : {},
        ...clientRef ? { clientRef } : {},
        date,
        ...evidence.length ? { evidence } : {},
        // Lifecycle: a newly added case starts at Ongoing (Logged + Ongoing
        // now); the employee submits it for review separately, which is what
        // moves it In review. Adding a case is not "done".
        status: "ongoing",
        points: 0,
        potentialPoints,
        loggedAt: current?.loggedAt ?? now,
        ongoingAt: now,
        createdAt: current?.createdAt ?? now,
        updatedAt: now
      };
    }, statsDelta);
    res.status(201).json({ item });
  }));
  app.patch("/api/work/boards/:id/items/:itemId", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user } = await loadBoard(db, req);
    const body = req.body ?? {};
    const itemId = String(req.params.itemId);
    const existing = await db.getItem(board.id, itemId);
    if (!existing || existing.memberId !== user.uid) throw new WorkError(404, "Log not found");
    const today = getLocalDateString();
    const closed = await closeDuePeriods(db, board, today);
    const date = !existing.taskId && isDate(body.date) ? body.date : existing.date;
    checkWorkDate(board, date, today, closed);
    const editTask = existing.taskId ? await db.getTask(board.id, existing.taskId) : null;
    let taskQuantity = existing.quantity;
    if (editTask?.target && body.quantity !== void 0) {
      const others = (await occurrenceLogs(db, board.id, editTask.id, user.uid, existing.occurrence || "")).filter((i) => i.id !== existing.id).reduce((n, i) => n + i.quantity, 0);
      taskQuantity = int(body.quantity, 1, Math.max(1, editTask.target - others), existing.quantity);
    }
    const editEvidence = body.evidence !== void 0 ? readEvidence(body.evidence) : existing.evidence ?? [];
    const needsProof = editTask ? Boolean(editTask.requiresEvidence) : Boolean(board.workTypes.find((t) => t.id === str(body.workTypeId ?? existing.workTypeId, 60))?.requiresEvidence);
    if (needsProof && editEvidence.length === 0) throw new WorkError(400, "Add a file or link as proof");
    let editPotential;
    if (editTask) {
      let approvedBefore = 0;
      if (editTask.target && existing.occurrence) {
        approvedBefore = (await occurrenceLogs(db, board.id, editTask.id, user.uid, existing.occurrence)).filter((i) => i.id !== existing.id && i.status === "approved").reduce((n, i) => n + i.quantity, 0);
      }
      editPotential = suggestedTaskPoints(editTask, taskQuantity, approvedBefore);
    } else if (!existing.taskId) {
      const t = board.workTypes.find((x) => x.id === str(body.workTypeId ?? existing.workTypeId, 60));
      if (t) {
        editPotential = t.points * int(body.quantity ?? existing.quantity, 1, WORK_LIMITS.maxQuantity, existing.quantity);
      }
    }
    const item = await db.mutateItem(board.id, itemId, user.uid, (current) => {
      if (!current) throw new WorkError(404, "Log not found");
      if (current.status !== "pending" && current.status !== "changes" && current.status !== "ongoing") {
        throw new WorkError(400, "Reviewed logs can\u2019t be edited");
      }
      const evidence = body.evidence !== void 0 ? readEvidence(body.evidence) : current.evidence ?? [];
      const type = current.taskId ? null : board.workTypes.find((t) => t.id === str(body.workTypeId ?? current.workTypeId, 60));
      if (!current.taskId && !type) throw new WorkError(400, "Pick what kind of work it was");
      return {
        ...current,
        ...type ? { workTypeId: type.id, workTypeLabel: type.label } : {},
        title: str(body.title ?? current.title, WORK_LIMITS.maxTitle) || current.title,
        note: str(body.note ?? current.note, WORK_LIMITS.maxNote) || void 0,
        quantity: current.taskId ? taskQuantity : int(body.quantity ?? current.quantity, 1, WORK_LIMITS.maxQuantity, 1),
        ...editPotential !== void 0 ? { potentialPoints: editPotential } : {},
        date,
        evidence: evidence.length ? evidence : void 0,
        // Fixing a sent-back log — or submitting a newly added Ongoing case
        // — sends it In review.
        status: "pending",
        submittedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    }, statsDelta);
    res.json({ item });
  }));
  app.delete("/api/work/boards/:id/items/:itemId", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user, admin } = await loadBoard(db, req);
    const existing = await db.getItem(board.id, String(req.params.itemId));
    if (!existing || !admin && existing.memberId !== user.uid) throw new WorkError(404, "Log not found");
    await db.mutateItem(board.id, existing.id, existing.memberId, (current) => {
      if (!current) return null;
      if (!admin && current.status === "approved") throw new WorkError(400, "Approved logs can\u2019t be deleted");
      return null;
    }, statsDelta);
    const fileIds = (existing.evidence ?? []).map((e) => e.fileId).filter((x) => Boolean(x));
    if (fileIds.length && deps.trashFiles) {
      try {
        await deps.trashFiles(board.companyId, fileIds);
      } catch {
      }
    }
    res.json({ ok: true });
  }));
  app.post("/api/work/boards/:id/items/:itemId/review", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user } = await loadBoard(db, req, true);
    const body = req.body ?? {};
    const rawDecision = body.decision;
    const decision = rawDecision === "approve" || rawDecision === "finalize" ? "finalize" : rawDecision === "reject" || rawDecision === "changes" || rawDecision === "sendback" ? "sendback" : "";
    if (decision !== "finalize" && decision !== "sendback") {
      throw new WorkError(400, "Choose Finalize or Send back");
    }
    const existing = await db.getItem(board.id, String(req.params.itemId));
    if (!existing) throw new WorkError(404, "Log not found");
    if (existing.memberId === user.uid && !user.isSuperAdmin) {
      throw new WorkError(403, "Someone else has to review your own work");
    }
    const note = str(body.note, 1e3);
    if (decision !== "finalize" && !note) throw new WorkError(400, "Add a short note so they know why");
    const task = existing.taskId ? await db.getTask(board.id, existing.taskId) : null;
    const type = board.workTypes.find((t) => t.id === existing.workTypeId);
    let approvedBefore = 0;
    if (task?.target && existing.occurrence) {
      approvedBefore = (await occurrenceLogs(db, board.id, task.id, existing.memberId, existing.occurrence)).filter((i) => i.id !== existing.id && i.status === "approved").reduce((n, i) => n + i.quantity, 0);
    }
    const suggested = task ? suggestedTaskPoints(task, existing.quantity, approvedBefore) : (type?.points ?? 0) * existing.quantity;
    const points = body.points !== void 0 && body.points !== null && body.points !== "" ? int(body.points, 0, 1e5, suggested) : suggested;
    const item = await db.mutateItem(board.id, existing.id, existing.memberId, (current) => {
      if (!current) throw new WorkError(404, "Log not found");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      return {
        ...current,
        // Stored status keeps the old names: approved=Finalized, changes=Ongoing.
        status: decision === "finalize" ? "approved" : "changes",
        points: decision === "finalize" ? points : 0,
        reviewerId: user.uid,
        reviewerName: user.name,
        reviewNote: note || void 0,
        reviewedAt: nowIso,
        ...decision === "finalize" ? { finalizedAt: nowIso } : { ongoingAt: nowIso },
        updatedAt: nowIso
      };
    }, statsDelta);
    const closed = new Set((await db.listPeriods(board.id)).map((p) => p.key));
    if (decision === "finalize") await maybeSyncSheet(db, board.id);
    res.json({
      item,
      // Reviewing work from a closed month changes all-time points, not that month's record.
      lateForClosedPeriod: !isDateOpen(board, existing.date, closed)
    });
  }));
  async function syncBoardSheet(db, board) {
    if (!deps.syncSheet) return null;
    const today = getLocalDateString();
    const summary = summarizeSprint(board, await db.listStats(board.id), today);
    const items = await db.listItems(board.id, { limit: 5e3 });
    const periods = await db.listPeriods(board.id);
    const result = await deps.syncSheet(board, boardSheetTabs(board, summary, items, periods));
    if (!result) return null;
    await db.updateSprint(board.id, (b) => ({ ...b, sheetUrl: result.url, sheetSyncedAt: (/* @__PURE__ */ new Date()).toISOString() }));
    return result.url;
  }
  app.post("/api/work/boards/:id/sheet", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req, true);
    const url = await syncBoardSheet(db, board);
    if (!url) {
      throw new WorkError(409, "Connect the company Google Drive first (the \u201CCompany Google Drive\u201D card on the Workpool home), then try again.");
    }
    res.json({ url, syncedAt: (/* @__PURE__ */ new Date()).toISOString() });
  }));
  async function maybeSyncSheet(db, boardId) {
    try {
      const board = await db.getSprint(boardId);
      if (!board?.sheetUrl) return;
      if (board.sheetSyncedAt && Date.now() - Date.parse(board.sheetSyncedAt) < 2 * 6e4) return;
      await syncBoardSheet(db, board);
    } catch (err) {
      console.error("Workpool sheet auto-sync failed:", err);
    }
  }
  app.get("/api/work/boards/:id/periods", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req);
    await closeDuePeriods(db, board, getLocalDateString());
    res.json({ periods: await db.listPeriods(board.id) });
  }));
  app.post("/api/work/boards/:id/periods/close", deps.requireAuth, handle(async (req, res, db) => {
    const { board, user } = await loadBoard(db, req, true);
    const today = getLocalDateString();
    const key = str((req.body ?? {}).key, 20);
    let window2;
    if (key) {
      const existing = (await db.listPeriods(board.id)).find((p) => p.key === key);
      if (!existing) throw new WorkError(404, "That period hasn\u2019t been closed yet");
      window2 = { key, from: existing.from, to: existing.to };
    } else {
      if (board.cadence === "sprint") {
        if (today <= board.endDate) throw new WorkError(400, "The sprint hasn\u2019t ended yet");
        window2 = { key: "sprint", from: board.startDate, to: board.endDate };
      } else {
        const prevDay = addDaysToDateStr(boardWindow(board, today).from, -1);
        if (prevDay < board.startDate) throw new WorkError(400, "No period has ended yet");
        window2 = { key: periodKey(board, prevDay), ...boardWindow(board, prevDay) };
      }
    }
    const record = buildPeriodRecord(board, await db.listStats(board.id), window2, user.uid, today);
    await db.savePeriod(board.id, record, true);
    res.json({ period: record });
  }));
  app.post("/api/work/boards/:id/repair", deps.requireAuth, handle(async (req, res, db) => {
    const { board } = await loadBoard(db, req, true);
    const items = await db.listItems(board.id);
    const ids = [.../* @__PURE__ */ new Set([...board.memberIds, ...items.map((i) => i.memberId)])];
    await db.replaceStats(board.id, ids.map((id) => statsFromItems(id, items)));
    res.json({ ok: true, members: ids.length, items: items.length });
  }));
}

// server/linkPreview.ts
import { lookup } from "node:dns/promises";
import net from "node:net";

// src/lib/url.ts
function cleanPastedUrl(raw) {
  return raw.replace(/[\s​-‍⁠﻿]+/g, "").replace(/^[<"'(\[]+|[>"')\],.;]+$/g, "");
}
function isLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1" || /\.(localhost|local|test|internal)$/.test(h)) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31 || a === 0;
}
function normalizeAppLink(raw) {
  const value = cleanPastedUrl(raw);
  if (!value) return "";
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  let candidate = value;
  if (!hasScheme) {
    const host = value.split(/[/:?#]/)[0] || "";
    candidate = `${isLocalHost(host) ? "http" : "https"}://${value}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") && !isLocalHost(u.hostname)) return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}
function isLocalAppLink(url) {
  try {
    return isLocalHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

// server/linkPreview.ts
var MAX_BYTES = 600 * 1024;
var TIMEOUT_MS = 6e3;
var MAX_REDIRECTS = 4;
function normalizeAppUrl(raw) {
  return normalizeAppLink(raw);
}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80") || v6.startsWith("ff");
}
async function assertPublicHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new Error("private host");
  }
  const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateIp(a.address))) {
    throw new Error("private host");
  }
}
async function readLimited(res) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => void 0);
  return Buffer.concat(chunks).toString("utf8");
}
function decodeEntities(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return out;
}
function absolute(href, base) {
  if (!href.trim()) return "";
  try {
    const u = new URL(href, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}
function parsePreview(html, pageUrl) {
  const head = html.slice(0, 2e5);
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || "").toLowerCase();
    if (key && a.content && !(key in meta)) meta[key] = a.content;
  }
  let icon = "";
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || "").toLowerCase();
    if (a.href && /(^|\s)(apple-touch-icon|icon)(\s|$)/.test(rel)) {
      icon = a.href;
      if (rel.includes("apple-touch-icon")) break;
    }
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "";
  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  return {
    url: pageUrl,
    title: decodeEntities(meta["og:title"] || meta["twitter:title"] || titleTag).slice(0, 140),
    description: decodeEntities(
      meta["og:description"] || meta["twitter:description"] || meta.description || ""
    ).slice(0, 280),
    image: absolute(
      meta["og:image:secure_url"] || meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || meta["twitter:image:src"] || "",
      pageUrl
    ),
    favicon: absolute(icon || "/favicon.ico", pageUrl),
    siteName: decodeEntities(meta["og:site_name"] || meta["application-name"] || host).slice(0, 80)
  };
}
async function fetchLinkPreview(url) {
  const fetchedAt = (/* @__PURE__ */ new Date()).toISOString();
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  })();
  const minimal = { url, title: "", description: "", image: "", favicon: "", siteName: host, fetchedAt };
  if (isLocalAppLink(url)) return minimal;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      await assertPublicHost(u.hostname);
      const res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          // Many sites only serve OG tags to link-preview bots.
          "User-Agent": "Mozilla/5.0 (compatible; TestPoolLinkPreview/1.0; +https://testpool-xi.vercel.app)",
          Accept: "text/html,application/xhtml+xml"
        }
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location"), current).toString();
        continue;
      }
      if (!res.ok || !(res.headers.get("content-type") || "").includes("html")) {
        return { ...minimal, url: current, favicon: absolute("/favicon.ico", current) };
      }
      const html = await readLimited(res);
      return { ...parsePreview(html, current), url: current, fetchedAt };
    }
    return minimal;
  } catch {
    return minimal;
  } finally {
    clearTimeout(timer);
  }
}
async function checkEmbeddable(url, ourOrigin) {
  if (isLocalAppLink(url)) return { embeddable: "unknown", reason: "local", url };
  if (url.startsWith("http://")) return { embeddable: "no", reason: "insecure", url };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      await assertPublicHost(u.hostname);
      const res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
          Accept: "text/html,application/xhtml+xml"
        }
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location"), current).toString();
        if (current.startsWith("http://")) return { embeddable: "no", reason: "insecure", url: current };
        continue;
      }
      void res.body?.cancel().catch(() => {
      });
      const xfo = (res.headers.get("x-frame-options") || "").trim().toLowerCase();
      if (xfo === "deny" || xfo === "sameorigin" || xfo.startsWith("allow-from")) {
        return { embeddable: "no", reason: "blocked", url: current };
      }
      const csp = res.headers.get("content-security-policy") || "";
      const fa = csp.split(";").map((d) => d.trim()).find((d) => d.toLowerCase().startsWith("frame-ancestors"));
      if (fa) {
        const sources = fa.split(/\s+/).slice(1).map((s) => s.toLowerCase());
        const ours = ourOrigin.toLowerCase();
        const ourHost = new URL(ours).host;
        const allowed = sources.some(
          (s) => s === "*" || s === "https:" || s === ours || s === ourHost || s.startsWith("*.") && ourHost.endsWith(s.slice(1)) || s.startsWith("https://*.") && ourHost.endsWith(s.slice("https://*".length))
        );
        if (!allowed) return { embeddable: "no", reason: "blocked", url: current };
      }
      return { embeddable: "yes", url: current };
    }
    return { embeddable: "unknown", url };
  } catch {
    return { embeddable: "unknown", url };
  } finally {
    clearTimeout(timer);
  }
}

// src/lib/assistantTypes.ts
var ASSISTANT_NAME = "Poolie";

// server/assistant.ts
var intEnv = (v, def, min, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min ? Math.min(max, n) : def;
};
var cleanSetting = (v) => (v || "").trim().replace(/^(['"`])(.*)\1$/s, "$2").trim();
function assistantConfig(env = process.env) {
  const baseUrl = cleanSetting(env.AI_BASE_URL).replace(/\/chat\/completions\/?$/, "").replace(/\/+$/, "");
  const apiKey = cleanSetting(env.AI_API_KEY).replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
  const model = cleanSetting(env.AI_MODEL);
  if (!baseUrl) return null;
  if (!apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(baseUrl)) return null;
  return {
    baseUrl,
    apiKey,
    model,
    requestsPerMinute: intEnv(env.AI_REQUESTS_PER_MINUTE, 40, 1, 1e4),
    maxCallsPerQuestion: intEnv(env.AI_MAX_CALLS_PER_QUESTION, 6, 2, 20)
  };
}
var KEY_SHAPES = [
  [/^nvapi-/, "NVIDIA"],
  [/^gsk_/, "Groq"],
  [/^sk-or-/, "OpenRouter"],
  [/^AIza/, "Google Gemini"],
  [/^csk-/, "Cerebras"],
  [/^sk-/, "OpenAI"]
];
var HOST_SHAPES = [
  [/nvidia\.com/, "NVIDIA", "nvapi-"],
  [/groq\.com/, "Groq", "gsk_"],
  [/openrouter\.ai/, "OpenRouter", "sk-or-"],
  [/googleapis\.com/, "Google Gemini", "AIza"],
  [/cerebras\.ai/, "Cerebras", "csk-"],
  [/openai\.com/, "OpenAI", "sk-"]
];
function keyProblem(config, status) {
  if (status !== 401 && status !== 403) return null;
  const host = HOST_SHAPES.find(([re]) => re.test(config.baseUrl));
  const keyFrom2 = KEY_SHAPES.find(([re]) => re.test(config.apiKey))?.[1];
  const k = config.apiKey;
  const masked = !k ? "empty" : k.length >= 20 ? `${k.slice(0, 6)}\u2026${k.slice(-4)} (${k.length} characters)` : `a ${k.length}-character value, too short to be a real key`;
  const steps = "In Vercel \u2192 Settings \u2192 Environment Variables, set AI_API_KEY for Production, then Redeploy (new settings only apply after a redeploy).";
  if (host && keyFrom2 && keyFrom2 !== host[1]) {
    return `AI_BASE_URL is ${host[1]}, but AI_API_KEY looks like a ${keyFrom2} key (${masked}). Put your ${host[1]} key in AI_API_KEY (it starts with \u201C${host[2]}\u201D). ${steps}`;
  }
  return `Your AI provider${host ? ` (${host[1]})` : ""} refused the API key (${status}). The key in use is ${masked}${host ? `; a ${host[1]} key starts with \u201C${host[2]}\u201D` : ""}. Check it was copied whole, that it wasn't deleted, and that it belongs to this provider. ${steps}`;
}
var NOT_CHAT = /embed|whisper|tts|speech|audio|transcri|rerank|guard|safety|moderation|retriev|parakeet|canary|clip|image|vision-only|diffusion|flux|sdxl|ocr|orpheus|asr|nv-ingest/i;
var modelCache = null;
async function listProviderModels(config) {
  const key = `${config.baseUrl}|${config.apiKey.slice(-6)}`;
  if (modelCache && modelCache.key === key && Date.now() - modelCache.at < 10 * 6e4) return modelCache.models;
  const res = await fetch(`${config.baseUrl}/models`, {
    headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
    signal: AbortSignal.timeout(15e3)
  });
  if (!res.ok) throw new AssistantError(keyProblem(config, res.status) ?? `Your AI provider didn't list its models (${res.status}).`);
  const data = await res.json();
  const raw = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
  const models = raw.map((m) => {
    const r = m;
    const id = String(r.id ?? r.name ?? "").replace(/^models\//, "").trim();
    const params = Array.isArray(r.supported_parameters) ? r.supported_parameters.map(String) : null;
    return { id, ...params ? { tools: params.includes("tools") } : {} };
  }).filter((m) => m.id && m.id.length <= 200 && !NOT_CHAT.test(m.id));
  const unique = [...new Map(models.map((m) => [m.id, m])).values()].sort((a, b) => Number(b.tools === true) - Number(a.tools === true) || a.id.localeCompare(b.id)).slice(0, 500);
  modelCache = { key, at: Date.now(), models: unique };
  return unique;
}
function thinkingOff(model) {
  if (/nemotron/i.test(model)) return { before: [{ role: "system", content: "detailed thinking off" }], suffix: "\n/no_think" };
  if (/qwen-?3/i.test(model)) return { before: [], suffix: "\n/no_think" };
  return { before: [], suffix: "" };
}
var slowMessage = (model, seconds) => `The AI model \u201C${model}\u201D didn't answer within ${seconds} seconds. It may be busy, or a slow \u201Cthinking\u201D model. Tap \u201CTest speed\u201D in ${ASSISTANT_NAME}'s Model menu to find a faster one, or use another provider. The instant answers still work.`;
async function pingModel(config, model) {
  const t0 = Date.now();
  const off = thinkingOff(model);
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {} },
      body: JSON.stringify({
        model,
        messages: [...off.before, { role: "system", content: `Reply with the single word OK.${off.suffix}` }, { role: "user", content: "Ping" }]
      }),
      signal: AbortSignal.timeout(3e4)
    });
    if (res.status === 429) throw new AssistantError("The provider says it is busy (too many requests). Try again in a minute.");
    if (!res.ok) throw new AssistantError(keyProblem(config, res.status) ?? `The provider refused this model (${res.status}): ${(await res.text().catch(() => "")).slice(0, 200)}`);
    await res.json();
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new AssistantError(`No answer within 30 seconds: too slow for ${ASSISTANT_NAME}.`);
    }
    throw err;
  }
  return { seconds: Math.round((Date.now() - t0) / 100) / 10 };
}
var SLOW_MODEL = /(^|[-/_.])r1\b|reason|think|qwq|magistral|(^|\/)o[134](-|$)/i;
var PREFERRED = [
  /gpt-oss-120b/i,
  /llama-3\.3-70b/i,
  /llama-4-(maverick|scout)/i,
  /gemini-[\d.]+-flash(?!-lite)/i,
  /gpt-oss-20b/i,
  /gemini-[\d.]+-flash-lite/i,
  /qwen-?3/i,
  /mistral-(large|medium|small)/i,
  /llama-3\.1-(70|405)b/i,
  /gpt-[\d.]+(-mini)?$/i
];
function pickModel(models, baseUrl) {
  const pool = /openrouter\.ai/.test(baseUrl) && models.some((m) => m.id.endsWith(":free")) ? models.filter((m) => m.id.endsWith(":free")) : models;
  const usable = pool.filter((m) => m.tools !== false && !SLOW_MODEL.test(m.id) && !/preview|exp(erimental)?\b|vision|guard/i.test(m.id));
  for (const re of PREFERRED) {
    const hit = usable.filter((m) => re.test(m.id)).sort((a, b) => a.id.length - b.id.length)[0];
    if (hit) return hit.id;
  }
  return (usable.find((m) => m.tools === true) ?? usable[0])?.id ?? null;
}
async function withModel(config) {
  if (config.model) return config;
  let models;
  try {
    models = await listProviderModels(config);
  } catch (err) {
    throw new AssistantError(
      `AI_MODEL is empty and ${ASSISTANT_NAME} couldn't load your provider's models to pick one. ${err instanceof Error ? err.message : ""} You can also set AI_MODEL in Vercel.`.trim()
    );
  }
  const picked = pickModel(models, config.baseUrl);
  if (!picked) throw new AssistantError(`AI_MODEL is empty and your provider lists no chat model ${ASSISTANT_NAME} can use. Set AI_MODEL in Vercel and redeploy.`);
  return { ...config, model: picked, autoModel: true };
}
var REVIEW = ["approved", "pending", "changes", "rejected"];
var FIX = ["in_progress", "retest", "closed", "none"];
var SEVERITIES = ["Critical", "Major", "Minor", "Improvement", "None"];
var fn = (name, description, properties, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } }
});
var TOOLS = [
  fn("campaign_overview", "Counts for the whole campaign: logs by review state, result, fix status and gap register, plus testers and modules. Call this first for any question about totals.", {}),
  fn(
    "find_logs",
    "Find logs (submitted test results). Every filter is optional and they combine. testCaseIds matches QAT IDs exactly (case-insensitive) and reports the ones with no log in notFoundIds. Returns the total and up to `limit` logs.",
    {
      testCaseIds: { type: "array", items: { type: "string" }, description: 'Exact QAT IDs (Test Case#) to match, e.g. ["TC-070","OWN-004"].' },
      excludeTestCaseIds: { type: "array", items: { type: "string" }, description: "QAT IDs to leave out, e.g. the gap register IDs." },
      query: { type: "string", description: "Words to look for in the ID, title, summary, module or tester name." },
      testerName: { type: "string" },
      result: { type: "string", enum: ["Pass", "Fail"] },
      reviewStatus: { type: "string", enum: REVIEW, description: "approved = finalized (counts for points), pending = in review, changes = sent back for a fix, rejected = not approved." },
      fixStatus: { type: "string", enum: FIX },
      inGapRegister: { type: "boolean" },
      severity: { type: "string", enum: SEVERITIES },
      module: { type: "string" },
      dateFrom: { type: "string", description: "YYYY-MM-DD, test day" },
      dateTo: { type: "string", description: "YYYY-MM-DD, test day" },
      limit: { type: "integer", description: "Most logs to list (default 40, at most 300). The total is always exact; ask for more only when you need them all." }
    }
  ),
  fn("get_log", "Everything about one log, including its history of reviews and fix status changes. Give logId, or a testCaseId (lists every log with that ID).", {
    logId: { type: "string" },
    testCaseId: { type: "string" }
  }),
  fn("qat_summary", "The QAT sheet for one day (default today): per tester the cases assigned, done so far, own cases, waiting, what is left, pass/fail/improvement and points so far, plus campaign completion.", {
    date: { type: "string", description: "YYYY-MM-DD" }
  }),
  fn("list_cases", "Test cases assigned to testers (the test list), with whether each is done. Optional filters.", {
    query: { type: "string" },
    testerName: { type: "string" },
    limit: { type: "integer" }
  }),
  fn(
    "propose_change",
    "Propose a change for the admin to confirm. Nothing changes until they tap Confirm, so never say it is done. Use exact logIds from find_logs/get_log. One call per kind of change; for the gap register use entries (one per log) instead of logIds.",
    {
      action: {
        type: "string",
        enum: ["approve", "unapprove", "set_fix_status", "set_gap_register", "clear_gap_register", "send_back", "set_severity", "set_comment", "mark_duplicate", "mark_original", "delete"],
        description: "approve = finalize (counts for points); unapprove = take approval away, back to In review (tester is not asked to change anything); send_back = ask the tester to fix their log (needs comment); set_comment = response shown to the tester; delete = remove logs for good (evidence goes to Drive trash)."
      },
      logIds: { type: "array", items: { type: "string" } },
      entries: {
        type: "array",
        description: "For set_gap_register: one per log, with the register row it belongs to.",
        items: {
          type: "object",
          properties: {
            logId: { type: "string" },
            ref: { type: "string", description: 'Short description of the register row, e.g. "A. Branch access: accountant can switch to HO"' },
            phase: { type: "string" }
          },
          required: ["logId", "ref"],
          additionalProperties: false
        }
      },
      register: { type: "string", description: 'Name of the gap register, e.g. "Gap register 17 Dec"' },
      fixStatus: { type: "string", enum: FIX },
      severity: { type: "string", enum: SEVERITIES },
      comment: { type: "string" },
      reason: { type: "string", description: "One or two sentences the admin reads: why this change." }
    },
    ["action", "reason"]
  )
];
var norm2 = (s) => s.trim().toLowerCase();
var clip = (s, n) => s && s.length > n ? `${s.slice(0, n)}\u2026` : s || "";
var reviewOf = (l) => l.reviewStatus || "approved";
function brief(l) {
  return {
    logId: l.id,
    testCaseId: l.testCaseId,
    tester: l.testerName,
    day: l.date,
    title: clip(l.testTitle || l.description, 100),
    module: l.moduleName || void 0,
    result: l.testResult,
    severity: l.severity,
    review: reviewOf(l),
    fixStatus: l.fixStatus ?? "none",
    gapRegister: l.gap ? `${l.gap.ref}${l.gap.phase ? ` (phase ${l.gap.phase})` : ""}` : void 0,
    duplicate: l.isDuplicate || void 0
  };
}
function countBy(items, key) {
  const out = {};
  for (const t of items) out[key(t)] = (out[key(t)] ?? 0) + 1;
  return out;
}
function overview(ctx) {
  const { campaign: c } = ctx;
  return {
    campaign: c.name,
    startDate: c.startDate,
    endDate: c.endDate,
    today: ctx.today,
    testers: c.testers.filter((t) => t.role !== "admin").map((t) => t.name),
    logs: c.logs.length,
    byReview: countBy(c.logs, reviewOf),
    byResult: countBy(c.logs, (l) => l.testResult),
    byFixStatus: countBy(c.logs, (l) => l.fixStatus ?? "none"),
    inGapRegister: c.logs.filter((l) => l.gap).length,
    failedNotInGapRegister: c.logs.filter((l) => l.testResult === "Fail" && !l.gap).length,
    modules: [...new Set(c.logs.map((l) => l.moduleName).filter(Boolean))].slice(0, 60),
    assignedCases: Object.values(c.assignments ?? {}).reduce((n, a) => n + (a?.tasks?.length ?? 0), 0)
  };
}
function findLogs(ctx, a) {
  const ids = Array.isArray(a.testCaseIds) ? a.testCaseIds.map((x) => norm2(String(x))).filter(Boolean) : [];
  const exclude = new Set(Array.isArray(a.excludeTestCaseIds) ? a.excludeTestCaseIds.map((x) => norm2(String(x))) : []);
  const q2 = typeof a.query === "string" ? norm2(a.query) : "";
  const tester = typeof a.testerName === "string" ? norm2(a.testerName) : "";
  const mod = typeof a.module === "string" ? norm2(a.module) : "";
  const want = new Set(ids);
  const list = ctx.campaign.logs.filter((l) => {
    const id = norm2(l.testCaseId);
    if (want.size && !want.has(id)) return false;
    if (exclude.has(id)) return false;
    if (a.result && l.testResult !== a.result) return false;
    if (a.reviewStatus && reviewOf(l) !== a.reviewStatus) return false;
    if (a.fixStatus && (l.fixStatus ?? "none") !== a.fixStatus) return false;
    if (typeof a.inGapRegister === "boolean" && Boolean(l.gap) !== a.inGapRegister) return false;
    if (a.severity && l.severity !== a.severity) return false;
    if (mod && norm2(l.moduleName || "") !== mod) return false;
    if (tester && !norm2(l.testerName).includes(tester)) return false;
    if (typeof a.dateFrom === "string" && l.date < a.dateFrom) return false;
    if (typeof a.dateTo === "string" && l.date > a.dateTo) return false;
    if (q2) {
      const hay = norm2([l.testCaseId, l.testTitle, l.description, l.moduleName, l.testerName].filter(Boolean).join(" "));
      if (!hay.includes(q2)) return false;
    }
    return true;
  });
  list.sort((x, y) => x.testCaseId.localeCompare(y.testCaseId, void 0, { numeric: true }) || x.date.localeCompare(y.date));
  const limit = Math.min(300, Math.max(1, Number(a.limit) || 100));
  const found = new Set(list.map((l) => norm2(l.testCaseId)));
  const perId = countBy(list, (l) => norm2(l.testCaseId));
  return {
    total: list.length,
    listed: Math.min(limit, list.length),
    ...ids.length ? {
      notFoundIds: ids.filter((id) => !found.has(id)).map((id) => id.toUpperCase()),
      idsWithSeveralLogs: Object.entries(perId).filter(([, n]) => n > 1).map(([id, n]) => `${id.toUpperCase()} (${n} logs)`)
    } : {},
    logs: list.slice(0, limit).map(brief)
  };
}
function getLog(ctx, a) {
  const logs = a.logId ? ctx.campaign.logs.filter((l) => l.id === a.logId) : typeof a.testCaseId === "string" ? ctx.campaign.logs.filter((l) => norm2(l.testCaseId) === norm2(a.testCaseId)) : [];
  if (!logs.length) return { error: "No log found. Use find_logs to search." };
  return {
    logs: logs.slice(0, 10).map((l) => ({
      ...brief(l),
      summary: clip(l.description, 600),
      steps: clip(l.steps, 600),
      expected: clip(l.expectedOutput, 400),
      actual: clip(l.actualOutput, 600),
      reviewedBy: l.reviewedBy,
      reviewNote: l.reviewNote,
      responseToTester: l.adminComment,
      testerReply: l.testerReply,
      points: l.manualXp ?? l.xp,
      gap: l.gap,
      history: (l.history ?? []).slice(-20)
    }))
  };
}
function qatSummary(ctx, a) {
  const day = typeof a.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : ctx.today;
  const rows = qatRowsForDay(ctx.campaign, day);
  const o = qatOverview(rows, ctx.campaign, day);
  return {
    day,
    completionPercent: o.completion,
    expectedByNowPercent: o.expected,
    testers: rows.map((r) => ({
      name: r.name,
      totalCases: r.qatCount,
      doneSoFar: r.allDoneToDate,
      assignedDone: r.doneToDate,
      ownCases: r.extrasToDate,
      waiting: r.waiting,
      left: r.carriedForward,
      passSoFar: r.passToDate,
      failSoFar: r.failToDate,
      improvementSoFar: r.improvementToDate,
      pointsSoFar: r.pointsToDate,
      completionPercent: r.completion,
      remark: r.remark || void 0
    }))
  };
}
function listCases(ctx, a) {
  const q2 = typeof a.query === "string" ? norm2(a.query) : "";
  const tester = typeof a.testerName === "string" ? norm2(a.testerName) : "";
  const names = new Map(ctx.campaign.testers.map((t) => [t.id, t.name]));
  const out = [];
  for (const [testerId, as] of Object.entries(ctx.campaign.assignments ?? {})) {
    const name = names.get(testerId) || testerId;
    if (tester && !norm2(name).includes(tester)) continue;
    for (const t of as?.tasks ?? []) {
      if (q2 && !norm2([t.caseId, t.title, t.module].filter(Boolean).join(" ")).includes(q2)) continue;
      out.push({ caseId: t.caseId, title: clip(t.title, 100), module: t.module, tester: name, assignedOn: t.assignedOn, logged: Boolean(t.logId) });
    }
  }
  const limit = Math.min(300, Math.max(1, Number(a.limit) || 50));
  return { total: out.length, cases: out.slice(0, limit) };
}
function propose(ctx, a) {
  const byId = new Map(ctx.campaign.logs.map((l) => [l.id, l]));
  const action = String(a.action || "");
  const reason = clip(typeof a.reason === "string" ? a.reason : "", 400);
  const comment = typeof a.comment === "string" ? a.comment.trim().slice(0, 1e3) : "";
  const rawIds = [...new Set((Array.isArray(a.logIds) ? a.logIds : []).map(String))];
  const unknown = rawIds.filter((id) => !byId.has(id));
  if (unknown.length) return { error: `Unknown logIds: ${unknown.slice(0, 20).join(", ")}. Use logIds exactly as find_logs returned them.` };
  let logs = rawIds.map((id) => byId.get(id));
  const steps = [];
  let title = "";
  let notes = /* @__PURE__ */ new Map();
  const n = (k, w = "log") => `${k} ${k === 1 ? w : `${w}s`}`;
  if (action === "set_gap_register") {
    const entries = (Array.isArray(a.entries) ? a.entries : []).map((e) => e || {});
    const bad = entries.filter((e) => !byId.has(String(e.logId)) || !String(e.ref || "").trim());
    if (!entries.length || bad.length) return { error: "Give entries: one {logId, ref, phase} per log, with logIds from find_logs." };
    const register = typeof a.register === "string" ? a.register.trim().slice(0, 120) : "";
    const clean2 = entries.map((e) => ({ logId: String(e.logId), ref: String(e.ref).trim().slice(0, 300), ...e.phase ? { phase: String(e.phase).slice(0, 20) } : {} }));
    logs = [...new Map(clean2.map((e) => [e.logId, byId.get(e.logId)])).values()];
    notes = new Map(clean2.map((e) => [e.logId, `${e.ref}${e.phase ? ` \xB7 phase ${e.phase}` : ""}`]));
    steps.push({ action: "set_gap_register", entries: clean2, ...register ? { register } : {} });
    title = `Add ${n(logs.length)} to the gap register${register ? ` (${register})` : ""}`;
  } else {
    if (!logs.length) return { error: "Give logIds." };
    if (logs.length > 1e3) return { error: "At most 1000 logs in one change." };
    const ids = logs.map((l) => l.id);
    if (action === "approve" || action === "unapprove") {
      logs = logs.filter((l) => reviewOf(l) === "approved" === (action === "unapprove"));
      if (!logs.length) return { error: action === "approve" ? "All of those logs are already approved." : "None of those logs are approved." };
      steps.push({ action: action === "approve" ? "approve_logs" : "unapprove_logs", logIds: logs.map((l) => l.id), ...comment ? { comment } : {} });
      title = action === "approve" ? `Approve ${n(logs.length)}` : `Remove approval from ${n(logs.length)} (back to In review)`;
    } else if (action === "set_fix_status") {
      const fs3 = a.fixStatus === "none" ? null : a.fixStatus;
      if (fs3 !== null && !isFixStatus(fs3)) return { error: `fixStatus must be one of ${FIX.join(", ")}.` };
      logs = logs.filter((l) => (l.fixStatus ?? null) !== fs3);
      if (!logs.length) return { error: "Those logs already have that fix status." };
      steps.push({ action: "set_fix_status", logIds: logs.map((l) => l.id), fixStatus: fs3, ...comment ? { comment } : {} });
      title = `Set ${n(logs.length)} to \u201C${fixStatusLabel(fs3 ?? void 0)}\u201D`;
    } else if (action === "clear_gap_register") {
      logs = logs.filter((l) => l.gap);
      if (!logs.length) return { error: "None of those logs are in the gap register." };
      steps.push({ action: "clear_gap_register", logIds: logs.map((l) => l.id) });
      title = `Remove ${n(logs.length)} from the gap register`;
    } else if (action === "send_back") {
      if (!comment) return { error: "send_back needs a comment: what the tester should fix." };
      for (const l of logs) steps.push({ action: "review_log", logId: l.id, decision: "changes", comment });
      title = `Send ${n(logs.length)} back to the testers for a fix`;
    } else if (action === "set_severity") {
      if (!SEVERITIES.includes(a.severity)) return { error: "Give a severity." };
      logs = logs.filter((l) => l.severity !== a.severity);
      if (!logs.length) return { error: "Those logs already have that severity." };
      for (const l of logs) steps.push({ action: "update_severity", logId: l.id, severity: String(a.severity) });
      title = `Set severity of ${n(logs.length)} to ${a.severity}`;
    } else if (action === "set_comment") {
      if (!comment) return { error: "set_comment needs a comment." };
      for (const l of logs) steps.push({ action: "set_admin_comment", logId: l.id, comment });
      title = `Write a response to ${n(logs.length, "tester log")}`;
    } else if (action === "mark_duplicate" || action === "mark_original") {
      logs = logs.filter((l) => Boolean(l.isDuplicate) !== (action === "mark_duplicate"));
      if (!logs.length) return { error: "Those logs are already marked that way." };
      for (const l of logs) steps.push({ action: "toggle_duplicate", logId: l.id });
      title = action === "mark_duplicate" ? `Mark ${n(logs.length)} as duplicate (half points)` : `Mark ${n(logs.length)} as original`;
    } else if (action === "delete") {
      for (let i = 0; i < ids.length; i += 200) steps.push({ action: "delete_logs", logIds: ids.slice(i, i + 200) });
      title = `Delete ${n(logs.length)} for good (evidence goes to Drive trash)`;
    } else {
      return { error: `Unknown action "${action}".` };
    }
  }
  const proposal = {
    id: `p${ctx.proposals.length + 1}-${Date.now().toString(36)}`,
    title,
    ...reason ? { reason } : {},
    steps,
    items: logs.map((l) => ({ logId: l.id, testCaseId: l.testCaseId, testerName: l.testerName, ...notes.get(l.id) ? { note: notes.get(l.id) } : {} }))
  };
  ctx.proposals.push(proposal);
  return {
    proposed: title,
    logs: logs.length,
    note: "Shown to the admin with a Confirm button. It has NOT happened yet: tell the admin what you proposed and ask them to check the list and confirm."
  };
}
function runTool(ctx, name, args) {
  switch (name) {
    case "campaign_overview":
      return overview(ctx);
    case "find_logs":
      return findLogs(ctx, args);
    case "get_log":
      return getLog(ctx, args);
    case "qat_summary":
      return qatSummary(ctx, args);
    case "list_cases":
      return listCases(ctx, args);
    case "propose_change":
      return propose(ctx, args);
    default:
      return { error: `Unknown tool ${name}` };
  }
}
function systemPrompt(ctx, adminName) {
  return `You are ${ASSISTANT_NAME}, the assistant inside TestPool, a QA test tracking platform. You help ${adminName}, an admin of the campaign "${ctx.campaign.name}" (${ctx.campaign.startDate} to ${ctx.campaign.endDate || "open"}). Today is ${ctx.today}.

How TestPool works:
- Testers submit logs: one test result each, with a QAT ID (Test Case#, e.g. TC-070, or OWN-004 for a tester's own case), Pass or Fail, a severity, and evidence.
- Review: approved (finalized; counts for points and the QAT sheet), pending (in review), changes (sent back to the tester to fix their log), rejected.
- Fix status, for failed issues being corrected: ${Object.values(FIX_STATUS_LABEL).join(" \u2192 ")}. "none" means not set.
- Gap register: the list of valid issues being corrected. A log in it carries its register row and phase.
- The QAT sheet tracks each tester's assigned cases, done so far, own cases, waiting and points.

Rules:
- Use the tools for every fact and number. Never guess an ID, a count or a log.
- You cannot change anything yourself. To change something, call propose_change; the admin sees the exact list and confirms. Never say a change is done: say you've proposed it and they need to confirm.
- Be exact with QAT IDs. When the admin gives a list of IDs (for example a gap register), extract every ID, call find_logs with testCaseIds, and report: how many matched, every ID not found (notFoundIds), and IDs with more than one log. Ask the admin how to handle IDs not found or with several logs before proposing changes for them. IDs that don't look like TestPool IDs (e.g. SD3, B3) must be checked, never guessed.
- Approval changes testers' points. Before proposing to remove approval from many logs, say how many logs and testers it affects.
- Keep answers short and clear: plain sentences and short lists, no tables wider than 4 columns.
- Be quick: answer from the overview below when it's enough, without calling a tool. When you need several lookups, request them together in one step.

Campaign overview right now (exact; use it directly): ${JSON.stringify(overview(ctx))}`;
}
var learnedBudgets = /* @__PURE__ */ new Map();
var BUDGET_SHARE = 0.6;
var CUT_NOTE = "\u2026 (cut to fit your AI provider\u2019s size limit: ask a narrower question)";
function estimateTokens(v) {
  return Math.ceil((typeof v === "string" ? v : JSON.stringify(v)).length / 3);
}
function readLimitError(text) {
  const limit = Number(/\blimit:?\s*(\d{3,})/i.exec(text)?.[1]);
  let waitMs;
  const w = /try again in\s*(?:(\d+)m)?\s*(?:([\d.]+)s|(\d+)ms)/i.exec(text);
  if (w) waitMs = Math.ceil((Number(w[1] || 0) * 60 + Number(w[2] || 0)) * 1e3 + Number(w[3] || 0));
  return { ...limit > 0 ? { limit } : {}, ...waitMs && waitMs > 0 ? { waitMs } : {}, perMinute: /per minute|\bTPM\b/i.test(text) };
}
function fitToBudget(messages, fixedTokens, budget) {
  const total = () => fixedTokens + estimateTokens(messages);
  if (total() <= budget) return true;
  const tools = messages.filter((m) => m.role === "tool" && typeof m.content === "string");
  for (let pass = 0; pass < 4 && total() > budget; pass++) {
    for (const m of [...tools].sort((a, b) => String(b.content).length - String(a.content).length)) {
      const over = total() - budget;
      if (over <= 0) break;
      const text = String(m.content);
      const keep = Math.max(600, text.length - over * 3 - CUT_NOTE.length);
      if (keep < text.length - CUT_NOTE.length) m.content = text.slice(0, keep) + CUT_NOTE;
    }
  }
  if (total() > budget) {
    const lastUser = messages.map((m) => m.role).lastIndexOf("user");
    for (let i = 0; i < lastUser && total() > budget; ) {
      if ((messages[i].role === "user" || messages[i].role === "assistant") && !messages[i].tool_calls) {
        messages.splice(i, 1);
      } else i++;
    }
  }
  return total() <= budget;
}
function tooBigMessage(model, limit, needed) {
  return `Your AI provider allows only ${limit ? `${limit.toLocaleString("en-US")} tokens` : "small requests"}${limit ? " a minute" : ""} for \u201C${model}\u201D on your plan, and this question needs more (about ${needed.toLocaleString("en-US")}). Pick a model with a higher limit in the Model menu, start a new chat, or ask a narrower question. The instant answers still work.`;
}
async function runAssistant(opts) {
  const t0 = Date.now();
  const stats = { requests: 0 };
  const out = await answer(opts, stats);
  return { ...out, stats: { requests: stats.requests, seconds: Math.round((Date.now() - t0) / 100) / 10 } };
}
async function answer(opts, stats) {
  const model = opts.model || opts.config.model;
  const ctx = { campaign: opts.campaign, today: opts.today, proposals: [] };
  const deadline = Date.now() + (opts.deadlineMs ?? 5e4);
  const history = opts.messages.filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()).slice(-30).map((m) => ({ role: m.role, content: m.content.slice(0, 6e4) }));
  const off = thinkingOff(model);
  const messages = [...off.before, { role: "system", content: systemPrompt(ctx, opts.adminName) + off.suffix }, ...history];
  const maxCalls = opts.config.maxCallsPerQuestion || 6;
  const budgetKey = `${opts.config.baseUrl}|${model}`;
  const toolTokens = estimateTokens(TOOLS);
  let sizeRetried = false;
  let waits = 0;
  const limited = (sec) => ({
    reply: `${ASSISTANT_NAME} has used its ${opts.config.requestsPerMinute || 40} AI requests for this minute. Ask again in about ${sec} seconds.${ctx.proposals.length ? " The changes below were ready before that, so you can still check and confirm them." : ""}`,
    proposals: ctx.proposals
  });
  for (let round = 0; round < maxCalls; round++) {
    if (opts.rateGate) {
      let slot = await opts.rateGate();
      while (!slot.ok && slot.retryAfterMs <= 8e3 && deadline - Date.now() > slot.retryAfterMs + 6e3) {
        await new Promise((r) => setTimeout(r, slot.retryAfterMs + 50));
        slot = await opts.rateGate();
      }
      if (!slot.ok) return limited(Math.ceil(slot.retryAfterMs / 1e3));
    }
    const left = deadline - Date.now();
    if (left < 4e3) break;
    const budget = learnedBudgets.get(budgetKey);
    if (budget && !fitToBudget(messages, toolTokens, budget)) {
      throw new AssistantError(tooBigMessage(model, Math.round(budget / BUDGET_SHARE), toolTokens + estimateTokens(messages)));
    }
    const last = round === maxCalls - 1;
    stats.requests++;
    const startedAt = Date.now();
    const res = await fetch(`${opts.config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...opts.config.apiKey ? { Authorization: `Bearer ${opts.config.apiKey}` } : {}
      },
      body: JSON.stringify({
        model,
        messages: last ? [...messages, { role: "system", content: "Answer now with what you have found; you cannot look anything else up for this question." }] : messages,
        tools: TOOLS,
        tool_choice: last ? "none" : "auto"
      }),
      signal: AbortSignal.timeout(left)
    }).catch((err) => {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new AssistantError(slowMessage(model, Math.round((Date.now() - startedAt) / 1e3)));
      }
      throw err;
    });
    if (res.status === 429) {
      const text = await res.text().catch(() => "");
      const info = readLimitError(text);
      const header = Number(res.headers.get("retry-after"));
      const waitMs = Number.isFinite(header) && header > 0 ? Math.ceil(header * 1e3) : info.waitMs;
      if (waitMs && waitMs <= 1e4 && waits < 2 && deadline - Date.now() > waitMs + 8e3) {
        waits++;
        await new Promise((r) => setTimeout(r, waitMs + 250));
        round--;
        continue;
      }
      const sec = waitMs ? Math.ceil(waitMs / 1e3) : 0;
      return {
        reply: `${info.perMinute && info.limit ? `Your AI provider\u2019s plan allows ${info.limit.toLocaleString("en-US")} tokens a minute for \u201C${model}\u201D, and they\u2019re used up for now.` : "Your AI provider says it\u2019s busy (too many requests)."} Ask again in ${sec ? `about ${sec} seconds` : "a minute"}${info.perMinute ? ", or pick a model with a higher limit in the Model menu" : ""}.${ctx.proposals.length ? " The changes below were ready before that." : ""}`,
        proposals: ctx.proposals
      };
    }
    if (res.status === 413 || res.status === 400 || res.status === 422) {
      const text = await res.clone().text().catch(() => "");
      if (res.status === 413 || /too large|reduce your message|context length|maximum context/i.test(text)) {
        const info = readLimitError(text);
        const budget2 = Math.floor((info.limit ?? Math.max(2e3, (toolTokens + estimateTokens(messages)) / 2)) * BUDGET_SHARE);
        learnedBudgets.set(budgetKey, Math.min(learnedBudgets.get(budgetKey) ?? Infinity, budget2));
        if (!sizeRetried && fitToBudget(messages, toolTokens, budget2)) {
          sizeRetried = true;
          round--;
          continue;
        }
        throw new AssistantError(tooBigMessage(model, info.limit, toolTokens + estimateTokens(messages)));
      }
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 300);
      throw new AssistantError(keyProblem(opts.config, res.status) ?? `The AI provider answered ${res.status}${text ? `: ${text}` : ""}`);
    }
    const data = await res.json();
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new AssistantError("The AI provider sent an empty answer.");
    const calls = msg.tool_calls ?? [];
    if (!calls.length) return { reply: (msg.content || "").trim() || "I have nothing to add.", proposals: ctx.proposals };
    if (last) {
      return {
        reply: (msg.content || "").trim() || `That question needed more than ${maxCalls} lookups, my limit for one question. Try a narrower question, or split it into steps.${ctx.proposals.length ? " The changes below were ready before that." : ""}`,
        proposals: ctx.proposals
      };
    }
    messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: calls });
    for (const call of calls) {
      let args = {};
      let out;
      try {
        args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
        out = runTool(ctx, call.function?.name || "", args && typeof args === "object" ? args : {});
      } catch {
        out = { error: "The tool input was not valid JSON. Try again." };
      }
      let content = JSON.stringify(out);
      if (content.length > 24e3) content = `${content.slice(0, 24e3)}\u2026 (cut: narrow the search or lower limit)`;
      messages.push({ role: "tool", tool_call_id: call.id, content });
    }
  }
  return {
    reply: ctx.proposals.length ? "I ran out of time before finishing my answer, but the changes below are ready for you to check." : "That took longer than I\u2019m allowed. Try a narrower question, or split it into steps.",
    proposals: ctx.proposals
  };
}
var AssistantError = class extends Error {
};

// src/lib/versioning.ts
function isValidGoogleDriveUrl(raw) {
  const trimmed = cleanPastedUrl(raw);
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "drive.google.com" || host.endsWith(".drive.google.com") || host === "docs.google.com" || host.endsWith(".docs.google.com");
  } catch {
    return false;
  }
}
function extractDriveFolderId(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{10,80}$/.test(trimmed)) return trimmed;
  return "";
}

// src/types/testpool.ts
var MIN_CAMPAIGN_USERS = 5;
var MAX_CAMPAIGN_USERS = 15;

// server.ts
var webPushPromise = null;
function loadWebPush() {
  if (!webPushPromise) {
    webPushPromise = import("web-push").then(
      (m) => m.default ?? m
    );
  }
  return webPushPromise;
}
dotenv.config();
var PORT = Number(process.env.PORT || 3e3);
var USE_FIRESTORE = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT?.trim());
var IS_VERCEL = Boolean(process.env.VERCEL);
var IS_PRODUCTION = process.env.NODE_ENV === "production" || IS_VERCEL;
var CONFIG_ERRORS = [];
var SESSION_SECRET = (() => {
  const configured = process.env.SESSION_SECRET?.trim() || "";
  if (configured) return configured;
  if (IS_PRODUCTION) {
    const msg = "SESSION_SECRET is not set. Add it in your hosting environment variables (e.g. `openssl rand -hex 32`).";
    console.error(`FATAL: ${msg}`);
    if (!IS_VERCEL) process.exit(1);
    CONFIG_ERRORS.push(msg);
    return crypto2.randomBytes(32).toString("hex");
  }
  console.warn(
    "SESSION_SECRET not set: using a random dev secret (sessions reset on restart)."
  );
  return crypto2.randomBytes(32).toString("hex");
})();
if (IS_VERCEL && !USE_FIRESTORE) {
  CONFIG_ERRORS.push(
    "Database is not configured. Set FIREBASE_SERVICE_ACCOUNT to a Firebase service account key so data is stored in Firestore."
  );
} else if (IS_PRODUCTION && !USE_FIRESTORE) {
  console.warn(
    "WARNING: FIREBASE_SERVICE_ACCOUNT not set. Data is stored in .testpool-data.json on local disk. Set it to use Firestore."
  );
}
var SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS ?? "greatifet12@gmail.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
);
var WHATSAPP_FORMAT_ERROR = "Enter the WhatsApp number with its country code, e.g. +234 803 123 4567";
function normalizeWhatsapp(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const compact = text.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}
function isSuperAdminEmail(email) {
  return Boolean(email && SUPER_ADMIN_EMAILS.has(email.toLowerCase()));
}
function rateLimit(maxRequests, windowMs) {
  const hits = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || "unknown";
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 1e4) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1e3)));
      res.status(429).json({ error: "Too many attempts. Please try again later." });
      return;
    }
    next();
  };
}
var FIREBASE_PROJECT_ID = String(firebase_applet_config_default.projectId || "").trim();
var storage = () => getStorage(FIREBASE_PROJECT_ID);
async function getUserByUid(uid) {
  return (await storage()).getUser(uid);
}
async function listUsers() {
  return (await storage()).listUsers();
}
async function getUserByEmail(email) {
  return (await storage()).getUserByEmail(email);
}
async function saveUserRecord(user) {
  await (await storage()).saveUser(user);
}
function sanitizeUser(user) {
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
  return { ...pub, isSuperAdmin: isSuperAdminEmail(user.email) };
}
function companyIdOfUser(u) {
  return u.accountRole === "admin" ? u.companyOwnerId || u.uid : u.companyOwnerId || "";
}
function campaignCompanyId(r) {
  return r.companyId || r.ownerId || "";
}
async function companyHideMoney(user) {
  let companyId = companyIdOfUser(user);
  if (!companyId && user.accountRole === "user") {
    if (user.createdByAdminId) {
      const creator = await getUserByUid(user.createdByAdminId);
      if (creator) companyId = companyIdOfUser(creator);
    }
    if (!companyId) {
      const companies = [
        ...new Set(
          (await listCampaignRecords()).filter((r) => r.testers.some((t) => t.userId === user.uid)).map(campaignCompanyId).filter(Boolean)
        )
      ];
      if (companies.length === 0) return false;
      if (companies.length === 1) {
        companyId = companies[0];
        try {
          const full = await getUserByUid(user.uid);
          if (full && !full.companyOwnerId) {
            full.companyOwnerId = companyId;
            full.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
            await saveUserRecord(full);
          }
        } catch {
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
async function userWithCompanySettings(user) {
  return { ...sanitizeUser(user), hideMoney: await companyHideMoney(user) };
}
async function companyMemberAccounts(admin) {
  const companyId = companyIdOfUser(admin);
  const inCompanyCampaign = /* @__PURE__ */ new Set();
  for (const record of await listCampaignRecords()) {
    if (campaignCompanyId(record) !== companyId) continue;
    for (const t of record.testers) if (t.userId) inCompanyCampaign.add(t.userId);
  }
  const members = [];
  for (const u of await listUsers()) {
    if (u.accountRole === "admin") continue;
    const tagged = u.companyOwnerId === companyId || u.createdByAdminId === admin.uid;
    const untaggedTester = !u.companyOwnerId && inCompanyCampaign.has(u.uid);
    if (!tagged && !untaggedTester) continue;
    if (untaggedTester) {
      u.companyOwnerId = companyId;
      u.companyName = u.companyName || admin.companyName;
      u.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(u);
    }
    members.push(u);
  }
  return members;
}
function canManageCampaign(r, u) {
  if (!u) return false;
  if (r.ownerId && r.ownerId === u.uid) return true;
  return u.accountRole === "admin" && companyIdOfUser(u) === campaignCompanyId(r);
}
function hashPassword(password) {
  const salt = crypto2.randomBytes(16).toString("hex");
  const hash = crypto2.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  const derived = crypto2.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");
  if (derived.length !== stored.length) return false;
  return crypto2.timingSafeEqual(derived, stored);
}
var driveTokenCache = /* @__PURE__ */ new Map();
async function companyDriveFor(ownerUid) {
  const cfg = getOAuthConfig();
  if (!cfg || !ownerUid) return null;
  const owner = await getUserByUid(ownerUid);
  const conn = owner?.companyDrive;
  if (!owner || !conn) return null;
  const getToken = async () => {
    const cached = driveTokenCache.get(ownerUid);
    if (cached && cached.exp > Date.now() + 6e4) return cached.token;
    let refreshToken;
    try {
      refreshToken = decryptSecret(conn.refreshTokenEnc, SESSION_SECRET);
    } catch {
      throw new DriveAuthError("Company Drive needs to be reconnected.");
    }
    const fresh = await refreshAccessToken(cfg, refreshToken);
    driveTokenCache.set(ownerUid, {
      token: fresh.accessToken,
      exp: Date.now() + fresh.expiresIn * 1e3
    });
    return fresh.accessToken;
  };
  return { client: new DriveClient(getToken), owner };
}
async function ensureCompanySheet(record, drive) {
  const token = await drive.client.getAccessToken();
  const companyId = campaignCompanyId(record);
  const company = companyId ? await getUserByUid(companyId) : null;
  const adopt = async (id, url) => {
    if (company && company.companySheetId !== id) {
      company.companySheetId = id;
      company.companySheetUrl = url;
      company.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(company);
    }
    return { id, url };
  };
  if (company?.companySheetId && await canOpenSpreadsheet(token, company.companySheetId)) {
    return {
      id: company.companySheetId,
      url: company.companySheetUrl || `https://docs.google.com/spreadsheets/d/${company.companySheetId}`
    };
  }
  if (record.googleSheetId && await canOpenSpreadsheet(token, record.googleSheetId)) {
    return adopt(
      record.googleSheetId,
      record.googleSheetUrl || `https://docs.google.com/spreadsheets/d/${record.googleSheetId}`
    );
  }
  const created = await createCampaignSpreadsheetServer(token, "TestPool - All Campaigns");
  return adopt(created.id, created.url);
}
async function syncWorkpoolSheet(board, tabs) {
  const drive = await companyDriveFor(board.companyId);
  if (!drive) return null;
  const token = await drive.client.getAccessToken();
  const company = await getUserByUid(board.companyId);
  let id = company?.workpoolSheetId && await canOpenSpreadsheet(token, company.workpoolSheetId) ? company.workpoolSheetId : "";
  const key = `wp:sheet:${board.companyId}`;
  if (!id) id = await drive.client.findFileByKey(key) ?? "";
  if (!id) {
    const folder = await drive.client.ensureFolder(`wp:root:${board.companyId}`, "Workpool", null);
    id = await drive.client.createSpreadsheetIn("Workpool - All Boards", folder, key);
  }
  const url = `https://docs.google.com/spreadsheets/d/${id}`;
  if (company && company.workpoolSheetId !== id) {
    company.workpoolSheetId = id;
    company.workpoolSheetUrl = url;
    company.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await saveUserRecord(company);
  }
  await writeTabsToSpreadsheet(id, token, tabs);
  return { url };
}
async function ensureDayFolder(client, record, tester, date) {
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
async function ensureAssignmentFolder(client, record, tester) {
  const root = evidenceFolders.root(campaignCompanyId(record));
  const rootId = await client.ensureFolder(root.key, root.name, null);
  const camp = evidenceFolders.campaign(record);
  const campId = await client.ensureFolder(camp.key, camp.name, rootId);
  const who = evidenceFolders.tester(record.id, tester.uid, tester.name);
  const testerId = await client.ensureFolder(who.key, who.name, campId);
  return client.ensureFolder(
    `assign:${record.id}:${tester.uid}`,
    "Assignments",
    testerId
  );
}
async function ensureSharedInfoFolder(client, record) {
  const root = evidenceFolders.root(campaignCompanyId(record));
  const rootId = await client.ensureFolder(root.key, root.name, null);
  const camp = evidenceFolders.campaign(record);
  const campId = await client.ensureFolder(camp.key, camp.name, rootId);
  return client.ensureFolder(
    `sharedinfo:${record.id}`,
    "Shared info",
    campId
  );
}
function companyLinesOf(company) {
  if (company.companyLines?.length) return company.companyLines;
  return company.companyWhatsapp ? [{ number: company.companyWhatsapp, label: company.companyWhatsappLabel || company.companyName || "Company" }] : [];
}
function refuseIfArchived(record, res, action = "") {
  if (!isCampaignArchived(record, getLocalDateString())) return false;
  if (action === "set_retention") return false;
  res.status(409).json({
    error: "This campaign is archived, so it is read-only. To reopen it, the admin can push back the archive date in its settings."
  });
  return true;
}
async function cleanUpCampaignGoogleFiles(record) {
  const out = {
    driveFolder: "no_drive",
    looseFiles: 0,
    looseFailed: 0,
    sheet: record.googleSheetId ? "left" : "none"
  };
  let drive = null;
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
      out.driveFolder = "trashed";
    } else {
      out.driveFolder = "none";
    }
  } catch (err) {
    console.error("Campaign delete: could not trash Drive folder", err);
    out.driveFolder = "failed";
  }
  const ids = [
    .../* @__PURE__ */ new Set([
      ...record.logs.map((l) => l.evidenceFileId).filter((x) => Boolean(x)),
      ...record.logs.flatMap((l) => (l.evidenceFiles || []).map((f) => f.fileId)),
      ...Object.values(record.assignments || {}).flatMap(
        (a) => a.tasks.flatMap((t) => (t.files || []).map((f) => f.id))
      ),
      ...(record.testerInfo?.files || []).map((f) => f.id)
    ])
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
          if (err.status !== 404) out.looseFailed += 1;
        }
      })
    );
  }
  if (record.googleSheetId) {
    try {
      await client.trashFile(record.googleSheetId);
      out.sheet = "trashed";
    } catch {
      out.sheet = "left";
    }
  }
  clearFolderCache();
  return out;
}
async function trashDriveFiles(record, fileIds) {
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
function unlinkDeletedLogs(record, logIds) {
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
function allDriveFileIds(record) {
  return [
    ...record.logs.flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...l.evidenceFileId ? [l.evidenceFileId] : []]),
    ...Object.values(record.assignments || {}).flatMap((a) => (a?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id))),
    ...(record.testerInfo?.files || []).map((f) => f.id)
  ];
}
async function fileEvidence(client, record, log) {
  const fileIds = [
    .../* @__PURE__ */ new Set([
      ...(log.evidenceFiles || []).map((f) => f.fileId),
      ...log.evidenceFileId ? [log.evidenceFileId] : []
    ])
  ];
  if (fileIds.length === 0) return;
  const testerName = record.testers.find((t) => t.id === log.testerId)?.name || log.testerName;
  const dayFolder = await ensureDayFolder(
    client,
    record,
    { uid: log.testerId, name: testerName },
    log.date
  );
  for (const [idx, fileId] of fileIds.entries()) {
    const file = await client.getFile(fileId);
    const ext = file.appProperties?.tpExt || "";
    const currentParent = file.parents?.[0];
    const suffix = fileIds.length > 1 ? ` (${idx + 1})` : "";
    await client.updateFile(
      fileId,
      {
        name: `${log.testCaseId} \xB7 ${testerName} \xB7 ${(log.testTitle || log.description).slice(0, 60)}${suffix}${ext}`,
        appProperties: { tpLog: log.id, tpTestCase: log.testCaseId }
      },
      currentParent !== dayFolder ? { addParent: dayFolder, removeParent: currentParent } : void 0
    );
  }
}
function sanitizeTesterInfo(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const r = raw;
  const notes = typeof r.notes === "string" ? r.notes.slice(0, 3e3) : "";
  const links = (Array.isArray(r.links) ? r.links : []).slice(0, 15).map((l) => {
    const item = l || {};
    const url = normalizeAppLink(String(item.url || ""));
    return url ? { label: String(item.label || "").trim().slice(0, 60), url } : null;
  }).filter((l) => Boolean(l));
  const files = (Array.isArray(r.files) ? r.files : []).slice(0, 10).map((raw2) => {
    const f = raw2 || {};
    const id = String(f.id || "").trim();
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return null;
    const size = Number(f.size);
    return {
      id,
      name: String(f.name || "").trim().slice(0, 200) || "file",
      mimeType: String(f.mimeType || "application/octet-stream").slice(0, 100),
      ...Number.isFinite(size) && size > 0 && size <= MAX_EVIDENCE_BYTES ? { size: Math.round(size) } : {}
    };
  }).filter((f) => Boolean(f));
  return notes.trim() || links.length || files.length ? { notes, links, ...files.length ? { files } : {} } : void 0;
}
function publicOrigin(req) {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || req.protocol;
  const host = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim() || req.headers.host || "localhost";
  return `${proto}://${host}`;
}
function safeReturnPath(value) {
  const p = String(value || "/");
  return p.startsWith("/") && !p.startsWith("//") && !p.startsWith("/api") ? p.slice(0, 200) : "/";
}
var indexHtmlCache = null;
async function loadIndexHtml(req) {
  if (indexHtmlCache && Date.now() - indexHtmlCache.at < 5 * 60 * 1e3) {
    return indexHtmlCache.html;
  }
  try {
    const html = IS_VERCEL ? await (await fetch(`${publicOrigin(req)}/`)).text() : await (await import("node:fs/promises")).readFile(
      path3.resolve(process.cwd(), "dist", "index.html"),
      "utf8"
    );
    if (!html.includes('id="root"')) return null;
    indexHtmlCache = { html, at: Date.now() };
    return html;
  } catch (err) {
    console.error("Loading index.html for previews failed:", err);
    return null;
  }
}
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function withPreviewMeta(html, meta) {
  const set = (doc, key, value) => {
    const open = `="${key}" content="`;
    const i = doc.indexOf(open);
    if (i < 0) return doc;
    const start = i + open.length;
    const end = doc.indexOf('"', start);
    return doc.slice(0, start) + escapeHtml(value) + doc.slice(end);
  };
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  const pairs = [
    ["description", meta.description],
    ["og:title", meta.title],
    ["og:description", meta.description],
    ["og:url", meta.url],
    ["og:image", meta.image],
    ["og:image:secure_url", meta.image],
    ["og:image:alt", meta.imageAlt || meta.title],
    ["twitter:title", meta.title],
    ["twitter:description", meta.description],
    ["twitter:image", meta.image]
  ];
  for (const [k, v] of pairs) out = set(out, k, v);
  return out;
}
function inviteSummary(record) {
  const preview = buildPublicInvitePreview(record);
  const days = getCampaignTotalDays(record.startDate, record.endDate);
  const when = isAwaitingStart(record) ? `${days}-day campaign, starts when the admin kicks off` : `${preview.startDate} to ${preview.endDate}`;
  const spots = preview.isFull ? "This campaign is full." : `${Math.max(0, preview.maxUsers - preview.currentUserCount)} spots left.`;
  const company = preview.companyName ? ` for ${preview.companyName}` : "";
  return {
    title: `Join ${preview.campaignName} on TestPool`,
    description: `${preview.ownerName} invited you to test${company}. ${when}. ${spots}`
  };
}
function signCustomToken(user) {
  const payload = {
    uid: user.uid,
    email: user.email,
    accountRole: user.accountRole,
    exp: Math.floor(Date.now() / 1e3) + 60 * 60 * 24 * 7
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf-8").toString(
    "base64url"
  );
  const sig = crypto2.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  return `tp1.${payloadB64}.${sig}`;
}
function verifyCustomToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "tp1") return null;
  const [, payloadB64, sigB64] = parts;
  const expectedSig = crypto2.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto2.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8")
    );
    if (!decoded.uid || decoded.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
var cachedCerts = null;
async function getFirebasePublicCerts() {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!res.ok) {
    throw new Error("Failed to fetch Firebase public certificates");
  }
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = await res.json();
  cachedCerts = { certs, expiresAt: now + maxAgeSec * 1e3 };
  return certs;
}
async function verifyFirebaseIdToken(token) {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf-8")
    );
    if (header.alg !== "RS256" || !header.kid) return null;
    const certs = await getFirebasePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;
    const verifier = crypto2.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    const valid = verifier.verify(pem, Buffer.from(sigB64, "base64url"));
    if (!valid) return null;
    const claims = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8")
    );
    const nowSec = Math.floor(Date.now() / 1e3);
    if (claims.aud !== FIREBASE_PROJECT_ID || claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` || !claims.sub || claims.exp <= nowSec || claims.iat > nowSec + 300) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
var SESSION_COOKIE = "tp_session";
var SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7;
function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC * 1e3
  });
}
function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: "lax",
    path: "/"
  });
}
function readSessionCookie(req) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return "";
      }
    }
  }
  return "";
}
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const cookieToken = bearer ? "" : readSessionCookie(req);
  const token = bearer || cookieToken;
  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (token.startsWith("tp1.")) {
    const verified = verifyCustomToken(token);
    if (!verified) {
      if (cookieToken) clearSessionCookie(res);
      res.status(401).json({ error: "Session expired. Please sign in again." });
      return;
    }
    const userRecord2 = await getUserByUid(verified.uid);
    if (!userRecord2) {
      res.status(401).json({ error: "Account not found" });
      return;
    }
    req.authUser = sanitizeUser(userRecord2);
    next();
    return;
  }
  const fbClaims = await verifyFirebaseIdToken(token);
  if (!fbClaims) {
    res.status(401).json({ error: "Invalid or expired sign-in token" });
    return;
  }
  const userRecord = await getUserByUid(fbClaims.sub);
  if (!userRecord) {
    res.status(404).json({ error: "Profile setup not completed" });
    return;
  }
  req.authUser = sanitizeUser(userRecord);
  next();
}
async function getCampaignRecord(id) {
  return (await storage()).getCampaign(id);
}
async function saveCampaignRecord(record, opts = {}) {
  if (!opts.skipSheetDirty && record.googleSheetId && record.sheetAutoSync !== false) {
    record.sheetDirtyAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  await (await storage()).saveCampaign(record);
}
async function saveSheetMetadata(campaignId, patch) {
  const fresh = await getCampaignRecord(campaignId);
  if (!fresh) return null;
  Object.assign(fresh, patch);
  await saveCampaignRecord(fresh, { skipSheetDirty: true });
  return fresh;
}
async function deleteCampaignRecord(id) {
  return (await storage()).deleteCampaign(id);
}
async function listCampaignRecords() {
  return (await storage()).listCampaigns();
}
function clampUserLimits(rawMin, rawMax) {
  const parsedMax = Number(rawMax);
  const maxUsers = Number.isFinite(parsedMax) ? Math.min(
    MAX_CAMPAIGN_USERS,
    Math.max(MIN_CAMPAIGN_USERS, Math.round(parsedMax))
  ) : MAX_CAMPAIGN_USERS;
  const parsedMin = Number(rawMin);
  let minUsers = Number.isFinite(parsedMin) ? Math.min(
    MAX_CAMPAIGN_USERS,
    Math.max(MIN_CAMPAIGN_USERS, Math.round(parsedMin))
  ) : MIN_CAMPAIGN_USERS;
  if (minUsers > maxUsers) {
    minUsers = maxUsers;
  }
  return { minUsers, maxUsers };
}
function getJoinedTesterCount(record) {
  return record.testers.filter((t) => t.role !== "admin").length;
}
function resolveCompanyName(record) {
  return record.companyName?.trim() || record.projectName?.trim() || record.ownerName?.trim() || record.name;
}
async function findCampaignByCodeOrId(rawCodeOrId) {
  const raw = rawCodeOrId.trim();
  if (!raw) return null;
  const store = await storage();
  return await store.findCampaignByInviteCode(raw) ?? await store.getCampaign(raw);
}
function sanitizeCampaign(record, viewer) {
  const { adminPinHash: _h, adminPinSalt: _s, removedUserIds: _r, sheetDirtyAt: _d, ...publicFields } = record;
  const viewerUid = viewer?.uid;
  const isOwner = canManageCampaign(record, viewer);
  const limits = clampUserLimits(record.minUsers, record.maxUsers);
  const ownTesterId = record.testers.find((t) => t.userId && t.userId === viewerUid)?.id;
  const assignments = isOwner ? record.assignments : ownTesterId && record.assignments?.[ownTesterId] ? { [ownTesterId]: record.assignments[ownTesterId] } : void 0;
  const qatNotes = isOwner ? record.qatNotes : ownTesterId && record.qatNotes?.[ownTesterId] ? { [ownTesterId]: record.qatNotes[ownTesterId] } : void 0;
  const ownCasesBlocked = record.allowOwnCases === false && Object.values(record.assignments ?? {}).some((a) => (a?.tasks ?? []).some((t) => t.caseId));
  return {
    ...publicFields,
    assignments,
    qatNotes,
    ownCasesBlocked,
    canManage: isOwner,
    companyName: resolveCompanyName(record),
    ownerEmail: isOwner ? record.ownerEmail : void 0,
    minUsers: limits.minUsers,
    maxUsers: limits.maxUsers,
    customFields: publicFields.customFields ?? [],
    version: publicFields.version ?? 1,
    versionHistory: publicFields.versionHistory ?? [],
    testers: publicFields.testers.map((t) => ({
      ...t,
      email: isOwner || t.userId === viewerUid ? t.email : void 0
    })),
    logs: isOwner ? publicFields.logs : redactOthersLogs(publicFields.logs, publicFields.testers, viewerUid),
    notifications: isOwner ? publicFields.notifications ?? [] : (publicFields.notifications ?? []).map(
      ({ driveUrl: _d2, ...n }) => n
    ),
    hasAdminPin: false
  };
}
function redactOthersLogs(logs, testers, viewerUid) {
  const myTesterIds = new Set(
    testers.filter((t) => viewerUid && t.userId === viewerUid).map((t) => t.id)
  );
  return logs.map(
    (log) => myTesterIds.has(log.testerId) ? log : {
      id: log.id,
      campaignId: log.campaignId,
      testerId: log.testerId,
      testerName: log.testerName,
      date: log.date,
      dayNumber: log.dayNumber,
      scenarioId: "",
      testCaseId: "",
      description: "",
      prerequisite: "",
      steps: "",
      inputs: "",
      expectedOutput: "",
      actualOutput: "",
      testResult: log.testResult,
      severity: log.severity,
      isDuplicate: log.isDuplicate,
      screenshotUrl: "",
      device: "",
      comments: "",
      manualXp: log.manualXp,
      xp: log.xp,
      // Keep the lifecycle timing so the owner's own QAT (done-so-far,
      // done-today, points) computes from the same record as the admin's.
      reviewStatus: log.reviewStatus,
      reviewedAt: log.reviewedAt,
      createdAt: log.createdAt
    }
  );
}
function nextOwnCaseId(logs) {
  let max = 0;
  for (const l of logs) {
    const m = /^OWN-(\d+)$/i.exec(l.testCaseId || "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `OWN-${String(max + 1).padStart(3, "0")}`;
}
function nextTestCaseId(logs) {
  let max = 0;
  for (const l of logs) {
    const m = /^TC-(\d+)$/i.exec(l.testCaseId || "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `TC-${String(max + 1).padStart(3, "0")}`;
}
async function checkDriveVisibility(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return "unknown";
  }
  if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname)) {
    return "unknown";
  }
  try {
    const res = await fetch(url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(6e3),
      headers: { "User-Agent": "Mozilla/5.0 (TestPool link check)" }
    });
    const location = res.headers.get("location") || "";
    if (res.status >= 300 && res.status < 400) {
      if (/accounts\.google\.com|ServiceLogin|\/signin/i.test(location)) {
        return "private";
      }
      if (location && /^https:\/\/(drive|docs)\.google\.com\//.test(location)) {
        return location === rawUrl ? "unknown" : checkDriveVisibility(location);
      }
      return "unknown";
    }
    if (res.status === 200) return "public";
    if (res.status === 401 || res.status === 403) return "private";
    if (res.status === 404) return "not_found";
    return "unknown";
  } catch {
    return "unknown";
  }
}
function buildJoinPreview(record, viewer) {
  const limits = clampUserLimits(record.minUsers, record.maxUsers);
  const currentUserCount = getJoinedTesterCount(record);
  const isOwner = canManageCampaign(record, viewer);
  const isJoined = record.testers.some((t) => t.userId === viewer.uid);
  const isAdminBlocked = viewer.accountRole === "admin";
  const companyConflict = Boolean(
    viewer.accountRole === "user" && viewer.companyOwnerId && record.ownerId && viewer.companyOwnerId !== campaignCompanyId(record)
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
    requireEvidenceForPass: record.requireEvidenceForPass
  };
}
function buildPublicInvitePreview(record) {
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
    isFull: currentUserCount >= limits.maxUsers
  };
}
function sanitizeCustomFields(raw, fallback = []) {
  if (!Array.isArray(raw)) return fallback;
  const allowedTypes = ["text", "number", "select", "url"];
  const cleaned = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const label = String(obj.label || "").trim().slice(0, 48);
    if (!label) continue;
    let id = String(obj.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
    if (!id) {
      id = `cf_${cleaned.length + 1}_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 16)}`;
    }
    if (seenIds.has(id)) {
      id = `${id}_${cleaned.length + 1}`;
    }
    seenIds.add(id);
    const type = allowedTypes.includes(
      obj.type
    ) ? obj.type : "text";
    const options = type === "select" && Array.isArray(obj.options) ? obj.options.map((o) => String(o || "").trim().slice(0, 40)).filter(Boolean).slice(0, 15) : void 0;
    cleaned.push({
      id,
      label,
      type,
      required: Boolean(obj.required),
      placeholder: obj.placeholder ? String(obj.placeholder).trim().slice(0, 80) : void 0,
      ...options && options.length > 0 ? { options } : {}
    });
  }
  return cleaned;
}
function withHistory(l, by, what, via) {
  const entry = { at: (/* @__PURE__ */ new Date()).toISOString(), by, what, ...via ? { via } : {} };
  return { ...l, history: [...l.history ?? [], entry].slice(-50) };
}
function appendNotification(existing, item) {
  const entry = {
    ...item,
    id: generateId("ntf"),
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  return [entry, ...existing || []].slice(0, 200);
}
var vapidCache = null;
async function getVapid() {
  if (vapidCache) return vapidCache;
  const wp = await loadWebPush();
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@testpool.local";
  if (pub && priv) {
    vapidCache = { publicKey: pub, privateKey: priv, subject };
  } else {
    const keys = wp.generateVAPIDKeys();
    vapidCache = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject };
    console.warn(
      "VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set \u2014 generated ephemeral keys. Set them in env for stable push subscriptions."
    );
  }
  wp.setVapidDetails(vapidCache.subject, vapidCache.publicKey, vapidCache.privateKey);
  return vapidCache;
}
async function pushLatestNotification(record, excludeUid) {
  try {
    const n = record.notifications?.[0];
    if (!n) return;
    const companyId = campaignCompanyId(record);
    const memberUids = /* @__PURE__ */ new Set();
    if (record.ownerId) memberUids.add(record.ownerId);
    for (const t of record.testers) if (t.userId) memberUids.add(t.userId);
    for (const u of await listUsers()) {
      if (u.accountRole === "admin" && companyIdOfUser(u) === companyId) {
        memberUids.add(u.uid);
      }
    }
    if (excludeUid) memberUids.delete(excludeUid);
    await pushToUids(memberUids, {
      title: "TestPool",
      body: `${record.name}: ${n.message}`,
      url: `/campaign/${record.id}`,
      tag: n.id
    });
  } catch (err) {
    console.error("pushLatestNotification failed:", err);
  }
}
async function pushFindsFixed(record, fixedLogs, excludeUid) {
  try {
    const byUid = /* @__PURE__ */ new Map();
    for (const l of fixedLogs) {
      const uid = record.testers.find((t) => t.id === l.testerId)?.userId;
      if (!uid || uid === excludeUid) continue;
      byUid.set(uid, [...byUid.get(uid) ?? [], l.testCaseId]);
    }
    for (const [uid, ids] of byUid) {
      const shown = ids.slice(0, 3).join(", ") + (ids.length > 3 ? ` and ${ids.length - 3} more` : "");
      await pushToUids(/* @__PURE__ */ new Set([uid]), {
        title: ids.length === 1 ? "The issue you found was fixed" : `${ids.length} issues you found were fixed`,
        body: `${record.name}: ${shown}. Thanks for testing.`,
        url: `/campaign/${record.id}`,
        tag: `fixed-${record.id}-${uid}`
      });
    }
  } catch (err) {
    console.error("pushFindsFixed failed:", err);
  }
}
async function pushToUids(uids, message) {
  if (uids.size === 0) return;
  const wp = await loadWebPush();
  await getVapid();
  const payload = JSON.stringify(message);
  for (const uid of uids) {
    const user = await getUserByUid(uid);
    const subs = user?.pushSubscriptions || [];
    if (!user || subs.length === 0) continue;
    const valid = [];
    for (const sub of subs) {
      try {
        await wp.sendNotification(sub, payload);
        valid.push(sub);
      } catch (err) {
        const status = err.statusCode;
        if (status === 404 || status === 410) {
        } else {
          valid.push(sub);
          console.error("Push send failed:", err);
        }
      }
    }
    if (valid.length !== subs.length) {
      user.pushSubscriptions = valid;
      user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(user);
    }
  }
}
function sanitizeNumber(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, n);
}
function sanitizeCurrency(val) {
  if (val === "\u20A6" || val === "$" || val === "\xA3" || val === "\u20AC") return val;
  return "\u20A6";
}
function sanitizePointsConfig(raw, fallback) {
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
      fallback.improvementFull
    ),
    improvementDup: sanitizeNumber(raw.improvementDup, fallback.improvementDup),
    pass: sanitizeNumber(raw.pass, fallback.pass)
  };
}
function sanitizeVisibleFields(raw, fallback) {
  if (!raw) return fallback;
  return {
    scenarioId: typeof raw.scenarioId === "boolean" ? raw.scenarioId : fallback.scenarioId,
    prerequisite: typeof raw.prerequisite === "boolean" ? raw.prerequisite : fallback.prerequisite,
    steps: typeof raw.steps === "boolean" ? raw.steps : fallback.steps,
    inputs: typeof raw.inputs === "boolean" ? raw.inputs : fallback.inputs,
    expectedOutput: typeof raw.expectedOutput === "boolean" ? raw.expectedOutput : fallback.expectedOutput,
    actualOutput: typeof raw.actualOutput === "boolean" ? raw.actualOutput : fallback.actualOutput,
    device: typeof raw.device === "boolean" ? raw.device : fallback.device,
    screenshot: typeof raw.screenshot === "boolean" ? raw.screenshot : fallback.screenshot,
    comments: typeof raw.comments === "boolean" ? raw.comments : fallback.comments,
    moduleName: typeof raw.moduleName === "boolean" ? raw.moduleName : fallback.moduleName ?? true,
    releaseVersion: typeof raw.releaseVersion === "boolean" ? raw.releaseVersion : fallback.releaseVersion ?? true,
    designedMeta: typeof raw.designedMeta === "boolean" ? raw.designedMeta : fallback.designedMeta ?? true,
    dependencies: typeof raw.dependencies === "boolean" ? raw.dependencies : fallback.dependencies ?? true,
    testTitle: typeof raw.testTitle === "boolean" ? raw.testTitle : fallback.testTitle ?? true,
    postCondition: typeof raw.postCondition === "boolean" ? raw.postCondition : fallback.postCondition ?? true
  };
}
function sanitizeSharingMode(val, fallback) {
  if (val === "auto" || val === "manual_percent" || val === "manual_amount") {
    return val;
  }
  return fallback;
}
function sanitizeManualOverrides(raw, fallback) {
  if (!raw || typeof raw !== "object") return fallback || {};
  const cleaned = {};
  for (const [testerId, ov] of Object.entries(raw)) {
    if (!ov || typeof ov !== "object") continue;
    const entry = { testerId };
    if (typeof ov.manualXp === "number" && Number.isFinite(ov.manualXp)) {
      entry.manualXp = Math.max(0, Math.round(ov.manualXp));
    }
    if (typeof ov.sharePercent === "number" && Number.isFinite(ov.sharePercent)) {
      entry.sharePercent = Math.max(0, ov.sharePercent);
    }
    if (typeof ov.participationAmount === "number" && Number.isFinite(ov.participationAmount)) {
      entry.participationAmount = Math.max(0, ov.participationAmount);
    }
    if (typeof ov.performanceAmount === "number" && Number.isFinite(ov.performanceAmount)) {
      entry.performanceAmount = Math.max(0, ov.performanceAmount);
    }
    if (typeof ov.finalPayout === "number" && Number.isFinite(ov.finalPayout)) {
      entry.finalPayout = Math.max(0, ov.finalPayout);
    }
    cleaned[testerId] = entry;
  }
  return cleaned;
}
function recalculateAllLogs(record) {
  const updatedLogs = record.logs.map((log) => ({
    ...log,
    dayNumber: getDayNumberForDate(record.startDate, log.date),
    xp: calculateLogXp(
      log.testResult,
      log.severity,
      log.isDuplicate,
      record.pointsConfig,
      log.manualXp
    )
  }));
  const updated = {
    ...record,
    logs: updatedLogs,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const summary = calculateCampaignSummary(updated);
  updated.testers = updated.testers.map((t) => {
    const st = summary.standings.find((s) => s.tester.id === t.id);
    if (!st) return t;
    return {
      ...t,
      badges: st.badges,
      streak: st.streak,
      league: st.effectiveLeague
    };
  });
  return updated;
}
function createApiApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    next();
  });
  if (CONFIG_ERRORS.length > 0) {
    app.use("/api", (_req, res) => {
      res.status(503).json({ error: `Server misconfigured: ${CONFIG_ERRORS.join(" ")}` });
    });
  }
  app.use(express.json({ limit: "6mb" }));
  const authLimiter = rateLimit(20, 15 * 60 * 1e3);
  app.post(
    ["/api/auth/login", "/api/auth/register", "/api/auth/google"],
    authLimiter
  );
  app.get("/api/public/invite/:code", async (req, res) => {
    try {
      const rawCode = String(req.params.code || "").trim();
      if (!rawCode) {
        res.status(400).json({ error: "Invite code is required" });
        return;
      }
      const match = await findCampaignByCodeOrId(rawCode);
      if (!match) {
        res.status(404).json({ error: "Invite link not found" });
        return;
      }
      res.json({ invite: buildPublicInvitePreview(match) });
    } catch (err) {
      console.error("GET /api/public/invite/:code error:", err);
      res.status(500).json({ error: "Failed to resolve invite link" });
    }
  });
  app.get(
    "/api/auth/me",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      res.json({
        user: { ...authUser, hideMoney: await companyHideMoney(authUser) }
      });
    }
  );
  app.put(
    "/api/company/hide-money",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only company admins can change this" });
          return;
        }
        const hidden = Boolean((req.body || {}).hidden);
        const companyId = companyIdOfUser(authUser);
        const company = await getUserByUid(companyId);
        if (!company) {
          res.status(404).json({ error: "Company not found" });
          return;
        }
        company.hideMoney = hidden;
        company.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveUserRecord(company);
        res.json({ hidden });
      } catch (err) {
        console.error("PUT /api/company/hide-money error:", err);
        res.status(500).json({ error: "Failed to save money visibility" });
      }
    }
  );
  app.get("/api/push/vapid-public-key", async (_req, res) => {
    try {
      const v = await getVapid();
      res.json({ publicKey: v.publicKey });
    } catch {
      res.json({ publicKey: null });
    }
  });
  app.post(
    "/api/push/subscribe",
    requireAuth,
    async (req, res) => {
      const sub = (req.body || {}).subscription;
      const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : "";
      const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : "";
      if (!endpoint || !p256dh || !auth) {
        res.status(400).json({ error: "Invalid push subscription" });
        return;
      }
      const user = await getUserByUid(req.authUser.uid);
      if (!user) {
        res.status(404).json({ error: "User not found" });
        return;
      }
      const subs = (user.pushSubscriptions || []).filter((s) => s.endpoint !== endpoint);
      subs.push({ endpoint, keys: { p256dh, auth } });
      user.pushSubscriptions = subs.slice(-5);
      user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(user);
      res.json({ ok: true });
    }
  );
  app.post(
    "/api/push/unsubscribe",
    requireAuth,
    async (req, res) => {
      const endpoint = String((req.body || {}).endpoint || "");
      const user = await getUserByUid(req.authUser.uid);
      if (!user) {
        res.status(404).json({ error: "User not found" });
        return;
      }
      user.pushSubscriptions = (user.pushSubscriptions || []).filter(
        (s) => s.endpoint !== endpoint
      );
      user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(user);
      res.json({ ok: true });
    }
  );
  app.post("/api/auth/logout", (_req, res) => {
    clearSessionCookie(res);
    res.json({ success: true });
  });
  app.post("/api/auth/register", async (req, res) => {
    try {
      const body = req.body || {};
      const name = String(body.name || "").trim().slice(0, 60);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const accountRole = body.accountRole === "admin" ? "admin" : "user";
      const requestedCompanyName = String(body.companyName || "").trim().slice(0, 80);
      const inviteCode = String(body.inviteCode || "").trim();
      if (!name) {
        res.status(400).json({ error: "Full name is required" });
        return;
      }
      if (accountRole === "admin" && !requestedCompanyName) {
        res.status(400).json({ error: "Company or team name is required for Admin accounts" });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "Valid email address is required" });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: "Password must be at least 8 characters long" });
        return;
      }
      const existing = await getUserByEmail(email);
      if (existing) {
        res.status(409).json({
          error: "An account with this email already exists. Please sign in."
        });
        return;
      }
      const uid = generateId("usr");
      let companyName = accountRole === "admin" ? requestedCompanyName : void 0;
      let companyOwnerId = accountRole === "admin" ? uid : void 0;
      if (accountRole === "user" && inviteCode) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          companyOwnerId = campaignCompanyId(invitedCampaign);
          companyName = resolveCompanyName(invitedCampaign);
        }
      }
      const { salt, hash } = hashPassword(password);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const user = {
        uid,
        email,
        name,
        accountRole,
        provider: "password",
        ...companyName ? { companyName } : {},
        ...companyOwnerId ? { companyOwnerId } : {},
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await saveUserRecord(user);
      const token = signCustomToken(user);
      setSessionCookie(res, token);
      res.status(201).json({ token, user: await userWithCompanySettings(user) });
    } catch (err) {
      console.error("POST /api/auth/register error:", err);
      res.status(500).json({ error: "Failed to create account" });
    }
  });
  app.post("/api/auth/login", async (req, res) => {
    try {
      const body = req.body || {};
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const inviteCode = String(body.inviteCode || "").trim();
      const user = await getUserByEmail(email);
      if (!user || user.provider !== "password" || !user.passwordSalt || !user.passwordHash) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
      if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }
      if (user.accountRole === "user" && inviteCode && !user.companyOwnerId) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          user.companyOwnerId = campaignCompanyId(invitedCampaign);
          user.companyName = resolveCompanyName(invitedCampaign);
          user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveUserRecord(user);
        }
      }
      const token = signCustomToken(user);
      setSessionCookie(res, token);
      res.json({ token, user: await userWithCompanySettings(user) });
    } catch (err) {
      console.error("POST /api/auth/login error:", err);
      res.status(500).json({ error: "Failed to sign in" });
    }
  });
  app.post("/api/auth/google", async (req, res) => {
    try {
      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
      if (!token) {
        res.status(401).json({ error: "Google sign-in token is required" });
        return;
      }
      const claims = await verifyFirebaseIdToken(token);
      if (!claims || !claims.email) {
        res.status(401).json({ error: "Invalid Google sign-in token" });
        return;
      }
      const body = req.body || {};
      const existing = await getUserByUid(claims.sub);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const inviteCode = String(body.inviteCode || "").trim();
      if (existing) {
        if (existing.accountRole === "user" && inviteCode && !existing.companyOwnerId) {
          const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
          if (invitedCampaign && invitedCampaign.ownerId) {
            existing.companyOwnerId = campaignCompanyId(invitedCampaign);
            existing.companyName = resolveCompanyName(invitedCampaign);
            existing.updatedAt = nowIso;
            await saveUserRecord(existing);
          }
        }
        res.json({ user: await userWithCompanySettings(existing) });
        return;
      }
      if (body.accountRole !== "admin" && body.accountRole !== "user") {
        res.status(404).json({ error: "Account setup required", needsOnboarding: true });
        return;
      }
      const accountRole = body.accountRole === "admin" ? "admin" : "user";
      const displayName = String(body.name || claims.name || claims.email.split("@")[0] || "User").trim().slice(0, 60) || "User";
      const requestedCompanyName = String(body.companyName || "").trim().slice(0, 80);
      let companyName = accountRole === "admin" ? requestedCompanyName || `${displayName}'s Team` : void 0;
      let companyOwnerId = accountRole === "admin" ? claims.sub : void 0;
      if (accountRole === "user" && inviteCode) {
        const invitedCampaign = await findCampaignByCodeOrId(inviteCode);
        if (invitedCampaign && invitedCampaign.ownerId) {
          companyOwnerId = campaignCompanyId(invitedCampaign);
          companyName = resolveCompanyName(invitedCampaign);
        }
      }
      const created = {
        uid: claims.sub,
        email: claims.email.toLowerCase(),
        name: displayName,
        accountRole,
        provider: "google",
        ...companyName ? { companyName } : {},
        ...companyOwnerId ? { companyOwnerId } : {},
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await saveUserRecord(created);
      res.status(201).json({ user: await userWithCompanySettings(created) });
    } catch (err) {
      console.error("POST /api/auth/google error:", err);
      res.status(500).json({ error: "Google sign-in failed" });
    }
  });
  app.put(
    "/api/auth/profile",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        const user = await getUserByUid(authUser.uid);
        if (!user) {
          res.status(404).json({ error: "User not found" });
          return;
        }
        if (body.whatsapp !== void 0 && user.accountRole === "admin") {
          const number = normalizeWhatsapp(body.whatsapp);
          if (number === null) {
            res.status(400).json({ error: WHATSAPP_FORMAT_ERROR });
            return;
          }
          if (number) user.whatsapp = number;
          else delete user.whatsapp;
        }
        if (body.name !== void 0) {
          user.name = String(body.name || "").trim().slice(0, 60) || user.name;
        }
        if (body.companyName !== void 0 && user.accountRole === "admin") {
          user.companyName = String(body.companyName || "").trim().slice(0, 80) || user.companyName;
        }
        let seedChanged = false;
        if (body.avatarSeed !== void 0) {
          const seed = String(body.avatarSeed || "").toLowerCase();
          if (!/^[a-z0-9]{1,24}$/.test(seed)) {
            res.status(400).json({ error: "Invalid avatar" });
            return;
          }
          seedChanged = seed !== user.avatarSeed;
          user.avatarSeed = seed;
        }
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveUserRecord(user);
        if (seedChanged) {
          for (const record of await listCampaignRecords()) {
            const mine = record.testers.filter((t) => t.userId === user.uid);
            if (mine.length === 0) continue;
            for (const t of mine) t.avatarSeed = user.avatarSeed;
            await saveCampaignRecord(record);
          }
        }
        res.json({ user: await userWithCompanySettings(user) });
      } catch (err) {
        console.error("PUT /api/auth/profile error:", err);
        res.status(500).json({ error: "Failed to update profile" });
      }
    }
  );
  app.get(
    "/api/company/whatsapp",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      if (authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Only company admins can see this" });
        return;
      }
      const company = await getUserByUid(companyIdOfUser(authUser));
      res.json({ lines: company ? companyLinesOf(company) : [] });
    }
  );
  app.put(
    "/api/company/whatsapp",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only company admins can change this" });
          return;
        }
        const body = req.body || {};
        const raw = Array.isArray(body.lines) ? body.lines.slice(0, 5) : [];
        const lines = [];
        for (const item of raw) {
          const l = item || {};
          const number = normalizeWhatsapp(l.number);
          if (number === null) {
            res.status(400).json({ error: WHATSAPP_FORMAT_ERROR });
            return;
          }
          if (!number) continue;
          const label = String(l.label ?? "").trim().slice(0, 40);
          if (!label) {
            res.status(400).json({ error: "Give each number a label, e.g. \u201CDaily reports\u201D or \u201CAda (MD)\u201D." });
            return;
          }
          if (!lines.some((x) => x.number === number)) lines.push({ number, label });
        }
        const company = await getUserByUid(companyIdOfUser(authUser));
        if (!company) {
          res.status(404).json({ error: "Company not found" });
          return;
        }
        if (lines.length) {
          company.companyLines = lines;
          company.companyWhatsapp = lines[0].number;
          company.companyWhatsappLabel = lines[0].label;
        } else {
          delete company.companyLines;
          delete company.companyWhatsapp;
          delete company.companyWhatsappLabel;
        }
        company.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveUserRecord(company);
        res.json({ lines: companyLinesOf(company) });
      } catch (err) {
        console.error("PUT /api/company/whatsapp error:", err);
        res.status(500).json({ error: "Failed to save the WhatsApp line" });
      }
    }
  );
  app.get(
    "/api/company/contacts",
    requireAuth,
    async (req, res) => {
      try {
        const companyId = companyIdOfUser(req.authUser);
        if (!companyId) {
          res.json({ contacts: [] });
          return;
        }
        const company = await getUserByUid(companyId);
        const companyLine = (company ? companyLinesOf(company) : []).map((l, i) => ({
          uid: `company-${i}`,
          name: l.label,
          whatsapp: l.number,
          isOwner: false,
          isCompany: true
        }));
        const people = (await listUsers()).filter(
          (u) => u.accountRole === "admin" && u.whatsapp && (u.uid === companyId || u.companyOwnerId === companyId)
        ).map((u) => ({ uid: u.uid, name: u.name, whatsapp: u.whatsapp, isOwner: u.uid === companyId })).sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name));
        const contacts = [
          ...companyLine,
          ...people.filter((p) => !companyLine.some((c) => c.whatsapp === p.whatsapp))
        ];
        res.json({ contacts });
      } catch (err) {
        console.error("GET /api/company/contacts error:", err);
        res.status(500).json({ error: "Failed to load contacts" });
      }
    }
  );
  app.delete(
    "/api/auth/account",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        await (await storage()).deleteUser(authUser.uid);
        if (authUser.accountRole === "admin") {
          const allComps = await listCampaignRecords();
          for (const c of allComps) {
            if (c.ownerId === authUser.uid) {
              await deleteCampaignRecord(c.id);
            }
          }
        }
        clearSessionCookie(res);
        res.json({ success: true });
      } catch (err) {
        console.error("DELETE /api/auth/account error:", err);
        res.status(500).json({ error: "Failed to delete account" });
      }
    }
  );
  app.get(
    "/api/super-admin/overview",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (!isSuperAdminEmail(authUser.email)) {
          res.status(403).json({ error: "Super admin access required" });
          return;
        }
        const users = (await listUsers()).map(sanitizeUser);
        const campaigns = await listCampaignRecords();
        res.json({ users, campaigns });
      } catch (err) {
        console.error("GET /api/super-admin/overview error:", err);
        res.status(500).json({ error: "Failed to load super admin overview" });
      }
    }
  );
  app.delete(
    "/api/super-admin/campaign/:id",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (!isSuperAdminEmail(authUser.email)) {
          res.status(403).json({ error: "Super admin access required" });
          return;
        }
        const id = String(req.params.id || "").trim();
        const deleted = await deleteCampaignRecord(id);
        if (!deleted) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        res.json({ success: true });
      } catch (err) {
        console.error("DELETE /api/super-admin/campaign/:id error:", err);
        res.status(500).json({ error: "Failed to delete campaign" });
      }
    }
  );
  app.get(
    "/api/admin/staff",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only Admin accounts can view staff accounts" });
          return;
        }
        const staff = (await companyMemberAccounts(authUser)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(sanitizeUser);
        res.json({ staff });
      } catch (err) {
        console.error("GET /api/admin/staff error:", err);
        res.status(500).json({ error: "Failed to load staff accounts" });
      }
    }
  );
  app.post(
    "/api/admin/staff",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only Admin accounts can create staff accounts" });
          return;
        }
        const body = req.body || {};
        const name = String(body.name || "").trim().slice(0, 60);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const campaignId = String(body.campaignId || "").trim();
        if (!name) {
          res.status(400).json({ error: "Staff full name is required" });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: "Valid staff email address is required" });
          return;
        }
        if (password.length < 8) {
          res.status(400).json({ error: "Password must be at least 8 characters long" });
          return;
        }
        const existingUser = await getUserByEmail(email);
        if (existingUser) {
          res.status(409).json({
            error: "An account with this email already exists."
          });
          return;
        }
        let targetCampaign = null;
        if (campaignId) {
          targetCampaign = await getCampaignRecord(campaignId);
          if (!targetCampaign) {
            res.status(404).json({ error: "Selected campaign not found" });
            return;
          }
          if (!canManageCampaign(targetCampaign, authUser)) {
            res.status(403).json({
              error: "Only the campaign owner admin can add staff to it"
            });
            return;
          }
          const limits = clampUserLimits(
            targetCampaign.minUsers,
            targetCampaign.maxUsers
          );
          const currentCount = getJoinedTesterCount(targetCampaign);
          if (currentCount >= limits.maxUsers) {
            res.status(403).json({
              error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`
            });
            return;
          }
        }
        const { salt, hash } = hashPassword(password);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const boundCompanyName = targetCampaign ? resolveCompanyName(targetCampaign) : authUser.companyName || authUser.name;
        const staffRecord = {
          uid: generateId("usr"),
          email,
          name,
          accountRole: "user",
          provider: "password",
          companyOwnerId: companyIdOfUser(authUser),
          companyName: boundCompanyName,
          createdByAdminId: authUser.uid,
          passwordSalt: salt,
          passwordHash: hash,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await saveUserRecord(staffRecord);
        let sanitizedCampaign;
        if (targetCampaign) {
          const limits = clampUserLimits(
            targetCampaign.minUsers,
            targetCampaign.maxUsers
          );
          targetCampaign.testers.push({
            id: generateId("tester"),
            userId: staffRecord.uid,
            email: staffRecord.email,
            name: staffRecord.name,
            role: "tester",
            league: targetCampaign.league,
            badges: [],
            streak: 0,
            joinedAt: nowIso
          });
          targetCampaign.minUsers = limits.minUsers;
          targetCampaign.maxUsers = limits.maxUsers;
          targetCampaign.updatedAt = nowIso;
          await saveCampaignRecord(targetCampaign);
          sanitizedCampaign = sanitizeCampaign(targetCampaign, authUser);
        }
        res.status(201).json({
          staff: sanitizeUser(staffRecord),
          ...sanitizedCampaign ? { campaign: sanitizedCampaign } : {}
        });
      } catch (err) {
        console.error("POST /api/admin/staff error:", err);
        res.status(500).json({ error: "Failed to create staff account" });
      }
    }
  );
  function removeTesterFromRecord(record, testerId) {
    const tester = record.testers.find((t) => t.id === testerId);
    if (!tester) return 0;
    const before = record.logs.length;
    record.logs = record.logs.filter((l) => l.testerId !== testerId);
    record.testers = record.testers.filter((t) => t.id !== testerId);
    if (record.assignments?.[testerId]) {
      const next = { ...record.assignments };
      delete next[testerId];
      record.assignments = next;
    }
    if (tester.userId && !record.removedUserIds?.includes(tester.userId)) {
      record.removedUserIds = [...record.removedUserIds || [], tester.userId];
    }
    record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return before - record.logs.length;
  }
  app.delete(
    "/api/campaign/:id/testers/:testerId",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const record = await getCampaignRecord(String(req.params.id || ""));
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const testerId = String(req.params.testerId || "");
        if (!record.testers.some((t) => t.id === testerId && t.role !== "admin")) {
          res.status(404).json({ error: "Tester not found" });
          return;
        }
        const testerFileIds = [
          ...record.logs.filter((l) => l.testerId === testerId).flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...l.evidenceFileId ? [l.evidenceFileId] : []]),
          ...(record.assignments?.[testerId]?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id))
        ];
        const logsRemoved = removeTesterFromRecord(record, testerId);
        await saveCampaignRecord(record);
        const evidenceNotTrashed = await trashDriveFiles(record, testerFileIds);
        res.json({ campaign: sanitizeCampaign(record, authUser), logsRemoved, ...evidenceNotTrashed ? { evidenceNotTrashed } : {} });
      } catch (err) {
        console.error("DELETE /api/campaign/:id/testers error:", err);
        res.status(500).json({ error: "Failed to remove tester" });
      }
    }
  );
  app.delete(
    "/api/admin/staff/:uid",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Admins only" });
          return;
        }
        const companyId = companyIdOfUser(authUser);
        const targetUid = String(req.params.uid || "");
        const target = (await companyMemberAccounts(authUser)).find((u) => u.uid === targetUid);
        if (!target) {
          res.status(404).json({ error: "Account not found" });
          return;
        }
        let campaigns = 0;
        let logsRemoved = 0;
        for (const record of await listCampaignRecords()) {
          if (campaignCompanyId(record) !== companyId) continue;
          const tester = record.testers.find((t) => t.userId === target.uid);
          if (!tester) continue;
          const testerFileIds = [
            ...record.logs.filter((l) => l.testerId === tester.id).flatMap((l) => [...(l.evidenceFiles || []).map((f) => f.fileId), ...l.evidenceFileId ? [l.evidenceFileId] : []]),
            ...(record.assignments?.[tester.id]?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id))
          ];
          logsRemoved += removeTesterFromRecord(record, tester.id);
          await saveCampaignRecord(record);
          await trashDriveFiles(record, testerFileIds);
          campaigns += 1;
        }
        let boards = 0;
        try {
          const work = await getWorkStorage(FIREBASE_PROJECT_ID);
          for (const b of await work.listSprintsByCompany(companyId)) {
            if (!b.memberIds.includes(target.uid)) continue;
            await work.updateSprint(b.id, (cur) => ({
              ...cur,
              members: cur.members.filter((m) => m.id !== target.uid),
              memberIds: cur.memberIds.filter((id) => id !== target.uid),
              removedIds: [.../* @__PURE__ */ new Set([...cur.removedIds ?? [], target.uid])],
              updatedAt: (/* @__PURE__ */ new Date()).toISOString()
            }));
            boards += 1;
          }
        } catch (err) {
          console.error("Removing deleted account from Workpool boards failed:", err);
        }
        await (await storage()).deleteUser(target.uid);
        res.json({ success: true, campaigns, logsRemoved, boards });
      } catch (err) {
        console.error("DELETE /api/admin/staff error:", err);
        res.status(500).json({ error: "Failed to remove account" });
      }
    }
  );
  app.post(
    "/api/campaign/:id/add-staff",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        if (authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only Admin accounts can enroll staff" });
          return;
        }
        const id = String(req.params.id || "").trim();
        const body = req.body || {};
        const staffUid = String(body.staffUid || "").trim();
        if (!staffUid) {
          res.status(400).json({ error: "staffUid is required" });
          return;
        }
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({
            error: "Only the campaign owner admin can add staff to this campaign"
          });
          return;
        }
        const staffUser = await getUserByUid(staffUid);
        if (!staffUser || staffUser.createdByAdminId !== authUser.uid && staffUser.companyOwnerId !== companyIdOfUser(authUser)) {
          res.status(404).json({ error: "Staff account not found under your admin profile" });
          return;
        }
        if (staffUser.accountRole === "admin") {
          res.status(403).json({ error: "Admin accounts cannot participate in campaigns" });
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
          res.json({ campaign: sanitizeCampaign(record, authUser) });
          return;
        }
        const limits = clampUserLimits(record.minUsers, record.maxUsers);
        const currentCount = getJoinedTesterCount(record);
        if (currentCount >= limits.maxUsers) {
          res.status(403).json({
            error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`
          });
          return;
        }
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        record.testers.push({
          id: generateId("tester"),
          userId: staffUser.uid,
          ...staffUser.avatarSeed ? { avatarSeed: staffUser.avatarSeed } : {},
          email: staffUser.email,
          name: staffUser.name,
          role: "tester",
          league: record.league,
          badges: [],
          streak: 0,
          joinedAt: nowIso
        });
        record.minUsers = limits.minUsers;
        record.maxUsers = limits.maxUsers;
        record.updatedAt = nowIso;
        await saveCampaignRecord(record);
        res.json({ campaign: sanitizeCampaign(record, authUser) });
      } catch (err) {
        console.error("POST /api/campaign/:id/add-staff error:", err);
        res.status(500).json({ error: "Failed to enroll staff in campaign" });
      }
    }
  );
  app.get(
    "/api/campaigns",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const uid = authUser.uid;
        let records = await listCampaignRecords();
        if (authUser.accountRole === "admin") {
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
              console.error("Auto-delete failed for campaign", r.id, err);
            }
          }
          if (due.length) records = records.filter((r) => !due.includes(r));
        }
        const visible = records.filter((r) => {
          if (authUser.accountRole === "admin") {
            return canManageCampaign(r, authUser);
          }
          const isTester = r.testers.some((t) => t.userId === uid);
          if (!isTester) return false;
          if (authUser.companyOwnerId && campaignCompanyId(r)) {
            return campaignCompanyId(r) === authUser.companyOwnerId;
          }
          return true;
        });
        res.json({ campaigns: visible.map((r) => sanitizeCampaign(r, authUser)) });
      } catch (err) {
        console.error("GET /api/campaigns error:", err);
        res.status(500).json({ error: "Failed to load campaigns" });
      }
    }
  );
  app.get(
    "/api/join/:code",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const rawCode = String(req.params.code || "").trim();
        if (!rawCode) {
          res.status(400).json({ error: "Invite code is required" });
          return;
        }
        const match = await findCampaignByCodeOrId(rawCode);
        if (!match) {
          res.status(404).json({ error: "Campaign not found for that invite code" });
          return;
        }
        res.json({ preview: buildJoinPreview(match, authUser) });
      } catch (err) {
        console.error("GET /api/join/:code error:", err);
        res.status(500).json({ error: "Failed to look up invite code" });
      }
    }
  );
  app.post(
    "/api/join",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        let record = null;
        if (body.campaignId) {
          record = await getCampaignRecord(body.campaignId);
        } else if (body.inviteCode) {
          record = await findCampaignByCodeOrId(body.inviteCode);
        }
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (record.removedUserIds?.includes(authUser.uid)) {
          res.status(403).json({
            error: "You were removed from this campaign. Ask the admin to add you back."
          });
          return;
        }
        if (authUser.accountRole === "admin" || record.ownerId === authUser.uid) {
          res.status(403).json({
            error: "Admin accounts cannot participate in campaigns. Only Staff / Tester accounts can join as participants."
          });
          return;
        }
        const freshUser = await getUserByUid(authUser.uid);
        const targetCompanyOwnerId = campaignCompanyId(record);
        const targetCompanyName = resolveCompanyName(record);
        if (freshUser?.companyOwnerId && targetCompanyOwnerId && freshUser.companyOwnerId !== targetCompanyOwnerId) {
          res.status(403).json({
            error: `You can only participate within your company (${freshUser.companyName || "assigned team"}). This campaign belongs to ${targetCompanyName}.`
          });
          return;
        }
        if (freshUser && !freshUser.companyOwnerId && targetCompanyOwnerId) {
          freshUser.companyOwnerId = targetCompanyOwnerId;
          freshUser.companyName = targetCompanyName;
          freshUser.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveUserRecord(freshUser);
        }
        const trimmedName = String(body.name || authUser.name || "").trim().slice(0, 60);
        if (!trimmedName) {
          res.status(400).json({ error: "Please enter your name" });
          return;
        }
        const limits = clampUserLimits(record.minUsers, record.maxUsers);
        let activeTester = record.testers.find(
          (t) => t.userId === authUser.uid
        );
        if (activeTester) {
          activeTester.name = trimmedName;
          activeTester.email = authUser.email;
        } else {
          const currentCount = getJoinedTesterCount(record);
          if (currentCount >= limits.maxUsers) {
            res.status(403).json({
              error: `This campaign is full (${currentCount}/${limits.maxUsers} users joined).`
            });
            return;
          }
          activeTester = {
            id: generateId("tester"),
            userId: authUser.uid,
            ...authUser.avatarSeed ? { avatarSeed: authUser.avatarSeed } : {},
            email: authUser.email,
            name: trimmedName,
            role: "tester",
            league: record.league,
            badges: [],
            streak: 0,
            joinedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          record.testers.push(activeTester);
        }
        record.minUsers = limits.minUsers;
        record.maxUsers = limits.maxUsers;
        record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveCampaignRecord(record);
        res.json({
          campaign: sanitizeCampaign(record, authUser),
          tester: activeTester
        });
      } catch (err) {
        console.error("POST /api/join error:", err);
        res.status(500).json({ error: "Failed to join campaign" });
      }
    }
  );
  app.get(
    "/api/campaign/:id",
    requireAuth,
    async (req, res) => {
      try {
        const uid = req.authUser.uid;
        const id = String(req.params.id || "").trim();
        if (!id) {
          res.status(400).json({ error: "Campaign ID is required" });
          return;
        }
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        const isMember = canManageCampaign(record, req.authUser) || record.testers.some((t) => t.userId === uid);
        if (!isMember) {
          res.status(403).json({
            error: "You do not have access to this campaign. Join using the invite link first."
          });
          return;
        }
        res.json({ campaign: sanitizeCampaign(record, req.authUser) });
      } catch (err) {
        console.error("GET /api/campaign/:id error:", err);
        res.status(500).json({ error: "Failed to load campaign" });
      }
    }
  );
  app.post(
    "/api/campaign/:id/sheet",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        const record = await getCampaignRecord(id);
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({
            error: "Connect the company Google Drive to create the sheet there."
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
          campaignTabPrefix(record.name)
        );
        const saved = await saveSheetMetadata(record.id, {
          googleSheetId: sheet.id,
          googleSheetUrl: sheet.url,
          sheetAutoSync: true,
          sheetSyncedAt: (/* @__PURE__ */ new Date()).toISOString(),
          sheetSyncError: void 0,
          sheetDirtyAt: void 0
        });
        res.json({ campaign: sanitizeCampaign(saved ?? record, authUser) });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({ error: err.message });
          return;
        }
        console.error("POST /api/campaign/:id/sheet error:", err);
        res.status(502).json({ error: "Could not create the Google Sheet. Try again." });
      }
    }
  );
  app.post(
    "/api/campaign/:id/sync-sheet",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({ error: "Only the campaign admin can sync its sheet" });
          return;
        }
        const sheetId = record.googleSheetId;
        if (!sheetId) {
          res.status(400).json({ error: "No Google Sheet is linked yet" });
          return;
        }
        const force = Boolean((req.body || {}).force);
        if (!force) {
          if (record.sheetAutoSync === false) {
            res.json({
              campaign: sanitizeCampaign(record, authUser),
              synced: false,
              reason: "paused"
            });
            return;
          }
          if (!record.sheetDirtyAt) {
            res.json({
              campaign: sanitizeCampaign(record, authUser),
              synced: false,
              reason: "clean"
            });
            return;
          }
        }
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          const saved = await saveSheetMetadata(record.id, {
            sheetSyncError: "Connect the company Google Drive to sync this sheet automatically."
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: false,
            reason: "no-drive"
          });
          return;
        }
        try {
          const summary = calculateCampaignSummary(record);
          const sheet = await ensureCompanySheet(record, drive);
          const token = await drive.client.getAccessToken();
          await writeCampaignToSpreadsheet(
            sheet.id,
            token,
            record,
            summary,
            campaignTabPrefix(record.name)
          );
          const freshNow = await getCampaignRecord(record.id);
          const saved = await saveSheetMetadata(record.id, {
            googleSheetId: sheet.id,
            googleSheetUrl: sheet.url,
            sheetSyncedAt: (/* @__PURE__ */ new Date()).toISOString(),
            sheetSyncError: void 0,
            sheetDirtyAt: freshNow && freshNow.sheetDirtyAt !== record.sheetDirtyAt ? freshNow.sheetDirtyAt : void 0
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: true
          });
        } catch (err) {
          const saved = await saveSheetMetadata(record.id, {
            sheetSyncError: err instanceof Error ? err.message : "Sheet sync failed"
          });
          res.json({
            campaign: sanitizeCampaign(saved ?? record, authUser),
            synced: false,
            reason: "error"
          });
        }
      } catch (err) {
        console.error("POST /api/campaign/:id/sync-sheet error:", err);
        res.status(500).json({ error: "Failed to sync Google Sheet" });
      }
    }
  );
  app.post(
    "/api/campaign/:id",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        if (!id || !/^[a-zA-Z0-9_-]{3,80}$/.test(id)) {
          res.status(400).json({ error: "Invalid campaign ID" });
          return;
        }
        const existing = await getCampaignRecord(id);
        const body = req.body || {};
        const appUrlInput = typeof body.appUrl === "string" ? normalizeAppUrl(body.appUrl) : void 0;
        if (appUrlInput === null) {
          res.status(400).json({ error: "App link must be a web address (https://...)" });
          return;
        }
        const appUrlChanged = appUrlInput !== void 0 && appUrlInput !== (existing?.appUrl || "");
        const appPreview = appUrlChanged && appUrlInput ? await fetchLinkPreview(appUrlInput) : void 0;
        if (existing) {
          if (!canManageCampaign(existing, authUser)) {
            res.status(403).json({
              error: "Only the campaign owner admin can modify settings"
            });
            return;
          }
          const limits2 = clampUserLimits(
            body.minUsers ?? existing.minUsers,
            body.maxUsers ?? existing.maxUsers
          );
          const currentCount = getJoinedTesterCount(existing);
          if (limits2.maxUsers < currentCount) {
            res.status(400).json({
              error: `Max users (${limits2.maxUsers}) cannot be less than the ${currentCount} users already joined.`
            });
            return;
          }
          if (typeof body.googleDriveFolderUrl === "string" && body.googleDriveFolderUrl.trim() && !isValidGoogleDriveUrl(body.googleDriveFolderUrl)) {
            res.status(400).json({
              error: "Shared Google Drive folder URL must be a valid https://drive.google.com/... link"
            });
            return;
          }
          const nextDriveFolderUrl = typeof body.googleDriveFolderUrl === "string" ? body.googleDriveFolderUrl.trim().slice(0, 300) || void 0 : existing.googleDriveFolderUrl;
          const nextDriveFolderId = typeof body.googleDriveFolderId === "string" ? body.googleDriveFolderId.trim().slice(0, 120) || void 0 : nextDriveFolderUrl ? extractDriveFolderId(nextDriveFolderUrl) || existing.googleDriveFolderId : existing.googleDriveFolderId;
          const nextCustomFields = body.customFields !== void 0 ? sanitizeCustomFields(body.customFields, existing.customFields) : existing.customFields ?? [];
          const nextSharingMode = sanitizeSharingMode(
            body.sharingMode,
            existing.sharingMode || "auto"
          );
          const nextManualOverrides = sanitizeManualOverrides(
            body.manualOverrides,
            existing.manualOverrides
          );
          const nextPointsConfig = sanitizePointsConfig(
            body.pointsConfig,
            existing.pointsConfig
          );
          const nextVisibleFields = sanitizeVisibleFields(
            body.visibleFields,
            existing.visibleFields
          );
          const changedParts = [];
          if (typeof body.name === "string" && body.name.trim() && body.name.trim() !== existing.name) {
            changedParts.push("name");
          }
          if (typeof body.totalPool === "number" && body.totalPool !== existing.totalPool) {
            changedParts.push("pool amount");
          }
          if (typeof body.dailyRate === "number" && body.dailyRate !== existing.dailyRate) {
            changedParts.push("daily rate");
          }
          if (body.pointsConfig && JSON.stringify(nextPointsConfig) !== JSON.stringify(existing.pointsConfig)) {
            changedParts.push("scoring rules");
          }
          if (body.visibleFields && JSON.stringify(nextVisibleFields) !== JSON.stringify(existing.visibleFields)) {
            changedParts.push("form fields");
          }
          if (body.customFields !== void 0 && JSON.stringify(nextCustomFields) !== JSON.stringify(existing.customFields ?? [])) {
            changedParts.push("custom fields");
          }
          if (nextSharingMode !== (existing.sharingMode || "auto")) {
            changedParts.push("sharing mode");
          }
          if (typeof body.googleDriveFolderUrl === "string" && nextDriveFolderUrl !== existing.googleDriveFolderUrl) {
            changedParts.push("shared Drive folder");
          }
          if (typeof body.releaseVersion === "string" && body.releaseVersion.trim() !== (existing.releaseVersion || "")) {
            changedParts.push("release version");
          }
          if (appUrlChanged) {
            changedParts.push("app link");
          }
          if (typeof body.requireEvidenceForPass === "boolean" && body.requireEvidenceForPass !== (existing.requireEvidenceForPass !== false)) {
            changedParts.push("evidence for Pass cases");
          }
          if (typeof body.qatDoneWhenLogged === "boolean" && body.qatDoneWhenLogged !== (existing.qatDoneWhenLogged === true) || typeof body.qatPointsWhenSubmitted === "boolean" && body.qatPointsWhenSubmitted !== (existing.qatPointsWhenSubmitted === true)) {
            changedParts.push("QAT counting");
          }
          const shouldBumpVersion = changedParts.length > 0;
          const prevVersion = existing.version ?? 1;
          const nextVersion = shouldBumpVersion ? prevVersion + 1 : prevVersion;
          const versionSummary = shouldBumpVersion ? `Updated ${changedParts.join(", ")}` : "Campaign settings saved";
          const prevHistory = existing.versionHistory && existing.versionHistory.length > 0 ? existing.versionHistory : [
            {
              version: prevVersion,
              updatedAt: existing.createdAt,
              updatedBy: existing.ownerName,
              summary: "Initial campaign configuration"
            }
          ];
          const nextHistory = shouldBumpVersion ? [
            {
              version: nextVersion,
              updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
              updatedBy: authUser.name,
              summary: versionSummary
            },
            ...prevHistory
          ].slice(0, 30) : prevHistory;
          const nextNotifications = shouldBumpVersion ? appendNotification(existing.notifications, {
            type: "version_updated",
            actorName: authUser.name,
            message: `Campaign updated to v${nextVersion}: ${versionSummary}`
          }) : existing.notifications ?? [];
          const updated = recalculateAllLogs({
            ...existing,
            minUsers: limits2.minUsers,
            maxUsers: limits2.maxUsers,
            name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : existing.name,
            companyName: typeof body.companyName === "string" && body.companyName.trim() ? body.companyName.trim().slice(0, 80) : existing.companyName || authUser.companyName,
            ownerName: typeof body.ownerName === "string" && body.ownerName.trim() ? body.ownerName.trim().slice(0, 60) : existing.ownerName,
            projectName: typeof body.projectName === "string" ? body.projectName.trim().slice(0, 80) : existing.projectName,
            moduleName: typeof body.moduleName === "string" ? body.moduleName.trim().slice(0, 80) : existing.moduleName,
            releaseVersion: typeof body.releaseVersion === "string" ? body.releaseVersion.trim().slice(0, 40) : existing.releaseVersion,
            appUrl: appUrlChanged ? appUrlInput || void 0 : existing.appUrl,
            appPreview: appUrlChanged ? appPreview : existing.appPreview,
            startDate: typeof body.startDate === "string" && body.startDate ? body.startDate : existing.startDate,
            endDate: typeof body.endDate === "string" && body.endDate ? body.endDate : existing.endDate,
            totalPool: sanitizeNumber(body.totalPool, existing.totalPool, 0),
            moneyUndecided: typeof body.moneyUndecided === "boolean" ? body.moneyUndecided : existing.moneyUndecided,
            currency: body.currency ? sanitizeCurrency(body.currency) : existing.currency,
            dailyRate: sanitizeNumber(body.dailyRate, existing.dailyRate, 0),
            maxParticipation: sanitizeNumber(
              body.maxParticipation,
              existing.maxParticipation,
              0
            ),
            streakBonus: sanitizeNumber(
              body.streakBonus,
              existing.streakBonus,
              0
            ),
            minDaysToQualify: sanitizeNumber(
              body.minDaysToQualify,
              existing.minDaysToQualify,
              1
            ),
            minCasesToQualify: sanitizeNumber(
              body.minCasesToQualify,
              existing.minCasesToQualify,
              1
            ),
            minBugsToQualify: Math.min(500, Math.round(sanitizeNumber(body.minBugsToQualify, existing.minBugsToQualify ?? 0, 0))),
            minLogsPerDay: Math.min(50, Math.round(sanitizeNumber(body.minLogsPerDay, existing.minLogsPerDay ?? 1, 1))),
            minImprovementsToQualify: Math.min(50, Math.round(sanitizeNumber(body.minImprovementsToQualify, existing.minImprovementsToQualify ?? 0, 0))),
            unclaimedPot: body.unclaimedPot === "keep" || body.unclaimedPot === "share" ? body.unclaimedPot : existing.unclaimedPot,
            allowanceMode: body.allowanceMode === "shared" || body.allowanceMode === "fixed" ? body.allowanceMode : existing.allowanceMode,
            dailyPot: Math.round(sanitizeNumber(body.dailyPot, existing.dailyPot ?? 0, 0)),
            roundingStep: sanitizeNumber(
              body.roundingStep,
              existing.roundingStep,
              1
            ),
            isLocked: typeof body.isLocked === "boolean" ? body.isLocked : existing.isLocked,
            allowEarlyTesting: typeof body.allowEarlyTesting === "boolean" ? body.allowEarlyTesting : existing.allowEarlyTesting,
            strictLogs: typeof body.strictLogs === "boolean" ? body.strictLogs : existing.strictLogs,
            requireEvidenceForPass: typeof body.requireEvidenceForPass === "boolean" ? body.requireEvidenceForPass : existing.requireEvidenceForPass,
            qatDoneWhenLogged: typeof body.qatDoneWhenLogged === "boolean" ? body.qatDoneWhenLogged : existing.qatDoneWhenLogged,
            qatPointsWhenSubmitted: typeof body.qatPointsWhenSubmitted === "boolean" ? body.qatPointsWhenSubmitted : existing.qatPointsWhenSubmitted,
            // Manual start can only be switched before the campaign starts.
            manualStart: typeof body.manualStart === "boolean" && !existing.startedAt ? body.manualStart : existing.manualStart,
            testerInfo: "testerInfo" in body ? sanitizeTesterInfo(body.testerInfo) : existing.testerInfo,
            soundEnabled: typeof body.soundEnabled === "boolean" ? body.soundEnabled : existing.soundEnabled,
            pointsConfig: nextPointsConfig,
            visibleFields: nextVisibleFields,
            customFields: nextCustomFields,
            sharingMode: nextSharingMode,
            manualOverrides: nextManualOverrides,
            googleSheetId: typeof body.googleSheetId === "string" ? body.googleSheetId.trim().slice(0, 120) : existing.googleSheetId,
            googleSheetUrl: typeof body.googleSheetUrl === "string" ? body.googleSheetUrl.trim().slice(0, 300) : existing.googleSheetUrl,
            // Auto-sync defaults on for linked sheets; admins can pause it.
            sheetAutoSync: typeof body.sheetAutoSync === "boolean" ? body.sheetAutoSync : existing.sheetAutoSync,
            googleDriveFolderId: nextDriveFolderId,
            googleDriveFolderUrl: nextDriveFolderUrl,
            version: nextVersion,
            versionHistory: nextHistory,
            notifications: nextNotifications,
            hasAdminPin: false
          });
          await saveCampaignRecord(updated);
          const sharedFiles = updated.testerInfo?.files || [];
          if (sharedFiles.length > 0) {
            try {
              const drive = await companyDriveFor(campaignCompanyId(updated));
              if (drive) {
                for (const f of sharedFiles) {
                  await drive.client.shareAnyoneReader(f.id).catch((err) => console.error("Sharing info file failed:", err));
                }
              }
            } catch (err) {
              console.error("Sharing info files failed:", err);
            }
          }
          if (shouldBumpVersion) void pushLatestNotification(updated, authUser.uid);
          res.json({ campaign: sanitizeCampaign(updated, authUser) });
          return;
        }
        if (authUser.accountRole !== "admin") {
          res.status(403).json({
            error: "Only Admin accounts can create new testing campaigns."
          });
          return;
        }
        if (typeof body.googleDriveFolderUrl === "string" && body.googleDriveFolderUrl.trim() && !isValidGoogleDriveUrl(body.googleDriveFolderUrl)) {
          res.status(400).json({
            error: "Shared Google Drive folder URL must be a valid https://drive.google.com/... link"
          });
          return;
        }
        const limits = clampUserLimits(body.minUsers, body.maxUsers);
        const name = String(body.name || "New Testing Sprint").trim().slice(0, 80);
        const ownerName = String(body.ownerName || authUser.name || "Admin").trim().slice(0, 60);
        const startDate = typeof body.startDate === "string" && body.startDate ? body.startDate : getLocalDateString();
        const endDate = typeof body.endDate === "string" && body.endDate ? body.endDate : startDate;
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const createdFolderUrl = typeof body.googleDriveFolderUrl === "string" ? body.googleDriveFolderUrl.trim().slice(0, 300) || void 0 : void 0;
        const createdFolderId = typeof body.googleDriveFolderId === "string" ? body.googleDriveFolderId.trim().slice(0, 120) || void 0 : createdFolderUrl ? extractDriveFolderId(createdFolderUrl) || void 0 : void 0;
        const createdCustomFields = sanitizeCustomFields(body.customFields, []);
        const companyName = String(
          body.companyName || authUser.companyName || ownerName || name
        ).trim().slice(0, 80);
        const created = {
          id,
          name,
          companyName,
          ownerId: authUser.uid,
          companyId: companyIdOfUser(authUser),
          ownerEmail: authUser.email,
          ownerName,
          minUsers: limits.minUsers,
          maxUsers: limits.maxUsers,
          projectName: typeof body.projectName === "string" && body.projectName.trim() ? body.projectName.trim().slice(0, 80) : name,
          moduleName: typeof body.moduleName === "string" ? body.moduleName.trim().slice(0, 80) : "",
          releaseVersion: typeof body.releaseVersion === "string" ? body.releaseVersion.trim().slice(0, 40) : "v1.0",
          ...appUrlInput ? { appUrl: appUrlInput, appPreview } : {},
          inviteCode: typeof body.inviteCode === "string" && body.inviteCode.trim() ? body.inviteCode.trim().toLowerCase().slice(0, 16) : generateInviteCode(name),
          startDate,
          endDate,
          totalPool: sanitizeNumber(body.totalPool, 5e4, 0),
          moneyUndecided: typeof body.moneyUndecided === "boolean" ? body.moneyUndecided : void 0,
          currency: sanitizeCurrency(body.currency),
          dailyRate: sanitizeNumber(body.dailyRate, 350, 0),
          maxParticipation: sanitizeNumber(body.maxParticipation, 2500, 0),
          streakBonus: sanitizeNumber(body.streakBonus, 50, 0),
          minDaysToQualify: sanitizeNumber(body.minDaysToQualify, 7, 1),
          minCasesToQualify: sanitizeNumber(body.minCasesToQualify, 7, 1),
          minBugsToQualify: Math.min(500, Math.round(sanitizeNumber(body.minBugsToQualify, 0, 0))),
          minLogsPerDay: Math.min(50, Math.round(sanitizeNumber(body.minLogsPerDay, 1, 1))),
          minImprovementsToQualify: Math.min(50, Math.round(sanitizeNumber(body.minImprovementsToQualify, 0, 0))),
          unclaimedPot: body.unclaimedPot === "keep" ? "keep" : "share",
          allowanceMode: body.allowanceMode === "shared" ? "shared" : "fixed",
          dailyPot: Math.round(sanitizeNumber(body.dailyPot, 0, 0)),
          roundingStep: sanitizeNumber(body.roundingStep, 500, 1),
          isLocked: false,
          ...typeof body.requireEvidenceForPass === "boolean" ? { requireEvidenceForPass: body.requireEvidenceForPass } : {},
          ...typeof body.qatDoneWhenLogged === "boolean" ? { qatDoneWhenLogged: body.qatDoneWhenLogged } : {},
          ...typeof body.qatPointsWhenSubmitted === "boolean" ? { qatPointsWhenSubmitted: body.qatPointsWhenSubmitted } : {},
          allowEarlyTesting: Boolean(body.allowEarlyTesting),
          manualStart: body.manualStart === true,
          ...sanitizeTesterInfo(body.testerInfo) ? { testerInfo: sanitizeTesterInfo(body.testerInfo) } : {},
          league: "Bronze",
          pointsConfig: sanitizePointsConfig(
            body.pointsConfig,
            DEFAULT_POINTS_CONFIG
          ),
          visibleFields: sanitizeVisibleFields(
            body.visibleFields,
            DEFAULT_VISIBLE_FIELDS
          ),
          customFields: createdCustomFields,
          soundEnabled: false,
          hasAdminPin: false,
          sharingMode: sanitizeSharingMode(body.sharingMode, "auto"),
          manualOverrides: sanitizeManualOverrides(body.manualOverrides, {}),
          googleDriveFolderId: createdFolderId,
          googleDriveFolderUrl: createdFolderUrl,
          version: 1,
          versionHistory: [
            {
              version: 1,
              updatedAt: nowIso,
              updatedBy: ownerName,
              summary: "Initial campaign configuration"
            }
          ],
          notifications: [],
          testers: [],
          logs: [],
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await saveCampaignRecord(created);
        res.status(201).json({
          campaign: sanitizeCampaign(created, authUser)
        });
      } catch (err) {
        console.error("POST /api/campaign/:id error:", err);
        res.status(500).json({ error: "Failed to save campaign" });
      }
    }
  );
  app.delete(
    "/api/campaign/:id",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        if (!id) {
          res.status(400).json({ error: "Campaign ID is required" });
          return;
        }
        const existing = await getCampaignRecord(id);
        if (!existing) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (!canManageCampaign(existing, authUser)) {
          res.status(403).json({ error: "Only the campaign owner admin can delete it" });
          return;
        }
        const cleanup = await cleanUpCampaignGoogleFiles(existing);
        await deleteCampaignRecord(id);
        res.json({ deleted: true, id, cleanup });
      } catch (err) {
        console.error("DELETE /api/campaign/:id error:", err);
        res.status(500).json({ error: "Failed to delete campaign" });
      }
    }
  );
  app.get("/api/assistant/status", requireAuth, (_req, res) => {
    res.json({ enabled: Boolean(assistantConfig()), name: ASSISTANT_NAME });
  });
  app.get("/api/assistant/models", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    if (authUser.accountRole !== "admin") {
      res.status(403).json({ error: "Admins only" });
      return;
    }
    const settings = assistantConfig();
    if (!settings) {
      res.json({ enabled: false, defaultModel: "", models: [] });
      return;
    }
    try {
      const config = await withModel(settings);
      const models = await listProviderModels(config).catch((err) => {
        if (!settings.model) throw err;
        return null;
      });
      if (!models) {
        res.json({ enabled: true, defaultModel: config.model, models: [{ id: config.model }], error: "Your AI provider didn't list its models." });
        return;
      }
      const all = models.some((m) => m.id === config.model) ? models : [{ id: config.model }, ...models];
      res.json({ enabled: true, defaultModel: config.model, autoModel: Boolean(config.autoModel), models: all });
    } catch (err) {
      res.json({
        enabled: true,
        defaultModel: settings.model,
        models: settings.model ? [{ id: settings.model }] : [],
        error: err instanceof Error ? err.message : "Could not load the models"
      });
    }
  });
  app.post("/api/assistant/ping", requireAuth, async (req, res) => {
    if (req.authUser.accountRole !== "admin") {
      res.status(403).json({ error: "Admins only" });
      return;
    }
    const settings = assistantConfig();
    if (!settings) {
      res.status(503).json({ error: `${ASSISTANT_NAME} isn't set up yet.` });
      return;
    }
    try {
      const config = await withModel(settings);
      const model = String(req.body?.model ?? "").trim() || config.model;
      if (model !== config.model) {
        const offered = await listProviderModels(config).catch(() => []);
        if (!offered.some((m) => m.id === model)) {
          res.status(400).json({ error: "That isn't one of your AI provider's models." });
          return;
        }
      }
      const slot = await (await storage()).takeRateSlot("assistant-provider", config.requestsPerMinute, 6e4);
      if (!slot.ok) {
        res.status(429).json({ error: `The AI request limit for this minute is used up. Try again in about ${Math.ceil(slot.retryAfterMs / 1e3)} seconds.` });
        return;
      }
      res.json({ model, ...await pingModel(config, model) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "The speed test failed" });
    }
  });
  app.post("/api/campaign/:id/assistant", requireAuth, async (req, res) => {
    try {
      const authUser = req.authUser;
      const record = await getCampaignRecord(String(req.params.id || "").trim());
      if (!record) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      if (!canManageCampaign(record, authUser)) {
        res.status(403).json({ error: `Only this campaign's admins can use ${ASSISTANT_NAME}` });
        return;
      }
      const settings = assistantConfig();
      if (!settings) {
        res.status(503).json({
          error: `${ASSISTANT_NAME} isn't set up yet. In Vercel, add AI_BASE_URL and AI_API_KEY for your AI provider (AI_MODEL is optional), then redeploy.`
        });
        return;
      }
      const config = await withModel(settings);
      const picked = String(req.body?.model ?? "").trim();
      let model = config.model;
      if (picked && picked !== config.model) {
        const offered = await listProviderModels(config).catch(() => []);
        if (!offered.some((m) => m.id === picked)) {
          res.status(400).json({ error: `\u201C${picked.slice(0, 80)}\u201D isn't one of your AI provider's models. Pick another, or use the default.` });
          return;
        }
        model = picked;
      }
      const raw = req.body?.messages;
      const messages = (Array.isArray(raw) ? raw : []).map((m) => m || {}).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string").map((m) => ({ role: m.role, content: String(m.content).slice(0, 6e4) })).slice(-30);
      if (!messages.length || messages[messages.length - 1].role !== "user") {
        res.status(400).json({ error: "Ask a question first" });
        return;
      }
      const out = await runAssistant({
        config,
        campaign: sanitizeCampaign(record, authUser),
        messages,
        adminName: authUser.name,
        today: getLocalDateString(),
        // One shared budget for the whole site: the provider's per-minute limit.
        rateGate: async () => (await storage()).takeRateSlot("assistant-provider", config.requestsPerMinute, 6e4),
        model
      });
      res.json(out);
    } catch (err) {
      if (err instanceof AssistantError) {
        res.status(502).json({ error: err.message });
        return;
      }
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      console.error("POST /api/campaign/:id/assistant error:", err);
      res.status(timedOut ? 504 : 500).json({
        error: timedOut ? "The AI provider took too long. Try a narrower question." : `${ASSISTANT_NAME} hit a problem: ${err instanceof Error ? err.message : "unknown error"}`
      });
    }
  });
  app.post(
    "/api/campaign/:id/admin-action",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        const record = await getCampaignRecord(id);
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res, String(req.body?.action || ""))) return;
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({ error: "Only the campaign owner admin can perform this" });
          return;
        }
        const body = req.body || {};
        const nowIsoAction = (/* @__PURE__ */ new Date()).toISOString();
        const via = body.via === "assistant" ? "assistant" : void 0;
        const viaText = via ? " (via assistant)" : "";
        const pickIds = (v) => new Set((Array.isArray(v) ? v : []).map(String).filter(Boolean).slice(0, 1e3));
        let evidenceNotTrashed = 0;
        const findsFixed = [];
        if (body.action === "toggle_lock") {
          record.isLocked = !record.isLocked;
          record.notifications = appendNotification(record.notifications, {
            type: "pool_updated",
            actorName: authUser.name,
            message: record.isLocked ? "Campaign locked for final payout review" : "Campaign unlocked for continued logging"
          });
        } else if (body.action === "toggle_accept" && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target || target.severity !== "Improvement") {
            res.status(400).json({ error: "Only improvements can be accepted" });
            return;
          }
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? { ...l, accepted: !l.accepted, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction } : l
          );
          record.notifications = appendNotification(record.notifications, {
            type: "version_updated",
            actorName: authUser.name,
            testCaseId: target.testCaseId,
            message: `${target.testCaseId} improvement ${!target.accepted ? "accepted" : "no longer accepted"}`
          });
        } else if (body.action === "toggle_duplicate" && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? withHistory(
              { ...l, isDuplicate: !l.isDuplicate, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction },
              authUser.name,
              l.isDuplicate ? "Marked as original" : "Marked as duplicate",
              via
            ) : l
          );
          if (target) {
            record.notifications = appendNotification(record.notifications, {
              type: "duplicate_flagged",
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} marked as ${!target.isDuplicate ? "duplicate (50% score)" : "original (100% score)"}`
            });
          }
        } else if (body.action === "update_severity" && body.logId && body.severity) {
          const allowed = [
            "Minor",
            "Major",
            "Critical",
            "None",
            "Improvement"
          ];
          if (!allowed.includes(body.severity)) {
            res.status(400).json({ error: "Invalid severity" });
            return;
          }
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? withHistory(
              { ...l, severity: body.severity, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction },
              authUser.name,
              `Severity: ${l.severity} \u2192 ${body.severity}`,
              via
            ) : l
          );
          if (target) {
            record.notifications = appendNotification(record.notifications, {
              type: "pool_updated",
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} severity updated to ${body.severity}`
            });
          }
        } else if (body.action === "set_manual_xp" && body.logId) {
          const nextManualXp = typeof body.manualXp === "number" && Number.isFinite(body.manualXp) && body.manualXp >= 0 ? Math.round(body.manualXp) : null;
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? {
              ...l,
              manualXp: nextManualXp,
              version: (l.version ?? 1) + 1,
              updatedAt: nowIsoAction
            } : l
          );
        } else if (body.action === "set_admin_comment" && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target) {
            res.status(404).json({ error: "Log not found" });
            return;
          }
          const comment = String(body.comment || "").trim().slice(0, 1e3);
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? withHistory(
              {
                ...l,
                ...comment ? { adminComment: comment, adminCommentBy: authUser.name, adminCommentAt: nowIsoAction } : { adminComment: void 0, adminCommentBy: void 0, adminCommentAt: void 0 },
                version: (l.version ?? 1) + 1,
                updatedAt: nowIsoAction
              },
              authUser.name,
              comment ? `Response to tester: ${comment.slice(0, 160)}` : "Response to tester removed",
              via
            ) : l
          );
          if (comment) {
            record.notifications = appendNotification(record.notifications, {
              type: "admin_comment",
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} admin response: ${comment.slice(0, 160)}`
            });
          }
        } else if (body.action === "review_log" && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          if (!target) {
            res.status(404).json({ error: "Log not found" });
            return;
          }
          const decision = String(body.decision || "");
          if (!["approve", "reject", "changes"].includes(decision)) {
            res.status(400).json({ error: "Choose approve, reject or send back" });
            return;
          }
          const note = String(body.comment || "").trim().slice(0, 1e3);
          if (decision !== "approve" && !note) {
            res.status(400).json({ error: "Add a short reason so the tester knows why" });
            return;
          }
          const status = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "changes";
          record.logs = record.logs.map(
            (l) => l.id === body.logId ? withHistory(
              {
                ...l,
                reviewStatus: status,
                reviewedBy: authUser.name,
                reviewedAt: nowIsoAction,
                ...note ? { reviewNote: note } : { reviewNote: void 0 },
                version: (l.version ?? 1) + 1,
                updatedAt: nowIsoAction
              },
              authUser.name,
              `${status === "approved" ? "Approved" : status === "rejected" ? "Not approved" : "Sent back for a fix"}${note && status !== "approved" ? `: ${note.slice(0, 200)}` : ""}`,
              via
            ) : l
          );
          const verb = status === "approved" ? "approved" : status === "rejected" ? "not approved" : "sent back for a fix";
          record.notifications = appendNotification(record.notifications, {
            type: "log_reviewed",
            actorName: authUser.name,
            testCaseId: target.testCaseId,
            message: `${target.testCaseId} (${target.testerName}) ${verb}${note ? `: ${note.slice(0, 140)}` : ""}`
          });
        } else if (body.action === "import_tasks") {
          const rows = Array.isArray(body.tasks) ? body.tasks.slice(0, 2e3) : [];
          const today = getLocalDateString();
          const testerIds = new Set(record.testers.filter((t) => t.role !== "admin").map((t) => t.id));
          const next = { ...record.assignments || {} };
          const src = body.source || {};
          const importId = generateId("imp");
          const sha = String(src.sha256 || "");
          const validSha = /^[a-f0-9]{64}$/.test(sha);
          const prevImport = validSha ? (record.importHistory ?? []).find((h) => h.sha256 === sha) : void 0;
          const normTitle = (s) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.+$/, "");
          const docSlug = (name) => {
            const base = name.replace(/\.[^.]+$/, "");
            const slug2 = base.split(/[^a-zA-Z0-9]+/).filter(Boolean).slice(0, 2).join("-").toUpperCase().slice(0, 12);
            return slug2 || "IMP";
          };
          const slug = docSlug(String(src.document || ""));
          const sameModule = (a, b) => !a || !b || a === b;
          const existing = [];
          for (const [tid, a] of Object.entries(next)) {
            for (const t of a?.tasks ?? []) {
              existing.push({
                testerId: tid,
                taskId: t.id,
                importId: t.importId,
                baseId: (t.sourceCaseId || t.caseId || "").trim().toLowerCase(),
                titleKey: normTitle(t.title || ""),
                moduleKey: normTitle(t.module || ""),
                displayId: (t.caseId || "").trim().toLowerCase()
              });
            }
          }
          const takenIds = new Set(existing.map((e) => e.displayId).filter(Boolean));
          let added = 0;
          let skipped = 0;
          let updated2 = 0;
          const claimed = /* @__PURE__ */ new Set();
          const incomingKeys = new Set(
            rows.map((raw) => {
              const r = raw || {};
              return `${String(r.caseId ?? "").trim().slice(0, 60).toLowerCase()}|${normTitle(String(r.title || "").trim().slice(0, 120))}|${normTitle(String(r.module ?? "").trim().slice(0, 80))}`;
            })
          );
          const patchTask = (testerId, taskId, fields) => {
            const cur = next[testerId];
            if (!cur) return;
            next[testerId] = {
              ...cur,
              tasks: (cur.tasks ?? []).map((t) => t.id === taskId ? { ...t, ...fields } : t),
              updatedAt: nowIsoAction
            };
          };
          for (const raw of rows) {
            const r = raw || {};
            const testerId = String(r.testerId || "");
            const title = String(r.title || "").trim().slice(0, 120);
            if (!testerIds.has(testerId) || !title) continue;
            const clip2 = (v, n) => String(v ?? "").trim().slice(0, n);
            const idKey = clip2(r.caseId, 60).toLowerCase();
            const titleKey = normTitle(title);
            const wording = {
              ...clip2(r.module, 80) ? { module: clip2(r.module, 80) } : {},
              ...clip2(r.steps, 1200) ? { steps: clip2(r.steps, 1200) } : {},
              ...clip2(r.expected, 600) ? { expected: clip2(r.expected, 600) } : {},
              ...clip2(r.details, 600) ? { details: clip2(r.details, 600) } : {},
              ...clip2(r.prerequisite, 400) ? { prerequisite: clip2(r.prerequisite, 400) } : {},
              ...clip2(r.inputs, 600) ? { inputs: clip2(r.inputs, 600) } : {},
              ...clip2(r.postCondition, 400) ? { postCondition: clip2(r.postCondition, 400) } : {},
              ...clip2(r.dependencies, 200) ? { dependencies: clip2(r.dependencies, 200) } : {},
              ...clip2(r.quote, 300) ? { quote: clip2(r.quote, 300) } : {}
            };
            const differs = (t) => (t.module || "") !== (wording.module || "") || (t.steps || "") !== (wording.steps || "") || (t.expected || "") !== (wording.expected || "") || (t.details || "") !== (wording.details || "") || (t.prerequisite || "") !== (wording.prerequisite || "") || (t.inputs || "") !== (wording.inputs || "") || (t.postCondition || "") !== (wording.postCondition || "") || (t.dependencies || "") !== (wording.dependencies || "") || (t.quote || "") !== (wording.quote || "");
            const moduleKey = normTitle(clip2(r.module, 80));
            const exact = idKey ? existing.find(
              (e) => e.baseId === idKey && e.titleKey === titleKey && sameModule(e.moduleKey, moduleKey)
            ) : void 0;
            if (exact) {
              claimed.add(exact.taskId);
              const cur2 = next[exact.testerId]?.tasks.find((t) => t.id === exact.taskId);
              if (prevImport && cur2 && differs(cur2)) {
                patchTask(exact.testerId, exact.taskId, wording);
                updated2++;
              } else {
                skipped++;
              }
              continue;
            }
            if (idKey && prevImport) {
              const candidates = existing.filter(
                (e) => !claimed.has(e.taskId) && e.baseId === idKey && e.importId === prevImport.id && !incomingKeys.has(`${e.baseId}|${e.titleKey}|${e.moduleKey}`)
              );
              const mine = candidates.find((e) => moduleKey && e.moduleKey === moduleKey) ?? candidates.find((e) => sameModule(e.moduleKey, moduleKey));
              if (mine) {
                claimed.add(mine.taskId);
                patchTask(mine.testerId, mine.taskId, { title, ...wording });
                mine.titleKey = titleKey;
                mine.moduleKey = moduleKey;
                updated2++;
                continue;
              }
            }
            let caseIdOut = clip2(r.caseId, 60);
            let sourceCaseId;
            if (idKey && existing.some((e) => e.baseId === idKey)) {
              sourceCaseId = caseIdOut || void 0;
              let q2 = `${slug}-${caseIdOut}`;
              let n = 2;
              while (takenIds.has(q2.toLowerCase())) q2 = `${slug}-${caseIdOut}-${n++}`;
              caseIdOut = q2;
            }
            const newTask = {
              id: generateId("task"),
              title,
              assignedOn: today,
              source: "import",
              ...caseIdOut ? { caseId: caseIdOut } : {},
              ...sourceCaseId ? { sourceCaseId } : {},
              ...wording,
              importId
            };
            const cur = next[testerId] ?? { note: "", tasks: [], updatedAt: nowIsoAction };
            next[testerId] = {
              ...cur,
              tasks: [...cur.tasks ?? [], newTask].slice(0, 2e3),
              updatedAt: nowIsoAction
            };
            existing.push({
              testerId,
              taskId: newTask.id,
              importId,
              baseId: idKey,
              titleKey,
              moduleKey,
              displayId: caseIdOut.toLowerCase()
            });
            if (caseIdOut) takenIds.add(caseIdOut.toLowerCase());
            added++;
          }
          if (!added && !updated2) {
            res.status(400).json({
              error: skipped ? `Nothing new to import: all ${skipped} cases are already in this campaign.` : "Nothing to import: give each case a title and a tester"
            });
            return;
          }
          record.assignments = next;
          record.importHistory = [
            {
              id: importId,
              at: nowIsoAction,
              byName: authUser.name,
              document: String(src.document || "Imported cases").slice(0, 200),
              .../^[a-f0-9]{64}$/.test(sha) ? { sha256: sha } : {},
              totalCases: Math.max(0, Math.round(Number(src.totalCases) || rows.length)),
              imported: added,
              skipped,
              ...updated2 ? { updated: updated2 } : {},
              verified: src.verified === true && validSha,
              method: src.method === "table" ? "table" : "json"
            },
            ...record.importHistory ?? []
          ].slice(0, 200);
          const approxBytes = storedSizeOf(record);
          if (approxBytes > 95e4) {
            res.status(400).json({
              error: `This campaign's data is near the storage limit (${Math.round(approxBytes / 1024)} KB of ~1 MB), so this import was not saved. Finish or archive this campaign and import into a new one.`
            });
            return;
          }
        } else if (body.action === "set_qat_note") {
          const testerId = String(body.testerId || "");
          const day = String(body.date || "");
          if (!record.testers.some((t) => t.id === testerId) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
            res.status(400).json({ error: "Pick a tester and a day" });
            return;
          }
          const remark = String(body.comment || "").trim().slice(0, 300);
          const notes = { ...record.qatNotes || {} };
          const mine = { ...notes[testerId] || {} };
          const additions = body.additions === void 0 ? mine[day]?.additions ?? 0 : Math.max(-500, Math.min(500, Math.round(Number(body.additions) || 0)));
          if (!remark && !additions) delete mine[day];
          else mine[day] = { ...remark ? { remark } : {}, ...additions ? { additions } : {} };
          notes[testerId] = mine;
          record.qatNotes = notes;
        } else if (body.action === "set_retention") {
          const days = Math.round(Number(body.archiveAfterDays));
          record.archiveAfterDays = Number.isFinite(days) ? Math.min(365, Math.max(7, days)) : 7;
          const del = Math.round(Number(body.deleteAfterArchiveDays));
          if (Number.isFinite(del) && del > 0) record.deleteAfterArchiveDays = Math.min(3650, Math.max(7, del));
          else delete record.deleteAfterArchiveDays;
        } else if (body.action === "review_claim") {
          const testerId = String(body.testerId || "");
          const task = record.assignments?.[testerId]?.tasks.find((t) => t.id === String(body.taskId || ""));
          if (!task?.claim || task.claim.status !== "pending") {
            res.status(404).json({ error: "No request waiting for that case" });
            return;
          }
          const log = record.logs.find((l) => l.id === task.claim.logId);
          const tester = record.testers.find((t) => t.id === testerId);
          if (body.decision === "approve") {
            if (!log) {
              res.status(404).json({ error: "That log no longer exists" });
              return;
            }
            task.logId = log.id;
            task.testCaseId = log.testCaseId;
            log.assignmentTaskId = task.id;
            delete task.claim;
          } else {
            const note = String(body.comment || "").trim().slice(0, 300);
            if (!note) {
              res.status(400).json({ error: "Add a short reason so the tester knows why" });
              return;
            }
            task.claim = { ...task.claim, status: "rejected", note };
          }
          record.notifications = appendNotification(record.notifications, {
            type: "case_claim",
            actorName: authUser.name,
            testCaseId: log?.testCaseId,
            message: body.decision === "approve" ? `${authUser.name} confirmed ${log?.testCaseId} covers ${task.caseId || task.title} for ${tester?.name ?? "the tester"}.` : `${authUser.name} didn\u2019t link ${task.caseId || task.title} for ${tester?.name ?? "the tester"}: ${task.claim?.note ?? ""}`
          });
        } else if (body.action === "link_logs") {
          const links = Array.isArray(body.links) ? body.links.slice(0, 500) : [];
          let linked = 0;
          for (const raw of links) {
            const lk = raw || {};
            const log = record.logs.find((l) => l.id === String(lk.logId || ""));
            if (!log) continue;
            const task = record.assignments?.[log.testerId]?.tasks.find((t) => t.id === String(lk.taskId || ""));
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
            res.status(400).json({ error: "Nothing linked: those logs or cases were not found" });
            return;
          }
        } else if (body.action === "toggle_own_cases") {
          record.allowOwnCases = record.allowOwnCases === false;
        } else if (body.action === "toggle_auto_approve_imported") {
          record.autoApproveImported = !record.autoApproveImported;
        } else if (body.action === "toggle_qat_passfail") {
          record.qatShowPassFail = record.qatShowPassFail === false;
        } else if (body.action === "approve_all_pending") {
          const waiting = record.logs.filter((l) => l.reviewStatus === "pending");
          record.logs = record.logs.map(
            (l) => l.reviewStatus === "pending" ? withHistory(
              { ...l, reviewStatus: "approved", reviewedBy: authUser.name, reviewedAt: nowIsoAction, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction },
              authUser.name,
              "Approved (approve all in review)",
              via
            ) : l
          );
          if (waiting.length) {
            record.notifications = appendNotification(record.notifications, {
              type: "log_reviewed",
              actorName: authUser.name,
              message: `${waiting.length} ${waiting.length === 1 ? "log" : "logs"} approved`
            });
          }
        } else if (body.action === "approve_logs" || body.action === "unapprove_logs") {
          const ids = pickIds(body.logIds);
          if (!ids.size) {
            res.status(400).json({ error: "Pick at least one log" });
            return;
          }
          const approve = body.action === "approve_logs";
          const note = String(body.comment || "").trim().slice(0, 500);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id)) return l;
            const isApproved = (l.reviewStatus || "approved") === "approved";
            if (approve === isApproved) return l;
            changed++;
            return withHistory(
              {
                ...l,
                reviewStatus: approve ? "approved" : "pending",
                reviewedBy: authUser.name,
                reviewedAt: nowIsoAction,
                version: (l.version ?? 1) + 1,
                updatedAt: nowIsoAction
              },
              authUser.name,
              (approve ? "Approved" : "Approval removed (back to In review)") + (note ? `: ${note}` : ""),
              via
            );
          });
          if (!changed) {
            res.status(400).json({ error: approve ? "Those logs are already approved" : "None of those logs are approved" });
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: "log_reviewed",
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? "log" : "logs"} ${approve ? "approved" : "no longer approved"}${viaText}`
          });
        } else if (body.action === "set_fix_status") {
          const ids = pickIds(body.logIds);
          const next = body.fixStatus === null || body.fixStatus === "" || body.fixStatus === "none" ? void 0 : body.fixStatus;
          if (!ids.size || next !== void 0 && !isFixStatus(next)) {
            res.status(400).json({ error: "Pick logs and a fix status" });
            return;
          }
          const note = String(body.comment || "").trim().slice(0, 500);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id) || l.fixStatus === next) return l;
            changed++;
            if (next === "closed" && l.testResult === "Fail") findsFixed.push(l);
            const { fixStatus: old, ...rest } = l;
            return withHistory(
              { ...rest, ...next ? { fixStatus: next } : {}, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction },
              authUser.name,
              `Fix status: ${fixStatusLabel(old)} \u2192 ${fixStatusLabel(next)}${note ? `: ${note}` : ""}`,
              via
            );
          });
          if (!changed) {
            res.status(400).json({ error: "Those logs already have that fix status" });
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: "version_updated",
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? "log" : "logs"}: ${fixStatusLabel(next)}${viaText}`
          });
        } else if (body.action === "set_gap_register") {
          const register = String(body.register || "").trim().slice(0, 120);
          const entries = /* @__PURE__ */ new Map();
          for (const raw of (Array.isArray(body.entries) ? body.entries : []).slice(0, 1e3)) {
            const e = raw || {};
            const logId = String(e.logId || "");
            const ref = String(e.ref || "").trim().slice(0, 300);
            const phase = String(e.phase ?? "").trim().slice(0, 20);
            if (logId && ref) entries.set(logId, { ref, ...phase ? { phase } : {} });
          }
          if (!entries.size) {
            res.status(400).json({ error: "Give each log its gap register entry" });
            return;
          }
          let changed = 0;
          record.logs = record.logs.map((l) => {
            const e = entries.get(l.id);
            if (!e) return l;
            if (l.gap && l.gap.ref === e.ref && (l.gap.phase || "") === (e.phase || "") && (l.gap.register || "") === register) return l;
            changed++;
            return withHistory(
              { ...l, gap: { ...e, ...register ? { register } : {}, at: nowIsoAction, by: authUser.name }, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction },
              authUser.name,
              `Added to the gap register${register ? ` (${register})` : ""}${e.phase ? `, phase ${e.phase}` : ""}: ${e.ref.slice(0, 160)}`,
              via
            );
          });
          if (!changed) {
            res.status(400).json({ error: "Those logs are already in the gap register with these entries" });
            return;
          }
          record.notifications = appendNotification(record.notifications, {
            type: "version_updated",
            actorName: authUser.name,
            message: `${changed} ${changed === 1 ? "log" : "logs"} added to the gap register${viaText}`
          });
        } else if (body.action === "clear_gap_register") {
          const ids = pickIds(body.logIds);
          let changed = 0;
          record.logs = record.logs.map((l) => {
            if (!ids.has(l.id) || !l.gap) return l;
            changed++;
            const { gap: _g, ...rest } = l;
            return withHistory({ ...rest, version: (l.version ?? 1) + 1, updatedAt: nowIsoAction }, authUser.name, "Removed from the gap register", via);
          });
          if (!changed) {
            res.status(400).json({ error: "None of those logs are in the gap register" });
            return;
          }
        } else if (body.action === "delete_log" && body.logId) {
          const target = record.logs.find((l) => l.id === body.logId);
          record.logs = record.logs.filter((l) => l.id !== body.logId);
          unlinkDeletedLogs(record, [body.logId]);
          const fileIds = [
            ...new Set([...(target?.evidenceFiles ?? []).map((f) => f.fileId), target?.evidenceFileId].filter(Boolean))
          ];
          if (fileIds.length) {
            const kept = [];
            try {
              const drive = await companyDriveFor(campaignCompanyId(record));
              if (!drive) throw new Error("no drive");
              for (const id2 of fileIds) {
                try {
                  await drive.client.trashFile(id2);
                } catch {
                  kept.push(id2);
                }
              }
            } catch {
              kept.push(...fileIds);
            }
            evidenceNotTrashed = kept.length;
          }
        } else if (body.action === "delete_logs") {
          const ids = [...new Set((Array.isArray(body.logIds) ? body.logIds : []).map(String).filter(Boolean))].slice(0, 200);
          if (!ids.length) {
            res.status(400).json({ error: "Pick at least one log to delete" });
            return;
          }
          const targets = record.logs.filter((l) => ids.includes(l.id));
          if (!targets.length) {
            res.status(400).json({ error: "None of those logs exist" });
            return;
          }
          const fileIds = targets.flatMap((l) => [
            ...(l.evidenceFiles || []).map((f) => f.fileId),
            ...l.evidenceFileId ? [l.evidenceFileId] : []
          ]);
          record.logs = record.logs.filter((l) => !ids.includes(l.id));
          unlinkDeletedLogs(record, targets.map((l) => l.id));
          evidenceNotTrashed = await trashDriveFiles(record, fileIds);
        } else {
          res.status(400).json({ error: "Unsupported admin action" });
          return;
        }
        if (["toggle_lock", "toggle_accept", "toggle_duplicate", "update_severity", "set_admin_comment", "review_log", "approve_all_pending", "approve_logs", "unapprove_logs"].includes(
          body.action || ""
        )) {
          void pushLatestNotification(record, authUser.uid);
        }
        if (findsFixed.length) void pushFindsFixed(record, findsFixed, authUser.uid);
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        res.json({
          campaign: sanitizeCampaign(updated, authUser),
          ...evidenceNotTrashed ? { evidenceNotTrashed } : {}
        });
      } catch (err) {
        console.error("POST /api/campaign/:id/admin-action error:", err);
        res.status(500).json({
          error: `Failed to run admin action: ${err instanceof Error ? err.message : "unknown error"}`
        });
      }
    }
  );
  app.post(
    "/api/campaign/:id/clone",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const id = String(req.params.id || "").trim();
        const source = await getCampaignRecord(id);
        if (!source) {
          res.status(404).json({ error: "Source campaign not found" });
          return;
        }
        if (!canManageCampaign(source, authUser) || authUser.accountRole !== "admin") {
          res.status(403).json({ error: "Only the campaign owner admin can clone it" });
          return;
        }
        const body = req.body || {};
        const newName = (body.name || `${source.name} Round 2`).trim().slice(0, 80);
        const startDate = body.startDate || getLocalDateString();
        const endDate = body.endDate || startDate;
        const newId = generateId("camp");
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const limits = clampUserLimits(source.minUsers, source.maxUsers);
        const cloned = {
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
          googleSheetId: void 0,
          googleSheetUrl: void 0,
          version: 1,
          versionHistory: [
            {
              version: 1,
              updatedAt: nowIso,
              updatedBy: authUser.name,
              summary: `Cloned from ${source.name}`
            }
          ],
          notifications: [],
          testers: [],
          logs: [],
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await saveCampaignRecord(cloned);
        res.status(201).json({ campaign: sanitizeCampaign(cloned, authUser) });
      } catch (err) {
        console.error("POST /api/campaign/:id/clone error:", err);
        res.status(500).json({ error: "Failed to clone campaign" });
      }
    }
  );
  app.post(
    "/api/log",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        const campaignId = String(body.campaignId || "").trim();
        if (!campaignId) {
          res.status(400).json({ error: "campaignId is required" });
          return;
        }
        const record = await getCampaignRecord(campaignId);
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const isOwner = record.ownerId === authUser.uid;
        if (authUser.accountRole === "admin" || isOwner) {
          res.status(403).json({
            error: "Admin accounts cannot participate or log test cases in campaigns."
          });
          return;
        }
        if (authUser.companyOwnerId && record.ownerId && authUser.companyOwnerId !== campaignCompanyId(record)) {
          res.status(403).json({
            error: `You can only participate within your company (${authUser.companyName || "assigned team"}).`
          });
          return;
        }
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        const caseTasks = tester ? record.assignments?.[tester.id]?.tasks ?? [] : [];
        const claimedTaskIds = new Set(caseTasks.flatMap((t) => [t.logId ? t.id : void 0]).filter(Boolean));
        const autoLinked = String(body.assignmentTaskId || "") ? void 0 : matchAssignedTask(
          { testCaseId: String(body.testCaseId || ""), testTitle: String(body.testTitle || "") },
          caseTasks,
          claimedTaskIds
        );
        const linkedCase = caseTasks.find((t) => t.id === String(body.assignmentTaskId || "")) ?? autoLinked;
        if (linkedCase) {
          body.testTitle = linkedCase.title;
          if (linkedCase.steps) body.steps = linkedCase.steps;
          if (linkedCase.expected) body.expectedOutput = linkedCase.expected;
          if (linkedCase.module) body.moduleName = linkedCase.module;
          if (linkedCase.prerequisite && !String(body.prerequisite || "").trim()) body.prerequisite = linkedCase.prerequisite;
          if (linkedCase.inputs && !String(body.inputs || "").trim()) body.inputs = linkedCase.inputs;
          if (linkedCase.postCondition && !String(body.postCondition || "").trim()) body.postCondition = linkedCase.postCondition;
          if (linkedCase.dependencies && !String(body.dependencies || "").trim()) body.dependencies = linkedCase.dependencies;
        }
        const usesDocCaseIds = Object.values(record.assignments ?? {}).some((a) => (a?.tasks ?? []).some((t) => t.caseId));
        if (!linkedCase && usesDocCaseIds && record.allowOwnCases === false) {
          res.status(400).json({
            error: "In this campaign you can only log the cases assigned to you. Open one from \u201CAssigned to you\u201D."
          });
          return;
        }
        if (!tester) {
          res.status(403).json({
            error: "Please join this campaign before submitting test cases."
          });
          return;
        }
        const todayStr = getLocalDateString();
        if (isAwaitingStart(record)) {
          res.status(403).json({ error: "Waiting for the admin to start the campaign" });
          return;
        }
        if (record.pausedAt) {
          res.status(403).json({ error: "The admin has paused the campaign. Logging opens again when it resumes." });
          return;
        }
        if (record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(403).json({ error: "Campaign is locked and no longer accepts logs" });
          return;
        }
        const logDate = String(body.date || todayStr).trim();
        if ((record.pausedDates ?? []).includes(logDate)) {
          res.status(400).json({ error: "That day was paused by the admin. Pick another date." });
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
          res.status(400).json({ error: "Invalid date format" });
          return;
        }
        if (logDate > todayStr) {
          res.status(400).json({ error: "Cannot log a future date" });
          return;
        }
        if (!record.allowEarlyTesting) {
          if (logDate < record.startDate || logDate > record.endDate) {
            res.status(400).json({
              error: `Date must be within ${record.startDate} to ${record.endDate}`
            });
            return;
          }
        }
        const testResult = body.testResult === "Pass" ? "Pass" : "Fail";
        const evidenceRequired = isEvidenceRequiredForResult(record, testResult);
        let screenshotUrl = cleanPastedUrl(String(body.screenshotUrl || ""));
        const evidenceFileId = String(body.evidenceFileId || "").trim();
        let evidenceMeta;
        let evidenceFiles;
        let companyDrive = null;
        const requestedIds = [
          .../* @__PURE__ */ new Set([
            ...Array.isArray(body.evidenceFileIds) ? body.evidenceFileIds.map((x) => String(x || "").trim()).filter(Boolean) : [],
            ...evidenceFileId ? [evidenceFileId] : []
          ])
        ].slice(0, 10);
        if (requestedIds.length > 0) {
          if (requestedIds.some((id) => !/^[A-Za-z0-9_-]{10,200}$/.test(id))) {
            res.status(400).json({ error: "Invalid evidence file" });
            return;
          }
          const usedIds = new Set(
            record.logs.flatMap((l) => [
              ...l.evidenceFileId ? [l.evidenceFileId] : [],
              ...(l.evidenceFiles || []).map((f) => f.fileId)
            ])
          );
          if (requestedIds.some((id) => usedIds.has(id))) {
            res.status(409).json({ error: "This evidence is already attached to a log" });
            return;
          }
          companyDrive = await companyDriveFor(campaignCompanyId(record));
          if (!companyDrive) {
            res.status(400).json({
              error: "Company Drive is not connected. Paste a Drive link instead."
            });
            return;
          }
          const metas = [];
          for (const fileId of requestedIds) {
            let file;
            try {
              file = await companyDrive.client.getFile(fileId);
            } catch {
              res.status(400).json({ error: "Uploaded file not found. Upload it again." });
              return;
            }
            const props = file.appProperties || {};
            if (file.trashed || props.tpCampaign !== campaignId || props.tpUploader !== authUser.uid) {
              res.status(403).json({ error: "That file was not uploaded by you for this campaign" });
              return;
            }
            metas.push({
              fileId,
              name: String(file.name || "").slice(0, 200),
              mimeType: String(file.mimeType || "").slice(0, 100),
              ...file.size ? { size: Number(file.size) } : {}
            });
          }
          evidenceFiles = metas;
          screenshotUrl = driveFileUrl(metas[0].fileId);
          evidenceMeta = {
            name: metas[0].name,
            mimeType: metas[0].mimeType,
            ...metas[0].size ? { size: metas[0].size } : {}
          };
        }
        if (evidenceRequired && !isValidGoogleDriveUrl(screenshotUrl) || !evidenceRequired && screenshotUrl && !isValidGoogleDriveUrl(screenshotUrl)) {
          res.status(400).json({
            error: evidenceRequired ? testResult === "Pass" ? "A valid Google Drive evidence link (https://drive.google.com/...) is required for Pass logs in this campaign." : "A valid Google Drive evidence link (https://drive.google.com/...) is required for every Fail/Bug test log." : "That evidence link must be a valid Google Drive link (https://drive.google.com/...) \u2014 or clear it to submit this Pass without evidence."
          });
          return;
        }
        const testCaseId = linkedCase?.caseId ? linkedCase.caseId : usesDocCaseIds ? nextOwnCaseId(record.logs) : nextTestCaseId(record.logs);
        const description = String(body.description || "").trim().slice(0, 600);
        const missing = findMissingLogField(getLogFieldRules(record, testResult), {
          testTitle: String(body.testTitle || ""),
          description,
          steps: String(body.steps || ""),
          expectedOutput: String(body.expectedOutput || ""),
          actualOutput: String(body.actualOutput || ""),
          device: String(body.device || ""),
          evidenceNote: String(body.evidenceNote || "")
        });
        if (missing) {
          res.status(400).json({ error: missing.message, field: missing.rule.key });
          return;
        }
        const customFields = record.customFields ?? [];
        const rawCustomValues = body.customValues && typeof body.customValues === "object" ? body.customValues : {};
        const customValues = {};
        for (const field of customFields) {
          const val = String(rawCustomValues[field.id] ?? "").trim().slice(0, 400);
          if (field.required && !val) {
            res.status(400).json({
              error: `Custom field "${field.label}" is required.`
            });
            return;
          }
          if (val) {
            if (field.type === "url") {
              try {
                const parsedFieldUrl = new URL(val);
                if (parsedFieldUrl.protocol !== "https:" && parsedFieldUrl.protocol !== "http:") {
                  res.status(400).json({
                    error: `Custom field "${field.label}" must be a valid http/https URL.`
                  });
                  return;
                }
              } catch {
                res.status(400).json({
                  error: `Custom field "${field.label}" must be a valid URL.`
                });
                return;
              }
            }
            customValues[field.id] = val;
          }
        }
        const allowedSeverities = [
          "Minor",
          "Major",
          "Critical",
          "None",
          "Improvement"
        ];
        const severity = allowedSeverities.includes(
          body.severity
        ) ? body.severity : testResult === "Pass" ? "None" : "Minor";
        const xp = calculateLogXp(
          testResult,
          severity,
          false,
          record.pointsConfig
        );
        const authorId = tester ? tester.id : `admin-${authUser.uid}`;
        const authorName = String(
          body.testerName || tester?.name || authUser.name
        ).trim().slice(0, 60);
        const clientRef = String(body.clientRef || "").trim().slice(0, 60);
        if (clientRef) {
          const already = record.logs.find((l) => l.clientRef === clientRef && l.testerId === authorId);
          if (already) {
            res.status(201).json({ campaign: sanitizeCampaign(record, authUser), log: already });
            return;
          }
        }
        const nowLogIso = (/* @__PURE__ */ new Date()).toISOString();
        const newLog = {
          ...clientRef ? { clientRef } : {},
          id: generateId("log"),
          campaignId,
          testerId: authorId,
          testerName: authorName,
          date: logDate,
          dayNumber: getDayNumberForDate(record.startDate, logDate),
          projectName: String(
            body.projectName || record.projectName || record.name
          ).trim().slice(0, 80),
          moduleName: String(body.moduleName || record.moduleName || "").trim().slice(0, 80),
          releaseVersion: String(
            body.releaseVersion || record.releaseVersion || ""
          ).trim().slice(0, 40),
          testDesignedBy: String(body.testDesignedBy || authorName).trim().slice(0, 60),
          testDesignedDate: String(body.testDesignedDate || logDate).trim().slice(0, 20),
          dependencies: String(body.dependencies || "").trim().slice(0, 400),
          scenarioId: String(body.scenarioId || "").trim().slice(0, 60),
          testCaseId,
          testTitle: String(body.testTitle || "").trim().slice(0, 120),
          description,
          prerequisite: String(body.prerequisite || "").trim().slice(0, 400),
          steps: String(body.steps || "").trim().slice(0, 1200),
          inputs: String(body.inputs || "").trim().slice(0, 400),
          expectedOutput: String(body.expectedOutput || "").trim().slice(0, 600),
          postCondition: String(body.postCondition || "").trim().slice(0, 400),
          actualOutput: String(body.actualOutput || "").trim().slice(0, 600),
          testResult,
          severity,
          isDuplicate: false,
          screenshotUrl,
          ...evidenceFiles?.[0] ? { evidenceFileId: evidenceFiles[0].fileId } : {},
          ...evidenceFiles?.length ? { evidenceFiles } : {},
          ...evidenceMeta ? { evidenceMeta } : {},
          ...String(body.evidenceNote || "").trim() ? { evidenceNote: String(body.evidenceNote).trim().slice(0, 600) } : {},
          device: String(body.device || "").trim().slice(0, 120),
          comments: String(body.comments || "").trim().slice(0, 600),
          ...Object.keys(customValues).length > 0 ? { customValues } : {},
          version: 1,
          xp,
          ...Number.isFinite(Number(body.durationSec)) && Number(body.durationSec) > 0 && Number(body.durationSec) <= 8 * 3600 ? { durationSec: Math.round(Number(body.durationSec)) } : {},
          // Waits for an admin; an admin's own log counts straight away, and so
          // does a log of an imported case when the admin turned that on.
          ...!tester || tester.role === "admin" ? { reviewStatus: "approved" } : record.autoApproveImported && linkedCase?.importId ? { reviewStatus: "approved", reviewedBy: "Auto-approved (imported case)", reviewedAt: nowLogIso } : { reviewStatus: "pending" },
          createdAt: nowLogIso,
          updatedAt: nowLogIso
        };
        if (testResult === "Pass") {
          const myTasks = record.assignments?.[authorId]?.tasks ?? [];
          const linked = myTasks.find((t) => t.id === String(body.assignmentTaskId || ""));
          const caseRef = {
            assignmentTaskId: linkedCase?.id ?? linked?.id,
            testTitle: newLog.testTitle,
            testCaseId: newLog.testCaseId
          };
          if (isRepeatPass(record.logs, authorId, caseRef, myTasks)) {
            newLog.isDuplicate = true;
          } else if (!caseKeyOf(caseRef, myTasks).startsWith("task:")) {
            const left = passesLeftToday(record, authorId, logDate);
            if (left !== null && left <= 0) {
              res.status(400).json({
                error: "Today\u2019s limit for passes on your own cases is reached (one per case available today). Your assigned cases can still be logged; new cases carry over to tomorrow."
              });
              return;
            }
          }
        }
        const taskId = String(body.assignmentTaskId || "");
        const myAssignment = record.assignments?.[authorId];
        const task = (taskId ? myAssignment?.tasks.find((t) => t.id === taskId) : void 0) ?? (linkedCase && !linkedCase.logId ? linkedCase : void 0);
        if (task && !task.logId) {
          task.logId = newLog.id;
          task.testCaseId = newLog.testCaseId;
          if (!task.confirmedAt) task.confirmedAt = nowLogIso;
          newLog.assignmentTaskId = task.id;
        }
        record.logs.unshift(newLog);
        record.notifications = appendNotification(record.notifications, {
          type: "evidence_added",
          actorName: authorName,
          testCaseId,
          driveUrl: screenshotUrl,
          message: `${authorName} logged ${testCaseId} (${testResult}${severity !== "None" ? ` \xB7 ${severity}` : ""})${screenshotUrl ? " with Google Drive evidence" : " (Pass, no evidence attached)"}`
        });
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        if (companyDrive && (evidenceFileId || evidenceFiles?.length)) {
          await fileEvidence(companyDrive.client, record, newLog).catch(
            (err) => console.error("Filing evidence in company Drive failed:", err)
          );
        }
        void pushLatestNotification(updated, authUser.uid);
        res.status(201).json({
          campaign: sanitizeCampaign(updated, authUser),
          log: newLog
        });
      } catch (err) {
        console.error("POST /api/log error:", err);
        res.status(500).json({ error: "Failed to save log" });
      }
    }
  );
  app.post(
    "/api/campaign/:id/log/:logId/reply",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const record = await getCampaignRecord(String(req.params.id || ""));
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        const log = record.logs.find((l) => l.id === String(req.params.logId || ""));
        if (!tester || !log || log.testerId !== tester.id) {
          res.status(403).json({ error: "You can only reply on your own submissions" });
          return;
        }
        if (!log.adminComment && !log.reviewNote) {
          res.status(400).json({ error: "The admin has not responded to this submission yet" });
          return;
        }
        const reply = String((req.body || {}).reply || "").trim().slice(0, 1e3);
        if (!reply) {
          res.status(400).json({ error: "Write a reply first" });
          return;
        }
        const nowIsoReply = (/* @__PURE__ */ new Date()).toISOString();
        record.logs = record.logs.map(
          (l) => l.id === log.id ? {
            ...l,
            testerReply: reply,
            testerReplyAt: nowIsoReply,
            // Replying to "please fix" puts it back in the admin's queue.
            ...l.reviewStatus === "changes" ? { reviewStatus: "pending" } : {},
            version: (l.version ?? 1) + 1,
            updatedAt: nowIsoReply
          } : l
        );
        record.notifications = appendNotification(record.notifications, {
          type: "tester_reply",
          actorName: authUser.name,
          testCaseId: log.testCaseId,
          message: `${log.testCaseId} tester reply: ${reply.slice(0, 160)}`
        });
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        void pushLatestNotification(updated, authUser.uid);
        const savedLog = updated.logs.find((l) => l.id === log.id) ?? log;
        res.json({ campaign: sanitizeCampaign(updated, authUser), log: savedLog });
      } catch (err) {
        console.error("POST /api/campaign/:id/log/:logId/reply error:", err);
        res.status(500).json({ error: "Failed to send reply" });
      }
    }
  );
  app.get(
    "/api/admin/admins",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      if (authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Admins only" });
        return;
      }
      const companyId = companyIdOfUser(authUser);
      const admins = (await listUsers()).filter((u) => u.accountRole === "admin" && companyIdOfUser(u) === companyId).map((u) => ({ ...sanitizeUser(u), isPrimary: u.uid === companyId })).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt));
      res.json({ admins, canEdit: authUser.uid === companyId });
    }
  );
  app.post(
    "/api/admin/admins",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const companyId = companyIdOfUser(authUser);
        if (authUser.accountRole !== "admin" || authUser.uid !== companyId) {
          res.status(403).json({ error: "Only the main admin can add admins" });
          return;
        }
        const body = req.body || {};
        const name = String(body.name || "").trim().slice(0, 60);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!name) {
          res.status(400).json({ error: "Name is required" });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: "Valid email is required" });
          return;
        }
        if (password.length < 8) {
          res.status(400).json({ error: "Password must be at least 8 characters" });
          return;
        }
        if (await getUserByEmail(email)) {
          res.status(409).json({ error: "An account with this email already exists." });
          return;
        }
        const { salt, hash } = hashPassword(password);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const admin = {
          uid: generateId("usr"),
          email,
          name,
          accountRole: "admin",
          provider: "password",
          companyName: authUser.companyName || authUser.name,
          companyOwnerId: companyId,
          createdByAdminId: authUser.uid,
          passwordSalt: salt,
          passwordHash: hash,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await saveUserRecord(admin);
        let driveShared = false;
        const primary = await getUserByUid(companyId);
        const rootFolderId = primary?.companyDrive?.rootFolderId;
        const drive = rootFolderId ? await companyDriveFor(companyId) : null;
        if (drive && rootFolderId) {
          driveShared = await drive.client.shareWith(rootFolderId, email).then(() => true).catch((err) => {
            console.error("Sharing TestPool folder failed:", err);
            return false;
          });
        }
        res.status(201).json({ admin: sanitizeUser(admin), driveShared });
      } catch (err) {
        console.error("POST /api/admin/admins error:", err);
        res.status(500).json({ error: "Failed to add admin" });
      }
    }
  );
  app.delete(
    "/api/admin/admins/:uid",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const companyId = companyIdOfUser(authUser);
        if (authUser.accountRole !== "admin" || authUser.uid !== companyId) {
          res.status(403).json({ error: "Only the main admin can remove admins" });
          return;
        }
        const target = await getUserByUid(String(req.params.uid || ""));
        if (!target || target.uid === companyId || target.accountRole !== "admin" || target.companyOwnerId !== companyId) {
          res.status(404).json({ error: "Admin not found" });
          return;
        }
        const primary = await getUserByUid(companyId);
        const rootFolderId = primary?.companyDrive?.rootFolderId;
        const drive = rootFolderId ? await companyDriveFor(companyId) : null;
        if (drive && rootFolderId) {
          await drive.client.unshareWith(rootFolderId, target.email).catch((err) => console.error("Unsharing folder failed:", err));
        }
        await (await storage()).deleteUser(target.uid);
        res.json({ success: true });
      } catch (err) {
        console.error("DELETE /api/admin/admins error:", err);
        res.status(500).json({ error: "Failed to remove admin" });
      }
    }
  );
  app.get(
    "/api/drive/company",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      if (authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Admins only" });
        return;
      }
      const user = await getUserByUid(companyIdOfUser(authUser));
      const conn = user?.companyDrive;
      res.json({
        configured: Boolean(getOAuthConfig()),
        connected: Boolean(conn),
        email: conn?.email || "",
        folderUrl: conn?.rootFolderId ? driveFolderUrl(conn.rootFolderId) : ""
      });
    }
  );
  app.post(
    "/api/drive/company/connect",
    requireAuth,
    (req, res) => {
      const authUser = req.authUser;
      if (authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Admins only" });
        return;
      }
      const cfg = getOAuthConfig();
      if (!cfg) {
        res.status(503).json({
          error: "Company Drive is not set up on the server (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET)."
        });
        return;
      }
      const state = signPayload(
        {
          uid: companyIdOfUser(authUser),
          returnTo: safeReturnPath(req.body?.returnTo),
          n: crypto2.randomBytes(8).toString("hex"),
          exp: Date.now() + 10 * 60 * 1e3
        },
        SESSION_SECRET
      );
      res.json({
        url: buildConsentUrl(cfg, `${publicOrigin(req)}/api/drive/callback`, state)
      });
    }
  );
  app.get("/api/drive/callback", async (req, res) => {
    const state = verifyPayload(
      String(req.query.state || ""),
      SESSION_SECRET
    );
    const back = (result, reason = "") => {
      const target = state ? safeReturnPath(state.returnTo) : "/";
      const sep = target.includes("?") ? "&" : "?";
      const why = reason ? `&reason=${encodeURIComponent(reason.replace(/[^a-z0-9_]/gi, "").slice(0, 40))}` : "";
      if (result !== "connected") {
        console.error(`Company Drive connect failed: ${result} ${reason}`);
      }
      res.redirect(302, `${target}${sep}drive=${result}${why}`);
    };
    const cfg = getOAuthConfig();
    if (!state) return back("error", "state_invalid_or_expired");
    if (!cfg) return back("error", "oauth_not_configured");
    if (req.query.error || !req.query.code) {
      return back("cancelled", String(req.query.error || "no_code"));
    }
    try {
      const user = await getUserByUid(state.uid);
      if (!user) return back("error", "company_admin_not_found");
      if (user.accountRole !== "admin") return back("error", "not_admin");
      const tokens = await exchangeCode(
        cfg,
        String(req.query.code),
        `${publicOrigin(req)}/api/drive/callback`
      );
      if (!tokens.scope.includes("drive.file")) return back("missing_access", "drive_box_unticked");
      if (user.companyDrive) {
        try {
          await revokeToken(decryptSecret(user.companyDrive.refreshTokenEnc, SESSION_SECRET));
        } catch {
        }
      }
      clearFolderCache();
      driveTokenCache.set(user.uid, {
        token: tokens.accessToken,
        exp: Date.now() + tokens.expiresIn * 1e3
      });
      const client = new DriveClient(async () => tokens.accessToken);
      const root = evidenceFolders.root(user.uid);
      let rootFolderId;
      try {
        rootFolderId = await client.ensureFolder(root.key, root.name, null);
      } catch (err) {
        console.error("Creating TestPool folder failed:", err);
      }
      user.companyDrive = {
        refreshTokenEnc: encryptSecret(tokens.refreshToken, SESSION_SECRET),
        email: tokens.email,
        connectedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ...rootFolderId ? { rootFolderId } : {}
      };
      user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      await saveUserRecord(user);
      if (rootFolderId) {
        const coAdmins = (await listUsers()).filter(
          (u) => u.accountRole === "admin" && u.uid !== user.uid && u.companyOwnerId === user.uid
        );
        for (const a of coAdmins) {
          await client.shareWith(rootFolderId, a.email).catch(
            (err) => console.error("Sharing TestPool folder failed:", err)
          );
        }
      }
      back("connected");
    } catch (err) {
      console.error("GET /api/drive/callback error:", err);
      const code = err?.code;
      back("error", code ? `google_${code}` : "save_failed");
    }
  });
  app.delete(
    "/api/drive/company",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      if (authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Admins only" });
        return;
      }
      const user = await getUserByUid(companyIdOfUser(authUser));
      if (!user) {
        res.status(404).json({ error: "Company not found" });
        return;
      }
      if (user.companyDrive) {
        try {
          await revokeToken(decryptSecret(user.companyDrive.refreshTokenEnc, SESSION_SECRET));
        } catch {
        }
        delete user.companyDrive;
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        await saveUserRecord(user);
      }
      driveTokenCache.delete(user.uid);
      clearFolderCache();
      res.json({ success: true });
    }
  );
  app.get(
    "/api/campaign/:id/evidence-target",
    requireAuth,
    async (req, res) => {
      const record = await getCampaignRecord(String(req.params.id || ""));
      const uid = req.authUser.uid;
      if (!record || !canManageCampaign(record, req.authUser) && !record.testers.some((t) => t.userId === uid)) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      const owner = getOAuthConfig() ? await getUserByUid(campaignCompanyId(record)) : null;
      res.json({ mode: owner?.companyDrive ? "company" : "link" });
    }
  );
  app.post(
    "/api/evidence/upload-session",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        const record = await getCampaignRecord(String(body.campaignId || ""));
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester || authUser.accountRole === "admin") {
          res.status(403).json({ error: "Join this campaign as a tester first" });
          return;
        }
        if (isAwaitingStart(record)) {
          res.status(403).json({ error: "Waiting for the admin to start the campaign" });
          return;
        }
        if (record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(403).json({ error: "Campaign is locked" });
          return;
        }
        const mimeType = String(body.mimeType || "").toLowerCase().split(";")[0].trim();
        if (!/^(image|video)\/[a-z0-9.+-]+$/.test(mimeType) && mimeType !== "application/pdf") {
          res.status(400).json({ error: "Upload an image, video or PDF" });
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({ error: "Files must be under 250 MB" });
          return;
        }
        const today = getLocalDateString();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || "")) ? String(body.date) : today;
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({ error: "Company Drive is not connected" });
          return;
        }
        const fileName = String(body.fileName || "evidence");
        const extMatch = /\.[A-Za-z0-9]{1,8}$/.exec(fileName);
        const ext = extMatch ? extMatch[0].toLowerCase() : "";
        const parentId = await ensureDayFolder(
          drive.client,
          record,
          // same key as filing (log.testerId is the campaign tester id)
          { uid: tester.id, name: tester.name || authUser.name },
          date
        );
        const origin = publicOrigin(req);
        const uploadUrl = await drive.client.createUploadSession({
          name: `Pending \xB7 ${tester.name} \xB7 ${date}${ext}`,
          mimeType,
          size,
          parentId,
          appProperties: {
            tpCampaign: record.id,
            tpUploader: authUser.uid,
            ...ext ? { tpExt: ext } : {}
          },
          origin
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto2.createHash("sha256").update(uploadUrl).digest("base64url"),
            exp: Date.now() + 60 * 60 * 1e3
          },
          SESSION_SECRET
        );
        res.json({ uploadUrl, ticket });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({ error: err.message });
          return;
        }
        console.error("POST /api/evidence/upload-session error:", err);
        res.status(502).json({ error: "Could not start the upload. Try again." });
      }
    }
  );
  app.post(
    "/api/evidence/upload-proxy",
    express.raw({ type: "application/octet-stream", limit: "4mb" }),
    requireAuth,
    async (req, res) => {
      const uploadUrl = String(req.headers["x-upload-url"] || "");
      const ticket = verifyPayload(
        String(req.headers["x-upload-ticket"] || ""),
        SESSION_SECRET
      );
      const hash = crypto2.createHash("sha256").update(uploadUrl).digest("base64url");
      if (!ticket || ticket.uid !== req.authUser.uid || ticket.h !== hash || !isGoogleUploadSessionUrl(uploadUrl) || !Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: "Upload link expired. Pick the file again." });
        return;
      }
      try {
        const upstream = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": String(req.headers["x-file-type"] || "application/octet-stream")
          },
          body: new Uint8Array(req.body)
        });
        const data = await upstream.json().catch(() => ({}));
        if (!upstream.ok || !data.id) {
          res.status(502).json({ error: "Upload failed. Try again." });
          return;
        }
        res.json({ id: data.id });
      } catch (err) {
        console.error("POST /api/evidence/upload-proxy error:", err);
        res.status(502).json({ error: "Upload failed. Try again." });
      }
    }
  );
  app.post(
    "/api/work/upload-session",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        const board = await (await getWorkStorage(FIREBASE_PROJECT_ID)).getSprint(String(body.boardId || ""));
        if (!board || !board.memberIds.includes(authUser.uid)) {
          res.status(404).json({ error: "Board not found" });
          return;
        }
        if (board.archived) {
          res.status(400).json({ error: "This board is closed" });
          return;
        }
        const fileName = String(body.fileName || "file").slice(0, 200);
        const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(fileName)?.[0] || "").toLowerCase();
        const mimeType = String(body.mimeType || "application/octet-stream").toLowerCase();
        if (/\.(exe|bat|cmd|sh|php|js|jar|dmg|apk|scr|msi|com)$/.test(ext) || mimeType.includes("x-msdownload") || mimeType.includes("x-executable")) {
          res.status(400).json({ error: "That file type cannot be uploaded" });
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({ error: "Files must be under 250 MB" });
          return;
        }
        const drive = await companyDriveFor(board.companyId);
        if (!drive) {
          res.status(409).json({
            error: "Files need the company Google Drive, which isn\u2019t connected yet. Add a link instead, or ask your admin to connect Drive."
          });
          return;
        }
        const poolId = await drive.client.ensureFolder(`wp:root:${board.companyId}`, "Workpool", null);
        const boardFolder = await drive.client.ensureFolder(`wp:board:${board.id}`, board.name, poolId);
        const parentId = await drive.client.ensureFolder(
          `wp:member:${board.id}:${authUser.uid}`,
          authUser.name || "Member",
          boardFolder
        );
        const uploadUrl = await drive.client.createUploadSession({
          name: fileName,
          mimeType,
          size,
          parentId,
          appProperties: { tpWorkBoard: board.id, tpUploader: authUser.uid },
          origin: publicOrigin(req)
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto2.createHash("sha256").update(uploadUrl).digest("base64url"),
            exp: Date.now() + 60 * 60 * 1e3
          },
          SESSION_SECRET
        );
        res.json({ uploadUrl, ticket });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({ error: err.message });
          return;
        }
        console.error("POST /api/work/upload-session error:", err);
        res.status(500).json({ error: "Could not start the upload" });
      }
    }
  );
  app.post(
    "/api/campaign/:id/case-claim",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const record = await getCampaignRecord(String(req.params.id || ""));
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester) {
          res.status(403).json({ error: "Only testers in this campaign can do that" });
          return;
        }
        const body = req.body || {};
        const tasks = record.assignments?.[tester.id]?.tasks ?? [];
        const task = tasks.find((t) => t.id === String(body.taskId || ""));
        if (!task) {
          res.status(404).json({ error: "That case isn\u2019t assigned to you" });
          return;
        }
        if (task.logId) {
          res.status(409).json({ error: "This case is already done" });
          return;
        }
        const log = record.logs.find((l) => l.id === String(body.logId || "") && l.testerId === tester.id);
        if (!log) {
          res.status(404).json({ error: "Pick one of your own logs" });
          return;
        }
        const linkedElsewhere = log.assignmentTaskId && log.assignmentTaskId !== task.id || tasks.some((t) => t.id !== task.id && (t.logId === log.id || t.claim?.status === "pending" && t.claim.logId === log.id));
        if (linkedElsewhere) {
          res.status(409).json({ error: "That log is already linked to another case" });
          return;
        }
        task.claim = { logId: log.id, at: (/* @__PURE__ */ new Date()).toISOString(), status: "pending" };
        record.notifications = appendNotification(record.notifications, {
          type: "case_claim",
          actorName: tester.name,
          testCaseId: log.testCaseId,
          message: `${tester.name} says ${task.caseId || task.title} was already done in ${log.testCaseId}. Confirm it on the QAT Sheet.`
        });
        await saveCampaignRecord(record);
        res.json({ campaign: sanitizeCampaign(record, authUser) });
      } catch (err) {
        console.error("POST /api/campaign/:id/case-claim error:", err);
        res.status(500).json({ error: "Could not send the request" });
      }
    }
  );
  app.post(
    "/api/campaign/:id/case-confirm",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const record = await getCampaignRecord(String(req.params.id || ""));
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        if (refuseIfArchived(record, res)) return;
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        if (!tester) {
          res.status(403).json({ error: "Only testers in this campaign can do that" });
          return;
        }
        const body = req.body || {};
        const task = (record.assignments?.[tester.id]?.tasks ?? []).find((t) => t.id === String(body.taskId || ""));
        if (!task) {
          res.status(404).json({ error: "That case isn\u2019t assigned to you" });
          return;
        }
        if (task.logId) {
          res.status(409).json({ error: "This case is already logged" });
          return;
        }
        if (!task.confirmedAt) {
          task.confirmedAt = (/* @__PURE__ */ new Date()).toISOString();
          await saveCampaignRecord(record);
        }
        res.json({ campaign: sanitizeCampaign(record, authUser) });
      } catch (err) {
        console.error("POST /api/campaign/:id/case-confirm error:", err);
        res.status(500).json({ error: "Could not confirm the case" });
      }
    }
  );
  app.post(
    "/api/assignment/upload-session",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const body = req.body || {};
        const record = await getCampaignRecord(String(body.campaignId || ""));
        if (!record || !canManageCampaign(record, authUser)) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        const testerIdRaw = String(body.testerId || "");
        const tester = testerIdRaw ? record.testers.find((t) => t.id === testerIdRaw) : null;
        if (testerIdRaw && !tester) {
          res.status(404).json({ error: "Tester not found" });
          return;
        }
        const fileName = String(body.fileName || "file");
        const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(fileName)?.[0] || "").toLowerCase();
        if (/\.(exe|bat|cmd|sh|php|js|jar|dmg|apk|scr|msi|com)$/.test(ext)) {
          res.status(400).json({ error: "That file type cannot be uploaded" });
          return;
        }
        const mimeType = String(body.mimeType || "application/octet-stream").toLowerCase();
        if (mimeType.includes("x-msdownload") || mimeType.includes("x-executable")) {
          res.status(400).json({ error: "That file type cannot be uploaded" });
          return;
        }
        const size = Number(body.size);
        if (!Number.isFinite(size) || size <= 0 || size > MAX_EVIDENCE_BYTES) {
          res.status(400).json({ error: "Files must be under 250 MB" });
          return;
        }
        const drive = await companyDriveFor(campaignCompanyId(record));
        if (!drive) {
          res.status(409).json({
            error: "Connect the company Google Drive (in Settings) to attach files."
          });
          return;
        }
        const parentId = tester ? await ensureAssignmentFolder(drive.client, record, {
          uid: tester.id,
          name: tester.name || "Tester"
        }) : await ensureSharedInfoFolder(drive.client, record);
        const uploadUrl = await drive.client.createUploadSession({
          name: fileName,
          mimeType,
          size,
          parentId,
          appProperties: {
            tpCampaign: record.id,
            ...tester ? { tpAssignment: tester.id } : { tpSharedInfo: record.id },
            tpUploader: authUser.uid
          },
          origin: publicOrigin(req)
        });
        const ticket = signPayload(
          {
            uid: authUser.uid,
            h: crypto2.createHash("sha256").update(uploadUrl).digest("base64url"),
            exp: Date.now() + 60 * 60 * 1e3
          },
          SESSION_SECRET
        );
        res.json({ uploadUrl, ticket });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          res.status(409).json({ error: err.message });
          return;
        }
        console.error("POST /api/assignment/upload-session error:", err);
        res.status(502).json({ error: "Could not start the upload. Try again." });
      }
    }
  );
  app.post(
    "/api/campaign/:id/assignments/:testerId",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      const record = await getCampaignRecord(String(req.params.id || ""));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      if (refuseIfArchived(record, res)) return;
      const testerId = String(req.params.testerId || "");
      if (!record.testers.some((t) => t.id === testerId)) {
        res.status(404).json({ error: "Tester not found" });
        return;
      }
      const body = req.body || {};
      const previous = record.assignments?.[testerId];
      const previousFileIds = new Set((previous?.tasks ?? []).flatMap((t) => (t.files || []).map((f) => f.id)));
      const fileWarnings = [];
      const sanitizeFiles = (rawFiles) => {
        if (rawFiles !== void 0 && !Array.isArray(rawFiles)) {
          fileWarnings.push("An attachment list was not recognised and was skipped.");
          return void 0;
        }
        if (!Array.isArray(rawFiles)) return void 0;
        const files = rawFiles.slice(0, 10).map((raw) => {
          const f = raw || {};
          const id = String(f.id || "").trim();
          if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) {
            fileWarnings.push(
              `Skipped an attachment${f.name ? ` ("${String(f.name).slice(0, 60)}")` : ""} \u2014 its upload reference was invalid. Attach it again.`
            );
            return null;
          }
          const size = Number(f.size);
          return {
            id,
            name: String(f.name || "").trim().slice(0, 200) || "file",
            mimeType: String(f.mimeType || "application/octet-stream").slice(0, 100),
            ...Number.isFinite(size) && size > 0 && size <= MAX_EVIDENCE_BYTES ? { size: Math.round(size) } : {}
          };
        }).filter((f) => Boolean(f));
        return files.length ? files : void 0;
      };
      const tasks = (Array.isArray(body.tasks) ? body.tasks : []).slice(0, 50).map((raw) => {
        const t = raw || {};
        const title = String(t.title || "").trim().slice(0, 120);
        if (!title) return null;
        const id = /^[a-zA-Z0-9_-]{3,40}$/.test(String(t.id || "")) ? String(t.id) : generateId("task");
        const done = previous?.tasks.find((p) => p.id === id);
        const details = String(t.details || "").trim().slice(0, 600);
        const files = sanitizeFiles(t.files);
        return {
          id,
          title,
          ...details ? { details } : {},
          ...files ? { files } : {},
          ...done?.logId ? { logId: done.logId, testCaseId: done.testCaseId } : {},
          // QAT: keep when it was assigned and any imported case fields.
          assignedOn: done?.assignedOn || getLocalDateString(),
          ...done?.source ? { source: done.source } : {},
          ...done?.caseId ? { caseId: done.caseId } : {},
          ...done?.sourceCaseId ? { sourceCaseId: done.sourceCaseId } : {},
          ...done?.confirmedAt ? { confirmedAt: done.confirmedAt } : {},
          ...done?.module ? { module: done.module } : {},
          ...done?.steps ? { steps: done.steps } : {},
          ...done?.expected ? { expected: done.expected } : {},
          ...done?.prerequisite ? { prerequisite: done.prerequisite } : {},
          ...done?.inputs ? { inputs: done.inputs } : {},
          ...done?.postCondition ? { postCondition: done.postCondition } : {},
          ...done?.dependencies ? { dependencies: done.dependencies } : {},
          // Keep where it came from and any "already done" request.
          ...done?.importId ? { importId: done.importId } : {},
          ...done?.quote ? { quote: done.quote } : {},
          ...done?.claim && !done.logId ? { claim: done.claim } : {}
        };
      }).filter((t) => Boolean(t));
      const note = typeof body.note === "string" ? body.note.slice(0, 2e3) : "";
      const next = { ...record.assignments || {} };
      if (!note.trim() && tasks.length === 0) {
        delete next[testerId];
      } else {
        next[testerId] = { note, tasks, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      }
      record.assignments = next;
      await saveCampaignRecord(record);
      const stillUsed = new Set(allDriveFileIds(record));
      const removedFileIds = [...previousFileIds].filter((id) => !stillUsed.has(id));
      if (removedFileIds.length) await trashDriveFiles(record, removedFileIds);
      const warnings = [...fileWarnings];
      const assignedTester = record.testers.find((t) => t.id === testerId);
      const allFiles = tasks.flatMap((t) => t.files || []);
      if (allFiles.length > 0) {
        try {
          const drive = await companyDriveFor(campaignCompanyId(record));
          if (!drive) {
            warnings.push(
              `${allFiles.length} attached file(s) were saved but not shared \u2014 the company Drive is not connected.`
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
                else console.error("Link-sharing assignment file failed:", err);
              }
              if (!shared) {
                warnings.push(
                  `Could not share "${f.name}" \u2014 the tester may not be able to open it. Try saving again.`
                );
              }
            }
          }
        } catch (err) {
          console.error("Sharing assignment files failed:", err);
          warnings.push("Attached files were saved but sharing failed. Try saving again.");
        }
      }
      res.json({
        campaign: sanitizeCampaign(record, authUser),
        ...warnings.length > 0 ? { warnings } : {}
      });
    }
  );
  app.post(
    "/api/campaign/:id/start",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      const record = await getCampaignRecord(String(req.params.id || ""));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      if (refuseIfArchived(record, res)) return;
      if (!isAwaitingStart(record)) {
        res.status(409).json({ error: "Campaign has already started" });
        return;
      }
      const days = Math.max(1, getCampaignTotalDays(record.startDate, record.endDate));
      const today = getLocalDateString();
      record.startDate = today;
      record.endDate = addDaysToDateStr(today, days - 1);
      record.startedAt = (/* @__PURE__ */ new Date()).toISOString();
      record.notifications = appendNotification(record.notifications, {
        type: "version_updated",
        actorName: authUser.name,
        message: `${authUser.name} started the campaign: ${days} day${days === 1 ? "" : "s"}, ${record.startDate} to ${record.endDate}`
      });
      await saveCampaignRecord(record);
      void pushLatestNotification(record, authUser.uid);
      res.json({ campaign: sanitizeCampaign(record, authUser) });
    }
  );
  app.post(
    "/api/campaign/:id/timer",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      const record = await getCampaignRecord(String(req.params.id || ""));
      if (!record || !canManageCampaign(record, authUser)) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      if (refuseIfArchived(record, res)) return;
      const body = req.body || {};
      const today = getLocalDateString();
      let message = "";
      if (body.action === "pause") {
        if (record.pausedAt) {
          res.status(409).json({ error: "Already paused" });
          return;
        }
        if (isAwaitingStart(record) || record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(409).json({ error: "Only a running campaign can be paused" });
          return;
        }
        record.pausedAt = (/* @__PURE__ */ new Date()).toISOString();
        message = `${authUser.name} paused the campaign. Logging is closed until it resumes.`;
      } else if (body.action === "resume") {
        if (!record.pausedAt) {
          res.status(409).json({ error: "The campaign is not paused" });
          return;
        }
        const pauseDay = getLocalDateString(new Date(record.pausedAt));
        const lost = [];
        for (let d = addDaysToDateStr(pauseDay, 1); d < today && lost.length < 366; d = addDaysToDateStr(d, 1)) {
          if (d >= record.startDate) lost.push(d);
        }
        record.pausedDates = [.../* @__PURE__ */ new Set([...record.pausedDates ?? [], ...lost])].sort();
        if (lost.length > 0) record.endDate = addDaysToDateStr(record.endDate, lost.length);
        if (record.endDate < today) record.endDate = today;
        delete record.pausedAt;
        message = lost.length > 0 ? `${authUser.name} resumed the campaign. ${lost.length} paused day${lost.length === 1 ? "" : "s"} added: it now ends ${record.endDate}.` : `${authUser.name} resumed the campaign.`;
      } else if (body.action === "restart") {
        if (String(body.confirm || "") !== "RESTART") {
          res.status(400).json({ error: "Type RESTART to confirm" });
          return;
        }
        const days = Math.max(1, getActiveDays(record));
        record.startDate = today;
        record.endDate = addDaysToDateStr(today, days - 1);
        record.startedAt = (/* @__PURE__ */ new Date()).toISOString();
        delete record.pausedAt;
        record.pausedDates = [];
        record.isLocked = false;
        record.logs = [];
        record.manualOverrides = {};
        record.testers = record.testers.map((t) => ({ ...t, streak: 0, badges: [] }));
        message = `${authUser.name} restarted the campaign: ${days} day${days === 1 ? "" : "s"}, ${record.startDate} to ${record.endDate}. All logs were cleared.`;
      } else {
        res.status(400).json({ error: "Unknown action" });
        return;
      }
      record.notifications = appendNotification(record.notifications, {
        type: "pool_updated",
        actorName: authUser.name,
        message
      });
      await saveCampaignRecord(record);
      void pushLatestNotification(record, authUser.uid);
      res.json({ campaign: sanitizeCampaign(record, authUser) });
    }
  );
  const embedCache = /* @__PURE__ */ new Map();
  app.get(
    "/api/campaign/:id/embed-check",
    requireAuth,
    async (req, res) => {
      const authUser = req.authUser;
      const record = await getCampaignRecord(String(req.params.id || ""));
      const isMember = record && (canManageCampaign(record, authUser) || record.testers.some((t) => t.userId === authUser.uid));
      if (!record || !isMember) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      const url = record.appUrl ? normalizeAppUrl(record.appUrl) : null;
      if (!url) {
        res.json({ embeddable: "no", reason: "no_app", url: "" });
        return;
      }
      const hit = embedCache.get(url);
      if (hit && Date.now() - hit.at < 10 * 60 * 1e3) {
        res.json(hit.result);
        return;
      }
      const origin = `${req.protocol}://${req.get("host")}`;
      const result = await checkEmbeddable(url, process.env.PUBLIC_ORIGIN || origin);
      embedCache.set(url, { at: Date.now(), result });
      res.json(result);
    }
  );
  app.post(
    "/api/link-preview",
    requireAuth,
    async (req, res) => {
      if (req.authUser.accountRole !== "admin") {
        res.status(403).json({ error: "Admins only" });
        return;
      }
      const url = normalizeAppUrl(String(req.body?.url || ""));
      if (!url) {
        res.status(400).json({ error: "Enter a web address" });
        return;
      }
      res.json({ preview: await fetchLinkPreview(url) });
    }
  );
  app.post(
    "/api/campaign/:id/app-preview",
    requireAuth,
    async (req, res) => {
      const record = await getCampaignRecord(String(req.params.id || ""));
      if (!record || !canManageCampaign(record, req.authUser)) {
        res.status(404).json({ error: "Campaign not found" });
        return;
      }
      if (!record.appUrl) {
        res.status(400).json({ error: "No app link set" });
        return;
      }
      record.appPreview = await fetchLinkPreview(record.appUrl);
      await saveCampaignRecord(record);
      res.json({ campaign: sanitizeCampaign(record, req.authUser) });
    }
  );
  app.post(
    "/api/drive/check",
    requireAuth,
    async (req, res) => {
      const url = String(req.body?.url || "").trim();
      if (!isValidGoogleDriveUrl(url)) {
        res.status(400).json({ error: "Not a Google Drive link" });
        return;
      }
      res.json({ visibility: await checkDriveVisibility(url) });
    }
  );
  app.get(["/join/:code", "/j/:code"], async (req, res, next) => {
    if (!IS_PRODUCTION) return next();
    const html = await loadIndexHtml(req);
    if (!html) return next();
    const origin = publicOrigin(req);
    const code = String(req.params.code || "").trim();
    let title = "You're invited to a TestPool campaign";
    let description = "Join your team on TestPool: log tests, earn points and split the pool fairly.";
    try {
      const record = code ? await findCampaignByCodeOrId(code) : null;
      if (record) ({ title, description } = inviteSummary(record));
    } catch (err) {
      console.error("Invite preview lookup failed:", err);
    }
    res.status(200).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "public, max-age=0, s-maxage=300").send(
      withPreviewMeta(html, {
        title,
        description,
        image: `${origin}/og-invite.png`,
        imageAlt: "TestPool: you're invited to test with your team",
        url: `${origin}${req.path}`
      })
    );
  });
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
        }
      }
    }
  });
  const moveTo = (to) => (req, res) => {
    const q2 = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    res.redirect(301, `${to(req)}${q2}`);
  };
  app.get("/teamwork", moveTo(() => "/workpool"));
  app.get("/teamwork/signin", moveTo(() => "/workpool/signin"));
  app.get("/work", moveTo(() => "/workpool/boards"));
  app.get("/work/:id", moveTo((req) => `/workpool/boards/${encodeURIComponent(String(req.params.id))}`));
  app.get("/w/:code", moveTo((req) => `/workpool/join/${encodeURIComponent(String(req.params.code))}`));
  const sendWorkpoolPreview = async (req, res, next, meta) => {
    const html = await loadIndexHtml(req);
    if (!html) return next();
    const origin = publicOrigin(req);
    res.status(200).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "public, max-age=0, s-maxage=300").send(withPreviewMeta(html, { ...meta, image: `${origin}/og-workpool.png`, url: `${origin}${req.path}` }));
  };
  app.get("/workpool", async (req, res, next) => {
    if (!IS_PRODUCTION) return next();
    await sendWorkpoolPreview(req, res, next, {
      title: "Workpool \u2014 earn points for work done",
      description: "Earn points for work done. Log what you finished, get it approved, and watch your points add up each month.",
      imageAlt: "Workpool: daily task boards with points"
    });
  });
  app.get("/workpool/join/:code", async (req, res, next) => {
    if (!IS_PRODUCTION) return next();
    let title = "You're invited to a Workpool board";
    let description = "Earn points for the work you do: log it, get it approved, climb the board with your team.";
    try {
      const code = String(req.params.code || "").trim();
      const board = code ? await (await getWorkStorage(FIREBASE_PROJECT_ID)).findSprintByInvite(code) : null;
      if (board && !board.archived) {
        const company = board.companyName ? ` at ${board.companyName}` : "";
        title = `Join ${board.name} on Workpool`;
        description = board.cadence === "ongoing" ? `${board.ownerName} invited you${company}. Log your tasks every day and earn points; totals are counted every ${board.period === "week" ? "week" : "month"}.` : `${board.ownerName} invited you${company}. Log your tasks from ${board.startDate} to ${board.endDate} and earn points.`;
      }
    } catch (err) {
      console.error("Workpool invite preview lookup failed:", err);
    }
    await sendWorkpoolPreview(req, res, next, { title, description, imageAlt: "Workpool: you're invited" });
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  return app;
}
async function startServer() {
  const app = createApiApp();
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(express.static(distDir, { extensions: ["html"] }));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/assets/") || /\.[A-Za-z0-9]{1,10}$/.test(req.path)) {
        res.status(404).type("text/plain").send("Not found");
        return;
      }
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TestPool server listening on http://localhost:${PORT}`);
  });
}
if (!IS_VERCEL) {
  void startServer();
}
var server_default = IS_VERCEL ? createApiApp() : void 0;
export {
  createApiApp,
  server_default as default
};
