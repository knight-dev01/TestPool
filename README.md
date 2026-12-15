# TestPool

> *See the work. Reward it fairly.*

TestPool is a company-based platform for rewarding the work people actually do. One company
account gives you two products:

- **QA Testing** – run test sprints with your testers, collect evidence in your company Drive,
  score findings by severity and split a prize pool fairly.
- **Team Work** – a daily task board for any team, at `/work`.
  Admins assign tasks, people log them from their phone, approved work earns points, and each
  month's totals are recorded so the company can reward them. Points only, no money.

Built with React, TypeScript, Tailwind CSS, Express, Firebase (Auth + Firestore), and
Google Drive & Google Sheets integration.

---

## Screenshots

### Team Work

| My tasks (phone) | Leaderboard (phone) | Review (phone) |
| --- | --- | --- |
| ![Today's tasks and points](docs/screenshots/work-member-today.png) | ![Monthly leaderboard](docs/screenshots/work-member-board.png) | ![Approving logs](docs/screenshots/work-admin-review.png) |

| Manage tasks and people (phone) | Invite link (phone) |
| --- | --- |
| ![Manage a board](docs/screenshots/work-admin-manage.png) | ![Board invite](docs/screenshots/work-join.png) |

![Team Work on desktop](docs/screenshots/work-admin-desktop.png)

### QA Testing

| Website (desktop) | Website (phone) |
| --- | --- |
| ![TestPool website](docs/screenshots/site-desktop.png) | ![TestPool website on a phone](docs/screenshots/site-mobile.png) |

| Admin home | Campaign dashboard |
| --- | --- |
| ![Admin home](docs/screenshots/admin-home.png) | ![Campaign dashboard](docs/screenshots/admin-dashboard.png) |

| Leaderboard | Sign in |
| --- | --- |
| ![Leaderboard](docs/screenshots/leaderboard.png) | ![Sign in](docs/screenshots/signin.png) |

| Tester home (phone) | Campaign rules walkthrough (phone) |
| --- | --- |
| ![Tester home with WhatsApp follow-up](docs/screenshots/tester-home.png) | ![Campaign rules walkthrough](docs/screenshots/tester-log.png) |

| QAT sheet | Importing test cases from Word |
| --- | --- |
| ![Daily QAT sheet](docs/screenshots/qat-sheet.png) | ![Import test cases](docs/screenshots/import-cases.png) |

| Reviewing logs | Tester: today's cases (phone) |
| --- | --- |
| ![Log review](docs/screenshots/log-review.png) | ![Tester QAT card](docs/screenshots/tester-qat.png) |

*Screenshots use a demo company with made-up people.*

---

## What's inside

| Area | Where |
| --- | --- |
| Website (signed-out home, `/`) | `src/pages/SitePage.tsx`; sign-in lives at `/signin` (`/signin?start=1` opens sign-up) |
| QA campaigns | `src/pages/*`, `server.ts`, payout maths in `src/lib/calculate.ts` |
| Team Work API | `server/workRoutes.ts`, storage in `server/workStorage.ts` |
| Team Work logic (shared by server and browser) | `src/lib/work.ts`, templates in `src/lib/workTemplates.ts`, client in `src/lib/workApi.ts` |
| WhatsApp numbers | `src/components/WhatsAppContactCard.tsx`, `CompanyWhatsAppCard.tsx`, `GET /api/company/contacts` |
| Log review, QAT sheet, pass guard | `src/pages/AdminPage.tsx`, `src/components/QatSheet.tsx`, maths in `src/lib/qat.ts` |
| Test case import (Word, Excel, CSV, AI JSON) | `src/components/ImportCasesModal.tsx`, parser in `src/lib/docImport.ts` (no libraries) |
| Archive | `src/components/ArchiveSettings.tsx`, dates in `src/lib/calculate.ts` |
| Illustrations | `public/illustrations/*.svg`, built by `scripts/compose-illustrations.py` |

Every page is loaded on demand (`src/App.tsx`), so phones only download the screen they open.

---

## QA review, QAT sheet and import

- **Log review.** Each new log waits for the admin: *Approve*, *Send back* (the tester fixes it and
  replies, which puts it back in the queue) or *Reject*. A reason is required to send back or reject,
  and the tester is notified with it. Only approved logs count for points, days and payouts; logs from
  before review existed count as approved, and an admin's own logs are approved straight away.
  *Approve all waiting* clears a quiet day. Deleting a log (admins only) lists its evidence files
  first and moves them to the Drive trash.
- **QAT sheet** (*Admin Console → QAT Sheet*). One sheet per day, worked out for you from assigned
  cases and approved logs: QAT count, brought forward, additions, available, done, carried forward,
  pass, fail/bugs, remark, points and % completion, with totals and CSV export. Admins can add a
  remark or extra cases, and hide the pass/fail columns. Testers see their own numbers.
- **Import.** Upload a Word (.docx), Excel (.xlsx) or CSV file with a test case table, match the
  columns, and share the cases out evenly, all to one tester, or per case. For documents without a
  table, copy the ready-made prompt into any AI with the document and paste back the JSON it returns.
  Imported cases become the testers' assigned cases (with ID, steps and expected result filled in).
  Testers can still log their own extra cases.
- **Pass guard.** A second pass of the same case by the same tester is a duplicate worth 0 points
  (admins can switch it back). Passes on a tester's own extra cases are capped each day by the
  cases available that day; assigned cases are never blocked.
- **Time taken.** Each log records the time from opening the form to submitting. Testers can't see
  or control it; it shows in the opened log, the CSV and the PDF.
- **Archive.** A campaign becomes read-only a set number of days after it ends (7 at least, the
  default) and moves to *Archived campaigns*. It is only deleted automatically if the admin picks a
  delete time; then its Drive evidence goes to the Drive trash.

---

## Team Work

Points-based task boards, separate from QA campaigns but in the same company.

- **Company-based.** Boards cover the whole company by default and start with every staff
  account (the same people as QA). People who join the company later are added the next time
  they open the app; someone an admin removes stays off.
- **Assigned tasks.** One-off (with a due date) or recurring: daily, weekdays or weekly, for
  chosen people or everyone. Each person can log each occurrence once. Members can also log
  other work by type, unless the board turns that off.
- **Review.** Admins approve, reject or send back with a note. Points are set on approval
  (task points, or type points × quantity, or the admin's own figure). Nobody reviews their own work.
- **Month-end totals.** Boards run every day with a monthly (or weekly) leaderboard. When a month
  ends, admins get a review grace (3 days by default), then the month's points, ranks, approvals and
  active days are saved as a permanent record. All-time points keep growing and drive levels.
  Closing happens when a board is opened, so no scheduler is needed; admins can also close early
  or re-close after late approvals.
- **Links.** Boards live under `/work` (`/work/<id>`, with `?tab=board|review|manage`); invites are
  `/w/<code>`, which show a preview before sign-in and bring the person back to join afterwards.
- **Screens** (`src/pages/WorkHomePage.tsx`, `WorkBoardPage.tsx`, `WorkJoinPage.tsx`): *My tasks*
  (today's checklist, one tap to mark done, "Log other work", recent logs), *Leaderboard* (this
  month plus saved past months), *Review* (approve with a points override, ask for a fix, reject)
  and *Manage* (tasks, invite link, people, settings). Built for phones first.

Storage (Firestore), one document per thing so busy teams never overwrite each other:

```
workSprints/{id}                  board settings and members
workSprints/{id}/items/{itemId}   one log
workSprints/{id}/stats/{uid}      one member's running totals (updated in transactions)
workSprints/{id}/tasks/{taskId}   one assigned task
workSprints/{id}/periods/{key}    one closed month, week or sprint
```

Locally, without Firestore, Team Work data goes to `.testpool-work.json`.

---

## Versions

QA Testing and Team Work are versioned separately. The badge next to the logo shows the version of
the product you are in and opens its history in the Guide (`/guide`, or `/guide?product=work`).
Versions live in `src/lib/versioning.ts`; release notes in `src/lib/changelog.ts`
(`PLATFORM_CHANGELOG` for QA, `TEAM_WORK_CHANGELOG` for Team Work).

---

## WhatsApp numbers

Numbers are for reporting work, so they show on **Team Work boards and the staff home page**, not on
QA campaign pages. Always include the country code.

- **Company numbers** – any admin adds up to 5 labelled numbers (e.g. *Daily reports*, *IT support*,
  *Ada (MD)*) on the admin home under *Team Work → Company WhatsApp numbers*. Each gets its own
  **Chat with …** button that opens a chat with that number.
- **Personal** – each admin can add their own number under **My page → Settings**.

---

## Illustrations

The people in the illustrations are [Humaaans](https://www.humaaans.com/) by Pablo Stanley,
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We recoloured them to the
TestPool palette and arranged them into scenes; the credit is in the website footer and on the
Terms page. Each scene animates itself with CSS and stays still for people who prefer reduced motion.

To change a scene, edit `scripts/compose-illustrations.py` and run it against a copy of the
Humaaans files:

```bash
python -I scripts/compose-illustrations.py <path-to-humaaans> public/illustrations
```

---

## Quick Start

```bash
npm install
cp .env.example .env   # then fill in SESSION_SECRET
npm run dev
```

Open `http://localhost:3000` and click **Create Campaign** to start a testing sprint.

---

## Company evidence Drive & Google Sheets

**Evidence (company Drive).** The admin connects the company Google Drive once
(admin home → *Connect company Drive*). Testers then tap *Upload evidence* on the
log form; the file goes straight from their phone to that Drive and is filed as

```
TestPool / <Campaign (start → end)> / Tom / Day N · YYYY-MM-DD / TC-007 · Tom · Login fails.png
```

Testers get no access to the Drive. TestPool only asks for `drive.file`, so it can
only see what it created. If the Drive isn't connected, testers paste a Drive link
instead.

One-time setup (Google Cloud console, same project as Firebase):

1. *APIs & Services → Library*: enable **Google Drive API**.
2. *APIs & Services → OAuth consent screen*: External, add your email as a test user
   (or publish it; `drive.file` needs no Google review).
3. *Credentials → Create credentials → OAuth client ID → Web application*. Add
   authorized redirect URIs:
   - `https://testpool-xi.vercel.app/api/drive/callback`
   - `http://localhost:3000/api/drive/callback`
4. Put the client ID and secret in `GOOGLE_OAUTH_CLIENT_ID` and
   `GOOGLE_OAUTH_CLIENT_SECRET` (Vercel env vars or `.env`), then redeploy.

The refresh token is stored encrypted with `SESSION_SECRET`; changing that secret
means reconnecting the Drive.

**Sheets (admins only).** Admins can create/sync a Sheet with **Payouts**,
**Test Logs** and **Rules** tabs in their own Drive. Like the Drive, this only
uses `drive.file` (TestPool can only open Sheets it created), so the OAuth
consent screen can be published without Google verification. It contains every tester's
logs, so don't share it with testers.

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

Data layout: `users/{uid}` and `campaigns/{id}` (QA), each storing the record as JSON
in a `data` field. Team Work uses `workSprints/{id}` with sub-collections (see Team Work above);
it needs no extra indexes. Without `FIREBASE_SERVICE_ACCOUNT` (local dev) the server uses
`.testpool-data.json` and `.testpool-work.json` instead.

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
| `GOOGLE_OAUTH_CLIENT_ID` | for company Drive | OAuth web client (see Company evidence Drive) |
| `GOOGLE_OAUTH_CLIENT_SECRET` | for company Drive | Its secret |
| `APP_URL` | optional | Public URL if the host isn't detected correctly |
| `SUPER_ADMIN_EMAILS` | optional | Comma-separated; these accounts see every company's data |

Then add your Vercel domain under *Firebase → Authentication → Settings → Authorized
domains*, and redeploy.

Other hosts: `npm run build`, then `NODE_ENV=production npm start` (Node 22.18+).
