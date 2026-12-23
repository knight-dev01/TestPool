# TestPool

> *See the work. Reward it fairly.*

TestPool is a company-based platform for rewarding the work people actually do. One company
account gives you two products:

- **QA Testing** – run test sprints with your testers, collect evidence in your company Drive,
  score findings by severity and split a prize pool fairly.
- **Workpool** – earn points for work done, at `/workpool`.
  Admins assign tasks, people log them from their phone, approved work earns points, and each
  month's totals are recorded so the company can reward them. Points only, no money.

Built with React, TypeScript, Tailwind CSS, Express, Firebase (Auth + Firestore), and
Google Drive & Google Sheets integration.

---

## Screenshots

### Workpool

<p>
  <img src="docs/screenshots/work-member-today.png" alt="My tasks and points" width="220" />
  <img src="docs/screenshots/work-member-board.png" alt="Monthly leaderboard with departments" width="200" />
  <img src="docs/screenshots/work-admin-review.png" alt="Approving logs" width="200" />
  <img src="docs/screenshots/work-admin-manage.png" alt="Manage tasks, departments and links" width="200" />
  <img src="docs/screenshots/work-join.png" alt="Board invite" width="170" />
  <img src="docs/screenshots/workpool-loader.png" alt="Workpool loading screen" width="170" />
</p>

<img src="docs/screenshots/work-admin-desktop.png" alt="Workpool on desktop" width="560" />

### QA Testing

<p>
  <img src="docs/screenshots/site-desktop.png" alt="TestPool website" width="420" />
  <img src="docs/screenshots/site-mobile.png" alt="TestPool website on a phone" width="200" />
  <img src="docs/screenshots/admin-home.png" alt="Admin home" width="420" />
  <img src="docs/screenshots/admin-dashboard.png" alt="Campaign dashboard" width="420" />
  <img src="docs/screenshots/leaderboard.png" alt="Leaderboard" width="420" />
  <img src="docs/screenshots/signin.png" alt="Sign in" width="420" />
  <img src="docs/screenshots/tester-home.png" alt="Tester home with WhatsApp follow-up" width="200" />
  <img src="docs/screenshots/tester-log.png" alt="Campaign rules walkthrough" width="200" />
  <img src="docs/screenshots/qat-sheet.png" alt="Daily QAT sheet" width="420" />
  <img src="docs/screenshots/import-cases.png" alt="Import test cases" width="420" />
  <img src="docs/screenshots/log-review.png" alt="Log review" width="420" />
  <img src="docs/screenshots/tester-qat.png" alt="Tester QAT card" width="200" />
</p>

*Screenshots use a demo company with made-up people.*

---

## What's inside

| Area | Where |
| --- | --- |
| Website (signed-out home, `/`) | `src/pages/SitePage.tsx`; sign-in lives at `/signin` (`/signin?start=1` opens sign-up) |
| QA campaigns | `src/pages/*`, `server.ts`, payout maths in `src/lib/calculate.ts` |
| Workpool API | `server/workRoutes.ts`, storage in `server/workStorage.ts` |
| Workpool logic (shared by server and browser) | `src/lib/work.ts`, templates in `src/lib/workTemplates.ts`, client in `src/lib/workApi.ts` |
| Workpool links, logo and loader | `src/lib/workpoolLinks.ts`, `src/components/work/WorkpoolBrand.tsx` |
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
  pass, fail, improvement (per case), remark, points and % completion, with totals and CSV export. Admins can add a
  remark or extra cases, and hide the pass/fail/improvement columns. Testers see their own numbers.
  Done so far counts every case done (Assigned done from the test list + Own cases); What left and
  % Complete use Assigned done. The screen shows running totals up to the chosen day (with "+N today" underneath) and a Waiting
  column, so a new day never resets it to zeros; the CSV and Google Sheet also carry each day's numbers.
- **Import.** Upload a Word (.docx), Excel (.xlsx) or CSV file with a test case table, match the
  columns, and share the cases out evenly, all to one tester, or per case. For documents without a
  table, copy the ready-made prompt into any AI with the document and paste back the JSON it returns.
  Imported cases become the testers' assigned cases (with ID, steps and expected result filled in).
  Testers can still log their own extra cases.
- **QAT status and measurement.** The QAT Sheet opens with the day's status (assigned, done,
  waiting for review, carried forward, % completion) against how far into the campaign that day is:
  *On track*, *Behind* or *Complete*, plus who is behind pace. *How the QAT is measured* explains each
  column. Testers see their own read-only QAT sheet for any day; QAT Done only counts assigned cases
  the admin approved, so it can't be self-reported.
