import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {addDaysToDateStr, formatCurrencyExact, getLocalDateString, isLogCounted} from './calculate.ts';
import {LOG_STAGE_LABEL, logStage, makeKeyOfLog, qatLogDay, qatRowsForDay} from './qat.ts';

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
  'Remark',
  'Pts Earned',
  'Percentage Completion',
];

/** Every campaign day so far (or to the end), one row per tester per day. */
export function buildQatRows(campaign: Campaign, today: string = getLocalDateString()): (string | number)[][] {
  const last = campaign.endDate && campaign.endDate < today ? campaign.endDate : today;
  const rows: (string | number)[][] = [QAT_SHEET_HEADER];
  for (let d = campaign.startDate, n = 0; d <= last && n < 400; d = addDaysToDateStr(d, 1), n++) {
    for (const r of qatRowsForDay(campaign, d)) {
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
        r.remark,
        r.points,
        r.completion === null ? '' : `${r.completion}%`,
      ]);
    }
  }
  return rows;
}

/** Every imported or assigned test case with who has it and where it stands. */
export function buildCaseRows(campaign: Campaign): (string | number)[][] {
  const rows: (string | number)[][] = [
    ['Case ID', 'Title', 'Module', 'Priority', 'Tester', 'Assigned On', 'Source', 'Source document', 'Checked against document', 'Quote from document', 'Status', 'Done On', 'Log #'],
  ];
  for (const t of campaign.testers) {
    const tasks = campaign.assignments?.[t.id]?.tasks ?? [];
    if (!tasks.length) continue;
    const mine = campaign.logs
      .filter((l) => l.testerId === t.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    // Same lookup as the QAT sheet, saved task.logId links included, so this
    // tab and the QAT tab never disagree on whether a case is done.
    const keyOf = makeKeyOfLog(tasks);
    for (const task of tasks) {
      const key = `task:${task.id}`;
      const logs = mine.filter((l) => keyOf(l) === key);
      const done = logs.find((l) => isLogCounted(l));
      const waiting = logs.find((l) => l.reviewStatus === 'pending');
      const sent = logs.find((l) => l.reviewStatus === 'changes');
      // Status follows the campaign's QAT counting setting: with
      // qatDoneWhenLogged a logged case is already Done (approval shown
      // alongside); otherwise Done means approved, as before.
      const firstLogged = logs.find((l) => l.reviewStatus !== 'rejected');
      const whenLogged = campaign.qatDoneWhenLogged === true;
      const status = whenLogged
        ? !firstLogged
          ? 'To do'
          : done
            ? 'Done — approved'
            : waiting
              ? 'Done — in review'
              : sent
                ? 'Done — sent back'
                : 'Done'
        : done
          ? 'Done'
          : waiting
            ? 'Waiting review'
            : sent
              ? 'Sent back'
              : 'To do';
      const doneLog = whenLogged ? firstLogged : done;
      rows.push([
        task.caseId || '',
        task.title,
        task.module || '',
        task.priority || '',
        t.name,
        task.assignedOn || campaign.startDate,
        task.source === 'import' ? 'Imported' : 'Assigned',
        campaign.importHistory?.find((r) => r.id === task.importId)?.document ?? '',
        (() => {
          const r = campaign.importHistory?.find((x) => x.id === task.importId);
          return r ? (r.verified ? 'Yes' : 'No') : '';
        })(),
        task.quote ?? '',
        status,
        doneLog ? qatLogDay(campaign, tasks, keyOf, doneLog) : '',
        (doneLog ?? waiting ?? sent)?.testCaseId || '',
      ]);
    }
  }
  return rows;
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
      'Cases Logged',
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
      '',
      'Test Priority:',
      'See row',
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
      'Module Name',
      'Release Version',
      'Test Designed by',
      'Test Designed date',
      'Test Executed by',
      'Test Execution date',
      'Pre-condition',
      'Dependencies',
      'Test Priority',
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
      l.moduleName || campaign.moduleName || '',
      l.releaseVersion || campaign.releaseVersion || '',
      l.testDesignedBy || l.testerName,
      l.testDesignedDate || l.date,
      l.testerName,
      l.date,
      l.prerequisite,
      l.dependencies || '',
      l.priority,
      l.severity,
      l.isDuplicate ? 'YES' : 'NO',
      l.xp,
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
  ];

  return {payoutsRows, logRows, rulesRows, qatRows: buildQatRows(campaign), caseRows: buildCaseRows(campaign)};
}
