import {BackButton} from '../components/BackButton.tsx';
import {PooliePanel} from '../components/PooliePanel.tsx';
import {GapRegisterModal} from '../components/GapRegisterModal.tsx';
import {MarkCorrectedModal} from '../components/MarkCorrectedModal.tsx';
import {ASSISTANT_NAME} from '../lib/assistantTypes.ts';
import {FIX_STATUSES, FIX_STATUS_LABEL, failedOutsideRegister} from '../lib/fixStatus.ts';
import {
  matchesReviewOutcome,
  normalizeReviewOutcome,
  REVIEW_OUTCOMES,
  reviewOutcomeCounts,
  type ReviewOutcome,
} from '../lib/reviewOutcome.ts';
import {QatSheet} from '../components/QatSheet.tsx';
import {ArchiveSettings, ArchivedBanner} from '../components/ArchiveSettings.tsx';
import {PAYOUT_METHODS} from '../lib/terms.ts';
import {CampaignTimerCard} from '../components/LiveOps.tsx';
import {Avatar} from '../components/Avatar.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {useToast} from '../components/Toasts.tsx';
import {readChoice, readParam, setParams} from '../lib/urlState.ts';
import {
  Check,
  CopyPlus,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  MessageSquare,
  RotateCcw,
  Save,
  Trash2,
  Unlock,
  X,
  Square,
  SquareCheck,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {AdminOnlyGuard} from '../components/AdminOnlyGuard.tsx';
import {AppShell} from '../components/AppShell.tsx';
import {SEVERITY_STYLE} from '../components/Indicators.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {CampaignActivityBar} from '../components/CampaignActivityBar.tsx';
import {DeleteCampaignModal} from '../components/DeleteCampaignModal.tsx';
import {GoogleSheetSyncBar} from '../components/GoogleSheetSyncBar.tsx';
import {
  TestCaseFilterBar,
  type ResultFilter,
  type SeverityFilter,
} from '../components/TestCaseFilterBar.tsx';
import {
  cloneCampaignApi,
  deleteCampaignApi,
  deleteLogApi,
  fetchCampaign,
  runAdminActionApi,
  saveCampaignApi,
} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  addDaysToDateStr,
  calculateCampaignSummary,
  formatCurrency,
  getLocalDateString,
  formatDuration,
} from '../lib/calculate.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {useLiveRefresh} from '../lib/useLiveRefresh.ts';
import {exportAllSubmissionsPdf, exportLogPdf, exportTesterPdf} from '../lib/pdfExport.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type Campaign,
  type ManualPayoutOverride,
  type SharingMode,
  type LogFixStatus,
  type TestLog,
  type TestSeverity,
} from '../types/testpool.ts';

interface AdminPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

