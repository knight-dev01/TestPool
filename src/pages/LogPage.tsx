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
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {RulesOverlayModal} from '../components/RulesOverlayModal.tsx';
import {fetchCampaign, saveCampaignApi, submitLogApi} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  calculateLogXp,
  getLocalDateString,
  isCampaignExpiredByClock,
} from '../lib/calculate.ts';
import {
  getGoogleAccessToken,
  uploadScreenshotToDrive,
} from '../lib/googleWorkspace.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {isValidGoogleDriveUrl} from '../lib/versioning.ts';
import type {
  Campaign,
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
  const [steps, setSteps] = useState('');
  const [inputs, setInputs] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [postCondition, setPostCondition] = useState('');
  const [actualOutput, setActualOutput] = useState('');
  const [testResult, setTestResult] = useState<TestResult>('Fail');
  const [severity, setSeverity] = useState<TestSeverity>('Minor');

  const [device, setDevice] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [driveNotice, setDriveNotice] = useState('');
  const [comments, setComments] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [showEnvironmentFields, setShowEnvironmentFields] = useState(false);
  const [showRulesOverlay, setShowRulesOverlay] = useState(true);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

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

  const previewXp = campaign
    ? calculateLogXp(testResult, severity, false, campaign.pointsConfig)
    : 0;

  const hasDriveAuth = Boolean(getGoogleAccessToken());

  function handleResultChange(next: TestResult) {
    setTestResult(next);
    if (next === 'Pass') {
      setSeverity('None');
    } else if (severity === 'None') {
      setSeverity('Minor');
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
        campaign?.googleDriveFolderId,
      );
      setScreenshotUrl(uploaded.webViewLink);
      if (campaign?.googleDriveFolderId && !uploaded.usedFolder) {
        setDriveNotice(
          'Uploaded to your Google Drive. Move or upload directly in the Shared Evidence folder if team leads require folder alerts.',
        );
      } else if (uploaded.usedFolder) {
        setDriveNotice(
          'Uploaded directly to the campaign Shared Evidence Drive folder.',
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to upload to Google Drive',
      );
    } finally {
      setUploadingDrive(false);
    }
  }

  async function handleEnableEarlyDryRun() {
    if (!campaign) return;
    try {
      const res = await saveCampaignApi(campaign.id, {
        allowEarlyTesting: true,
      });
      setCampaign(res.campaign);
      setError('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update sprint dates',
      );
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
    if (!testCaseId.trim() || !description.trim()) {
      setError('Test Case# and Test Summary are required');
      return;
    }
    if (!isValidGoogleDriveUrl(screenshotUrl)) {
      setError(
        'A valid Google Drive evidence link (https://drive.google.com/...) is required for every test log.',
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
    try {
      await submitLogApi({
        campaignId: campaign.id,
        testerName: testerName.trim(),
        date,
        projectName: projectName.trim() || campaign.projectName || campaign.name,
        moduleName: moduleName.trim(),
        releaseVersion: releaseVersion.trim(),
        testDesignedBy: testDesignedBy.trim() || testerName.trim(),
        testDesignedDate: testDesignedDate || date,
        dependencies: dependencies.trim(),
        testCaseId: testCaseId.trim(),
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
        screenshotUrl: screenshotUrl.trim(),
        comments: comments.trim(),
        ...(Object.keys(customValues).length > 0 ? {customValues} : {}),
      });
      onNavigate(`/campaign/${campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit test log');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AppShell campaignId={campaignId} activeTab="log" onNavigate={onNavigate}>
        <div className="h-80 bg-white border border-slate-200 rounded-2xl animate-pulse" />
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

  const isAdmin = Boolean(campaign && user && campaign.ownerId === user.uid);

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
            Campaign Admins manage rules, staff accounts, and payout splits and
            cannot log test cases or earn pool payouts.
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
  const isBeforeStart =
    todayStr < campaign.startDate && !campaign.allowEarlyTesting;
  const vf = campaign.visibleFields;

  const inputClass =
    'w-full min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';
  const textareaClass =
    'w-full px-3 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="log"
      userRole="tester"
      onNavigate={onNavigate}
    >
      <div className="max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => onNavigate(`/campaign/${campaign.id}`)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Overview
        </button>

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

        {isBeforeStart && !isExpiredOrLocked && (
          <div className="bg-slate-100 border border-slate-300 rounded-2xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900 text-sm">
                  Sprint starts {campaign.startDate}
                </div>
                <p className="text-xs text-slate-600">
                  Enable pre-sprint logging if you want to record a test today.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleEnableEarlyDryRun}
              className="min-h-[38px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              Allow Early Logs
            </button>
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

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 spring-enter spring-card">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <BrandLogo size="md" />
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  Test Case Execution Sheet
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  {campaign.name} · Config v{campaign.version ?? 1}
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

          <form onSubmit={handleSubmit} className="space-y-5">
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

            {/* Case Row: Test Case#, Test Title, Status, Severity */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Test Case# *
                  </label>
                  <input
                    type="text"
                    required
                    value={testCaseId}
                    onChange={(e) => setTestCaseId(e.target.value)}
                    placeholder="e.g. TC-01"
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                {vf.testTitle !== false && (
                  <div className="sm:col-span-9">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Test Title
                    </label>
                    <input
                      type="text"
                      value={testTitle}
                      onChange={(e) => setTestTitle(e.target.value)}
                      placeholder="e.g. Verify password reset email validation"
                      className={inputClass}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Test Summary *
                </label>
                <textarea
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Concise summary of the test scenario or observed finding"
                  className={textareaClass}
                />
              </div>

              {(vf.steps || vf.inputs) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {vf.steps && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Test Steps
                      </label>
                      <textarea
                        rows={3}
                        value={steps}
                        onChange={(e) => setSteps(e.target.value)}
                        placeholder="1. Open login&#10;2. Enter credentials&#10;3. Submit"
                        className={textareaClass}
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
                        Expected Result
                      </label>
                      <textarea
                        rows={2}
                        value={expectedOutput}
                        onChange={(e) => setExpectedOutput(e.target.value)}
                        placeholder="What should happen"
                        className={textareaClass}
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
                        Actual Result
                      </label>
                      <textarea
                        rows={2}
                        value={actualOutput}
                        onChange={(e) => setActualOutput(e.target.value)}
                        placeholder="Observed output"
                        className={textareaClass}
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

            {/* Required Google Drive Evidence Link */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Google Drive Evidence Link *
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Required: paste a{' '}
                    <span className="font-mono-num">drive.google.com</span> or{' '}
                    <span className="font-mono-num">docs.google.com</span>{' '}
                    evidence link (screenshot, screen recording, or doc).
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
                    Open Shared Drive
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
                  type="url"
                  required
                  value={screenshotUrl}
                  onChange={(e) => setScreenshotUrl(e.target.value)}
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
                  <span
                    className={`font-semibold ${
                      isValidGoogleDriveUrl(screenshotUrl)
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {isValidGoogleDriveUrl(screenshotUrl)
                      ? 'Valid Google Drive link'
                      : 'Must be a valid drive.google.com or docs.google.com HTTPS link'}
                  </span>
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

                {showEnvironmentFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3">
                    {vf.device && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Device / Browser
                        </label>
                        <input
                          type="text"
                          value={device}
                          onChange={(e) => setDevice(e.target.value)}
                          placeholder="e.g. Chrome 130 / iPhone 15"
                          className={inputClass}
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
              disabled={submitting || isExpiredOrLocked}
              className="w-full min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm sm:text-base font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-50"
            >
              <CheckCircle2 className="w-5 h-5" />
              {submitting
                ? 'Submitting...'
                : `Submit Test Case (+${previewXp} Pts)`}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
