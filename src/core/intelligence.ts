import { daysBetween } from './dates';
import { clip, normalize, repoUrl } from './testimony';
import type { IssueRecord, Metrics, PullRecord, Reading, RepoSnapshot } from './types';

export type EvidenceLevel = 'sufficient' | 'partial' | 'insufficient';
export type RevivalPosture =
  | 'revive'
  | 'stabilize'
  | 'preserve-or-migrate'
  | 'keep-as-is'
  | 'insufficient-evidence';

export interface EvidenceCoverage {
  percent: number;
  level: EvidenceLevel;
  availableSignals: string[];
  missingSignals: string[];
  limitations: string[];
}

export interface DeprecationSignal {
  deprecated: boolean;
  reason: string | null;
  successor: string | null;
  sourceUrl: string | null;
}

export interface IntelligentRecommendation {
  problem: string;
  evidence: string;
  action: string;
  referenceLabel: string | null;
  referenceUrl: string | null;
  files: string[];
  skills: string[];
  effort: string;
  benefit: string;
  acceptanceCriteria: string[];
  verificationSteps: string[];
  risks: string[];
}

export interface ContributionOpportunity {
  kind: 'issue' | 'pull-request' | 'documentation' | 'closed-to-contributions';
  title: string;
  reason: string;
  url: string | null;
  prerequisites: string[];
  nextSteps: string[];
}

export interface AnalysisProvenance {
  mode: 'ai' | 'heuristic';
  provider: string;
  model: string;
  snapshotId: string;
  analyzedAt: string;
  schemaVersion: string;
  cacheStatus: 'hit' | 'miss';
}

export interface RepositoryIntelligence {
  mode: 'ai' | 'heuristic';
  modelLabel: string | null;
  provenance?: AnalysisProvenance;
  posture: RevivalPosture;
  postureSummary: string;
  coverage: EvidenceCoverage;
  deprecation: DeprecationSignal;
  observedFacts: string[];
  inferredProblems: string[];
  unknowns: string[];
  recommendations: IntelligentRecommendation[];
  contributions: ContributionOpportunity[];
}

const DEPRECATION_RE =
  /\b(deprecated|no longer maintained|unmaintained|end[- ]of[- ]life|eol|archived|discontinued|replaced by|superseded by|in favor of|maintenance mode)\b/i;

const SUCCESSOR_RE =
  /(?:use|migrate to|moved to|replaced by|superseded by|try|switch to|see)\s+([a-z0-9_.-]+\/[a-z0-9_.-]+|https?:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+)/i;

/** Strip control characters and limit length when framing untrusted GitHub text. */
export function sanitizeUntrustedText(text: string, maxLen = 400): string {
  const cleaned = text.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return clip(cleaned, maxLen);
}

export function detectDeprecation(s: RepoSnapshot): DeprecationSignal {
  const baseUrl = repoUrl(s);
  if (s.repo.archived) {
    return {
      deprecated: true,
      reason: 'Repository is explicitly marked archived (read-only) by its owner on GitHub.',
      successor: findSuccessor(s.repo.description, s.readmeExcerpt),
      sourceUrl: baseUrl,
    };
  }

  const sources = [
    s.repo.description ?? '',
    s.readmeExcerpt ?? '',
    s.releases[0]?.body ?? '',
  ];

  for (const src of sources) {
    if (DEPRECATION_RE.test(src)) {
      return {
        deprecated: true,
        reason: `Maintainer notice detected in public metadata: "${sanitizeUntrustedText(src, 140)}"`,
        successor: findSuccessor(src, s.readmeExcerpt),
        sourceUrl: baseUrl,
      };
    }
  }

  return { deprecated: false, reason: null, successor: null, sourceUrl: null };
}

