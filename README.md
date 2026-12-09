# TestPool

> *Put money in the pool. Test. Split it fairly.*

A QA testing scorekeeper and payout calculator built with React, TypeScript, Tailwind CSS, Express, Firebase (Auth + Firestore), and Google Drive & Google Sheets integration.

---

## Quick Start

```bash
npm install
cp .env.example .env   # then fill in SESSION_SECRET
npm run dev
```

Open `http://localhost:3000` and click **Create Campaign** to start a testing sprint.

---

## Google Drive & Google Sheets Sync

Connect your Google account directly from any campaign Overview or Payouts page to:
- Create or sync a structured **Google Spreadsheet** containing **Payouts**, **Test Logs**, and **Rules** tabs (using `drive.file` and `spreadsheets` scopes).
- Upload bug screenshot proof directly to **Google Drive** from the Log Test Case form.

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
7. **Create the database**: *Build → Firestore Database → Create database* (start
   in **production mode**; the server uses the Admin SDK, which bypasses rules, and
   browsers never talk to Firestore directly).
8. **Server key**: *Project settings → Service accounts → Generate new private key*.
   Put the whole JSON file's contents in the `FIREBASE_SERVICE_ACCOUNT` env var.
   Keep it secret — never commit it.
9. Rebuild (`npm run build`) — the web config is bundled into the frontend at build time.

Data layout: `users/{uid}` and `campaigns/{id}`, each storing the record as JSON
in a `data` field. Without `FIREBASE_SERVICE_ACCOUNT` (local dev) the server uses
`.testpool-data.json` instead.

---

## Deploying to Vercel

The repo includes `vercel.json`: the frontend is served from `dist/`, and the Express
API runs as a serverless function (`api/index.js`, bundled from `server.ts` by
`npm run build`). Rebuild before committing server changes so `api/index.js` stays
current.

In *Vercel → Project → Settings → Environment Variables* set:

| Variable | Required | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | yes | `openssl rand -hex 32`. API returns 503 without it |
| `FIREBASE_SERVICE_ACCOUNT` | yes | Service account JSON (see Firebase Setup). API returns 503 without it |
| `SUPER_ADMIN_EMAILS` | optional | Comma-separated; these accounts see every company's data |

Then add your Vercel domain under *Firebase → Authentication → Settings → Authorized
domains*, and redeploy.

Other hosts: `npm run build`, then `NODE_ENV=production npm start` (Node 22.18+).