- **Adding cases: three ways.** Upload a table (Word, Excel, CSV), let an AI read any document, or add
  them one by one (Overview → Assignments); the import window shows what each is best for, its
  trade-off and how it's tracked. The AI reads any document, even rough (scripts, checklists, notes,
  acceptance criteria), turns each check into a case and fills in its details from the document. It
  returns JSON in the `testpool-qat-v3` format (from the copied instruction) with the document's
  name, its total and an exact quote per case; over 100 cases it answers in parts (`part`/`parts`),
  pasted one after another and joined. Uploading the same document (.docx, .xlsx, .txt) checks every
  quote: a case that can't be found, a total that doesn't match, or a case ID in the document that
  the JSON leaves out blocks the import, and checks no case covers are listed. Titles are checked
  too: against the document's title column when it has one (a changed title blocks the import until
  the admin uses the document's titles or keeps the AI's), otherwise against the words of that case's
  row or lines, listing titles that don't match. Unchecked AI imports (PDFs, scans) are recorded as "From AI, not
  checked". Every import is recorded (document,
  SHA-256 fingerprint, cases added, who, when, checked or not), case IDs already in the campaign are
  skipped, logs of assigned cases keep the document's case ID with their wording locked, and testers'
  own cases are numbered `OWN-001…` (admins can turn them off). Admins can also
  turn on *Auto-approve imported cases* on the QAT Sheet: logs of imported cases
  then count as soon as they're sent, while own cases still wait for review. The format:

  ```json
  {
    "format": "testpool-qat-v3",
    "document": "Sprint 12 test cases.docx",
    "totalCases": 1,
    "cases": [
      {"caseId": "TC-001", "title": "Log in with a valid email",
       "quote": "TC-001 Log in with a valid email and password", "module": "Login",
       "summary": "A registered user can sign in", "precondition": "A registered account exists",
       "testData": "Email: kemi@example.com", "steps": ["Open the app", "Enter email and password", "Tap Sign in"],
       "expected": "The home screen opens", "postcondition": "The user stays signed in",
       "dependencies": "Auth service online", "assignee": "Kemi Adeyemi"}
    ]
  }
  ```

  Per case only `caseId` (unique) and `title` are required; `document`, `totalCases` and `quote` are
  optional (for the document check). Unknown keys are refused, and every problem is shown by case so
  nothing half-imports. `assignee` must be a tester's exact name. Older `testpool-qat-v1` and `-v2` JSON still works.
- **Fix tracking and the gap register.** Each failed issue can carry a fix status: *Correction in
  progress*, *Fixed – requires retesting* or *Corrected and finalised*. Logs can be marked as in the
  gap register (the list of valid issues being corrected), each with its register row and phase. Test
  Cases & Points filters by fix status, by "In the gap register" and by "Failed, not in the gap
  register". Select logs to approve them, remove their approval (back to In review, without asking
  the tester to change anything) or set their fix status; bulk delete was removed. Every review, fix
  status, gap register, severity, duplicate and response change is kept in the log's **History**
  (open a log), and the Google Sheet's Logs tab shows Fix Status and Gap Register.
- **Poolie, the admin assistant.** "Ask Poolie" on the campaign admin page answers questions about the
  campaign (logs, failed issues, fix status, gap register, QAT sheet) from the live data, and can
  match a pasted list such as a gap register to QAT IDs, listing IDs it can't find. It can suggest
  any change (approve, remove approval, fix status, gap register, send back, severity, response,
  duplicate, delete), but each one is shown log by log and happens only when the admin taps
  **Confirm**; it's then recorded "via Poolie" in each log's history. Admins only (campaign owner and
  company co-admins). It uses your own AI provider through any OpenAI-compatible API: set
  `AI_BASE_URL` and `AI_API_KEY` in Vercel, and optionally `AI_MODEL` (see `.env.example`), and
  redeploy. Without `AI_MODEL`, Poolie picks a quick, tool-capable model from the provider's list. Campaign
  data is sent to that provider when Poolie is used. Poolie's panel lists the provider's chat models so
  admins can switch model (`AI_MODEL` is the default; only models the provider lists are accepted).
  Requests to the provider are limited for the whole site, across all server instances, to
  `AI_REQUESTS_PER_MINUTE` (default 40) and to `AI_MAX_CALLS_PER_QUESTION` per question (default 6);
  at the limit Poolie waits briefly or says when to ask again. **Instant answers** (marked with a drop) need no AI and
  come back in well under a second: the campaign overview, failed issues not in the gap register,
  issues fixed and waiting for retesting, and matching a pasted list of QAT IDs (such as the gap
  register) to its logs, with IDs not found and IDs with several logs. **Test speed** in the Model menu
  times the chosen model with a tiny question; if answers time out, pick a faster model or switch
  provider (only the three AI_ settings change). Qwen 3 and Nemotron models are asked not to "think"
  at length first.
  When the provider names a size limit (free plans count tokens per minute, e.g. Groq
  allows 8,000 a minute for gpt-oss-120b), Poolie trims what it sends to fit and tries again, and waits a
  few seconds when the provider asks it to.
