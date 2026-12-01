import { describe, expect, it } from 'vitest';
import { parseSlug } from '../github';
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
