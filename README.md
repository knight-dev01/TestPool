# TestPool

> *Put money in the pool. Test. Split it fairly.*

A QA testing scorekeeper and payout calculator built with React, TypeScript, Tailwind CSS, Express, optional Vercel KV (Upstash Redis) persistence, and Google Drive & Google Sheets integration.

---

## Quick Start

```bash
npm install
cp .env.example .env   # then fill in SESSION_SECRET (and KV for production)
npm run dev
```

Open `http://localhost:3000` and click **Create Campaign** to start a testing sprint.

---

## Google Drive & Google Sheets Sync

Connect your Google account directly from any campaign Overview or Payouts page to:
- Create or sync a structured **Google Spreadsheet** containing **Payouts**, **Test Logs**, and **Rules** tabs (using `drive.file` and `spreadsheets` scopes).
- Upload bug screenshot proof directly to **Google Drive** from the Log Test Case form.

---

## Setting Up Vercel KV (Upstash Redis)

1. Open your project in the **Vercel Dashboard** and go to **Storage → Create Database → KV (Upstash Redis)**.
2. Connect the KV database to your project—Vercel automatically provisions `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. For local production testing, copy `.env.example` to `.env` and fill in `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. TestPool stores each campaign under `testpool:campaign:{id}`.

---

## Firebase Setup (your own project)

Google sign-in, Drive and Sheets go through Firebase Auth. The project ID and web
config live in `firebase-applet-config.json`, which both the browser app and the
server (to verify ID tokens) read. To move off the Google AI Studio project:

1. **Create a project** at <https://console.firebase.google.com> → *Add project*.
2. **Add a web app**: *Project settings → General → Your apps → Web (`</>`)*. Copy
   the config values into `firebase-applet-config.json` (`projectId`, `appId`,
   `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`). These web keys are
   public by design; access is controlled by the steps below.
3. **Enable Google sign-in**: *Build → Authentication → Sign-in method → Google →
   Enable*. Also enable **Email/Password** only if you want Firebase to handle it
   (TestPool's password accounts are handled by its own server, so it's optional).
4. **Authorized domains**: *Authentication → Settings → Authorized domains* — add
   `localhost` and your production domain.
5. **Enable APIs** in the linked Google Cloud project
   (<https://console.cloud.google.com/apis/library>): **Google Drive API** and
   **Google Sheets API**.
6. **OAuth consent screen** (*Google Cloud → APIs & Services → OAuth consent
   screen*): add the `drive.file` and `spreadsheets` scopes and your test users.
   Publishing it publicly requires Google verification for the `spreadsheets` scope.
7. Rebuild (`npm run build`) — the config is bundled into the frontend at build time.

---

## Production Checklist

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV=production` | yes | Serves `dist/` instead of the Vite dev server |
| `SESSION_SECRET` | yes | Server refuses to start without it. `openssl rand -hex 32` |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | strongly | Without KV, data lives in a local file that serverless/container hosts wipe |
| `SUPER_ADMIN_EMAILS` | optional | Comma-separated; these accounts see every company's data |

Deploy with `npm run build` then `npm start` (Node 22.18+ runs `server.ts` directly).
