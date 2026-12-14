import type {
  Campaign,
  CampaignSummary,
  TestLog,
  TesterStanding,
} from '../types/testpool.ts';
import {formatCurrencyExact} from './calculate.ts';

type JsPdfInstance = InstanceType<(typeof import('jspdf'))['jsPDF']>;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const WIDTH = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 16;

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'campaign'
  );
}

function driveUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

class Writer {
  y = 16;
  constructor(readonly doc: JsPdfInstance) {}

  ensure(height: number): void {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = 16;
    }
  }

  para(
    text: string,
    opts: {size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number} = {},
  ): void {
    const {size = 10, bold = false, color = [30, 41, 59], gap = 1.5, indent = 0} = opts;
    const doc = this.doc;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text || '—', WIDTH - indent) as string[];
    const lh = size * 0.52;
    for (const line of lines) {
      this.ensure(lh + 1);
      doc.text(line, MARGIN + indent, this.y);
      this.y += lh;
    }
    this.y += gap;
  }

  kv(label: string, value: string | number | undefined): void {
    if (value === undefined || value === '') return;
    this.para(`${label}: ${value}`, {size: 9.5});
  }

  link(url: string, label?: string): void {
    const doc = this.doc;
    if (label) {
      this.para(label, {size: 9.5, bold: true, color: [2, 90, 160], gap: 0.5});
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(2, 90, 160);
    const lines = doc.splitTextToSize(url, WIDTH) as string[];
    for (const line of lines) {
      this.ensure(6);
      doc.text(line, MARGIN, this.y);
      doc.link(MARGIN, this.y - 3.4, doc.getTextWidth(line), 4.4, {url});
      this.y += 4.7;
    }
    this.y += 1.5;
    doc.setTextColor(30, 41, 59);
  }

  heading(text: string): void {
    this.ensure(12);
    this.y += 3;
    this.para(text, {size: 13, bold: true, color: [15, 23, 42], gap: 2});
  }
}

function fmtMoney(campaign: Campaign, n: number): string {
  return formatCurrencyExact(n, campaign.currency);
}

function sharingLabel(campaign: Campaign): string {
  return campaign.sharingMode === 'manual_percent'
    ? 'Manual % split'
    : campaign.sharingMode === 'manual_amount'
      ? 'Manual amounts'
      : 'Automatic formula';
}

function evidenceLinks(log: TestLog): {label: string; url: string}[] {
  const out: {label: string; url: string}[] = [];
  if (log.screenshotUrl && !log.screenshotUrl.startsWith('data:image/')) {
    out.push({
      label: log.evidenceMeta?.name
        ? `Evidence — ${log.evidenceMeta.name}`
        : 'Evidence',
      url: log.screenshotUrl,
    });
  } else if (log.screenshotUrl.startsWith('data:image/')) {
    out.push({label: 'Evidence — inline image (in TestPool)', url: ''});
  }
  for (const f of (log.evidenceFiles || []).slice(1)) {
    out.push({label: `Evidence — ${f.name || 'file'}`, url: driveUrl(f.fileId)});
  }
  // Link-only logs may have just files without a usable primary URL.
  if (out.length === 0 && log.evidenceFiles?.length) {
    for (const f of log.evidenceFiles) {
      out.push({label: `Evidence — ${f.name || 'file'}`, url: driveUrl(f.fileId)});
    }
  }
  return out;
}

