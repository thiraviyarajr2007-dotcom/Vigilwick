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
      referenceUrl: 'https://github.com/octocat/Http-Test-Repo',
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
      referenceUrl: 'https://github.com/octocat/Http-Test-Repo',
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
      referenceUrl: 'https://github.com/octocat/Http-Test-Repo/issues',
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

describe('Real Node HTTP /api/analyze lifecycle & cancellation', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AI_PAID_ENABLED;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  it('does not abort AI generation after normal POST body completion and survives single-client disconnect on shared inflight', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.GEMINI_API_KEY = 'gem-test';
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;

    let geminiAborted = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith('http://127.0.0.1:')) return realFetch(url, init);
        if (url.includes('redis.example')) return Response.json({ result: 1 });
        if (url.includes('generativelanguage.googleapis.com')) {
          await new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, 120);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              geminiAborted = true;
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            });
          });
          return Response.json({
            candidates: [{ content: { parts: [{ text: JSON.stringify(validAi) }] }, finishReason: 'STOP' }],
          });
        }
        if (url.includes('/repos/octocat/Http-Test-Repo') && !url.includes('/commits') && !url.includes('/contributors') && !url.includes('/issues') && !url.includes('/pulls') && !url.includes('/releases') && !url.includes('/readme') && !url.includes('/contents')) {
          return Response.json({
            owner: { login: 'octocat' },
            name: 'Http-Test-Repo',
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
      }),
    );

    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/api/analyze`;

    try {
      // 1. Normal POST completes body and reaches Gemini without premature req.close abort
      const res1 = await realFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Http-Test-Repo' }),
      });
      expect(res1.status).toBe(200);
      const data1 = (await res1.json()) as any;
      expect(data1.mode).toBe('ai');
      expect(data1.intelligence.provenance.provider).toBe('gemini');
      expect(geminiAborted).toBe(false);

      // 2. Shared inflight: Client A aborts, Client B still completes with mode='ai'
      const acA = new AbortController();
      const reqA = realFetch(url, {
        method: 'POST',
        signal: acA.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Http-Test-Repo-Shared' }),
      }).catch((e) => e);
      const reqB = realFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Http-Test-Repo-Shared' }),
      });
      setTimeout(() => acA.abort(), 5);
      const [outA, outB] = await Promise.all([reqA, reqB]);
      expect(outA?.name === 'AbortError' || (outA as Response)?.status === 200).toBe(true);
      expect((outB as Response).status).toBe(200);
      const dataB = (await (outB as Response).json()) as any;
      expect(dataB.mode).toBe('ai');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
