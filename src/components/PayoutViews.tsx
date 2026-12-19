import {BarChart3, CalendarDays, List, PieChart} from 'lucide-react';
import {useMemo, useState} from 'react';
import {formatCurrency, formatCurrencyFinal, getCampaignTotalDays, isMoneyUndecided} from '../lib/calculate.ts';
import {useMoneyHidden} from '../lib/money.ts';
import type {Campaign, CampaignSummary, TesterStanding} from '../types/testpool.ts';
import {Avatar} from './Avatar.tsx';

/*
 * Chart views for the Payouts page. Colours come from a validated
 * categorical palette (fixed order, never cycled); values and names stay in
 * text inks, the coloured swatch carries identity. The List view is the
 * table fallback for every chart.
 */
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
const OTHER = '#94a3b8';
const ALLOWANCE = '#257de0';
const BONUS = '#f47230';

export type PayoutView = 'list' | 'pie' | 'bars' | 'daily';
const VIEW_KEY = 'testpool:payout-view';

export function usePayoutView(): [PayoutView, (v: PayoutView) => void] {
  const [view, setView] = useState<PayoutView>(() => {
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      return v === 'pie' || v === 'bars' || v === 'daily' ? v : 'list';
    } catch {
      return 'list';
    }
  });
  return [
    view,
    (v) => {
      setView(v);
      try {
        window.localStorage.setItem(VIEW_KEY, v);
      } catch {
        // ignore
      }
    },
  ];
}

const VIEWS: {key: PayoutView; label: string; Icon: typeof List}[] = [
  {key: 'list', label: 'List', Icon: List},
  {key: 'pie', label: 'Pie', Icon: PieChart},
  {key: 'bars', label: 'Bars', Icon: BarChart3},
  {key: 'daily', label: 'Daily', Icon: CalendarDays},
];

