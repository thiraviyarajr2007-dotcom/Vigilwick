# Design — vigil-core

## 1. Shape

A static Vite app with one immutable store, a pure scoring core, and screens that render from state. No backend. GitHub is read through a thin adapter, and six committed fixtures make the network optional.

```
main.ts -> ui/app.ts -> ui/screens/*  ->  core/*        (pure)
                    \-> ui/components/*
                    \-> io/*  (injected at boot)   ->  fetch | localStorage
```

`core/` receives `today` and event timestamps as arguments. It never reads a clock. That single decision is what turns P1–P11 from wishes into tests.

## 2. Data model

```ts
export type Verdict = 'alive' | 'dormant' | 'dying' | 'dead' | 'buried';
export type Cause =
  | 'archived' | 'maintainer-exhaustion' | 'stalled-release'
  | 'silent-abandonment' | 'unknown';

export type QuoteKind =
  | 'oldest-open-issue' | 'last-commit' | 'final-commit-of-top-contributor'
  | 'most-discussed-open-issue' | 'last-release-note';

export interface CommitRecord { sha: string; message: string; author: string; at: string }
export interface IssueRecord {
  number: number; title: string; state: 'open' | 'closed';
  createdAt: string; closedAt: string | null;
  comments: number; author: string; url: string;
}
export interface PullRecord { number: number; title: string; state: 'open' | 'closed'; createdAt: string; author: string; url: string }
export interface ReleaseRecord { tag: string; publishedAt: string; body: string }

export interface RepoSnapshot {
  schemaVersion: 1;
  capturedAt: string;                 // ISO date
  repo: {
    owner: string; name: string; archived: boolean;
    stars: number; defaultBranch: string;
    createdAt: string; pushedAt: string;
  };
  commits: CommitRecord[];            // newest first, max 100
  contributors: { login: string; commits: number; lastCommitAt: string }[]; // max 100
  issues: IssueRecord[];              // max 100, open+closed
  pulls: PullRecord[];                // max 100
  releases: ReleaseRecord[];          // newest first, max 30
}

export interface Metrics {
  daysSincePush: number;
  commits90d: number;
  contributorsActive: number;         // top contributors with a commit in the last 365d
  contributorsTotal: number;
  inactiveTopContributors: number;    // of the top 5, how many silent for 365d+
  openIssues: number;
  medianOpenIssueAgeDays: number;
  staleOpenPrs: number;               // open, older than 180d
  daysSinceRelease: number;           // daysSincePush when there are no releases
  archived: boolean;
}

export interface Quote { kind: QuoteKind; text: string; at: string; author: string; url: string }

export interface Reading {
  snapshot: RepoSnapshot;
  metrics: Metrics;
  verdict: Verdict;
  cause: Cause;
  evidence: string;
  vitality: number;
  testimony: Quote[];
  revivalPlan: { step: string; basis: string }[];
}
```

## 3. Calendar arithmetic

```ts
// ISO date strings only. Never Date.parse on partial strings.
export function toDay(s: string): number {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}
export function daysBetween(from: string, to: string): number {
  return Math.max(0, toDay(to) - toDay(from));   // future dates clamp to 0
}
```

`Date.UTC` is used only to convert a civil date to an integer day count; no timezone or DST can enter, and the result is identical in every locale.

## 4. Metrics

- `daysSincePush = daysBetween(repo.pushedAt, capturedAt)`
- `commits90d` — commits with `daysBetween(commit.at, capturedAt) < 90`
- `contributorsActive` — contributors whose `lastCommitAt` is within 365 days
- `inactiveTopContributors` — over the top five by commit count, those silent for 365 days or more
- `openIssues` — `issues.filter(i => i.state === 'open').length`
- `medianOpenIssueAgeDays` — median of `daysBetween(createdAt, capturedAt)` over open issues, `0` when empty
- `staleOpenPrs` — open pulls with `daysBetween(createdAt, capturedAt) > 180`
- `daysSinceRelease` — `daysBetween(lastRelease.publishedAt, capturedAt)`, or `daysSincePush` when there are no releases
- `archived` — `repo.archived`

## 5. Verdict

```ts
const VERDICT_DAYS = { dormant: 180, dying: 365, dead: 730 } as const;

export function verdictFor(m: Metrics): Verdict {
  if (m.archived) return 'buried';
  if (m.daysSincePush >= VERDICT_DAYS.dead) return 'dead';
  if (m.daysSincePush >= VERDICT_DAYS.dying) return 'dying';
  if (m.daysSincePush >= VERDICT_DAYS.dormant) return 'dormant';
  return 'alive';
}
```