- **Marking gap register items corrected.** On the logs page, **Mark corrected from a list** takes the
  corrected items pasted or as a document (.docx, .xlsx, .txt), matches each Test Case# or register code
  (e.g. SD3) to its logs, lists codes it can't find, and after a check sets the ticked logs to
  "Corrected and finalised". The gap register line above the filters shows how many issues are corrected
  and how many are not yet, and corrected entries carry a green badge. It also puts the matched logs in
  the gap register (named after the file, each with the document's line for it), including logs that
  were already corrected. To add or remove logs by hand, select them and choose **Gap register…**.
- **Celebrations.** When a tester opens a campaign, a pop-up shows what went well since their last visit:
  logs approved and the points they added, a new badge or tier, a move up the leaderboard, a streak
  milestone, and issues they found that were fixed. It compares with what that device saw last time
  (kept in the browser), so the first visit shows nothing. When a failed log is set to "Corrected and
  finalised", its tester also gets a push notification that their find was fixed.
- **Linking earlier logs.** When cases are imported mid-campaign, testers can link a log they made
  before ("Already done? Link my log"); the admin approves it under *Link requests* on the QAT Sheet,
  and the case then counts as done on that log's day, keeping the log's points and ID.
- **Activity by day.** The campaign's Activity shows one day at a time, 10 entries a page, with
  earlier/later days and a date picker. Submissions are read from the logs, so every day stays.
- **Google Sheet.** Besides Payouts, Logs and Rules, the sheet has **QAT** (one row per tester per
  day) and **Test cases** (each case, its tester, status, result and QAT day). The Logs tab shows each
  log's **QAT Day** and what it **counts in QAT as** (QAT Done, Own case, Repeat, Waiting, Sent back,
  Rejected), so every QAT number can be traced to log rows.
- **One QAT ledger.** Every QAT number — the sheet, testers' own view, the Assigned card, the admin's
  badges and every Google Sheet tab — comes from one ledger per tester (`qatLedger` in
  `src/lib/qat.ts`). Pass, Fail and Improvement are counted per case, so they add up to QAT Done +
  Own Cases every day; Logged = QAT Done + Own Cases + repeats + logs not counted yet.
- **Campaign bundle.** *Everything (.zip)* — offered prominently once a campaign ends — downloads
  payouts, logs, the daily QAT sheet, test cases, activity, evidence links (files stay in Drive), the
  submissions PDF and the raw campaign data.
- **Pass guard.** A second pass of the same case by the same tester is a duplicate worth 0 points
  (admins can switch it back). Passes on a tester's own extra cases are capped each day by the
  cases available that day; assigned cases are never blocked.
