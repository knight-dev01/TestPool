/**
 * Release notes, shown on the Guide page only (loaded with that page, not on
 * every screen). QA Testing and Workpool each keep their own history.
 */
export interface PlatformReleaseNote {
  version: string;
  title: string;
  highlights: string[];
}

export const PLATFORM_CHANGELOG: PlatformReleaseNote[] = [
  {
    version: 'v1.57.0',
    title: 'AI Titles Checked Against the Document',
    highlights: [
      'When you check AI-pasted cases against the document, every title is checked too. If the document has a title column (Test Title, Scenario…), a title the AI changed is shown next to the document’s, and one tap uses the document’s titles; the import waits until you choose. Without a title column, titles whose words aren’t in that case’s part of the document are listed for you to look at.',
      'Quotes copied from a table with “|” between the cells (e.g. “SD1 | Open the Inventory menu.”) are now found in Word and Excel documents.',
      'The AI instruction now asks the AI to copy a case’s title exactly when the document gives one.',
    ],
  },
  {
    version: 'v1.56.0',
    title: 'Celebrations and Fixed Finds',
    highlights: [
      'Testers see what went well since their last visit when they open a campaign: logs approved (with the points they added), a new badge, a new tier, moving up the leaderboard, and streak milestones (3, 5, 7, 10 days and on). The big moments come with a celebration. Only approved work counts, so it never rewards sending more logs.',
      'When an issue a tester found is set to “Corrected and finalised”, that tester gets a notification on their phone (“The issue you found was fixed”) and it shows in their celebration. Their dashboard counts how many of their finds have been fixed.',
    ],
  },
  {
    version: 'v1.55.0',
    title: 'Fill the Gap Register Yourself',
    highlights: [
      'Mark corrected from a list now also puts the matched logs in the gap register, named after the uploaded file (e.g. “Gap register-1”), each with the line of the document that names it and its phase when the line gives one. Logs already marked corrected are added too, so uploading the same document again brings earlier ones into the register.',
      'Select logs on the logs page and choose “Gap register…” to put them in the register (with a register name, row and phase) or take them out, without asking Poolie.',
    ],
  },
  {
    version: 'v1.54.0',
    title: 'Mark Gap Register Items Corrected',
    highlights: [
      "Mark corrected from a list: paste the corrected items, or upload the gap register document (.docx, .xlsx or .txt). Each Test Case# or register code (e.g. SD3, B3) is matched to its logs; check the list, then mark them “Corrected and finalised” in one go. Codes that match nothing are listed so nothing is missed.",
      "The logs page shows the gap register at a glance: how many issues are corrected and how many are not yet (fixed and awaiting retest, in progress, not started); tap a number to see those logs. Corrected entries show a green “✓ Gap register · corrected” badge, and the gap register filter has “corrected” and “not yet corrected”.",
      "Poolie fits your AI provider’s size limits: when a free plan allows only a few thousand tokens a minute (Groq’s 8,000 for gpt-oss-120b, for one), Poolie trims what it sends and tries again instead of failing, and waits a few seconds when the provider asks it to.",
    ],
  },
  {
    version: 'v1.53.1',
    title: 'Logs Fit the Screen',
    highlights: [
      'The logs table no longer scrolls sideways: tester and test day now sit above each test case, severity and duplicate share one column, and the action buttons wrap. On phones each log shows as a card.',
    ],
  },
  {
    version: 'v1.53.0',
    title: 'Review Filters for Logs',
    highlights: [
      'Logs now filter by where they stand after review: Not yet reviewed, Reviewed – Pass, Reviewed – Fail, Reviewed – Failed & corrected, Reviewed – Failed & not yet corrected, and All, each with its count. Logs sent back to the tester have their own filter when there are any.',
      '“Corrected” means the fix status is “Corrected and finalised”; a failed issue that is fixed but still waiting for retesting counts as not yet corrected.',
      'Testers get the same review filters on their own submitted test cases.',
    ],
  },
  {
    version: 'v1.52.0',
    title: 'Poolie Picks a Model for You',
    highlights: [
      'AI_MODEL is now optional. Leave it empty and Poolie picks a quick model that can look things up from your provider’s list (shown as “Automatic” in the Model menu); you can still switch, and setting AI_MODEL always wins.',
    ],
  },
  {
    version: 'v1.51.1',
    title: 'Poolie: Clearer API Key Problems',
    highlights: [
      'When your AI provider refuses the API key, Poolie now says why in plain words: for example, a key from one provider used with another provider’s address, with the start and end of the key in use so you can check it.',
      'AI settings pasted with quotes, spaces, line breaks or a “Bearer ” in front now work as they should.',
    ],
  },
  {
    version: 'v1.51.0',
    title: 'Poolie: Test Speed, Fewer Time-outs, a Living Puddle',
    highlights: [
      '“Test speed” in Poolie’s Model menu times the chosen model with a tiny question, so you can pick a fast one.',
      'Fewer time-outs: Qwen 3 and Nemotron models are asked not to think at length before answering. When a model is too slow, Poolie names it and says what to do.',
      'Poolie’s puddle has no outline now; its edge slowly changes shape and the water ripples.',
    ],
  },
  {
    version: 'v1.50.0',
    title: 'Poolie: Instant Answers and Faster Replies',
    highlights: [
      'Poolie has its own mark: a small puddle whose water ripples, faster while Poolie works (still if your device asks for reduced motion).',
      'Instant answers (marked with a drop), in well under a second and with no AI: the campaign overview, failed issues not in the gap register, and issues fixed and waiting for retesting. Paste a list such as the gap register and tap “Match IDs instantly” to see which QAT IDs match, which aren’t found, and which have more than one log.',
      'AI answers are faster: the campaign overview is sent up front, so many questions need one AI request instead of two, and lookups send the AI less to read.',
      'While Poolie works it counts the seconds, and each answer shows how long it took and how many AI requests it used. Models that think at length first are marked “slow” in the Model menu.',
    ],
  },
  {
    version: 'v1.49.0',
    title: 'Poolie: Clear Purpose, Pick the AI Model, Request Limits',
    highlights: [
      'Poolie now says plainly what it is for: an overview of the campaign in plain words, finding and matching logs (such as the gap register), and suggesting changes you confirm. It shows on a new chat and from the ⓘ button, with what it can’t do.',
      'Poolie’s panel now loads your AI provider’s chat models, so admins can switch model at any time (the AI_MODEL setting stays the default, and the choice is remembered in the browser). Models marked “tools” can look things up; pick one of those.',
      'Requests to the AI provider are capped at 40 a minute for the whole site (AI_REQUESTS_PER_MINUTE), counted across every server copy, and at 6 per question (AI_MAX_CALLS_PER_QUESTION). At the limit Poolie waits a few seconds or tells you when to ask again, and changes it had already prepared stay ready to confirm.',
    ],
  },
  {
    version: 'v1.48.0',
    title: 'Poolie, Fix Tracking and the Gap Register',
    highlights: [
      'Poolie, the admin assistant: ask about the campaign in plain words, or paste a list such as a gap register to match it to QAT IDs. Poolie can suggest any change, but each one is listed log by log and only happens when you tap Confirm. It runs on your own AI provider (any OpenAI-compatible API) and is for campaign admins only.',
      'Fix status for failed issues: Correction in progress, Fixed – requires retesting, and Corrected and finalised. Logs can also be marked as in the gap register, with their row and phase.',
      'New filters on Test Cases & Points: fix status, “In the gap register” and “Failed, not in the gap register”.',
      'Select logs to approve them, remove their approval (back to In review, without asking the tester to change anything), or set their fix status. Bulk delete was removed; logs can still be deleted one at a time.',
      'Every log keeps a History of reviews, fix status, gap register, severity, duplicate and response changes, with who made them and when. The Google Sheet’s Logs tab shows Fix Status and Gap Register.',
    ],
  },
  {
    version: 'v1.47.0',
    title: 'AI Import Reads Rough Documents and Shows What It Missed; Done So Far Counts Every Case',
    highlights: [
      'The AI instruction now works with any document, even rough: test scripts, checklists, bullet points, notes and acceptance criteria. Each check becomes a case, and the AI fills in its summary, pre-condition, test data, steps, expected result, post-condition and dependencies from what the document says, without inventing anything. The quote must still be copied exactly, so made-up cases are still refused.',
      'Imported cases keep those details: testers see them under Steps & expected result, and the log form fills in the pre-condition, test data, post-condition and dependencies (still editable). Word, Excel and CSV tables can map those columns too.',
      'Catching missed cases: when you check the JSON against the document, any case ID in the document that the JSON leaves out is listed and blocks the import (unless you tick that they aren’t test cases), and checks that no case covers are listed for you to look at.',
      'Long documents: over 100 cases, the AI answers in parts. Paste every part one after another; TestPool joins them and refuses a missing, repeated or cut-off part.',

      'On the QAT sheet, Done so far now counts every case done — cases from the test list plus testers’ own cases — so Pass + Fail + Improvement add up to it exactly. The new Assigned done column shows only cases from the test list (imported or assigned); it drives What left and % Complete. Own cases sits beside it.',
      'The same split is in the QAT status card, testers’ own QAT view, the CSV and the Google Sheet (Done So Far and Assigned Done So Far).',
    ],
  },
  {
    version: 'v1.46.2',
    title: 'QAT Sheet Shows Where Everyone Stands, Not Just Today',
    highlights: [
      'The QAT sheet now shows running totals up to the chosen day — Done so far, Pass / Fail / Improvement, Own cases and Pts so far — with what that day added underneath (“+3 today”). A new day no longer resets the sheet to zeros, and picking an earlier day shows where everyone stood then.',
      'New Waiting column: assigned cases logged but not finalized yet, so it’s clear why Done so far is lower than what testers sent. Only finalized logs count as done unless “Done counts when logged” is on.',
      'Testers’ own QAT view, the CSV and the Google Sheet’s QAT tab gain the same totals so far (Done, Pass, Fail, Improvement, Own Cases and Pts So Far) next to each day’s numbers.',
    ],
  },
  {
    version: 'v1.46.1',
    title: 'The Server Uses the Team’s Day',
    highlights: [
      'The server now counts days in the team’s time zone (West Africa by default) instead of UTC. Between midnight and 1 am a log for the new day is no longer refused as “a future date”, and imports, archive dates, settled days and Workpool days all use the same day as your screen. Hosts elsewhere can set TESTPOOL_TIME_ZONE.',
    ],
  },
  {
    version: 'v1.46.0',
    title: 'One QAT Ledger: Every Number Matches, Pass / Fail / Improvement Per Case',
    highlights: [
      'Every QAT number now comes from one ledger per tester: the QAT sheet, testers’ own QAT view, the Assigned card, the admin’s per-tester badges and the Google Sheet’s QAT, Test cases and Logs tabs. They can no longer disagree.',
      'Pass, Fail and Improvement are counted per case: each case in QAT Done or Own Cases falls in one column, by the result of the log that counted it (a Fail with severity Improvement is an Improvement). They add up to QAT Done + Own Cases every day. Extra bugs on the same case still earn points.',
      'The Logs tab shows each log’s QAT Day and what it counts in QAT as (QAT Done, Own case, Repeat, Waiting, Sent back, Rejected), so each day’s Logged, Done, Own Cases and Pts can be traced row by row. The Test cases tab gains a Result column.',
      'Edge cases fixed: work dated before the campaign start (early testing) now counts on day one instead of vanishing; cases assigned after the campaign end count on the last day; own cases logged after the end sit on the same day in every column; own cases without a title are no longer merged; the Google Sheet no longer misses the newest day just after midnight.',
      'Test Priority is removed: from the log form, filters, imports (a “priority” key in AI JSON is ignored), sheets, CSV and PDFs. Severity and points are unchanged.',
    ],
  },
  {
    version: 'v1.45.3',
    title: 'Sent-Back Logs No Longer Count as Done',
    highlights: [
      'With “Done counts when logged” or “Points count when submitted” on, a log sent back for a fix now drops out of QAT Done, Pass/Fail, % Completion and provisional points until the tester replies and it’s back in review. Before, only rejected logs dropped out. The Google Sheet’s Test cases tab shows these cases as “Sent back”. Campaigns with both settings off are unchanged.',
    ],
  },
  {
    version: 'v1.45.2',
    title: 'QAT Counting Is Now a Setting: Done and Points at Submission',
    highlights: [
      'Two new campaign settings (both off by default, so existing campaigns keep the old approved-only numbers until an admin changes them): “Done counts when logged” — QAT Done, Pass/Fail, % Completion and Carried Forward count a case as soon as it’s logged, not only once approved; and “Points count when submitted” — QAT Pts Earned counts a log’s points at submission (provisional, not final). Approval stays separate either way: it makes points final in standings and payouts, which are always approved-only.',
      'Applied in every view: the admin QAT sheet, testers’ own QAT sheets, the Google Sheet (QAT, Test cases and Rules tabs now record the basis), CSV and campaign-bundle exports, the Assigned-to-you card and admin per-tester badges. Standings surfaces (leaderboard, payouts, PDFs) now label their case counts “approved” so final numbers can’t be mistaken for submitted ones.',
    ],
  },
  {
    version: 'v1.45.1',
    title: 'QAT Sheet and Logs Sheet Now Reconcile',
    highlights: [
      'One QAT day for every column: Logged and Waiting now sit on the same day as QAT Done/Pts (work logged before its case was assigned counts on the assignment day), so a day’s row lines up instead of Done appearing on a day with Logged 0.',
      'The Google Sheet’s Test cases tab uses the same case lookup as the QAT sheet (saved log links included) and shows the QAT Done day — it no longer calls a case “To do” that QAT counts as done. The Logs tab gains a Review Status column (Finalized / In review / Fix needed), so pending logs’ provisional points are visibly not yet earned.',
      'By design Logged can still exceed QAT Done: Done counts approved assigned cases once, while Logged counts every log sent (own cases, repeats and sent-back logs included; pending own-case logs appear in Logged until approved, then under Own Cases).',
    ],
  },
  {
    version: 'v1.45.0',
    title: 'Evidence for Pass Cases Is Now Optional (Admin Choice)',
    highlights: [
      'New campaign setting “Require evidence for Pass cases” (Settings, on by default — nothing changes until an admin turns it off). When off, testers can submit a Pass with no Drive file/link and no “what the evidence shows” note; Fail/Bug logs still always need evidence. The log form labels evidence “optional for Pass” only for those campaigns and only while Pass is selected.',
      'Enforced on the server too, so offline-queued Pass logs obey the setting in force when they’re sent. A pasted link, when one is given, must still be a valid Google Drive link.',
    ],
  },
  {
    version: 'v1.44.1',
    title: 'Live Numbers Everywhere',
    highlights: [
      'Every page with numbers now stays live: the admin page (QAT sheet, review queue), home, log form, campaign page, leaderboard and Workpool boards re-read the latest data every 30 seconds while open, and straight away when you come back to the tab. Drafts, filters and choices you’re making are kept.',
      'The tester’s “Assigned to you” card and the admin’s per-tester badge now use the exact same lookup as the QAT sheet, so “done” means the same thing everywhere (finalized, as QAT Done so far).',
    ],
  },
  {
    version: 'v1.44.0',
    title: 'Simpler, Exact QAT Numbers',
    highlights: [
      'A finished case now counts on the day the tester did the work: Done, Pass/Fail, Pts and Logged all sit on that day. Approving later fills in that day instead of moving the work. Work done before a case was assigned counts on the assignment day.',
      'No more guessing from partial titles: a log counts for a case only if it came from “Log this”, its case ID matches, or its title matches exactly one case. This stops unrelated logs (e.g. “Login page typo”) marking a case done.',
      'New “Match older logs” on the QAT sheet: older logs (finalized or in review) not tied to a case are listed with the case each most likely covers. Link them in one go and the sheet updates; the link is saved, so every view counts it the same way.',
    ],
  },
  {
    version: 'v1.43.6',
    title: 'Themed Points Card Shows Again',
    highlights: [
      'Fixed: with the Ocean, Violet or Rose theme, the points card testers see first (and the “Added” screen after logging) lost its background, leaving white text on a blank card, in light and dark mode. It now takes the theme’s colours.',
      'Pale gradient panels (the rules slides) also follow the chosen theme.',
    ],
  },
  {
    version: 'v1.43.5',
    title: 'Same ID, Different Test',
    highlights: [
      'Imports now tell apart cases that share an ID and even a title but sit under different modules (for example Login under Web and under Mobile). Both import; the second gets a document-qualified ID and keeps its original ID alongside.',
      'Re-importing the same document with a corrected title now renames the right case, even when several cases share that ID.',
      'The AI instruction asks for each repeated ID’s module, and the import preview badges follow the same rule.',
    ],
  },
  {
    version: 'v1.43.4',
    title: 'Added Is Not Done: Pending Points Show Beside Totals',
    highlights: [
      'Totals only ever count finalized work — points still in review never joined them — but that was silent, so a tester’s total could look like it “dropped” (e.g. 210 → 50) when the missing points were still waiting. The leaderboard and the admin roster now show “+N in review” right beside the finalized total, so the full picture is always visible; nothing was lost or capped.',
      'Language now matches the lifecycle everywhere: a submitted log is Added/In review, not Done or “Points earned” (the log-form success screen says “Added — in review · Counted once finalized”), the Assigned card reads “N added · M finalized”, and filters use Finalized / In review / Fix needed. Two cases sharing a title no longer lose their Done count, and a tester’s QAT sheet now shows even when they have only their own cases.',
    ],
  },
  {
    version: 'v1.43.3',
    title: 'Tester’s Assigned Cases Reflect the Same Record',
    highlights: [
      'The tester’s “Assigned to you” card now counts a case as done the same way QAT does — by linked log or matched document ID/title — so work logged before QAT assignments shows as done there too, with its submission status, instead of still asking to be logged. My QAT sheet, earnings points and submission counts already read the same finalized records.',
    ],
  },
  {
    version: 'v1.43.2',
    title: 'QAT Now Captures Work Logged Before the QAT Sheet',
    highlights: [
      'Work testers logged before QAT assignments existed now counts: older logs with missing review status are treated as finalized (as before), lightly edited titles (“Case A - retry”) match their assigned case when only one case fits, and approvals recorded after the campaign ended count on the final day instead of vanishing past the sheet. Done so far, Done today, Pts and % Complete now include that earlier work — still from the same existing records, nothing to re-enter.',
    ],
  },
  {
    version: 'v1.43.1',
    title: 'Themes Fixed in Dark Mode, Tester QAT Reads the Same Record',
    highlights: [
      'Ocean, Violet and Rose now work properly in dark mode too: their accent colours mirror to dark surfaces instead of painting pale light-mode blocks, and the remaining brand shades (rings, hovers, fills) follow the theme in both modes. Light mode is unchanged.',
      'A tester’s own QAT now computes from the same record as the admin’s: the privacy redaction that strips other people’s log details no longer drops the review timing (status + reviewedAt), which had made a tester’s Done/Pts read empty while the admin’s sheet was correct. One source, one maths, both screens — existing logs need no re-entry.',
    ],
  },
  {
    version: 'v1.43.0',
    title: 'One Lifecycle, Four QAT Numbers',
    highlights: [
      'A QA log now has exactly one journey — Logged → In review → Finalized, with “Fix needed” looping back — instead of overlapping Waiting/Approved/Rejected/Sent-back states. Points only count at Finalized, and QAT Done/Pts are worked out from those finalized logs.',
      'The QAT sheet (admin and tester) now shows just four numbers per person: Total cases · Done so far · Done today · What left. Approving a log today counts today, even when the work was entered with yesterday’s date, so existing approved logs and points show up instead of reading zero.',
      '“Confirm I’ve got it” is gone — clicking “Log this” is the receipt (and submitting confirms too). Light and dark mode were checked across the changed screens.',
    ],
  },
  {
    version: 'v1.42.5',
    title: '“Log this” Confirms Receipt on the Click',
    highlights: [
      'Clicking “Log this” on an assigned case now marks it confirmed immediately — opening the case counts as receiving it, even if the tester comes back without submitting. Submitting the log still confirms it too, and the separate “Confirm I’ve got it” button remains for testers who only want to acknowledge a case.',
    ],
  },
  {
    version: 'v1.42.4',
    title: 'Testers See Their Done So Far Too',
    highlights: [
      'Every tester now sees their own approved done-so-far on their QAT sheet as a proper tile (“Done so far 12 / 40”), beside “Done today” — matching the per-tester figure the admin sees. Each tester only ever sees their own numbers, never anyone else’s.',
    ],
  },
  {
    version: 'v1.42.3',
    title: 'Done So Far, Per Tester',
    highlights: [
      'Each tester’s row on the QAT sheet now shows their own done-so-far from approved logs (“12 / 40 done so far”) under % Complete — the numerator behind the percentage, instead of Done today reading 0 for someone who finished cases on earlier days. The tester’s own QAT sheet shows the same figure.',
    ],
  },
  {
    version: 'v1.42.2',
    title: 'QAT “Done today” Counts Normal-Form Logs Too',
    highlights: [
      'A tester who logs an assigned case from the normal log form (instead of “Log this”) is now credited: when the log carries the case’s document ID (TC-101…) or its exact title, it links to that case automatically, marks it done in “Assigned to you”, and counts in QAT Done and % Complete once approved. Existing assignments are matched as they stand — nothing to re-import.',
      'The QAT column is now headed “Done today”, and when approved logs land in “+N own” the sheet explains why (title/ID differs from the assigned case) instead of leaving a silent zero — those cases still earn points, they just don’t move QAT.',
    ],
  },
  {
    version: 'v1.42.1',
    title: 'QAT Percentages Checked & Corrected',
    highlights: [
      'Audited the QAT maths end-to-end (screen, tester view, CSV and Google Sheet share one calculation): approvals only count once approved, each assigned case counts once on its first-approval day, % Completion is done-so-far ÷ assigned-so-far capped at 100, and totals match the overview.',
      'Fixed one edge case: a case a tester logged before it was assigned/imported no longer shows as Done before it exists in QAT Count and then as a fresh case still to do — it now counts on its assignment day, the earliest day it can.',
    ],
  },
  {
    version: 'v1.42.0',
    title: 'Confirm Assigned Cases, Delete in Bulk, Drive Trash Everywhere',
    highlights: [
      'Testers now confirm each assigned/imported case (“Confirm I’ve got it”) — it comes straight from your existing assignments, no re-import needed — and every assigned case shows whether its submission exists: Approved, Waiting for review, Sent back, or Not approved. Logging a case counts as confirming it too.',
      'Admins can tick many logs at once (or a whole page) and delete them together, with a confirmation list showing how much evidence would go with them. Deleting — a log, several logs, a tester, a staff account, or a removed assignment file — now moves the Drive files to the trash (restorable there for 30 days) instead of leaving them behind.',
      'Fixed the “MIME type text/html” page-load failures after updates: pages left open from before keep working, missing files answer properly, and the app clears its stale cached files and reloads itself once instead of showing a broken page.',
    ],
  },
  {
    version: 'v1.41.0',
    title: 'A Shorter QAT Sheet',
    highlights: [
      'The on-screen QAT sheet now has 9 columns instead of 15: Tester · Available · Done · Waiting · Carried Forward · Pass / Fail · Remark · Pts Earned · % Complete. Brought-forward and new counts sit under Available (“12 carried + 3 new”, full breakdown on hover), own cases sit under Done, and Pass/Fail share one cell.',
      'Nothing is lost: the CSV download and Google Sheet QAT tab keep every column (QAT Count, Logged, Own Cases included), and the tester’s own sheet tiles match the shorter set.',
    ],
  },
  {
    version: 'v1.40.0',
    title: 'One QAT Sheet Language Everywhere',
    highlights: [
      'The same columns, names and order now appear on the admin sheet, the CSV, the tester’s own sheet and the Google Sheet QAT tab: QAT Count · Brought Forward · Additions · Available · Logged · Waiting Review · QAT Done · Own Cases · Carried Forward · Pass Count · Fail Count · Remark · Pts Earned · Percentage Completion.',
      'Waiting Review and Own Cases are proper columns on screen now (were small suffixes), each tester row carries a Complete / On track / Behind chip against the day’s expected pace, and the “How the QAT is measured” help finally explains Waiting and Own Cases too. No numbers changed — only how clearly they’re shown.',
    ],
  },
  {
    version: 'v1.39.1',
    title: 'Campaign Storage Compressed — Big Imports Fit Again',
    highlights: [
      'Campaigns are now stored compressed in Firestore (gzip + base64; older plain records still read fine). A campaign whose data was ~1 MB as plain JSON — the limit behind “near the storage limit, import not saved” — now takes a small fraction of that, so large imports and long campaigns have real headroom again.',
      'The import size guard now measures the compressed size, and saves that would still cross the limit fail with a clear message instead of an opaque error.',
    ],
  },
  {
    version: 'v1.39.0',
    title: 'Simpler QAT Sheet, Selections Survive Reloads',
    highlights: [
      'The QAT sheet now opens with the day at a glance: brought forward + new = available, then one visual bar splitting today into Done (green), Waiting (amber) and Still to do (grey), with counts. The table groups its columns under Assigned / Today / Outcome, and % Completion is a small bar instead of a bare number. Testers see the same day bar on their own sheet.',
      'Selections stick across reloads: the admin section tab, log search and filters, review queue and page, the QAT day you’re viewing, your submission filters, and your My Page history filters are kept in the link itself — refresh or use Back and you land exactly where you were.',
    ],
  },
  {
    version: 'v1.38.1',
    title: 'Imports Hardened',
    highlights: [
      'Fixed imports failing with “Failed to run admin action” on some campaigns: assignment entries without a task list no longer crash the import, qualified case IDs survive later assignment edits, and an import that would push the campaign past its storage limit is refused with a clear message instead of failing.',
      'If an import still fails, the message now includes the actual reason so it can be reported.',
    ],
  },
  {
    version: 'v1.38.0',
    title: 'Toasts, Colour Themes, Tidier Sections',
    highlights: [
      'Success toasts: actions like approving a log, saving settings, importing cases or creating a campaign now confirm with a small springing toast (same animation and card style as the rest of the app), near the bottom, fading after a few seconds.',
      'Colour themes: the theme picker (palette button in the header) gains Ocean Blue, Violet and Rose alongside Classic Emerald — primary buttons, hero gradients and the pool loaders follow your pick. Amber/rose still always mean pending/error.',
      'Tidier admin and tester pages, nothing removed: campaign activity, archive & retention, per-tester PDF exports and the QAT sheet options now sit in dropdowns; testers’ shared info folds away under “Shared info from your admin”.',
      'Metrics checked throughout: pending points now show big in the tester hero and on My Page; the QAT CSV gained the Logged and Waiting columns the screen has, and the sheet’s total % is now worked out exactly.',
    ],
  },
  {
    version: 'v1.37.0',
    title: 'Pending Points, Beside Approved Points',
    highlights: [
      'Scores now show both sides: approved points (counted) and pending points still waiting for review. Testers see “+N pts waiting for review” under My Score; admins see “+N pending” beside each tester’s points in Payouts.',
      'Pending points use the same maths as approved logs and never count toward totals, streaks or payouts until approved.',
    ],
  },
  {
    version: 'v1.36.6',
    title: 'For AI Imports, Choose Google Gemini',
    highlights: [
      'The AI import steps now specifically recommend Google Gemini for generating the JSON (it follows the format most reliably); ChatGPT or Claude still work.',
    ],
  },
  {
    version: 'v1.36.5',
    title: 'Same ID, Different Test — Now Imports Fine',
    highlights: [
      'A case is now identified by its ID plus its title. A second document reusing TC-001 for a different test imports as its own case under a qualified ID (e.g. LOGIN-TC-001, original ID kept for the audit trail) instead of being skipped; the same ID repeated inside one document with different titles also imports.',
      'Re-importing the same document (same fingerprint) with corrected wording updates those cases in place — assignees and completions stay — and the import history counts them as updated.',
      'The AI instruction now says to keep document IDs exactly as written, even when they repeat. The import preview badges each case: skipped (already in), updates existing, or imports as its qualified ID.',
    ],
  },
  {
    version: 'v1.36.4',
    title: 'Shorter Assignment Lists',
    highlights: [
      'Admins: opening a tester under Assignments now shows their cases 10 at a time with Previous and Next, instead of one long list. “Add test case” jumps to the last page so the new row is in view.',
      'Testers: “Assigned to you” now shows 10 cases a page (was 5).',
    ],
  },
  {
    version: 'v1.36.3',
    title: 'Assigned Cases, A Page At A Time',
    highlights: [
      '“Assigned to you” now shows 5 cases at a time with Previous and Next, instead of every case at once.',
      'Cases still to log come first; the All / Still to log / Done filters work as before.',
    ],
  },
  {
    version: 'v1.36.2',
    title: 'Your Logs Show Up Straight Away',
    highlights: [
      'Fixed: “My Submitted Test Cases” on the campaign page, and “My Cases Logged” and the recent list on your home page, only showed logs your admin had already approved. They now show every log you sent, marked “Waiting for review”, “Please fix” or “Not approved” until it’s approved.',
      'The Daily Target now says a log sent today is waiting for approval, instead of saying its points were already earned.',
    ],
  },
  {
    version: 'v1.36.1',
    title: 'Clearer Own Cases',
    highlights: [
      'When own cases are turned off, testers see “Pick a case to log” in place of the form, instead of finding out only after filling it in and pressing Submit.',
      '“Not this one” on an assigned case now clears that case’s title, case ID, steps and expected result, so they don’t carry over into an own case.',
    ],
  },
  {
    version: 'v1.36.0',
    title: 'Auto-Approve Imported Cases',
    highlights: [
      'New QAT Sheet switch, off by default: “Auto-approve imported cases”. When on, a tester’s log of an imported case (AI JSON or table) is approved as soon as it’s sent and counts toward QAT Done and points straight away.',
      'Testers’ own cases still wait for review, and admins can still reject any log later.',
    ],
  },
  {
    version: 'v1.35.3',
    title: 'Assigned Cases Fill The Log Form',
    highlights: [
      'Fixed: picking an imported case left the case ID, steps, expected result and module empty or showing an earlier draft. The case’s own fields now always fill in, and picking another case replaces the last one’s.',
    ],
  },
  {
    version: 'v1.35.2',
    title: '“Logged Today” Means Submitted',
    highlights: [
      'Fixed: testers who had already logged today still appeared under “Haven’t logged today” while their log was waiting for review. Logged today now means submitted today (any state except rejected); points, streaks and payouts still wait for approval.',
    ],
  },
  {
    version: 'v1.35.1',
    title: 'Live Activity By Date',
    highlights: [
      'The admin’s live Activity (under “Haven’t logged today”) is grouped by date (Today, Yesterday, then each day), with the time on every entry.',
      'Each log says what was added: who, the case ID and title, the result they saw, Pass/Fail and severity, whether it’s waiting, approved or sent back, and the test day when it was sent on a different day.',
      'Shows logs by default; “Everything” adds campaign updates (reviews, imports, link requests). New entries still arrive live.',
    ],
  },
  {
    version: 'v1.35.0',
    title: 'Works Offline',
    highlights: [
      'Offline mode: after one visit the app opens without a connection, and you stay signed in (your last profile is kept on this device, never a password, and removed on sign-out).',
      'Pages you’ve opened show their last saved data while offline.',
      'Logs made offline are kept on this device (evidence files too) and sent automatically when the connection is back, in order; each is recorded once even if it’s sent twice. A bar at the top shows when you’re offline and what’s waiting, with Send now.',
      'Saved logs only ever go out under the person who made them. If the server won’t accept one (for example the day has closed), it stays with the reason so you can discard it.',
      'The app can be installed to a phone’s home screen.',
    ],
  },
  {
    version: 'v1.34.0',
    title: 'Cases You Can Trace Back To The Document',
    highlights: [
      'Three clear ways to add cases, each with what it’s best for and its trade-off: upload a table (Word, Excel, CSV), let an AI read any document, or add them one by one.',
      'The AI returns the cases in our JSON format with the document’s name, its total and an exact quote per case. Upload the same document and every quote is looked up in it: if any case can’t be found, or the totals don’t match, nothing is imported. Checked imports keep the file’s fingerprint; PDFs and scans can be imported unchecked, recorded as “From AI, not checked”.',
      'Every import is recorded for good (document, fingerprint, cases added, who and when, checked or not) under “Where the cases came from” on the QAT Sheet; testers see which documents their cases came from.',
      'Re-importing can’t inflate QAT Count: a case ID already in the campaign is skipped.',
      'A log of an assigned case keeps the document’s case ID (e.g. TC-101), and its title, steps, expected result, module and priority are locked to the document. In campaigns with imported cases, testers’ own cases are numbered OWN-001…; admins can turn own cases off. Existing logs and campaigns without imports are unchanged.',
      'Cases done before they were imported: testers tap “Already done? Link my log” on an assigned case and pick the earlier log (closest title first). The admin approves it under Link requests on the QAT Sheet; the case then counts as done on that log’s day and the log keeps its points and ID.',
      'The QAT Sheet shows Logged and Waiting next to QAT Done, so testers whose logs aren’t approved yet no longer just show 0.',
      'Activity and the logs table now show the date with the time, and the test day when a log was sent on a different day.',
      'The Test cases tab and the campaign bundle carry each case’s source document, check result and quote.',
    ],
  },
  {
    version: 'v1.33.2',
    title: 'Google Sheets Stay Connected',
    highlights: [
      'With the company Drive connected, campaign sheets are created and synced on the server, so nothing drops when you reload, switch pages or open Workpool. The browser Google sign-in is only needed when there is no company Drive.',
      'A clear “Not connected” warning shows on the Drive card and the campaign’s sync bar when the company Drive is disconnected, saying what is paused.',
    ],
  },
  {
    version: 'v1.33.1',
    title: 'Switch Between TestPool And Workpool',
    highlights: [
      'The account menu (top right, now also on phones) has a “Switch product” section: TestPool and Workpool, each with its logo, showing which one you are in.',
      'Deleting a staff account also takes them off your Workpool boards.',
    ],
  },
  {
    version: 'v1.33.0',
    title: 'Activity By Day, QAT Status, Strict AI Import, Campaign Bundle',
    highlights: [
      'Activity now shows one day at a time, 10 entries a page: step to earlier or later days, pick any date, or tap a recent day. Submissions come from the logs themselves, so no day is ever lost, and each shows whether it was approved.',
      'QAT status at the top of the QAT Sheet: assigned, done, waiting for review, carried forward and % completion, compared with how far into the campaign the day is (On track, Behind or Complete), plus who is behind pace.',
      '“How the QAT is measured” explains every column (QAT Name to Percentage Completions) for admins and testers.',
      'Testers get their own QAT sheet: every column for any day of the campaign. It is read-only: QAT Done only counts assigned cases the admin has approved, so nothing can be self-reported.',
      'AI import uses one strict TestPool JSON format (testpool-qat-v1). Copy the AI instruction or the format, paste or upload the JSON; anything that doesn’t match is refused with every problem listed by case. The AI can also fill in who tests each case (“As in the file”).',
      'The Google Sheet gets two more tabs: QAT (one row per tester per day, every column) and Test cases (each case, its tester and its status).',
      'When a campaign ends, “Download everything (.zip)” bundles payouts, all logs, the daily QAT sheet, test cases, activity, evidence links, the submissions PDF and the raw data in one file.',
    ],
  },
  {
    version: 'v1.32.3',
    title: 'Daily Task Boards Are Workpool',
    highlights: [
      'The daily task boards are renamed Workpool, with their own links (/workpool) and logo. Menus now say Workpool; older links redirect.',
    ],
  },
  {
    version: 'v1.32.2',
    title: 'QAT Additions Are Real Cases Now',
    highlights: [
      'The QAT sheet’s manual “+ cases” number is gone: Additions now come only from imported or assigned test cases, so every case in QAT Count can actually be done — Carried Forward clears and % Completion can reach 100%.',
      'Older manual numbers stay frozen in the maths so past days don’t change, and editing a remark no longer wipes them.',
      'Testers’ own cases still show as “+N own” and earn points, but no longer blur the assigned-case columns. CSV now has separate QAT Done and Own Cases columns, matching the screen.',
    ],
  },
  {
    version: 'v1.32.0',
    title: 'Filter your test cases',
    highlights: [
      'Admin submissions can now be filtered by result (Pass/Fail), severity, priority, tester and module — on top of search and the review chips. A Clear button resets them all.',
      'Testers get the same kind of filter for their own submissions on the campaign Overview and on My Page: search, result, severity (plus review state on Overview, and campaign on My Page).',
      'Assigned test cases (“Assigned to you”) can be narrowed to All, Still to log, or Done.',
    ],
  },
  {
    version: 'v1.31.0',
    title: 'Log review, QAT sheet, document import, archive',
    highlights: [
      'Log review: approve, send back or reject each log (a reason is required to send back or reject). Only approved logs earn points; logs from before this update count as approved. Testers are told the decision and why.',
      'One “Open” button per log replaces View and Comment; “Approve all waiting” for quick days.',
      'Deleting a log (admins only) lists its evidence files first and moves them to the Drive trash.',
      'QAT Sheet: a daily tracking sheet worked out for you: QAT count, brought forward, additions, available, done, carried forward, pass, fail/bugs, remark, points and % completion, with totals and CSV. Testers see their own numbers.',
      'Import test cases from a Word document, Excel or CSV, or paste JSON made by any AI, then share them out evenly, all to one tester, or per case.',
      'Repeat passes of the same case are duplicates worth 0 points (admins can change it), and passes on testers’ own extra cases are capped each day by the cases available that day.',
      'Each log records how long it took, from opening the form to submitting. Testers can’t see or control it; it shows in the opened log, CSV and PDF.',
      'Campaigns archive a week (or longer, your choice) after they end: read-only and moved to an Archived list. Automatic deletion is off unless you choose it.',
      'Company WhatsApp numbers now live with Workpool, not on campaign pages.',
    ],
  },
  {
    version: 'v1.30.0',
    title: 'New website, faster loading, WhatsApp follow-up',
    highlights: [
      'New public website at / explaining the problem, the fix and both products; sign-in moved to /signin.',
      'New Corporate Memphis illustrations (Humaaans by Pablo Stanley, CC BY 4.0) that animate themselves and stay still for reduced motion.',
      'Pages now load only when opened: the first download dropped from 829 KB to 377 KB.',
      'WhatsApp follow-up: any admin can set a company WhatsApp line, and admins can add their own number; testers get “Chat on WhatsApp” buttons.',
      'Version number back in the top bar, with proper back arrows on campaign pages.',
      'Fixed the logo not showing in production.',
    ],
  },
  {
    version: 'v1.29.7',
    title: 'Rules Cards No Longer Make You Scroll',
    highlights: [
      'The rules carousel now shows one fixed-height card at a time (smaller artwork, body scrolls inside the card only) — Next/Previous/dots swap slides in place without scrolling the page.',
    ],
  },
  {
    version: 'v1.29.6',
    title: 'Nav Sides Separated: Global vs Campaign',
    highlights: [
      'Campaign nav now links only within the campaign (Overview/Payouts/Rules/Admin/Settings); general pages (My Page, How It Works, Open my workspace) live on the global side only.',
      'The only bridges between sides are the logo (home), the campaign switcher dropdown, and the account menu — section navs no longer cross-link.',
      'Mobile campaign tabs are campaign-only too: Overview · Log test · Payouts for testers.',
    ],
  },
  {
    version: 'v1.29.5',
    title: 'Summarised Top Bar, Visible Sign-Out',
    highlights: [
      'The crowded right side of the top bar (version pill, name link, role text, lone sign-out icon) is now one avatar dropdown: identity/role/company, My Page or Admin campaigns, How It Works, Sign out, and the version — so sign-out is always one tap away and never squeezed out.',
    ],
  },
  {
    version: 'v1.29.4',
    title: 'Studio Bar Cleaned Up',
    highlights: [
      'Removed the My Page button from the test studio bar — it keeps only Overview back, the title, pane switcher and tools.',
    ],
  },
  {
    version: 'v1.29.3',
    title: 'Consistent Desktop Nav With Campaign Switcher',
    highlights: [
      'The desktop nav now stays in the same shape everywhere: a campaign switcher dropdown sits at the left of the section links on every page, so switching campaigns never needs a trip home.',
      'Section links are unchanged (Overview/Payouts/Rules/Admin/Settings or My Page, plus How It Works); mobile keeps its 3-tab bar.',
    ],
  },
  {
    version: 'v1.29.2',
    title: 'Open My Workspace From My Page Nav',
    highlights: [
      'My User Page top nav now includes “Open my workspace” (jumps to your most recent campaign) alongside My User Page and How It Works.',
    ],
  },
  {
    version: 'v1.29.1',
    title: 'Proper Desktop Nav Bars Restored',
    highlights: [
      'Desktop campaign nav is back in full — Overview, Payouts, Rules, Admin/Settings (or My Page for testers), plus How It Works — while the logo still returns testers to My Page.',
      'Mobile keeps the stripped 3-tab bar with Log test in the middle.',
    ],
  },
  {
    version: 'v1.29.0',
    title: 'Consistent Nav, Properly Boxed PDFs',
    highlights: [
      'Navigation simplified: desktop top bar is just the TestPool logo (back to My Page for testers) plus How It Works; the extra header My Page pill is gone.',
      'Mobile bottom nav is always 3 tabs with the primary action in the middle — Log test for testers (Overview · Log test · My Page; on My Page it jumps to your latest campaign).',
      'PDF reports redesigned with proper boxes: dark submission header bands, bordered label/value tables with shaded rows, boxed tester summaries and standings, shaded evidence/admin-response rows — every tester still starts a new page with Contents links and bookmarks.',
    ],
  },
  {
    version: 'v1.28.0',
    title: 'Reply To Admin, Edit Removed, My Page Nav Fixed',
    highlights: [
      'Testers can now reply to an admin’s response on their submission (Admin responses card on Overview); admins see the reply in the submission detail, activity feed, bell and push — and in PDF reports.',
      'Removed the edit-past-submissions feature (endpoint and all Edit buttons/form mode); submissions are final once sent, with admin responses as the feedback channel.',
      'My Page is now reachable from every tester page via a persistent header button (and in the test studio bar) without replacing the campaign navs.',
    ],
  },
  {
    version: 'v1.27.2',
    title: 'Edit Navigation Fixed',
    highlights: [
      'Fixed navigation breaking on Edit links: the router now tracks the query string separately, so /log?edit=… routes correctly from My page, Overview and the success screen instead of dumping you on the wrong page.',
      'Edit mode now has a clear banner with a Back to Overview button, and the success screen’s Edit button applies instantly in-place.',
    ],
  },
  {
    version: 'v1.27.1',
    title: 'Edit Submissions From Overview',
    highlights: [
      'The tester Overview now has a Your submissions list (newest first, with result/severity/duplicate tags and an Admin responded badge where relevant), each row with an Edit button to rewrite it — evidence stays locked.',
    ],
  },
  {
    version: 'v1.27.0',
    title: 'Rewrite Your Submissions (Evidence Locked)',
    highlights: [
      'Testers can now edit their own submitted test cases — title, steps, results text, device, custom fields and more — from the success screen (“Edit submission”) or the Edit button on My-page recent logs.',
      'Evidence is locked during editing: already-uploaded files stay attached and cannot be replaced or re-uploaded.',
    ],
  },
  {
    version: 'v1.26.3',
    title: 'Push Library Loads Via Dynamic Import',
    highlights: [
      'Fixed ERR_REQUIRE_ESM crashing every API route in production: web-push v4 is ESM-only and the serverless runtime cannot require() it. It is now loaded lazily with dynamic import(), verified locally (key endpoint 200, auth endpoints healthy).',
    ],
  },
  {
    version: 'v1.26.2',
    title: 'Push Library Included In Deployment',
    highlights: [
      'Ensured web-push is statically traced into the serverless bundle (side-effect import alongside createRequire), so production functions load it reliably instead of failing at startup.',
    ],
  },
  {
    version: 'v1.26.1',
    title: 'API Startup Fixed (Google Sign-In 500)',
    highlights: [
      'Fixed the serverless API failing to start after the Web Push library was added (its ESM import crashed the function, surfacing as 500s like /api/auth/google). The library is now loaded via createRequire and the bundle boots cleanly.',
    ],
  },
  {
    version: 'v1.26.0',
    title: 'Closed-Tab Push + Designed PDF Reports',
    highlights: [
      'True background push: optional browser push subscription (self-hosted Web Push/VAPID, no external service) delivers notifications even with TestPool closed — enable it from the bell.',
      'PDF reports redesigned: dark cover band, ruled section headings, every tester starts a new page, a Contents page with one-click links plus PDF bookmarks for navigation.',
      'Per-submission PDF: the file button on each submissions row exports that single log (every field + evidence links) as its own PDF.',
    ],
  },
  {
    version: 'v1.25.0',
    title: 'Notifications Without External Tools',
    highlights: [
      'New bell in the header aggregates activity across all your campaigns — admin responses, duplicate flags, new logs and campaign changes — with an unread badge, no email or third-party push service involved.',
      'Optional browser notifications (built-in Notification API + service worker): enable from the bell and new activity pops up even in background tabs. Clicking a notification opens the campaign.',
    ],
  },
  {
    version: 'v1.24.0',
    title: 'PDF Reports Per Tester And For All',
    highlights: [
      'New All Submissions PDF export beside the CSVs: one downloadable report with campaign details, standings, shared info, and every submission grouped by tester.',
      'Per-tester PDF button on each standings row exports just that tester’s submissions, assignment and payout breakdown.',
      'Every log in the reports carries all its submitted fields plus clickable evidence links for every attached file.',
      'While no money is added, the pie and bars switch to points metrics (share of points, points totals) and switch back to money once it’s set.',
    ],
  },
  {
    version: 'v1.23.0',
    title: 'Pagination Across Long Lists',
    highlights: [
      'Admin submissions now paginate 25 per page with Previous/Next and a showing-count (search resets to page 1), so long campaigns stay fast.',
      'Activity feed, admin live feed, My-page recent logs, and tester Admin responses now load in batches with Show more instead of hard caps.',
    ],
  },
  {
    version: 'v1.22.1',
    title: 'Admin Responses On Tester Overview',
    highlights: [
      'Testers now see an Admin responses card at the top of their Overview with the full response text, its Original/Duplicate (and Accepted) tag, author and time — in addition to the activity-feed notification.',
    ],
  },
  {
    version: 'v1.22.0',
    title: 'Admin Responses On Submissions',
    highlights: [
      'Admins can now write a response/comment on any submission from the submissions list or its detail view — including the approval tags (Original/Duplicate, Accepted for improvements, Pass/Fail) shown right there.',
      'Rows with a response get a highlighted comment button; testers see the response in their activity feed, and it exports in CSV.',
    ],
  },
  {
    version: 'v1.21.2',
    title: 'Recordings Upload On Stop',
    highlights: [
      'Fixed screen recordings failing to upload: recorder files carry codec parameters in their type (video/webm;codecs=…) which the evidence check rejected. Types are now normalized on both sides.',
      'Stopping via the button or the browser’s Stop sharing both finish and upload the recording exactly once; browsers without display-audio fall back to video-only recording.',
    ],
  },
  {
    version: 'v1.21.1',
    title: 'Refresh Keeps Your Log Draft',
    highlights: [
      'An unfinished test log now survives refresh and navigation: every field, custom values, the evidence link, and already-uploaded evidence files are restored per campaign and tester, with a “draft restored” note.',
      'The draft clears automatically after a successful submit, so the next log starts fresh.',
    ],
  },
  {
    version: 'v1.21.0',
    title: 'Multiple Evidence, Screen Capture & Recording',
    highlights: [
      'A log can now carry up to 10 evidence files — upload several at once, remove individual chips, and they’re all filed in the company Drive and listed for the admin (and in Sheets).',
      'Capture screen is now one-shot: pick Entire screen, one full-screen shot is taken and the share window closes immediately.',
      'New Record screen option records the screen with your microphone until you stop, then attaches the video automatically.',
      'Device/Browser now auto-fills from the tester’s real browser and OS (editable) instead of starting blank.',
    ],
  },
  {
    version: 'v1.20.0',
    title: 'Attachments In Info For Testers',
    highlights: [
      'The same attachments now work in the shared Info for testers area (Settings): attach files there and every tester in the campaign sees and can open them from the card.',
      'Files go to the company Drive’s Shared info folder and are link-shared on save, just like assignment attachments.',
    ],
  },
  {
    version: 'v1.19.8',
    title: 'Attachments Persist Immediately',
    highlights: [
      'Attaching a file now saves it straight away (and removing one saves the removal too), so attachments no longer depend on clicking Save or survive panel closes/reloads.',
      'Fixed sheet auto-sync overwriting newer campaign changes with its stale copy — sync metadata now merges onto the freshest record, so a just-saved attachment can’t be wiped by a sync finishing in the background.',
    ],
  },
  {
    version: 'v1.19.7',
    title: 'Attachments Can’t Vanish Silently',
    highlights: [
      'Attaching a file to a task with no title yet now names the task after the file, so the attachment always survives the save; multi-file uploads are kept one-by-one even if a later file fails.',
      'Any attachment the server has to skip is now reported back to the admin by name instead of disappearing.',
    ],
  },
  {
    version: 'v1.19.6',
    title: 'Testers Can Open Attachments',
    highlights: [
      'Assignment attachments are now shared as viewable links as well as to the tester’s email, so opening one works even when the tester’s browser Google account differs from the email on file.',
      'Attachment links in Assigned to you now show an open-in-Drive icon so testers know they’re tappable.',
    ],
  },
  {
    version: 'v1.19.5',
    title: 'Assignment Files Go Through, Save Closes',
    highlights: [
      'Attached files are now shared to their tester on every save (not just the first), and any sharing problem is reported back to the admin instead of leaving a dead link.',
      'Clicking Save closes that tester’s editor with a confirmation banner, and Save is locked while an upload is still running so files can’t be lost mid-upload.',
    ],
  },
  {
    version: 'v1.19.4',
    title: 'Testers See Assignments Live',
    highlights: [
      'A tester’s Overview now refreshes every 30 seconds like the admin view, so a newly saved assignment (tasks, files, or note) appears on its own — no reload needed.',
    ],
  },
  {
    version: 'v1.19.3',
    title: 'Earn Points Is The Rules Objective',
    highlights: [
      'While money is not decided yet, the rules automatically lead with points: the carousel opens on “Earn points. That’s the game.”, slides are reordered points-first, and the Rules page is titled “Campaign Rules — Earn Points” with the objective up front.',
      'Once money is set, the rules switch back to the pool-first order automatically.',
    ],
  },
  {
    version: 'v1.19.2',
    title: 'Points Lead While Money Is Undecided',
    highlights: [
      'While money is not decided, the tester hero and payout card now headline points (“Your points so far”) with a push to keep accumulating — when the admin sets the money, those surfaces switch straight back to money.',
      'Closed the last leaks (“share the ₦… bonus pot”, daily-target text, My-page estimates) and removed the hardcoded ₦50,000 pool from Quick Sprint — it now starts undecided. All tester amounts come from the admin’s settings.',
    ],
  },
  {
    version: 'v1.19.1',
    title: 'Not-Decided Money Covers Everything',
    highlights: [
      'While “Money not decided yet” is ticked, every payout check is paused — pool above zero, daily pot vs pool, bugs vs logs-per-day, rounding, and points/minimum-days rules — so unfinished settings save freely, with no warnings shown.',
      'Closed the remaining prize-pool leaks for testers: campaign headers, join preview, My-page and landing campaign cards, the daily-pot/bonus breakdown, and the rules slides now say “Not set yet” instead of amounts.',
    ],
  },
  {
    version: 'v1.19.0',
    title: 'Money Not Decided Yet',
    highlights: [
      'New admin provision in Settings → Prize pool & payouts: “Money not decided yet”. While it’s on (or the pool is ₦0), testers see points, rankings and targets only — payout cards, leaderboard amounts, charts and the log reward show “Not set yet” instead of misleading figures.',
      'Turn it off once the pool and payouts are set, and amounts appear everywhere immediately. Finished campaigns always show their final payout.',
    ],
  },
  {
    version: 'v1.18.1',
    title: 'Hidden Money Leaks Closed',
    highlights: [
      'Fixed the My-page earnings total building amounts as raw text while money was hidden — it now goes through the same mask as everything else.',
      'While money is hidden, cards are labelled for what they show: “Settled so far” / “Daily pot (settled)” during a campaign and “Final payout” at the end, so testers only ever see revealed, final amounts.',
    ],
  },
  {
    version: 'v1.18.0',
    title: 'One Sheet For The Whole Company',
    highlights: [
      'Google Sheets sync is now one sheet and one sync across the whole app: a single "TestPool - All Campaigns" spreadsheet in the company Drive, with a Payouts, Logs, and Rules tab per campaign.',
      'Every campaign resolves to that same sheet when it syncs, so no duplicate sheets are created; existing per-campaign sheets migrate on their next sync.',
    ],
  },
  {
    version: 'v1.17.2',
    title: 'Sheets Auto-Sync Relinks Itself',
    highlights: [
      'Fixed "Could not open the linked Google Sheet (403)": when the sheet was created under a different Google sign-in than the company Drive, sync now creates a fresh sheet in the company Drive, links it, and carries on — no manual relink needed.',
      'New sheets are also created in the company Drive first, so the auto-sync token always owns the sheet it writes.',
    ],
  },
  {
    version: 'v1.17.1',
    title: 'Assignments Up Front For Testers',
    highlights: [
      'Assigned tasks and their attached files now appear right under the earnings hero on a tester\'s Overview (and at the top of the log form), instead of below the studio tools.',
    ],
  },
  {
    version: 'v1.17.0',
    title: 'Payout So Far Is Now A Range',
    highlights: [
      'For testers, Payout so far now shows a range from the inputted pool: the low end is money already settled from finished days (final), and the top end is the current estimate if the campaign ended today.',
      'Manual payouts, locked campaigns and hidden-money mode keep showing a single figure.',
    ],
  },
  {
    version: 'v1.16.1',
    title: 'Hidden Money Now Reaches Every Tester',
    highlights: [
      'Fixed testers still seeing amounts after an admin hid money for the company: a tester\'s company is now resolved from the campaigns they belong to (not just their signup tag), and signed-in testers pick up the setting automatically within 30 seconds — no re-login needed.',
    ],
  },
  {
    version: 'v1.16.0',
    title: 'Files With Assigned Tasks',
    highlights: [
      'Admins can now attach files to any assigned test case — test data, instructions, screenshots. Files go to the company Drive and are shared with that tester only.',
      'Testers see the files right under their task and can open them any time.',
    ],
  },
  {
    version: 'v1.15.0',
    title: 'Final Payouts Revealed + Sheets That Stay Fresh',
    highlights: [
      'When money is hidden, each day\'s settled share is revealed as the day closes, and the full final payout is revealed when the campaign ends.',
      'Google Sheets now sync in the background from the company Drive, so backups stay up to date without keeping a browser tab open. The sheet card shows the last sync and has an auto-sync pause.',
    ],
  },
  {
    version: 'v1.14.1',
    title: 'One Money Switch Per Company',
    highlights: [
      'The eye button is now visible to company admins only. It hides every money amount for everyone in that company — admins and testers — and the setting is saved, not just remembered in one browser.',
      'Co-admins share the same switch, and testers see the company choice without being able to change it.',
    ],
  },
  {
    version: 'v1.14.0',
    title: 'Settled vs Today',
    highlights: [
      'Your payout card now splits the daily pot into Settled (days that are over, so they no longer change) and Today (shared between everyone who logs today, and fixed at midnight).',
      'Payouts shows how many testers logged today, and each row marks the part of its daily pot that can still move.',
    ],
  },
  {
    version: 'v1.13.1',
    title: 'Hide Amounts Anywhere',
    highlights: [
      'An eye button in the header hides every money amount on screen — prize pool, allocated, daily pot, payouts. Handy when sharing your screen.',
      'Since v1.14.1 this switch is admin-only and applies to the whole company.',
    ],
  },
  {
    version: 'v1.13.0',
    title: 'Clearer Names, Simpler Setup',
    highlights: [
      'One set of words everywhere: prize pool, daily pot, bonus pot, bonus targets, points and payout.',
      'Payout setup is three steps (prize pool, how it is split, bonus targets), and each setting says why it is there.',
      'Settings you can skip are marked Optional; rarely changed ones sit under Fine-tune.',
      'Testers see the same names on their Overview, Payouts and the rules.',
    ],
  },
  {
    version: 'v1.12.1',
    title: 'Remove Any Tester',
    highlights: [
      'Admins can now see and delete every tester who joined their campaigns, including people who joined by link before accounts were tied to a company.',
    ],
  },
  {
    version: 'v1.12.0',
    title: 'Studio by Default, Admin Controls Tidied',
    highlights: [
      'Log a test now opens the test studio for testers, and you stay in it: after each log, tap Log another.',
      'The rules show once each visit before you start testing.',
      'Testers no longer see admin controls: the Allow Early Logs button and the invite link and Share buttons are admin-only.',
    ],
  },
  {
    version: 'v1.11.0',
    title: 'Test Studio',
    highlights: [
      'Test studio: the app being tested on the left and the log form on the right, all inside TestPool. Drag the divider to resize; on phones, switch between App and Log.',
      'If an app refuses to be shown inside other sites, the studio says so and opens it in a window beside TestPool instead.',
    ],
  },
  {
    version: 'v1.10.0',
    title: 'Test Side by Side',
    highlights: [
      'Pop out log window: the log form floats in a small always-on-top window, like a video call, so you can test and log at the same time. Other browsers get a slim window on the right.',
      'Open app: opens the app being tested in its own window beside it.',
      'Capture screen: pick the app window once, then each capture is attached as evidence automatically.',
      'Light is the default look again; Dark and Auto are in the theme menu.',
    ],
  },
  {
    version: 'v1.9.0',
    title: 'Clean Campaign Delete',
    highlights: [
      'Deleting a campaign now also clears it from Google: its evidence folder and files in the company Drive and its Google Sheet go to the Drive trash (Google deletes them for good after 30 days).',
      'If anything in Google cannot be removed, the delete window says what is left, with a link to it.',
    ],
  },
  {
    version: 'v1.8.0',
    title: 'Dark Mode',
    highlights: [
      'Light, Dark or Auto (follows your device) from the theme menu in the header. Works with the seasonal themes too.',
      'Money cards keep their bright colours in dark mode; no white flash when pages load.',
    ],
  },
  {
    version: 'v1.7.0',
    title: 'Pause, Resume & Restart',
    highlights: [
      'Admins can pause a running campaign: logging stops and the clock shows Paused. On resume, any full days lost are added to the end, so nobody misses a day.',
      'Restart from today: day 1 becomes today with the same length; logs and points are cleared, testers stay joined. Needs RESTART typed to confirm.',
    ],
  },
  {
    version: 'v1.6.0',
    title: 'Shared Daily Pot & Payout Charts',
    highlights: [
      'The daily allowance is now a daily pot shared by whoever logs that day: fewer people logging means a bigger slice, and a day nobody logs goes to the bonus pot.',
      'Payouts can be viewed as a list, a pie of each share of the pool, ranked bars (allowance + bonus), or a logs-per-day chart. Your choice is remembered.',
    ],
  },
  {
    version: 'v1.5.0',
    title: 'Fair Payouts, Company Drive & a Friendlier Look',
    highlights: [
      'Enter the prize pool and the payout plan is worked out for you: daily allowance, bonus pot, points and rules, with every edit re-checked so it never runs over the pool.',
      'Bonus-pot rules per campaign: total bugs, logs per day, days, and improvements the admin accepts.',
      'Testers see what they earned first: "+₦X added to your share" after each log and "Earned so far" on their Overview.',
      'Company Google Drive: evidence uploads are filed by campaign, tester and day; testers never see the Drive.',
      'Manual campaign start, info and private assignments for testers, and removing testers or accounts.',
      'Fun cartoon avatars for everyone: tap the shuffle button on My Page to get a new look.',
      'Rules as swipeable cards, a live clock on every campaign page, pool-themed loaders and one friendly font.',
      'Invite links show a proper preview; Privacy Policy and Terms pages.',
    ],
  },
  {
    version: 'v1.4.0',
    title: 'Evidence-First Drive Links, Custom Fields & Versioning',
    highlights: [
      'Required Google Drive evidence links on every logged test case.',
      'Shared Evidence Drive folder linking so Drive permissions notify team authorities automatically, paired with an in-app Evidence & Activity feed.',
      'Admin-defined custom fields (text, number, dropdown, URL) reflected in log forms, previews, CSVs, and Google Sheets.',
      'Campaign rule versioning (v1, v2...) with change history and per-log version tracking.',
      'Simple, professional onboarding narrative with responsive spring micro-physics.',
    ],
  },
  {
    version: 'v1.3.0',
    title: 'Team Auth, Staff Accounts & 5–15 Capacity Controls',
    highlights: [
      'Two-step Admin and Staff/Tester authentication with Google Sign-In or email & password.',
      'Admin-created staff tester logins with one-click credential copy and direct campaign enrollment.',
      'Dedicated User Workspace (/my) separated from the Admin Studio.',
      'Strict 5–15 user limits per campaign enforced on the server.',
    ],
  },
  {
    version: 'v1.2.0',
    title: 'Structured QA Template, Rules Overlay & Split Modes',
    highlights: [
      'Standard QA execution header (Project, Module, Release Version, Designer, Pre-condition, Dependencies, Priority) and case row layout.',
      'Mandatory Rules Set overlay shown before entering forms.',
      'Admin-only Google Sheets management and Automatic vs Manual % / Manual Amount calculation modes.',
    ],
  },
  {
    version: 'v1.1.0',
    title: 'Quick Links & Campaign Lifecycle',
    highlights: [
      'One-click shareable quick links (like Google Meet) with inline rename and copy.',
      'Campaign cloning for follow-up rounds and permanent campaign deletion.',
    ],
  },
  {
    version: 'v1.0.0',
    title: 'Core Pool Tracker & Fair Split Engine',
    highlights: [
      'Daily participation allowance, severity weighting, duplicate timestamp checks, and rounded payout distribution.',
      'Live team standings and CSV exports.',
    ],
  },
];

