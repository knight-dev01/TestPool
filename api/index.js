// server.ts
import crypto2 from "node:crypto";
import path2 from "node:path";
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
function normalizeInviteCode(code) {
  return code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}
function byUpdatedDesc(a, b) {
  return b.updatedAt.localeCompare(a.updatedAt);
}
var USERS = "users";
var CAMPAIGNS = "campaigns";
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
    return typeof data === "string" ? JSON.parse(data) : null;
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
        data: JSON.stringify(user),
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
      await db.collection(CAMPAIGNS).doc(record.id).set({
        data: JSON.stringify(record),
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
    }
  };
}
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
    return pointsConfig.pass;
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
function calculateCampaignSummary(campaign, now = /* @__PURE__ */ new Date()) {
  const todayStr = getLocalDateString(now);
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
      loggedToday: streakState.loggedToday,
      needsLogToday: streakState.needsLogToday,
      streakBroken: streakState.streakBroken,
      baseXp,
      streakBonusApplied,
      totalXp,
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
function getLogFieldRules(c) {
  const rules = [{ key: "description", label: "Test summary", min: 10 }];
  if (c.strictLogs === false) return rules;
  const vf = c.visibleFields;
  if (vf.testTitle !== false) rules.unshift({ key: "testTitle", label: "Test title", min: 5 });
  if (vf.steps) rules.push({ key: "steps", label: "Test steps", min: 10 });
  if (vf.expectedOutput) rules.push({ key: "expectedOutput", label: "Expected result", min: 3 });
  if (vf.actualOutput) rules.push({ key: "actualOutput", label: "Actual result", min: 3 });
  if (vf.device) rules.push({ key: "device", label: "Device / browser", min: 2 });
  rules.push({ key: "evidenceNote", label: "What the evidence shows", min: 10 });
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

// src/lib/sheetValues.ts
function buildSheetValues(campaign, summary) {
  const sharingMode = campaign.sharingMode || "auto";
  const sharingLabel = sharingMode === "manual_percent" ? "Manual % Split" : sharingMode === "manual_amount" ? "Manual Amounts" : "Automatic Formula";
  const payoutsRows = [
    [
      "Rank",
      "Tester",
      "Role",
      "Days Logged",
      "Cases Logged",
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
      `v${campaign.version ?? 1}`,
      "",
      "Test Priority:",
      "See row"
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
      "Module Name",
      "Release Version",
      "Test Designed by",
      "Test Designed date",
      "Test Executed by",
      "Test Execution date",
      "Pre-condition",
      "Dependencies",
      "Test Priority",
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
      l.moduleName || campaign.moduleName || "",
      l.releaseVersion || campaign.releaseVersion || "",
      l.testDesignedBy || l.testerName,
      l.testDesignedDate || l.date,
      l.testerName,
      l.date,
      l.prerequisite,
      l.dependencies || "",
      l.priority,
      l.severity,
      l.isDuplicate ? "YES" : "NO",
      l.xp,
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
    ["Pass Pts", p.pass]
  ];
  return { payoutsRows, logRows, rulesRows };
}

// server/googleSheets.ts
var SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
var TABS = ["Payouts", "Logs", "Rules"];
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
      body: JSON.stringify({ ranges: tabs.map((t) => tabRange(t, "A:Z")) })
    }
  );
  if (!clearRes.ok) {
    throw new Error(`Could not clear the sheet before syncing (${clearRes.status}).`);
  }
  const { payoutsRows, logRows, rulesRows } = buildSheetValues(campaign, summary);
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
          { range: tabRange(tabs[2]), values: rulesRows }
        ]
      })
    }
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to write rows to the Google Sheet (${updateRes.status}).`);
  }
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
  priority: true,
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
    pushSubscriptions: _psub,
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
      path2.resolve(process.cwd(), "dist", "index.html"),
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
  return {
    ...publicFields,
    assignments,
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
      priority: log.priority,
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
      createdAt: log.createdAt
    }
  );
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
    customFields: record.customFields ?? []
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
function appendNotification(existing, item) {
  const entry = {
    ...item,
    id: generateId("ntf"),
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  return [entry, ...existing || []].slice(0, 50);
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
    if (memberUids.size === 0) return;
    const wp = await loadWebPush();
    await getVapid();
    const payload = JSON.stringify({
      title: "TestPool",
      body: `${record.name}: ${n.message}`,
      url: `/campaign/${record.id}`,
      tag: n.id
    });
    for (const uid of memberUids) {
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
  } catch (err) {
    console.error("pushLatestNotification failed:", err);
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
    priority: typeof raw.priority === "boolean" ? raw.priority : fallback.priority,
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
        const testerId = String(req.params.testerId || "");
        if (!record.testers.some((t) => t.id === testerId && t.role !== "admin")) {
          res.status(404).json({ error: "Tester not found" });
          return;
        }
        const logsRemoved = removeTesterFromRecord(record, testerId);
        await saveCampaignRecord(record);
        res.json({ campaign: sanitizeCampaign(record, authUser), logsRemoved });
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
          logsRemoved += removeTesterFromRecord(record, tester.id);
          await saveCampaignRecord(record);
          campaigns += 1;
        }
        await (await storage()).deleteUser(target.uid);
        res.json({ success: true, campaigns, logsRemoved });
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
        const records = await listCampaignRecords();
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
        if (!canManageCampaign(record, authUser)) {
          res.status(403).json({ error: "Only the campaign owner admin can perform this" });
          return;
        }
        const body = req.body || {};
        const nowIsoAction = (/* @__PURE__ */ new Date()).toISOString();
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
            (l) => l.id === body.logId ? {
              ...l,
              isDuplicate: !l.isDuplicate,
              version: (l.version ?? 1) + 1,
              updatedAt: nowIsoAction
            } : l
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
            (l) => l.id === body.logId ? {
              ...l,
              severity: body.severity,
              version: (l.version ?? 1) + 1,
              updatedAt: nowIsoAction
            } : l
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
            (l) => l.id === body.logId ? {
              ...l,
              ...comment ? { adminComment: comment, adminCommentBy: authUser.name, adminCommentAt: nowIsoAction } : { adminComment: void 0, adminCommentBy: void 0, adminCommentAt: void 0 },
              version: (l.version ?? 1) + 1,
              updatedAt: nowIsoAction
            } : l
          );
          if (comment) {
            record.notifications = appendNotification(record.notifications, {
              type: "admin_comment",
              actorName: authUser.name,
              testCaseId: target.testCaseId,
              message: `${target.testCaseId} admin response: ${comment.slice(0, 160)}`
            });
          }
        } else if (body.action === "delete_log" && body.logId) {
          record.logs = record.logs.filter((l) => l.id !== body.logId);
        } else {
          res.status(400).json({ error: "Unsupported admin action" });
          return;
        }
        if (["toggle_lock", "toggle_accept", "toggle_duplicate", "update_severity", "set_admin_comment"].includes(
          body.action || ""
        )) {
          void pushLatestNotification(record, authUser.uid);
        }
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        res.json({ campaign: sanitizeCampaign(updated, authUser) });
      } catch (err) {
        console.error("POST /api/campaign/:id/admin-action error:", err);
        res.status(500).json({ error: "Failed to run admin action" });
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
        if (!isValidGoogleDriveUrl(screenshotUrl)) {
          res.status(400).json({
            error: "A valid Google Drive evidence link (https://drive.google.com/...) is required for every test log."
          });
          return;
        }
        const testCaseId = nextTestCaseId(record.logs);
        const description = String(body.description || "").trim().slice(0, 600);
        const missing = findMissingLogField(getLogFieldRules(record), {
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
        const testResult = body.testResult === "Pass" ? "Pass" : "Fail";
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
        const allowedPriorities = ["High", "Medium", "Low"];
        const priority = allowedPriorities.includes(
          body.priority
        ) ? body.priority : "Medium";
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
        const nowLogIso = (/* @__PURE__ */ new Date()).toISOString();
        const newLog = {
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
          priority,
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
          createdAt: nowLogIso,
          updatedAt: nowLogIso
        };
        const taskId = String(body.assignmentTaskId || "");
        const myAssignment = record.assignments?.[authorId];
        const task = taskId ? myAssignment?.tasks.find((t) => t.id === taskId) : void 0;
        if (task && !task.logId) {
          task.logId = newLog.id;
          task.testCaseId = newLog.testCaseId;
          newLog.assignmentTaskId = task.id;
        }
        record.logs.unshift(newLog);
        record.notifications = appendNotification(record.notifications, {
          type: "evidence_added",
          actorName: authorName,
          testCaseId,
          driveUrl: screenshotUrl,
          message: `${authorName} logged ${testCaseId} (${testResult}${severity !== "None" ? ` \xB7 ${severity}` : ""}) with Google Drive evidence`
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
  app.put(
    "/api/campaign/:id/log/:logId",
    requireAuth,
    async (req, res) => {
      try {
        const authUser = req.authUser;
        const record = await getCampaignRecord(String(req.params.id || ""));
        if (!record) {
          res.status(404).json({ error: "Campaign not found" });
          return;
        }
        const tester = record.testers.find((t) => t.userId === authUser.uid);
        const log = record.logs.find((l) => l.id === String(req.params.logId || ""));
        if (!tester || !log || log.testerId !== tester.id) {
          res.status(403).json({ error: "You can only edit your own submissions" });
          return;
        }
        if (isAwaitingStart(record)) {
          res.status(403).json({ error: "Waiting for the admin to start the campaign" });
          return;
        }
        if (record.pausedAt) {
          res.status(403).json({ error: "The admin has paused the campaign. Editing opens again when it resumes." });
          return;
        }
        if (record.isLocked || isCampaignExpiredByClock(record)) {
          res.status(403).json({ error: "Campaign is locked and no longer accepts changes" });
          return;
        }
        const body = req.body || {};
        const todayStr = getLocalDateString();
        let logDate = log.date;
        if (typeof body.date === "string" && body.date.trim()) {
          logDate = body.date.trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
            res.status(400).json({ error: "Invalid date format" });
            return;
          }
          if (logDate > todayStr) {
            res.status(400).json({ error: "Cannot log a future date" });
            return;
          }
          if ((record.pausedDates ?? []).includes(logDate)) {
            res.status(400).json({ error: "That day was paused by the admin. Pick another date." });
            return;
          }
          if (!record.allowEarlyTesting && (logDate < record.startDate || logDate > record.endDate)) {
            res.status(400).json({
              error: `Execution date must fall within ${record.startDate} and ${record.endDate}`
            });
            return;
          }
        }
        const strField = (key, fallback, max) => typeof body[key] === "string" ? body[key].trim().slice(0, max) : fallback;
        const merged = {
          testTitle: strField("testTitle", log.testTitle || "", 120),
          description: strField("description", log.description, 600),
          steps: strField("steps", log.steps, 1200),
          expectedOutput: strField("expectedOutput", log.expectedOutput, 600),
          actualOutput: strField("actualOutput", log.actualOutput, 600),
          device: strField("device", log.device, 120),
          evidenceNote: strField("evidenceNote", log.evidenceNote || "", 600)
        };
        const missing = findMissingLogField(getLogFieldRules(record), merged);
        if (missing) {
          res.status(400).json({ error: missing.message, field: missing.rule.key });
          return;
        }
        const customFields = record.customFields ?? [];
        const rawCustom = body.customValues && typeof body.customValues === "object" ? body.customValues : {};
        const customValues = { ...log.customValues || {} };
        for (const field of customFields) {
          if (typeof rawCustom[field.id] === "string") {
            const val = rawCustom[field.id].trim().slice(0, 400);
            if (val) customValues[field.id] = val;
            else delete customValues[field.id];
          }
          if (field.required && !customValues[field.id]) {
            res.status(400).json({ error: `Custom field "${field.label}" is required.` });
            return;
          }
        }
        const priorityRaw = strField("priority", log.priority, 20);
        const priority = ["High", "Medium", "Low"].includes(priorityRaw) ? priorityRaw : log.priority;
        Object.assign(log, {
          date: logDate,
          projectName: strField("projectName", log.projectName || "", 80),
          moduleName: strField("moduleName", log.moduleName || "", 80),
          releaseVersion: strField("releaseVersion", log.releaseVersion || "", 40),
          testDesignedBy: strField("testDesignedBy", log.testDesignedBy || "", 60),
          testDesignedDate: strField("testDesignedDate", log.testDesignedDate || log.date, 20),
          dependencies: strField("dependencies", log.dependencies || "", 400),
          testTitle: merged.testTitle,
          description: merged.description,
          priority,
          prerequisite: strField("prerequisite", log.prerequisite, 400),
          steps: merged.steps,
          inputs: strField("inputs", log.inputs, 400),
          expectedOutput: merged.expectedOutput,
          postCondition: strField("postCondition", log.postCondition || "", 400),
          actualOutput: merged.actualOutput,
          device: merged.device,
          comments: strField("comments", log.comments || "", 600),
          evidenceNote: merged.evidenceNote,
          customValues: Object.keys(customValues).length ? customValues : void 0,
          version: (log.version ?? 1) + 1,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        const updated = recalculateAllLogs(record);
        await saveCampaignRecord(updated);
        const savedLog = updated.logs.find((l) => l.id === log.id) ?? log;
        res.json({ campaign: sanitizeCampaign(updated, authUser), log: savedLog });
      } catch (err) {
        console.error("PUT /api/campaign/:id/log/:logId error:", err);
        res.status(500).json({ error: "Failed to save changes" });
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
      const testerId = String(req.params.testerId || "");
      if (!record.testers.some((t) => t.id === testerId)) {
        res.status(404).json({ error: "Tester not found" });
        return;
      }
      const body = req.body || {};
      const previous = record.assignments?.[testerId];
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
          ...done?.logId ? { logId: done.logId, testCaseId: done.testCaseId } : {}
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
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir, { extensions: ["html"] }));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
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
