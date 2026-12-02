import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../index.mjs';

function makeValidAi(repoName: string) {
  return {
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
        referenceUrl: `https://github.com/octocat/${repoName}`,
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
        referenceUrl: `https://github.com/octocat/${repoName}`,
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
        referenceUrl: `https://github.com/octocat/${repoName}/issues`,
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
}

describe('Real Node HTTP /api/analyze lifecycle & cancellation', () => {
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

  it('does not abort AI generation after normal POST body completion and survives single-client disconnect on shared inflight', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.GEMINI_API_KEY = 'gem-test';
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;

    let geminiAborted = false;
    let geminiCalls = 0;
    let redisEvalCalls = 0;
    let gateGemini = false;
    let notifyGeminiStarted: (() => void) | null = null;
    let notifyThirdEval: (() => void) | null = null;
    let releaseGemini: (() => void) | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith('http://127.0.0.1:')) return realFetch(url, init);
        if (url.includes('redis.example')) {
          const body = JSON.parse(String(init?.body || '[]'));
          if (body[0] === 'EVAL') {
            redisEvalCalls += 1;
            if (redisEvalCalls === 3) notifyThirdEval?.();
            return Response.json({ result: [1, 'ok', 1, 1] });
          }
          return Response.json({ result: 1 });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          geminiCalls += 1;
          if (gateGemini) {
            notifyGeminiStarted?.();
            await new Promise<void>((resolve, reject) => {
              releaseGemini = resolve;
              init?.signal?.addEventListener('abort', () => {
                geminiAborted = true;
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            });
          }
          const payload = makeValidAi(gateGemini ? 'Http-Test-Repo-Shared' : 'Http-Test-Repo');
          return Response.json({
            candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: 'STOP' }],
          });
        }
        if (url.includes('/repos/octocat/Http-Test-Repo') && !url.includes('/commits') && !url.includes('/contributors') && !url.includes('/issues') && !url.includes('/pulls') && !url.includes('/releases') && !url.includes('/readme') && !url.includes('/contents')) {
          const repoName = url.includes('Http-Test-Repo-Shared') ? 'Http-Test-Repo-Shared' : 'Http-Test-Repo';
          return Response.json({
            owner: { login: 'octocat' },
            name: repoName,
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

      // 2. Deterministic shared inflight: reqA enters Gemini, reqB joins, reqA aborts, reqB completes
      gateGemini = true;
      geminiCalls = 0;
      const geminiStarted = new Promise<void>((resolve) => {
        notifyGeminiStarted = resolve;
      });
      const thirdEvalSeen = new Promise<void>((resolve) => {
        notifyThirdEval = resolve;
      });
      const acA = new AbortController();
      const reqA = realFetch(url, {
        method: 'POST',
        signal: acA.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Http-Test-Repo-Shared' }),
      }).catch((e) => e);
      await geminiStarted;
      const reqB = realFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'octocat/Http-Test-Repo-Shared' }),
      });
      await thirdEvalSeen;
      await new Promise<void>((r) => setImmediate(r));
      await new Promise<void>((r) => setImmediate(r));
      acA.abort();
      const outA = await reqA;
      releaseGemini?.();
      const outB = await reqB;
      expect(outA?.name === 'AbortError' || (outA as Response)?.status === 200).toBe(true);
      expect(outB.status).toBe(200);
      const dataB = (await outB.json()) as any;
      expect(dataB.mode).toBe('ai');
      expect(dataB.intelligence.provenance.provider).toBe('gemini');
      expect(geminiCalls).toBe(1);
      expect(geminiAborted).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
