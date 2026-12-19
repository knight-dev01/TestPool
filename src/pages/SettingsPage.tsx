import {CuteLoader, Spinner} from '../components/CuteLoader.tsx';
import {useToast} from '../components/Toasts.tsx';
import {getCampaignTotalDays} from '../lib/calculate.ts';
import {PayoutPlanner, payoutFromCampaign} from '../components/PayoutPlanner.tsx';
import {checkPayout, type PayoutSettings} from '../lib/payoutPlan.ts';
import {ArrowLeft, Check, GitBranch, Save} from 'lucide-react';
import {useEffect, useState} from 'react';
import {AdminOnlyGuard} from '../components/AdminOnlyGuard.tsx';
import {AppLinkField} from '../components/AppLinkField.tsx';
import {TesterInfoEditor} from '../components/TesterInfoCard.tsx';
import {AppShell} from '../components/AppShell.tsx';
import {CustomFieldsBuilder} from '../components/CustomFieldsBuilder.tsx';
import {fetchCampaign, saveCampaignApi} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import {
  extractDriveFolderId,
  isValidGoogleDriveUrl,
} from '../lib/versioning.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type Campaign,
  type CurrencySymbol,
  type CustomFieldDefinition,
  type TesterInfo,
  type PointsConfig,
  type VisibleFieldsConfig,
} from '../types/testpool.ts';

interface SettingsPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

const FIELD_LABELS: Array<{key: keyof VisibleFieldsConfig; label: string}> = [
  {key: 'moduleName', label: 'Module Name'},
  {key: 'releaseVersion', label: 'Release Version'},
  {key: 'designedMeta', label: 'Designed By & Date'},
  {key: 'prerequisite', label: 'Pre-condition'},
  {key: 'dependencies', label: 'Dependencies'},
  {key: 'priority', label: 'Test Priority'},
  {key: 'testTitle', label: 'Test Title'},
  {key: 'steps', label: 'Test Steps'},
  {key: 'inputs', label: 'Test Data'},
  {key: 'expectedOutput', label: 'Expected Result'},
  {key: 'postCondition', label: 'Post-condition'},
  {key: 'actualOutput', label: 'Actual Result'},
  {key: 'device', label: 'Device / Browser'},
  {key: 'screenshot', label: 'Screenshot Proof'},
  {key: 'comments', label: 'Comments'},
];

