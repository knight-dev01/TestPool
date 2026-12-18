# TestPool — Development Log

**Product:** TestPool (two products in one codebase)
- **QA Testing** — campaign-based software testing: testers log test cases with evidence, admins review, points/payouts are calculated, QAT (Quality Assurance Tracking) is reported.
- **Workpool** — daily task boards for employees: assigned tasks + log-your-own-work, points, leaderboards. (Originally “Team Work”, renamed Workpool in v1.3.0.)

**Production:** https://testpool-xi.vercel.app
**Stack:** React + Vite (frontend, lazy-loaded pages), Express API (`server.ts`, bundled to `api/index.js` for Vercel), Firestore in production (local JSON file for dev), Google Drive/Sheets integration, service-worker PWA (offline + push). Storage: campaigns are gzip+base64 compressed (`gz1:` prefix) since v1.39.1; legacy plain JSON still reads.

**Current versions:** QA v1.43.0 · Workpool v1.9.0 · 128 commits · latest `c901491`.

---

## 1. QA Testing (TestPool) — release-by-release

### Foundations (v1.0.0 – v1.9.0)
- **v1.0.0 Core Pool Tracker & Fair Split Engine** — daily participation allowance, severity weighting, duplicate timestamp checks, rounded payout distribution, live standings and CSV exports.
- **v1.1.0 Quick Links & Campaign Lifecycle** — invite/join links, campaign setup flow.
- **v1.2.0 Structured QA Template, Rules Overlay & Split Modes** — structured log fields, rules presentation, split payout modes.
- **v1.3.0 Team Auth, Staff Accounts & 5–15 Capacity Controls** — accounts, staff management, campaign size limits (5–15 testers; cap unchanged since).
- **v1.4.0 Evidence-First Drive Links, Custom Fields & Versioning** — Drive evidence links, custom fields, log versioning.
- **v1.5.0 Fair Payouts, Company Drive & a Friendlier Look** — payout planner recommendations, company Drive connection, illustration-led UI, rules carousel, live clock, Nunito.
- **v1.6.0 Shared Daily Pot & Payout Charts** — shared-pot allowance mode; pie/bar/daily payout charts.
- **v1.7.0 Pause, Resume & Restart** — campaign lifecycle controls.
- **v1.8.0 Dark Mode** — full appearance system (light default; dark/system opt-in) with palette mirroring under `html.dark`.
- **v1.9.0 Clean Campaign Delete** — deleting a campaign also clears its Drive folder/files and Sheet.

Key building blocks in this era: testers upload evidence straight into the company Drive (filed by tester → day, renamed with test case ID); co-admins per company; Sheets sync restricted to admins and using `drive.file` scope only (no Google app review needed); private per-tester assignments (note + test cases); link previews for invites/legal pages; Privacy Policy & Terms pages; manual campaign start + tester Info section; localhost link tolerance; Vercel deployment + Firestore storage; mobile-first UI; cartoon avatars with shuffle; admin remove-tester and staff-account deletion.

