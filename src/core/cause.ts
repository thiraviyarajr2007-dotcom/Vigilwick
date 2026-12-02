import type { Cause, Metrics } from './types';

export interface CauseVerdict {
  cause: Cause;
  evidence: string;
}

export function causeFor(m: Metrics): CauseVerdict {
  if (m.archived) {
    return {
      cause: 'archived',
      evidence: 'the repository is archived by its owner and accepts no further commits',
    };
  }

  if (m.medianOpenIssueAgeDays >= 180 && m.inactiveTopContributors >= 1) {
    return {
      cause: 'maintainer-exhaustion',
      evidence: `observed signal suggests possible maintainer exhaustion: open issues are ${m.medianOpenIssueAgeDays} days old at the median, and ${m.inactiveTopContributors} of the top five contributors have no recorded commit in 365 days or more`,
    };
  }

  if (m.staleOpenPrs >= 3 && m.daysSinceRelease !== null && m.daysSinceRelease >= 365) {
    return {
      cause: 'stalled-release',
      evidence: `${m.staleOpenPrs} pull requests have waited more than 180 days, and the last release was ${m.daysSinceRelease} days ago`,
    };
  }

  if (m.daysSincePush >= 365) {
    return {
      cause: 'silent-abandonment',
      evidence: `no repository push in ${m.daysSincePush} days, with ${m.openIssues} sampled issues still open`,
    };
  }

  return { cause: 'unknown', evidence: 'the record does not support a cause' };
}

export const CAUSE_LABEL: Record<Cause, string> = {
  archived: 'archived by its owner',
  'maintainer-exhaustion': 'maintainer exhaustion',
  'stalled-release': 'stalled release',
  'silent-abandonment': 'silent abandonment',
  unknown: 'undetermined',
};