export function SettingsPage({campaignId, onNavigate}: SettingsPageProps) {
  const {user} = useAuth();
  const {success: toast} = useToast();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [appUrl, setAppUrl] = useState('');
  const [moduleName, setModuleName] = useState('');
  const [releaseVersion, setReleaseVersion] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minUsers, setMinUsers] = useState(MIN_CAMPAIGN_USERS);
  const [maxUsers, setMaxUsers] = useState(MAX_CAMPAIGN_USERS);
  const [currency, setCurrency] = useState<CurrencySymbol>('₦');
  const [pay, setPay] = useState<PayoutSettings | null>(null);
  const [allowEarlyTesting, setAllowEarlyTesting] = useState(false);
  const [moneyUndecided, setMoneyUndecided] = useState(false);
  const [manualStart, setManualStart] = useState(false);
  const [strictLogs, setStrictLogs] = useState(true);
  const [requireEvidenceForPass, setRequireEvidenceForPass] = useState(true);
  const [qatDoneWhenLogged, setQatDoneWhenLogged] = useState(false);
  const [qatPointsWhenSubmitted, setQatPointsWhenSubmitted] = useState(false);
  const [testerInfo, setTesterInfo] = useState<TesterInfo>({notes: '', links: []});
  const [visibleFields, setVisibleFields] =
    useState<VisibleFieldsConfig | null>(null);
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [googleDriveFolderUrl, setGoogleDriveFolderUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  function hydrate(c: Campaign) {
    setName(c.name);
    setCompanyName(c.companyName || user?.companyName || c.ownerName || '');
    setOwnerName(c.ownerName);
    setProjectName(c.projectName || c.name);
    setAppUrl(c.appUrl || '');
    setModuleName(c.moduleName || '');
    setReleaseVersion(c.releaseVersion || 'v1.0');
    setStartDate(c.startDate);
    setEndDate(c.endDate);
    setMinUsers(c.minUsers ?? MIN_CAMPAIGN_USERS);
    setMaxUsers(c.maxUsers ?? MAX_CAMPAIGN_USERS);
    setCurrency(c.currency);
    setPay(payoutFromCampaign(c));
    setAllowEarlyTesting(Boolean(c.allowEarlyTesting));
    setMoneyUndecided(Boolean(c.moneyUndecided));
    setManualStart(Boolean(c.manualStart));
    setStrictLogs(c.strictLogs !== false);
    setRequireEvidenceForPass(c.requireEvidenceForPass !== false);
    setQatDoneWhenLogged(c.qatDoneWhenLogged === true);
    setQatPointsWhenSubmitted(c.qatPointsWhenSubmitted === true);
    setTesterInfo(c.testerInfo ?? {notes: '', links: []});
    setVisibleFields(c.visibleFields);
    setCustomFields(c.customFields ?? []);
    setGoogleDriveFolderUrl(c.googleDriveFolderUrl || '');
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchCampaign(campaignId);
        if (active) {
          setCampaign(data);
          hydrate(data);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (campaign) hydrate(campaign);
    void load();
    return () => {
      active = false;
    };
  }, [campaignId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign || !pay || !visibleFields) return;
    const payCheck = checkPayout(
      pay,
      maxUsers,
      Math.max(1, getCampaignTotalDays(startDate, endDate)),
      (n) => `${currency}${n}`,
    );
    if (!moneyUndecided && payCheck.problems.length > 0) {
      setError(payCheck.problems[0]);
      return;
    }

    const trimmedFolderUrl = googleDriveFolderUrl.trim();
    if (trimmedFolderUrl && !isValidGoogleDriveUrl(trimmedFolderUrl)) {
      setError(
        'Shared Google Drive folder link must be a valid https://drive.google.com/... URL',
      );
      return;
    }

    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const res = await saveCampaignApi(campaign.id, {
        name: name.trim(),
        companyName: companyName.trim(),
        ownerName: ownerName.trim(),
        projectName: projectName.trim(),
        appUrl: appUrl.trim(),
        moduleName: moduleName.trim(),
        releaseVersion: releaseVersion.trim(),
        startDate,
        endDate,
        minUsers,
        maxUsers,
        currency,
        ...pay,
        moneyUndecided,
        soundEnabled: false,
        allowEarlyTesting,
        ...(campaign.startedAt ? {} : {manualStart}),
        strictLogs,
        requireEvidenceForPass,
        qatDoneWhenLogged,
        qatPointsWhenSubmitted,
        testerInfo: {
          notes: testerInfo.notes,
          links: testerInfo.links.filter((l) => l.url.trim()),
          files: testerInfo.files ?? [],
        },
        visibleFields,
        customFields,
        googleDriveFolderUrl: trimmedFolderUrl,
        googleDriveFolderId: trimmedFolderUrl
          ? extractDriveFolderId(trimmedFolderUrl) || undefined
          : '',
      });
      setCampaign(res.campaign);
      hydrate(res.campaign);
      setSavedMsg(
        `Settings saved (Campaign v${res.campaign.version ?? 1}) and payouts recalculated.`,
      );
      toast('Settings saved');
      window.setTimeout(() => setSavedMsg(''), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  }

  const isOwner = Boolean(campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid));

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="settings"
        userRole={isOwner ? 'admin' : 'tester'}
        onNavigate={onNavigate}
      >
        <CuteLoader className="min-h-[300px]" />
      </AppShell>
    );
  }

  if (!campaign || !pay || !visibleFields) {
    return (
      <AppShell onNavigate={onNavigate}>
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto">
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Campaign Access Restricted
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'Only the Admin who created this campaign can edit its settings.'}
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
        activeTab="settings"
        onNavigate={onNavigate}
      />
    );
  }

  const inputClass =
    'w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="settings"
      userRole="admin"
      onNavigate={onNavigate}
    >
      <div className="max-w-3xl mx-auto">
        <button
          type="button"
          onClick={() => onNavigate(`/campaign/${campaign.id}`)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Overview
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-enter spring-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              Campaign Settings
            </h1>
            <span className="font-mono-num text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
              Rules v{campaign.version ?? 1}
            </span>
          </div>
          <p className="text-sm text-slate-600 mb-6">
            Changes bump the version and recalculate standings.
          </p>

          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Campaign Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Company / Team Name
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Owner Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Fewest testers (5–15)
                </label>
                <input
                  type="number"
                  min={MIN_CAMPAIGN_USERS}
                  max={MAX_CAMPAIGN_USERS}
                  value={minUsers}
                  onChange={(e) =>
                    setMinUsers(
                      Math.min(
                        MAX_CAMPAIGN_USERS,
                        Math.max(
                          MIN_CAMPAIGN_USERS,
                          Number(e.target.value) || MIN_CAMPAIGN_USERS,
                        ),
                      ),
                    )
                  }
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Most testers (5–15)
                </label>
                <input
                  type="number"
                  min={MIN_CAMPAIGN_USERS}
                  max={MAX_CAMPAIGN_USERS}
                  value={maxUsers}
                  onChange={(e) =>
                    setMaxUsers(
                      Math.min(
                        MAX_CAMPAIGN_USERS,
                        Math.max(
                          MIN_CAMPAIGN_USERS,
                          Number(e.target.value) || MAX_CAMPAIGN_USERS,
                        ),
                      ),
                    )
                  }
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                App to test
              </h2>
              <AppLinkField
                value={appUrl}
                onChange={setAppUrl}
                inputClass={inputClass}
                initialPreview={campaign?.appPreview}
              />
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                Log form defaults <span className="ml-1 text-[11px] font-semibold text-slate-500">Optional</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Project Name
                  </label>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder={name}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Default Module Name
                  </label>
                  <input
                    type="text"
                    value={moduleName}
                    onChange={(e) => setModuleName(e.target.value)}
                    placeholder="e.g. Core Checkout"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Release Version
                  </label>
                  <input
                    type="text"
                    value={releaseVersion}
                    onChange={(e) => setReleaseVersion(e.target.value)}
                    placeholder="e.g. v1.0"
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                Prize pool &amp; payouts
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Change the total and tap Use recommended, or set any figure yourself. The maths is checked as you go so payouts never exceed the pool.
              </p>
              <PayoutPlanner
                value={pay}
                onChange={setPay}
                currency={currency}
                onCurrencyChange={setCurrency}
                maxTesters={maxUsers}
                days={Math.max(1, getCampaignTotalDays(startDate, endDate))}
                startRecommended={false}
                suppressChecks={moneyUndecided}
                inputClass={inputClass}
              />
              <label className="mt-4 flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={moneyUndecided}
                  onChange={(e) => setMoneyUndecided(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
                />
                <span>
                  <span className="block text-sm font-semibold text-slate-900">
                    Money not decided yet
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Testers see points and rankings only — no money amounts, estimates,
                    or charts — until you turn this off. A prize pool of ₦0 counts as
                    not decided too, and every payout check (pool, bugs vs logs per day,
                    rounding, points rules) is paused while this is ticked, so you can
                    save unfinished money settings.
                  </span>
                </span>
              </label>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                Extra log fields <span className="ml-1 text-[11px] font-semibold text-slate-500">Optional</span>
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Choose which detailed QA fields appear in the expandable section
                of the test log form.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {FIELD_LABELS.map((item) => {
                  const active = visibleFields[item.key] !== false;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setVisibleFields({
                          ...visibleFields,
                          [item.key]: !active,
                        })
                      }
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium text-left flex items-center justify-between cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      <span>{item.label}</span>
                      {active && <Check className="w-4 h-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-3">
              {/* Evidence lives in each tester's own Drive; no shared folder. */}
              {/* Import Existing Test List from Excel / CSV */}
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
                  Import a test list <span className="ml-1 text-[11px] font-semibold text-slate-500">Optional</span>
                </h3>
                <p className="text-xs text-slate-500 mb-2">
                  Upload a CSV to add custom fields.
                </p>
                <label className="min-h-[38px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                  <span>Upload Excel / CSV File</span>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (evt) => {
                        const text = String(evt.target?.result || '');
                        const lines = text.split(/\r?\n/).filter(Boolean);
                        const newFields = [...customFields];
                        for (const line of lines.slice(0, 10)) {
                          const parts = line.split(/,|\t/).map((p) => p.trim());
                          if (parts.length > 0 && parts[0]) {
                            newFields.push({
                              id: `cf_${Math.random().toString(36).slice(2, 8)}`,
                              label: parts[0].slice(0, 40),
                              type: 'text',
                              required: false,
                            });
                          }
                        }
                        setCustomFields(newFields);
                        alert(
                          `Successfully imported ${Math.min(10, lines.length)} rows from ${file.name} as custom test scope fields.`,
                        );
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                Info for testers <span className="ml-1 text-[11px] font-semibold text-slate-500">Optional</span>
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Logins, links and instructions. Shown on testers' Overview and log form.
              </p>
              <TesterInfoEditor
                value={testerInfo}
                onChange={setTesterInfo}
                inputClass={inputClass}
                campaignId={campaign.id}
              />
            </div>

            <div className="pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setStrictLogs(!strictLogs)}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  strictLogs
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span>Detail required in each log</span>
                <span className="text-xs">{strictLogs ? 'Full detail' : 'Summary and evidence'}</span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Full detail asks for a title, steps, expected and actual result, device and what the evidence shows, so developers can reproduce each bug. Summary and evidence is quicker for testers.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRequireEvidenceForPass(!requireEvidenceForPass)}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  requireEvidenceForPass
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span>Require evidence for Pass cases</span>
                <span className="text-xs">{requireEvidenceForPass ? 'Required for Pass' : 'Optional for Pass'}</span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1.5">
                When on, a Pass log needs a Drive file or link, just like a Fail log. When off,
                testers can submit a Pass with no evidence attached — Fail/Bug logs always need
                evidence either way.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setQatDoneWhenLogged(!qatDoneWhenLogged)}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  qatDoneWhenLogged
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span>Done counts when logged</span>
                <span className="text-xs">{qatDoneWhenLogged ? 'When logged' : 'When approved'}</span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1.5">
                QAT Done, Pass/Fail counts, % Completion and Carried Forward follow this basis.
                Off (default): a case counts as done only once its log is approved. On: being
                logged counts as done right away — approval stays separate and still releases
                the points into standings and payouts. A log you send back for a fix drops
                out until the tester replies.
              </p>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setQatPointsWhenSubmitted(!qatPointsWhenSubmitted)}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  qatPointsWhenSubmitted
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span>Points count when submitted</span>
                <span className="text-xs">{qatPointsWhenSubmitted ? 'On submission' : 'On approval'}</span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1.5">
                QAT Pts Earned only. Off (default): only approved logs’ points count. On: a log’s
                points count in the QAT sheet as soon as it’s submitted — provisional, not final:
                they become final points (standings and payouts) only once approved, and drop
                out if the log is rejected or sent back for a fix.
              </p>
            </div>

            {!campaign?.startedAt && (
              <div className="pt-5 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setManualStart(!manualStart)}
                  className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                    manualStart
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  <span>Timer starts</span>
                  <span className="text-xs">{manualStart ? 'When I click Start' : 'On the start date'}</span>
                </button>
              </div>
            )}

            <div className="pt-5 border-t border-slate-200">
              <CustomFieldsBuilder
                fields={customFields}
                onChange={setCustomFields}
              />
            </div>

            <div className="pt-5 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAllowEarlyTesting(!allowEarlyTesting)}
                className={`w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl border font-semibold text-sm flex items-center justify-between gap-6 cursor-pointer transition-colors ${
                  allowEarlyTesting
                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <span>Logging before the start date</span>
                <span className="text-xs font-mono-num">
                  {allowEarlyTesting ? 'Allowed' : 'Not allowed'}
                </span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Lets testers try logging before day 1. Usually left off.
              </p>
            </div>

            {error && (
              <p className="text-sm font-medium text-rose-600" role="alert">
                {error}
              </p>
            )}
            {savedMsg && (
              <p className="text-sm font-semibold text-emerald-700">{savedMsg}</p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-60"
            >
              {saving ? <Spinner /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving…' : 'Save Settings & Recalculate'}
            </button>
          </form>

          {/* Campaign Version History */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <div className="flex items-center gap-2 mb-3">
              <GitBranch className="w-4 h-4 text-slate-900" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Campaign Version History (v{campaign.version ?? 1})
              </h2>
            </div>
            {(campaign.versionHistory ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                v{campaign.version ?? 1} · Initial campaign configuration
              </p>
            ) : (
              <ul className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50 text-xs">
                {(campaign.versionHistory ?? []).map((entry) => (
                  <li
                    key={`${entry.version}-${entry.updatedAt}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-mono-num font-bold text-slate-900 mr-2">
                        v{entry.version}
                      </span>
                      <span className="text-slate-700">{entry.summary}</span>
                      <span className="text-slate-400 ml-2">
                        · {entry.updatedBy}
                      </span>
                    </div>
                    <span className="font-mono-num text-slate-500 shrink-0">
                      {new Date(entry.updatedAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
