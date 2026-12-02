import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../index.mjs';

const validAi = {
  postureSummary: 'Active repository.',
  observedFacts: ['Recent push recorded.'],
  inferredProblems: ['None'],
  unknowns: ['Private channels unknown.'],
  recommendations: [
    {
      problem: 'Docs',
      evidence: 'README',
      action: 'Check docs',
      referenceLabel: 'Repo',
      referenceUrl: 'https://github.com/octocat/Ai-E2E-Repo',
      files: ['README.md'],
      skills: ['Docs'],
      effort: 'Low',
      benefit: 'Clarity',
      acceptanceCriteria: ['Clear'],
      verificationSteps: ['Read'],
      risks: ['None'],
    },
    {
      problem: 'Tests',
      evidence: 'CI',
      action: 'Run tests',
      referenceLabel: 'Repo',
      referenceUrl: 'https://github.com/octocat/Ai-E2E-Repo',
      files: [],
      skills: ['CI'],
      effort: 'Low',
      benefit: 'Stability',
      acceptanceCriteria: ['Green'],
      verificationSteps: ['npm test'],
      risks: ['None'],
    },
    {
      problem: 'Issues',
      evidence: 'Open',
      action: 'Triage',
      referenceLabel: 'Issues',
      referenceUrl: 'https://github.com/octocat/Ai-E2E-Repo/issues',
      files: [],
      skills: ['Triage'],
      effort: 'Low',
      benefit: 'Cleanliness',
      acceptanceCriteria: ['Triaged'],
      verificationSteps: ['Review'],
      risks: ['None'],
    },
  ],
};

function stubGithubAndRedis({
  onRedisEval,
  redisThrows = false,
  onGroq,
  onOpenAi,
  onGrok,
  onGemini,
  realFetch,
}: {
  onRedisEval?: () => unknown;
  redisThrows?: boolean;
  onGroq?: (init?: RequestInit) => Promise<Response> | Response;
  onOpenAi?: (init?: RequestInit) => Promise<Response> | Response;
  onGrok?: (init?: RequestInit) => Promise<Response> | Response;
  onGemini?: (init?: RequestInit) => Promise<Response> | Response;
  realFetch: typeof fetch;
}) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('http://127.0.0.1:')) return realFetch(url, init);
    if (url.includes('redis.example')) {
      if (redisThrows) throw new Error('Redis unreachable');
      const body = JSON.parse(String(init?.body || '[]'));
      if (body[0] === 'EVAL') return Response.json({ result: onRedisEval ? onRedisEval() : [1, 'ok', 1, 1] });
      return Response.json({ result: 1 });
    }
    if (url.includes('api.groq.com')) {
      if (onGroq) return onGroq(init);
      return new Response('unexpected groq', { status: 500 });
    }
    if (url.includes('api.openai.com')) {
      if (onOpenAi) return onOpenAi(init);
      return new Response('unexpected openai', { status: 500 });
    }
    if (url.includes('api.x.ai')) {
      if (onGrok) return onGrok(init);
      return new Response('unexpected grok', { status: 500 });
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      if (onGemini) return onGemini(init);
      return new Response('unexpected gemini', { status: 500 });
    }
    if (
      url.includes('/repos/octocat/Ai-E2E-Repo') &&
      !url.includes('/commits') &&
      !url.includes('/contributors') &&
      !url.includes('/issues') &&
      !url.includes('/pulls') &&
      !url.includes('/releases') &&
      !url.includes('/readme') &&
      !url.includes('/contents')
    ) {
      return Response.json({
        owner: { login: 'octocat' },
        name: 'Ai-E2E-Repo',
        private: false,
        archived: false,
        stargazers_count: 10,
        default_branch: 'main',
        created_at: '2020-01-01',
        pushed_at: '2026-01-01',
      });
    }
    if (url.endsWith('/contents')) return Response.json([{ name: 'README.md' }]);
    return Response.json([]);
  });
}

describe('Real HTTP /api/analyze E2E provider, quota & concurrency scenarios', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AI_PAID_ENABLED;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  it('uses Groq Cloud as primary over HTTP /api/analyze with real provenance', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.GROQ_API_KEY = 'gsk-test';
    process.env.OPENAI_API_KEY = 'sk-oai-test';

    vi.stubGlobal(
      'fetch',
      stubGithubAndRedis({
        realFetch,
        onGroq: () =>
          Response.json({
            choices: [{ message: { content: JSON.stringify(validAi) } }],
            usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
          }),
      }),
    );

    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await realFetch(`http://127.0.0.1:${port}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Ai-E2E-Repo' }),
      });
      const json = (await res.json()) as { mode: string; intelligence: { provenance: { provider: string; model: string } } };
      expect(res.status).toBe(200);
      expect(json.mode).toBe('ai');
      expect(json.intelligence.provenance.provider).toBe('groq');
      expect(json.intelligence.provenance.model).toBe('openai/gpt-oss-120b');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('fails over from OpenAI billing 429 and Grok auth 403 to Gemini with real provenance', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.OPENAI_API_KEY = 'sk-oai-test';
    process.env.XAI_API_KEY = 'xai-test';
    process.env.GEMINI_API_KEY = 'gem-test';

    vi.stubGlobal(
      'fetch',
      stubGithubAndRedis({
        realFetch,
        onOpenAi: () =>
          Response.json({ error: { code: 'credit_balance_exhausted', message: 'Insufficient quota' } }, { status: 429 }),
        onGrok: () => Response.json({ error: { message: 'Forbidden' } }, { status: 403 }),
        onGemini: () =>
          Response.json({
            candidates: [{ content: { parts: [{ text: JSON.stringify(validAi) }] }, finishReason: 'STOP' }],
          }),
      }),
    );

    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await realFetch(`http://127.0.0.1:${port}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Ai-E2E-Repo' }),
      });
      const json = (await res.json()) as { mode: string; intelligence: { provenance: { provider: string } } };
      expect(res.status).toBe(200);
      expect(json.mode).toBe('ai');
      expect(json.intelligence.provenance.provider).toBe('gemini');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns deterministic heuristic with 0 provider calls on Redis quota rejection and Redis unavailability', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.OPENAI_API_KEY = 'sk-oai-test';

    let providerCalls = 0;
    vi.stubGlobal(
      'fetch',
      stubGithubAndRedis({
        realFetch,
        onRedisEval: () => [0, 'actor-quota-exceeded', 3, 5],
        onOpenAi: () => {
          providerCalls += 1;
          return new Response('should not run', { status: 500 });
        },
      }),
    );

    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const rejected = await realFetch(`http://127.0.0.1:${port}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Ai-E2E-Repo' }),
      });
      const rejJson = (await rejected.json()) as { mode: string; quotaExceeded?: string };
      expect(rejJson.mode).toBe('heuristic');
      expect(rejJson.quotaExceeded).toBe('actor-quota-exceeded');
      expect(providerCalls).toBe(0);

      vi.stubGlobal(
        'fetch',
        stubGithubAndRedis({
          realFetch,
          redisThrows: true,
          onOpenAi: () => {
            providerCalls += 1;
            return new Response('should not run', { status: 500 });
          },
        }),
      );

      const unavail = await realFetch(`http://127.0.0.1:${port}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Ai-E2E-Repo' }),
      });
      const unavailJson = (await unavail.json()) as { mode: string; quotaExceeded?: string };
      expect(unavailJson.mode).toBe('heuristic');
      expect(unavailJson.quotaExceeded).toBe('quota-unavailable');
      expect(providerCalls).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
