import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  IDLE_MS,
  LINE_MS,
  MAX_TICK_MS,
  OUT_AFTER_MS,
  SEVERITY,
  computeReading,
  initialVigil,
  normalize,
  reduce,
  revivalKit,
  verdictFor,
  vitalityFor,
} from '../index';
import type { Metrics, RepoSnapshot, Verdict, VigilState } from '../index';
import { commit, iso, issue, makeSnapshot, pull } from './helpers';

const RUNS = 150;

const dayArb = fc.integer({ min: 0, max: 1600 });
const loginArb = fc.stringMatching(/^[a-z]{1,8}$/);

const issueArb = fc
  .record({
    number: fc.integer({ min: 1, max: 9999 }),
    title: fc.string({ maxLength: 40 }),
    state: fc.constantFrom<'open' | 'closed'>('open', 'closed'),
    days: dayArb,
    comments: fc.integer({ min: 0, max: 200 }),
    author: loginArb,
  })
  .map((r) =>
    issue(r.number, iso(r.days), {
      title: r.title,
      state: r.state,
      closedAt: r.state === 'closed' ? iso(r.days) : null,
      comments: r.comments,
      author: r.author,
    }),
  );

const commitArb = fc
  .record({
    sha: fc.stringMatching(/^[0-9a-f]{7}$/),
    message: fc.string({ maxLength: 60 }),
    author: loginArb,
    days: dayArb,
  })
  .map((r) => commit(r.sha, iso(r.days), { message: r.message, author: r.author }));

const pullArb = fc
  .record({
    number: fc.integer({ min: 1, max: 9999 }),
    state: fc.constantFrom<'open' | 'closed'>('open', 'closed'),
    days: dayArb,
    author: loginArb,
    title: fc.string({ maxLength: 30 }),
  })
  .map((r) => pull(r.number, iso(r.days), { state: r.state, author: r.author, title: r.title }));

const releaseArb = fc
  .record({
    tag: fc.stringMatching(/^v[0-9]{1,2}\.[0-9]{1,2}$/),
    body: fc.string({ maxLength: 80 }),
    days: dayArb,
  })
  .map((r) => ({ tag: r.tag, publishedAt: iso(r.days), body: r.body }));

const contributorArb = fc
  .record({ login: loginArb, commits: fc.integer({ min: 1, max: 5000 }), days: fc.option(dayArb, { nil: null }) })
  .map((r) => ({
    login: r.login,
    commits: r.commits,
    lastCommitAt: r.days === null ? null : iso(r.days),
  }));

const snapshotArb: fc.Arbitrary<RepoSnapshot> = fc
  .record({
    archived: fc.boolean(),
    pushDays: dayArb,
    commits: fc.array(commitArb, { maxLength: 12 }),
    contributors: fc.array(contributorArb, { maxLength: 8 }),
    issues: fc.array(issueArb, { maxLength: 15 }),
    pulls: fc.array(pullArb, { maxLength: 10 }),
    releases: fc.array(releaseArb, { maxLength: 4 }),
  })
  .map((r) =>
    makeSnapshot({
      archived: r.archived,
      pushedAt: iso(r.pushDays),
      commits: r.commits,
      contributors: r.contributors,
      issues: r.issues,
      pulls: r.pulls,
      releases: r.releases,
    }),
  );

function metricsWith(daysSincePush: number): Metrics {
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
  };
}

