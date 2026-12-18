import {BackButton} from '../components/BackButton.tsx';
import {payoutMethodLabel} from '../lib/terms.ts';
import {Avatar} from '../components/Avatar.tsx';
import {DailyActivity, PayoutBars, PayoutPie, PayoutViewSwitch, usePayoutView} from '../components/PayoutViews.tsx';
import {TeamPoolArt} from '../components/Illustrations.tsx';
import {CuteLoader} from '../components/CuteLoader.tsx';
import {Crown, ExternalLink, RefreshCw} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {AppShell} from '../components/AppShell.tsx';
import {CampaignActivityBar} from '../components/CampaignActivityBar.tsx';
import {LeagueIcon, LevelIcon} from '../components/GameIcons.tsx';
import {GoogleSheetSyncBar} from '../components/GoogleSheetSyncBar.tsx';
import {fetchCampaign} from '../lib/api.ts';
import {useAuth} from '../lib/auth.ts';
import {
  LEAGUE_META,
  calculateCampaignSummary,
  formatCurrency,
  formatCurrencyFinal,
  getInitials,
  isMoneyUndecided,
} from '../lib/calculate.ts';
import {useMoneyHidden} from '../lib/money.ts';
import {getCachedCampaign} from '../lib/storage.ts';
import type {Campaign} from '../types/testpool.ts';

interface LeaderboardPageProps {
  campaignId: string;
  onNavigate: (path: string) => void;
}