function findSuccessor(...texts: Array<string | undefined>): string | null {
  for (const t of texts) {
    if (!t) continue;
    const m = SUCCESSOR_RE.exec(t);
    if (m && m[1]) {
      return m[1].replace(/^https?:\/\/github\.com\//i, '').replace(/[.,;:!?)}\]]+$/, '');
    }
  }
  return null;
}

export function assessCoverage(s: RepoSnapshot): EvidenceCoverage {
  const available: string[] = [];
  const missing: string[] = [];
  const limitations: string[] = [];
  const status = s.collectionStatus;

  if (s.repo.createdAt && s.repo.pushedAt) available.push('repository metadata');

  const inspectCollection = (
    key: string,
    count: number,
    label: string,
    missingLabel: string,
  ): void => {
    const entry = status?.[key];
    if (entry) {
      if (entry.status === 'failed') {
        missing.push(`${missingLabel} (endpoint failed)`);
        limitations.push(`${label} endpoint failed; absence cannot be confirmed.`);
        return;
      }
      if (entry.status === 'truncated') {
        available.push(`${count} ${label} (truncated sample)`);
        limitations.push(`${label} truncated at ${count} captured items; older history is not inspected.`);
        return;
      }
      available.push(count === 0 ? `0 ${label} (confirmed empty)` : `${count} ${label}`);
      return;
    }
    if (count > 0) available.push(`${count} ${label}`);
    else missing.push(missingLabel);
  };

  inspectCollection('commits', s.commits.length, 'commits', 'commit history');
  inspectCollection('contributors', s.contributors.length, 'contributors', 'contributor statistics');
  inspectCollection('issues', s.issues.length, 'issues', 'issue history');
  inspectCollection('pulls', s.pulls.length, 'pull requests', 'pull request history');
  inspectCollection('releases', s.releases.length, 'releases', 'release tags');

  if (status?.readme?.status === 'failed') {
    missing.push('README documentation (endpoint failed)');
  } else if (s.readmeExcerpt && s.readmeExcerpt.trim().length > 0) {
    available.push('README excerpt');
  } else if (status?.readme?.status === 'ok') {
    available.push('no README present (confirmed)');
  } else {
    missing.push('README documentation');
  }

  if (status?.rootFiles?.status === 'failed') {
    missing.push('root file manifest (endpoint failed)');
  } else if (s.rootFiles && s.rootFiles.length > 0) {
    available.push('root file manifest');
  } else if (status?.rootFiles?.status === 'ok') {
    available.push('empty root file manifest (confirmed)');
  } else {
    missing.push('root file manifest');
  }

  const totalSlots = 8;
  const percent = Math.round((available.length / totalSlots) * 100);
  const level: EvidenceLevel =
    available.length >= 5 ? 'sufficient' : available.length >= 3 ? 'partial' : 'insufficient';

  if (!status && (s.commits.length >= 100 || s.issues.length >= 100 || s.pulls.length >= 100)) {
    const cap = s.commits.length >= 200 || s.issues.length >= 200 || s.pulls.length >= 200 ? 200 : 100;
    limitations.push(`Bounded to the latest ${cap} items per endpoint; older history is not inspected.`);
  }
  if (!s.readmeExcerpt && status?.readme?.status !== 'ok') {
    limitations.push('README content was not present in this snapshot; deprecation notices in prose may be unseen.');
  }
  if ((!s.rootFiles || s.rootFiles.length === 0) && status?.rootFiles?.status !== 'ok') {
    limitations.push('Root repository file list was not fetched; build/CI file paths cannot be verified.');
  }

  return { percent, level, availableSignals: available, missingSignals: missing, limitations };
}

function ecosystemFromFiles(files: readonly string[]): {
  ecosystem: string;
  skills: string[];
  verifiedBuildFiles: string[];
} {
  const lower = new Map(files.map((f) => [f.toLowerCase(), f]));
  const pick = (names: string[]): string[] =>
    names.map((n) => lower.get(n)).filter((v): v is string => v !== undefined);

  if (lower.has('package.json')) {
    return {
      ecosystem: 'Node.js / JavaScript',
      skills: ['TypeScript / JavaScript', 'npm / Node.js', 'CI/CD'],
      verifiedBuildFiles: pick(['package.json', 'package-lock.json', 'tsconfig.json', 'readme.md']),
    };
  }
  if (lower.has('pyproject.toml') || lower.has('setup.py') || lower.has('requirements.txt')) {
    return {
      ecosystem: 'Python',
      skills: ['Python', 'pytest / packaging', 'CI/CD'],
      verifiedBuildFiles: pick(['pyproject.toml', 'setup.py', 'requirements.txt', 'readme.md']),
    };
  }
  if (lower.has('cargo.toml')) {
    return {
      ecosystem: 'Rust',
      skills: ['Rust', 'Cargo', 'CI/CD'],
      verifiedBuildFiles: pick(['cargo.toml', 'cargo.lock', 'readme.md']),
    };
  }
  if (lower.has('go.mod')) {
    return {
      ecosystem: 'Go',
      skills: ['Go', 'go test', 'CI/CD'],
      verifiedBuildFiles: pick(['go.mod', 'go.sum', 'readme.md']),
    };
  }
  return {
    ecosystem: 'General / Unverified',
    skills: ['Git / GitHub', 'Documentation', 'Issue Triage'],
    verifiedBuildFiles: pick(['readme.md', 'contributing.md', 'license']),
  };
}

function classifyPosture(
  r: Reading,
  coverage: EvidenceCoverage,
  deprecation: DeprecationSignal,
): { posture: RevivalPosture; summary: string } {
  if (coverage.level === 'insufficient') {
    return {
      posture: 'insufficient-evidence',
      summary:
        'Public evidence in the captured window is too sparse to diagnose abandonment or justify a revival plan.',
    };
  }

  if (deprecation.deprecated) {
    return {
      posture: 'preserve-or-migrate',
      summary: deprecation.successor
        ? `Maintainers marked this project discontinued with a pointer toward ${deprecation.successor}. Preserve history and migrate dependents rather than reviving.`
        : 'Maintainers explicitly archived or deprecated this project. Respect that decision: preserve read-only history or fork only if a clear community need exists.',
    };
  }

  if (r.verdict === 'alive') {
    return {
      posture: 'keep-as-is',
      summary:
        'Repository shows recent maintenance activity. Focus on targeted contributor support rather than a revival intervention.',
    };
  }

  if (r.verdict === 'dormant' && r.metrics.openIssues <= 15 && r.metrics.staleOpenPrs === 0) {
    return {
      posture: 'keep-as-is',
      summary:
        'Repository appears quiet but stable (low open issue backlog and no stale PR queue). Mature, feature-complete software does not require artificial churn.',
    };
  }

  if (r.verdict === 'dormant' || r.verdict === 'dying') {
    return {
      posture: 'stabilize',
      summary:
        'Maintenance has slowed while user demand or open threads remain. Targeted triage and maintainer handoff clarity can stabilize the project.',
    };
  }

  return {
    posture: 'revive',
    summary:
      'Extended inactivity combined with unresolved issues or pull requests indicates a candidate for structured community revival or a clean fork.',
  };
}

export function discoverContributions(
  s: RepoSnapshot,
  m: Metrics,
  deprecation: DeprecationSignal,
): ContributionOpportunity[] {
  const baseUrl = repoUrl(s);
  const rootFiles = s.rootFiles ?? [];
  const hasContributing = rootFiles.some((f) => f.toLowerCase().startsWith('contributing'));

  if (deprecation.deprecated) {
    return [
      {
        kind: 'closed-to-contributions',
        title: s.repo.archived
          ? 'Repository is archived (read-only) — do not open PRs here'
          : 'Repository is marked deprecated/unmaintained',
        reason: deprecation.reason ?? 'Maintainers have discontinued active development.',
        url: baseUrl,
        prerequisites: ['Verify whether a maintained fork or successor fits your use case'],
        nextSteps: deprecation.successor
          ? [
              `Inspect the referenced successor (${deprecation.successor}) before writing code.`,
              'Document migration notes for downstream users if needed.',
            ]
          : [
              'Review open issues to see if a community fork already exists.',
              'Only fork if you are prepared to own long-term security and CI maintenance.',
            ],
      },
    ];
  }

  const tasks: ContributionOpportunity[] = [];
  const openIssues = [...s.issues].filter((i) => i.state === 'open');
  const openPulls = [...s.pulls].filter((p) => p.state === 'open');

  // 1. Unanswered or oldest open issue
  const unanswered = openIssues
    .filter((i) => i.comments === 0)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const targetIssue: IssueRecord | undefined =
    unanswered ??
    openIssues.sort((a, b) => b.comments - a.comments || a.number - b.number)[0];

  if (targetIssue) {
    tasks.push({
      kind: 'issue',
      title: `Reproduce & triage #${targetIssue.number}: ${clip(normalize(targetIssue.title), 72)}`,
      reason:
        targetIssue.comments === 0
          ? `Opened on ${targetIssue.createdAt} with 0 comments — needs initial reproduction or clarification.`
          : `Active open discussion (${targetIssue.comments} comments) since ${targetIssue.createdAt}.`,
      url: targetIssue.url,
      prerequisites: [
        'Local clone and ability to run the project test suite',
        hasContributing ? 'Read CONTRIBUTING.md in repository root' : 'Check README.md for local setup',
      ],
      nextSteps: [
        'Attempt a minimal reproduction on the current default branch.',
        'Comment with environment details, reproduction result, or a focused fix proposal.',
      ],
    });
  }

  // 2. Stale open PR review/rebase
  const stalePr: PullRecord | undefined = openPulls
    .filter((p) => daysBetween(p.createdAt, s.capturedAt) > 180)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];

  if (stalePr) {
    tasks.push({
      kind: 'pull-request',
      title: `Review or test stale PR #${stalePr.number}: ${clip(normalize(stalePr.title), 68)}`,
      reason: `Open since ${stalePr.createdAt} (> 180 days). Testing against current ${s.repo.defaultBranch} helps maintainers merge or close safely.`,
      url: stalePr.url,
      prerequisites: ['Familiarity with git branch checkout and running tests locally'],
      nextSteps: [
        `Check out PR #${stalePr.number} locally and check for merge conflicts against ${s.repo.defaultBranch}.`,
        'Report test results or offer a clean rebased follow-up if the author is inactive.',
      ],
    });
  }

  // 3. Documentation / maintenance clarity when dormant
  if (tasks.length < 2 && m.daysSincePush >= 180) {
    tasks.push({
      kind: 'documentation',
      title: 'Verify setup instructions & document current compatibility',
      reason: `No commits recorded in ${m.daysSincePush} days; installation steps or runtime versions may have drifted.`,
      url: baseUrl,
      prerequisites: ['Fresh local environment'],
      nextSteps: [
        'Follow README installation and test steps from scratch.',
        'Open a small, focused PR updating verified runtime versions or broken links.',
      ],
    });
  }

  return tasks.slice(0, 3);
}

