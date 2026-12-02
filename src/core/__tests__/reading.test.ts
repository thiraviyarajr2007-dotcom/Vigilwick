import { describe, expect, it } from 'vitest';
import {
  computeReading,
  daysBetween,
  median,
  metricsFor,
  normalize,
  planFor,
  revivalKit,
  toDay,
  verdictFor,
  vitalityFor,
} from '../index';
import type { Metrics, RepoSnapshot } from '../types';
import { iso, issue, loadFixture, makeSnapshot, pull } from './helpers';

const FIXTURES = [
  'github__hub.json',
  'facebook__react.json',
  'request__request.json',
  'moment__moment.json',
  'angular__angular.json',
  'gulpjs__gulp.json',
] as const;

const EXPECTED: Record<
  (typeof FIXTURES)[number],
  { verdict: string; cause: string; vitality: number; push: number; median: number }
> = {
  'github__hub.json': {
    verdict: 'dead',
    cause: 'maintainer-exhaustion',
    vitality: 8,
    push: 1025,
    median: 1164,
  },
  'facebook__react.json': {
    verdict: 'alive',
    cause: 'unknown',
    vitality: 100,
    push: 0,
    median: 2,
  },
  'request__request.json': {
    verdict: 'dead',
    cause: 'maintainer-exhaustion',
    vitality: 25,
    push: 831,
    median: 1101,
  },
  'moment__moment.json': {
    verdict: 'alive',
    cause: 'unknown',
    vitality: 92,
    push: 46,
    median: 55,
  },
  'angular__angular.json': {
    verdict: 'alive',
    cause: 'unknown',
    vitality: 100,
    push: 0,
    median: 4,
  },
  'gulpjs__gulp.json': {
    verdict: 'dormant',
    cause: 'maintainer-exhaustion',
    vitality: 50,
    push: 287,
    median: 882,
  },
};

function metricsAt(daysSincePush: number, over: Partial<Metrics> = {}): Metrics {
  return {
    daysSincePush,
    commits90d: 0,
    contributorsActive: 0,
    contributorsTotal: 0,
    inactiveTopContributors: 0,
    openIssues: 0,
    medianOpenIssueAgeDays: 0,
    staleOpenPrs: 0,
    daysSinceRelease: daysSincePush,
    archived: false,
    ...over,
  };
}

describe('real captured fixtures', () => {
  for (const file of FIXTURES) {
    it(`reads ${file} as recorded`, () => {
      const r = computeReading(loadFixture(file));
      const e = EXPECTED[file];
      expect(r.verdict).toBe(e.verdict);
      expect(r.cause).toBe(e.cause);
      expect(r.vitality).toBe(e.vitality);
      expect(r.metrics.daysSincePush).toBe(e.push);
      expect(r.metrics.medianOpenIssueAgeDays).toBe(e.median);
      expect(r.plan).toHaveLength(3);
      expect(r.evidence.length).toBeGreaterThan(0);
    });
  }

  it('quotes only real text from the snapshot', () => {
    for (const file of FIXTURES) {
      const snap = loadFixture(file);
      const r = computeReading(snap);
      const sources = new Set<string>([
        ...snap.issues.map((i) => normalize(i.title)),
        ...snap.commits.map((c) => normalize(c.message)),
        ...snap.releases.map((x) => normalize(x.body.split('\n')[0] ?? '')),
        ...snap.releases.map((x) => normalize(x.body)),
      ]);
      for (const q of r.testimony) {
        expect(sources.has(q.text), `${file}: ${q.kind} -> ${q.text}`).toBe(true);
        expect(q.url.startsWith('https://github.com/')).toBe(true);
        expect(q.at.length).toBeGreaterThanOrEqual(10);
        expect(q.author.length).toBeGreaterThan(0);
      }
    }
  });

  it('never repeats the same issue or commit inside one testimony', () => {
    for (const file of FIXTURES) {
      const r = computeReading(loadFixture(file));
      const urls = r.testimony.map((q) => q.url);
      expect(new Set(urls).size).toBe(urls.length);
    }
  });

  it('reports a cause with numeric evidence for the dead repos', () => {
    const hub = computeReading(loadFixture('github__hub.json'));
    expect(hub.evidence).toContain('1164');
    expect(hub.evidence).toContain('1 of the top five');
    const request = computeReading(loadFixture('request__request.json'));
    expect(request.evidence).toContain('1101');
  });
});

describe('dates', () => {
  it('reads a date or a timestamp', () => {
    expect(toDay('2026-11-23')).toBe(toDay('2026-11-23T18:44:01Z'));
    expect(daysBetween('2026-11-23', '2026-11-24')).toBe(1);
  });

  it('clamps negative spans to zero', () => {
    expect(daysBetween('2026-11-24', '2026-11-23')).toBe(0);
  });

  it('survives a malformed string without throwing', () => {
    expect(Number.isFinite(toDay('not-a-date'))).toBe(true);
  });
});

