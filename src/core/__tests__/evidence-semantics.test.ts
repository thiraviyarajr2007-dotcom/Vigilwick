import { describe, expect, it } from 'vitest';
import { computeReading, planFor } from '../index';
import { vitalityBreakdown } from '../vitality';
import type { RepoSnapshot } from '../types';
import { reading } from '../../ui/screens/reading';
import { testimony } from '../../ui/screens/testimony';
import { analyzeRepository, assessCoverage } from '../intelligence';

function makeSparseSnap(over: Partial<RepoSnapshot> = {}): RepoSnapshot {
  return {
    schemaVersion: 1,
    capturedAt: '2026-12-02',
    repo: {
      owner: 'org',
      name: 'sparse-repo',
      archived: false,
      stars: 5,
      defaultBranch: 'main',
      createdAt: '2024-01-01',
      pushedAt: '2026-11-01',
    },
    commits: [],
    contributors: [{ login: 'alice', commits: 12, lastCommitAt: null }],
    issues: [
      {
        number: 1,
        title: 'Only one open issue',
        state: 'open',
        createdAt: '2026-10-01',
        closedAt: null,
        comments: 0,
        author: 'bob',
        url: 'https://github.com/org/sparse-repo/issues/1',
      },
    ],
    pulls: [],
    releases: [],
    collectionStatus: {
      commits: { complete: true, count: 0, status: 'ok' },
      contributors: { complete: true, count: 1, status: 'ok' },
      issues: { complete: true, count: 1, status: 'ok' },
      pulls: { complete: true, count: 0, status: 'ok' },
      releases: { complete: false, count: 0, status: 'failed' },
      readme: { complete: false, count: 0, status: 'failed' },
      rootFiles: { complete: false, count: 0, status: 'failed' },
    },
    ...over,
  };
}

describe('Evidence semantics & incomplete collection safeguards', () => {
  it('marks failed release history as unknown rather than fabricating a release', () => {
    const snap = makeSparseSnap();
    const r = computeReading(snap);
    const intel = analyzeRepository(r);
    const screen = reading({ slug: 'org/sparse-repo', reading: r, intelligence: intel, source: 'github' });
    const html = screen.body.toString();
    expect(html).toContain('Partial GitHub sample');
    expect(html).toContain('provisional heuristic');
    expect(html).toContain('release history unavailable');
    expect(html).toContain('unknown');
    expect(html).not.toContain('up to 100 commits');
  });

  it('discloses sparse testimony when fewer than five authentic fragments exist', () => {
    const snap = makeSparseSnap();
    const r = computeReading(snap);
    expect(r.testimony.length).toBeLessThan(5);
    const intel = analyzeRepository(r);
    const screen = testimony({
      opened: { slug: 'org/sparse-repo', reading: r, intelligence: intel, source: 'github' },
      fragments: 0,
      rerender: () => {},
    });
    const html = screen.body.toString();
    expect(html).toContain(`only ${r.testimony.length} of 5 possible verbatim fragments exist in the captured record`);
  });

  it('notes missing commit history when contributor lastCommitAt is null', () => {
    const snap = makeSparseSnap();
    const r = computeReading(snap);
    const intel = analyzeRepository(r);
    expect(intel.unknowns.some((u) => u.includes('commit history'))).toBe(true);
    expect(r.metrics.inactiveTopContributors).toBe(0);
    expect(r.metrics.unknownTopContributors).toBe(1);
    const people = vitalityBreakdown(r.metrics).find((f) => f.key === 'people');
    expect(people?.penalty).toBe(0);
    expect(people?.detail).toContain('1 unknown');
  });

  it('does not fabricate a release age when releases are empty', () => {
    const snap = makeSparseSnap({
      collectionStatus: {
        commits: { complete: true, count: 0, status: 'ok' },
        contributors: { complete: true, count: 1, status: 'ok' },
        issues: { complete: true, count: 1, status: 'ok' },
        pulls: { complete: true, count: 0, status: 'ok' },
        releases: { complete: true, count: 0, status: 'ok' },
        readme: { complete: true, count: 1, status: 'ok' },
        rootFiles: { complete: true, count: 1, status: 'ok' },
      },
    });
    const r = computeReading(snap);
    expect(r.metrics.daysSinceRelease).toBeNull();
    const releaseFactor = vitalityBreakdown(r.metrics).find((f) => f.key === 'release');
    expect(releaseFactor?.penalty).toBe(0);
    expect(releaseFactor?.detail).toBe('no release recorded');
  });

  it('distinguishes confirmed empty collections from failed endpoints in assessCoverage and vitalityBreakdown', () => {
    const healthyEmpty = makeSparseSnap({
      commits: [{ sha: '1234567', message: 'init', author: 'alice', at: '2026-11-30' }],
      contributors: [{ login: 'alice', commits: 1, lastCommitAt: '2026-11-30' }],
      issues: [],
      pulls: [],
      releases: [],
      readmeExcerpt: '# Clean repo',
      rootFiles: ['README.md'],
      collectionStatus: {
        commits: { complete: true, count: 1, status: 'ok' },
        contributors: { complete: true, count: 1, status: 'ok' },
        issues: { complete: true, count: 0, status: 'ok' },
        pulls: { complete: true, count: 0, status: 'ok' },
        releases: { complete: true, count: 0, status: 'ok' },
        readme: { complete: true, count: 1, status: 'ok' },
        rootFiles: { complete: true, count: 1, status: 'ok' },
      },
    });
    const covOk = assessCoverage(healthyEmpty);
    expect(covOk.level).toBe('sufficient');
    expect(covOk.missingSignals).toHaveLength(0);
    expect(covOk.availableSignals).toContain('0 issues (confirmed empty)');

    const failedSnap = makeSparseSnap();
    const covFail = assessCoverage(failedSnap);
    expect(covFail.missingSignals.some((s) => s.includes('release tags (endpoint failed)'))).toBe(true);
    const rFail = computeReading(failedSnap);
    const releaseFail = vitalityBreakdown(rFail.metrics, failedSnap.collectionStatus).find((f) => f.key === 'release');
    expect(releaseFail?.unavailable).toBe(true);
    expect(releaseFail?.detail).toBe('unavailable (endpoint failed)');
  });

  it('does not recommend maintainer handoff or archiving on an active repository', () => {
    const activeSnap = makeSparseSnap({
      repo: {
        owner: 'org',
        name: 'active-repo',
        archived: false,
        stars: 50,
        defaultBranch: 'main',
        createdAt: '2024-01-01',
        pushedAt: '2026-12-01',
      },
      commits: [{ sha: '1234567', message: 'chore: update', author: 'alice', at: '2026-12-01' }],
      contributors: [{ login: 'alice', commits: 10, lastCommitAt: '2026-12-01' }],
      issues: [],
      pulls: [],
      releases: [{ tag: 'v1.2.0', publishedAt: '2026-11-15', body: 'Release 1.2.0' }],
    });
    const r = computeReading(activeSnap);
    const steps = planFor(activeSnap, r.metrics);
    expect(steps).toHaveLength(3);
    const joined = steps.map((s) => s.step).join(' ');
    expect(joined).not.toContain('maintainer handoff');
    expect(joined).not.toContain('archive the repository');
    expect(joined).not.toContain('before the window');
    expect(joined).not.toContain('last green commit');
  });
});