### Money visibility (v1.13.0 – v1.19.8)
- **v1.13.0 Clearer Names, Simpler Setup** — one vocabulary for money and rules.
- **v1.13.1 Hide Amounts Anywhere** — header toggle hides every money amount.
- **v1.14.0 Settled vs Today** — payouts split into settled (locked days) vs today, so figures stop moving backwards; hide-money becomes an admin-only company setting (v1.14.1).
- **v1.15.0 Final Payouts Revealed + Sheets That Stay Fresh** — settled/final amounts shown even while hidden; auto-sync Google Sheets.
- **v1.16.0 Files With Assigned Tasks** — attach files (test data/instructions) to assigned cases through company Drive upload, shared read-only to the tester and for anyone-with-link.
- **v1.16.1 Hidden Money Now Reaches Every Tester** — hide-money persists on the primary admin record and is computed server-side for all company members; testers inherit it and cannot change it.
- **v1.17.0 Payout So Far Is Now A Range** — range display for testers (settled final amount + today's range).
- **v1.17.1 Assignments Up Front For Testers** — assigned cases shown directly under the hero so testers never miss them.
- **v1.18.0 One Sheet For The Whole Company** — single company spreadsheet (`TestPool - All Campaigns`) with per-campaign prefixed tabs and one sync path (`ensureCompanySheet`); auto-relink when Drive can't open it (v1.17.2/1.18.1 era).
- **v1.19.0 Money Not Decided Yet** — a points-only provision: while undecided, **all payout checks are paused**, no amount leaks anywhere, points become the headline/rules objective (v1.19.1–1.19.3), settled/final amounts only show once money is decided.
- **v1.19.4–1.19.8 Assignment attachments hardened** — testers see new assignments live without reload; attachments persist on upload/removal immediately (no silent vanishing), survive Sheet sync, and removal moves files to Drive trash.

### Evidence, responses & notifications (v1.20.0 – v1.26.3)
- **v1.20.0 Attachments In Info For Testers** — same attachment flow in the tester Info section as in assignments.
- **v1.21.0 Multiple Evidence, Screen Capture & Recording** — multiple evidence files per log (cannot be replaced after submit); one-shot screen capture; recording with microphone when allowed; MIME types normalized and validated server-side; browser detection.
- **v1.21.1 Refresh Keeps Your Log Draft** — in-progress log forms persist across refresh/navigation and clear only on successful submit.
- **v1.21.2 Recordings Upload On Stop** — recording uploads reliably trigger.
- **v1.22.0 Admin Responses On Submissions** — admin response/comment per submission, shown prominently to testers (v1.22.1), with Original/Duplicate and review tags.
- **v1.23.0 Pagination Across Long Lists** — load-more/pagination everywhere lists can grow.
- **v1.24.0 PDF Reports Per Tester And For All** — designed PDF exports: boxed tables, per-tester pages, contents/bookmarks, charts while money is undecided.
- **v1.25.0 Notifications Without External Tools** — in-app bell + browser notifications, no email/push service required.
- **v1.26.0 Closed-Tab Push + Designed PDF Reports** — self-hosted VAPID Web Push (works with the tab closed; VAPID env vars optional, ephemeral keys otherwise), per-submission PDF export. Fixes v1.26.1–1.26.3: web-push loaded via `createRequire`/dynamic import so the API boots on Vercel and is traced into the bundle.

### Feedback channel & navigation (v1.27.0 – v1.29.7)
- **v1.27.0 Rewrite Your Submissions (Evidence Locked)** — testers could rewrite log text after submit; evidence stayed locked. **Removed in v1.28.0** in favour of tester replies to admin responses.
- **v1.28.0 Reply To Admin, Edit Removed, My Page Nav Fixed** — testers reply to admin responses; replies re-open “sent back” logs into the review queue; My Page navigation everywhere.
- **v1.29.x Navigation rebuilt repeatedly** — consistent minimal nav (v1.29.0), desktop nav bars restored (v1.29.1), “Open my workspace” from My Page (v1.29.2), consistent desktop nav with campaign switcher dropdown (v1.29.3), studio bar cleanup (v1.29.4), top bar summarized into avatar dropdown with visible sign-out (v1.29.5), global vs campaign nav sides separated (v1.29.6), rules carousel shows one compact card (v1.29.7). Boxed PDF reports landed with v1.29.0.

### Review, QAT, imports & archive (v1.30.0 – v1.34.0)
- **v1.30.0 New website, faster loading, WhatsApp follow-up** — marketing site, lazy page chunks (each page its own file), WhatsApp invite sharing.
- **v1.31.0 Log review, QAT sheet, document import, archive** — the big one:
  - **Log review:** approve / reject / sent-back; only approved logs count for points, days and payouts.
  - **QAT sheet:** daily tracking computed from assignments + approved logs (QAT Count, Brought Forward, Additions, Available, Done, Carried Forward, Pass/Fail, Remark, Pts, % Completion, CSV). Testers see their own row.
  - **Document import:** upload test-case documents (table) and assign per tester.
  - **Archive & retention:** campaigns archive after end (read-only) and can auto-delete later.
- **v1.32.0 Filter your test cases** — search + structured filters (result, severity, priority, review, tester, module).
- **v1.32.2 QAT additions are real cases now** — manual “+ cases” entries frozen as legacy data (historical sheets unchanged; no new manual additions).
- **v1.33.0 Activity By Day, QAT Status, Strict AI Import, Campaign Bundle** — live activity grouped by date; QAT status overview (Complete/On track/Behind vs campaign pace); strict AI JSON import (v1/v2) with document-quote checking; campaign bundle export.
- **v1.33.1 Switch Between TestPool And Workpool** — product switcher in the account menu.
- **v1.33.2 Google Sheets Stay Connected** — Sheet sync reliability fixes.
- **v1.34.0 Cases You Can Trace Back To The Document** — imports carry source document, SHA-256 fingerprint, verified/unverified marking; same-document re-imports update in place; testers can “link my earlier log” to an assigned case (admin approves the link; case counts on that log's day); imported own cases numbered `OWN-001…`.

### Offline, logging fixes & auto-approve (v1.35.0 – v1.36.6)
- **v1.35.0 Works Offline** — precached app files, cached API reads, offline sign-in from last profile, IndexedDB outbox with `clientRef` dedupe, evidence queueing, offline bar, installable manifests/icons (both products).
- **v1.35.1 Live Activity By Date** — activity feed grouped by day with what was added.
- **v1.35.2 “Logged Today” Means Submitted** — pending/changes submissions count as logged today; rejected do not. Points/streaks remain approved-only (this fixed “haven't logged today” false positives).
- **v1.35.3 Assigned Cases Fill The Log Form** — “Log this” prefills and locks the case's own fields.
- **v1.36.0 Auto-Approve Imported Cases** — admin campaign switch: logs of imported cases count immediately; own cases still await review when off; admin can still reject later.
- **v1.36.1 Clearer Own Cases** — own-case affordances on the log form clarified.
- **v1.36.2 Your Logs Show Up Straight Away** — testers see every log they sent, not only approved ones.
- **v1.36.3 / v1.36.4 Shorter Assignment Lists** — assigned-case lists paginated (10 per page) in both tester card and admin editor.
- **v1.36.5 Same ID, Different Test** — import identity is document case ID + normalized title: exact duplicates skip, same ID + different title imports under a document-qualified ID (`sourceCaseId` preserved).
- **v1.36.6 For AI Imports, Choose Google Gemini** — AI import guidance recommends Gemini.

### Toasts, themes, pending points & storage (v1.37.0 – v1.39.1)
- **v1.37.0 Pending Points, Beside Approved Points** — pending XP (`potentialPoints` snapshot at submit/edit; pending counts toward “logged today” but never approved totals/streaks/payouts until approval) surfaced in heroes and lists.
- **v1.38.0 Toasts, Colour Themes, Tidier Sections** — success toasts (spring/card styling, mounted once at app root); Ocean/Violet/Rose accent themes alongside Classic Emerald (brand surfaces only; amber/rose keep warning/error meanings); admin/tester sections folded into dropdowns without removing functionality; QAT CSV aligned with screen (Logged/Waiting columns).
- **v1.38.1 Imports Hardened** — malformed assignment entries no longer crash imports; qualified IDs survive edits; storage-limit refusals are clear (“~1 MB” compressed measure).
- **v1.39.0 Simpler QAT Sheet, Selections Survive Reloads** — day-at-a-glance bar (Done/Waiting/Still to do); URL query state persists section/filters/page, QAT day, tester submission filters and My Page history across reloads.
- **v1.39.1 Campaign Storage Compressed** — Firestore records stored gzip+base64 (`gz1:`); a 923,151-byte JSON campaign became 14,256 stored bytes and round-tripped intact. Legacy plain JSON remains readable. (Tester cap stays 5–15; a 15→30 edit was reverted — “size” meant the storage-limit message.)

### QAT presentation rounds (v1.40.0 – v1.41.0)
- **v1.40.0 One QAT Sheet Language Everywhere** — identical columns/names/order on admin sheet, CSV, tester view and Google Sheet tab; Complete/On-track/Behind chips per tester.
- **v1.41.0 A Shorter QAT Sheet** — on-screen sheet shortened to 9 essentials (Tester · Available · Done · Waiting · Carried Forward · Pass/Fail · Remark · Pts · % Complete) with subtext breakdowns; full detail retained in CSV/Sheet exports. (User feedback: ledger words like Brought/Carried made it feel like accounting.)

### Confirmation, bulk delete, Drive trash & stale-chunk repair (v1.42.0 – v1.42.5)
- **v1.42.0 Confirm Assigned Cases, Delete in Bulk, Drive Trash Everywhere**
  - Tester case confirmation (`POST /api/campaign/:id/case-confirm`, `confirmedAt` on tasks, implicit confirmation when logging an assigned case, preserved on assignment saves) — pulls from existing assignments, no re-import.
  - Per-submission status on assigned cases (Approved / Waiting / Sent back / Not approved) from linked logs.
  - Bulk delete: multi-select logs (page select-all), confirmation modal with evidence counts, server `delete_logs` (dedupe, cap 200, unlink tasks). Deletions move Drive files to **trash** (restorable 30 days) — single/bulk log delete, tester removal, staff-account deletion, assignment-file removal — with `evidenceNotTrashed` reporting.
  - Stale-chunk self-repair: lazy-import failure → unregister SW, clear caches, reload (throttled 1/min, marker cleared on success); service worker never caches `text/html` as assets; build version stamped into `sw.js` each deploy; missing `/assets/*` returns 404 (server fallback + Vercel rewrite to the API 404). Root cause of “MIME type text/html” Workpool failures after deploys.
- **v1.42.1 QAT Percentages Checked & Corrected** — full audit of approvals/percentages; pre-assignment logs count from their assignment day (`effectiveDoneDate`).
- **v1.42.2 QAT “Done today” Counts Normal-Form Logs Too** — document-ID/exact-title auto-matching (`matchAssignedTask`, document ID disambiguates shared titles; title claims only a single unclaimed task) in QAT *and* server-side auto-linking at submit (works on existing data). Column renamed “Done today”; unmatched approved logs explain themselves (“+N own”).
- **v1.42.3 Done So Far, Per Tester** — per-tester approved done-so-far (“12 / 40”) printed under % Complete.
- **v1.42.4 Testers See Their Done So Far Too** — per-tester “Done so far” tile on My QAT sheet (own numbers only).
- **v1.42.5 “Log this” Confirms Receipt on the Click** — opening an assigned case confirms it immediately (best-effort, never blocks the form).

### One lifecycle + four metrics (v1.43.0)
- **v1.43.0 One Lifecycle, Four QAT Numbers**
  - **QA log lifecycle simplified:** Logged → In review → Finalized, “Fix needed” loops back (`logStage()` normalizes stored values; `approved`=Finalized, `pending`=In review, `changes`/`rejected`=Fix needed). Points/QAT count only at Finalized. Admin actions now Finalize / Send back (Reject folded into Send-back-for-fix); filters collapsed to In review / Finalized / Fix needed / All (legacy URL values still read).
  - **QAT four metrics:** Total cases · Done so far · Done today · What left (`leftToDo`), on admin sheet, tester sheet and overview. Done/Pts now attribute to the **finalize day** (`logCountDay` from `reviewedAt`, falling back to execution date) so approving today shows today and existing approved logs/points pull through instead of reading zero.
  - **“Confirm I’ve got it” removed** — “Log this” is the receipt.
  - **Light/dark compliance:** palette-mirror dark mode verified; the one hard-coded hex surface found (Workpool sticky tab bar) switched to a palette surface.

---

## 2. Workpool — release-by-release

### Launch & identity (v0.1.0 – v1.2.3)
- **v0.1.0 Engine** — core board/points engine.
- **v1.0.0 Workpool launches** — daily task boards with points and leaderboards inside TestPool.
- **v1.1.0 Workpool on the company home** — entry from the company page.
- **v1.2.0 Its Own Site, Sign-In And Story** — standalone landing page + sign-in, removed from campaign homes.
- **v1.2.1 Smaller Display Pictures**, **v1.2.2 Landing First, Then Sign-In**, **v1.2.3 Whole Screenshots, Smaller** — polish to the standalone experience; legacy paths (`/teamwork`, `/work`, `/w/<code>`) redirect to canonical `/workpool…` routes (client-, server- and Vercel-side). Signed-in users land on boards; signed-out visitors go landing → sign-in → intended board.

### Rename & standalone product (v1.3.0 – v1.5.0)
- **v1.3.0 Earn points for work done: Workpool’s own name, links and look** — “Team Work” renamed **Workpool** with its own logo/loader; departments, quantity/bulk tasks, optional file evidence, WhatsApp invite sharing, OG previews. Canonical routes: `/workpool`, `/workpool/signin`, `/workpool/boards`, `/workpool/boards/<id>`, `/workpool/join/<code>`.
- **v1.4.0 Workpool’s own home, profile and guide** — product switching between QA and Workpool; staff management.
- **v1.5.0 Task links, Workpool’s own Drive folder and Google Sheet** — deep links to a task or a log to review; Workpool Drive folder; Workpool's own Google Sheet (`Workpool - All Boards`); persistent Drive connection status.

### Offline, pending points & loaders (v1.6.0 – v1.8.0)
- **v1.6.0 Works offline** — same offline system as QA (precache, cached reads, outbox, manifests).
- **v1.6.1 A Livelier Pool** — loader with rolling water and colliding ripples.
- **v1.7.0 Pending Points, Beside Approved Points** — `potentialPoints` snapshot at submit/edit (admin-adjusted approval figure wins); pending shown in heroes/board cards/leaderboard.
- **v1.8.0 Toasts, Colour Themes, Pending Points Up Front** — success toasts, accent themes, pending points prominent in the big-points hero.

### Entry-point & loading fixes (v1.8.1 – v1.8.3)
- **v1.8.1 Workpool Link Opens Your Boards** — top-nav link goes straight to boards when signed in.
- **v1.8.2 Workpool Opens Without the Wait** — hover/focus preloads the boards chunk.
- **v1.8.3 Deleted Logs Clean Up Drive, Pages Load Reliably** — item deletion trashes evidence files via the injected `trashFiles` dependency; stale-chunk recovery (above) fixes “pages failing to load” after deploys.

### One lifecycle with time counts (v1.9.0)
- **v1.9.0 Logged → Ongoing → In review → Finalized, With Time Counts**
  - Stored statuses map onto one lifecycle (`workStageOf`): pending=In review, approved=Finalized, changes/rejected=Ongoing (fixable loop — send-back replaces the old reject dead-end). Points/stats count only at Finalized; In review shows as pending points; Logged/Ongoing counts as an active day (rejected logs now also count as activity days, fixing streak/day undercounts).
  - **Time counts:** `loggedAt` / `ongoingAt` / `submittedAt` / `finalizedAt` stamped on create (Logged + submitted), edit (re-submitted), and review (finalized/sent-back). UI shows a stage tracker with elapsed time per step (“Logged 2h ago · In review 1d 3h”); reviewers see waiting time. Helpers: `stageStartedAt`, `formatElapsed`.
  - Review actions simplified to **Finalize / Send back** (server accepts `approve`/`reject`/`changes` as aliases for older clients).
  - Labels aligned everywhere (pills, Sheet tabs, board/leaderboard/home copy); dark-mode hex tab-bar surface fixed.

---

## 3. Cross-cutting infrastructure & decisions

| Area | Decision / implementation |
|---|---|
| Money display | Hide-money is admin-only, company-scoped, persisted on the primary admin, computed server-side; testers inherit. While hidden only settled/final amounts show; points always visible. “Money not decided yet” = points-only, all payout checks paused, zero leaks. `formatCurrency` masks globally; `formatCurrencyFinal` reserved for settled/final. |
| Sheets | One company spreadsheet (`TestPool - All Campaigns`), per-campaign prefixed tabs, single sync path (`ensureCompanySheet`), dirty tracking. Workpool has its own Sheet. |
| Evidence | Multiple files per log; evidence locked after submit (edit was added v1.27.0, removed v1.28.0; replies are the feedback channel). Uploads go through company Drive, shared read-only to tester + anyone-with-link; assignment files persist on upload/removal. |
| Drafts | Log-form drafts persist across refresh/navigation; clear only on successful submit. |
| PDFs | Per-tester, all-submissions and per-submission exports; boxed design, contents/bookmarks, evidence links, new page per tester. |
| Notifications | In-app bell + browser notifications + closed-tab Web Push (self-hosted VAPID; env vars optional). |
| Offline | Precached app, cached API reads, offline sign-in from last profile, IndexedDB outbox with `clientRef` dedupe, evidence queueing, installable manifests/icons. |
| Lists | Pagination/load-more on long lists (logs 25/page, assignments 10/page). |
| Deletions | Drive files go to **trash** (restorable 30 days), never hard-deleted; failures reported (`evidenceNotTrashed`). Bulk delete supported for QA logs. |
| Imports | Identity = document case ID + normalized title; exact dups skip; same ID/different title → document-qualified ID; same-document corrections update in place; SHA-256 traceability; document-quote checking; Gemini recommended for AI. |
| QAT | One calculation (`qatRowsForDay`) shared by screen, tester view, CSV and Sheet. Screen simplification keeps full detail in exports. Manual “+ cases” frozen as legacy. |
| Storage | Firestore records gzip+base64 (`gz1:`) since v1.39.1; 1,000,000-byte compressed save guard; tester cap 5–15 unchanged. Local dev uses gitignored `.testpool-data.json`. |
| Confirmations | Case receipt: “Log this” click confirms; submitting confirms; separate button removed in v1.43.0. |
| URL state | Selections/filters/tabs/days persist in the URL query (`urlState.ts`) — reload-consistent. |
| Themes | Accent themes (Classic/Ocean/Violet/Rose/Christmas) recolor brand surfaces only; amber/rose keep warning/error meanings. Dark mode = palette mirroring under `html.dark` (light default). |
| Stale chunks | After deploys, old tabs request deleted hashed chunks. Fixes: lazy-load failure → clear SW+caches → reload (throttled); SW never caches HTML as assets; `sw.js` version-stamped per build; missing assets 404. |
| Lifecycles | QA: Logged → In review → Finalized (+Fix needed loop). Workpool: Logged → Ongoing → In review → Finalized. Old stored values map read-only; no migration required. Points count only at Finalized in both. |

## 4. Verification habits used throughout
- `npm run lint` (tsc) and full `npm run build` per release.
- Live local API tests (minted `tp1.` HMAC tokens against the fixture campaign `camp-storetest1`): import identity, confirm/idempotence, bulk delete/unlink, auto-link by document ID and title, Workpool log→review flows. Local test data always backed up and restored.
- QAT math suites: multi-day flows, pending→approved transitions, duplicates, pre-assignment flooring, finalize-day attribution.
- Production smoke checks on testpool-xi.vercel.app after deploys (missing-chunk 404, real assets, SPA routes, stamped `sw.js`).

## 5. Open threads left deliberately out
- **Gap-register workflow (Mr.Ola, 17–18 Dec):** bulk “unapprove all except listed QAT IDs”, mark listed as Fixed–Awaiting Retesting, filter for failed issues not in the register. **Not built** — by explicit user decision the platform should stay simple (“if we add this feature then the platform becomes boring”): the register stays a spreadsheet matched by QAT ID search; approval/correction tracking reuses the single lifecycle (Fix needed ≈ correction in progress, sent-back note ≈ requires retesting, Finalized ≈ corrected & finalised). Revisit only if dedicated use-case tracking is wanted.
- **Points values (Minor 1 / “Medium” 2 / Major 3 / Critical 4 / Improvement 1 / None 0):** achievable today from **Settings → Payout Planner** (all full *and* duplicate values editable, no code). A “Medium” severity tier was proposed but not adopted (Medium exists as Priority); admin-editable from Settings is the agreed path.
- **VAPID keys:** without `VAPID_PUBLIC_KEY/PRIVATE_KEY/SUBJECT` in production env, push uses ephemeral keys (subscriptions unstable, nothing crashes).

---
*Generated from git history (128 commits) and `src/lib/changelog.ts` (112 release entries) on 18 Dec 2026. Product notes for end users live in-app on the Guide page.*
