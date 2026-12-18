/**
 * Workpool's Google Sheet: one sheet per company ("Workpool - All Boards",
 * kept in the Workpool Drive folder) with three tabs per board.
 */
import {campaignTabPrefix} from './googleSheets.ts';
import type {WorkItem, WorkPeriodRecord, WorkSprint, WorkSprintSummary} from '../src/types/work.ts';

type Row = (string | number)[];

const STATUS: Record<WorkItem['status'], string> = {
  pending: 'In review',
  approved: 'Finalized',
  rejected: 'Ongoing',
  changes: 'Ongoing',
  ongoing: 'Ongoing',
};

export function boardSheetTabs(
  board: WorkSprint,
  summary: WorkSprintSummary,
  items: WorkItem[],
  periods: WorkPeriodRecord[],
): {title: string; rows: Row[]}[] {
  const prefix = campaignTabPrefix(board.name);
  const dept = (id: string) => board.members.find((m) => m.id === id)?.team ?? '';

  const leaderboard: Row[] = [
    [`${board.name} · ${summary.from} to ${summary.to}`],
    ['Rank', 'Name', 'Department', 'Points', 'Approved logs', 'Waiting', 'Active days', 'Streak', 'Level', 'All-time points', 'Qualifies'],
    ...summary.standings.map((s) => [
      s.rank,
      s.member.name,
      s.member.team ?? '',
      s.points,
      s.approvedCount,
      s.pendingCount,
      s.activeDays,
      s.streak,
      s.level.current.name,
      s.allTimePoints,
      s.qualifies ? 'Yes' : 'No',
    ]),
  ];
  if (summary.teams.length) {
    leaderboard.push([], ['Department', 'Points', 'People']);
    for (const t of summary.teams) leaderboard.push([t.team, t.points, t.members]);
  }

  const logs: Row[] = [
    ['Day', 'Person', 'Department', 'Task / type', 'Title', 'Quantity', 'Status', 'Points', 'Reviewed by', 'Review note', 'Note', 'Proof', 'Logged at'],
    ...[...items]
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
      .map((i) => [
        i.date,
        i.memberName,
        dept(i.memberId),
        i.workTypeLabel,
        i.title,
        i.quantity,
        STATUS[i.status],
        i.status === 'approved' ? i.points : 0,
        i.reviewerName ?? '',
        i.reviewNote ?? '',
        i.note ?? '',
        (i.evidence ?? []).map((e) => e.url).join(' '),
        i.createdAt,
      ]),
  ];

  const months: Row[] = [
    ['Period', 'From', 'To', 'Rank', 'Name', 'Department', 'Points', 'Approved logs', 'Active days', 'Qualifies', 'All-time points'],
  ];
  for (const p of periods) {
    for (const r of p.results) {
      months.push([p.key, p.from, p.to, r.rank, r.name, r.team ?? '', r.points, r.approvedCount, r.activeDays, r.qualifies ? 'Yes' : 'No', r.allTimePoints]);
    }
  }
  if (months.length === 1) months.push(['No closed periods yet: totals are saved here when each week or month closes.']);

  return [
    {title: `${prefix} · Leaderboard`, rows: leaderboard},
    {title: `${prefix} · Logs`, rows: logs},
    {title: `${prefix} · Months`, rows: months},
  ];
}