Severity order for P6: `alive 0 < dormant 1 < dying 2 < dead 3 < buried 4`.

## 6. Cause of death

First match wins. Each branch returns its own evidence string.

```ts
export function causeFor(m: Metrics): { cause: Cause; evidence: string } {
  if (m.archived)
    return { cause: 'archived', evidence: 'the repository is archived and accepts no further commits' };

  if (m.medianOpenIssueAgeDays >= 180 && m.inactiveTopContributors >= 1)
    return { cause: 'maintainer-exhaustion',
      evidence: `open issues are ${m.medianOpenIssueAgeDays} days old at the median and ${m.inactiveTopContributors} of the top five contributors have been silent for 365 days or more` };

  if (m.staleOpenPrs >= 3 && m.daysSinceRelease >= 365)
    return { cause: 'stalled-release',
      evidence: `${m.staleOpenPrs} pull requests have waited more than 180 days and the last release was ${m.daysSinceRelease} days ago` };

  if (m.daysSincePush >= 365)
    return { cause: 'silent-abandonment',
      evidence: `no commit in ${m.daysSincePush} days while ${m.openIssues} issues remain open` };

  return { cause: 'unknown', evidence: 'the data does not support a cause' };
}
```

## 7. Vitality

Integer arithmetic only; `Math.floor` on every term so no float reaches the score.

```ts
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function vitalityFor(m: Metrics): number {
  const push    = Math.min(40, Math.floor(m.daysSincePush / 18));            // 720d -> 40
  const issues  = Math.min(20, Math.floor(m.medianOpenIssueAgeDays / 30));   // 600d -> 20
  const pulls   = Math.min(15, m.staleOpenPrs * 3);                          // 5 PRs -> 15
  const release = Math.min(15, Math.floor(m.daysSinceRelease / 90));         // 1350d -> 15
  const people  = Math.min(10, m.inactiveTopContributors * 2);               // 5 gone -> 10
  return clamp(100 - (push + issues + pulls + release + people), 0, 100);
}
```

Every term is non-decreasing in its input, so vitality is non-increasing in staleness — that is P2, and it is why the formula is written as penalties rather than a weighted sum of "health".

## 8. Testimony

Selection only. The function never builds a string that is not in the snapshot.

```ts
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const repoUrl = (s: RepoSnapshot) => `https://github.com/${s.repo.owner}/${s.repo.name}`;

export function testimonyFor(s: RepoSnapshot): Quote[] {
  const out: Quote[] = [];
  const open = s.issues.filter(i => i.state === 'open');

  const oldest = [...open].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
  if (oldest) out.push({ kind: 'oldest-open-issue', text: normalize(oldest.title),
    at: oldest.createdAt, author: oldest.author, url: oldest.url });

  const last = s.commits[0];
  if (last) out.push({ kind: 'last-commit', text: normalize(last.message),
    at: last.at, author: last.author, url: `${repoUrl(s)}/commit/${last.sha}` });

  const top = [...s.contributors].sort((a, b) => b.commits - a.commits || a.login.localeCompare(b.login))[0];
  const topFinal = top ? s.commits.find(c => c.author === top.login) : undefined;
  if (top && topFinal) out.push({ kind: 'final-commit-of-top-contributor', text: normalize(topFinal.message),
    at: topFinal.at, author: top.login, url: `${repoUrl(s)}/commit/${topFinal.sha}` });

  const loudest = [...open].sort((a, b) => b.comments - a.comments || a.number - b.number)[0];
  if (loudest) out.push({ kind: 'most-discussed-open-issue', text: normalize(loudest.title),
    at: loudest.createdAt, author: loudest.author, url: loudest.url });

  const rel = s.releases[0];
  if (rel && normalize(rel.body).length > 0) out.push({ kind: 'last-release-note',
    text: normalize(rel.body.split('\n')[0] ?? ''), at: rel.publishedAt, author: 'release ' + rel.tag,
    url: `${repoUrl(s)}/releases/tag/${rel.tag}` });

  return out.filter(q => q.text.length > 0);
}
```

Ordering is fully deterministic: every sort has an explicit tie-break, so P3 holds across engines.

A note on the fifth quote: only the first non-empty line of the release body is used, and it is used verbatim. If a release note begins with a heading, that heading is the quote. Truncating with an ellipsis would violate R3.3, so long lines are handled by CSS, not by string surgery.

## 9. Revival plan

Rule table, first three matches by priority:

| Priority | Step | Basis |
|---|---|---|
| 1 | Answer or close the oldest unresolved issue (`#N`, opened `DATE`) | `medianOpenIssueAgeDays` |
| 2 | Ask `LOGIN` for a maintainer handoff — their last commit was `DATE` | `inactiveTopContributors` |
| 3 | Triage the `N` pull requests older than 180 days | `staleOpenPrs` |
| 4 | Cut a release from the last green commit | `daysSinceRelease` |
| 5 | Write a maintenance note in the README so the next visitor knows the project is dormant | `daysSincePush` |

