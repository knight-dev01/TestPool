import {SideBySideBar} from '../components/SideBySideBar.tsx';
import {addToOutbox, isNetworkError} from '../lib/offline.ts';
import {
  canCaptureScreen,
  canRecordScreen,
  captureScreenOnce,
  detectBrowserAndOs,
  isCompactWindow,
  startScreenRecording,
  stopScreenShare,
  type ScreenRecording,
} from '../lib/sideBySide.ts';
import {CuteLoader, Spinner} from '../components/CuteLoader.tsx';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  ShieldAlert,
  UploadCloud,
  Camera,
  Mic,
  Square,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {AppPreviewCard} from '../components/AppPreviewCard.tsx';
import {TesterInfoCard} from '../components/TesterInfoCard.tsx';
import {MyAssignmentCard, takeTaskForLog} from '../components/Assignments.tsx';
import {RuleChecklist} from '../components/EarningsHero.tsx';
import {WaveEdge} from '../components/PoolArt.tsx';
import {CelebrateArt, WaitingArt} from '../components/Illustrations.tsx';
import {RulesOverlayModal} from '../components/RulesOverlayModal.tsx';
import {
  checkDriveLinkApi,
  type DriveVisibility,
  fetchCampaign,
  getEvidenceTargetApi,
  submitLogApi,
  uploadEvidenceApi,
} from '../lib/api.ts';
import {cleanPastedUrl} from '../lib/url.ts';
import {useAuth} from '../lib/auth.ts';
import {
  calculateCampaignSummary,
  calculateLogXp,
  findMissingLogField,
  formatCurrency,
  getLocalDateString,
  getLogFieldRules,
  isEvidenceRequiredForResult,
  isMoneyUndecided,
  type LogFieldRule,
  isAwaitingStart,
  isCampaignExpiredByClock,
} from '../lib/calculate.ts';
import {
  getGoogleAccessToken,
  uploadScreenshotToDrive,
} from '../lib/googleWorkspace.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {caseProgress} from '../lib/qat.ts';
import {useLiveRefresh} from '../lib/useLiveRefresh.ts';
import {isValidGoogleDriveUrl} from '../lib/versioning.ts';
import type {
  AssignedTask,
  Campaign,
  TestLog,
  TesterStanding,
  TestPriority,
  TestResult,
  TestSeverity,
} from '../types/testpool.ts';

interface LogPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