export function LeaderboardPage({
  campaignId,
  onNavigate,
}: LeaderboardPageProps) {
  const {user} = useAuth();
  const [campaign, setCampaign] = useState<Campaign | null>(() =>
    getCachedCampaign(campaignId),
  );
  const [loading, setLoading] = useState(!campaign);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const loadCampaign = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const data = await fetchCampaign(campaignId);
        setCampaign(data);
        setLastUpdated(new Date());
      } catch {
        // retain cached
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [campaignId],
  );

  useEffect(() => {
    void loadCampaign(true);
    const timer = window.setInterval(() => {
      void loadCampaign(true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadCampaign]);

  const summary = useMemo(
    () => (campaign ? calculateCampaignSummary(campaign) : null),
    [campaign],
  );

  const [view, setView] = usePayoutView();
  const myStanding = useMemo(() => {
    if (!summary || !user) return undefined;
    return summary.standings.find((s) => s.tester.userId === user.uid);
  }, [summary, user]);

  const personAbove = useMemo(() => {
    if (!summary || !myStanding || myStanding.rank <= 1) return undefined;
    return summary.standings[myStanding.rank - 2];
  }, [summary, myStanding]);

  const isAdmin = Boolean(campaign && user && (campaign.canManage ?? campaign.ownerId === user.uid));
  const moneyHidden = useMoneyHidden();
  const moneyLocked = summary?.effectiveLocked ?? false;
  const moneyUndecided = Boolean(campaign && isMoneyUndecided(campaign)) && !moneyLocked;
  const fmtMoney = (n: number) => formatCurrency(n, campaign?.currency ?? '₦');
  const fmtReveal = (n: number) => formatCurrencyFinal(n, campaign?.currency ?? '₦');

  const sharingModeLabel = payoutMethodLabel(campaign?.sharingMode);

  if (loading) {
    return (
      <AppShell
        campaignId={campaignId}
        activeTab="leaderboard"
        userRole={isAdmin ? 'admin' : 'tester'}
        onNavigate={onNavigate}
      >
        <CuteLoader label="Ranking the testers…" />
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
            Join this campaign with its invite link first, or sign in as its owner.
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

  return (
    <AppShell
      campaignId={campaign.id}
      activeTab="leaderboard"
      userRole={isAdmin ? 'admin' : 'tester'}
      onNavigate={onNavigate}
    >
      <BackButton to={`/campaign/${campaign.id}`} label="Overview" onNavigate={onNavigate} />
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 text-slate-900 rounded-2xl p-5 sm:p-6 mb-5 spring-enter spring-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1">
              {campaign.companyName || `${campaign.ownerName}'s Team`} · Score
              &amp; Payout Standings · {sharingModeLabel} · Rules v
              {campaign.version ?? 1}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {campaign.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Prize pool{' '}
              <span className="font-mono-num font-bold text-slate-900">
                {moneyUndecided ? 'Not set yet' : formatCurrency(campaign.totalPool, campaign.currency)}
              </span>{' '}
              · {campaign.startDate} – {campaign.endDate} · Updated{' '}
              <span className="font-mono-num">
                {lastUpdated.toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              TestPool calculates the split. Money is paid outside the app.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadCampaign(false)}
            className="min-h-[40px] px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shrink-0 spring-btn"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-200 text-xs sm:text-sm">
          <div>
            <div className="text-slate-500">Paid from daily pot</div>
            <div className="font-mono-num font-bold text-slate-900 text-base sm:text-lg">
              {moneyUndecided
                ? '—'
                : moneyLocked
                  ? fmtReveal(summary.totalParticipation)
                  : fmtMoney(summary.totalParticipation)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Bonus pot</div>
            <div className="font-mono-num font-bold text-slate-900 text-base sm:text-lg">
              {moneyUndecided
                ? '—'
                : moneyLocked
                  ? fmtReveal(summary.performancePot)
                  : fmtMoney(summary.performancePot)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Reached bonus targets</div>
            <div className="font-mono-num font-bold text-slate-900 text-base sm:text-lg">
              {summary.qualifiersCount} / {summary.standings.length}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Logged today</div>
            <div className="font-mono-num font-bold text-slate-900 text-base sm:text-lg">
              {summary.todayLogged} / {summary.standings.length}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-5">
        <CampaignActivityBar
          campaign={campaign}
          isAdmin={isAdmin}
          onCampaignUpdated={(updated) => setCampaign(updated)}
        />
      </div>

      {isAdmin ? (
        <div className="mb-5">
          <GoogleSheetSyncBar
            campaign={campaign}
            summary={summary}
            onCampaignUpdated={(updated) => setCampaign(updated)}
          />
        </div>
      ) : (
        campaign.googleSheetUrl && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-5 flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm text-slate-600">
              Official payouts &amp; logs are synced to Google Sheets.
            </span>
            <a
              href={campaign.googleSheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              Open Sheet
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )
      )}

      {myStanding && (
        <div className="tp-vivid bg-slate-900 text-white rounded-2xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-sm font-medium flex items-center gap-2">
            {myStanding.rank === 1 && (
              <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>
              {myStanding.rank === 1
                ? `Leading ${campaign.name} at #1 with ${myStanding.totalXp} Pts.`
                : personAbove
                  ? `Ranked #${myStanding.rank} — ${Math.max(0, personAbove.totalXp - myStanding.totalXp)} Pts behind ${personAbove.tester.name}.`
                  : `Ranked #${myStanding.rank} with ${myStanding.totalXp} Pts.`}
            </span>
          </p>
          <span className="font-mono-num text-sm font-bold text-white shrink-0">
            {moneyUndecided
              ? 'Payout not set yet'
              : moneyHidden
                ? moneyLocked
                  ? `Final ${fmtReveal(myStanding.roundedPayout)}`
                  : `Settled ${fmtReveal(myStanding.lockedParticipation)}`
                : `Est. ${fmtMoney(myStanding.roundedPayout)}`}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="font-display text-lg font-bold text-slate-900">Standings</h2>
        <PayoutViewSwitch view={view} onChange={setView} />
      </div>

      {view === 'pie' && <PayoutPie campaign={campaign} summary={summary} myId={myStanding?.tester.id} />}
      {view === 'bars' && <PayoutBars campaign={campaign} summary={summary} myId={myStanding?.tester.id} />}
      {view === 'daily' && <DailyActivity campaign={campaign} />}

      {/* Ranked Cards */}
      <div className={`space-y-3 ${view === 'list' ? '' : 'hidden'}`}>
        {summary.standings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-8 flex flex-col items-center text-center gap-3 text-sm text-slate-500">
            <TeamPoolArt className="w-48 h-auto" />
            The pool is empty. No testers have joined yet.
          </div>
        ) : (
          summary.standings.map((entry) => {
            const isMe = Boolean(user && entry.tester.userId === user.uid);
            const league = LEAGUE_META[entry.effectiveLeague];

            return (
              <div
                key={entry.tester.id}
                className={`rounded-2xl p-4 sm:p-5 border transition-colors bg-white spring-card ${
                  isMe ? 'border-slate-900' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-8 flex items-center justify-center shrink-0">
                      {entry.rank === 1 ? (
                        <Crown
                          className="w-5 h-5 text-amber-600"
                          aria-label="Rank #1"
                        />
                      ) : (
                        <span className="font-mono-num text-base font-bold text-slate-500">
                          #{entry.rank}
                        </span>
                      )}
                    </div>

                    <Avatar
                      seed={entry.tester.avatarSeed}
                      fallback={entry.tester.userId || entry.tester.id}
                      size={40}
                    />

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-slate-900 truncate">
                          {entry.tester.name}
                        </span>
                        {isMe && (
                          <span className="text-xs font-semibold text-slate-700">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span className="inline-flex items-center gap-1">
                          <LeagueIcon
                            league={entry.effectiveLeague}
                            className="w-3.5 h-3.5"
                          />
                          {league.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <LevelIcon
                            name={entry.levelInfo.current.name}
                            className="w-3.5 h-3.5"
                          />
                          {entry.levelInfo.current.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {entry.daysLogged}/{summary.totalDays} days
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {entry.casesCount} logs
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:flex items-center gap-3 sm:gap-6 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Pts
                      </div>
                      <div className="font-mono-num text-sm sm:text-base font-bold text-slate-900">
                        {entry.totalXp}
                      </div>
                      {entry.pendingXp > 0 && (
                        <div className="font-mono-num text-[10px] text-amber-700">
                          +{entry.pendingXp} in review
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Daily
                      </div>
                      <div className="font-mono-num text-sm font-bold text-slate-900">
                        {moneyUndecided
                          ? '—'
                          : moneyHidden
                            ? moneyLocked
                              ? fmtReveal(entry.participationMoney)
                              : fmtReveal(entry.lockedParticipation)
                            : fmtMoney(entry.participationMoney)}
                      </div>
                      {!moneyHidden && !moneyUndecided && entry.todayParticipation > 0 && (
                        <div className="font-mono-num text-[10px] text-amber-700">
                          {fmtMoney(entry.todayParticipation)} today
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Perf
                      </div>
                      <div className="font-mono-num text-sm font-bold text-slate-900">
                        {moneyUndecided
                          ? '—'
                          : moneyHidden && !moneyLocked
                            ? fmtMoney(entry.performanceShare)
                            : moneyHidden
                              ? fmtReveal(entry.performanceShare)
                              : fmtMoney(entry.performanceShare)}
                      </div>
                    </div>

                    <div className="text-right sm:min-w-[100px]">
                      <div className="text-[11px] font-medium text-slate-500">
                        Payout
                      </div>
                      <div className="font-mono-num text-base sm:text-lg font-extrabold text-slate-900">
                        {moneyUndecided
                          ? '—'
                          : moneyHidden
                            ? moneyLocked
                              ? fmtReveal(entry.roundedPayout)
                              : fmtReveal(entry.lockedParticipation)
                            : fmtMoney(entry.roundedPayout)}
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-500">
                        {moneyUndecided
                          ? 'Money not set yet'
                          : moneyHidden && !moneyLocked
                            ? 'Final at campaign end'
                            : `Exact ${moneyHidden ? fmtReveal(entry.totalEarnings) : fmtMoney(entry.totalEarnings)}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
