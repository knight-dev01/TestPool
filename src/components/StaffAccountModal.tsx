import {Check, Copy, Eye, EyeOff, RefreshCw, UserPlus, X} from 'lucide-react';
import {useState} from 'react';
import {createStaffAccountApi} from '../lib/api.ts';
import {
  MAX_CAMPAIGN_USERS,
  type AuthUser,
  type Campaign,
} from '../types/testpool.ts';

interface StaffAccountModalProps {
  campaigns?: Campaign[];
  fixedCampaign?: Campaign;
  onClose: () => void;
  onCreated: (result: {staff: AuthUser; campaign?: Campaign}) => void;
  /** Which product the account is being made from (wording and sign-in link). */
  product?: 'testpool' | 'workpool';
}

function generateTempPassword(): string {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function StaffAccountModal({
  campaigns = [],
  fixedCampaign,
  onClose,
  onCreated,
  product = 'testpool',
}: StaffAccountModalProps) {
  const workpool = product === 'workpool';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generateTempPassword());
  const [showPassword, setShowPassword] = useState(true);
  const [selectedCampaignId, setSelectedCampaignId] = useState(
    fixedCampaign?.id || '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdInfo, setCreatedInfo] = useState<{
    staff: AuthUser;
    password: string;
    campaignName?: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const availableCampaigns = campaigns.filter((c) => {
    const count = c.testers.filter((t) => t.role !== 'admin').length;
    const maxUsers = c.maxUsers ?? MAX_CAMPAIGN_USERS;
    return count < maxUsers;
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const targetId = fixedCampaign ? fixedCampaign.id : selectedCampaignId;
      const result = await createStaffAccountApi({
        name: name.trim(),
        email: email.trim(),
        password,
        ...(targetId ? {campaignId: targetId} : {}),
      });
      setCreatedInfo({
        staff: result.staff,
        password,
        campaignName: result.campaign?.name,
      });
      onCreated(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create staff account',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleCopyDetails() {
    if (!createdInfo) return;
    const loginUrl = workpool ? `${window.location.origin}/workpool/signin` : window.location.origin;
    const text = [
      workpool ? 'Workpool Staff Login' : `TestPool Staff Login`,
      `Name: ${createdInfo.staff.name}`,
      `Email: ${createdInfo.staff.email}`,
      `Password: ${createdInfo.password}`,
      createdInfo.campaignName ? `Campaign: ${createdInfo.campaignName}` : '',
      workpool ? `Sign in at: ${loginUrl}` : `Sign in at: ${loginUrl} (choose Staff / Tester)`,
    ]
      .filter(Boolean)
      .join('\n');
    void navigator.clipboard?.writeText(text);
    setCopiedCreds(true);
    window.setTimeout(() => setCopiedCreds(false), 2000);
  }

  const inputClass =
    'w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="staff-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {createdInfo ? 'Staff Account Ready' : 'Create Staff Account'}
              </h2>
              <p className="text-xs text-slate-500">
                {fixedCampaign
                  ? `Creates login and enrolls in ${fixedCampaign.name}`
                  : workpool
                    ? 'Create a staff login: they log work on your boards and earn points'
                    : 'Create a staff tester login you can assign to campaigns'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdInfo ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Staff Name</span>
                <span className="font-semibold text-slate-900">
                  {createdInfo.staff.name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Email</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  {createdInfo.staff.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Password</span>
                <span className="font-mono-num font-bold text-slate-900">
                  {createdInfo.password}
                </span>
              </div>
              {createdInfo.campaignName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Assigned Pool</span>
                  <span className="font-semibold text-emerald-700">
                    {createdInfo.campaignName}
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Share these details with your staff member so they can sign in
              under <strong>Staff / Tester</strong>. Save or copy the password
              now—it is hashed on the server and cannot be viewed again later.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDetails}
                className="min-h-[42px] flex-1 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedCreds ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Copied Login Info
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Login Info
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatedInfo(null);
                  setName('');
                  setEmail('');
                  setPassword(generateTempPassword());
                  setError('');
                }}
                className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Add Another
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Staff Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tunde Adebayo"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Staff Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@company.com"
                className={inputClass}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-600">
                  Temporary Password (min 8 chars)
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateTempPassword())}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Generate
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-10 font-mono-num`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {!fixedCampaign && availableCampaigns.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Assign to Campaign (Optional)
                </label>
                <select
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Create account only (assign later)</option>
                  {availableCampaigns.map((c) => {
                    const count = c.testers.filter(
                      (t) => t.role !== 'admin',
                    ).length;
                    const max = c.maxUsers ?? MAX_CAMPAIGN_USERS;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} ({count}/{max} users)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {error && (
              <p className="text-xs font-medium text-rose-600" role="alert">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-60"
              >
                {busy ? 'Creating...' : 'Create Staff Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
