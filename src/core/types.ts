export type Verdict = 'alive' | 'dormant' | 'dying' | 'dead' | 'buried';

export type Cause =
  | 'archived'
  | 'maintainer-exhaustion'
  | 'stalled-release'
  | 'silent-abandonment'
  | 'unknown';

export type QuoteKind =
  | 'oldest-open-issue'
  | 'last-commit'
  | 'final-commit-of-top-contributor'
  | 'most-discussed-open-issue'
  | 'last-release-note';

export interface CommitRecord {
  sha: string;
  message: string;
  author: string;
  at: string;
}

export interface IssueRecord {
  number: number;
  title: string;
  state: 'open' | 'closed';
  createdAt: string;
  closedAt: string | null;
  comments: number;
  author: string;
  url: string;
}

export interface PullRecord {
  number: number;
  title: string;
  state: 'open' | 'closed';
  createdAt: string;
  author: string;
  url: string;
}

export interface ReleaseRecord {
  tag: string;
  publishedAt: string;
  body: string;
}

export interface ContributorRecord {
  login: string;
  commits: number;
  lastCommitAt: string | null;
}

export interface RepoSnapshot {
  schemaVersion: 1;
  capturedAt: string;
  repo: {
    owner: string;
    name: string;
    archived: boolean;
    stars: number;
    defaultBranch: string;
    createdAt: string;
    pushedAt: string;
    description?: string;
    license?: string | null;
    topics?: string[];
  };
  commits: CommitRecord[];
  contributors: ContributorRecord[];
  issues: IssueRecord[];
  pulls: PullRecord[];
  releases: ReleaseRecord[];
  /** Optional extended public evidence when available from GitHub API / proxy. */
  readmeExcerpt?: string;
  rootFiles?: string[];
  evidenceFreshness?: string;
  /** Collection diagnostics for live snapshots; absent in historical held fixtures. */
  collectionStatus?: Record<string, { complete: boolean; count: number; status: 'ok' | 'failed' | 'truncated' }>;
}

export interface Metrics {
  daysSincePush: number;
  /** Null when the captured commit window has no validated timestamp. */
  daysSinceLastCommit?: number | null;
  commits90d: number;
  contributorsActive: number;
  contributorsTotal: number;
  inactiveTopContributors: number;
  unknownTopContributors?: number;
  openIssues: number;
  medianOpenIssueAgeDays: number;
  staleOpenPrs: number;
  /** Null when no release is recorded in the captured snapshot. */
  daysSinceRelease: number | null;
  archived: boolean;
}

export interface Quote {
  kind: QuoteKind;
  text: string;
  at: string;
  author: string;
  url: string;
}

export interface PlanStep {
  step: string;
  basis: string;
}

export interface Reading {
  snapshot: RepoSnapshot;
  metrics: Metrics;
  verdict: Verdict;
  cause: Cause;
  evidence: string;
  vitality: number;
  testimony: Quote[];
  plan: PlanStep[];
}

export interface KitFile {
  path: string;
  content: string;
}
