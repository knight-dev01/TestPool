/**
 * Everything about a campaign in one download (.zip): payouts, every log, the
 * daily QAT sheet, the test cases, day-by-day activity, evidence links, the
 * full submissions PDF and the raw data. Meant for when a campaign ends.
 */
import {getLocalDateString} from './calculate.ts';
import {buildAllSubmissionsPdfBlob} from './pdfExport.ts';
import {buildSheetValues} from './sheetValues.ts';
import {makeZip, type ZipEntry} from './zip.ts';
import type {Campaign, CampaignSummary} from '../types/testpool.ts';

const csv = (rows: (string | number | null | undefined)[][]) =>
  // BOM so Excel opens accents and ₦ correctly.
  '﻿' +
  rows
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'campaign';

export async function buildCampaignBundle(campaign: Campaign, summary: CampaignSummary): Promise<{blob: Blob; name: string}> {
  const {payoutsRows, logRows, rulesRows, qatRows, caseRows} = buildSheetValues(campaign, summary);

  const activity: (string | number)[][] = [['Date', 'Time', 'Type', 'Who', 'What', 'Proof']];
  const entries = [
    ...campaign.logs.map((l) => ({
      at: l.createdAt,
      type: 'Submission',
      who: l.testerName,
      what: `${l.testCaseId} · ${l.testTitle || l.description} (${l.testResult}${l.severity && l.severity !== 'None' ? ` · ${l.severity}` : ''}) · ${l.reviewStatus ?? 'approved'}`,
      proof: l.screenshotUrl && /^https?:\/\//.test(l.screenshotUrl) ? l.screenshotUrl : '',
    })),
    ...(campaign.notifications ?? [])
      .filter((n) => n.type !== 'evidence_added')
      .map((n) => ({at: n.createdAt, type: 'Update', who: n.actorName, what: n.message, proof: n.driveUrl || ''})),
  ].sort((a, b) => a.at.localeCompare(b.at));
  for (const e of entries) {
    const d = new Date(e.at);
    activity.push([getLocalDateString(d), d.toLocaleTimeString(), e.type, e.who, e.what, e.proof]);
  }

  const evidence: (string | number)[][] = [['Log #', 'Tester', 'Day', 'Title', 'Evidence link', 'Drive file IDs']];
  for (const l of campaign.logs) {
    const ids = [...(l.evidenceFiles ?? []).map((f) => f.fileId), ...(l.evidenceFileId ? [l.evidenceFileId] : [])];
    evidence.push([l.testCaseId, l.testerName, l.date, l.testTitle || '', l.screenshotUrl || '', [...new Set(ids)].join(' ')]);
  }

  const exportedAt = new Date();
  const testers = campaign.testers.filter((t) => t.role !== 'admin');
  const readme = [
    `TestPool campaign bundle: ${campaign.name}`,
    `Dates: ${campaign.startDate} to ${campaign.endDate}`,
    `Exported: ${exportedAt.toLocaleString()}`,
    `Testers: ${testers.length} · Logs: ${campaign.logs.length}`,
    '',
    'Files',
    '  payouts.csv        final standings and payouts',
    '  logs.csv           every submitted log with all fields',
    '  qat-daily.csv      the QAT sheet, one row per tester per day',
    '  test-cases.csv     every imported/assigned test case and its status',
    '  activity.csv       day-by-day submissions and campaign changes',
    '  evidence.csv       evidence links and Google Drive file IDs per log',
    '  rules.csv          the campaign rules and point values',
    '  all-submissions.pdf  the full submissions report',
    '  campaign.json      the raw campaign data',
    '',
    'Evidence files themselves stay in the company Google Drive (TestPool folder); the links above open them.',
  ].join('\r\n');

  const files: ZipEntry[] = [
    {name: 'README.txt', data: readme},
    {name: 'payouts.csv', data: csv(payoutsRows)},
    {name: 'logs.csv', data: csv(logRows)},
    {name: 'qat-daily.csv', data: csv(qatRows)},
    {name: 'test-cases.csv', data: csv(caseRows)},
    {name: 'activity.csv', data: csv(activity)},
    {name: 'evidence.csv', data: csv(evidence)},
    {name: 'rules.csv', data: csv(rulesRows)},
    {name: 'campaign.json', data: JSON.stringify(campaign, null, 2)},
  ];
  try {
    const pdf = await buildAllSubmissionsPdfBlob(campaign, summary);
    files.splice(8, 0, {name: 'all-submissions.pdf', data: new Uint8Array(await pdf.arrayBuffer())});
  } catch {
    // The PDF is a bonus; the CSVs and data still make a complete bundle.
  }
  return {blob: makeZip(files, exportedAt), name: `${slug(campaign.name)}-bundle-${getLocalDateString(exportedAt)}.zip`};
}