export function LogPage({campaignId, onNavigate}: LogPageProps) {
  const {user} = useAuth();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);

  const todayStr = getLocalDateString();
  const [projectName, setProjectName] = useState(
    () => campaign?.projectName || campaign?.name || '',
  );
  const [moduleName, setModuleName] = useState(
    () => campaign?.moduleName || '',
  );
  const [releaseVersion, setReleaseVersion] = useState(
    () => campaign?.releaseVersion || 'v1.0',
  );
  const [testDesignedBy, setTestDesignedBy] = useState(user?.name || '');
  const [testDesignedDate, setTestDesignedDate] = useState(todayStr);
  const [testerName, setTesterName] = useState(user?.name || '');
  const [date, setDate] = useState(todayStr);

  const [prerequisite, setPrerequisite] = useState('');
  const [dependencies, setDependencies] = useState('');
  const [priority, setPriority] = useState<TestPriority>('Medium');

  const [testCaseId, setTestCaseId] = useState('');
  const [testTitle, setTestTitle] = useState('');
  const [description, setDescription] = useState('');
  // Task picked from "Assigned to you" (prefills the form, marks it done).
  const [assignedTask, setAssignedTask] = useState(() => takeTaskForLog(campaignId));
  // The case's own fields (ID, title, steps, expected, module, priority) are
  // locked, so they always win over a restored draft or an earlier case.
  // `fresh`: a new case was just picked, so clear what the last one left.
  function applyAssignedTask(task: AssignedTask, fresh: boolean) {
    setTestTitle(task.title);
    setDescription((prev) => (fresh ? task.details || task.title : prev || task.details || task.title));
    if (task.caseId || fresh) setTestCaseId(task.caseId || '');
    if (task.steps || fresh) setSteps(task.steps || '');
    if (task.expected || fresh) setExpectedOutput(task.expected || '');
    if (task.module) setModuleName(task.module);
    const p = (task.priority || '').toLowerCase();
    if (p.startsWith('h')) setPriority('High' as TestPriority);
    else if (p.startsWith('l')) setPriority('Low' as TestPriority);
    else if (p.startsWith('m') || fresh) setPriority('Medium' as TestPriority);
  }
  const [steps, setSteps] = useState('');
  const [inputs, setInputs] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [postCondition, setPostCondition] = useState('');
  const [actualOutput, setActualOutput] = useState('');
  const [testResult, setTestResult] = useState<TestResult>('Fail');
  const [severity, setSeverity] = useState<TestSeverity>('Minor');

  const [device, setDevice] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [driveVisibility, setDriveVisibility] = useState<
    DriveVisibility | 'checking' | null
  >(null);
  const [submitted, setSubmitted] = useState<TestLog | null>(null);
  // Offline: evidence kept on this device until it can be uploaded, and a note after saving.
  const [localFiles, setLocalFiles] = useState<File[]>([]);
  const [savedOffline, setSavedOffline] = useState('');
  // Automatic timer: starts when the form opens, stops on submit. Testers
  // can't see or control it; admins see it in reports only. Kept per tab so
  // a refresh doesn't restart it.
  const timerKey = `tp-log-start:${campaignId}`;
  useEffect(() => {
    if (!sessionStorage.getItem(timerKey)) sessionStorage.setItem(timerKey, String(Date.now()));
  }, [timerKey]);
  // Company Drive: evidence uploads straight into the admin's Drive.
  // Testers can attach several files to one log.
  const [evidenceMode, setEvidenceMode] = useState<'company' | 'link' | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<
    {fileId: string; name: string; mimeType: string; size?: number}[]
  >([]);
  const [uploadingName, setUploadingName] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [recording, setRecording] = useState<ScreenRecording | null>(null);
  const [recordingHasMic, setRecordingHasMic] = useState(false);
  const recordingRef = useRef<ScreenRecording | null>(null);
  const [pasteInstead, setPasteInstead] = useState(false);
  const useCompanyDrive = evidenceMode === 'company' && !pasteInstead;

  useEffect(() => {
    let active = true;
    getEvidenceTargetApi(campaignId)
      .then((m) => active && setEvidenceMode(m))
      .catch(() => active && setEvidenceMode('link'));
    return () => {
      active = false;
    };
  }, [campaignId]);

  // Check (debounced) whether the evidence link opens without signing in.
  useEffect(() => {
    const url = cleanPastedUrl(screenshotUrl);
    if (!isValidGoogleDriveUrl(url)) {
      setDriveVisibility(null);
      return;
    }
    setDriveVisibility('checking');
    let active = true;
    const t = window.setTimeout(() => {
      checkDriveLinkApi(url)
        .then((v) => active && setDriveVisibility(v))
        .catch(() => active && setDriveVisibility('unknown'));
    }, 600);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [screenshotUrl]);
  const [driveNotice, setDriveNotice] = useState('');
  const [comments, setComments] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  // Highlight missing fields only after the first submit attempt.
  const [attempted, setAttempted] = useState(false);
  // Share before/after this log, for the "₦X added" screen.
  const [reward, setReward] = useState<{
    before: number;
    after: number;
    points: number;
    logsCount: number;
    daysLogged: number;
    qualified: boolean;
    standing?: TesterStanding;
  } | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [showEnvironmentFields, setShowEnvironmentFields] = useState(false);
  const compact = isCompactWindow();
  const [showRulesOverlay, setShowRulesOverlay] = useState(!compact);
  useEffect(
    () => () => {
      stopScreenShare();
      recordingRef.current?.cancel();
    },
    [],
  );

  // Auto-fill Device/Browser from the real browser + OS (editable afterwards).
  useEffect(() => {
    let active = true;
    detectBrowserAndOs()
      .then((s) => {
        if (active) setDevice((prev) => prev || s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // ---- In-progress draft persistence (refresh/navigation safe) ----
  // Saved per campaign + tester in localStorage; restored on load and
  // cleared only after a successful submit.
  const draftKey = `testpool:log-draft:${campaignId}:${user?.uid ?? 'anon'}`;
  const draftRestored = useRef(false);
  const [draftNotice, setDraftNotice] = useState(false);

  function clearLogDraft() {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!user?.uid || draftRestored.current) return;
    draftRestored.current = true;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      setDraftNotice(true);
      const str = (k: string) =>
        typeof d[k] === 'string' && d[k] ? (d[k] as string) : undefined;
      if (str('projectName')) setProjectName(str('projectName')!);
      if (str('moduleName')) setModuleName(str('moduleName')!);
      if (str('releaseVersion')) setReleaseVersion(str('releaseVersion')!);
      if (str('testDesignedBy')) setTestDesignedBy(str('testDesignedBy')!);
      if (str('testDesignedDate')) setTestDesignedDate(str('testDesignedDate')!);
      if (str('testerName')) setTesterName(str('testerName')!);
      if (str('date')) setDate(str('date')!);
      if (str('prerequisite')) setPrerequisite(str('prerequisite')!);
      if (str('dependencies')) setDependencies(str('dependencies')!);
      if (str('priority') === 'High' || str('priority') === 'Low' || str('priority') === 'Medium')
        setPriority(str('priority') as TestPriority);
      if (str('testCaseId')) setTestCaseId(str('testCaseId')!);
      if (str('testTitle')) setTestTitle(str('testTitle')!);
      if (str('description')) setDescription(str('description')!);
      if (str('steps')) setSteps(str('steps')!);
      if (str('inputs')) setInputs(str('inputs')!);
      if (str('expectedOutput')) setExpectedOutput(str('expectedOutput')!);
      if (str('postCondition')) setPostCondition(str('postCondition')!);
      if (str('actualOutput')) setActualOutput(str('actualOutput')!);
      if (str('testResult') === 'Pass' || str('testResult') === 'Fail')
        setTestResult(str('testResult') as TestResult);
      const sev = str('severity');
      if (sev === 'Critical' || sev === 'Major' || sev === 'Minor' || sev === 'Improvement' || sev === 'None')
        setSeverity(sev as TestSeverity);
      if (str('device')) setDevice(str('device')!);
      if (str('screenshotUrl')) setScreenshotUrl(str('screenshotUrl')!);
      if (str('comments')) setComments(str('comments')!);
      if (str('evidenceNote')) setEvidenceNote(str('evidenceNote')!);
      if (d.customValues && typeof d.customValues === 'object')
        setCustomValues(d.customValues as Record<string, string>);
      if (Array.isArray(d.evidenceFiles)) {
        setEvidenceFiles(
          (d.evidenceFiles as unknown[]).filter(
            (f): f is {fileId: string; name: string; mimeType: string; size?: number} =>
              Boolean(f) &&
              typeof f === 'object' &&
              typeof (f as {fileId?: unknown}).fileId === 'string',
          ),
        );
      }
    } catch {
      // corrupted draft: start fresh
    } finally {
      // A case picked from "Assigned to you" beats whatever the draft held.
      if (assignedTask) applyAssignedTask(assignedTask, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, user?.uid]);

  useEffect(() => {
    if (!draftRestored.current || !user?.uid) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          projectName,
          moduleName,
          releaseVersion,
          testDesignedBy,
          testDesignedDate,
          testerName,
          date,
          prerequisite,
          dependencies,
          priority,
          testCaseId,
          testTitle,
          description,
          steps,
          inputs,
          expectedOutput,
          postCondition,
          actualOutput,
          testResult,
          severity,
          device,
          screenshotUrl,
          comments,
          evidenceNote,
          customValues,
          evidenceFiles,
        }),
      );
    } catch {
      // storage full/blocked: draft just won't persist
    }
  }, [
    draftKey,
    user?.uid,
    projectName,
    moduleName,
    releaseVersion,
    testDesignedBy,
    testDesignedDate,
    testerName,
    date,
    prerequisite,
    dependencies,
    priority,
    testCaseId,
    testTitle,
    description,
    steps,
    inputs,
    expectedOutput,
    postCondition,
    actualOutput,
    testResult,
    severity,
    device,
    screenshotUrl,
    comments,
    evidenceNote,
    customValues,
    evidenceFiles,
  ]);

  // Live assignments/standing while the form is open; the form is untouched.
  useLiveRefresh(() => fetchCampaign(campaignId).then(setCampaign), !loading);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchCampaign(campaignId);
        if (active) {
          setCampaign(data);
          setDate(todayStr);
          setProjectName((prev) => prev || data.projectName || data.name);
          setModuleName((prev) => prev || data.moduleName || '');
          setReleaseVersion((prev) => prev || data.releaseVersion || 'v1.0');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [campaignId, todayStr]);

  // Open assigned cases, for the notice when own cases are off.
  const myTesterId = campaign?.testers.find((t) => t.userId === user?.uid)?.id;
  const myProgress = campaign && myTesterId ? caseProgress(campaign, myTesterId) : undefined;
  const myOpenTasks = (myTesterId ? campaign?.assignments?.[myTesterId]?.tasks ?? [] : []).filter((t) => !myProgress?.has(t.id)).length;
  const previewXp = campaign
    ? calculateLogXp(testResult, severity, false, campaign.pointsConfig)
    : 0;

  const hasDriveAuth = Boolean(getGoogleAccessToken());
  // Fail/Bug always needs evidence; a Pass needs it only while the campaign
  // keeps "Require evidence for Pass cases" on in Settings.
  const evidenceRequired = campaign
    ? isEvidenceRequiredForResult(campaign, testResult)
    : true;

  function handleResultChange(next: TestResult) {
    setTestResult(next);
    if (next === 'Pass') {
      setSeverity('None');
    } else if (severity === 'None') {
      setSeverity('Minor');
    }
  }

  async function handleCompanyUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    for (const file of files) {
      await uploadEvidenceFile(file);
    }
  }

  async function handleCaptureScreen() {
    setError('');
    try {
      // One-shot: pick Entire screen, one frame is grabbed, share closes.
      const shot = await captureScreenOnce();
      await uploadEvidenceFile(shot);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') return; // cancelled
      setError(err instanceof Error ? err.message : 'Could not capture the screen');
    }
  }

  async function handleToggleRecording() {
    setError('');
    if (recordingRef.current) {
      const rec = recordingRef.current;
      recordingRef.current = null;
      setRecording(null);
      try {
        const file = await rec.stop();
        await uploadEvidenceFile(file);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Recording failed');
      }
      return;
    }
    try {
      const rec = await startScreenRecording({
        onEnded: (file) => {
          recordingRef.current = null;
          setRecording(null);
          void uploadEvidenceFile(file);
        },
      });
      recordingRef.current = rec;
      setRecording(rec);
      setRecordingHasMic(rec.hasMic);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') return; // cancelled
      setError(err instanceof Error ? err.message : 'Could not start recording');
    }
  }

  async function uploadEvidenceFile(file: File) {
    if (!campaign) return;
    setError('');
    if (!navigator.onLine) {
      setLocalFiles((prev) => [...prev, file]);
      return;
    }
    setUploadingName(file.name);
    setUploadPct(0);
    try {
      const {fileId} = await uploadEvidenceApi(campaign.id, file, date || todayStr, setUploadPct);
      setEvidenceFiles((prev) => [
        ...prev,
        {
          fileId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
        },
      ]);
    } catch (err) {
      if (isNetworkError(err)) setLocalFiles((prev) => [...prev, file]);
      else setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadPct(null);
      setUploadingName('');
    }
  }

  async function handleDriveUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDrive(true);
    setError('');
    setDriveNotice('');
    try {
      const uploaded = await uploadScreenshotToDrive(
        file,
        `TestPool - ${campaign?.name ?? 'evidence'} - ${testerName || 'me'}`,
      );
      setScreenshotUrl(uploaded.webViewLink);
      setDriveNotice(
        uploaded.shared
          ? 'Uploaded to your Drive and shared as view-only link.'
          : 'Uploaded to your Drive. Set it to "Anyone with the link".',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to upload to Google Drive',
      );
    } finally {
      setUploadingDrive(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign) return;

    if (!testerName.trim()) {
      setError('Test Executed by (tester name) is required');
      return;
    }
    if (date > todayStr) {
      setError('Cannot log a future execution date');
      return;
    }
    if (
      !campaign.allowEarlyTesting &&
      (date < campaign.startDate || date > campaign.endDate)
    ) {
      setError(
        `Execution date must fall within ${campaign.startDate} and ${campaign.endDate}`,
      );
      return;
    }
    const fieldValues = {
      testTitle,
      description,
      steps,
      expectedOutput,
      actualOutput,
      device,
      evidenceNote,
    };
    const missing = findMissingLogField(getLogFieldRules(campaign, testResult), fieldValues);
    if (missing) {
      setAttempted(true);
      setError(missing.message);
      if (missing.rule.key === 'device') setShowEnvironmentFields(true);
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-field="${missing.rule.key}"]`);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
        el?.focus({preventScroll: true});
      }, 50);
      return;
    }
    if (useCompanyDrive) {
      if (recordingRef.current) {
        setError('Stop the recording first — it attaches as evidence when it stops.');
        return;
      }
      if (uploadPct !== null) {
        setError('Wait for the upload to finish');
        return;
      }
      if (evidenceRequired && evidenceFiles.length === 0 && localFiles.length === 0) {
        setError('Upload your evidence');
        return;
      }
    } else if (
      (evidenceRequired && !isValidGoogleDriveUrl(screenshotUrl)) ||
      (!evidenceRequired && cleanPastedUrl(screenshotUrl) && !isValidGoogleDriveUrl(screenshotUrl))
    ) {
      setError(
        evidenceRequired
          ? 'Add a Google Drive link to your evidence'
          : 'That link isn’t a Google Drive link — fix it or clear it to submit this Pass without evidence',
      );
      return;
    }

    for (const cf of campaign.customFields ?? []) {
      const val = (customValues[cf.id] || '').trim();
      if (cf.required && !val) {
        setError(`Custom field "${cf.label}" is required.`);
        return;
      }
    }

    setSubmitting(true);
    setError('');
    setSavedOffline('');
    const body = {
        campaignId: campaign.id,
        testerName: testerName.trim(),
        date,
        projectName: projectName.trim() || campaign.projectName || campaign.name,
        moduleName: moduleName.trim(),
        releaseVersion: releaseVersion.trim(),
        testDesignedBy: testDesignedBy.trim() || testerName.trim(),
        testDesignedDate: testDesignedDate || date,
        dependencies: dependencies.trim(),
        testTitle: testTitle.trim(),
        description: description.trim(),
        priority,
        prerequisite: prerequisite.trim(),
        steps: steps.trim(),
        inputs: inputs.trim(),
        expectedOutput: expectedOutput.trim(),
        postCondition: postCondition.trim(),
        actualOutput: actualOutput.trim(),
        testResult,
        severity,
        device: device.trim(),
        ...(assignedTask ? {assignmentTaskId: assignedTask.id} : {}),
        ...(() => {
          const started = Number(sessionStorage.getItem(timerKey));
          const sec = started ? Math.round((Date.now() - started) / 1000) : 0;
          // Over 8 hours means the tab was left open: don't report a time.
          return sec > 0 && sec <= 8 * 3600 ? {durationSec: sec} : {};
        })(),
        ...(useCompanyDrive ? {screenshotUrl: ''} : {screenshotUrl: cleanPastedUrl(screenshotUrl)}),
        comments: comments.trim(),
        evidenceNote: evidenceNote.trim(),
        ...(Object.keys(customValues).length > 0 ? {customValues} : {}),
      };
    // Keep this log on the device; it's sent (files first) when the connection is back.
    const saveOffline = async () => {
      await addToOutbox({
        kind: 'qa-log',
        label: `${testTitle.trim() || 'Test log'} · ${campaign.name}`,
        payload: {campaignId: campaign.id, date, body, fileIds: evidenceFiles.map((f) => f.fileId), useCompanyDrive},
        files: localFiles.map((f) => ({name: f.name, type: f.type || 'application/octet-stream', blob: f})),
      });
      clearLogDraft();
      sessionStorage.setItem(timerKey, String(Date.now()));
      setSavedOffline(`“${testTitle.trim() || 'Your log'}” is saved on this device. It will be sent automatically when you’re back online.`);
      setTestTitle('');
      setDescription('');
      setSteps('');
      setInputs('');
      setExpectedOutput('');
      setActualOutput('');
      setEvidenceNote('');
      setComments('');
      setScreenshotUrl('');
      setEvidenceFiles([]);
      setLocalFiles([]);
      setAssignedTask(null);
      setAttempted(false);
      window.scrollTo({top: 0, behavior: 'smooth'});
    };
    try {
      if (!navigator.onLine) {
        await saveOffline();
        return;
      }
      // Evidence picked while offline uploads now.
      const lateIds: string[] = [];
      for (const f of localFiles) lateIds.push((await uploadEvidenceApi(campaign.id, f, date || todayStr)).fileId);
      const ids = [...evidenceFiles.map((f) => f.fileId), ...lateIds];
      const result = await submitLogApi({
        ...body,
        ...(useCompanyDrive && ids.length ? {evidenceFileId: ids[0], evidenceFileIds: ids} : {}),
      });
      const mine = (c: Campaign) =>
        calculateCampaignSummary(c).standings.find((st) => st.tester.id === result.log.testerId);
      const beforeStanding = mine(campaign);
      const afterStanding = mine(result.campaign);
      setReward({
        before: beforeStanding?.roundedPayout ?? 0,
        after: afterStanding?.roundedPayout ?? 0,
        points: afterStanding?.totalXp ?? result.log.xp,
        logsCount: afterStanding?.casesCount ?? 0,
        daysLogged: afterStanding?.daysLogged ?? 0,
        qualified: Boolean(afterStanding?.qualifiesForPerformance),
        standing: afterStanding,
      });
      setCampaign(result.campaign);
      setAttempted(false);
      setSubmitted(result.log);
      clearLogDraft();
      // The next case starts timing now.
      sessionStorage.setItem(timerKey, String(Date.now()));
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (err) {
      if (isNetworkError(err)) {
        try {
          await saveOffline();
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : 'Could not save it on this device');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Failed to submit test log');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AppShell campaignId={campaignId} activeTab="log" onNavigate={onNavigate}>
        <CuteLoader className="min-h-[320px]" />
      </AppShell>
    );
  }

  if (!campaign) {
    return (
      <AppShell onNavigate={onNavigate}>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-slate-600 mb-4">Campaign not found.</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="min-h-[42px] px-5 py-2 bg-slate-900 text-white font-semibold rounded-xl cursor-pointer"
          >
            Go Home
          </button>
        </div>
      </AppShell>
    );
  }

  const isAdmin = Boolean(campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid));

  if (user?.accountRole === 'admin' || isAdmin) {
    return (
      <AppShell
        campaignId={campaign.id}
        activeTab="admin"
        userRole="admin"
        onNavigate={onNavigate}
      >
        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center spring-enter spring-card">
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-5 h-5 text-slate-900" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Admins Cannot Participate
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            Admins don't log tests or earn payouts.
          </p>
          <button
            type="button"
            onClick={() =>
              onNavigate(
                isAdmin ? `/campaign/${campaign.id}/admin` : '/',
              )
            }
            className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn"
          >
            {isAdmin ? 'Open Admin Console' : 'Back to Admin Campaigns'}
          </button>
        </div>
      </AppShell>
    );
  }

  const isExpiredOrLocked =
    campaign.isLocked || isCampaignExpiredByClock(campaign);
  const awaitingStart = isAwaitingStart(campaign);
  const isBeforeStart =
    !awaitingStart && todayStr < campaign.startDate && !campaign.allowEarlyTesting;
  const vf = campaign.visibleFields;
  const rules = getLogFieldRules(campaign, testResult);
  const values: Record<LogFieldRule['key'], string> = {
    testTitle,
    description,
    steps,
    expectedOutput,
    actualOutput,
    device,
    evidenceNote,
  };
  const ruleFor = (k: LogFieldRule['key']) => rules.find((r) => r.key === k);
  const star = (k: LogFieldRule['key']) => (ruleFor(k) ? ' *' : '');
  const isBad = (k: LogFieldRule['key']) => {
    const r = ruleFor(k);
    return Boolean(attempted && r && values[k].trim().length < r.min);
  };
  // Red outline on fields still missing after a submit attempt.
  const fx = (base: string, k: LogFieldRule['key']) =>
    isBad(k) ? base.replace('border-slate-300', 'border-rose-500 bg-rose-50') : base;
  const fieldProps = (k: LogFieldRule['key']) => ({
    'data-field': k,
    'aria-invalid': isBad(k) || undefined,
    required: Boolean(ruleFor(k)),
  });

  const inputClass =
    'w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';
  const textareaClass =
    'w-full px-3 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  if (submitted) {
    const shareText = `I just logged ${submitted.testCaseId}${
      submitted.severity && submitted.severity !== 'None'
        ? ` - ${submitted.severity}`
        : ''
    } - ${submitted.testTitle || submitted.description} on TestPool (${campaign.name}).`;
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="log"
        userRole="tester"
        onNavigate={onNavigate}
      >
        <section className="max-w-md mx-auto text-center spring-enter">
          <RewardHero
            campaign={campaign}
            log={submitted}
            reward={reward}
          />
          <div className="bg-white border border-slate-200 rounded-2xl p-4 mt-3">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 w-full min-h-[48px] px-4 py-2.5 bg-[#25D366] hover:bg-[#1ebe5b] text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 spring-btn"
          >
            Share to WhatsApp
          </a>
          <div className={`mt-2 grid gap-2 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => {
                setSubmitted(null);
                setTestTitle('');
                setDescription('');
                setSteps('');
                setInputs('');
                setExpectedOutput('');
                setActualOutput('');
                setScreenshotUrl('');
                setAssignedTask(null);
                setEvidenceFiles([]);
                setUploadingName('');
                setComments('');
                setEvidenceNote('');
                setReward(null);
                setDriveNotice('');
              }}
              className="min-h-[46px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer spring-btn"
            >
              Log another
            </button>
            {!compact && (
              <button
                type="button"
                onClick={() => onNavigate(`/campaign/${campaign.id}`)}
                className="min-h-[46px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer spring-btn"
              >
                Done
              </button>
            )}
          </div>
          </div>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="log"
      userRole="tester"
      onNavigate={onNavigate}
    >
      <div className="max-w-4xl mx-auto">
        {!compact && (
          <button
            type="button"
            onClick={() => onNavigate(`/campaign/${campaign.id}`)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Overview
          </button>
        )}

        {isExpiredOrLocked && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-900 text-sm">
                Campaign is locked
              </div>
              <p className="text-xs text-amber-800">
                This sprint ended on {campaign.endDate} or was locked by an
                admin.
              </p>
            </div>
          </div>
        )}

        {campaign.pausedAt && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-5 flex items-center gap-4 text-sm font-semibold text-amber-900">
            <WaitingArt className="w-24 h-auto shrink-0" />
            The admin has paused the campaign. You can log again when it resumes; no days are lost.
          </div>
        )}

        {awaitingStart && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-5 flex items-center gap-4 text-sm font-semibold text-amber-900">
            <WaitingArt className="w-24 h-auto shrink-0" />
            Not started yet. You can log once the admin starts the campaign.
          </div>
        )}

        {isBeforeStart && !isExpiredOrLocked && (
          <div className="bg-slate-100 border border-slate-300 rounded-2xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900 text-sm">
                  Sprint starts {campaign.startDate}
                </div>
                <p className="text-xs text-slate-600">
                  You can log from the start date. Only the admin can open logging early.
                </p>
              </div>
            </div>
          </div>
        )}

        {showRulesOverlay && (
          <RulesOverlayModal
            campaign={campaign}
            continueLabel="Continue to Test Log Form"
            onBack={() => onNavigate(`/campaign/${campaign.id}`)}
            onContinue={() => setShowRulesOverlay(false)}
          />
        )}

        {!compact && (
          <div className="mb-4">
            <SideBySideBar
              campaignId={campaign.id}
              appUrl={campaign.appUrl}
              onOpenStudio={() => onNavigate(`/campaign/${campaign.id}/test`)}
            />
          </div>
        )}
        {campaign.appUrl && !compact && (
          <div className="mb-4">
            <AppPreviewCard url={campaign.appUrl} preview={campaign.appPreview} compact />
          </div>
        )}
        {savedOffline && (
          <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>Saved offline.</strong> {savedOffline}
          </div>
        )}
        {assignedTask ? (
          <div className="mb-4 bg-sky-50 border border-sky-200 rounded-2xl p-3 flex items-center justify-between gap-2 text-sm">
            <span className="text-sky-900">
              Logging assigned test: <strong>{assignedTask.caseId ? `${assignedTask.caseId} · ` : ''}{assignedTask.title}</strong>
              <span className="block text-xs font-normal">
                The case ID, title{assignedTask.steps ? ', steps' : ''}{assignedTask.expected ? ', expected result' : ''} come from your admin’s document and can’t be changed. Fill in what you did and what happened.
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                // Drop the case's values so they don't end up in an own case.
                const t = assignedTask;
                setTestTitle((v) => (v === t.title ? '' : v));
                setDescription((v) => (v === (t.details || t.title) ? '' : v));
                setTestCaseId((v) => (t.caseId && v === t.caseId ? '' : v));
                setSteps((v) => (t.steps && v === t.steps ? '' : v));
                setExpectedOutput((v) => (t.expected && v === t.expected ? '' : v));
                setAssignedTask(null);
              }}
              className="text-xs font-semibold text-sky-800 hover:underline cursor-pointer shrink-0"
            >
              Not this one
            </button>
          </div>
        ) : (
          <div className="mb-4 empty:hidden">
            <MyAssignmentCard
              campaign={campaign}
              testerId={campaign.testers.find((t) => t.userId === user?.uid)?.id}
              onCampaignUpdated={setCampaign}
              onLogTask={(task) => {
                setAssignedTask(task);
                applyAssignedTask(task, true);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
            />
          </div>
        )}
        {draftNotice && (
          <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-amber-900">
              Your unfinished log was restored — pick up where you left off.
            </span>
            <button
              type="button"
              onClick={() => setDraftNotice(false)}
              className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {campaign.testerInfo && (
          <div className="mb-4">
            <TesterInfoCard info={campaign.testerInfo} />
          </div>
        )}
        <div className={`bg-white border border-slate-200 rounded-2xl spring-enter spring-card ${compact ? 'p-3.5' : 'p-5 sm:p-7'}`}>
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              {!compact && <BrandLogo size="md" />}
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  Test Case Execution Sheet
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  {campaign.name} · Rules v{campaign.version ?? 1}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowRulesOverlay(true)}
                className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer spring-btn"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Rules
              </button>
              <div className="text-right">
                <div className="text-[11px] font-semibold text-slate-500">
                  Computed Score
                </div>
                <div className="font-mono-num text-xl font-bold text-slate-900">
                  +{previewXp} Pts
                </div>
              </div>
            </div>
          </div>

          {campaign.ownCasesBlocked && !assignedTask ? (
            <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
              <p className="font-bold">Pick a case to log</p>
              <p className="mt-1">
                {myOpenTasks > 0
                  ? `In this campaign you can only log the cases assigned to you. Press “Log this” on one of your ${myOpenTasks} open case${myOpenTasks === 1 ? '' : 's'} under “Assigned to you” above.`
                  : 'In this campaign you can only log the cases assigned to you, and you have none open right now. Ask your admin for more.'}
              </p>
            </div>
          ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <FoldInMiniWindow fold={compact}>
            {/* Template Header Grid: Project / Module / Release + Design & Execution Meta */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Project Name
                  </label>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder={campaign.name}
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {vf.moduleName !== false && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Module Name
                      </label>
                      <input
                        type="text"
                        value={moduleName}
                        readOnly={Boolean(assignedTask?.module)}
                        title={assignedTask?.module ? 'Set by the assigned case' : undefined}
                        onChange={(e) => setModuleName(e.target.value)}
                        placeholder="e.g. Auth / Checkout"
                        className={inputClass}
                      />
                    </div>
                  )}
                  {vf.releaseVersion !== false && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Release Version
                      </label>
                      <input
                        type="text"
                        value={releaseVersion}
                        onChange={(e) => setReleaseVersion(e.target.value)}
                        placeholder="e.g. v1.4.2"
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {vf.designedMeta !== false && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Test Designed by
                      </label>
                      <input
                        type="text"
                        value={testDesignedBy}
                        onChange={(e) => setTestDesignedBy(e.target.value)}
                        placeholder="Designer name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Test Designed date
                      </label>
                      <input
                        type="date"
                        value={testDesignedDate}
                        onChange={(e) => setTestDesignedDate(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Test Executed by *
                    </label>
                    <input
                      type="text"
                      required
                      value={testerName}
                      onChange={(e) => setTesterName(e.target.value)}
                      placeholder="Your name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Test Execution date *
                    </label>
                    <input
                      type="date"
                      required
                      max={todayStr}
                      min={
                        campaign.allowEarlyTesting
                          ? undefined
                          : campaign.startDate
                      }
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Pre-condition, Dependencies, Test Priority */}
            {(vf.prerequisite || vf.dependencies !== false || vf.priority) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {vf.prerequisite && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Pre-condition
                    </label>
                    <input
                      type="text"
                      value={prerequisite}
                      onChange={(e) => setPrerequisite(e.target.value)}
                      placeholder="e.g. Valid user account"
                      className={inputClass}
                    />
                  </div>
                )}

                {vf.dependencies !== false && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Dependencies
                    </label>
                    <input
                      type="text"
                      value={dependencies}
                      onChange={(e) => setDependencies(e.target.value)}
                      placeholder="e.g. Auth API online / NA"
                      className={inputClass}
                    />
                  </div>
                )}

                {vf.priority && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Test Priority
                    </label>
                    <select
                      value={priority}
                      disabled={Boolean(assignedTask?.priority)}
                      title={assignedTask?.priority ? 'Set by the assigned case' : undefined}
                      onChange={(e) =>
                        setPriority(e.target.value as TestPriority)
                      }
                      className={`${inputClass} font-semibold`}
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            </FoldInMiniWindow>

            {/* Case Row: Test Case#, Test Title, Status, Severity */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                <div className="sm:col-span-3">
                  <span className="block text-xs font-semibold text-slate-600 mb-1">
                    Test case #
                  </span>
                  <div
                    className={`${inputClass} font-mono-num flex items-center text-slate-500 bg-slate-50`}
                    title="Assigned automatically when you submit"
                  >
                    Auto
                  </div>
                </div>

                {vf.testTitle !== false && (
                  <div className="sm:col-span-9">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Test Title{star('testTitle')}
                    </label>
                    <input
                      type="text"
                      value={testTitle}
                      readOnly={Boolean(assignedTask)}
                      title={assignedTask ? 'Set by the assigned case' : undefined}
                      onChange={(e) => setTestTitle(e.target.value)}
                      placeholder="e.g. Verify password reset email validation"
                      {...fieldProps('testTitle')}
                        className={fx(inputClass, 'testTitle')}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Test Summary *
                </label>
                <textarea
                  {...fieldProps('description')}
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Concise summary of the test scenario or observed finding"
                  className={fx(textareaClass, 'description')}
                />
              </div>

              {(vf.steps || vf.inputs) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {vf.steps && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Test Steps{star('steps')}
                      </label>
                      <textarea
                        rows={3}
                        value={steps}
                        readOnly={Boolean(assignedTask?.steps)}
                        title={assignedTask?.steps ? 'Set by the assigned case' : undefined}
                        onChange={(e) => setSteps(e.target.value)}
                        placeholder="1. Open login&#10;2. Enter credentials&#10;3. Submit"
                        {...fieldProps('steps')}
                        className={fx(textareaClass, 'steps')}
                      />
                    </div>
                  )}

                  {vf.inputs && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Test Data
                      </label>
                      <textarea
                        rows={3}
                        value={inputs}
                        onChange={(e) => setInputs(e.target.value)}
                        placeholder="Email: test@example.com, Amount: 5000"
                        className={textareaClass}
                      />
                    </div>
                  )}
                </div>
              )}

              {(vf.expectedOutput ||
                vf.postCondition !== false ||
                vf.actualOutput) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {vf.expectedOutput && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Expected Result{star('expectedOutput')}
                      </label>
                      <textarea
                        rows={2}
                        value={expectedOutput}
                        readOnly={Boolean(assignedTask?.expected)}
                        title={assignedTask?.expected ? 'Set by the assigned case' : undefined}
                        onChange={(e) => setExpectedOutput(e.target.value)}
                        placeholder="What should happen"
                        {...fieldProps('expectedOutput')}
                        className={fx(textareaClass, 'expectedOutput')}
                      />
                    </div>
                  )}

                  {vf.postCondition !== false && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Post-condition
                      </label>
                      <textarea
                        rows={2}
                        value={postCondition}
                        onChange={(e) => setPostCondition(e.target.value)}
                        placeholder="State after test / NA"
                        className={textareaClass}
                      />
                    </div>
                  )}

                  {vf.actualOutput && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Actual Result{star('actualOutput')}
                      </label>
                      <textarea
                        rows={2}
                        value={actualOutput}
                        onChange={(e) => setActualOutput(e.target.value)}
                        placeholder="Observed output"
                        {...fieldProps('actualOutput')}
                        className={fx(textareaClass, 'actualOutput')}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Status & Severity (XP Calculation) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-200">
                <div>
                  <span className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Status *
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleResultChange('Fail')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border font-semibold text-sm cursor-pointer transition-colors ${
                        testResult === 'Fail'
                          ? 'bg-rose-50 border-rose-600 text-rose-700'
                          : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      Fail / Bug
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResultChange('Pass')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border font-semibold text-sm cursor-pointer transition-colors ${
                        testResult === 'Pass'
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-700'
                          : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      Pass ({campaign.pointsConfig.pass} Pts)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Severity (Score Tier)
                  </label>
                  <select
                    value={severity}
                    disabled={testResult === 'Pass'}
                    onChange={(e) =>
                      setSeverity(e.target.value as TestSeverity)
                    }
                    className={`${inputClass} font-semibold disabled:opacity-50 disabled:bg-slate-50`}
                  >
                    {testResult === 'Pass' ? (
                      <option value="None">
                        None (Pass = {campaign.pointsConfig.pass} Pts)
                      </option>
                    ) : (
                      <>
                        <option value="Minor">
                          Minor (+{campaign.pointsConfig.minorFull} Pts)
                        </option>
                        <option value="Major">
                          Major (+{campaign.pointsConfig.majorFull} Pts)
                        </option>
                        <option value="Critical">
                          Critical (+{campaign.pointsConfig.criticalFull} Pts)
                        </option>
                        <option value="Improvement">
                          Improvement (+{campaign.pointsConfig.improvementFull}{' '}
                          Pts)
                        </option>
                      </>
                    )}
                  </select>
                </div>
              </div>
            </div>

            {/* Evidence: company Drive upload (preferred) */}
            {useCompanyDrive && (
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Evidence{evidenceRequired ? ' *' : ' (optional for Pass)'}
                  </label>
                  <p className="text-[11px] text-slate-500">
                    {evidenceRequired
                      ? 'Screenshots, videos or PDFs — add as many as you need. Goes to the team Drive.'
                      : 'Optional for a Pass in this campaign — you can submit without it, or attach proof anyway. Fail/Bug logs still need evidence. Goes to the team Drive.'}
                  </p>
                </div>
                {localFiles.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {localFiles.map((f, i) => (
                      <li
                        key={`${f.name}-${i}`}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 max-w-full"
                        title="Saved on this device: uploads when you're back online"
                      >
                        <span className="truncate max-w-[200px]">{f.name}</span>
                        <span className="text-[10px]">· on this device</span>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => setLocalFiles((prev) => prev.filter((_, j) => j !== i))}
                          className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded-full hover:bg-amber-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {evidenceFiles.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {evidenceFiles.map((f) => (
                      <li
                        key={f.fileId}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 max-w-full"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[220px]">{f.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          disabled={uploadPct !== null}
                          onClick={() =>
                            setEvidenceFiles((prev) => prev.filter((x) => x.fileId !== f.fileId))
                          }
                          className="min-h-[24px] min-w-[24px] inline-flex items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <label
                  className={`min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer spring-btn ${
                    uploadPct !== null
                      ? 'bg-slate-200 text-slate-600 pointer-events-none'
                      : evidenceFiles.length > 0
                        ? 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-50'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <UploadCloud className="w-4 h-4" />
                  {uploadPct !== null
                    ? `Uploading ${uploadingName}… ${uploadPct}%`
                    : evidenceFiles.length > 0
                      ? 'Add more files'
                      : 'Upload evidence'}
                  <input
                    type="file"
                    multiple
                    accept="image/*,video/*,application/pdf"
                    disabled={uploadPct !== null}
                    onChange={(e) => void handleCompanyUpload(e)}
                    className="sr-only"
                  />
                </label>
                {uploadPct !== null && (
                  <div className="h-1.5 w-full max-w-sm bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-500 transition-all"
                      style={{width: `${uploadPct}%`}}
                    />
                  </div>
                )}
                {(canCaptureScreen() || canRecordScreen()) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canCaptureScreen() && (
                      <button
                        type="button"
                        disabled={uploadPct !== null || Boolean(recording)}
                        onClick={() => void handleCaptureScreen()}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-60 spring-btn"
                      >
                        <Camera className="w-4 h-4" />
                        Capture screen
                      </button>
                    )}
                    {canRecordScreen() && (
                      <button
                        type="button"
                        disabled={uploadPct !== null}
                        onClick={() => void handleToggleRecording()}
                        className={`min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 spring-btn ${
                          recording
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        {recording
                          ? recordingHasMic
                            ? 'Stop recording (mic on)'
                            : 'Stop recording'
                          : 'Record screen'}
                      </button>
                    )}
                    <span className="text-[11px] text-slate-500 basis-full">
                      Capture grabs the whole screen once and closes. Recording captures
                      screen + microphone until you stop it; the video attaches automatically.
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setPasteInstead(true)}
                  className="block text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                >
                  Paste a Drive link instead
                </button>
              </div>
            )}

            {/* Fallback: Google Drive evidence link */}
            {!useCompanyDrive && (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Evidence link (your own Drive){evidenceRequired ? ' *' : ' (optional for Pass)'}
                    {evidenceMode === 'company' && (
                      <button
                        type="button"
                        onClick={() => setPasteInstead(false)}
                        className="ml-2 text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                      >
                        Upload instead
                      </button>
                    )}
                  </label>
                  <p className="text-[11px] text-slate-500">
                    {evidenceRequired
                      ? 'Share the file only: Anyone with the link → Viewer.'
                      : 'Optional for a Pass in this campaign — leave it empty to submit without evidence. Fail/Bug logs still need a link.'}
                  </p>
                </div>
                {campaign.googleDriveFolderUrl && (
                  <a
                    href={campaign.googleDriveFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Team folder
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {hasDriveAuth && (
                  <label className="min-h-[42px] px-3.5 py-2 bg-slate-900 hover:bg-slate-800 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 spring-btn">
                    <UploadCloud className="w-4 h-4" />
                    {uploadingDrive ? 'Uploading...' : 'Upload to Drive'}
                    <input
                      type="file"
                      accept="image/*,video/*"
                      disabled={uploadingDrive}
                      onChange={(e) => void handleDriveUpload(e)}
                      className="sr-only"
                    />
                  </label>
                )}

                <input
                  type="text"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  required={evidenceRequired}
                  value={screenshotUrl}
                  onChange={(e) => setScreenshotUrl(cleanPastedUrl(e.target.value))}
                  placeholder="https://drive.google.com/file/d/..."
                  className={`${inputClass} flex-1 min-w-[220px] font-mono-num`}
                />
              </div>

              {driveNotice && (
                <p className="text-xs font-medium text-emerald-700">
                  {driveNotice}
                </p>
              )}

              {screenshotUrl && (
                <div className="flex items-center gap-3 text-xs">
                  {isValidGoogleDriveUrl(screenshotUrl) ? (
                    <DriveVisibilityBadge state={driveVisibility} />
                  ) : (
                    <span className="font-semibold text-rose-600">
                      Not a Google Drive link
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setScreenshotUrl('');
                      setDriveNotice('');
                    }}
                    className="font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                What does your evidence show?{star('evidenceNote')}
              </label>
              <textarea
                {...fieldProps('evidenceNote')}
                rows={2}
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="e.g. Screen recording: tapping Pay with a saved card shows 'Card declined' at 0:14"
                className={fx(textareaClass, 'evidenceNote')}
              />
            </div>
            {/* Admin-Defined Custom Fields */}
            {(campaign.customFields ?? []).length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Campaign Custom Fields
                  </h2>
                  <p className="text-xs text-slate-500">
                    Additional fields configured by your campaign admin
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {(campaign.customFields ?? []).map((cf) => (
                    <div key={cf.id}>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        {cf.label} {cf.required ? '*' : ''}
                      </label>
                      {cf.type === 'select' ? (
                        <select
                          required={cf.required}
                          value={customValues[cf.id] || ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [cf.id]: e.target.value,
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="">Select...</option>
                          {(cf.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={
                            cf.type === 'number'
                              ? 'number'
                              : cf.type === 'url'
                                ? 'url'
                                : 'text'
                          }
                          required={cf.required}
                          value={customValues[cf.id] || ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [cf.id]: e.target.value,
                            }))
                          }
                          placeholder={cf.placeholder || ''}
                          className={inputClass}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(vf.device || vf.comments) && (
              <div className="pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowEnvironmentFields(!showEnvironmentFields)}
                  className="flex items-center justify-between w-full py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <span>Device / Browser &amp; Comments</span>
                  {showEnvironmentFields ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {(showEnvironmentFields || Boolean(ruleFor('device'))) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3">
                    {vf.device && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Device / Browser{star('device')}
                        </label>
                        <input
                          type="text"
                          value={device}
                          onChange={(e) => setDevice(e.target.value)}
                          placeholder="e.g. Chrome 130 / iPhone 15"
                          {...fieldProps('device')}
                        className={fx(inputClass, 'device')}
                        />
                      </div>
                    )}
                    {vf.comments && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Comments
                        </label>
                        <input
                          type="text"
                          value={comments}
                          onChange={(e) => setComments(e.target.value)}
                          placeholder="Additional tester notes"
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && (
              <p className="text-sm font-medium text-rose-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || isExpiredOrLocked || Boolean(campaign.pausedAt) || awaitingStart}
              className="w-full min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm sm:text-base font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-50"
            >
              {submitting ? <Spinner className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
              {submitting ? 'Logging your test…' : `Submit Test Case (+${previewXp} Pts)`}
            </button>
          </form>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function DriveVisibilityBadge({
  state,
}: {
  state: DriveVisibility | 'checking' | null;
}) {
  if (!state) return null;
  const map = {
    checking: ['bg-slate-100 text-slate-600', 'Checking link…'],
    public: ['bg-emerald-100 text-emerald-800', 'Viewable by link ✓'],
    private: ['bg-rose-100 text-rose-800', 'Private: set to "Anyone with the link"'],
    not_found: ['bg-rose-100 text-rose-800', 'File not found'],
    unknown: ['bg-amber-100 text-amber-800', "Couldn't verify sharing"],
  } as const;
  const [cls, text] = map[state];
  return (
    <span className={`px-2 py-0.5 rounded-full font-semibold ${cls}`}>
      {text}
    </span>
  );
}

/** Counts up to a number, for the earned amount. */
function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

function RewardHero({
  campaign,
  log,
  reward,
}: {
  campaign: Campaign;
  log: TestLog;
  reward: {
    before: number;
    after: number;
    points: number;
    logsCount: number;
    daysLogged: number;
    qualified: boolean;
    standing?: TesterStanding;
  } | null;
}) {
  const added = reward ? Math.max(0, reward.after - reward.before) : 0;
  const undecided = isMoneyUndecided(campaign) && !campaign.isLocked;
  const showMoney = added > 0 && !undecided;
  // A just-submitted log is Added/In review, not earned yet — say so honestly.
  const inReview = log.reviewStatus === 'pending';
  const shown = useCountUp(showMoney ? added : log.xp);
  const resultLabel =
    log.testResult === 'Pass'
      ? 'Pass'
      : log.severity && log.severity !== 'None'
        ? `${log.severity} bug`
        : 'Bug';
  return (
    <div className="tp-vivid relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 text-white p-6 sm:p-8 shadow-lg">
      <WaveEdge />
      <CelebrateArt className="w-28 sm:w-32 h-auto mx-auto -mt-2 mb-1 spring-enter" />
      <div className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
        {showMoney ? 'Added to your share' : inReview ? 'Added — in review' : 'Points earned'}
      </div>
      <div className="font-mono-num text-5xl sm:text-6xl font-extrabold mt-2 leading-none">
        +{showMoney ? formatCurrency(shown, campaign.currency) : `${shown} pts`}
      </div>
      <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 text-sm font-semibold">
        <span className="px-2.5 py-1 rounded-full bg-white/20">{log.testCaseId} logged</span>
        <span className="px-2.5 py-1 rounded-full bg-white/20">{resultLabel}</span>
        {inReview && <span className="px-2.5 py-1 rounded-full bg-white/20">Counted once finalized</span>}
        {showMoney && <span className="px-2.5 py-1 rounded-full bg-white/20">+{log.xp} pts</span>}
      </div>
      {reward && (
        <div className="mt-5 pt-4 border-t border-white/25 text-sm">
          <div className="text-emerald-100 text-xs">
            {undecided ? 'Money not set yet — points so far' : 'Your share so far'}
          </div>
          {!undecided && (
            <div className="font-mono-num text-2xl font-bold">
              {formatCurrency(reward.after, campaign.currency)}
            </div>
          )}
          {reward.standing && <RuleChecklist standing={reward.standing} />}
          <div className="text-[11px] text-emerald-100 mt-1">
            {reward.points} pts · {reward.logsCount} test{reward.logsCount === 1 ? '' : 's'} ·{' '}
            {reward.daysLogged} day{reward.daysLogged === 1 ? '' : 's'}. Estimate; it moves as the team logs.
          </div>
        </div>
      )}
    </div>
  );
}

/** In the mini log window, tuck the pre-filled header fields behind a toggle. */
function FoldInMiniWindow({fold, children}: {fold: boolean; children: React.ReactNode}) {
  if (!fold) return <>{children}</>;
  return (
    <details className="group rounded-xl border border-slate-200 bg-slate-50">
      <summary className="min-h-[40px] px-3 flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer list-none">
        Details: project, dates, priority (filled in for you)
        <span className="text-slate-400 group-open:rotate-180 transition-transform">▾</span>
      </summary>
      <div className="p-3 pt-0 space-y-5">{children}</div>
    </details>
  );
}
