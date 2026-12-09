import {ArrowLeft, BookOpen, CheckCircle2, ShieldAlert} from 'lucide-react';
import {useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {CustomFieldsBuilder} from '../components/CustomFieldsBuilder.tsx';
import {RulesOverlayModal} from '../components/RulesOverlayModal.tsx';
import {saveCampaignApi} from '../lib/api.ts';
import {AppLinkField} from '../components/AppLinkField.tsx';
import {useAuth} from '../lib/auth.ts';
import {addDaysToDateStr, getLocalDateString} from '../lib/calculate.ts';
import {
  DEFAULT_POINTS_CONFIG,
  DEFAULT_VISIBLE_FIELDS,
  generateId,
  generateInviteCode,
} from '../lib/seed.ts';
import {
  extractDriveFolderId,
  isValidGoogleDriveUrl,
} from '../lib/versioning.ts';
import {
  MAX_CAMPAIGN_USERS,
  MIN_CAMPAIGN_USERS,
  type CurrencySymbol,
  type CustomFieldDefinition,
  type PointsConfig,
} from '../types/testpool.ts';

interface CreateCampaignPageProps {
  onNavigate: (path: string) => void;
}

export function CreateCampaignPage({onNavigate}: CreateCampaignPageProps) {
  const {user} = useAuth();
  const today = getLocalDateString();
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState(
    () => user?.companyName || user?.name || '',
  );
  const [ownerName, setOwnerName] = useState(() => user?.name || '');
  const [appUrl, setAppUrl] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [manualStart, setManualStart] = useState(true);
  const [endDate, setEndDate] = useState(addDaysToDateStr(today, 6));
  const [minUsers, setMinUsers] = useState(MIN_CAMPAIGN_USERS);
  const [maxUsers, setMaxUsers] = useState(MAX_CAMPAIGN_USERS);
  const [totalPool, setTotalPool] = useState(50000);
  const [currency, setCurrency] = useState<CurrencySymbol>('₦');
  const [dailyRate, setDailyRate] = useState(350);
  const [maxParticipation, setMaxParticipation] = useState(2500);
  const [streakBonus, setStreakBonus] = useState(50);
  const [minDaysToQualify, setMinDaysToQualify] = useState(7);
  const [minCasesToQualify, setMinCasesToQualify] = useState(7);
  const [roundingStep, setRoundingStep] = useState(500);
  const [points, setPoints] = useState<PointsConfig>({
    ...DEFAULT_POINTS_CONFIG,
  });
  const [googleDriveFolderUrl, setGoogleDriveFolderUrl] = useState('');
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [showRulesOverlay, setShowRulesOverlay] = useState(true);
  const [error, setError] = useState('');

  if (user && user.accountRole !== 'admin') {
    return (
      <AppShell activeTab="user" onNavigate={onNavigate}>
        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-5 h-5 text-slate-900" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Admin Account Required
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            Only Admin accounts can create testing campaigns. Visit your User
            Page to join an admin&apos;s campaign via quick link or invite code.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/my')}
            className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors"
          >
            Go to My User Page
          </button>
        </div>
      </AppShell>
    );
  }

  function updatePoint(key: keyof PointsConfig, val: string) {
    const num = Math.max(0, Number(val) || 0);
    setPoints((prev) => ({...prev, [key]: num}));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Campaign name is required');
      return;
    }
    if (!ownerName.trim()) {
      setError('Your name (Campaign Admin) is required');
      return;
    }
    if (endDate < startDate) {
      setError('End date must be on or after start date');
      return;
    }
    if (
      minUsers < MIN_CAMPAIGN_USERS ||
      maxUsers > MAX_CAMPAIGN_USERS ||
      minUsers > maxUsers
    ) {
      setError(
        `Team size must be between ${MIN_CAMPAIGN_USERS} and ${MAX_CAMPAIGN_USERS} users, with minimum ≤ maximum.`,
      );
      return;
    }
    const trimmedDriveUrl = googleDriveFolderUrl.trim();
    if (trimmedDriveUrl && !isValidGoogleDriveUrl(trimmedDriveUrl)) {
      setError(
        'Shared Google Drive folder link must be a valid https://drive.google.com/... URL',
      );
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const id = generateId('camp');
      const inviteCode = generateInviteCode(name);
      const res = await saveCampaignApi(id, {
        name: name.trim(),
        ...(appUrl.trim() ? {appUrl: appUrl.trim()} : {}),
        companyName: companyName.trim() || user?.companyName || ownerName.trim(),
        ownerName: ownerName.trim(),
        minUsers,
        maxUsers,
        inviteCode,
        startDate,
        manualStart,
        endDate,
        totalPool,
        currency,
        dailyRate,
        maxParticipation,
        streakBonus,
        minDaysToQualify,
        minCasesToQualify,
        roundingStep,
        pointsConfig: points,
        visibleFields: DEFAULT_VISIBLE_FIELDS,
        customFields,
        ...(trimmedDriveUrl
          ? {
              googleDriveFolderUrl: trimmedDriveUrl,
              googleDriveFolderId:
                extractDriveFolderId(trimmedDriveUrl) || undefined,
            }
          : {}),
      });

      onNavigate(`/campaign/${res.campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  return (
    <AppShell onNavigate={onNavigate}>
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Campaigns
          </button>

          <button
            type="button"
            onClick={() => setShowRulesOverlay(true)}
            className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            View Rules
          </button>
        </div>

        {showRulesOverlay && (
          <RulesOverlayModal
            continueLabel="Continue to Campaign Form"
            onBack={() => onNavigate('/')}
            onContinue={() => setShowRulesOverlay(false)}
          />
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-enter spring-card">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 mb-1">
            Create Testing Campaign
          </h1>
          <p className="text-sm text-slate-600 mb-6">
            Set dates, pool and scoring for 5–15 testers.
          </p>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                App to test
              </label>
              <AppLinkField value={appUrl} onChange={setAppUrl} inputClass={inputClass} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Campaign Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. CittaNexus Mobile Sprint 2"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Company / Team Name
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme QA Team"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Admin Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Ifet Great"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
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
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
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

              <div className="sm:col-span-3">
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
                {manualStart && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Dates set the length. Day 1 becomes the day you click Start.
                  </p>
                )}
              </div>
            </div>

            {/* Team Capacity Limits (Min 5, Max 15) */}
            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                Team Size Limits (Minimum 5, Maximum 15 Users)
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Set how many testers can join this campaign (strictly between 5
                and 15).
              </p>
              <div className="grid grid-cols-2 gap-4 max-w-md">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Minimum Users (5–15)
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
                    Maximum Users (5–15)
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
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                Team Pool &amp; Split Rules (Tracked Offline)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) =>
                      setCurrency(e.target.value as CurrencySymbol)
                    }
                    className={`${inputClass} font-semibold`}
                  >
                    <option value="₦">₦ (NGN)</option>
                    <option value="$">$ (USD)</option>
                    <option value="£">£ (GBP)</option>
                    <option value="€">€ (EUR)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Total Pool
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={totalPool}
                    onChange={(e) => setTotalPool(Number(e.target.value) || 0)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Daily Rate
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={dailyRate}
                    onChange={(e) => setDailyRate(Number(e.target.value) || 0)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Max Participation
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={maxParticipation}
                    onChange={(e) =>
                      setMaxParticipation(Number(e.target.value) || 0)
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Full-Sprint Bonus (Pts)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={streakBonus}
                    onChange={(e) =>
                      setStreakBonus(Number(e.target.value) || 0)
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Min Days Qualify
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={minDaysToQualify}
                    onChange={(e) =>
                      setMinDaysToQualify(
                        Math.max(1, Number(e.target.value) || 1),
                      )
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Min Cases Target
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={minCasesToQualify}
                    onChange={(e) =>
                      setMinCasesToQualify(
                        Math.max(1, Number(e.target.value) || 1),
                      )
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Rounding Step
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={roundingStep}
                    onChange={(e) =>
                      setRoundingStep(Math.max(1, Number(e.target.value) || 1))
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                Points Scoring Table
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ['minorFull', 'Minor (Full)'],
                    ['minorDup', 'Minor (Dup)'],
                    ['majorFull', 'Major (Full)'],
                    ['majorDup', 'Major (Dup)'],
                    ['criticalFull', 'Critical (Full)'],
                    ['criticalDup', 'Critical (Dup)'],
                    ['improvementFull', 'Improvement (Full)'],
                    ['improvementDup', 'Improvement (Dup)'],
                    ['pass', 'Pass (Pts)'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={points[key]}
                      onChange={(e) => updatePoint(key, e.target.value)}
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200 space-y-4">
              {/* Evidence lives in each tester's own Drive; no shared folder. */}
              {/* Import Existing Test List from Excel / CSV */}
              <div className="space-y-2">
                <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                  Import Existing Test List (Excel / CSV / Text)
                </h2>
                <p className="text-xs text-slate-500">
                  Upload a CSV to pre-fill custom fields.
                </p>
                <div className="flex items-center gap-3">
                  <label className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors">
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
                  <span className="text-xs text-slate-400">
                    Supports .csv, .xlsx, .txt
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200">
                <CustomFieldsBuilder
                  fields={customFields}
                  onChange={setCustomFields}
                />
              </div>
            </div>

            {error && (
              <p className="text-sm font-medium text-rose-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-base font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer spring-btn disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Creating Campaign...' : 'Create Campaign'}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
