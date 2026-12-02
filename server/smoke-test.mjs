import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGroqProvider } from './ai/providers/groq.mjs';
import { createOpenAiProvider } from './ai/providers/openai.mjs';
import { createGrokProvider } from './ai/providers/grok.mjs';
import { createGeminiProvider } from './ai/providers/gemini.mjs';
import { buildEvidencePrompt, validateAndMergeAnalysis } from './ai/schema.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

for (const filename of ['.env', '.env.local']) {
  const filePath = path.join(ROOT_DIR, filename);
  if (fs.existsSync(filePath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(filePath);
    } catch {
      // Ignore
    }
  }
}

const sampleSnapshot = {
  schemaVersion: 1,
  capturedAt: '2026-04-01',
  repo: {
    owner: 'example',
    name: 'smoke-repo',
    archived: false,
    stars: 120,
    defaultBranch: 'main',
    createdAt: '2020-01-01',
    pushedAt: '2024-06-01',
    description: 'Sample utility for provider smoke test',
    license: 'MIT',
  },
  commits: [{ sha: 'abc1234', message: 'chore: update docs', author: 'alice', at: '2024-06-01' }],
  contributors: [{ login: 'alice', commits: 40, lastCommitAt: '2024-06-01' }],
  issues: [
    {
      number: 1,
      title: 'Tests fail on Node 22',
      state: 'open',
      createdAt: '2024-05-01',
      closedAt: null,
      comments: 2,
      author: 'bob',
      url: 'https://github.com/example/smoke-repo/issues/1',
    },
  ],
  pulls: [],
  releases: [{ tag: 'v1.0.0', publishedAt: '2023-12-01', body: 'Initial release' }],
  rootFiles: ['package.json', 'README.md'],
};

const sampleReading = {
  snapshot: sampleSnapshot,
  metrics: {
    daysSincePush: 669,
    commits90d: 0,
    contributorsActive: 0,
    contributorsTotal: 1,
    inactiveTopContributors: 1,
    openIssues: 1,
    medianOpenIssueAgeDays: 700,
    staleOpenPrs: 0,
    daysSinceRelease: 852,
    archived: false,
  },
  verdict: 'dying',
  cause: 'maintainer-exhaustion',
  evidence: 'open issues are 700 days old at the median',
  vitality: 32,
  testimony: [],
  plan: [],
};

const sampleHeuristic = {
  mode: 'heuristic',
  modelLabel: null,
  posture: 'stabilize',
  postureSummary: 'Sample smoke test heuristic posture.',
  coverage: { percent: 88, level: 'sufficient', availableSignals: [], missingSignals: [], limitations: [] },
  deprecation: { deprecated: false, reason: null, successor: null, sourceUrl: null },
  observedFacts: ['Sample fact'],
  inferredProblems: ['Sample problem'],
  unknowns: ['Sample unknown'],
  recommendations: [],
  contributions: [],
};

const onlyArg = process.argv.find((a) => a.startsWith('--provider='))?.split('=')[1] ?? null;
const providers = [
  createGroqProvider(process.env),
  createOpenAiProvider(process.env),
  createGrokProvider(process.env),
  createGeminiProvider(process.env),
].filter((p) => !onlyArg || p.name === onlyArg);

console.log('Vigilwick Provider Smoke Test (never prints credentials)');
const prompt = buildEvidencePrompt(sampleSnapshot, sampleReading, sampleHeuristic);

for (const p of providers) {
  if (!p.isConfigured()) {
    console.log(`- ${p.name} (${p.model()}): SKIPPED (not configured)`);
    continue;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const raw = await p.generate({ prompt, signal: controller.signal });
    const merged = validateAndMergeAnalysis({
      parsed: raw.parsed,
      snapshot: sampleSnapshot,
      heuristic: sampleHeuristic,
      provider: raw.provider,
      model: raw.model,
      usage: raw.usage,
    });
    console.log(
      `- ${p.name} (${merged.provenance.model}): PASS | schema=${merged.provenance.schemaVersion} | recs=${merged.recommendations.length}`,
    );
  } catch (err) {
    console.log(`- ${p.name} (${p.model()}): FAIL (${err?.code || 'ERROR'}: ${err?.message || 'unknown'})`);
  } finally {
    clearTimeout(timer);
  }
}