describe('verdict boundaries', () => {
  const cases: Array<[number, string]> = [
    [0, 'alive'],
    [179, 'alive'],
    [180, 'dormant'],
    [364, 'dormant'],
    [365, 'dying'],
    [729, 'dying'],
    [730, 'dead'],
    [2000, 'dead'],
  ];

  for (const [days, verdict] of cases) {
    it(`${days} days is ${verdict}`, () => {
      expect(verdictFor(metricsAt(days))).toBe(verdict);
    });
  }

  it('buried overrides every other verdict', () => {
    expect(verdictFor(metricsAt(0, { archived: true }))).toBe('buried');
    expect(verdictFor(metricsAt(5000, { archived: true }))).toBe('buried');
  });

  it('agrees with metricsFor on the boundary snapshots', () => {
    for (const [days, verdict] of cases) {
      const snap = makeSnapshot({ pushedAt: iso(days) });
      expect(verdictFor(metricsFor(snap))).toBe(verdict);
    }
  });
});

describe('vitality', () => {
  it('is an integer from 0 to 100', () => {
    for (let d = 0; d <= 1500; d += 37) {
      const v = vitalityFor(metricsAt(d));
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });

  it('never rises as silence grows', () => {
    let previous = 101;
    for (let d = 0; d <= 1500; d += 5) {
      const v = vitalityFor(metricsAt(d));
      expect(v).toBeLessThanOrEqual(previous);
      previous = v;
    }
  });

  it('gives a fresh repository 100', () => {
    expect(vitalityFor(metricsAt(0))).toBe(100);
  });
});

describe('median', () => {
  it('handles empty, odd and even samples', () => {
    expect(median([])).toBe(0);
    expect(median([9])).toBe(9);
    expect(median([1, 2, 3])).toBe(2);
    expect(median([10, 2, 8, 4])).toBe(6);
  });
});

describe('plan', () => {
  it('always returns exactly three steps with a basis', () => {
    const bare = computeReading(makeSnapshot());
    expect(bare.plan).toHaveLength(3);
    for (const step of bare.plan) {
      expect(step.step.length).toBeGreaterThan(0);
      expect(step.basis.length).toBeGreaterThan(0);
    }
    for (const file of FIXTURES) {
      const r = computeReading(loadFixture(file));
      expect(r.plan).toHaveLength(3);
    }
  });

  it('starts from the oldest open issue', () => {
    const snap = makeSnapshot({
      issues: [issue(7, iso(30)), issue(3, iso(900)), issue(9, iso(400))],
    });
    const plan = planFor(snap, metricsFor(snap));
    expect(plan[0]?.step).toContain('#3');
  });

  it('names a stale pull request count', () => {
    const snap = makeSnapshot({
      pulls: [pull(1, iso(400)), pull(2, iso(300)), pull(3, iso(200))],
    });
    const plan = planFor(snap, metricsFor(snap));
    expect(plan.some((p) => p.step.includes('3 pull requests'))).toBe(true);
  });
});

describe('revival kit', () => {
  const snaps: RepoSnapshot[] = FIXTURES.map(loadFixture);

  it('is exactly three files, always in the same order', () => {
    for (const snap of snaps) {
      const kit = revivalKit(snap, computeReading(snap));
      expect(kit.map((f) => f.path)).toEqual([
        'TRIAGE.md',
        '.github/workflows/revive.yml',
        'MAINTENANCE.md',
      ]);
    }
  });

  it('is deterministic', () => {
    for (const snap of snaps) {
      const r = computeReading(snap);
      expect(revivalKit(snap, r)).toEqual(revivalKit(snap, r));
    }
  });

  it('triages only open issues, oldest first, at most twenty', () => {
    const openIssues = [...snaps[3]!.issues]
      .filter((i) => i.state === 'open')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
    const kit = revivalKit(snaps[3]!, computeReading(snaps[3]!));
    const triage = kit[0]!.content;
    const listed = [...triage.matchAll(/^- \[ \] #(\d+)/gm)].map((m) => Number(m[1]));
    expect(listed.length).toBe(Math.min(20, openIssues.length));
    expect(listed).toEqual(openIssues.slice(0, 20).map((i) => i.number));
  });

  it('never lists a closed issue', () => {
    const snap = makeSnapshot({
      issues: [issue(1, iso(900), { state: 'closed' }), issue(2, iso(800))],
    });
    const triage = revivalKit(snap, computeReading(snap))[0]!.content;
    expect(triage).toContain('#2');
    expect(triage).not.toContain('#1 ');
  });

  it('ships a workflow with no secrets and no third-party action beyond checkout and setup-node', () => {
    for (const snap of snaps) {
      const wf = revivalKit(snap, computeReading(snap))[1]!.content;
      expect(wf).not.toContain('secrets.');
      expect(wf).not.toContain('pull_request_target');
      const uses = [...wf.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
      expect(uses).toEqual(['actions/checkout@v4', 'actions/setup-node@v4']);
    }
  });

  it('records the verdict, the cause, the evidence and the capture date', () => {
    for (const snap of snaps) {
      const r = computeReading(snap);
      const note = revivalKit(snap, r)[2]!.content;
      expect(note).toContain(r.verdict);
      expect(note).toContain(r.cause);
      expect(note).toContain(String(r.vitality));
      expect(note).toContain(snap.capturedAt);
      expect(note).toContain('not a claim that the project is healthy');
    }
  });
});
