import type { Metrics } from './types';

export function clamp01(n: number): number {
  return Math.min(100, Math.max(0, n));
}

export interface VitalityFactor {
  key: 'push' | 'issues' | 'pulls' | 'release' | 'people';
  label: string;
  penalty: number;
  maxPenalty: number;
  detail: string;
}

export function vitalityBreakdown(m: Metrics): VitalityFactor[] {
  return [
    {
      key: 'push',
      label: 'Repository push recency',
      penalty: Math.min(40, Math.floor(m.daysSincePush / 18)),
      maxPenalty: 40,
      detail: `${m.daysSincePush}d since last push`,
    },
    {
      key: 'issues',
      label: 'Issue responsiveness',
      penalty: Math.min(20, Math.floor(m.medianOpenIssueAgeDays / 30)),
      maxPenalty: 20,
      detail: `median open issue age ${m.medianOpenIssueAgeDays}d`,
    },
    {
      key: 'pulls',
      label: 'Pull request maintenance',
      penalty: Math.min(15, m.staleOpenPrs * 3),
      maxPenalty: 15,
      detail: `${m.staleOpenPrs} open PRs > 180d`,
    },
    {
      key: 'release',
      label: 'Release cadence',
      penalty: Math.min(15, Math.floor(m.daysSinceRelease / 90)),
      maxPenalty: 15,
      detail: `${m.daysSinceRelease}d since last release`,
    },
    {
      key: 'people',
      label: 'Contributor continuity',
      penalty: Math.min(10, m.inactiveTopContributors * 2),
      maxPenalty: 10,
      detail: `${m.inactiveTopContributors} of top 5 silent ≥ 365d`,
    },
  ];
}

/**
 * Integer-only, and every term is non-decreasing in its own staleness metric,
 * so vitality is non-increasing in staleness. That is property P2.
 */
export function vitalityFor(m: Metrics): number {
  const totalPenalty = vitalityBreakdown(m).reduce((sum, f) => sum + f.penalty, 0);
  return clamp01(100 - totalPenalty);
}