function writeLog(w: Writer, campaign: Campaign, log: TestLog): void {
  w.ensure(14);
  w.para(
    `${log.testCaseId} · ${log.testResult} · ${log.severity} · ${
      log.isDuplicate ? 'Duplicate' : 'Original'
    }${log.severity === 'Improvement' && log.accepted ? ' · Accepted' : ''} · ${log.xp} pts`,
    {size: 11, bold: true, gap: 1},
  );
  w.kv('Title', log.testTitle || log.description);
  w.kv('Date', `${log.date} (Day ${log.dayNumber})`);
  w.kv('Module / Release', `${log.moduleName || campaign.moduleName || '—'} · ${log.releaseVersion || campaign.releaseVersion || '—'}`);
  w.kv('Priority', log.priority);
  w.kv('Designed by', `${log.testDesignedBy || log.testerName} (${log.testDesignedDate || log.date})`);
  w.kv('Executed by', log.testerName);
  w.kv('Test Summary', log.description);
  w.kv('Pre-condition', log.prerequisite);
  w.kv('Dependencies', log.dependencies);
  w.kv('Test Steps', log.steps);
  w.kv('Test Data', log.inputs);
  w.kv('Expected Result', log.expectedOutput);
  w.kv('Post-condition', log.postCondition);
  w.kv('Actual Result', log.actualOutput);
  w.kv('Device / Browser', log.device);
  w.kv('Comments', log.comments);
  w.kv('Evidence Shows', log.evidenceNote);
  for (const cf of campaign.customFields ?? []) {
    w.kv(cf.label, log.customValues?.[cf.id]);
  }
  if (log.adminComment) {
    w.kv(
      'Admin Response',
      `${log.adminComment}${log.adminCommentBy ? ` — ${log.adminCommentBy}` : ''}`,
    );
  }
  w.kv('Submitted', log.createdAt);
  const links = evidenceLinks(log);
  if (links.length > 0) {
    w.para('Evidence links:', {size: 9.5, bold: true, gap: 0.5});
    for (const l of links) {
      if (l.url) w.link(l.url, l.label);
      else w.para(l.label, {size: 9.5});
    }
  }
  w.y += 3;
}

