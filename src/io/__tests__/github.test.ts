import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSnapshot, NotFoundError, parseSlug, RateLimitError } from '../github';
import { vitalityBreakdown, vitalityFor } from '../../core/vitality';
import type { Metrics } from '../../core/types';

describe('parseSlug', () => {
  it('parses owner/name and full GitHub URLs', () => {
    expect(parseSlug('github/hub')).toEqual({ owner: 'github', name: 'hub' });
    expect(parseSlug('https://github.com/moment/moment/')).toEqual({ owner: 'moment', name: 'moment' });
    expect(parseSlug('https://github.com/request/request.git')).toEqual({ owner: 'request', name: 'request' });
    expect(parseSlug('https://github.com/gulpjs/gulp/tree/master')).toEqual({ owner: 'gulpjs', name: 'gulp' });
    expect(parseSlug('github.com/angular/angular.js?tab=readme')).toEqual({
      owner: 'angular',
      name: 'angular.js',
    });
  });

  it('rejects invalid repository coordinates', () => {
    expect(parseSlug('')).toBeNull();
    expect(parseSlug('just-one-part')).toBeNull();
    expect(parseSlug('https://github.com/')).toBeNull();
    expect(parseSlug('-badowner/repo')).toBeNull();
  });
});

describe('proxy response classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls through a platform HTML 404 to the public GitHub API', async () => {
    const calls: string[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/')) return new Response('<h1>404: NOT_FOUND</h1>', { status: 404, headers: { 'content-type': 'text/html' } });
      if (url.endsWith('/repos/owner/repo')) return Response.json({ owner: { login: 'owner' }, name: 'repo', archived: false, stargazers_count: 0, default_branch: 'main', created_at: '2020-01-01', pushed_at: '2026-01-01' });
      return Response.json([]);
    }));
    const result = await fetchSnapshot('owner', 'repo');
    expect(result.snapshot.repo.name).toBe('repo');
    expect(calls.some((url) => url.startsWith('https://api.github.com/'))).toBe(true);
  });

  it('preserves a structured backend GitHub 404 without another request', async () => {
    vi.stubGlobal('window', {});
    const fetcher = vi.fn(async () => Response.json({ error: 'Repository not found' }, { status: 404 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(fetchSnapshot('owner', 'missing')).rejects.toBeInstanceOf(NotFoundError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('preserves a structured GitHub rate limit', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'GitHub API rate limit exceeded' }, { status: 429 })));
    await expect(fetchSnapshot('owner', 'repo')).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('vitalityBreakdown', () => {
  it('sums factor penalties to 100 minus vitalityFor', () => {
    const sample: Metrics = {
      daysSincePush: 420,
      commits90d: 0,
      contributorsActive: 0,
      contributorsTotal: 12,
      inactiveTopContributors: 4,
      openIssues: 55,
      medianOpenIssueAgeDays: 310,
      staleOpenPrs: 3,
      daysSinceRelease: 500,
      archived: false,
    };
    const factors = vitalityBreakdown(sample);
    expect(factors).toHaveLength(5);
    const totalPenalty = factors.reduce((sum, f) => sum + f.penalty, 0);
    expect(100 - totalPenalty).toBe(vitalityFor(sample));
  });
});
