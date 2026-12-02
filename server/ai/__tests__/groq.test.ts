import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAiRouter, PROVIDER_PRIORITY } from '../router.mjs';
import { analyzeRepository, computeReading } from '../../../src/core';
import type { RepoSnapshot } from '../../../src/core/types';

const sampleSnapshot: RepoSnapshot = {
  schemaVersion: 1,
  capturedAt: '2026-04-01',
  repo: {
    owner: 'example',
    name: 'vigil-groq',
    archived: false,
    stars: 420,
    defaultBranch: 'main',
    createdAt: '2020-01-01',
    pushedAt: '2024-01-01',
    description: 'Test repository for Groq',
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
      url: 'https://github.com/example/vigil-groq/issues/7',
    },
  ],
  pulls: [],
  releases: [{ tag: 'v1.0.0', publishedAt: '2023-06-01', body: 'Release 1.0' }],
  rootFiles: ['package.json', 'README.md'],
};

const sampleReading = computeReading(sampleSnapshot);
const sampleHeuristic = analyzeRepository(sampleReading);

function validPayload(summary = 'Grounded Groq posture') {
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
        referenceUrl: 'https://github.com/example/vigil-groq/issues/7',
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
        referenceUrl: 'https://github.com/example/vigil-groq/releases',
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
        referenceUrl: 'https://github.com/example/vigil-groq',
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

function okChatResponse(payload: unknown) {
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

describe('Groq Cloud primary provider & 4-provider failover chain', () => {
  it('enforces exact provider priority groq -> openai -> grok -> gemini', () => {
    expect(PROVIDER_PRIORITY).toEqual(['groq', 'openai', 'grok', 'gemini']);
    const router = createAiRouter({ env: { GROQ_API_KEY: 'gsk-test' } });
    expect(router.status().priority).toEqual(['groq', 'openai', 'grok', 'gemini']);
    expect(router.status().providers[0]).toEqual({
      name: 'groq',
      configured: true,
      model: 'openai/gpt-oss-120b',
      circuitOpen: false,
    });
  });

  it('Groq primary succeeds and skips OpenAI, Grok, and Gemini', async () => {
    const called: string[] = [];
    const router = createAiRouter({
      env: { GROQ_API_KEY: 'gsk-test', OPENAI_API_KEY: 'sk-test', XAI_API_KEY: 'xai-test', GEMINI_API_KEY: 'gem-test' },
      fetchImpl: async (url: string) => {
        called.push(url);
        return okChatResponse(validPayload('Groq primary'));
      },
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.mode).toBe('ai');
    expect(res.provenance.provider).toBe('groq');
    expect(res.provenance.model).toBe('openai/gpt-oss-120b');
    expect(called).toHaveLength(1);
    expect(called[0]).toContain('api.groq.com/openai/v1/chat/completions');
  });

  it('Groq unconfigured skips Groq and uses OpenAI', async () => {
    const called: string[] = [];
    const router = createAiRouter({
      env: { OPENAI_API_KEY: 'sk-test' },
      fetchImpl: async (url: string) => {
        called.push(url);
        return okChatResponse(validPayload('OpenAI after unconfigured Groq'));
      },
    });
    const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(res.provenance.provider).toBe('openai');
    expect(called).toHaveLength(1);
    expect(called[0]).toContain('api.openai.com');
  });

  it('Groq HTTP 401/403, 429, network error, timeout, invalid schema, and invalid citations fail over to OpenAI', async () => {
    const scenarios = [
      () => new Response('unauthorized', { status: 401 }),
      () => new Response('forbidden', { status: 403 }),
      () => new Response('rate limit', { status: 429, headers: { 'Retry-After': '0' } }),
      () => Promise.reject(new Error('ECONNRESET')),
      (_u: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
      () => okChatResponse({ invalid: true }),
      () => {
        const bad = validPayload('Bad citation');
        bad.recommendations[0]!.referenceUrl = 'https://github.com/example/vigil-groq/issues/999999';
        return okChatResponse(bad);
      },
    ];

    for (const groqBehaviour of scenarios) {
      const router = createAiRouter({
        env: {
          GROQ_API_KEY: 'gsk-test',
          OPENAI_API_KEY: 'sk-test',
          AI_MAX_RETRIES: '0',
          AI_REQUEST_TIMEOUT_MS: '1000',
          AI_TOTAL_TIMEOUT_MS: '3000',
        },
        fetchImpl: async (url: string, init?: RequestInit) => {
          if (url.includes('api.groq.com')) return groqBehaviour(url, init);
          return okChatResponse(validPayload('OpenAI recovered'));
        },
      });
      const res = await router.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
      expect(res.mode).toBe('ai');
      expect(res.provenance.provider).toBe('openai');
    }
  });

  it('Groq and OpenAI fail -> Grok succeeds; Groq, OpenAI, and Grok fail -> Gemini succeeds; all fail -> deterministic', async () => {
    const grokRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk', OPENAI_API_KEY: 'sk', XAI_API_KEY: 'xai', GEMINI_API_KEY: 'gem', AI_MAX_RETRIES: '0' },
      fetchImpl: async (url: string) => {
        if (url.includes('api.groq.com') || url.includes('api.openai.com')) return new Response('err', { status: 503 });
        return okChatResponse(validPayload('Grok tertiary'));
      },
    });
    const grokRes = await grokRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(grokRes.provenance.provider).toBe('grok');

    const geminiRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk', OPENAI_API_KEY: 'sk', XAI_API_KEY: 'xai', GEMINI_API_KEY: 'gem', AI_MAX_RETRIES: '0' },
      fetchImpl: async (url: string) => {
        if (url.includes('generativelanguage')) return okGeminiResponse(validPayload('Gemini 4th'));
        return new Response('err', { status: 503 });
      },
    });
    const gemRes = await geminiRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(gemRes.provenance.provider).toBe('gemini');

    const allFailRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk', OPENAI_API_KEY: 'sk', XAI_API_KEY: 'xai', GEMINI_API_KEY: 'gem', AI_MAX_RETRIES: '0' },
      fetchImpl: async () => new Response('down', { status: 503 }),
    });
    const detRes = await allFailRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(detRes.mode).toBe('heuristic');
    expect(detRes.provenance.provider).toBe('deterministic');
  });

  it('handles Groq safety refusal without failing over, shared inflight deduplication, cancellation, and no secret in dist/', async () => {
    const refusalCalls: string[] = [];
    const refusalRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk', OPENAI_API_KEY: 'sk' },
      fetchImpl: async (url: string) => {
        refusalCalls.push(url);
        return new Response(JSON.stringify({ choices: [{ message: { refusal: 'Refused' } }] }), { status: 200 });
      },
    });
    const refRes = await refusalRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic });
    expect(refusalCalls).toHaveLength(1);
    expect(refRes.mode).toBe('heuristic');

    let inflightCalls = 0;
    const inflightRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk' },
      fetchImpl: async () => {
        inflightCalls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return okChatResponse(validPayload('Shared Groq'));
      },
    });
    const [a, b] = await Promise.all([
      inflightRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic }),
      inflightRouter.analyze({ snapshot: sampleSnapshot, reading: sampleReading, heuristic: sampleHeuristic }),
    ]);
    expect(inflightCalls).toBe(1);
    expect(a.provenance.provider).toBe('groq');
    expect(b.provenance.provider).toBe('groq');

    const ac = new AbortController();
    const cancelRouter = createAiRouter({
      env: { GROQ_API_KEY: 'gsk' },
      fetchImpl: (_u: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });
    const p = cancelRouter.analyze({
      snapshot: sampleSnapshot,
      reading: sampleReading,
      heuristic: sampleHeuristic,
      outerSignal: ac.signal,
    });
    ac.abort();
    await expect(p).rejects.toThrow('Aborted');

    const distAssets = path.resolve(process.cwd(), 'dist/assets');
    if (fs.existsSync(distAssets)) {
      for (const file of fs.readdirSync(distAssets)) {
        const content = fs.readFileSync(path.join(distAssets, file), 'utf8');
        expect(content).not.toContain('GROQ_API_KEY');
      }
    }
  });
});