export function AdminPage({campaignId, onNavigate}: AdminPageProps) {
  const {user} = useAuth();
  const {success: toast} = useToast();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);
  // Selections live in the URL so a reload lands exactly here again.
  const [activeSection, setActiveSection] = useState<'logs' | 'qat' | 'payouts'>(() =>
    readChoice('section', ['logs', 'qat', 'payouts'] as const, 'logs'),
  );
  const [search, setSearch] = useState(() => readParam('q') ?? '');
  // Structured test-case filters (on top of search + the review chips).
  const [resultFilter, setResultFilter] = useState<ResultFilter>(() =>
    readChoice('result', ['all', 'Pass', 'Fail'] as const, 'all'),
  );
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>(() =>
    readChoice('severity', ['all', 'Critical', 'Major', 'Minor', 'Improvement', 'None'] as const, 'all'),
  );
  const [testerFilter, setTesterFilter] = useState(() => readParam('tester') ?? 'all');
  const [moduleFilter, setModuleFilter] = useState(() => readParam('module') ?? 'all');
  // Review filter: Not yet reviewed / Reviewed – Pass / Fail / Failed & corrected /
  // Failed & not yet corrected / Sent back / All. Older link values still read.
  const [reviewFilter, setReviewFilter] = useState<'auto' | ReviewOutcome>(() => {
    const v = readParam('review');
    return !v || v === 'auto' ? 'auto' : normalizeReviewOutcome(v);
  });
  const [deleteTarget, setDeleteTarget] = useState<TestLog | null>(null);
  // Selected logs (current table view) for approve / remove approval / fix status.
  const [selectedLogIds, setSelectedLogIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Fix tracking: fix status, and the gap register ("in" / failed but not in it).
  const [fixFilter, setFixFilter] = useState<'all' | 'none' | LogFixStatus>(() =>
    readChoice('fix', ['all', 'none', 'in_progress', 'retest', 'closed'] as const, 'all'),
  );
  const [gapFilter, setGapFilter] = useState<'all' | 'in' | 'in_done' | 'in_open' | 'failed_out'>(() =>
    readChoice('gap', ['all', 'in', 'in_done', 'in_open', 'failed_out'] as const, 'all'),
  );
  const [markCorrectedOpen, setMarkCorrectedOpen] = useState(false);
  const [gapModalOpen, setGapModalOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [logsPage, setLogsPage] = useState(() => {
    const n = Number(readParam('page'));
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  });
  useEffect(() => {
    setParams({
      section: activeSection === 'logs' ? null : activeSection,
      q: search.trim() || null,
      result: resultFilter === 'all' ? null : resultFilter,
      severity: severityFilter === 'all' ? null : severityFilter,
      priority: null, // clears ?priority= from older links (Priority was removed)
      tester: testerFilter === 'all' ? null : testerFilter,
      module: moduleFilter === 'all' ? null : moduleFilter,
      review: reviewFilter === 'auto' ? null : reviewFilter,
      fix: fixFilter === 'all' ? null : fixFilter,
      gap: gapFilter === 'all' ? null : gapFilter,
      page: logsPage > 1 ? String(logsPage) : null,
    });
  }, [activeSection, search, resultFilter, severityFilter, testerFilter, moduleFilter, reviewFilter, fixFilter, gapFilter, logsPage]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewLog, setPreviewLog] = useState<TestLog | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  useEffect(() => {
    setCommentDraft(previewLog?.adminComment ?? '');
  }, [previewLog?.id]);
  const [editingXpLogId, setEditingXpLogId] = useState<string | null>(null);
  const [editingXpValue, setEditingXpValue] = useState('');

  const [showClone, setShowClone] = useState(false);
  const [cloneName, setCloneName] = useState('');
  const [cloneStart, setCloneStart] = useState(getLocalDateString());
  const [cloneEnd, setCloneEnd] = useState(
    addDaysToDateStr(getLocalDateString(), 6),
  );
  const [cloning, setCloning] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLeftovers, setDeleteLeftovers] = useState<string[]>([]);
  const [deletingCampaign, setDeletingCampaign] = useState(false);

  // Manual vs Auto Calculations & Sharing state
  const [sharingMode, setSharingMode] = useState<SharingMode>('auto');
  const [overridesDraft, setOverridesDraft] = useState<
    Record<string, ManualPayoutOverride>
  >({});
  const [savingSharing, setSavingSharing] = useState(false);
  const [sharingMsg, setSharingMsg] = useState('');
  const [error, setError] = useState('');

  // Live numbers: re-read the campaign every 30s while visible and on return
  // to the tab. Only the campaign is replaced; drafts and filters stay.
  useLiveRefresh(() => fetchCampaign(campaignId).then(setCampaign), !loading);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchCampaign(campaignId);
        if (active) {
          setCampaign(data);
          setCloneName(`${data.name} Round 2`);
          setSharingMode(data.sharingMode || 'auto');
          setOverridesDraft(data.manualOverrides || {});
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (campaign) {
      setSharingMode(campaign.sharingMode || 'auto');
      setOverridesDraft(campaign.manualOverrides || {});
    }
    void load();
    return () => {
      active = false;
    };
  }, [campaignId]);

  const summary = useMemo(
    () => (campaign ? calculateCampaignSummary(campaign) : null),
    [campaign],
  );

  const previewSummary = useMemo(() => {
    if (!campaign) return null;
    return calculateCampaignSummary({
      ...campaign,
      sharingMode,
      manualOverrides: overridesDraft,
    });
  }, [campaign, sharingMode, overridesDraft]);

  const reviewCounts = useMemo(() => reviewOutcomeCounts(campaign?.logs ?? []), [campaign]);
  // Gap register at a glance: how many are corrected, how many are not yet.
  const gapCounts = useMemo(() => {
    const c = {total: 0, closed: 0, retest: 0, in_progress: 0, none: 0};
    for (const l of campaign?.logs ?? []) {
      if (!l.gap) continue;
      c.total += 1;
      c[l.fixStatus ?? 'none'] += 1;
    }
    return c;
  }, [campaign]);
  const effectiveReviewFilter: ReviewOutcome =
    reviewFilter === 'auto' ? (reviewCounts.pending > 0 ? 'pending' : 'all') : reviewFilter;

  const moduleOptions = useMemo(() => {
    const mods = new Set<string>();
    for (const l of campaign?.logs ?? []) {
      const m = (l.moduleName || '').trim();
      if (m) mods.add(m);
    }
    return [...mods].sort((a, b) => a.localeCompare(b));
  }, [campaign]);

  const filteredLogs = useMemo(() => {
    if (!campaign) return [];
    const q = search.trim().toLowerCase();
    // Newest first so the admin sees fresh activity at the top.
    const byReview =
      effectiveReviewFilter === 'all'
        ? campaign.logs
        : campaign.logs.filter((l) => matchesReviewOutcome(l, effectiveReviewFilter));
    const sorted = [...byReview].sort((a, b) =>
      effectiveReviewFilter === 'pending' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt),
    );
    const structured = sorted.filter(
      (l) =>
        (resultFilter === 'all' || l.testResult === resultFilter) &&
        (severityFilter === 'all' || l.severity === severityFilter) &&
        (testerFilter === 'all' || l.testerId === testerFilter) &&
        (moduleFilter === 'all' || (l.moduleName || '') === moduleFilter) &&
        (fixFilter === 'all' || (l.fixStatus ?? 'none') === fixFilter) &&
        (gapFilter === 'all' ||
          (gapFilter === 'in'
            ? Boolean(l.gap)
            : gapFilter === 'in_done'
              ? Boolean(l.gap) && l.fixStatus === 'closed'
              : gapFilter === 'in_open'
                ? Boolean(l.gap) && l.fixStatus !== 'closed'
                : failedOutsideRegister(l))),
    );
    if (!q) return structured;
    return structured.filter(
      (l) =>
        l.testerName.toLowerCase().includes(q) ||
        l.testCaseId.toLowerCase().includes(q) ||
        (l.testTitle || '').toLowerCase().includes(q) ||
        (l.moduleName || '').toLowerCase().includes(q) ||
        (l.projectName || '').toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.severity.toLowerCase().includes(q) ||
        l.testResult.toLowerCase().includes(q),
    );
  }, [
    campaign,
    search,
    effectiveReviewFilter,
    resultFilter,
    severityFilter,
    testerFilter,
    moduleFilter,
    fixFilter,
    gapFilter,
  ]);

  const LOGS_PAGE_SIZE = 25;
  const logsPageCount = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const logsPageCurrent = Math.min(logsPage, logsPageCount);
  const pagedLogs = filteredLogs.slice(
    (logsPageCurrent - 1) * LOGS_PAGE_SIZE,
    logsPageCurrent * LOGS_PAGE_SIZE,
  );
  // Selected logs still present in the campaign (ids can go stale after a
  // single delete or a filter change).
  const selectedLogs = campaign ? campaign.logs.filter((l) => selectedLogIds.has(l.id)) : [];
  const selectedApproved = selectedLogs.filter((l) => (l.reviewStatus || 'approved') === 'approved').length;
  // Keep the open log in step with the latest campaign (after any change).
  useEffect(() => {
    if (!campaign || !previewLog) return;
    const fresh = campaign.logs.find((l) => l.id === previewLog.id);
    if (fresh && fresh !== previewLog) setPreviewLog(fresh);
  }, [campaign]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageAllSelected = pagedLogs.length > 0 && pagedLogs.every((l) => selectedLogIds.has(l.id));
  useEffect(() => {
    if (!campaign) return;
    setSelectedLogIds((prev) => {
      const alive = new Set(campaign.logs.map((l) => l.id));
      const next = new Set([...prev].filter((id) => alive.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [campaign]);

  async function handleAction(
    action:
      | 'toggle_duplicate'
      | 'toggle_accept'
      | 'update_severity'
      | 'toggle_lock'
      | 'delete_log'
      | 'set_admin_comment'
      | 'set_manual_xp',
    logId?: string,
    severity?: TestSeverity,
    manualXp?: number | null,
    comment?: string,
  ) {
    if (!campaign) return;
    setBusyId(logId || action);
    setError('');
    try {
      const updated = await runAdminActionApi(campaign.id, {
        action,
        logId,
        severity,
        manualXp,
        comment,
      });
      setCampaign(updated);
      toast(
        action === 'toggle_duplicate'
          ? 'Duplicate flag updated'
          : action === 'toggle_accept'
            ? 'Acceptance updated'
            : action === 'update_severity'
              ? 'Severity updated'
              : action === 'toggle_lock'
                ? 'Log lock updated'
                : action === 'set_admin_comment'
                  ? 'Response saved'
                  : action === 'set_manual_xp'
                    ? 'Points updated'
                    : 'Done',
      );
      if (previewLog && logId && previewLog.id === logId) {
        const fresh = updated.logs.find((l) => l.id === logId);
        if (fresh) setPreviewLog(fresh);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteLog(log: TestLog) {
    if (!campaign) return;
    setBusyId(log.id);
    setError('');
    try {
      const res = await deleteLogApi(campaign.id, log.id);
      setCampaign(res.campaign);
      setDeleteTarget(null);
      if (previewLog?.id === log.id) setPreviewLog(null);
      setNotice(
        res.evidenceNotTrashed
          ? `Log deleted. ${res.evidenceNotTrashed} evidence file(s) could not be moved to the Drive trash — remove them in Drive if needed.`
          : 'Log deleted. Its evidence is in your Drive trash for 30 days.',
      );
      window.setTimeout(() => setNotice(''), 6000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the log');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReview(log: TestLog, decision: 'approve' | 'reject' | 'changes', note: string) {
    if (!campaign) return;
    if (decision !== 'approve' && !note.trim()) {
      setError(decision === 'reject' ? 'Write why it is not approved in the response box first.' : 'Write what to fix in the response box first.');
      return;
    }
    setBusyId(log.id);
    setError('');
    try {
      const updated = await runAdminActionApi(campaign.id, {action: 'review_log', logId: log.id, decision, comment: note.trim()});
      setCampaign(updated);
      toast(decision === 'approve' ? 'Log approved' : decision === 'reject' ? 'Log not approved' : 'Sent back to the tester');
      if (previewLog?.id === log.id) {
        // Move to the next waiting log, or close.
        const next = updated.logs
          .filter((l) => l.reviewStatus === 'pending' && l.id !== log.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
        setPreviewLog(next ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the review');
    } finally {
      setBusyId(null);
    }
  }

  /** Approve, remove approval from, or set the fix status of the selected logs. */
  async function handleBulk(
    action: 'approve_logs' | 'unapprove_logs' | 'set_fix_status',
    fixStatus?: LogFixStatus | null,
  ) {
    if (!campaign || selectedLogIds.size === 0 || bulkBusy) return;
    const ids = [...selectedLogIds];
    setBulkBusy(true);
    setError('');
    try {
      const updated = await runAdminActionApi(campaign.id, {action, logIds: ids, ...(action === 'set_fix_status' ? {fixStatus: fixStatus ?? null} : {})});
      setCampaign(updated);
      setSelectedLogIds(new Set());
      toast(
        action === 'approve_logs'
          ? 'Selected logs approved'
          : action === 'unapprove_logs'
            ? 'Approval removed: those logs are back in review'
            : `Fix status set: ${fixStatus ? FIX_STATUS_LABEL[fixStatus] : 'cleared'}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the selected logs');
    } finally {
      setBulkBusy(false);
    }
  }

  function toggleSelected(id: string) {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Select or clear the logs on the page currently shown. */
  function toggleSelectPage() {
    setSelectedLogIds((prev) => {
      const next = new Set(prev);
      const pageIds = pagedLogs.map((l) => l.id);
      if (pageIds.every((id) => next.has(id))) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  }

  async function handleApproveAll() {
    if (!campaign) return;
    setBusyId('approve-all');
    setError('');
    try {
      setCampaign(await runAdminActionApi(campaign.id, {action: 'approve_all_pending'}));
      toast('All waiting logs approved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveManualLogXp(logId: string) {
    const trimmed = editingXpValue.trim();
    const val = trimmed === '' ? null : Math.max(0, Number(trimmed) || 0);
    await handleAction('set_manual_xp', logId, undefined, val);
    setEditingXpLogId(null);
    setEditingXpValue('');
  }

  function updateOverride(
    testerId: string,
    patch: Partial<ManualPayoutOverride>,
  ) {
    setOverridesDraft((prev) => ({
      ...prev,
      [testerId]: {
        ...(prev[testerId] || {testerId}),
        testerId,
        ...patch,
      },
    }));
  }

  function handlePrefillFromAuto() {
    if (!campaign) return;
    const autoSummary = calculateCampaignSummary({
      ...campaign,
      sharingMode: 'auto',
      manualOverrides: {},
    });
    const next: Record<string, ManualPayoutOverride> = {};
    const totalPool = campaign.totalPool || 1;
    for (const s of autoSummary.standings) {
      next[s.tester.id] = {
        testerId: s.tester.id,
        manualXp: s.totalXp,
        sharePercent: Number(((s.roundedPayout / totalPool) * 100).toFixed(1)),
        participationAmount: Math.round(s.participationMoney),
        performanceAmount: Math.round(s.performanceShare),
        finalPayout: s.roundedPayout,
      };
    }
    setOverridesDraft(next);
  }

  async function handleSaveSharing() {
    if (!campaign) return;
    setSavingSharing(true);
    setError('');
    setSharingMsg('');
    try {
      const res = await saveCampaignApi(campaign.id, {
        sharingMode,
        manualOverrides: overridesDraft,
      });
      setCampaign(res.campaign);
      setSharingMode(res.campaign.sharingMode || 'auto');
      setOverridesDraft(res.campaign.manualOverrides || {});
      setSharingMsg('Calculation mode and payout splits saved.');
      window.setTimeout(() => setSharingMsg(''), 3000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save payout settings',
      );
    } finally {
      setSavingSharing(false);
    }
  }

  function handleExportPayoutsCsv() {
    if (!campaign || !summary) return;
    const headers = [
      'Name',
      'Days',
      'Points',
      'Daily pot',
      'Bonus',
      'Payout',
    ];
    const rows = summary.standings.map((s) => [
      `"${s.tester.name.replace(/"/g, '""')}"`,
      s.daysLogged,
      s.totalXp,
      Math.round(s.participationMoney),
      Math.round(s.performanceShare),
      s.roundedPayout,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${campaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-payouts.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleExportCasesCsv() {
    if (!campaign) return;
    const esc = (v: unknown) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const customFields = campaign.customFields ?? [];
    const headers = [
      'Project Name',
      'Module Name',
      'Release Version',
      'Test Designed by',
      'Test Designed date',
      'Test Executed by',
      'Test Execution date',
      'Pre-condition',
      'Dependencies',
      'Test Case#',
      'Test Title',
      'Test Summary',
      'Test Steps',
      'Test Data',
      'Expected Result',
      'Post-condition',
      'Actual Result',
      'Status',
      'Severity',
      'Duplicate',
      'Points',
      'Google Drive Evidence',
      'Evidence Shows',
      'Admin Response',
      'Review',
      'Time Taken',
      'Log Version',
      ...customFields.map((f) => f.label),
    ];
    const sorted = [...campaign.logs].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    const rows = sorted.map((l) => [
      esc(l.projectName || campaign.projectName || campaign.name),
      esc(l.moduleName || campaign.moduleName || ''),
      esc(l.releaseVersion || campaign.releaseVersion || ''),
      esc(l.testDesignedBy || l.testerName),
      esc(l.testDesignedDate || l.date),
      esc(l.testerName),
      esc(l.date),
      esc(l.prerequisite),
      esc(l.dependencies || ''),
      esc(l.testCaseId),
      esc(l.testTitle || ''),
      esc(l.description),
      esc(l.steps),
      esc(l.inputs),
      esc(l.expectedOutput),
      esc(l.postCondition || ''),
      esc(l.actualOutput),
      esc(l.testResult),
      esc(l.severity),
      esc(l.isDuplicate ? 'YES' : 'NO'),
      l.xp,
      esc(l.screenshotUrl.startsWith('data:image/') ? '[Inline Image]' : l.screenshotUrl),
      esc(l.evidenceNote || ''),
      esc(l.adminComment || ''),
      esc(l.reviewStatus ?? 'approved'),
      esc(formatDuration(l.durationSec)),
      l.version ?? 1,
      ...customFields.map((f) => esc(l.customValues?.[f.id] ?? '')),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${campaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-test-cases.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [bundleError, setBundleError] = useState('');
  async function handleDownloadBundle() {
    if (!campaign || !summary) return;
    setBundleBusy(true);
    setBundleError('');
    try {
      const {buildCampaignBundle} = await import('../lib/campaignBundle.ts');
      const {blob, name} = await buildCampaignBundle(campaign, summary);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      setBundleError(e instanceof Error ? e.message : 'Could not build the bundle');
    } finally {
      setBundleBusy(false);
    }
  }

  async function handleExportAllPdf() {
    if (!campaign || !summary || pdfBusy) return;
    setPdfBusy('all');
    setError('');
    try {
      await exportAllSubmissionsPdf(campaign, summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setPdfBusy(null);
    }
  }

  async function handleExportTesterPdf(testerId: string) {
    if (!campaign || !summary || pdfBusy) return;
    setPdfBusy(testerId);
    setError('');
    try {
      await exportTesterPdf(campaign, summary, testerId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setPdfBusy(null);
    }
  }

  async function handleExportLogPdf(log: TestLog) {
    if (!campaign || pdfBusy) return;
    setPdfBusy(log.id);
    setError('');
    try {
      await exportLogPdf(campaign, log);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setPdfBusy(null);
    }
  }

  async function handleClone(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign) return;
    setCloning(true);
    setError('');
    try {
      const cloned = await cloneCampaignApi(campaign.id, {
        name: cloneName.trim() || `${campaign.name} Round 2`,
        startDate: cloneStart,
        endDate: cloneEnd,
      });
      setShowClone(false);
      onNavigate(`/campaign/${cloned.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clone campaign');
    } finally {
      setCloning(false);
    }
  }

  async function handleDeleteCampaign() {
    if (!campaign) return;
    setDeletingCampaign(true);
    setError('');
    try {
      const notes = await deleteCampaignApi(campaign);
      if (notes.length > 0) {
        setDeleteLeftovers(notes);
      } else {
        setShowDeleteModal(false);
        onNavigate('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete campaign');
    } finally {
      setDeletingCampaign(false);
    }
  }

  const isOwner = Boolean(campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid));

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="admin"
        userRole={isOwner ? 'admin' : 'tester'}
        onNavigate={onNavigate}
      >
        <CuteLoader className="min-h-[300px]" />
      </AppShell>
    );
  }

  if (!campaign || !summary) {
    return (
      <AppShell onNavigate={onNavigate}>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto">
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Campaign Access Restricted
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'Only the Admin who created this campaign can access its Admin Console.'}
          </p>
          <button
            type="button"
            onClick={() =>
              onNavigate(user?.accountRole === 'admin' ? '/' : '/my')
            }
            className="min-h-[44px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer transition-colors"
          >
            Back Home
          </button>
        </div>
      </AppShell>
    );
  }

  if (!isOwner) {
    return (
      <AdminOnlyGuard
        campaignId={campaign.id}
        campaignName={campaign.name}
        inviteCode={campaign.inviteCode}
        activeTab="admin"
        onNavigate={onNavigate}
      />
    );
  }

  const testerCount = campaign.testers.filter((t) => t.role !== 'admin').length;
  const minUsers = campaign.minUsers ?? MIN_CAMPAIGN_USERS;
  const maxUsers = campaign.maxUsers ?? MAX_CAMPAIGN_USERS;

  const totalPctAllocated = campaign.testers.reduce(
    (sum, t) => sum + (overridesDraft[t.id]?.sharePercent ?? 0),
    0,
  );
  const totalManualAllocated = (previewSummary?.standings ?? []).reduce(
    (sum, s) => sum + s.roundedPayout,
    0,
  );

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="admin"
      userRole="admin"
      onNavigate={onNavigate}
    >
      <BackButton to={`/campaign/${campaign.id}`} label="Overview" onNavigate={onNavigate} />
      {/* Admin Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5 spring-enter">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              Admin Console
            </h1>
            <span className="font-mono-num text-xs font-semibold text-slate-500">
              Rules v{campaign.version ?? 1}
            </span>
          </div>
          <p className="text-sm text-slate-500">
            {campaign.name} · {testerCount}/{maxUsers} users (min {minUsers}) ·{' '}
            {campaign.logs.length} logs · Manage duplicates, splits, and Sheets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleAction('toggle_lock')}
            disabled={busyId === 'toggle_lock'}
            className={`min-h-[40px] px-3.5 py-2 border text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              campaign.isLocked
                ? 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
            }`}
          >
            {campaign.isLocked ? (
              <>
                <Unlock className="w-4 h-4" />
                Unlock
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                Lock
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportPayoutsCsv}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            Payouts CSV
          </button>

          <button
            type="button"
            onClick={handleExportCasesCsv}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            Cases CSV
          </button>

          <button
            type="button"
            disabled={Boolean(pdfBusy)}
            onClick={() => void handleExportAllPdf()}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            {pdfBusy === 'all' ? 'Building PDF…' : 'All Submissions PDF'}
          </button>

          <button
            type="button"
            disabled={bundleBusy}
            onClick={() => void handleDownloadBundle()}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {bundleBusy ? 'Bundling…' : 'Everything (.zip)'}
          </button>

          <button
            type="button"
            onClick={() => setShowClone(!showClone)}
            className="min-h-[40px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <CopyPlus className="w-4 h-4" />
            Clone
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteModal(true)}
            className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
        </div>
      </div>


      <div className="mb-5">
        <CampaignTimerCard campaign={campaign} onUpdated={(c) => setCampaign(c)} />
      </div>

      {/* Admin-Only Google Sheets Management + Activity / Shared Drive */}
      <div className="space-y-4 mb-5">
        <GoogleSheetSyncBar
          campaign={campaign}
          summary={summary}
          onCampaignUpdated={(updated) => setCampaign(updated)}
        />
        <details className="rounded-2xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Campaign activity</summary>
          <div className="mt-3">
            <CampaignActivityBar
              campaign={campaign}
              isAdmin
              onCampaignUpdated={(updated) => setCampaign(updated)}
            />
          </div>
        </details>
      </div>

      {/* Clone Campaign Drawer */}
      {showClone && (
        <form
          onSubmit={handleClone}
          className="bg-white border border-slate-300 rounded-2xl p-5 mb-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Clone Settings into New Campaign
            </h2>
            <button
              type="button"
              onClick={() => setShowClone(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New Campaign Name
              </label>
              <input
                type="text"
                required
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New Start Date
              </label>
              <input
                type="date"
                required
                value={cloneStart}
                onChange={(e) => setCloneStart(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl font-mono-num text-sm focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New End Date
              </label>
              <input
                type="date"
                required
                value={cloneEnd}
                onChange={(e) => setCloneEnd(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl font-mono-num text-sm focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={cloning}
            className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors"
          >
            {cloning ? 'Cloning...' : 'Create Cloned Campaign'}
          </button>
        </form>
      )}

      <ArchivedBanner campaign={campaign} />
      {campaign.endDate < getLocalDateString() && (
        <section className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-emerald-900">Campaign ended {campaign.endDate}: everything is saved.</p>
            <p className="text-xs text-emerald-800">
              Download it all in one file: payouts, every log, the daily QAT sheet, test cases, day-by-day activity,
              evidence links, the submissions PDF and the raw data.
            </p>
            {bundleError && <p className="mt-1 text-xs font-semibold text-rose-700">{bundleError}</p>}
          </div>
          <button
            type="button"
            disabled={bundleBusy}
            onClick={() => void handleDownloadBundle()}
            className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="h-4 w-4" /> {bundleBusy ? 'Bundling…' : 'Download everything (.zip)'}
          </button>
        </section>
      )}
      <details className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-800">Archive &amp; retention</summary>
        <div className="mt-3">
          <ArchiveSettings campaign={campaign} onChange={setCampaign} />
        </div>
      </details>

      {/* Segmented Workspace Tabs: Logs Review vs Calculations & Sharing */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl mb-5">
        <button
          type="button"
          onClick={() => setActiveSection('logs')}
          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeSection === 'logs'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Test Cases &amp; Points ({campaign.logs.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('payouts')}
          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeSection === 'payouts'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Calculations &amp; Sharing ({campaign.testers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('qat')}
          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeSection === 'qat'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          QAT Sheet
        </button>
      </div>

      {error && (
        <p className="text-sm font-medium text-rose-600 mb-4" role="alert">
          {error}
        </p>
      )}

      {/* SECTION 1: LOGS MODERATION TABLE */}
      {activeSection === 'logs' && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {REVIEW_OUTCOMES.filter(({key}) => key !== 'sent_back' || reviewCounts.sent_back > 0 || effectiveReviewFilter === 'sent_back').map(({key, label, hint}) => [key, label, reviewCounts[key], hint] as const).map(([key, label, n, hint]) => (
              <button
                key={key}
                type="button"
                title={hint}
                onClick={() => {
                  setReviewFilter(key);
                  setLogsPage(1);
                }}
                aria-pressed={effectiveReviewFilter === key}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  effectiveReviewFilter === key
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                }`}
              >
                {label} <span className="font-mono-num opacity-70">{n}</span>
              </button>
            ))}
            {reviewCounts.pending > 0 && (
              <button
                type="button"
                disabled={busyId === 'approve-all'}
                onClick={() => void handleApproveAll()}
                className="ml-auto min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {busyId === 'approve-all' ? 'Finalizing…' : `Finalize all in review (${reviewCounts.pending})`}
              </button>
            )}
          </div>
          {notice && (
            <p className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">
              {notice}
            </p>
          )}
          <p className="mb-3 text-[11px] text-slate-500">
            Only finalized logs count for points and payouts. Logs from before reviews were added count as finalized.
          </p>
          {gapCounts.total > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2 text-xs text-slate-700">
              <button
                type="button"
                onClick={() => {
                  setGapFilter('in');
                  setFixFilter('all');
                  setLogsPage(1);
                }}
                className="font-bold text-violet-900 hover:underline cursor-pointer"
              >
                Gap register: {gapCounts.total} {gapCounts.total === 1 ? 'issue' : 'issues'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setGapFilter('in_done');
                  setFixFilter('all');
                  setLogsPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                <Check className="w-3 h-3" /> {gapCounts.closed} corrected
              </button>
              <button
                type="button"
                onClick={() => {
                  setGapFilter('in_open');
                  setFixFilter('all');
                  setLogsPage(1);
                }}
                className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                {gapCounts.total - gapCounts.closed} not yet corrected
              </button>
              <span className="text-slate-500">
                ({gapCounts.retest} fixed, awaiting retest · {gapCounts.in_progress} in progress · {gapCounts.none} not started)
              </span>
            </div>
          )}
          <div className="mb-4">
            <TestCaseFilterBar
              search={search}
              onSearch={(v) => {
                setSearch(v);
                setLogsPage(1);
              }}
              result={resultFilter}
              onResult={(v) => {
                setResultFilter(v);
                setLogsPage(1);
              }}
              severity={severityFilter}
              onSeverity={(v) => {
                setSeverityFilter(v);
                setLogsPage(1);
              }}
              testers={campaign.testers.map((t) => ({id: t.id, name: t.name}))}
              testerId={testerFilter}
              onTester={(v) => {
                setTesterFilter(v);
                setLogsPage(1);
              }}
              modules={moduleOptions}
              module={moduleFilter}
              onModule={(v) => {
                setModuleFilter(v);
                setLogsPage(1);
              }}
              onClear={() => {
                setSearch('');
                setResultFilter('all');
                setSeverityFilter('all');
                setTesterFilter('all');
                setModuleFilter('all');
                setFixFilter('all');
                setGapFilter('all');
                setLogsPage(1);
              }}
              placeholder="Filter by tester, Test Case#, title, module, or severity..."
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                value={fixFilter}
                onChange={(e) => {
                  setFixFilter(e.target.value as typeof fixFilter);
                  setLogsPage(1);
                }}
                aria-label="Filter by fix status"
                className="min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <option value="all">Any fix status</option>
                {FIX_STATUSES.map((f) => (
                  <option key={f} value={f}>
                    {FIX_STATUS_LABEL[f]}
                  </option>
                ))}
                <option value="none">No fix status</option>
              </select>
              <select
                value={gapFilter}
                onChange={(e) => {
                  setGapFilter(e.target.value as typeof gapFilter);
                  setLogsPage(1);
                }}
                aria-label="Filter by gap register"
                className="min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <option value="all">Gap register: any</option>
                <option value="in">In the gap register</option>
                <option value="in_done">Gap register: corrected</option>
                <option value="in_open">Gap register: not yet corrected</option>
                <option value="failed_out">Failed, not in the gap register</option>
              </select>
              <button
                type="button"
                onClick={() => setMarkCorrectedOpen(true)}
                title="Paste the corrected items or upload the gap register document, check the matches, then mark them corrected"
                className="min-h-[42px] px-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-emerald-100"
              >
                <Check className="w-3.5 h-3.5" /> Mark corrected from a list
              </button>
            </div>
          </div>

          {campaign.testers.length > 0 && (
            <details className="mb-4 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                Export one tester’s submissions ({campaign.testers.length})
              </summary>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {campaign.testers.map((t) => {
                const count = campaign.logs.filter((l) => l.testerId === t.id).length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={Boolean(pdfBusy) || count === 0}
                    onClick={() => void handleExportTesterPdf(t.id)}
                    title={
                      count === 0
                        ? `${t.name} has no submissions yet`
                        : `Export ${t.name}’s ${count} submission${count === 1 ? '' : 's'} as PDF`
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {pdfBusy === t.id ? 'Building…' : `${t.name} (${count})`}
                  </button>
                );
              })}
              </div>
            </details>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No test logs match this view yet.
              </div>
            ) : (
              <>
                {selectedLogIds.size > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900" role="status">
                    <span>
                      {selectedLogs.length} selected
                      {selectedApproved > 0 && ` · ${selectedApproved} approved`}
                    </span>
                    <span className="ml-auto inline-flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bulkBusy || selectedApproved === selectedLogs.length}
                        onClick={() => void handleBulk('approve_logs')}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy || selectedApproved === 0}
                        onClick={() => void handleBulk('unapprove_logs')}
                        title="Back to In review: they stop counting for points, and the tester isn’t asked to change anything"
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-amber-300 bg-white text-xs font-bold text-amber-900 cursor-pointer disabled:opacity-50"
                      >
                        Remove approval
                      </button>
                      <select
                        value=""
                        disabled={bulkBusy}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v) void handleBulk('set_fix_status', v === 'none' ? null : (v as LogFixStatus));
                        }}
                        aria-label="Set fix status of the selected logs"
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        <option value="">Set fix status…</option>
                        {FIX_STATUSES.map((f) => (
                          <option key={f} value={f}>
                            {FIX_STATUS_LABEL[f]}
                          </option>
                        ))}
                        <option value="none">Clear fix status</option>
                      </select>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setGapModalOpen(true)}
                        title="Put the selected logs in the gap register, or take them out"
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-violet-300 bg-white text-xs font-bold text-violet-900 cursor-pointer disabled:opacity-50"
                      >
                        Gap register…
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setSelectedLogIds(new Set())}
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                      >
                        Clear
                      </button>
                    </span>
                  </div>
                )}
              <div>
                <table className="w-full text-left border-collapse text-sm max-md:block">
                  <thead className="max-md:hidden">
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                      <th className="py-3 px-2 w-[44px]">
                        <button
                          type="button"
                          onClick={toggleSelectPage}
                          aria-pressed={pageAllSelected}
                          aria-label={pageAllSelected ? 'Clear selection on this page' : 'Select all on this page'}
                          title={pageAllSelected ? 'Clear this page' : 'Select all on this page'}
                          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {pageAllSelected ? <SquareCheck className="h-5 w-5" /> : <Square className="h-5 w-5" />}
                        </button>
                      </th>
                      <th className="py-3 px-2">Test Case# &amp; Summary · tester · day</th>
                      <th className="py-3 px-2">Severity · duplicate</th>
                      <th className="py-3 px-2 text-right" title="Automatic points; click a number to set it by hand">Points</th>
                      <th className="py-3 px-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 max-md:block">
                    {pagedLogs.map((log) => {
                      const isEditingXp = editingXpLogId === log.id;
                      const hasManualXp = typeof log.manualXp === 'number';
                      return (
                        <tr
                          key={log.id}
                          className={`max-md:flex max-md:flex-wrap max-md:items-start max-md:gap-x-1 max-md:py-2 ${selectedLogIds.has(log.id) ? 'bg-amber-50 hover:bg-amber-100/70' : 'hover:bg-slate-50'}`}
                        >
                          <td className="py-3 px-2 align-top max-md:p-1">
                            <button
                              type="button"
                              onClick={() => toggleSelected(log.id)}
                              aria-pressed={selectedLogIds.has(log.id)}
                              aria-label={selectedLogIds.has(log.id) ? `Deselect ${log.testCaseId}` : `Select ${log.testCaseId}`}
                              title={selectedLogIds.has(log.id) ? 'Deselect' : 'Select'}
                              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              {selectedLogIds.has(log.id) ? (
                                <SquareCheck className="h-5 w-5 text-amber-700" />
                              ) : (
                                <Square className="h-5 w-5" />
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-2 align-top min-w-0 break-words max-md:flex-1 max-md:basis-[calc(100%-48px)] max-md:p-1">
                            <div className="mb-0.5 flex flex-wrap items-baseline gap-x-1.5 text-xs text-slate-500">
                              <span className="font-semibold text-slate-900">{log.testerName}</span>
                              <span className="font-mono-num" title="The day the test was for">
                                {new Date(`${log.date}T12:00:00`).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'})}
                              </span>
                              <span className="font-mono-num" title="When it was sent">
                                · sent{' '}
                                {new Date(log.createdAt).toLocaleString([], {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <div className="font-mono-num text-xs font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                              <span>
                                {log.testCaseId} · {log.testResult}
                                {log.moduleName ? ` · ${log.moduleName}` : ''}
                              </span>
                              <span className="text-[11px] font-normal text-slate-500">
                                v{log.version ?? 1}
                              </span>
                              <ReviewBadge status={log.reviewStatus} />
                              <FixBadge status={log.fixStatus} />
                              {log.gap && <GapBadge gap={log.gap} fixStatus={log.fixStatus} />}
                            </div>
                            {log.testTitle && (
                              <div className="text-xs font-semibold text-slate-800 truncate">
                                {log.testTitle}
                              </div>
                            )}
                            <p className="text-xs text-slate-600 line-clamp-2">
                              {log.description}
                            </p>
                          </td>

                          <td className="py-3 px-2 align-top max-md:p-1 max-md:pl-[44px]">
                            <div className="flex flex-col items-start gap-1.5 max-md:flex-row max-md:flex-wrap">
                            <select
                              value={log.severity}
                              disabled={busyId === log.id}
                              onChange={(e) =>
                                void handleAction(
                                  'update_severity',
                                  log.id,
                                  e.target.value as TestSeverity,
                                )
                              }
                              aria-label={`Severity for ${log.testCaseId}`}
                              className={`min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-semibold border-0 ${SEVERITY_STYLE[log.severity]}`}
                            >
                              <option value="None">None</option>
                              <option value="Minor">Minor</option>
                              <option value="Major">Major</option>
                              <option value="Critical">Critical</option>
                              <option value="Improvement">Improvement</option>
                            </select>
                            <button
                              type="button"
                              disabled={busyId === log.id}
                              onClick={() =>
                                void handleAction('toggle_duplicate', log.id)
                              }
                              className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                                log.isDuplicate
                                  ? 'bg-violet-100 border-violet-300 text-violet-800'
                                  : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {log.isDuplicate ? 'Duplicate' : 'Original'}
                            </button>
                            {log.severity === 'Improvement' && (
                              <button
                                type="button"
                                disabled={busyId === log.id}
                                onClick={() => void handleAction('toggle_accept', log.id)}
                                title="Accepted ideas count toward the bonus targets"
                                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                                  log.accepted
                                    ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                                }`}
                              >
                                {log.accepted ? '✓ Accepted' : 'Accept'}
                              </button>
                            )}
                            </div>
                          </td>

                          <td className="py-3 px-2 align-top text-right whitespace-nowrap max-md:p-1 max-md:self-center">
                            {isEditingXp ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={editingXpValue}
                                  onChange={(e) =>
                                    setEditingXpValue(e.target.value)
                                  }
                                  placeholder="Auto"
                                  className="w-16 min-h-[34px] px-2 py-1 border border-slate-400 rounded-lg font-mono-num text-xs text-slate-900"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveManualLogXp(log.id)
                                  }
                                  title="Save XP"
                                  className="p-1.5 rounded-lg bg-slate-900 text-white cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingXpLogId(null)}
                                  title="Cancel"
                                  className="p-1.5 rounded-lg border border-slate-300 text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingXpLogId(log.id);
                                    setEditingXpValue(
                                      hasManualXp
                                        ? String(log.manualXp)
                                        : String(log.xp),
                                    );
                                  }}
                                  title="Click to override XP manually"
                                  className="font-mono-num font-bold text-slate-900 hover:underline cursor-pointer"
                                >
                                  +{log.xp}<span className="md:hidden text-xs font-semibold text-slate-500"> pts</span>
                                </button>
                                {hasManualXp && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAction(
                                        'set_manual_xp',
                                        log.id,
                                        undefined,
                                        null,
                                      )
                                    }
                                    title="Reset to automatic formula XP"
                                    className="text-slate-400 hover:text-slate-800 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-2 align-top text-right max-md:p-1 max-md:ml-auto">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {log.reviewStatus === 'pending' && (
                                <button
                                  type="button"
                                  disabled={busyId === log.id}
                                  onClick={() => void handleReview(log, 'approve', '')}
                                  title="Finalize: counts for points"
                                  className="min-h-[36px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" /> Finalize
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPreviewLog(log)}
                                title="Open: full test case, evidence, response and review"
                                className="relative min-h-[36px] px-2.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" /> Open
                                {(log.adminComment || log.testerReply) && (
                                  <span
                                    className={`absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ${log.testerReply && (!log.adminCommentAt || (log.testerReplyAt || '') > log.adminCommentAt) ? 'bg-sky-500' : 'bg-amber-400'}`}
                                    title={log.testerReply ? 'Tester replied' : 'Has an admin response'}
                                  />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(pdfBusy)}
                                onClick={() => void handleExportLogPdf(log)}
                                title="Export this submission as PDF"
                                aria-label={`Export ${log.testCaseId} as PDF`}
                                className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg border border-slate-300 text-slate-700 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === log.id}
                                onClick={() => setDeleteTarget(log)}
                                title="Delete log"
                                className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg border border-slate-300 text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
            {filteredLogs.length > LOGS_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 text-xs font-semibold text-slate-600">
                <span className="font-mono-num">
                  Showing {(logsPageCurrent - 1) * LOGS_PAGE_SIZE + 1}–
                  {Math.min(logsPageCurrent * LOGS_PAGE_SIZE, filteredLogs.length)} of{' '}
                  {filteredLogs.length} submissions
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={logsPageCurrent <= 1}
                    onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="font-mono-num px-1">
                    Page {logsPageCurrent} of {logsPageCount}
                  </span>
                  <button
                    type="button"
                    disabled={logsPageCurrent >= logsPageCount}
                    onClick={() => setLogsPage((p) => Math.min(logsPageCount, p + 1))}
                    className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* QAT daily tracking sheet */}
      {activeSection === 'qat' && <QatSheet campaign={campaign} onChange={setCampaign} />}

      {/* SECTION 2: AUTOMATIC OR MANUAL CALCULATIONS & SHARING */}
      {activeSection === 'payouts' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Pool Calculation &amp; Sharing Mode
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Choose automatic formula scoring or input percentage shares and
                exact payouts manually.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sharingMode !== 'auto' && (
                <button
                  type="button"
                  onClick={handlePrefillFromAuto}
                  className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Copy Auto Numbers
                </button>
              )}
              <button
                type="button"
                disabled={savingSharing}
                onClick={() => void handleSaveSharing()}
                className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingSharing ? 'Saving...' : 'Save Calculations'}
              </button>
            </div>
          </div>

          {/* 3-Way Sharing Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {id: 'auto', title: PAYOUT_METHODS.auto.label, desc: PAYOUT_METHODS.auto.desc},
                {id: 'manual_percent', title: PAYOUT_METHODS.manual_percent.label, desc: PAYOUT_METHODS.manual_percent.desc},
                {id: 'manual_amount', title: PAYOUT_METHODS.manual_amount.label, desc: PAYOUT_METHODS.manual_amount.desc},
              ] as const
            ).map((opt) => {
              const active = sharingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSharingMode(opt.id)}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <div className="font-display text-sm font-bold mb-1">
                    {opt.title}
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {sharingMsg && (
            <p className="text-sm font-semibold text-emerald-700">
              {sharingMsg}
            </p>
          )}

          {/* Allocation Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm">
            <div>
              Total Pool:{' '}
              <strong className="font-mono-num text-slate-900">
                {formatCurrency(campaign.totalPool, campaign.currency)}
              </strong>
            </div>
            {sharingMode === 'manual_percent' && (
              <div className="font-mono-num">
                Allocated:{' '}
                <strong
                  className={
                    Math.abs(totalPctAllocated - 100) < 0.05
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }
                >
                  {totalPctAllocated.toFixed(1)}%
                </strong>{' '}
                / 100%
              </div>
            )}
            <div className="font-mono-num">
              Total Projected Payouts:{' '}
              <strong className="text-slate-900">
                {formatCurrency(totalManualAllocated, campaign.currency)}
              </strong>
            </div>
          </div>

          {/* Per-Tester Table */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">Tester</th>
                  <th className="py-3 px-4 text-right">Days / Approved logs</th>
                  <th className="py-3 px-4 text-right">
                    {sharingMode === 'auto' ? 'Points' : 'Points (yours)'}
                  </th>
                  {sharingMode === 'manual_percent' ? (
                    <th className="py-3 px-4 text-right">Share of pool (%)</th>
                  ) : sharingMode === 'manual_amount' ? (
                    <>
                      <th className="py-3 px-4 text-right">
                        Daily pot ({campaign.currency})
                      </th>
                      <th className="py-3 px-4 text-right">
                        Bonus ({campaign.currency})
                      </th>
                      <th className="py-3 px-4 text-right">
                        Payout ({campaign.currency})
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-4 text-right">Daily pot</th>
                      <th className="py-3 px-4 text-right">Bonus</th>
                      <th className="py-3 px-4 text-right">Payout</th>
                    </>
                  )}
                  {sharingMode === 'manual_percent' && (
                    <th className="py-3 px-4 text-right">Computed Payout</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(previewSummary?.standings ?? []).map((st) => {
                  const ov = overridesDraft[st.tester.id];
                  return (
                    <tr key={st.tester.id}>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Avatar seed={st.tester.avatarSeed} fallback={st.tester.userId || st.tester.id} size={26} />
                          {st.tester.name}
                          <button
                            type="button"
                            disabled={Boolean(pdfBusy)}
                            onClick={() => void handleExportTesterPdf(st.tester.id)}
                            title={`Export ${st.tester.name}'s submissions as PDF`}
                            aria-label={`Export ${st.tester.name}'s submissions as PDF`}
                            className="min-h-[30px] min-w-[30px] p-1 rounded-lg border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        {st.daysLogged}d · {st.casesCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {st.pendingXp > 0 && (
                          <div className="text-[10px] font-semibold text-amber-700">
                            +{st.pendingXp} pending
                          </div>
                        )}
                        {sharingMode === 'auto' ? (
                          <span className="font-bold text-slate-900">
                            {st.totalXp}
                          </span>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={ov?.manualXp ?? ''}
                            placeholder={String(st.totalXp)}
                            onChange={(e) =>
                              updateOverride(st.tester.id, {
                                manualXp:
                                  e.target.value === ''
                                    ? undefined
                                    : Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-20 min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg text-right font-mono-num text-xs text-slate-900"
                          />
                        )}
                      </td>

                      {sharingMode === 'manual_percent' ? (
                        <>
                          <td className="py-3 px-4 text-right">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={ov?.sharePercent ?? ''}
                              placeholder="0"
                              onChange={(e) =>
                                updateOverride(st.tester.id, {
                                  sharePercent:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(
                                          0,
                                          Number(e.target.value) || 0,
                                        ),
                                })
                              }
                              className="w-24 min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg text-right font-mono-num text-xs text-slate-900"
                            />
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {formatCurrency(
                              st.roundedPayout,
                              campaign.currency,
                            )}
                          </td>
                        </>
                      ) : sharingMode === 'manual_amount' ? (
                        <>
                          <td className="py-3 px-4 text-right">
                            <input
                              type="number"
                              min={0}
                              value={ov?.participationAmount ?? ''}
                              placeholder={String(
                                Math.round(st.participationMoney),
                              )}
                              onChange={(e) =>
                                updateOverride(st.tester.id, {
                                  participationAmount:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(
                                          0,
                                          Number(e.target.value) || 0,
                                        ),
                                })
                              }
                              className="w-24 min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg text-right font-mono-num text-xs text-slate-900"
                            />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <input
                              type="number"
                              min={0}
                              value={ov?.performanceAmount ?? ''}
                              placeholder="0"
                              onChange={(e) =>
                                updateOverride(st.tester.id, {
                                  performanceAmount:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(
                                          0,
                                          Number(e.target.value) || 0,
                                        ),
                                })
                              }
                              className="w-24 min-h-[36px] px-2.5 py-1 border border-slate-300 rounded-lg text-right font-mono-num text-xs text-slate-900"
                            />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <input
                              type="number"
                              min={0}
                              value={ov?.finalPayout ?? ''}
                              placeholder={String(st.roundedPayout)}
                              onChange={(e) =>
                                updateOverride(st.tester.id, {
                                  finalPayout:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(
                                          0,
                                          Number(e.target.value) || 0,
                                        ),
                                })
                              }
                              className="w-28 min-h-[36px] px-2.5 py-1 border border-slate-400 rounded-lg text-right font-mono-num font-bold text-xs text-slate-900"
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-3 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                            {formatCurrency(
                              st.participationMoney,
                              campaign.currency,
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                            {formatCurrency(
                              st.performanceShare,
                              campaign.currency,
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {formatCurrency(
                              st.roundedPayout,
                              campaign.currency,
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inspect Log & Full Template Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Delete log">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl spring-modal">
            <h3 className="font-display text-lg font-bold text-slate-900">Delete {deleteTarget.testCaseId}?</h3>
            <p className="mt-1 text-sm text-slate-600">
              This removes {deleteTarget.testerName}&apos;s log and its points. It can&apos;t be undone.
            </p>
            {(() => {
              const files = deleteTarget.evidenceFiles?.length
                ? deleteTarget.evidenceFiles
                : deleteTarget.evidenceFileId
                  ? [{fileId: deleteTarget.evidenceFileId, name: 'Evidence file', mimeType: ''}]
                  : [];
              return files.length ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-bold text-amber-900">
                    {files.length} evidence {files.length === 1 ? 'file' : 'files'} will move to your Drive trash (restorable for 30 days):
                  </p>
                  <ul className="mt-1 list-disc pl-4 text-xs text-amber-900">
                    {files.map((f) => (
                      <li key={f.fileId} className="truncate">{f.name}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">This log has no uploaded evidence files.</p>
              );
            })()}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void handleDeleteLog(deleteTarget)}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {busyId === deleteTarget.id ? 'Deleting…' : 'Delete log and evidence'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 cursor-pointer"
              >
                Keep
              </button>
            </div>
          </div>
        </div>
      )}

      {markCorrectedOpen && campaign && (
        <MarkCorrectedModal
          campaign={campaign}
          onClose={() => setMarkCorrectedOpen(false)}
          onDone={(updated, r) => {
            setCampaign(updated);
            setMarkCorrectedOpen(false);
            const parts = [
              r.corrected ? `${r.corrected} ${r.corrected === 1 ? 'log' : 'logs'} marked “${FIX_STATUS_LABEL.closed}”` : '',
              r.registered ? `${r.registered} put in the gap register` : '',
            ].filter(Boolean);
            if (r.warning) setError(r.warning);
            toast(parts.join(' · ') || 'Saved');
          }}
        />
      )}

      {gapModalOpen && campaign && selectedLogs.length > 0 && (
        <GapRegisterModal
          campaign={campaign}
          logs={selectedLogs}
          onClose={() => setGapModalOpen(false)}
          onDone={(updated, message) => {
            setCampaign(updated);
            setGapModalOpen(false);
            setSelectedLogIds(new Set());
            toast(message);
          }}
        />
      )}

      {previewLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-xl spring-modal">
            <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <BrandLogo size="sm" />
                <div>
                  <div className="font-mono-num text-xs font-bold text-slate-500">
                    {previewLog.testCaseId} · {previewLog.testResult} · +
                    {previewLog.xp} Pts · Log v{previewLog.version ?? 1}
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    {previewLog.testTitle || previewLog.description}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLog(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Structured Template Header Block */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs mb-4">
              <div className="space-y-1">
                <div>
                  <span className="text-slate-500">Project Name:</span>{' '}
                  <strong className="text-slate-900">
                    {previewLog.projectName ||
                      campaign.projectName ||
                      campaign.name}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Module Name:</span>{' '}
                  <strong className="text-slate-900">
                    {previewLog.moduleName || campaign.moduleName || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Release Version:</span>{' '}
                  <strong className="font-mono-num text-slate-900">
                    {previewLog.releaseVersion ||
                      campaign.releaseVersion ||
                      '—'}
                  </strong>
                </div>
              </div>
              <div className="space-y-1">
                <div>
                  <span className="text-slate-500">Test Designed by:</span>{' '}
                  <strong className="text-slate-900">
                    {previewLog.testDesignedBy || previewLog.testerName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Test Designed date:</span>{' '}
                  <strong className="font-mono-num text-slate-900">
                    {previewLog.testDesignedDate || previewLog.date}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Test Executed by:</span>{' '}
                  <strong className="text-slate-900">
                    {previewLog.testerName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Test Execution date:</span>{' '}
                  <strong className="font-mono-num text-slate-900">
                    {previewLog.date}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs mb-4">
              <div className="p-2.5 rounded-lg border border-slate-200">
                <div className="text-slate-500 font-semibold">
                  Pre-condition
                </div>
                <div className="text-slate-900 mt-0.5">
                  {previewLog.prerequisite || 'NA'}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200">
                <div className="text-slate-500 font-semibold">Dependencies</div>
                <div className="text-slate-900 mt-0.5">
                  {previewLog.dependencies || 'NA'}
                </div>
              </div>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              <div>
                <div className="text-xs font-bold text-slate-500">
                  Test Summary
                </div>
                <p>{previewLog.description}</p>
              </div>
              {previewLog.steps && (
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Test Steps
                  </div>
                  <p className="whitespace-pre-line">{previewLog.steps}</p>
                </div>
              )}
              {previewLog.inputs && (
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Test Data
                  </div>
                  <p className="whitespace-pre-line">{previewLog.inputs}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Expected Result
                  </div>
                  <p>{previewLog.expectedOutput || '—'}</p>
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Post-condition
                  </div>
                  <p>{previewLog.postCondition || '—'}</p>
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Actual Result
                  </div>
                  <p>{previewLog.actualOutput || '—'}</p>
                </div>
              </div>
              {(previewLog.evidenceNote || previewLog.evidenceMeta) && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-xs font-bold text-sky-800">Evidence shows</div>
                  {previewLog.evidenceNote && <p>{previewLog.evidenceNote}</p>}
                  {previewLog.evidenceMeta && (
                    <p className="text-[11px] text-sky-800 mt-1 break-all">
                      {previewLog.evidenceMeta.name}
                      {previewLog.evidenceMeta.mimeType ? ` · ${previewLog.evidenceMeta.mimeType}` : ''}
                      {previewLog.evidenceMeta.size
                        ? ` · ${(previewLog.evidenceMeta.size / 1024 / 1024).toFixed(1)} MB`
                        : ''}
                    </p>
                  )}
                </div>
              )}
              {previewLog.durationSec ? (
                <div>
                  <div className="text-xs font-bold text-slate-500">Time taken</div>
                  <p>{formatDuration(previewLog.durationSec)} <span className="text-xs text-slate-500">(form opened to submitted)</span></p>
                </div>
              ) : null}
              {previewLog.device && (
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    Device / Browser
                  </div>
                  <p>{previewLog.device}</p>
                </div>
              )}
              {campaign.customFields &&
                campaign.customFields.length > 0 &&
                previewLog.customValues &&
                Object.keys(previewLog.customValues).length > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="text-xs font-bold text-slate-600">
                      Custom Campaign Fields
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {campaign.customFields.map((field) => {
                        const val = previewLog.customValues?.[field.id];
                        if (!val) return null;
                        return (
                          <div key={field.id}>
                            <div className="text-slate-500">{field.label}</div>
                            {field.type === 'url' &&
                            /^https?:\/\//i.test(val) ? (
                              <a
                                href={val}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 break-all"
                              >
                                {val}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <div className="font-semibold text-slate-900 break-words">
                                {val}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              <div>
                <div className="text-xs font-bold text-slate-500 mb-0.5">
                  Version &amp; Proof Timestamp
                </div>
                <p className="font-mono-num text-xs text-slate-700">
                  Log v{previewLog.version ?? 1} · Created{' '}
                  {new Date(previewLog.createdAt).toLocaleString()}
                  {previewLog.updatedAt &&
                    previewLog.updatedAt !== previewLog.createdAt &&
                    ` · Updated ${new Date(previewLog.updatedAt).toLocaleString()}`}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-slate-700">Admin response</div>
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      previewLog.isDuplicate
                        ? 'bg-violet-100 text-violet-800 border border-violet-300'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}
                  >
                    {previewLog.isDuplicate ? 'Duplicate' : 'Original'}
                  </span>
                  {previewLog.severity === 'Improvement' && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        previewLog.accepted
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {previewLog.accepted ? '✓ Accepted' : 'Not accepted'}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      previewLog.testResult === 'Pass'
                        ? 'bg-sky-100 text-sky-800 border-sky-300'
                        : 'bg-rose-100 text-rose-800 border-rose-300'
                    }`}
                  >
                    {previewLog.testResult}
                  </span>
                </div>
                {previewLog.adminComment ? (
                  <div className="text-sm text-slate-800">
                    <p className="whitespace-pre-wrap break-words">{previewLog.adminComment}</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      — {previewLog.adminCommentBy || 'Admin'}
                      {previewLog.adminCommentAt
                        ? ` · ${new Date(previewLog.adminCommentAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No admin response yet.</p>
                )}
                {previewLog.testerReply && (
                  <div className="text-sm text-slate-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                    <p className="text-[11px] font-bold text-sky-800 mb-0.5">
                      Tester reply
                      {previewLog.testerReplyAt
                        ? ` · ${new Date(previewLog.testerReplyAt).toLocaleString()}`
                        : ''}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{previewLog.testerReply}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="text-xs font-semibold text-slate-600">Review:</span>
                  <ReviewBadge status={previewLog.reviewStatus} />
                  {previewLog.reviewedBy && previewLog.reviewStatus !== 'pending' && (
                    <span className="text-[11px] text-slate-500">
                      by {previewLog.reviewedBy}
                      {previewLog.reviewedAt ? ` · ${new Date(previewLog.reviewedAt).toLocaleString()}` : ''}
                    </span>
                  )}
                  {previewLog.reviewNote && (
                    <span className="w-full text-xs text-slate-700">“{previewLog.reviewNote}”</span>
                  )}
                </div>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-600">Fix status:</span>
                    <select
                      value={previewLog.fixStatus ?? 'none'}
                      disabled={bulkBusy}
                      onChange={async (e) => {
                        const v = e.target.value;
                        setBulkBusy(true);
                        setError('');
                        try {
                          setCampaign(
                            await runAdminActionApi(campaign.id, {action: 'set_fix_status', logIds: [previewLog.id], fixStatus: v === 'none' ? null : v}),
                          );
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Could not set the fix status');
                        } finally {
                          setBulkBusy(false);
                        }
                      }}
                      aria-label="Fix status"
                      className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold cursor-pointer"
                    >
                      <option value="none">Not set</option>
                      {FIX_STATUSES.map((f) => (
                        <option key={f} value={f}>
                          {FIX_STATUS_LABEL[f]}
                        </option>
                      ))}
                    </select>
                    {previewLog.gap ? <GapBadge gap={previewLog.gap} fixStatus={previewLog.fixStatus} /> : previewLog.testResult === 'Fail' ? <span className="text-[11px] text-slate-500">Not in the gap register</span> : null}
                  </div>
                  {previewLog.gap && (
                    <p className="text-xs text-slate-700">
                      Gap register{previewLog.gap.register ? ` (${previewLog.gap.register})` : ''}: {previewLog.gap.ref}
                      {previewLog.gap.phase ? ` · phase ${previewLog.gap.phase}` : ''}
                    </p>
                  )}
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-slate-700">History ({previewLog.history?.length ?? 0})</summary>
                    {previewLog.history?.length ? (
                      <ol className="mt-1 max-h-48 space-y-1 overflow-y-auto text-xs text-slate-700">
                        {[...previewLog.history].reverse().map((h, i) => (
                          <li key={i}>
                            <span className="text-slate-500">{new Date(h.at).toLocaleString()}</span> · <strong>{h.by}</strong>
                            {h.via === 'assistant' ? ` (via ${ASSISTANT_NAME})` : ''}: {h.what}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">No changes recorded yet. Reviews, fix status and gap register changes are listed here from now on.</p>
                    )}
                  </details>
                </div>
                <textarea
                  rows={3}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Write a response to this tester, e.g. what was approved, what to fix, or why it's a duplicate…"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm"
                  maxLength={1000}
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyId === previewLog.id}
                    onClick={() => void handleReview(previewLog, 'approve', commentDraft)}
                    className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" /> Finalize
                  </button>
                  <button
                    type="button"
                    disabled={busyId === previewLog.id}
                    onClick={() => void handleReview(previewLog, 'changes', commentDraft)}
                    title="Uses the response above as what to fix; the tester can fix and resend"
                    className="min-h-[42px] rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Send back for fix
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Send back uses what you wrote above as what to fix. Finalizing moves you to the next log in review.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === previewLog.id}
                    onClick={() =>
                      void handleAction(
                        'set_admin_comment',
                        previewLog.id,
                        undefined,
                        undefined,
                        commentDraft,
                      )
                    }
                    className="min-h-[38px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {busyId === previewLog.id ? 'Saving…' : 'Save response'}
                  </button>
                  {previewLog.adminComment && (
                    <button
                      type="button"
                      disabled={busyId === previewLog.id}
                      onClick={() => {
                        setCommentDraft('');
                        void handleAction(
                          'set_admin_comment',
                          previewLog.id,
                          undefined,
                          undefined,
                          '',
                        );
                      }}
                      className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Clear response
                    </button>
                  )}
                  <span className="text-[11px] text-slate-500">
                    The tester sees this response.
                  </span>
                </div>
              </div>
              {previewLog.screenshotUrl && (
                <div>
                  <div className="text-xs font-bold text-slate-500 mb-1.5">
                    Google Drive Evidence
                  </div>
                  {previewLog.screenshotUrl.startsWith('data:image/') ? (
                    <img
                      src={previewLog.screenshotUrl}
                      alt="Test log screenshot"
                      className="w-full rounded-xl border border-slate-200 max-h-72 object-contain bg-slate-50"
                    />
                  ) : (
                    <a
                      href={previewLog.screenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-900"
                    >
                      Open Google Drive Proof
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {previewLog.evidenceFiles && previewLog.evidenceFiles.length > 1 && (
                    <ul className="mt-2 space-y-1">
                      {previewLog.evidenceFiles.slice(1).map((f) => (
                        <li key={f.fileId}>
                          <a
                            href={`https://drive.google.com/file/d/${encodeURIComponent(f.fileId)}/view`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-sky-700 hover:underline break-all"
                          >
                            {f.name || 'Evidence file'}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <DeleteCampaignModal
          campaignName={campaign.name}
          deleting={deletingCampaign}
          error={error}
          leftovers={deleteLeftovers}
          onCancel={() => {
            setShowDeleteModal(false);
            if (deleteLeftovers.length > 0) onNavigate('/');
          }}
          onConfirm={() => void handleDeleteCampaign()}
        />
      )}
      {campaign && campaign.canManage !== false && <PooliePanel campaign={campaign} onCampaignUpdated={setCampaign} />}
    </AppShell>
  );
}

/** Where a failed issue is in being fixed. */
function FixBadge({status}: {status?: LogFixStatus}) {
  if (!status) return null;
  const cls = {
    in_progress: 'bg-orange-50 text-orange-800 border-orange-200',
    retest: 'bg-sky-50 text-sky-800 border-sky-200',
    closed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  }[status];
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${cls}`}>{FIX_STATUS_LABEL[status]}</span>;
}

function GapBadge({gap, fixStatus}: {gap: NonNullable<TestLog['gap']>; fixStatus?: LogFixStatus}) {
  const corrected = fixStatus === 'closed';
  return (
    <span
      title={`Gap register${gap.register ? ` (${gap.register})` : ''}: ${gap.ref}${corrected ? ' · corrected' : ' · not yet corrected'}`}
      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${
        corrected ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-violet-200 bg-violet-50 text-violet-800'
      }`}
    >
      {corrected ? '✓ ' : ''}Gap register{gap.phase ? ` · phase ${gap.phase}` : ''}{corrected ? ' · corrected' : ''}
    </span>
  );
}

/** Lifecycle stage of a QA log (no status = from before reviews, finalized). */
function ReviewBadge({status}: {status?: TestLog['reviewStatus']}) {
  const map = {
    pending: ['In review', 'bg-amber-50 text-amber-800 border-amber-200'],
    approved: ['Finalized', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
    rejected: ['Fix needed', 'bg-sky-50 text-sky-800 border-sky-200'],
    changes: ['Fix needed', 'bg-sky-50 text-sky-800 border-sky-200'],
  } as const;
  const [label, cls] = map[status || 'approved'];
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${cls}`}>{label}</span>;
}
