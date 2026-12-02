import { describe, expect, it } from 'vitest';
import { metricsFor, latestCommitRecord } from '../metrics';
import { testimonyFor } from '../testimony';
import { verdictFor } from '../verdict';
import { commit, loadFixture, makeSnapshot } from './helpers';

describe('commit and push evidence', () => {
  it('keeps historical push and latest commit dates distinct', () => {
    const request = loadFixture('request__request.json');
    const metrics = metricsFor(request);
    expect(metrics.daysSincePush).toBe(831);
    expect(metrics.daysSinceLastCommit).toBeGreaterThan(2000);
    expect(metricsFor(loadFixture('angular__angular.json')).daysSinceLastCommit).toBe(0);
    const angular = loadFixture('angular__angular.json');
    expect(latestCommitRecord(angular)?.at).toBe('2026-11-23');
    expect(testimonyFor(angular).find((quote) => quote.kind === 'last-commit')?.at).toBe('2026-11-23');
  });

  it('marks empty, invalid and future commit timestamps unknown', () => {
    expect(metricsFor(makeSnapshot()).daysSinceLastCommit).toBeNull();
    expect(metricsFor(makeSnapshot({ commits: [commit('a', '2030-01-01'), commit('b', 'invalid')] })).daysSinceLastCommit).toBeNull();
  });

  it('preserves archived status independently of activity', () => {
    expect(verdictFor(metricsFor(makeSnapshot({ archived: true, pushedAt: '2026-11-23' })))).toBe('buried');
  });
});
