import { analyzeRepository, type RepositoryIntelligence } from './intelligence';
import type { KitFile, Reading, RepoSnapshot } from './types';

const TRIAGE_LIMIT = 20;

function safeWorkflowFor(s: RepoSnapshot): string {
  const files = new Set((s.rootFiles ?? []).map((f) => f.toLowerCase()));
  const branch = JSON.stringify(s.repo.defaultBranch);

  const header = [
    '# Proposed Revival CI Workflow (requires human review before committing)',
    'name: revive',
    'on:',
    '  workflow_dispatch:',
    '  pull_request:',
    '  push:',
    `    branches: [${branch}]`,
    'permissions:',
    '  contents: read',
    'jobs:',
    '  check:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
  ];

  if (files.has('pyproject.toml') || files.has('requirements.txt')) {
    return [
      ...header,
      '      - uses: actions/setup-python@v5',
      '        with:',
      '          python-version: "3.12"',
      '      - run: python -m pytest',
      '',
    ].join('\n');
  }

  if (files.has('cargo.toml')) {
    return [
      ...header,
      '      - uses: dtolnay/rust-toolchain@stable',
      '      - run: cargo test --locked',
      '',
    ].join('\n');
  }

  if (files.has('go.mod')) {
    return [
      ...header,
      '      - uses: actions/setup-go@v5',
      '        with:',
      '          go-version-file: go.mod',
      '      - run: go test ./...',
      '',
    ].join('\n');
  }

  if (files.has('package.json') || files.size === 0) {
    return [
      ...header,
      '      - uses: actions/setup-node@v4',
      '        with:',
      '          node-version: 22',
      '      - run: npm ci',
      '      - run: npm test',
      '',
    ].join('\n');
  }

  return [
    ...header,
    '      - name: Verify build and tests manually',
    '        run: echo "Configure the verified build/test command for this repository."',
    '',
  ].join('\n');
}

/**
 * The kit is the act, not the report: three files the visitor can commit.
 * Deterministic, no clock, no network, nothing invented (R7, P11).
 */
export function revivalKit(
  s: RepoSnapshot,
  r: Reading,
  intel: RepositoryIntelligence = analyzeRepository(r),
): KitFile[] {
  const slug = `${s.repo.owner}/${s.repo.name}`;

  const open = [...s.issues]
    .filter((i) => i.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);

  const stalePrs = [...s.pulls]
    .filter((p) => p.state === 'open')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)
    .slice(0, 10);

  const triaged = open.slice(0, TRIAGE_LIMIT);

  const triage = [
    `# Triage & Contributor Guide — ${slug}`,
    '',
    `Read on ${s.capturedAt} by Vigilwick (${intel.mode.toUpperCase()} analysis).`,
    `${open.length} issues were open in the captured window; the ${triaged.length} oldest are listed first.`,
    '',
    '## First-Contribution Guidance',
    '',
    ...intel.contributions.flatMap((c) => [
      `### ${c.title}`,
      `- Reason: ${c.reason}`,
      ...(c.url ? [`- Source: ${c.url}`] : []),
      `- Prerequisites: ${c.prerequisites.join('; ')}`,
      `- Next steps: ${c.nextSteps.join(' ')}`,
      '',
    ]),
    '## Oldest Open Issues',
    '',
    ...(triaged.length > 0
      ? triaged.map(
          (i) =>
            `- [ ] #${i.number} ${i.title} — opened ${i.createdAt} · ${i.comments} comments · ${i.url}`,
        )
      : ['- None captured in this snapshot.']),
    ...(open.length > triaged.length
      ? ['', `...and ${open.length - triaged.length} more, unlisted.`]
      : []),
    ...(stalePrs.length > 0
      ? [
          '',
          '## Open Pull Requests in Window',
          '',
          ...stalePrs.map((p) => `- [ ] PR #${p.number} ${p.title} — opened ${p.createdAt} by ${p.author} · ${p.url}`),
        ]
      : []),
    '',
  ].join('\n');

  const workflow = safeWorkflowFor(s);

  const maintenance = [
    `# Maintenance & Resurrection Report — ${slug}`,
    '',
    `- Repository: ${slug}`,
    `- Verdict (heuristic): ${r.verdict}`,
    `- Posture: ${intel.posture} — ${intel.postureSummary}`,
    `- Cause: ${r.cause}`,
    `- Evidence: ${r.evidence}`,
    `- Vitality index (heuristic): ${r.vitality}/100`,
    `- Evidence coverage: ${intel.coverage.percent}% (${intel.coverage.level})`,
    `- License: ${s.repo.license ?? 'not verified in snapshot'}`,
    `- Archived: ${s.repo.archived ? 'yes' : 'no'}`,
    ...(intel.deprecation.successor ? [`- Referenced successor: ${intel.deprecation.successor}`] : []),
    `- Record captured: ${s.capturedAt}`,
    `- Analysis provenance: ${intel.provenance ? `${intel.provenance.provider}/${intel.provenance.model} (schema ${intel.provenance.schemaVersion})` : `${intel.mode} (deterministic)`}`,
    '',
    '## Prioritized Roadmap',
    '',
    ...intel.recommendations.flatMap((rec, idx) => [
      `### ${idx + 1}. ${rec.action}`,
      `- Observed problem: ${rec.problem}`,
      `- Supporting evidence: ${rec.evidence}`,
      ...(rec.referenceUrl ? [`- Reference: ${rec.referenceLabel ?? rec.referenceUrl} (${rec.referenceUrl})`] : []),
      `- Required skills: ${rec.skills.join(', ')}`,
      `- Estimated effort: ${rec.effort}`,
      `- Expected benefit: ${rec.benefit}`,
      `- Acceptance criteria: ${rec.acceptanceCriteria.join(' | ')}`,
      `- Verification steps: ${rec.verificationSteps.join(' | ')}`,
      `- Risks: ${rec.risks.join(' | ')}`,
      '',
    ]),
    '## Limitations & Uncertainty',
    '',
    ...intel.coverage.limitations.map((l) => `- ${l}`),
    ...intel.unknowns.map((u) => `- ${u}`),
    '',
    'This file records the project as it was found. It is not a claim that the project is healthy, nor a guarantee of revival.',
    '',
  ].join('\n');

  return [
    { path: 'TRIAGE.md', content: triage },
    { path: '.github/workflows/revive.yml', content: workflow },
    { path: 'MAINTENANCE.md', content: maintenance },
  ];
}