export function PayoutViewSwitch({view, onChange}: {view: PayoutView; onChange: (v: PayoutView) => void}) {
  return (
    <div role="tablist" aria-label="Payout view" className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1">
      {VIEWS.map(({key, label, Icon}) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={view === key}
          onClick={() => onChange(key)}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}

function Card({title, sub, children}: {title: string; sub: string; children: React.ReactNode}) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 spring-enter">
      <div className="mb-4">
        <h2 className="font-display text-base font-bold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500">{sub}</p>
      </div>
      {children}
    </div>
  );
}

/* ---------- Pie: share of the pool ---------- */

export function PayoutPie({campaign, summary, myId}: {campaign: Campaign; summary: CampaignSummary; myId?: string}) {
  const moneyHidden = useMoneyHidden();
  // No money added yet: the pie shows points share instead of money share.
  const pointsMode = isMoneyUndecided(campaign) && !summary.effectiveLocked;
  const reveal =
    (!moneyHidden && !isMoneyUndecided(campaign)) || summary.effectiveLocked;
  const fmt = (n: number) =>
    pointsMode
      ? `${Math.round(n).toLocaleString()} pts`
      : reveal
        ? formatCurrencyFinal(n, campaign.currency)
        : formatCurrency(n, campaign.currency);
  const [hover, setHover] = useState<string | null>(null);
  const slices = useMemo(() => {
    const valueOf = (s: TesterStanding) => (pointsMode ? s.totalXp : s.roundedPayout);
    const paid = [...summary.standings]
      .filter((s) => valueOf(s) > 0)
      .sort((a, b) => valueOf(b) - valueOf(a));
    const top = paid.slice(0, 5);
    // Colour follows the person (join order), not their rank.
    const order = new Map(campaign.testers.map((t, i) => [t.id, i]));
    const colourOf = new Map(
      [...top].sort((a, b) => (order.get(a.tester.id) ?? 0) - (order.get(b.tester.id) ?? 0)).map((s, i) => [s.tester.id, SERIES[i]]),
    );
    const rest = paid.slice(5);
    const out: {id: string; label: string; value: number; color: string; standing?: TesterStanding}[] = top.map((s) => ({
      id: s.tester.id,
      label: s.tester.name,
      value: valueOf(s),
      color: colourOf.get(s.tester.id) ?? OTHER,
      standing: s,
    }));
    const restTotal = rest.reduce((a, s) => a + valueOf(s), 0);
    if (restTotal > 0) out.push({id: 'rest', label: `Everyone else (${rest.length})`, value: restTotal, color: OTHER});
    if (!pointsMode) {
      const used = out.reduce((a, s) => a + s.value, 0);
      const left = Math.max(0, campaign.totalPool - used);
      if (left > 0) out.push({id: 'left', label: summary.effectiveLocked ? 'Not paid out' : 'Still to be won', value: left, color: 'var(--color-slate-200)'});
    }
    return out;
  }, [summary, campaign, pointsMode]);

  const total = slices.reduce((a, s) => a + s.value, 0) || 1;
  const R = 80;
  const r = 50;
  let angle = -Math.PI / 2;
  const arcs = slices.map((s) => {
    const sweep = (s.value / total) * Math.PI * 2;
    const a0 = angle;
    const a1 = angle + sweep;
    angle = a1;
    return {...s, a0, a1};
  });
  const pt = (a: number, rad: number) => [100 + rad * Math.cos(a), 100 + rad * Math.sin(a)];
  const path = (a0: number, a1: number) => {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(a0, R);
    const [x1, y1] = pt(a1, R);
    const [x2, y2] = pt(a1, r);
    const [x3, y3] = pt(a0, r);
    return `M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${large} 0 ${x3} ${y3} Z`;
  };
  const focus = arcs.find((a) => a.id === hover);

  if (!reveal && !pointsMode) {
    return (
      <Card title="Share of the pool" sub="Hidden while money is hidden.">
        <p className="text-sm text-slate-500">
          Payout charts are revealed when the campaign ends.
        </p>
      </Card>
    );
  }

  return (
    <Card
      title={pointsMode ? 'Share of points' : 'Share of the pool'}
      sub={
        pointsMode
          ? "Money isn't set yet — how points split right now. Top 5 shown; the rest are grouped."
          : `How the ${fmt(campaign.totalPool)} splits right now. Top 5 shown; the rest are grouped.`
      }
    >
      {summary.standings.length === 0 ? (
        <p className="text-sm text-slate-500">No testers yet.</p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <svg viewBox="0 0 200 200" className="w-52 h-52 shrink-0" role="img" aria-label="Share of the pool by tester">
            {arcs.map((a) => (
              <path
                key={a.id}
                d={path(a.a0, a.a1)}
                fill={a.color}
                stroke="var(--color-white)"
                strokeWidth={2}
                opacity={hover && hover !== a.id ? 0.45 : 1}
                onMouseEnter={() => setHover(a.id)}
                onMouseLeave={() => setHover(null)}
                className="cursor-pointer transition-opacity"
              >
                <title>{`${a.label}: ${fmt(a.value)} (${Math.round((a.value / total) * 100)}%)`}</title>
              </path>
            ))}
            <text x="100" y="94" textAnchor="middle" className="fill-slate-500" style={{fontSize: 10, fontWeight: 600}}>
              {focus ? focus.label.slice(0, 16) : pointsMode ? 'Points' : 'Pool'}
            </text>
            <text x="100" y="114" textAnchor="middle" className="fill-slate-900" style={{fontSize: 16, fontWeight: 800}}>
              {fmt(focus ? focus.value : pointsMode ? total : campaign.totalPool)}
            </text>
          </svg>
          <ul className="w-full space-y-1.5">
            {arcs.map((a) => (
              <li
                key={a.id}
                onMouseEnter={() => setHover(a.id)}
                onMouseLeave={() => setHover(null)}
                className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg ${
                  hover === a.id ? 'bg-slate-50' : ''
                } ${a.standing && a.standing.tester.id === myId ? 'ring-1 ring-emerald-300' : ''}`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-[4px] shrink-0" style={{background: a.color}} />
                  {a.standing && <Avatar seed={a.standing.tester.avatarSeed} fallback={a.standing.tester.userId || a.standing.tester.id} size={22} />}
                  <span className="text-sm font-semibold text-slate-800 truncate">{a.label}</span>
                </span>
                <span className="font-mono-num text-sm text-slate-900 shrink-0">
                  <strong>{fmt(a.value)}</strong>{' '}
                  <span className="text-slate-500 text-xs">{Math.round((a.value / total) * 100)}%</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/* ---------- Bars: ranked payouts, allowance + bonus ---------- */

export function PayoutBars({campaign, summary, myId}: {campaign: Campaign; summary: CampaignSummary; myId?: string}) {
  const moneyHidden = useMoneyHidden();
  // No money added yet: bars rank by points instead of payout.
  const pointsMode = isMoneyUndecided(campaign) && !summary.effectiveLocked;
  const reveal =
    (!moneyHidden && !isMoneyUndecided(campaign)) || summary.effectiveLocked;
  const fmt = (n: number) =>
    reveal ? formatCurrencyFinal(n, campaign.currency) : formatCurrency(n, campaign.currency);
  const rows = [...summary.standings].sort((a, b) =>
    pointsMode ? b.totalXp - a.totalXp : b.roundedPayout - a.roundedPayout,
  );
  const max = Math.max(
    1,
    ...rows.map((s) =>
      pointsMode ? s.totalXp : s.participationMoney + s.performanceShare,
    ),
  );
  if (!reveal && !pointsMode) {
    return (
      <Card title="Payouts compared" sub="Hidden while money is hidden.">
        <p className="text-sm text-slate-500">
          Payout charts are revealed when the campaign ends.
        </p>
      </Card>
    );
  }
  return (
    <Card
      title={pointsMode ? 'Points compared' : 'Payouts compared'}
      sub={
        pointsMode
          ? "Largest points total first. Money isn't set yet — these points decide shares when it is."
          : 'Largest first. Each bar is daily pot money plus the bonus share.'
      }
    >
      <div className="flex items-center gap-4 mb-3 text-xs font-semibold text-slate-600">
        {pointsMode ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[4px]" style={{background: ALLOWANCE}} />
            Points
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px]" style={{background: ALLOWANCE}} />
              Daily pot
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px]" style={{background: BONUS}} />
              Bonus
            </span>
          </>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No testers yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((s) => {
            const a = pointsMode
              ? (s.totalXp / max) * 100
              : (s.participationMoney / max) * 100;
            const b = pointsMode ? 0 : (s.performanceShare / max) * 100;
            const mine = s.tester.id === myId;
            return (
              <li key={s.tester.id} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] sm:grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3">
                <span className="flex items-center gap-2 min-w-0">
                  <Avatar seed={s.tester.avatarSeed} fallback={s.tester.userId || s.tester.id} size={22} />
                  <span className={`text-sm truncate ${mine ? 'font-extrabold text-emerald-800' : 'font-semibold text-slate-800'}`}>
                    {s.tester.name}
                  </span>
                </span>
                <span
                  className="flex h-3.5 gap-[2px] group"
                  title={
                    pointsMode
                      ? `${s.tester.name}: ${s.totalXp} pts · ${s.casesCount} approved logs · ${s.daysLogged} days`
                      : `${s.tester.name}: daily pot ${fmt(s.participationMoney)} + bonus ${fmt(s.performanceShare)} = ${fmt(s.roundedPayout)}`
                  }
                >
                  {a > 0 && <span className="h-full rounded-l-[4px] last:rounded-r-[4px]" style={{width: `${a}%`, background: ALLOWANCE}} />}
                  {b > 0 && <span className="h-full rounded-r-[4px] first:rounded-l-[4px]" style={{width: `${b}%`, background: BONUS}} />}
                  {a + b === 0 && <span className="h-full w-1 rounded-[4px] bg-slate-200" />}
                </span>
                <span className="font-mono-num text-sm font-bold text-slate-900 text-right">
                  {pointsMode ? `${s.totalXp} pts` : fmt(s.roundedPayout)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ---------- Daily: logs per day histogram ---------- */

function dayList(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (d <= last && out.length < 120) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function DailyActivity({campaign}: {campaign: Campaign}) {
  const days = useMemo(() => dayList(campaign.startDate, campaign.endDate), [campaign.startDate, campaign.endDate]);
  const stats = useMemo(() => {
    const ids = new Set(campaign.testers.map((t) => t.id));
    return days.map((d) => {
      const logs = campaign.logs.filter((l) => l.date === d && ids.has(l.testerId));
      return {
        date: d,
        logs: logs.length,
        bugs: logs.filter((l) => l.testResult === 'Fail' && l.severity !== 'Improvement').length,
        people: new Set(logs.map((l) => l.testerId)).size,
      };
    });
  }, [campaign, days]);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...stats.map((s) => s.logs));
  const peak = stats.reduce((best, s, i) => (s.logs > stats[best].logs ? i : best), 0);
  const label = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {weekday: 'short', day: 'numeric'});
  const total = getCampaignTotalDays(campaign.startDate, campaign.endDate);
  const shown = hover ?? peak;
  const s = stats[shown];

  return (
    <Card title="Logs per day" sub={`Team activity across the ${total}-day run. Hover or tap a day.`}>
      <div className="h-10 mb-2 text-sm text-slate-700" aria-live="polite">
        {s && s.logs > 0 ? (
          <>
            <strong className="text-slate-900">{label(s.date)}</strong>: {s.logs} log{s.logs === 1 ? '' : 's'}, {s.bugs} bug
            {s.bugs === 1 ? '' : 's'}, by {s.people} tester{s.people === 1 ? '' : 's'}
            {hover === null && <span className="text-slate-500"> (busiest day)</span>}
          </>
        ) : (
          <span className="text-slate-500">No logs yet.</span>
        )}
      </div>
      <div className="flex items-end gap-1 sm:gap-2 h-44 border-b border-slate-200">
        {stats.map((d, i) => (
          <button
            key={d.date}
            type="button"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            onClick={() => setHover(i)}
            aria-label={`${label(d.date)}: ${d.logs} logs`}
            className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer min-w-0"
          >
            <span className="font-mono-num text-[10px] font-bold text-slate-600 mb-1">{d.logs > 0 && (i === shown || stats.length <= 10) ? d.logs : ''}</span>
            <span
              className="w-full max-w-[44px] rounded-t-[4px] transition-opacity"
              style={{
                height: `${(d.logs / max) * 100}%`,
                minHeight: d.logs > 0 ? 4 : 0,
                background: ALLOWANCE,
                opacity: hover !== null && hover !== i ? 0.45 : 1,
              }}
            />
          </button>
        ))}
      </div>
      <div className="flex gap-1 sm:gap-2 mt-1.5">
        {stats.map((d, i) => (
          <span key={d.date} className="flex-1 min-w-0 text-center text-[10px] text-slate-500 truncate">
            {stats.length <= 14 || i % Math.ceil(stats.length / 10) === 0 ? label(d.date) : ''}
          </span>
        ))}
      </div>
    </Card>
  );
}
