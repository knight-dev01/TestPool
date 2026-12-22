/**
 * "Since your last visit": what went well for a tester since they last opened
 * the campaign (logs approved, finds fixed, a badge, a rank or tier up, a streak
 * milestone), worked out by comparing what they saw last time with now.
 * Only approved work counts, so nothing here rewards sending more logs.
 */
import {BADGE_DEFINITIONS} from './calculate.ts';
import type {TestLog, TesterStanding} from '../types/testpool.ts';

export interface CelebrationSnapshot {
  v: 1;
  approved: string[];
  fixed: string[];
  badges: string[];
  rank: number;
  tier: string;
  streak: number;
  xp: number;
}

export type CelebrationKind = 'approved' | 'fixed' | 'badge' | 'rank' | 'tier' | 'streak';

export interface Celebration {
  kind: CelebrationKind;
  title: string;
  detail?: string;
  /** Big moments get confetti. */
  big: boolean;
}

export const STREAK_MILESTONES = [3, 5, 7, 10, 14, 21, 30, 45, 60, 90];

const isApproved = (l: TestLog) => (l.reviewStatus ?? 'approved') === 'approved';
/** A failed log the tester found whose fix is "Corrected and finalised". */
export const isFixedFind = (l: TestLog) => l.testResult === 'Fail' && l.fixStatus === 'closed';

export function snapshotOf(standing: TesterStanding, myLogs: TestLog[]): CelebrationSnapshot {
  return {
    v: 1,
    approved: myLogs.filter(isApproved).map((l) => l.id),
    fixed: myLogs.filter(isFixedFind).map((l) => l.id),
    badges: [...standing.badges],
    rank: standing.rank,
    tier: standing.levelInfo.current.name,
    streak: standing.streak,
    xp: standing.totalXp,
  };
}

const ids = (logs: TestLog[]) => {
  const shown = logs.slice(0, 3).map((l) => l.testCaseId);
  return logs.length > 3 ? `${shown.join(', ')} and ${logs.length - 3} more` : shown.join(', ');
};

export function celebrationsSince(prev: CelebrationSnapshot | null, now: CelebrationSnapshot, myLogs: TestLog[]): Celebration[] {
  if (!prev || prev.v !== 1) return [];
  const byId = new Map(myLogs.map((l) => [l.id, l]));
  const out: Celebration[] = [];

  const before = new Set(prev.fixed);
  const fixed = now.fixed.filter((id) => !before.has(id)).map((id) => byId.get(id)!).filter(Boolean);
  if (fixed.length) {
    out.push({
      kind: 'fixed',
      title: fixed.length === 1 ? `The issue you found was fixed: ${fixed[0].testCaseId}` : `${fixed.length} issues you found were fixed`,
      detail: fixed.length === 1 ? fixed[0].testTitle || undefined : ids(fixed),
      big: true,
    });
  }

  const wasApproved = new Set(prev.approved);
  const approved = now.approved.filter((id) => !wasApproved.has(id)).map((id) => byId.get(id)!).filter(Boolean);
  const gained = now.xp - prev.xp;
  if (approved.length) {
    out.push({
      kind: 'approved',
      title: `${approved.length === 1 ? `${approved[0].testCaseId} was` : `${approved.length} logs were`} approved${gained > 0 ? `: +${gained} pts` : ''}`,
      detail: approved.length > 1 ? ids(approved) : undefined,
      big: false,
    });
  }

  const hadBadge = new Set(prev.badges);
  for (const b of BADGE_DEFINITIONS) {
    if (now.badges.includes(b.id) && !hadBadge.has(b.id)) out.push({kind: 'badge', title: `New badge: ${b.name}`, detail: b.description, big: true});
  }

  if (now.tier !== prev.tier && now.xp > prev.xp) out.push({kind: 'tier', title: `You reached the ${now.tier} tier`, big: true});

  if (prev.rank > 0 && now.rank > 0 && now.rank < prev.rank) {
    out.push({
      kind: 'rank',
      title: now.rank === 1 ? 'You’re #1 on the leaderboard' : `You moved up to #${now.rank}`,
      detail: `from #${prev.rank}`,
      big: now.rank <= 3,
    });
  }

  const milestone = [...STREAK_MILESTONES].reverse().find((m) => now.streak >= m && prev.streak < m);
  if (milestone) out.push({kind: 'streak', title: `${milestone}-day streak!`, detail: 'Keep logging every day to keep it going.', big: true});

  return out;
}

const KEY = (campaignId: string, testerId: string) => `tp.celebrate.${campaignId}.${testerId}`;

export function readSnapshot(campaignId: string, testerId: string): CelebrationSnapshot | null {
  try {
    const raw = localStorage.getItem(KEY(campaignId, testerId));
    return raw ? (JSON.parse(raw) as CelebrationSnapshot) : null;
  } catch {
    return null;
  }
}

export function saveSnapshot(campaignId: string, testerId: string, s: CelebrationSnapshot): void {
  try {
    localStorage.setItem(KEY(campaignId, testerId), JSON.stringify(s));
  } catch {
    /* storage full or blocked: celebrations just repeat-free next time */
  }
}