/** Workpool (daily task boards) release history, newest first. */
export const WORKPOOL_CHANGELOG: PlatformReleaseNote[] = [
  {
    version: 'v1.9.1',
    title: 'Added Cases Are Ongoing — With a Live Timer',
    highlights: [
      'Adding a case no longer marks it done: tapping Add puts it at Ongoing automatically (the stage is never picked by the individual), and a separate Submit for review step sends it In review. Points still count only at Finalized, and existing In-review/Finalized logs are untouched.',
      'A live, ticking timer now shows how long the current stage has been running — on the employee’s tasks and logs and on the admin’s review cards — freezing when a case is Finalized. One-off tasks also count down live to their due time (“2d 04:12:33 left”, then overdue), and admins can see Added-but-not-submitted cases under “Added · Ongoing” in Review.',
    ],
  },
  {
    version: 'v1.9.0',
    title: 'Logged → Ongoing → In review → Finalized, With Time Counts',
    highlights: [
      'Every piece of work now follows one lifecycle: Logged, Ongoing, In review, Finalized. Sending work back puts it at Ongoing for a fix (the employee fixes and resends); points count only once Finalized. Old logs map onto the stages automatically — nothing to redo.',
      'Each step is timed: cards show the tracker with how long each stage took (“Logged 2h ago”, “In review 1d 3h”), and reviewers see how long work has been waiting. Light and dark mode were checked across the changed screens.',
    ],
  },
  {
    version: 'v1.8.3',
    title: 'Deleted Logs Clean Up Drive, Pages Load Reliably',
    highlights: [
      'Deleting a Workpool log now moves its proof files to the company Drive trash (restorable for 30 days) instead of leaving them behind.',
      'Fixed Workpool pages failing to load after an update (“MIME type text/html” errors): cached files refresh on every deploy and a stale page repairs itself with one automatic reload.',
    ],
  },
  {
    version: 'v1.8.2',
    title: 'Workpool Opens Without the Wait',
    highlights: [
      'Hovering or focusing the Workpool entries (top navigation, the profile menu’s product switch, and the website card) now quietly preloads the boards page, so clicking opens it immediately instead of showing the loader while the page downloads.',
    ],
  },
  {
    version: 'v1.8.1',
    title: 'Workpool Link Opens Your Boards',
    highlights: [
      'The Workpool link in the top navigation now opens your boards immediately when you’re signed in (like the product switcher in the account menu), instead of landing on the Workpool home page first. Signed-out visitors still get the landing page into sign-in.',
    ],
  },
  {
    version: 'v1.8.0',
    title: 'Toasts, Colour Themes, Pending Points Up Front',
    highlights: [
      'Success toasts confirm logging work, reviews and task changes with the same springing card style used across the app.',
      'Pending points now sit big beside your score in the hero (“+45 pending”), not just in small print.',
      'Colour themes: Ocean Blue, Violet and Rose join Classic Emerald in the header theme picker — buttons, hero gradients and the Workpool loader follow your pick.',
    ],
  },
  {
    version: 'v1.7.0',
    title: 'Pending Points, Beside Approved Points',
    highlights: [
      'Your points hero now shows the points waiting for review next to the count (“3 waiting for review (+45 pts)”), board cards show your “+N pending”, and admins see pending points beside each member on the leaderboard.',
      'Pending points are worked out when work is logged (task or type points × quantity, including quantity-task bonuses) and move to approved points on approval — an admin’s adjusted figure still wins.',
    ],
  },
  {
    version: 'v1.6.1',
    title: 'A Livelier Pool',
    highlights: [
      'New loader: two layers of water roll past each other, ripples from both sides meet and splash beside the ✓ buoy, and the buoy dips with the hit.',
      'The thin wave strip is now a smooth, slowly rolling wave. Reduced motion shows a calm, still pool.',
    ],
  },
  {
    version: 'v1.6.0',
    title: 'Works offline',
    highlights: [
      'Offline mode: after one visit the app opens without a connection, and you stay signed in (your last profile is kept on this device, never a password, and removed on sign-out).',
      'Pages you’ve opened show their last saved data while offline.',
      'Logs made offline are kept on this device (evidence files too) and sent automatically when the connection is back, in order; each is recorded once even if it’s sent twice. A bar at the top shows when you’re offline and what’s waiting, with Send now.',
      'Saved logs only ever go out under the person who made them. If the server won’t accept one (for example the day has closed), it stays with the reason so you can discard it.',
      'The app can be installed to a phone’s home screen.',
    ],
  },
  {
    version: 'v1.5.0',
    title: 'Task links, Workpool’s own Drive folder and Google Sheet',
    highlights: [
      'Share a task: admins (Manage tab) and workers (My tasks) can copy or WhatsApp a link to any task. The person it’s assigned to opens it ready to log.',
      'Ask for review: after logging, a worker can send their admin a link that opens that exact log first on the Review tab.',
      'Workpool’s own Google Sheet, “Workpool - All Boards”, separate from TestPool’s: each board gets Leaderboard, Logs and Months tabs. Send it from the Manage tab; it then updates itself after approvals.',
      'Proof files now go to Workpool’s own top-level Drive folder (Workpool / board / person). Same company Google account as TestPool.',
      'The company Google Drive card is on the Workpool home and says clearly when Drive is not connected, and what that pauses.',
    ],
  },
  {
    version: 'v1.4.0',
    title: 'Workpool’s own home, profile and guide',
    highlights: [
      'A proper Workpool home, built like the TestPool admin home: your company card with New board, My profile and a box to paste an invite link; this period at a glance (boards, points earned, waiting for review, active today); and every board as a card with Open, Review, Copy invite and WhatsApp.',
      'Staff get their own version: points, best rank, streak and logs waiting for review across their boards, and a “My tasks” button.',
      'Admins manage everything from Workpool: staff (add, import, add to a board, remove), other admins and the company WhatsApp numbers. Only the company’s accounts and details are shared with TestPool.',
      'My profile inside Workpool (name, avatar, WhatsApp for admins), and a “How Workpool works” guide for admins and staff.',
      'Workpool’s menus stay in Workpool: Home, Guide and Profile on phones; Home and How it works on desktop.',
      'The account menu (now on phones too) switches between TestPool and Workpool and shows which one you are in.',
    ],
  },
  {
    version: 'v1.3.0',
    title: 'Earn points for work done: Workpool’s own name, links and look',
    highlights: [
      'New name, new links: Workpool lives at /workpool (boards at /workpool/boards, invites at /workpool/join/<code>). Every older link still works and moves you to the new one.',
      'Its own logo (a tick floating on ripples), its own loading animation (a ✓ buoy bobbing on ripples), its own tab icon and its own link preview when shared.',
      'Reviewer link: send a manager or another admin a link (copy or WhatsApp) that opens the board’s Review tab after they sign in. “Ask someone to review” sits on the Review tab too.',
      'Invite links can be sent on WhatsApp in one tap.',
      'Departments per board: add, rename or remove them in board settings, set each person’s department under People, give tasks to whole departments, and see department totals on the leaderboard. Tasks follow people when they move department.',
      'Quantity tasks: set a target (e.g. “Resolve 10 tickets”). People log how many they did each time, earn points for each one, and an optional bonus lands when the target is approved.',
      'Add several tasks at once: one per line, sharing the same points, people and settings.',
      'Proof can now be files: attach photos, screenshots or documents (saved to the company Google Drive) as well as, or instead of, a link. Still optional unless the task needs proof.',
      'Screenshots on the Workpool page and sign-in are smaller.',
    ],
  },
  {
    version: 'v1.2.3',
    title: 'Whole Screenshots, Smaller; Sign-In Links Stay In Workpool',
    highlights: [
      'Display pictures now shrink as a whole (width-capped, nothing cropped) so the entire app screen is still visible at a smaller ratio.',
      'The Workpool logo links on the sign-in and landing pages now stay inside Workpool; “Back to website” / “TestPool website” remain the only exits to the main site.',
    ],
  },
  {
    version: 'v1.2.2',
    title: 'Landing First, Then Sign-In',
    highlights: [
      'Opening Workpool while signed out now lands on the Workpool page first; its buttons lead into sign-in (or straight to sign-up), and you return to the exact board you meant to open afterwards.',
    ],
  },
  {
    version: 'v1.2.1',
    title: 'Smaller Display Pictures',
    highlights: [
      'Board screenshots on the Workpool landing and sign-in pages are height-capped so they display smaller and the text stays the focus.',
    ],
  },
  {
    version: 'v1.2.0',
    title: 'Its Own Site, Sign-In And Story',
    highlights: [
      'Workpool leaves the campaign pages: its boards and scores are no longer embedded in the QA Testing homes. It now has its own link (/workpool), its own sign-in page with a back-to-website link, and its own narrative landing.',
      'Deep links to boards while signed out land on the Workpool sign-in and return to the board afterwards; invite links keep working.',
    ],
  },
  {
    version: 'v1.1.0',
    title: 'Workpool on the company home',
    highlights: [
      'The admin home has a “Campaigns | Workpool” switch: every board as a card with dates, people and how many logs wait for review, plus Open, Review and Copy invite.',
      'Staff see “My Workpool” on their home: points, rank and streak for each board.',
      'Workpool is its own section with its own menu, reached from the website and the company home.',
      'Labelled company WhatsApp numbers (up to 5, e.g. “Daily reports”, “IT support”): staff chat with the right number straight from their board and home.',
    ],
  },
  {
    version: 'v1.0.0',
    title: 'Workpool launches',
    highlights: [
      'Boards at /work: admins create a board from a template; everyone in the company is on it automatically.',
      'My tasks: today’s checklist on the phone, one tap to mark a task done with an optional proof link, plus “Log other work”.',
      'Review: approve (with a points override), ask for a fix, or reject with a note.',
      'Leaderboard for this month with levels, streaks and badges, plus every past month’s saved totals.',
      'Manage: assign one-off or recurring tasks to everyone or chosen people, invite link, people and board settings.',
      'Invite links at /w/<code> show a preview before sign-in and bring people back to join after.',
    ],
  },
  {
    version: 'v0.1.0',
    title: 'Engine',
    highlights: [
      'Company-based boards, assigned tasks, logs and reviews stored one document per item, with points updated in transactions.',
      'Monthly (or weekly) totals saved automatically after a short review grace, so rewards can be given at month end.',
    ],
  },
];
