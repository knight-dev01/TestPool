import type {
  Campaign,
  CampaignSummary,
  TestLog,
  TesterStanding,
} from '../types/testpool.ts';
import {formatCurrencyExact, formatDuration} from './calculate.ts';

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
  toc: {title: string; page: number}[] = [];
  constructor(readonly doc: JsPdfInstance) {}

  ensure(height: number): void {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = 16;
    }
  }

  newPage(): void {
    this.doc.addPage();
    this.y = 16;
  }

  rule(): void {
    this.ensure(4);
    this.doc.setDrawColor(203, 213, 225);
    this.doc.setLineWidth(0.4);
    this.doc.line(MARGIN, this.y, PAGE_W - MARGIN, this.y);
    this.y += 3;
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

  /**
   * Bordered two-column label/value table. Rows split cleanly across pages;
   * optional per-row tint and clickable URL value.
   */
  table(rows: {label: string; value: string; tint?: [number, number, number]; url?: string}[]): void {
    const doc = this.doc;
    const LABEL_W = 42;
    const VALUE_X = MARGIN + LABEL_W;
    const VALUE_W = WIDTH - LABEL_W;
    const LH = 5;
    for (const row of rows) {
      if (!row.value) continue;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const labelLines = doc.splitTextToSize(row.label, LABEL_W - 4) as string[];
      const valueLines = doc.splitTextToSize(row.value || '—', VALUE_W - 4) as string[];
      let li = 0;
      let vi = 0;
      while (li < labelLines.length || vi < valueLines.length) {
        const fit = Math.max(1, Math.floor((BOTTOM - this.y - 1) / LH));
        const count = Math.min(
          Math.max(labelLines.length - li, valueLines.length - vi),
          fit,
        );
        const h = count * LH + 2;
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.3);
        doc.setFillColor(241, 245, 249);
        doc.rect(MARGIN, this.y, LABEL_W, h, 'FD');
        const vf = row.tint ?? [255, 255, 255];
        doc.setFillColor(vf[0], vf[1], vf[2]);
        doc.rect(VALUE_X, this.y, VALUE_W, h, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(51, 65, 85);
        labelLines.slice(li, li + count).forEach((line, idx) => {
          doc.text(line, MARGIN + 2, this.y + 4 + idx * LH);
        });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        if (row.url) doc.setTextColor(2, 90, 160);
        else doc.setTextColor(30, 41, 59);
        valueLines.slice(vi, vi + count).forEach((line, idx) => {
          const ly = this.y + 4 + idx * LH;
          doc.text(line, VALUE_X + 2, ly);
          if (row.url) {
            try {
              doc.link(VALUE_X + 2, ly - 3.4, doc.getTextWidth(line), 4.4, {url: row.url});
            } catch {
              // link overlay is progressive enhancement
            }
          }
        });
        doc.setTextColor(30, 41, 59);
        li += count;
        vi += count;
        this.y += h;
        if (li < labelLines.length || vi < valueLines.length) this.newPage();
      }
    }
    this.y += 2;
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
    this.toc.push({title: text, page: this.doc.getCurrentPageInfo().pageNumber});
    this.y += 3;
    this.para(text, {size: 13, bold: true, color: [15, 23, 42], gap: 1});
    this.rule();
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
  const doc = w.doc;
  w.ensure(12);
  // Dark header band for the submission.
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, w.y, WIDTH, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    `${log.testCaseId} · ${log.testResult} · ${log.severity} · ${
      log.isDuplicate ? 'Duplicate' : 'Original'
    }${log.severity === 'Improvement' && log.accepted ? ' · Accepted' : ''} · ${log.xp} pts`,
    MARGIN + 2,
    w.y + 6.2,
  );
  doc.setTextColor(30, 41, 59);
  w.y += 11;

  const rows: {label: string; value: string; tint?: [number, number, number]; url?: string}[] = [
    {label: 'Title', value: log.testTitle || log.description},
    {label: 'Date', value: `${log.date} (Day ${log.dayNumber})`},
    {
      label: 'Module / Release',
      value: `${log.moduleName || campaign.moduleName || '—'} · ${log.releaseVersion || campaign.releaseVersion || '—'}`,
    },
    {label: 'Priority', value: log.priority},
    {
      label: 'Designed by',
      value: `${log.testDesignedBy || log.testerName} (${log.testDesignedDate || log.date})`,
    },
    {label: 'Executed by', value: log.testerName},
    {label: 'Test Summary', value: log.description},
    {label: 'Pre-condition', value: log.prerequisite},
    {label: 'Dependencies', value: log.dependencies || '—'},
    {label: 'Test Steps', value: log.steps},
    {label: 'Test Data', value: log.inputs},
    {label: 'Expected Result', value: log.expectedOutput},
    {label: 'Post-condition', value: log.postCondition || '—'},
    {label: 'Actual Result', value: log.actualOutput},
    {label: 'Device / Browser', value: log.device || '—'},
    {label: 'Time Taken', value: formatDuration(log.durationSec) || '—'},
    {label: 'Comments', value: log.comments || '—'},
    {label: 'Evidence Shows', value: log.evidenceNote || '—'},
  ];
  for (const cf of campaign.customFields ?? []) {
    const v = log.customValues?.[cf.id];
    if (v) rows.push({label: cf.label, value: v});
  }
  if (log.adminComment) {
    rows.push({
      label: 'Admin Response',
      value: `${log.adminComment}${log.adminCommentBy ? ` — ${log.adminCommentBy}` : ''}`,
      tint: [255, 251, 235],
    });
  }
  if (log.testerReply) {
    rows.push({label: 'Tester Reply', value: log.testerReply, tint: [240, 249, 255]});
  }
  rows.push({label: 'Submitted', value: log.createdAt});
  for (const l of evidenceLinks(log)) {
    rows.push({label: 'Evidence', value: l.label, url: l.url || undefined, tint: [248, 250, 252]});
  }
  w.table(rows);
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
    w.table([
      {label: 'Rank', value: `#${standing.rank}`},
      {label: 'Points', value: `${standing.totalXp} pts`},
      {label: 'Days logged', value: `${standing.daysLogged}`},
      {label: 'Approved cases', value: `${standing.casesCount}`},
      {label: 'Daily pot', value: fmtMoney(campaign, standing.participationMoney)},
      {label: 'Bonus share', value: fmtMoney(campaign, standing.performanceShare)},
      {label: 'Exact total', value: fmtMoney(campaign, standing.totalEarnings)},
      {label: 'Payout', value: fmtMoney(campaign, standing.roundedPayout)},
      {
        label: 'Bonus targets',
        value: standing.qualifiesForPerformance ? 'Reached' : 'Not reached',
      },
    ]);
  }

  const assignment = campaign.assignments?.[testerId];
  if (assignment && (assignment.note.trim() || assignment.tasks.length > 0)) {
    w.para('Assignment:', {size: 10, bold: true, gap: 0.5});
    const aRows: {label: string; value: string; url?: string}[] = [];
    if (assignment.note.trim()) aRows.push({label: 'Note', value: assignment.note});
    for (const t of assignment.tasks) {
      aRows.push({
        label: 'Task',
        value: `${t.title}${t.details ? ` — ${t.details}` : ''}${t.logId ? ' (logged)' : ''}`,
      });
      for (const f of t.files || []) {
        aRows.push({label: 'Attachment', value: f.name, url: driveUrl(f.id)});
      }
    }
    w.table(aRows);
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
): Writer {
  const w = new Writer(doc);
  const money = (n: number) => fmtMoney(campaign, n);

  coverBand(
    w,
    onlyTesterId
      ? `TestPool Tester Report — ${campaign.name}`
      : `TestPool Submissions Report — ${campaign.name}`,
    `${campaign.companyName || resolveOwner(campaign)} · ${campaign.startDate} to ${campaign.endDate}`,
  );
  const p = campaign.pointsConfig;
  w.table([
    {label: 'Company', value: campaign.companyName || resolveOwner(campaign)},
    {label: 'Campaign', value: campaign.name},
    {label: 'Owner', value: campaign.ownerName},
    {
      label: 'Project / Module',
      value: `${campaign.projectName || campaign.name} · ${campaign.moduleName || '—'}`,
    },
    {label: 'Dates', value: `${campaign.startDate} to ${campaign.endDate}`},
    {label: 'Prize pool', value: money(campaign.totalPool)},
    {label: 'Sharing mode', value: sharingLabel(campaign)},
    {label: 'Rules version', value: `v${campaign.version ?? 1}`},
    {label: 'Generated', value: new Date().toLocaleString()},
    {label: 'Total submissions', value: `${campaign.logs.length}`},
    {
      label: 'Points',
      value: `Critical ${p.criticalFull} (dup ${p.criticalDup}) · Major ${p.majorFull} (dup ${p.majorDup}) · Minor ${p.minorFull} (dup ${p.minorDup}) · Improvement ${p.improvementFull} (dup ${p.improvementDup}) · Pass ${p.pass}`,
    },
  ]);

  if (!onlyTesterId) {
    w.heading('Standings summary');
    if (summary.standings.length === 0) {
      w.para('No testers yet.', {size: 10});
    } else {
      w.table(
        summary.standings.map((s, i) => ({
          label: `#${s.rank} ${s.tester.name}`,
          value: `${s.totalXp} pts · ${s.daysLogged} days · ${s.casesCount} approved logs · Daily ${money(s.participationMoney)} + Bonus ${money(s.performanceShare)} = ${money(s.roundedPayout)}`,
          tint: (i % 2 === 0
            ? [255, 255, 255]
            : [248, 250, 252]) as [number, number, number],
        })),
      );
    }
  }

  if (campaign.testerInfo && (campaign.testerInfo.notes.trim() || campaign.testerInfo.links.length || campaign.testerInfo.files?.length)) {
    w.heading('Info for testers');
    const infoRows: {label: string; value: string; url?: string}[] = [];
    if (campaign.testerInfo.notes.trim()) {
      infoRows.push({label: 'Notes', value: campaign.testerInfo.notes});
    }
    for (const l of campaign.testerInfo.links) {
      infoRows.push({label: 'Link', value: l.label || l.url, url: l.url});
    }
    for (const f of campaign.testerInfo.files || []) {
      infoRows.push({label: 'Attachment', value: f.name, url: driveUrl(f.id)});
    }
    w.table(infoRows);
  }

  w.heading(onlyTesterId ? 'Submissions' : 'All submissions by tester');
  const groups = onlyTesterId
    ? summary.standings.filter((s) => s.tester.id === onlyTesterId)
    : summary.standings;
  for (const s of groups) {
    w.newPage();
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
      w.newPage();
      writeTesterGroup(w, campaign, null, name, tid);
    }
    if (campaign.logs.length === 0) {
      w.para('No submissions yet.', {size: 10});
    }
  } else if (groups.length === 0) {
    const name =
      campaign.testers.find((t) => t.id === onlyTesterId)?.name || 'Tester';
    w.newPage();
    writeTesterGroup(w, campaign, null, name, onlyTesterId);
  }
  return w;
}

