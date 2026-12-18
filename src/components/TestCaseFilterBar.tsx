import {Filter, X} from 'lucide-react';
import type {TestPriority, TestResult, TestSeverity} from '../types/testpool.ts';

export type ResultFilter = 'all' | TestResult;
export type SeverityFilter = 'all' | TestSeverity;
export type PriorityFilter = 'all' | TestPriority;
export type ReviewFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'changes';

const SEVERITIES: TestSeverity[] = ['Critical', 'Major', 'Minor', 'Improvement', 'None'];
const PRIORITIES: TestPriority[] = ['High', 'Medium', 'Low'];
const REVIEWS: Array<[ReviewFilter, string]> = [
  ['approved', 'Finalized'],
  ['pending', 'In review'],
  ['changes', 'Fix needed'],
  ['rejected', 'Rejected'],
];

const selectClass =
  'min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-slate-900 rounded-xl text-xs font-semibold focus:outline-none focus:border-slate-900 cursor-pointer';

interface Props {
  search: string;
  onSearch: (v: string) => void;
  result: ResultFilter;
  onResult: (v: ResultFilter) => void;
  severity: SeverityFilter;
  onSeverity: (v: SeverityFilter) => void;
  /** Optional extra filters — rendered only when their handler is passed. */
  priority?: PriorityFilter;
  onPriority?: (v: PriorityFilter) => void;
  review?: ReviewFilter;
  onReview?: (v: ReviewFilter) => void;
  testers?: Array<{id: string; name: string}>;
  testerId?: string;
  onTester?: (v: string) => void;
  modules?: string[];
  module?: string;
  onModule?: (v: string) => void;
  campaigns?: Array<{id: string; name: string}>;
  campaignId?: string;
  onCampaign?: (v: string) => void;
  onClear: () => void;
  placeholder?: string;
}

/**
 * Search + structured filters for test-case (log) lists: result, severity,
 * and optionally priority, review state, tester, module or campaign.
 * Only the selects whose handler is passed are shown.
 */
export function TestCaseFilterBar(p: Props) {
  const hasActive =
    p.search.trim() !== '' ||
    p.result !== 'all' ||
    p.severity !== 'all' ||
    (p.onPriority && p.priority !== 'all') ||
    (p.onReview && p.review !== 'all') ||
    (p.onTester && p.testerId !== 'all') ||
    (p.onModule && p.module !== 'all') ||
    (p.onCampaign && p.campaignId !== 'all');

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
        <Filter className="w-3.5 h-3.5" /> Filter
      </span>
      <input
        type="search"
        value={p.search}
        onChange={(e) => p.onSearch(e.target.value)}
        placeholder={p.placeholder ?? 'Search Test Case#, title, module…'}
        aria-label="Search test cases"
        className="flex-1 min-w-[170px] sm:max-w-xs min-h-[42px] px-4 py-2 bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-xl text-sm focus:outline-none focus:border-slate-900"
      />
      <select
        value={p.result}
        onChange={(e) => p.onResult(e.target.value as ResultFilter)}
        aria-label="Filter by result"
        className={selectClass}
      >
        <option value="all">All results</option>
        <option value="Pass">Pass</option>
        <option value="Fail">Fail</option>
      </select>
      <select
        value={p.severity}
        onChange={(e) => p.onSeverity(e.target.value as SeverityFilter)}
        aria-label="Filter by severity"
        className={selectClass}
      >
        <option value="all">All severities</option>
        {SEVERITIES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {p.onPriority && (
        <select
          value={p.priority}
          onChange={(e) => p.onPriority?.(e.target.value as PriorityFilter)}
          aria-label="Filter by priority"
          className={selectClass}
        >
          <option value="all">All priorities</option>
          {PRIORITIES.map((x) => (
            <option key={x} value={x}>
              {x} priority
            </option>
          ))}
        </select>
      )}
      {p.onReview && (
        <select
          value={p.review}
          onChange={(e) => p.onReview?.(e.target.value as ReviewFilter)}
          aria-label="Filter by review state"
          className={selectClass}
        >
          <option value="all">All review states</option>
          {REVIEWS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      )}
      {p.onTester && p.testers && (
        <select
          value={p.testerId}
          onChange={(e) => p.onTester?.(e.target.value)}
          aria-label="Filter by tester"
          className={selectClass}
        >
          <option value="all">All testers</option>
          {p.testers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      {p.onModule && p.modules && (
        <select
          value={p.module}
          onChange={(e) => p.onModule?.(e.target.value)}
          aria-label="Filter by module"
          className={selectClass}
        >
          <option value="all">All modules</option>
          {p.modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      )}
      {p.onCampaign && p.campaigns && (
        <select
          value={p.campaignId}
          onChange={(e) => p.onCampaign?.(e.target.value)}
          aria-label="Filter by campaign"
          className={selectClass}
        >
          <option value="all">All campaigns</option>
          {p.campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {hasActive && (
        <button
          type="button"
          onClick={p.onClear}
          className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