/**
 * Pure, deterministic, evidence-grounded repository intelligence.
 * Never fabricates issue numbers, file paths, or URLs.
 */
export function analyzeRepository(r: Reading): RepositoryIntelligence {
  const s = r.snapshot;
  const m = r.metrics;
  const baseUrl = repoUrl(s);
  const coverage = assessCoverage(s);
  const deprecation = detectDeprecation(s);
  const { posture, summary: postureSummary } = classifyPosture(r, coverage, deprecation);
  const eco = ecosystemFromFiles(s.rootFiles ?? []);

  const observedFacts: string[] = [
    `Repository ${s.repo.owner}/${s.repo.name} created ${s.repo.createdAt}; last repository push ${s.repo.pushedAt} (${m.daysSincePush}d before capture).`,
    `${m.commits90d} sampled commits in the 90 days before ${s.capturedAt}; ${
      s.collectionStatus?.contributors?.status === 'failed'
        ? 'contributor statistics unavailable (endpoint failed)'
        : `${m.contributorsActive} of ${m.contributorsTotal} sampled contributors active within 365d`
    }.`,
    `${
      s.collectionStatus?.issues?.status === 'failed'
        ? 'issue history unavailable (endpoint failed)'
        : `${m.openIssues} sampled open issues (sampled median age ${m.medianOpenIssueAgeDays}d)`
    } and ${
      s.collectionStatus?.pulls?.status === 'failed'
        ? 'pull request history unavailable (endpoint failed)'
        : `${m.staleOpenPrs} sampled open PRs older than 180 days`
    }.`,
  ];
  if (s.repo.license) observedFacts.push(`Declared license: ${s.repo.license}.`);
  if (s.releases[0]) {
    observedFacts.push(`Latest captured release: ${s.releases[0].tag} (${s.releases[0].publishedAt}).`);
  }

  const inferredProblems: string[] = [];
  if (deprecation.deprecated && deprecation.reason) inferredProblems.push(deprecation.reason);
  if (m.daysSincePush >= 365 && !s.repo.archived) {
    inferredProblems.push(`Extended repository silence (${m.daysSincePush}d since last push) suggests maintainer departure or pause.`);
  }
  if (m.medianOpenIssueAgeDays >= 180 && m.openIssues > 0) {
    inferredProblems.push(`High median open issue age (${m.medianOpenIssueAgeDays}d) indicates an unaddressed triage backlog.`);
  }
  if (m.staleOpenPrs > 0) {
    inferredProblems.push(`${m.staleOpenPrs} pull request(s) waiting > 180 days indicates review bottleneck.`);
  }
  if (inferredProblems.length === 0) {
    inferredProblems.push('No acute maintenance breakdown inferred from the captured signals.');
  }

  const unknowns: string[] = [
    ...coverage.missingSignals.map((sig) => `Missing signal: ${sig} was not present in this snapshot.`),
    ...(m.unknownTopContributors && m.unknownTopContributors > 0
      ? [`${m.unknownTopContributors} of top 5 contributor(s) have unknown commit history in the sampled window.`]
      : []),
    'Private maintainer communications, security advisories, and off-GitHub usage cannot be observed.',
  ];

  const recommendations = buildRecommendations(s, m, posture, deprecation, eco, baseUrl);
  const contributions = discoverContributions(s, m, deprecation);

  return {
    mode: 'heuristic',
    modelLabel: null,
    posture,
    postureSummary,
    coverage,
    deprecation,
    observedFacts,
    inferredProblems,
    unknowns,
    recommendations,
    contributions,
  };
}

