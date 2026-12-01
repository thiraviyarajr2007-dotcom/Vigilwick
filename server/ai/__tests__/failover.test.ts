import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAiRouter } from '../router.mjs';
import { analyzeRepository, computeReading } from '../../../src/core';
import type { RepoSnapshot } from '../../../src/core/types';

const sampleSnapshot: RepoSnapshot = {
  schemaVersion: 1,
  capturedAt: '2026-04-01',
  repo: {
    owner: 'example',
    name: 'vigil-test',
    archived: false,
    stars: 420,
    defaultBranch: 'main',
    createdAt: '2020-01-01',
    pushedAt: '2024-01-01',
    description: 'Test repository',
    license: 'MIT',
  },
  commits: [{ sha: 'abc1234', message: 'last commit', author: 'alice', at: '2024-01-01' }],
  contributors: [{ login: 'alice', commits: 40, lastCommitAt: '2024-01-01' }],
  issues: [
    {
      number: 7,
      title: 'Fails on Node 22',
      state: 'open',
      createdAt: '2023-10-01',
      closedAt: null,
      comments: 3,
      author: 'bob',
      url: 'https://github.com/example/vigil-test/issues/7',
    },
  ],
  pulls: [],
  releases: [{ tag: 'v1.0.0', publishedAt: '2023-06-01', body: 'Release 1.0' }],
  rootFiles: ['package.json', 'README.md'],
};

const sampleReading = computeReading(sampleSnapshot);
const sampleHeuristic = analyzeRepository(sampleReading);

function validPayload(summary = 'Grounded AI posture') {
  return {
    postureSummary: summary,
    observedFacts: ['Last push was 2024-01-01.'],
    inferredProblems: ['Issue #7 remains open.'],
    unknowns: ['Private maintainer plans are unknown.'],
    recommendations: [
      {
        problem: 'Unresolved issue #7',
        evidence: 'Issue #7 opened 2023-10-01',
        action: 'Reproduce #7 on main',
        referenceLabel: 'Issue #7',
        referenceUrl: 'https://github.com/example/vigil-test/issues/7',
        files: ['package.json'],
        skills: ['Node.js'],
        effort: 'Low (1-2h)',
        benefit: 'Unblocks Node 22 users',
        acceptanceCriteria: ['Tests pass on Node 22'],
        verificationSteps: ['Run npm test'],
        risks: ['Dependency bump may be needed'],
      },
      {
        problem: 'Stale release',
        evidence: 'v1.0.0 was in 2023-06-01',
        action: 'Verify CI and tag patch release',
        referenceLabel: 'Releases',
        referenceUrl: 'https://github.com/example/vigil-test/releases',
        files: ['README.md'],
        skills: ['CI/CD'],
        effort: 'Moderate (2-4h)',
        benefit: 'Clear baseline',
        acceptanceCriteria: ['Green CI'],
        verificationSteps: ['Run npm run build'],
        risks: ['None'],
      },
      {
        problem: 'Maintainer continuity',
        evidence: 'alice inactive since 2024-01-01',
        action: 'Clarify maintenance status in README.md',
        referenceLabel: 'Repo',
        referenceUrl: 'https://github.com/example/vigil-test',
        files: ['README.md'],
        skills: ['Documentation'],
        effort: 'Low (30m)',
        benefit: 'Sets expectations',
        acceptanceCriteria: ['Status documented'],
        verificationSteps: ['Review README.md'],
        risks: ['None'],
      },
    ],
  };
}

