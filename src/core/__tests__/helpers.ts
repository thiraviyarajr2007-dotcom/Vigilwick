import type { RepoSnapshot } from '../types';

const CAPTURED = '2026-11-23';

export function iso(daysAgo: number): string {
  const base = Date.UTC(2026, 10, 23);
  const d = new Date(base - daysAgo * 86_400_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface SnapOpts {
  capturedAt?: string;
  pushedAt?: string;
  archived?: boolean;
  commits?: RepoSnapshot['commits'];
  contributors?: RepoSnapshot['contributors'];
  issues?: RepoSnapshot['issues'];
  pulls?: RepoSnapshot['pulls'];
  releases?: RepoSnapshot['releases'];
}

export function makeSnapshot(o: SnapOpts = {}): RepoSnapshot {
  return {
    schemaVersion: 1,
    capturedAt: o.capturedAt ?? CAPTURED,
    repo: {
      owner: 'example',
      name: 'project',
      archived: o.archived ?? false,
      stars: 42,
      defaultBranch: 'main',
      createdAt: '2015-01-01',
      pushedAt: o.pushedAt ?? iso(10),
    },
    commits: o.commits ?? [],
    contributors: o.contributors ?? [],
    issues: o.issues ?? [],
    pulls: o.pulls ?? [],
    releases: o.releases ?? [],
  };
}

export function issue(
  number: number,
  createdAt: string,
  over: Partial<RepoSnapshot['issues'][number]> = {},
): RepoSnapshot['issues'][number] {
  return {
    number,
    title: `issue ${number}`,
    state: 'open',
    createdAt,
    closedAt: null,
    comments: 0,
    author: 'someone',
    url: `https://github.com/example/project/issues/${number}`,
    ...over,
  };
}

export function commit(
  sha: string,
  at: string,
  over: Partial<RepoSnapshot['commits'][number]> = {},
): RepoSnapshot['commits'][number] {
  return { sha, message: `commit ${sha}`, author: 'someone', at, ...over };
}

export function pull(
  number: number,
  createdAt: string,
  over: Partial<RepoSnapshot['pulls'][number]> = {},
): RepoSnapshot['pulls'][number] {
  return {
    number,
    title: `pull ${number}`,
    state: 'open',
    createdAt,
    author: 'someone',
    url: `https://github.com/example/project/pull/${number}`,
    ...over,
  };
}

const FIXTURE_MODULES = import.meta.glob('../../data/fixtures/*.json', {
  eager: true,
}) as Record<string, { default?: unknown } | unknown>;

/** Loads one of the real captured fixtures committed under public/fixtures. */
export function loadFixture(file: string): RepoSnapshot {
  const mod = FIXTURE_MODULES[`../../data/fixtures/${file}`];
  if (mod === undefined) throw new Error(`fixture not found: ${file}`);
  const value =
    typeof mod === 'object' && mod !== null && 'default' in mod
      ? (mod as { default: unknown }).default
      : mod;
  return value as RepoSnapshot;
}
