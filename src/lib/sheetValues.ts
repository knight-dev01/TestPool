import type {Campaign, CampaignSummary} from '../types/testpool.ts';
import {formatCurrencyExact} from './calculate.ts';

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
  ];

  return {payoutsRows, logRows, rulesRows};
}
