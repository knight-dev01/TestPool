import {FIX_STATUS_LABEL} from './fixStatus.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {addDaysToDateStr, calculateLogXp, formatCurrencyExact, getLocalDateString} from './calculate.ts';
import {LOG_STAGE_LABEL, type QatLedgerLog, logStage, qatLedger, qatRowsForDays} from './qat.ts';

/** Header of the QAT tab (and the QAT CSV in the campaign bundle). One canonical order everywhere. */
export const QAT_SHEET_HEADER = [
  'Date',
  'QAT Name',
  'QAT Count',
  'QAT Brought Forward',
  'Additions',
  'Available',
  'Logged',
  'Waiting Review',
  'QAT Done',
  'Own Cases',
  'Carried Forward',
  'Pass Count',
  'Fail Count',
  'Improvement Count',
  'Remark',
  'Pts Earned',
  'Percentage Completion',
  // Running totals up to that day, so each tester's newest row is where they stand now.
  'Done So Far',
  'Assigned Done So Far',
  'Pass So Far',
  'Fail So Far',
  'Improvement So Far',
  'Own Cases So Far',
  'Pts So Far',
];

/** Every campaign day so far (or to the end), one row per tester per day. */
export function buildQatRows(campaign: Campaign, today: string = getLocalDateString()): (string | number)[][] {
  // The server syncs on UTC, which can be a day behind the team's clock just
  // after midnight: never stop before the newest log or assignment.
  const latest = [
    today,
    ...campaign.logs.map((l) => l.date),
    ...Object.values(campaign.assignments ?? {}).flatMap((a) => (a?.tasks ?? []).map((t) => t.assignedOn ?? '')),
  ].reduce((a, b) => (b > a ? b : a));
  const last = campaign.endDate && campaign.endDate < latest ? campaign.endDate : latest;
  const rows: (string | number)[][] = [QAT_SHEET_HEADER];
  const days: string[] = [];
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
        r.completion === null ? '' : `${r.completion}%`,
        r.allDoneToDate,
        r.doneToDate,
        r.passToDate,
        r.failToDate,
        r.improvementToDate,
        r.extrasToDate,
        r.pointsToDate,
      ]);
    }
  }
  return rows;
}

/** Every imported or assigned test case with who has it and where it stands. */
export function buildCaseRows(campaign: Campaign): (string | number)[][] {
  const rows: (string | number)[][] = [
    ['Case ID', 'Title', 'Module', 'Tester', 'Assigned On', 'Source', 'Source document', 'Checked against document', 'Quote from document', 'Status', 'Result', 'Done On', 'Log #'],
  ];
  const whenLogged = campaign.qatDoneWhenLogged === true;
  for (const t of campaign.testers) {
    if (t.role === 'admin') continue;
    // The QAT ledger: the same lookup and the same day as the QAT tab, so a
    // case is Done here exactly when, and on the day, QAT counts it.
    const L = qatLedger(campaign, t.id);
    for (const task of L.tasks) {
      const key = `task:${task.id}`;
      const done = L.done.get(key);
      const approved = L.approved.get(key);
      const mine = L.logs.filter((e) => e.key === key);
      const waiting = mine.find((e) => e.log.reviewStatus === 'pending');
      const sent = mine.find((e) => e.log.reviewStatus === 'changes');
      const status = done
        ? whenLogged
          ? approved
            ? 'Done — approved'
            : 'Done — in review'
          : 'Done'
        : waiting
          ? 'Waiting review'
          : sent
            ? 'Sent back'
            : 'To do';
      const record = campaign.importHistory?.find((r) => r.id === task.importId);
      rows.push([
        task.caseId || '',
        task.title,
        task.module || '',
        t.name,
        task.assignedOn || campaign.startDate,
        task.source === 'import' ? 'Imported' : 'Assigned',
        record?.document ?? '',
        record ? (record.verified ? 'Yes' : 'No') : '',
        task.quote ?? '',
        status,
        done?.result ?? '',
        done?.day ?? '',
        (done?.log ?? waiting?.log ?? sent?.log)?.testCaseId || '',
      ]);
    }
  }
  return rows;
}