Step 5 is always available as a fallback so the certificate is never empty. When the cause is `unknown`, the heading reads `what the record suggests`, not `the revival plan`.

## 9b. The revival kit

The certificate says what happened. The kit is the act that follows it: three files the visitor can drop into a fork and commit. This is what makes the app a resurrection rather than a post-mortem — the output is a first commit, not a diagnosis.

```ts
export interface KitFile { path: string; content: string }

export function revivalKit(s: RepoSnapshot, r: Reading): KitFile[] {
  const triaged = [...s.issues.filter(i => i.state === 'open')]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)
    .slice(0, 20);

  const triage = [
    `# Triage — ${s.repo.owner}/${s.repo.name}`,
    '',
    `Read on ${s.capturedAt} by Vigilwick. ${r.metrics.openIssues} issues were open; `
      + `the ${triaged.length} oldest are listed oldest-first.`,
    '',
    ...triaged.map(i =>
      `- [ ] #${i.number} ${i.title} — opened ${i.createdAt} · ${i.comments} comments · ${i.url}`),
    ...
  ].join('\n');

  const workflow = [
    'name: revive',
    'on:',
    '  pull_request:',
    '  push:',
    `    branches: [${s.repo.defaultBranch}]`,
    'jobs:',
    '  check:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - uses: actions/setup-node@v4',
    '        with:',
    '          node-version: 22',
    '      - run: npm ci',
    '      - run: npm test',
  ].join('\n');

  const maintenance = [
    `# Maintenance status`,
    '',
    `- Verdict: ${r.verdict}`,
    `- Cause: ${r.cause}`,
    `- Evidence: ${r.evidence}`,
    `- Record captured: ${s.capturedAt}`,
    '',
    'This file records the project as it was found, not a claim that it is healthy.',
  ].join('\n');

  return [
    { path: 'TRIAGE.md', content: triage },
    { path: '.github/workflows/revive.yml', content: workflow },
    { path: 'MAINTENANCE.md', content: maintenance },
  ];
}
```

Rules:

- **Deterministic.** No clock, no randomness, explicit tie-breaks. The same reading yields byte-identical files (R7.6, P11).
- **Nothing invented.** A triage line exists only for an issue in the snapshot, with its real number, title and URL.
- **Nothing claimed.** `MAINTENANCE.md` states what was measured and nothing more.
- **No secrets, no network, no writes.** The kit is a download. There is no token in the app and no branch created on the visitor's behalf — which is also why the product can be honest about being free of permissions.

Delivery: the three files are packed into a single store-only `.zip` (no compression, ~60 lines with a CRC32 table) so the feature costs no dependency. If the writer proves fiddly, `fflate` (≈8 KB) is the accepted fallback and the reason is written into the spec.

## 10. The vigil

A pure reducer over injected events.

```ts
export type Evidence = 'idle' | 'lit' | 'guttering' | 'out';

export type VigilEvent =
  | { type: 'START'; at: number }
  | { type: 'ATTENTION_LOST'; at: number; reason: 'hidden' | 'idle' | 'blur' }
  | { type: 'ATTENTION_RETURNED'; at: number }
  | { type: 'TICK'; at: number; deltaMs: number }
  | { type: 'RELIGHT'; at: number }
  | { type: 'RELEASE'; at: number }
  | { type: 'COMPLETE'; at: number };

export interface VigilState {
  evidence: Evidence;
  delivered: number;      // 0..5
  lineProgressMs: number; // 0..LINE_MS
  released: boolean;
  litAt: number | null;
  totalLitMs: number;
  interruptions: { at: number; reason: string }[];
  completedAt: number | null;
}

