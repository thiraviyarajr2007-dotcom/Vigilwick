import type { Metrics, RepoSnapshot } from './types';

export function clamp01(n: number): number {
  return Math.min(100, Math.max(0, n));
}

export interface VitalityFactor {
  key: 'push' | 'issues' | 'pulls' | 'release' | 'people';
  label: string;
  penalty: number;
  maxPenalty: number;
  detail: string;
  unavailable?: boolean;
}

export function vitalityBreakdown(
  m: Metrics,
  collectionStatus?: RepoSnapshot['collectionStatus'],
): VitalityFactor[] {
  const issuesFailed = collectionStatus?.issues?.status === 'failed';
  const pullsFailed = collectionStatus?.pulls?.status === 'failed';
  const releasesFailed = collectionStatus?.releases?.status === 'failed';
  const contributorsFailed = collectionStatus?.contributors?.status === 'failed';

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
      penalty: issuesFailed ? 0 : Math.min(20, Math.floor(m.medianOpenIssueAgeDays / 30)),
      maxPenalty: 20,
      detail: issuesFailed ? 'unavailable (endpoint failed)' : `sampled median open issue age ${m.medianOpenIssueAgeDays}d`,
      unavailable: issuesFailed,
    },
    {
      key: 'pulls',
      label: 'Pull request maintenance',
      penalty: pullsFailed ? 0 : Math.min(15, m.staleOpenPrs * 3),
      maxPenalty: 15,
      detail: pullsFailed ? 'unavailable (endpoint failed)' : `${m.staleOpenPrs} sampled open PRs > 180d`,
      unavailable: pullsFailed,
    },
    {
      key: 'release',
      label: 'Release cadence',
      penalty: releasesFailed || m.daysSinceRelease === null ? 0 : Math.min(15, Math.floor(m.daysSinceRelease / 90)),
      maxPenalty: 15,
      detail: releasesFailed
        ? 'unavailable (endpoint failed)'
        : m.daysSinceRelease === null
          ? 'no release recorded'
          : `${m.daysSinceRelease}d since last release`,
      unavailable: releasesFailed,
    },
    {
      key: 'people',
      label: 'Contributor continuity',
      penalty: contributorsFailed ? 0 : Math.min(10, m.inactiveTopContributors * 2),
      maxPenalty: 10,
      detail: contributorsFailed
        ? 'unavailable (endpoint failed)'
        : m.unknownTopContributors && m.unknownTopContributors > 0
          ? `${m.inactiveTopContributors} of top 5 confirmed silent ≥ 365d (${m.unknownTopContributors} unknown)`
          : `${m.inactiveTopContributors} of top 5 silent ≥ 365d`,
      unavailable: contributorsFailed,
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
