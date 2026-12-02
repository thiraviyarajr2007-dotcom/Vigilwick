import type {
  CommitRecord,
  ContributorRecord,
  IssueRecord,
  PullRecord,
  ReleaseRecord,
  RepoSnapshot,
} from '../core/types';

const API = 'https://api.github.com';
const TIMEOUT_MS = 8_000;

export class NotFoundError extends Error {
  constructor() {
    super('no public repository answers to that name');
    this.name = 'NotFoundError';
  }
}

export class RateLimitError extends Error {
  constructor() {
    super('the public GitHub allowance for this hour is spent');
    this.name = 'RateLimitError';
  }
}

export class NetworkError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'NetworkError';
  }
}

interface RawRepo {
  archived: boolean;
  stargazers_count: number;
  default_branch: string;
  created_at: string;
  pushed_at: string;
  owner: { login: string };
  name: string;
}

interface RawCommit {
  sha: string;
  commit: { message: string; author: { date: string } | null };
  author: { login: string } | null;
}

interface RawContributor {
  login: string;
  contributions: number;
}

interface RawIssue {
  number: number;
  title: string;
  state: 'open' | 'closed';
  created_at: string;
  closed_at: string | null;
  comments: number;
  user: { login: string } | null;
  html_url: string;
  pull_request?: unknown;
}

interface RawPull {
  number: number;
  title: string;
  state: 'open' | 'closed';
  created_at: string;
  user: { login: string } | null;
  html_url: string;
}

interface RawRelease {
  tag_name: string;
  published_at: string | null;
  body: string | null;
}

async function get<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}${path}`, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 403 || res.status === 429) {
      if (res.headers.get('x-ratelimit-remaining') === '0') throw new RateLimitError();
      throw new NetworkError('github refused the request');
    }
    if (res.status === 404) throw new NotFoundError();
    if (!res.ok) throw new NetworkError(`github answered ${res.status}`);
    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof RateLimitError || error instanceof NetworkError) {
      throw error;
    }
    throw new NetworkError('github did not answer within eight seconds');
  } finally {
    clearTimeout(timer);
  }
}

export interface ParsedSlug {
  owner: string;
  name: string;
}

export function parseSlug(raw: string): ParsedSlug | null {
  let value = raw.trim();
  value = value.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
  value = value.split(/[?#]/)[0] ?? '';
  value = value.replace(/\/+$/, '');
  const parts = value.split('/').filter((p) => p.length > 0);
  if (parts.length < 2) return null;
  const owner = parts[0] ?? '';
  const name = (parts[1] ?? '').replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) return null;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name)) return null;
  return { owner, name };
}

function day(iso: string | null | undefined): string {
  return typeof iso === 'string' ? iso.slice(0, 10) : '';
}

export function today(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ReadingSource {
  snapshot: RepoSnapshot;
  source: 'github' | 'held';
}

/**
 * Tries the server-side /api/github proxy first (when running with server/index.mjs),
 * and falls back to direct public GitHub REST requests when deployed statically.
 * Never silently replaces a failed live request with unrelated example data.
 */
export async function fetchSnapshot(owner: string, name: string): Promise<ReadingSource> {
  if (typeof window !== 'undefined') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const proxyRes = await fetch(`/api/github?slug=${encodeURIComponent(`${owner}/${name}`)}`, {
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      const isJson = proxyRes.headers.get('content-type')?.includes('application/json') ?? false;
      if (proxyRes.ok && isJson) {
        const data = (await proxyRes.json()) as { snapshot: RepoSnapshot; source: 'github' };
        if (data?.snapshot?.repo?.owner && data.snapshot.repo.name) return data;
      } else if (isJson) {
        const body = (await proxyRes.json().catch(() => null)) as { error?: string } | null;
        // A platform HTML 404 is not proof that GitHub could not find the repository.
        if (proxyRes.status === 404 && body?.error === 'Repository not found') throw new NotFoundError();
        if (proxyRes.status === 429 && body?.error?.toLowerCase().includes('github')) throw new RateLimitError();
        if (proxyRes.status === 401) {
          throw new NetworkError('GitHub connection expired. Connect again or sign out to continue as a guest.');
        }
        if (proxyRes.status === 403) {
          throw new NetworkError('GitHub refused this request. Try again later.');
        }
      }
    } catch (err) {
      if (err instanceof NotFoundError || err instanceof RateLimitError || err instanceof NetworkError) throw err;
      // Proxy unavailable (e.g. static Vite preview); fall through to direct GitHub REST API
    }
  }

  const base = `/repos/${owner}/${name}`;
  const [repo, commits, contributors, issues, pulls, releases] = await Promise.all([
    get<RawRepo>(base),
    get<RawCommit[]>(`${base}/commits?per_page=100`),
    get<RawContributor[]>(`${base}/contributors?per_page=100`),
    get<RawIssue[]>(`${base}/issues?state=all&per_page=100&sort=created&direction=desc`),
    get<RawPull[]>(`${base}/pulls?state=all&per_page=100&sort=created&direction=desc`),
    get<RawRelease[]>(`${base}/releases?per_page=5`),
  ]);

    const seen = new Map<string, string>();
    const commitRecords: CommitRecord[] = commits.map((c) => {
      const at = day(c.commit.author?.date);
      const author = c.author?.login ?? 'anonymous';
      const previous = seen.get(author);
      if (previous === undefined || at > previous) seen.set(author, at);
      return {
        sha: c.sha,
        message: c.commit.message.split('\n')[0] ?? '',
        author,
        at,
      };
    });

    const contributorRecords: ContributorRecord[] = contributors.map((c) => ({
      login: c.login,
      commits: c.contributions,
      lastCommitAt: seen.get(c.login) ?? null,
    }));

    const issueRecords: IssueRecord[] = issues
      .filter((i) => i.pull_request === undefined)
      .map((i) => ({
        number: i.number,
        title: i.title,
        state: i.state,
        createdAt: day(i.created_at),
        closedAt: i.closed_at === null ? null : day(i.closed_at),
        comments: i.comments,
        author: i.user?.login ?? 'anonymous',
        url: i.html_url,
      }));

    const pullRecords: PullRecord[] = pulls.map((p) => ({
      number: p.number,
      title: p.title,
      state: p.state,
      createdAt: day(p.created_at),
      author: p.user?.login ?? 'anonymous',
      url: p.html_url,
    }));

    const releaseRecords: ReleaseRecord[] = releases.map((r) => ({
      tag: r.tag_name,
      publishedAt: day(r.published_at),
      body: r.body ?? '',
    }));

    const snapshot: RepoSnapshot = {
      schemaVersion: 1,
      capturedAt: today(),
      repo: {
        owner: repo.owner.login,
        name: repo.name,
        archived: repo.archived,
        stars: repo.stargazers_count,
        defaultBranch: repo.default_branch,
        createdAt: day(repo.created_at),
        pushedAt: day(repo.pushed_at),
      },
      commits: commitRecords,
      contributors: contributorRecords,
      issues: issueRecords,
      pulls: pullRecords,
      releases: releaseRecords,
    };
    return { snapshot, source: 'github' };
}
