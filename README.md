# TestPool

> *Put money in the pool. Test. Split it fairly.*

A QA testing scorekeeper and payout calculator built with React, TypeScript, Tailwind CSS, Express, optional Vercel KV (Upstash Redis) persistence, and Google Drive & Google Sheets integration.

---

## Quick Start

```bash
npm install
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
