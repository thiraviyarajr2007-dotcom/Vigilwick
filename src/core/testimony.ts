import type { Quote, RepoSnapshot } from './types';
import { latestCommitRecord } from './metrics';

export function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function repoUrl(s: RepoSnapshot): string {
  return `https://github.com/${s.repo.owner}/${s.repo.name}`;
}

export function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}\u2026`;
}

function oldestOpen(s: RepoSnapshot) {
  return [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
}

function loudestOpen(s: RepoSnapshot) {
  return [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => b.comments - a.comments || a.number - b.number)[0];
}

/**
 * Selection only. Every string here comes from the snapshot; nothing is composed,
 * paraphrased or generated. That is property P4.
 */
export function testimonyFor(s: RepoSnapshot): Quote[] {
  const out: Quote[] = [];
  const usedIssues = new Set<number>();
  const usedShas = new Set<string>();
  const url = repoUrl(s);

  const oldest = oldestOpen(s);
  if (oldest) {
    usedIssues.add(oldest.number);
    out.push({
      kind: 'oldest-open-issue',
      text: normalize(oldest.title),
      at: oldest.createdAt,
      author: oldest.author,
      url: oldest.url,
    });
  }

  const last = latestCommitRecord(s);
  if (last) {
    usedShas.add(last.sha);
    out.push({
      kind: 'last-commit',
      text: normalize(last.message),
      at: last.at,
      author: last.author,
      url: `${url}/commit/${last.sha}`,
    });
  }

  const top = [...s.contributors].sort(
    (a, b) => b.commits - a.commits || a.login.localeCompare(b.login),
  )[0];
  if (top) {
    const finalCommit = s.commits.find((c) => c.author === top.login && !usedShas.has(c.sha));
    if (finalCommit) {
      usedShas.add(finalCommit.sha);
      out.push({
        kind: 'final-commit-of-top-contributor',
        text: normalize(finalCommit.message),
        at: finalCommit.at,
        author: top.login,
        url: `${url}/commit/${finalCommit.sha}`,
      });
    }
  }

  const loudest = loudestOpen(s);
  if (loudest && !usedIssues.has(loudest.number)) {
    usedIssues.add(loudest.number);
    out.push({
      kind: 'most-discussed-open-issue',
      text: normalize(loudest.title),
      at: loudest.createdAt,
      author: loudest.author,
      url: loudest.url,
    });
  }

  const release = s.releases[0];
  if (release) {
    const firstLine = normalize(release.body.split('\n')[0] ?? '');
    if (firstLine.length > 0) {
      out.push({
        kind: 'last-release-note',
        text: firstLine,
        at: release.publishedAt,
        author: `release ${release.tag}`,
        url: `${url}/releases/tag/${release.tag}`,
      });
    }
  }

  return out.filter((q) => q.text.length > 0);
}

export const QUOTE_LABEL: Record<Quote['kind'], string> = {
  'oldest-open-issue': 'the oldest open issue',
  'last-commit': 'the last commit',
  'final-commit-of-top-contributor': 'the last word of its most prolific contributor',
  'most-discussed-open-issue': 'the most discussed open issue',
  'last-release-note': 'the last release note',
};
