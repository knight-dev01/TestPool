import {ArrowLeft, ShieldAlert, User} from 'lucide-react';
import {AppShell, type NavTab} from './AppShell.tsx';

interface AdminOnlyGuardProps {
  campaignId: string;
  campaignName?: string;
  inviteCode?: string;
  activeTab: NavTab;
  onNavigate: (path: string) => void;
}

export function AdminOnlyGuard({
  campaignId,
  campaignName,
  activeTab,
  onNavigate,
}: AdminOnlyGuardProps) {
  return (
    <AppShell
      campaignId={campaignId}
      activeTab={activeTab}
      userRole="tester"
      onNavigate={onNavigate}
    >
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center">
        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-5 h-5 text-slate-900" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
          Campaign Owner Only
        </h1>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">
          {campaignName ? `${campaignName} ` : 'This section '}is reserved for
          the Admin who created this campaign. Sign in with the creator&apos;s
          Admin account to review logs, adjust payouts, or edit rules.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate(`/campaign/${campaignId}`)}
            className="min-h-[42px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Campaign Overview
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/my')}
            className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <User className="w-4 h-4" />
            My User Page
          </button>
        </div>
      </div>
    </AppShell>
  );
}