function resolveOwner(campaign: Campaign): string {
  return campaign.ownerName || '—';
}

/** Dark title band at the top of page 1 (or a standalone log PDF). */
function coverBand(w: Writer, title: string, subtitle: string): void {
  const doc = w.doc;
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, PAGE_W, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const titleLines = doc.splitTextToSize(title, WIDTH) as string[];
  let y = 11;
  for (const line of titleLines.slice(0, 2)) {
    doc.text(line, MARGIN, y);
    y += 7;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(subtitle, MARGIN, Math.min(y + 2, 27));
  doc.setTextColor(30, 41, 59);
  w.y = 38;
}

/**
 * Inserts a Contents page at the front with one-click links (and PDF
 * bookmarks/outline) to every recorded section. Recorded pages shift by one
 * because the contents page itself becomes page 1.
 */
function addContents(doc: JsPdfInstance, toc: {title: string; page: number}[], campaignName: string): void {
  if (toc.length === 0) return;
  const entries = toc.map((e) => ({title: e.title, page: e.page + 1}));
  doc.insertPage(1);
  doc.setPage(1);
  const w = new Writer(doc);
  coverBand(w, 'Contents', campaignName);
  for (const e of entries) {
    w.ensure(8);
    const label = e.title.length > 72 ? `${e.title.slice(0, 72)}…` : e.title;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text(label, MARGIN, w.y);
    const pg = String(e.page);
    doc.text(pg, PAGE_W - MARGIN - doc.getTextWidth(pg), w.y);
    try {
      doc.link(MARGIN, w.y - 3.6, WIDTH, 5, {pageNumber: e.page});
    } catch {
      // internal links are an enhancement; bookmarks below still navigate
    }
    w.y += 7;
  }
  for (const e of entries) {
    try {
      doc.outline.add(null, e.title, {pageNumber: e.page});
    } catch {
      // outline is progressive enhancement
    }
  }
}

function finish(doc: JsPdfInstance, campaignName: string, suffix: string, save = true): void {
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
  if (save) doc.save(`${slug(campaignName)}-${suffix}.pdf`);
}

/** The full-campaign submissions PDF as a file (for the campaign bundle). */
export async function buildAllSubmissionsPdfBlob(campaign: Campaign, summary: CampaignSummary): Promise<Blob> {
  const {jsPDF} = await import('jspdf');
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const w = buildReport(doc, campaign, summary, null);
  addContents(doc, w.toc, campaign.name);
  finish(doc, campaign.name, 'all-submissions', false);
  return doc.output('blob');
}

/** Full-campaign submissions PDF (all testers, all fields, evidence links). */
export async function exportAllSubmissionsPdf(
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<void> {
  const {jsPDF} = await import('jspdf');
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const w = buildReport(doc, campaign, summary, null);
  addContents(doc, w.toc, campaign.name);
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
  const w = buildReport(doc, campaign, summary, testerId);
  addContents(doc, w.toc, campaign.name);
  const tester =
    summary.standings.find((s) => s.tester.id === testerId)?.tester.name ||
    campaign.testers.find((t) => t.id === testerId)?.name ||
    'tester';
  finish(doc, campaign.name, `${slug(tester)}-submissions`);
}

/** Single submission (per-line) PDF: one log, every field, evidence links. */
export async function exportLogPdf(campaign: Campaign, log: TestLog): Promise<void> {
  const {jsPDF} = await import('jspdf');
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const w = new Writer(doc);
  coverBand(
    w,
    `${log.testCaseId} — ${campaign.name}`,
    `${log.testerName} · ${log.date} · ${log.testResult} · ${log.severity}`,
  );
  // Contents links still work for a single-log file (one entry).
  w.toc.push({title: log.testCaseId, page: 1});
  writeLog(w, campaign, log);
  addContents(doc, w.toc, campaign.name);
  finish(doc, campaign.name, slug(log.testCaseId));
}
