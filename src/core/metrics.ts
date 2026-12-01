import { daysBetween } from './dates';
import type { ContributorRecord, Metrics, RepoSnapshot } from './types';

const DAY = 365;

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length % 2 === 1) return s[mid] ?? 0;
  return Math.floor(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}

function topContributors(contributors: readonly ContributorRecord[]): ContributorRecord[] {
  return [...contributors]
    .sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login))
    .slice(0, 5);
}

export function metricsFor(s: RepoSnapshot): Metrics {
  const cap = s.capturedAt;
  const daysSincePush = daysBetween(s.repo.pushedAt, cap);
  const commits90d = s.commits.filter((c) => daysBetween(c.at, cap) < 90).length;

  const contributorsActive = s.contributors.filter(
    (c) => c.lastCommitAt !== null && daysBetween(c.lastCommitAt, cap) < DAY,
  ).length;

  const inactiveTopContributors = topContributors(s.contributors).filter(
    (c) => c.lastCommitAt === null || daysBetween(c.lastCommitAt, cap) >= DAY,
  ).length;

  const open = s.issues.filter((i) => i.state === 'open');

  const staleOpenPrs = s.pulls.filter(
    (p) => p.state === 'open' && daysBetween(p.createdAt, cap) > 180,
  ).length;

  const lastRelease = s.releases[0];
  const daysSinceRelease = lastRelease ? daysBetween(lastRelease.publishedAt, cap) : daysSincePush;

  return {
    daysSincePush,
    commits90d,
    contributorsActive,
    contributorsTotal: s.contributors.length,
    inactiveTopContributors,
    openIssues: open.length,
    medianOpenIssueAgeDays: median(open.map((i) => daysBetween(i.createdAt, cap))),
    staleOpenPrs,
    daysSinceRelease,
    archived: s.repo.archived,
  };
}