function buildRecommendations(
  s: RepoSnapshot,
  m: Metrics,
  posture: RevivalPosture,
  deprecation: DeprecationSignal,
  eco: ReturnType<typeof ecosystemFromFiles>,
  baseUrl: string,
): IntelligentRecommendation[] {
  const oldestIssue = [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0];
  const stalePr = [...s.pulls]
    .filter((p) => p.state === 'open' && daysBetween(p.createdAt, s.capturedAt) > 180)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const topContrib = [...s.contributors].sort(
    (a, b) => b.commits - a.commits || a.login.localeCompare(b.login),
  )[0];

  // Case A: Preservation / Migration posture (archived or deprecated)
  if (posture === 'preserve-or-migrate') {
    return [
      {
        problem: deprecation.reason ?? 'Project is archived or explicitly deprecated.',
        evidence: `${s.repo.owner}/${s.repo.name} · ${s.repo.stars} stars · ${m.openIssues} open issues at capture.`,
        action: deprecation.successor
          ? `Do not revive in place. Document and execute migration from ${s.repo.owner}/${s.repo.name} to ${deprecation.successor}.`
          : 'Preserve the repository as a historical reference and audit downstream dependents for replacement.',
        referenceLabel: deprecation.successor ? `Successor: ${deprecation.successor}` : 'Repository overview',
        referenceUrl: deprecation.successor ? `https://github.com/${deprecation.successor}` : baseUrl,
        files: eco.verifiedBuildFiles,
        skills: ['Dependency Auditing', eco.ecosystem],
        effort: 'Low–Moderate (1–4 hours per dependent project, depends on API surface)',
        benefit: 'Avoids duplicating effort on a discontinued codebase while eliminating unpatched dependencies.',
        acceptanceCriteria: [
          'Downstream callers no longer rely on unmaintained APIs or have a documented shim.',
          'Deprecation notice and migration target are recorded for your team.',
        ],
        verificationSteps: [
          'Run downstream test suite after migration or dependency removal.',
          'Verify lockfile no longer resolves unmaintained transitive packages where possible.',
        ],
        risks: ['Breaking API differences in the successor require careful regression testing.'],
      },
      {
        problem: 'Unresolved community questions remain visible in the issue tracker.',
        evidence: `${m.openIssues} open issues (median age ${m.medianOpenIssueAgeDays}d).`,
        action: oldestIssue
          ? `Review key open threads such as #${oldestIssue.number} for known workarounds before migrating.`
          : 'Capture any known caveats from the repository before locking internal mirrors.',
        referenceLabel: oldestIssue ? `Issue #${oldestIssue.number}` : 'Issue tracker',
        referenceUrl: oldestIssue ? oldestIssue.url : `${baseUrl}/issues`,
        files: [],
        skills: ['Technical Research', 'Documentation'],
        effort: 'Low (30–60 minutes)',
        benefit: 'Prevents re-encountering documented edge cases during migration.',
        acceptanceCriteria: ['Known caveats and workarounds are documented in your migration notes.'],
        verificationSteps: ['Cross-check documented edge cases against your test cases.'],
        risks: ['Old issue threads may describe behavior from earlier versions.'],
      },
      {
        problem: 'Potential need for emergency security patches if immediate migration is impossible.',
        evidence: `License: ${s.repo.license ?? 'not verified in snapshot'}; archived=${String(s.repo.archived)}.`,
        action:
          'Verify license compatibility before maintaining a minimal internal security-only fork, and set a sunset date.',
        referenceLabel: 'License & repository metadata',
        referenceUrl: baseUrl,
        files: eco.verifiedBuildFiles,
        skills: ['Licensing', 'Security Maintenance'],
        effort: 'Low (30 minutes to verify) + ongoing patch cost',
        benefit: 'Keeps legal compliance and supply-chain risk bounded during transition.',
        acceptanceCriteria: ['License terms confirmed; sunset date established for any temporary fork.'],
        verificationSteps: ['Confirm LICENSE file terms match organizational policy.'],
        risks: ['Temporary forks often become permanent maintenance burdens without a sunset date.'],
      },
    ];
  }

  // Case B: Insufficient evidence
  if (posture === 'insufficient-evidence') {
    return [
      {
        problem: 'Insufficient public GitHub evidence to assess project health reliably.',
        evidence: `Only ${s.commits.length} commits, ${s.issues.length} issues, and ${s.releases.length} releases observed.`,
        action: 'Inspect the repository directly on GitHub (branches, tags, and wiki/docs) before concluding abandonment.',
        referenceLabel: 'Repository root',
        referenceUrl: baseUrl,
        files: eco.verifiedBuildFiles,
        skills: ['Git', 'Manual Code Review'],
        effort: 'Low (15–30 minutes)',
        benefit: 'Prevents false-positive abandonment assumptions on newly created or mirrored repos.',
        acceptanceCriteria: ['Default branch, mirror status, and license are verified manually.'],
        verificationSteps: ['Clone locally and inspect `git log --all` and root documentation.'],
        risks: ['A mirror or monorepo sub-project may appear empty on GitHub APIs.'],
      },
      {
        problem: 'Build and test configuration could not be verified from the snapshot.',
        evidence: `Root files: ${(s.rootFiles ?? []).length > 0 ? (s.rootFiles ?? []).join(', ') : 'not captured'}.`,
        action: 'Check whether a build manifest and test suite exist locally before proposing changes.',
        referenceLabel: 'Repository files',
        referenceUrl: baseUrl,
        files: eco.verifiedBuildFiles,
        skills: eco.skills,
        effort: 'Low (30 minutes)',
        benefit: 'Establishes a baseline before any maintenance work.',
        acceptanceCriteria: ['Local build/test command is identified and documented.'],
        verificationSteps: ['Run the project’s documented build and test commands locally.'],
        risks: ['Missing tests increase regression risk for any change.'],
      },
      {
        problem: 'Maintainer intent is unknown.',
        evidence: `${m.contributorsTotal} contributors in captured window.`,
        action: 'Check commit authors and recent forks to see if development moved elsewhere.',
        referenceLabel: 'Network / forks',
        referenceUrl: `${baseUrl}/forks`,
        files: [],
        skills: ['Open-Source Investigation'],
        effort: 'Low (15 minutes)',
        benefit: 'Identifies active community forks before duplicating work.',
        acceptanceCriteria: ['Confirmed whether an active upstream or fork exists.'],
        verificationSteps: ['Inspect GitHub forks sorted by recent update.'],
        risks: ['Unverified forks may contain unreviewed changes.'],
      },
    ];
  }

  // Case C: Revive / Stabilize / Keep-as-is
  const recs: IntelligentRecommendation[] = [];

  if (oldestIssue) {
    recs.push({
      problem: `Unresolved issue backlog (median age ${m.medianOpenIssueAgeDays} days across ${m.openIssues} open issues).`,
      evidence: `Oldest open issue #${oldestIssue.number} ("${clip(oldestIssue.title, 60)}") opened ${oldestIssue.createdAt} with ${oldestIssue.comments} comments.`,
      action: `Triage and reproduce #${oldestIssue.number} on ${s.repo.defaultBranch}; close if obsolete or link a minimal fix PR.`,
      referenceLabel: `Issue #${oldestIssue.number}`,
      referenceUrl: oldestIssue.url,
      files: eco.verifiedBuildFiles,
      skills: eco.skills,
      effort: 'Low–Moderate (1–3 hours, depending on reproduction complexity)',
      benefit: 'Reduces stale backlog noise and signals active stewardship to contributors.',
      acceptanceCriteria: [
        `Issue #${oldestIssue.number} has a verified reproduction result or closure rationale.`,
        'Related duplicate issues are cross-referenced.',
      ],
      verificationSteps: [
        'Run the existing test suite before and after any fix.',
        'Add a regression test if a bug fix is submitted.',
      ],
      risks: ['Closing issues without clear explanation can frustrate long-waiting users.'],
    });
  }

  if (stalePr) {
    recs.push({
      problem: `Pull request review bottleneck (${m.staleOpenPrs} open PRs older than 180 days).`,
      evidence: `PR #${stalePr.number} ("${clip(stalePr.title, 60)}") by ${stalePr.author} open since ${stalePr.createdAt}.`,
      action: `Review, rebase, and run CI checks on PR #${stalePr.number} to either land the work or close it cleanly.`,
      referenceLabel: `PR #${stalePr.number}`,
      referenceUrl: stalePr.url,
      files: eco.verifiedBuildFiles,
      skills: [...eco.skills, 'Code Review'],
      effort: 'Moderate (2–4 hours, uncertainty from merge conflicts)',
      benefit: 'Unblocks community contributions that are already partially implemented.',
      acceptanceCriteria: [
        `PR #${stalePr.number} merges cleanly or receives a clear technical review.`,
        'All CI checks pass on the updated branch.',
      ],
      verificationSteps: ['Check out PR locally, rebase onto default branch, and run full test suite.'],
      risks: ['Original PR author may no longer respond, requiring a co-authored follow-up PR.'],
    });
  } else if (topContrib && (m.inactiveTopContributors >= 1 || (posture !== 'keep-as-is' && m.daysSincePush >= 180))) {
    recs.push({
      problem: `Maintainer continuity risk (${m.inactiveTopContributors} of top 5 contributors confirmed silent ≥ 365 days).`,
      evidence: `Top contributor ${topContrib.login} (${topContrib.commits} commits) last observed ${
        topContrib.lastCommitAt ?? 'not observed in sampled commits (activity unknown)'
      }.`,
      action: `Reach out politely to ${topContrib.login} regarding maintainer handoff, co-maintainer permissions, or official maintenance status.`,
      referenceLabel: `${s.repo.owner}/${s.repo.name} contributors`,
      referenceUrl: `${baseUrl}/graphs/contributors`,
      files: eco.verifiedBuildFiles,
      skills: ['Community Stewardship', 'Release Engineering'],
      effort: 'Low (30 minutes outreach; timeline depends on maintainer response)',
      benefit: 'Prevents wasted effort by clarifying whether upstream accepts new maintainers or prefers a fork.',
      acceptanceCriteria: ['Maintainer intent documented (handoff, co-maintainers, or fork blessing).'],
      verificationSteps: ['Record response in README or GOVERNANCE/MAINTENANCE documentation.'],
      risks: ['Maintainer may be unreachable, in which case a transparent community fork is the clean path.'],
    });
  }

  if (recs.length < 3) {
    const releaseFailed = s.collectionStatus?.releases?.status === 'failed';
    recs.push({
      problem: releaseFailed
        ? 'Release history could not be retrieved (endpoint failed).'
        : m.daysSinceRelease !== null && m.daysSinceRelease >= 365
          ? `Release cadence has stalled (${m.daysSinceRelease} days since last release).`
          : m.daysSinceRelease !== null
            ? `Verify release & CI baseline (${m.daysSinceRelease} days since last captured release).`
            : 'No published releases recorded in captured history.',
      evidence: s.releases[0]
        ? `Last release ${s.releases[0].tag} published ${s.releases[0].publishedAt}.`
        : `No releases recorded; last push ${s.repo.pushedAt}.`,
      action: `Verify automated tests pass on ${s.repo.defaultBranch} in a clean ${eco.ecosystem} environment and document maintenance status.`,
      referenceLabel: 'Releases',
      referenceUrl: `${baseUrl}/releases`,
      files: eco.verifiedBuildFiles,
      skills: eco.skills,
      effort: 'Moderate (2–6 hours depending on dependency rot)',
      benefit: 'Establishes a reproducible baseline before cutting any new release.',
      acceptanceCriteria: [
        'Clean CI run passes on the default branch without skipping tests.',
        'MAINTENANCE.md or README clearly states current support level.',
      ],
      verificationSteps: [
        'Run build and test suite in a fresh container or CI workflow.',
        'Verify lockfile and runtime version compatibility.',
      ],
      risks: ['Transitive dependency updates may introduce breaking changes if upgraded blindly.'],
    });
  }

  while (recs.length < 3) {
    recs.push({
      problem: 'Onboarding friction for new contributors.',
      evidence: `Captured root files: ${(s.rootFiles ?? []).join(', ') || 'not verified'}.`,
      action: 'Document local setup, test commands, and scope boundaries in MAINTENANCE.md / CONTRIBUTING.md.',
      referenceLabel: 'Repository root',
      referenceUrl: baseUrl,
      files: eco.verifiedBuildFiles,
      skills: ['Technical Writing', eco.ecosystem],
      effort: 'Low (1–2 hours)',
      benefit: 'Reduces time required for new contributors to make their first verified change.',
      acceptanceCriteria: ['A new contributor can clone, build, and run tests following documented steps.'],
      verificationSteps: ['Test setup steps in a clean directory.'],
      risks: ['Documentation must be kept in sync with actual CI scripts.'],
    });
  }

  return recs.slice(0, 3);
}