/** What a log counts as in QAT, for the Logs tab. */
function qatRoleLabel(e: QatLedgerLog | undefined, result: string): string {
  switch (e?.role) {
    case 'done':
      return `QAT Done — ${result}`;
    case 'own':
      return `Own case — ${result}`;
    case 'repeat':
      return 'Repeat — case already counted';
    case 'waiting':
      return 'Waiting review — not counted yet';
    case 'sentBack':
      return 'Sent back — not counted';
    case 'rejected':
      return 'Rejected — not counted';
    default:
      return 'Not in QAT (admin)';
  }
}

/**
 * The rows written to the Payouts, Logs and Rules tabs. Shared by the browser
 * (creating a sheet) and the server (auto-sync), so both write the same sheet.
 */
export function buildSheetValues(campaign: Campaign, summary: CampaignSummary) {
  const sharingMode = campaign.sharingMode || 'auto';
  const sharingLabel =
    sharingMode === 'manual_percent'
      ? 'Manual % Split'
      : sharingMode === 'manual_amount'
        ? 'Manual Amounts'
        : 'Automatic Formula';

  const payoutsRows: (string | number)[][] = [
    [
      'Rank',
      'Tester',
      'Role',
      'Days Logged',
      'Approved Logs',
      'Total Points',
      `Daily Allowance (${campaign.currency})`,
      'Share %',
      `Performance Share (${campaign.currency})`,
      `Exact Total (${campaign.currency})`,
      `Rounded Payout (${campaign.currency})`,
      'Calculation Mode',
    ],
    ...summary.standings.map((s) => [
      s.rank,
      s.tester.name,
      s.tester.role,
      s.daysLogged,
      s.casesCount,
      s.totalXp,
      Math.round(s.participationMoney),
      typeof s.manualSharePercent === 'number'
        ? `${s.manualSharePercent}%`
        : 'Auto',
      Math.round(s.performanceShare),
      Math.round(s.totalEarnings),
      s.roundedPayout,
      sharingLabel,
    ]),
  ];

  const sortedLogs = [...campaign.logs].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const latestLog = sortedLogs[sortedLogs.length - 1];
  // Each log's QAT day and what it counts as, from the same ledger as the QAT tab.
  const ledgerByLog = new Map<string, QatLedgerLog>();
  for (const t of campaign.testers) {
    if (t.role === 'admin') continue;
    for (const e of qatLedger(campaign, t.id).logs) ledgerByLog.set(e.log.id, e);
  }
  const customFields = campaign.customFields ?? [];

  const logRows: (string | number)[][] = [
    [
      'TestPool',
      'Project Name:',
      campaign.projectName || campaign.name,
      '',
      'Test Designed by:',
      latestLog?.testDesignedBy || campaign.ownerName,
      '',
      'Pre-condition',
      latestLog?.prerequisite || 'See row',
    ],
    [
      '',
      'Module Name:',
      campaign.moduleName || latestLog?.moduleName || '—',
      '',
      'Test Designed date:',
      latestLog?.testDesignedDate || campaign.startDate,
      '',
      'Dependencies:',
      latestLog?.dependencies || 'See row',
    ],
    [
      '',
      'Release Version:',
      campaign.releaseVersion || latestLog?.releaseVersion || 'v1.0',
      '',
      'Campaign Config:',
      `v${campaign.version ?? 1}`,
    ],
    [
      '',
      'Shared Evidence Drive:',
      campaign.googleDriveFolderUrl || 'Individual Drive links',
      '',
      'Test Execution date:',
      `${campaign.startDate} to ${campaign.endDate}`,
    ],
    [],
    [
      'Test Case#',
      'Test Title',
      'Test Summary',
      'Test Steps',
      'Test Data',
      'Expected Result',
      'Post-condition',
      'Actual Result',
      'Status',
      'Review Status',
      'Fix Status',
      'Gap Register',
      'QAT Day',
      'Counts in QAT as',
      'Module Name',
      'Release Version',
      'Test Designed by',
      'Test Designed date',
      'Test Executed by',
      'Test Execution date',
      'Pre-condition',
      'Dependencies',
      'Severity',
      'Duplicate',
      'Points',
      'Google Drive Evidence',
      'Evidence Shows',
      'Log Version',
      ...customFields.map((cf) => cf.label),
      'Submitted At',
    ],
    ...sortedLogs.map((l) => [
      l.testCaseId,
      l.testTitle || '',
      l.description,
      l.steps,
      l.inputs,
      l.expectedOutput,
      l.postCondition || '',
      l.actualOutput,
      l.testResult,
      LOG_STAGE_LABEL[logStage(l)],
      l.fixStatus ? FIX_STATUS_LABEL[l.fixStatus] : '',
      l.gap ? `${l.gap.phase ? `Phase ${l.gap.phase}: ` : ''}${l.gap.ref}` : l.testResult === 'Fail' ? 'Not in register' : '',
      ledgerByLog.get(l.id)?.day ?? '',
      qatRoleLabel(ledgerByLog.get(l.id), l.testResult === 'Pass' ? 'Pass' : l.severity === 'Improvement' ? 'Improvement' : 'Fail'),
      l.moduleName || campaign.moduleName || '',
      l.releaseVersion || campaign.releaseVersion || '',
      l.testDesignedBy || l.testerName,
      l.testDesignedDate || l.date,
      l.testerName,
      l.date,
      l.prerequisite,
      l.dependencies || '',
      l.severity,
      l.isDuplicate ? 'YES' : 'NO',
      calculateLogXp(l.testResult, l.severity, l.isDuplicate, campaign.pointsConfig, l.manualXp),
      [
        l.screenshotUrl || '',
        ...((l.evidenceFiles || []).slice(1).map((f) =>
          f.fileId
            ? `https://drive.google.com/file/d/${encodeURIComponent(f.fileId)}/view`
            : '',
        )),
      ]
        .filter(Boolean)
        .join(' '),
      l.evidenceNote || '',
      `v${l.version ?? 1}`,
      ...customFields.map((cf) => l.customValues?.[cf.id] ?? ''),
      l.createdAt,
    ]),
  ];

  const p = campaign.pointsConfig;
  const rulesRows: (string | number)[][] = [
    ['Setting', 'Value'],
    ['Campaign Name', campaign.name],
    ['Campaign Version', `v${campaign.version ?? 1}`],
    ['Project Name', campaign.projectName || campaign.name],
    ['Module Name', campaign.moduleName || '—'],
    ['Release Version', campaign.releaseVersion || 'v1.0'],
    ['Shared Evidence Drive', campaign.googleDriveFolderUrl || 'Not linked'],
    ['Custom Fields Count', customFields.length],
    ['Sharing Mode', sharingLabel],
    ['Invite Code', campaign.inviteCode],
    ['Dates', `${campaign.startDate} to ${campaign.endDate}`],
    ['Team Pool (Offline)', formatCurrencyExact(campaign.totalPool, campaign.currency)],
    [
      'Daily Allowance',
      campaign.allowanceMode === 'shared' && (campaign.dailyPot ?? 0) > 0
        ? `${formatCurrencyExact(campaign.dailyPot ?? 0, campaign.currency)} daily pot, shared by that day's loggers`
        : formatCurrencyExact(campaign.dailyRate, campaign.currency),
    ],
    [
      'Max Participation',
      formatCurrencyExact(campaign.maxParticipation, campaign.currency),
    ],
    ['Full-Sprint Bonus Pts', campaign.streakBonus],
    ['Min Days to Qualify', campaign.minDaysToQualify],
    ['Rounding Step', campaign.roundingStep],
    ['Critical (Full / Dup)', `${p.criticalFull} / ${p.criticalDup}`],
    ['Major (Full / Dup)', `${p.majorFull} / ${p.majorDup}`],
    ['Improvement (Full / Dup)', `${p.improvementFull} / ${p.improvementDup}`],
    ['Minor (Full / Dup)', `${p.minorFull} / ${p.minorDup}`],
    ['Pass Pts', p.pass],
    ['Evidence required for Pass cases', campaign.requireEvidenceForPass === false ? 'No (optional for Pass)' : 'Yes'],
    ['QAT Done counts', campaign.qatDoneWhenLogged === true ? 'When logged' : 'When approved'],
    ['QAT Pts Earned counts', campaign.qatPointsWhenSubmitted === true ? 'When submitted (not final)' : 'When approved'],
    ['QAT Pass / Fail / Improvement', 'Per case: each case in QAT Done or Own Cases, by its counting log. They add up to QAT Done + Own Cases each day'],
    ['QAT days', 'Work dated before the start counts on day one, after the end on the last day; the Logs tab shows each log’s QAT Day'],
  ];

  return {payoutsRows, logRows, rulesRows, qatRows: buildQatRows(campaign), caseRows: buildCaseRows(campaign)};
}