describe('P1 totality', () => {
  it('reads any well-formed snapshot without throwing', () => {
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        const r = computeReading(snap);
        expect(Number.isInteger(r.vitality)).toBe(true);
        expect(r.vitality).toBeGreaterThanOrEqual(0);
        expect(r.vitality).toBeLessThanOrEqual(100);
        expect(r.evidence.length).toBeGreaterThan(0);
        expect(r.plan.length).toBe(3);
        expect(r.testimony.length).toBeLessThanOrEqual(5);
        for (const q of r.testimony) expect(q.text.length).toBeGreaterThan(0);
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P2 vitality monotonicity', () => {
  it('never rewards a longer silence', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1500 }), fc.integer({ min: 0, max: 1500 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(vitalityFor(metricsWith(hi))).toBeLessThanOrEqual(vitalityFor(metricsWith(lo)));
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P3 determinism', () => {
  it('returns the same reading for the same snapshot', () => {
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        expect(computeReading(snap)).toEqual(computeReading(snap));
        const r = computeReading(snap);
        expect(revivalKit(snap, r)).toEqual(revivalKit(snap, r));
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P4 quote integrity', () => {
  it('quotes only strings that exist in the record', () => {
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        const sources = new Set<string>([
          ...snap.issues.map((i) => normalize(i.title)),
          ...snap.commits.map((c) => normalize(c.message)),
          ...snap.releases.map((x) => normalize(x.body.split('\n')[0] ?? '')),
        ]);
        for (const q of computeReading(snap).testimony) {
          expect(sources.has(q.text)).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P5 provenance completeness', () => {
  it('gives every quote and every plan step a source', () => {
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        const r = computeReading(snap);
        for (const q of r.testimony) {
          expect(q.url.startsWith('https://github.com/')).toBe(true);
          expect(q.at.length).toBeGreaterThanOrEqual(10);
          expect(q.author.length).toBeGreaterThan(0);
        }
        for (const step of r.plan) expect(step.basis.length).toBeGreaterThan(0);
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P6 verdict severity monotonicity', () => {
  it('never softens as silence grows', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1500 }), fc.integer({ min: 0, max: 1500 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const sevLo = SEVERITY[verdictFor(metricsWith(lo))];
        const sevHi = SEVERITY[verdictFor(metricsWith(hi))];
        expect(sevHi).toBeGreaterThanOrEqual(sevLo);
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P7 terminal immunity', () => {
  it('archived is always buried, and nothing else can be', () => {
    fc.assert(
      fc.property(dayArb, (days) => {
        const archived = { ...metricsWith(days), archived: true };
        expect(verdictFor(archived)).toBe('buried');
        const r = computeReading(makeSnapshot({ archived: true, pushedAt: iso(days) }));
        expect(r.verdict).toBe('buried');
        expect(r.cause).toBe('archived');
        expect(computeReading(makeSnapshot({ archived: false, pushedAt: iso(days) })).verdict).not.toBe(
          'buried',
        );
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P8 boundary exactness', () => {
  it('switches verdict on the exact day, never before', () => {
    const table: Array<[number, Verdict]> = [
      [179, 'alive'],
      [180, 'dormant'],
      [364, 'dormant'],
      [365, 'dying'],
      [729, 'dying'],
      [730, 'dead'],
    ];
    for (const [days, verdict] of table) {
      expect(verdictFor(metricsWith(days))).toBe(verdict);
      expect(computeReading(makeSnapshot({ pushedAt: iso(days) })).verdict).toBe(verdict);
    }
  });
});

describe('P9 vigil log monotonicity', () => {
  const eventArb = fc.record({
    kind: fc.constantFrom('tick', 'lost', 'returned', 'relight', 'release'),
    gap: fc.integer({ min: 0, max: 30_000 }),
    delta: fc.integer({ min: -1000, max: 4000 }),
  });

  it('never loses a delivered line, a lit millisecond or an interruption', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 25 }), fc.integer({ min: 0, max: 8 }), (events, lineCount) => {
        let state: VigilState = initialVigil();
        let at = 0;
        let lastDelivered = 0;
        let lastLitMs = 0;
        let lastInterruptions = 0;

        for (const e of events) {
          at += e.gap;
          const next =
            e.kind === 'tick'
              ? reduce(state, { type: 'TICK', at, deltaMs: e.delta }, lineCount)
              : e.kind === 'lost'
                ? reduce(state, { type: 'ATTENTION_LOST', at, reason: 'idle' }, lineCount)
                : e.kind === 'returned'
                  ? reduce(state, { type: 'ATTENTION_RETURNED', at }, lineCount)
                  : e.kind === 'relight'
                    ? reduce(state, { type: 'RELIGHT', at }, lineCount)
                    : reduce(state, { type: 'RELEASE', at }, lineCount);

          expect(next.delivered).toBeGreaterThanOrEqual(lastDelivered);
          expect(next.totalLitMs).toBeGreaterThanOrEqual(lastLitMs);
          expect(next.interruptions.length).toBeGreaterThanOrEqual(lastInterruptions);
          expect(next.delivered).toBeLessThanOrEqual(lineCount);
          if (state.released) expect(next.released).toBe(true);

          lastDelivered = next.delivered;
          lastLitMs = next.totalLitMs;
          lastInterruptions = next.interruptions.length;
          state = next;
        }
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P10 cause evidence', () => {
  it('always names a cause from the record, never a guess', () => {
    const causes = new Set(['archived', 'maintainer-exhaustion', 'stalled-release', 'silent-abandonment', 'unknown']);
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        const r = computeReading(snap);
        expect(causes.has(r.cause)).toBe(true);
        expect(r.evidence.length).toBeGreaterThan(10);
        if (snap.repo.archived) expect(r.cause).toBe('archived');
      }),
      { numRuns: RUNS },
    );
  });
});

describe('P11 kit integrity', () => {
  it('always ships exactly three files that are safe to commit', () => {
    fc.assert(
      fc.property(snapshotArb, (snap) => {
        const r = computeReading(snap);
        const kit = revivalKit(snap, r);
        expect(kit.map((f) => f.path)).toEqual([
          'TRIAGE.md',
          '.github/workflows/revive.yml',
          'MAINTENANCE.md',
        ]);
        expect(kit).toEqual(revivalKit(snap, r));

        const triage = kit[0]!.content;
        const open = [...snap.issues]
          .filter((i) => i.state === 'open')
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
        const listed = [...triage.matchAll(/^- \[ \] #(\d+)/gm)].map((m) => Number(m[1]));
        expect(listed).toEqual(open.slice(0, 20).map((i) => i.number));

        const wf = kit[1]!.content;
        expect(wf).not.toContain('secrets.');
        expect(wf).not.toContain('pull_request_target');
      }),
      { numRuns: Math.floor(RUNS / 2) },
    );
  });
});

describe('constants', () => {
  it('keep the ritual honest', () => {
    expect(LINE_MS).toBe(4500);
    expect(IDLE_MS).toBe(25_000);
    expect(OUT_AFTER_MS).toBe(60_000);
    expect(MAX_TICK_MS).toBe(1000);
  });
});