export const LINE_MS = 4500;         // five lines -> 22.5 s of lit attention
export const IDLE_MS = 25_000;
export const OUT_AFTER_MS = 60_000;
```

Rules:

- `TICK` advances `lineProgressMs` by `deltaMs` **only** when `evidence === 'lit'`; at `LINE_MS` it increments `delivered`, resets the progress and appends nothing.
- `deltaMs` is clamped to `0..1000` per event so a backgrounded tab cannot fast-forward the reading.
- `ATTENTION_LOST` moves `lit -> guttering`, records `{ at, reason }`. Repeated losses while already guttering do not append duplicates within the same outage.
- `guttering` for more than `OUT_AFTER_MS` moves to `out`; `TICK` alone may perform this transition.
- `RELIGHT` is only accepted after the UI has held for 800 ms; `out -> lit`, progress preserved. The hold duration is enforced in the UI and asserted in the reducer by requiring a `RELIGHT` event.
- `RELEASE` sets `released` and stops gating; the certificate renders `unwatched`.
- Every lit tick adds to `totalLitMs`. Nothing in this reducer ever reduces `delivered`.

The UI drives it from three sources: `visibilitychange`, a 25 s idle debounce over `pointermove` / `keydown` / `scroll`, and `blur`. The tick timer is a 250 ms interval that is cleared on unmount.

## 11. UI

| Screen | Route | Responsibility |
|---|---|---|
| Threshold | `#/` | input, six suggestions, source note |
| Reading | `#/read/:owner/:repo` | verdict block, metrics ledger, vitality matches |
| Testimony | `#/read/:owner/:repo/testimony` | flame, one line at a time, provenance, five ticks |
| Vigil | overlay on Testimony | guttering, paused line, hold-to-relight |
| Certificate | `#/read/:owner/:repo/certificate` | the printed card, export |
| Archive | `#/archive` | past readings, counters, empty state |

Components: `flame.ts` (three modifier classes plus a visually-hidden live region), `metrics-table.ts` (real `<table>`), `provenance.ts` (mono row with an outbound link validated as `https://github.com/`).

## 12. Correctness strategy

`src/core/*.property.test.ts` with fast-check:

```ts
import fc from 'fast-check';
import { compute } from './index';

const arbs = fc.record({
  daysSincePush: fc.integer({ min: 0, max: 4000 }),
  medianOpenIssueAgeDays: fc.integer({ min: 0, max: 4000 }),
  staleOpenPrs: fc.integer({ min: 0, max: 40 }),
  daysSinceRelease: fc.integer({ min: 0, max: 4000 }),
  inactiveTopContributors: fc.integer({ min: 0, max: 5 }),
  archived: fc.boolean(),
});

it('P1/P2 vitality is bounded and non-increasing in staleness', () => {
  fc.assert(fc.property(arbs, a => {
    const base = computeFromMetrics(a);
    expect(base.vitality).toBeGreaterThanOrEqual(0);
    expect(base.vitality).toBeLessThanOrEqual(100);
    expect(Number.isInteger(base.vitality)).toBe(true);
    const older = computeFromMetrics({ ...a, daysSincePush: a.daysSincePush + 1 });
    expect(older.vitality).toBeLessThanOrEqual(base.vitality);
  }));
});

it('P4 every quote exists in the snapshot', () => {
  fc.assert(fc.property(snapshotArb, s => {
    for (const q of testimonyFor(s)) {
      const pool = [...s.issues.map(i => ({ text: i.title, url: i.url })),
                    ...s.commits.map(c => ({ text: c.message, url: `${repoUrl(s)}/commit/${c.sha}` })), ...];
      expect(pool.some(p => norm(p.text) === norm(q.text) && p.url === q.url)).toBe(true);
    }
  }));
});
```

P9 is tested by replaying random event sequences through the reducer and asserting `delivered` is monotone and `interruptions.length` never shrinks.

## 13. Edge cases

- Exactly 179/180, 364/365, 729/730 days — one day either side of each threshold.
- Leap day: `2028-02-29` must survive `toDay` without drift.
- A `pushedAt` in the future relative to `capturedAt` — clamps to 0 days, verdict `alive`.
- Zero commits, zero issues, zero contributors — reading still completes; testimony shortens; P1 still holds.
- One issue, closed — testimony omits the two issue lines rather than repeating the commit.
- Release body empty or whitespace — the release quote is dropped, not rendered blank.
- 500 issues / 500 commits — metrics computed on the trimmed 100, and the UI says `based on the most recent 100`.
- `localStorage` disabled — archive screen shows the in-memory session only.
- Tab hidden mid-line — resume at the same line, never replay.

## 14. Performance and deployment

Snapshots are ≤ 300 KB each, parsed once and cached in memory. `compute()` is `O(n log n)` on ≤ 100 issues and runs in well under a millisecond. Fixtures load lazily per repository rather than all at boot.

Build is a static `dist/` with a relative base so it can live under a subpath. Deploy target: any static host; no environment variables, no server.

## 15. What is deliberately not built

No chat, no generation, no authentication, no server-side storage. The absence of generation is the product's argument — and it is easier to defend to a judge than any feature we could have added.