function okOpenAiResponse(payload: unknown) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(payload) } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function okGeminiResponse(payload: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 40, totalTokenCount: 130 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Multi-provider AI failover & security', () => {
  it('1. OpenAI succeeds; Grok and Gemini are not called', async () => {
    const called: string[] = [];
    const fetchImpl = async (url: string) => {
      called.push(url);
      return okOpenAiResponse(validPayload('OpenAI primary'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-test-oai', XAI_API_KEY: 'xai-test', GEMINI_API_KEY: 'gem-test' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.mode).toBe('ai');
    expect(res.provenance.provider).toBe('openai');
    expect(called).toHaveLength(1);
    expect(called[0]).toContain('api.openai.com');
  });

  it('2. OpenAI fails; configured Grok succeeds', async () => {
    const called: string[] = [];
    const fetchImpl = async (url: string) => {
      called.push(url);
      if (url.includes('api.openai.com')) return new Response('err', { status: 500 });
      return okOpenAiResponse(validPayload('Grok secondary'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-test-oai', XAI_API_KEY: 'xai-test', GEMINI_API_KEY: 'gem-test', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.mode).toBe('ai');
    expect(res.provenance.provider).toBe('grok');
    expect(called.some((u) => u.includes('api.x.ai'))).toBe(true);
    expect(called.some((u) => u.includes('generativelanguage'))).toBe(false);
  });

  it('3. OpenAI fails; Grok is unconfigured; Gemini succeeds', async () => {
    const called: string[] = [];
    const fetchImpl = async (url: string) => {
      called.push(url);
      if (url.includes('api.openai.com')) return new Response('err', { status: 401 });
      return okGeminiResponse(validPayload('Gemini fallback'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-test-oai', GEMINI_API_KEY: 'gem-test', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.mode).toBe('ai');
    expect(res.provenance.provider).toBe('gemini');
    expect(called.some((u) => u.includes('api.x.ai'))).toBe(false);
  });

  it('4. OpenAI and Grok fail; Gemini succeeds', async () => {
    const called: string[] = [];
    const fetchImpl = async (url: string) => {
      called.push(url);
      if (url.includes('api.openai.com') || url.includes('api.x.ai')) return new Response('down', { status: 503 });
      return okGeminiResponse(validPayload('Gemini after both fail'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', XAI_API_KEY: 'xai-key', GEMINI_API_KEY: 'gem-key', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.provenance.provider).toBe('gemini');
    expect(called).toHaveLength(3);
  });

  it('5. All providers fail; deterministic fallback succeeds', async () => {
    const fetchImpl = async () => new Response('down', { status: 503 });
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', XAI_API_KEY: 'xai-key', GEMINI_API_KEY: 'gem-key', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.mode).toBe('heuristic');
    expect(res.provenance.provider).toBe('deterministic');
    expect(res.recommendations).toHaveLength(3);
  });

  it('6. No credentials configured; deterministic mode succeeds with 0 network calls', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response('should not be called', { status: 500 });
    };
    const router = createAiRouter({ env: {}, fetchImpl });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(calls).toBe(0);
    expect(res.mode).toBe('heuristic');
    expect(res.provenance.provider).toBe('deterministic');
  });

  it('7. Invalid AI schema triggers failover', async () => {
    const fetchImpl = async (url: string) => {
      if (url.includes('api.openai.com')) return okOpenAiResponse({ wrong: 'schema' });
      return okGeminiResponse(validPayload('Recovered on Gemini'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', GEMINI_API_KEY: 'gem-key', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.provenance.provider).toBe('gemini');
  });

  it('8. Fabricated citations (URL or file path) trigger failover', async () => {
    const bad = validPayload('Bad citations');
    bad.recommendations[0]!.referenceUrl = 'https://github.com/example/vigil-test/issues/999999';
    const fetchImpl = async (url: string) => {
      if (url.includes('api.openai.com')) return okOpenAiResponse(bad);
      return okGeminiResponse(validPayload('Clean citations'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', GEMINI_API_KEY: 'gem-key', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.provenance.provider).toBe('gemini');
  });

  it('9. Provider rate limits (429 + Retry-After) retry boundedly then fail over', async () => {
    let oaiCalls = 0;
    const fetchImpl = async (url: string) => {
      if (url.includes('api.openai.com')) {
        oaiCalls += 1;
        return new Response('rate limit', { status: 429, headers: { 'Retry-After': '0' } });
      }
      return okGeminiResponse(validPayload('Gemini after 429'));
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', GEMINI_API_KEY: 'gem-key', AI_MAX_RETRIES: '1' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(oaiCalls).toBe(2); // 1 initial + 1 bounded retry
    expect(res.provenance.provider).toBe('gemini');
  });

  it('10. Request timeouts remain bounded', async () => {
    const fetchImpl = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', AI_REQUEST_TIMEOUT_MS: '1000', AI_TOTAL_TIMEOUT_MS: '1100', AI_MAX_RETRIES: '0' },
      fetchImpl,
    });
    const t0 = Date.now();
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(res.mode).toBe('heuristic');
  });

  it('11. Duplicate concurrent requests are deduplicated', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return okOpenAiResponse(validPayload('Deduped'));
    };
    const router = createAiRouter({ env: { OPENAI_API_KEY: 'sk-oai' }, fetchImpl });
    const [a, b] = await Promise.all([
      router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic }),
      router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic }),
    ]);
    expect(calls).toBe(1);
    expect(a.provenance.provider).toBe('openai');
    expect(b.provenance.provider).toBe('openai');
  });

  it('12. Cached results preserve real provenance', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return okGeminiResponse(validPayload('Cached Gemini'));
    };
    const router = createAiRouter({ env: { GEMINI_API_KEY: 'gem-key' }, fetchImpl });
    const first = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    const second = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(calls).toBe(1);
    expect(first.provenance.cacheStatus).toBe('miss');
    expect(second.provenance.cacheStatus).toBe('hit');
    expect(second.provenance.provider).toBe('gemini');
  });

  it('13. Grok activates via XAI_API_KEY without code changes', async () => {
    const routerOff = createAiRouter({ env: {} });
    const routerOn = createAiRouter({ env: { XAI_API_KEY: 'xai-live-later' } });
    expect(routerOff.status().providers.find((p) => p.name === 'grok')?.configured).toBe(false);
    expect(routerOn.status().providers.find((p) => p.name === 'grok')?.configured).toBe(true);
  });

  it('14. Safety refusals do not trigger policy-bypassing failover', async () => {
    const called: string[] = [];
    const fetchImpl = async (url: string) => {
      called.push(url);
      return new Response(
        JSON.stringify({ choices: [{ message: { refusal: 'Policy refusal' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-oai', GEMINI_API_KEY: 'gem-key' },
      fetchImpl,
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(called).toHaveLength(1);
    expect(res.mode).toBe('heuristic');
  });

  it('15. No API credentials appear in status() or dist/ frontend bundles', () => {
    const secret = 'sk-super-secret-do-not-leak-999';
    const router = createAiRouter({ env: { OPENAI_API_KEY: secret, XAI_API_KEY: secret, GEMINI_API_KEY: secret } });
    const statusJson = JSON.stringify(router.status());
    expect(statusJson).not.toContain(secret);

    const distAssets = path.resolve(process.cwd(), 'dist/assets');
    if (fs.existsSync(distAssets)) {
      for (const file of fs.readdirSync(distAssets)) {
        const content = fs.readFileSync(path.join(distAssets, file), 'utf8');
        expect(content).not.toContain('OPENAI_API_KEY');
        expect(content).not.toContain('XAI_API_KEY');
        expect(content).not.toContain('GEMINI_API_KEY');
      }
    }
  });
});