- **Evidence for Pass cases.** Settings → *Require evidence for Pass cases* (on by default).
  Turn it off and Pass logs may be sent with no Drive file/link (and no "what the evidence
  shows" note); Fail/Bug logs always need evidence.
- **QAT counting basis.** Settings → *Done counts when logged* and *Points count when
  submitted* (both off by default = approved only). On, QAT Done/Pass/Fail/Improvement/% count a case at
  submission and QAT Pts counts submitted points (provisional); a log sent back for a fix
  drops out until the tester replies. Approval still makes points final, and standings/payouts always count approved logs only.
- **Time taken.** Each log records the time from opening the form to submitting. Testers can't see
  or control it; it shows in the opened log, the CSV and the PDF.
- **Archive.** A campaign becomes read-only a set number of days after it ends (7 at least, the
  default) and moves to *Archived campaigns*. It is only deleted automatically if the admin picks a
  delete time; then its Drive evidence goes to the Drive trash.

---

## Workpool

**Earn points for work done.** People log the tasks they finish, admins approve them, and the
points add up to weekly or monthly totals the company can reward. Separate from QA campaigns but in
the same company, with its own name, logo, loading animation, tab icon and link preview.

- **Company-based.** Boards cover the whole company by default and start with every staff
  account (the same people as QA). People who join the company later are added the next time
  they open the app; someone an admin removes stays off.
- **Assigned tasks.** One-off (with a due date) or recurring: daily, weekdays or weekly, for
  chosen people, whole departments or everyone. Each person can log each occurrence once.
  *Add several* creates many tasks at once (one per line). Members can also log other work by
  type, unless the board turns that off.
- **Quantity tasks.** Give a task a target (e.g. "Resolve 10 tickets"): people log how many they
  did each time, earn the task's points for each one, and an optional bonus is added when the
  approved total reaches the target.
- **Departments** (per board). Add, rename or remove them in board settings and set each person's
  department under People. Tasks given to a department follow people when they move, and the
  leaderboard shows department totals.
- **Proof.** Logs can carry files (photos, screenshots, documents, uploaded to the company Google
  Drive under *TestPool / Workpool / board / person*) and a link. Optional unless the task or work
  type needs proof.
- **Review.** Admins approve, reject or send back with a note. Points are set on approval
  (task points, or type points × quantity, or the admin's own figure). Nobody reviews their own work.
- **Month-end totals.** Boards run every day with a monthly (or weekly) leaderboard. When a month
  ends, admins get a review grace (3 days by default), then the month's points, ranks, approvals and
  active days are saved as a permanent record. All-time points keep growing and drive levels.
  Closing happens when a board is opened, so no scheduler is needed; admins can also close early
  or re-close after late approvals.
- **Links.** Workpool's page is `/workpool`, sign-in `/workpool/signin`, boards
  `/workpool/boards` (`/workpool/boards/<id>`, with `?tab=board|review|manage`), and invites
  `/workpool/join/<code>`, which show a preview before sign-in and bring the person back to join
  afterwards. Older links (`/teamwork`, `/work`, `/w/<code>`) redirect to these.
- **Its own home.** `/workpool/boards` works like the TestPool admin home but stands on its own:
  a company card (New board, My profile, paste an invite link), this period at a glance, board
  cards (Open, Review, Copy invite, WhatsApp), and for admins the company's staff (add, import, add
  to a board, remove), admins and WhatsApp numbers. Staff see their points, rank and streak across
  boards. Workpool has its own profile panel and guide (`/guide?product=work`); only the company's
  accounts and details are shared with TestPool. The account menu switches between the two.
- **Sharing.** Invite links and the **reviewer link** (opens a board's Review tab after sign-in,
  for a manager or another admin) can be copied or sent on WhatsApp in one tap. **Task links**
  (`/workpool/boards/<id>?task=<taskId>`, shared by admins or workers) open the task ready to log;
  **Ask for review** (`?tab=review&item=<logId>`) opens that exact log first for the reviewer.
- **Google Drive and Sheet.** Same company Google connection as TestPool, but Workpool keeps its own
  top-level **Workpool** folder (Workpool / board / person) and its own **Workpool - All Boards**
  sheet with Leaderboard, Logs and Months tabs per board (sent from the Manage tab, then updated
  after approvals at most every 2 minutes).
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

Locally, without Firestore, Workpool data goes to `.testpool-work.json`.

---

## Offline mode

Both TestPool and Workpool keep working without a connection:

- **The app opens offline.** `public/sw.js` saves every app file listed in `dist/precache.json`
  (written by `scripts/precache.mjs` after `vite build`) on the first visit; pages fall back to the
  saved app when the network is down.
- **Last-seen data.** `GET /api/...` responses are saved (network first) and shown while offline.
  Sign-out clears them.
- **Signed in offline.** The last profile (no password or token) is kept in `localStorage` and used
  only when the server can't be reached.
- **Logging offline.** QA test logs and Workpool logs, with evidence files, go into an IndexedDB
  outbox (`src/lib/offline.ts`, senders in `src/lib/outboxSenders.ts`) and are sent in order when
  the connection returns. Each carries a `clientRef`, so the server records it once even if it's
  sent twice. Entries only go out under the person who made them.
- **Installable.** `public/manifest.webmanifest` lets the app be added to a phone's home screen.

---

## Versions

QA Testing and Workpool are versioned separately. The badge next to the logo shows the version of
the product you are in and opens its history in the Guide (`/guide`, or `/guide?product=work`).
Versions live in `src/lib/versioning.ts`; release notes in `src/lib/changelog.ts`
(`PLATFORM_CHANGELOG` for QA, `WORKPOOL_CHANGELOG` for Workpool).

---

## WhatsApp numbers

Numbers are for reporting work, so they show on **Workpool boards and the staff home page**, not on
QA campaign pages. Always include the country code.

- **Company numbers** – any admin adds up to 5 labelled numbers (e.g. *Daily reports*, *IT support*,
  *Ada (MD)*) at the bottom of the Workpool boards page (*Company WhatsApp numbers*). Each gets its own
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
in a `data` field. Workpool uses `workSprints/{id}` with sub-collections (see Workpool above);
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
| `TESTPOOL_TIME_ZONE` | optional | The team's time zone for the server's "today" (log dates, imports, archive, Workpool days). Default `Africa/Lagos`; any IANA name, e.g. `Europe/London` |

Then add your Vercel domain under *Firebase → Authentication → Settings → Authorized
domains*, and redeploy.

Other hosts: `npm run build`, then `NODE_ENV=production npm start` (Node 22.18+).