function writeTesterGroup(
  w: Writer,
  campaign: Campaign,
  standing: TesterStanding | null,
  testerName: string,
  testerId: string,
): void {
  const logs = campaign.logs
    .filter((l) => l.testerId === testerId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  w.heading(
    standing
      ? `${testerName} — Rank #${standing.rank} · ${standing.totalXp} pts · ${logs.length} submissions`
      : `${testerName} — ${logs.length} submissions`,
  );
  if (standing) {
    w.kv('Days logged', `${standing.daysLogged}`);
    w.kv(
      'Payout breakdown',
      `Daily pot ${fmtMoney(campaign, standing.participationMoney)} + Bonus ${fmtMoney(campaign, standing.performanceShare)} = ${fmtMoney(campaign, standing.roundedPayout)} (exact ${fmtMoney(campaign, standing.totalEarnings)})`,
    );
    w.kv('Bonus targets', standing.qualifiesForPerformance ? 'Reached' : 'Not reached');
  }

  const assignment = campaign.assignments?.[testerId];
  if (assignment && (assignment.note.trim() || assignment.tasks.length > 0)) {
    w.para('Assignment:', {size: 10, bold: true, gap: 0.5});
    if (assignment.note.trim()) w.kv('Note', assignment.note);
    for (const t of assignment.tasks) {
      w.kv('Task', `${t.title}${t.details ? ` — ${t.details}` : ''}${t.logId ? ' (logged)' : ''}`);
      for (const f of t.files || []) {
        w.link(driveUrl(f.id), `Attachment — ${f.name}`);
      }
    }
  }

  if (logs.length === 0) {
    w.para('No submissions from this tester.', {size: 9.5, color: [100, 116, 139]});
    return;
  }
  for (const log of logs) {
    writeLog(w, campaign, log);
  }
}

function buildReport(
  doc: JsPdfInstance,
  campaign: Campaign,
  summary: CampaignSummary,
  onlyTesterId: string | null,
): void {
  const w = new Writer(doc);
  const money = (n: number) => fmtMoney(campaign, n);

  w.para(
    onlyTesterId
      ? `TestPool Tester Report — ${campaign.name}`
      : `TestPool Submissions Report — ${campaign.name}`,
    {size: 17, bold: true, gap: 2},
  );
  w.kv('Company', campaign.companyName || resolveOwner(campaign));
  w.kv('Campaign', campaign.name);
  w.kv('Owner', campaign.ownerName);
  w.kv('Project / Module', `${campaign.projectName || campaign.name} · ${campaign.moduleName || '—'}`);
  w.kv('Dates', `${campaign.startDate} to ${campaign.endDate}`);
  w.kv('Prize pool', money(campaign.totalPool));
  w.kv('Sharing mode', sharingLabel(campaign));
  w.kv('Rules version', `v${campaign.version ?? 1}`);
  w.kv('Generated', new Date().toLocaleString());
  w.kv('Total submissions', `${campaign.logs.length}`);
  const p = campaign.pointsConfig;
  w.kv(
    'Points',
    `Critical ${p.criticalFull} (dup ${p.criticalDup}) · Major ${p.majorFull} (dup ${p.majorDup}) · Minor ${p.minorFull} (dup ${p.minorDup}) · Improvement ${p.improvementFull} (dup ${p.improvementDup}) · Pass ${p.pass}`,
  );

  if (!onlyTesterId) {
    w.heading('Standings summary');
    if (summary.standings.length === 0) {
      w.para('No testers yet.', {size: 10});
    } else {
      for (const s of summary.standings) {
        w.para(
          `#${s.rank} ${s.tester.name} — ${s.totalXp} pts · ${s.daysLogged} days · ${s.casesCount} logs · Daily ${money(s.participationMoney)} + Bonus ${money(s.performanceShare)} = ${money(s.roundedPayout)}`,
          {size: 9.5, gap: 0.8},
        );
      }
    }
  }

  if (campaign.testerInfo && (campaign.testerInfo.notes.trim() || campaign.testerInfo.links.length || campaign.testerInfo.files?.length)) {
    w.heading('Info for testers');
    if (campaign.testerInfo.notes.trim()) w.para(campaign.testerInfo.notes, {size: 10});
    for (const l of campaign.testerInfo.links) {
      w.link(l.url, l.label || l.url);
    }
    for (const f of campaign.testerInfo.files || []) {
      w.link(driveUrl(f.id), `Attachment — ${f.name}`);
    }
  }

  w.heading(onlyTesterId ? 'Submissions' : 'All submissions by tester');
  const groups = onlyTesterId
    ? summary.standings.filter((s) => s.tester.id === onlyTesterId)
    : summary.standings;
  for (const s of groups) {
    writeTesterGroup(w, campaign, s, s.tester.name, s.tester.id);
  }
  if (!onlyTesterId) {
    const known = new Set(summary.standings.map((s) => s.tester.id));
    const orphanIds = [
      ...new Set(
        campaign.logs.filter((l) => !known.has(l.testerId)).map((l) => l.testerId),
      ),
    ];
    for (const tid of orphanIds) {
      const name =
        campaign.logs.find((l) => l.testerId === tid)?.testerName || 'Unknown tester';
      writeTesterGroup(w, campaign, null, name, tid);
    }
    if (campaign.logs.length === 0) {
      w.para('No submissions yet.', {size: 10});
    }
  } else if (groups.length === 0) {
    const name =
      campaign.testers.find((t) => t.id === onlyTesterId)?.name || 'Tester';
    writeTesterGroup(w, campaign, null, name, onlyTesterId);
  }
}

function resolveOwner(campaign: Campaign): string {
  return campaign.ownerName || '—';
}

function finish(doc: JsPdfInstance, campaignName: string, suffix: string): void {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 130, 145);
    doc.text(`TestPool — ${campaignName}`, MARGIN, PAGE_H - 10);
    const label = `Page ${i} of ${pages}`;
    doc.text(label, PAGE_W - MARGIN - doc.getTextWidth(label), PAGE_H - 10);
  }
  doc.save(`${slug(campaignName)}-${suffix}.pdf`);
}

/** Full-campaign submissions PDF (all testers, all fields, evidence links). */
export async function exportAllSubmissionsPdf(
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<void> {
  const {jsPDF} = await import('jspdf');
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  buildReport(doc, campaign, summary, null);
  finish(doc, campaign.name, 'all-submissions');
}

/** One tester's submissions PDF (their logs, assignment, evidence links). */
export async function exportTesterPdf(
  campaign: Campaign,
  summary: CampaignSummary,
  testerId: string,
): Promise<void> {
  const {jsPDF} = await import('jspdf');
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  buildReport(doc, campaign, summary, testerId);
  const tester =
    summary.standings.find((s) => s.tester.id === testerId)?.tester.name ||
    campaign.testers.find((t) => t.id === testerId)?.name ||
    'tester';
  finish(doc, campaign.name, `${slug(tester)}-submissions`);
}
