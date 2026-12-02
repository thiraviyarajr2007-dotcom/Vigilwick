import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkDistributedAiQuota } from '../ai/quota.mjs';
import { createGithubClient } from '../github-client.mjs';
import { handler } from '../index.mjs';

class ResStub {
  statusCode = 0;
  headers: Record<string, any> = {};
  body = '';
  writeHead(status: number, headers: Record<string, string>) {
    this.statusCode = status;
    Object.assign(this.headers, headers);
  }
  setHeader(name: string, value: any) {
    this.headers[name] = value;
  }
  getHeader(name: string) {
    return this.headers[name];
  }
  end(chunk?: string) {
    if (chunk) this.body += chunk;
  }
}

describe('Distributed Upstash Redis AI quota', () => {
  it('fails safely when Redis is unconfigured', async () => {
    const res = await checkDistributedAiQuota({ env: {}, clientIp: '1.2.3.4' });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('quota-unconfigured');
  });

  it('fails safely when Redis throws or returns HTTP 500', async () => {
    const res = await checkDistributedAiQuota({
      env: { UPSTASH_REDIS_REST_URL: 'https://redis.example', UPSTASH_REDIS_REST_TOKEN: 'tok' },
      fetchImpl: async () => new Response('err', { status: 500 }),
      clientIp: '1.2.3.4',
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('quota-unavailable');
  });

  it('enforces concurrent per-guest, per-user, and global limits atomically without leaking global quota on actor rejection', async () => {
    const counters = new Map<string, number>();
    const ttls = new Map<string, number>();
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const [cmd, _script, _numKeys, actorKey, globalKey, actorTtl, actorLimit, globalTtl, globalLimit] =
        JSON.parse(String(init?.body || '[]'));
      if (cmd === 'EVAL') {
        const actor = counters.get(actorKey) ?? 0;
        const global = counters.get(globalKey) ?? 0;
        if (actor >= Number(actorLimit)) {
          return Response.json({ result: [0, 'actor-quota-exceeded', actor, global] });
        }
        if (global >= Number(globalLimit)) {
          return Response.json({ result: [0, 'global-quota-exceeded', actor, global] });
        }
        const newActor = actor + 1;
        const newGlobal = global + 1;
        counters.set(actorKey, newActor);
        counters.set(globalKey, newGlobal);
        if (newActor === 1) ttls.set(actorKey, Number(actorTtl));
        if (newGlobal === 1) ttls.set(globalKey, Number(globalTtl));
        return Response.json({ result: [1, 'ok', newActor, newGlobal] });
      }
      return Response.json({ result: 1 });
    };
    const env = {
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'tok',
      AI_QUOTA_GUEST_HOURLY: '2',
      AI_QUOTA_USER_HOURLY: '5',
      AI_QUOTA_GLOBAL_DAILY: '3',
    };

    const [g1, g2, g3] = await Promise.all([
      checkDistributedAiQuota({ env, fetchImpl, clientIp: '9.9.9.9' }),
      checkDistributedAiQuota({ env, fetchImpl, clientIp: '9.9.9.9' }),
      checkDistributedAiQuota({ env, fetchImpl, clientIp: '9.9.9.9' }),
    ]);
    expect([g1.allowed, g2.allowed, g3.allowed].filter(Boolean)).toHaveLength(2);
    expect(g3.reason).toBe('actor-quota-exceeded');

    // BUG-001 verification: rejected g3 MUST NOT have incremented global counter (must still be 2, not 3!)
    const globalKey = Array.from(counters.keys()).find((k) => k.startsWith('vw:q:global:'));
    expect(counters.get(globalKey!)).toBe(2);

    // Different user can still use the 3rd global slot
    const u1 = await checkDistributedAiQuota({ env, fetchImpl, userId: '42', clientIp: '9.9.9.9' });
    expect(u1.allowed).toBe(true);
    expect(counters.get(globalKey!)).toBe(3);

    // 4th total call hits global-quota-exceeded without incrementing user 43's actor counter
    const u2 = await checkDistributedAiQuota({ env, fetchImpl, userId: '43', clientIp: '9.9.9.9' });
    expect(u2.allowed).toBe(false);
    expect(u2.reason).toBe('global-quota-exceeded');
    const user43Key = Array.from(counters.keys()).find((k) => k.includes('vw:q:user:43'));
    expect(user43Key).toBeUndefined();

    // Verify TTLs (3600s for hourly actor, 86400s for daily global)
    const ttlValues = Array.from(ttls.values());
    expect(ttlValues).toContain(3600);
    expect(ttlValues).toContain(86400);
  });
});

describe('Server /api/analyze & /api/github security contracts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AI_PAID_ENABLED;
  });

  it('rejects client-supplied snapshot/heuristic payloads on /api/analyze', async () => {
    const req: any = {
      method: 'POST',
      url: '/api/analyze',
      headers: {},
      socket: { remoteAddress: '10.0.0.1' },
      on(ev: string, cb: (arg?: any) => void) {
        if (ev === 'data') cb(Buffer.from(JSON.stringify({ slug: 'octocat/Hello-World', heuristic: { forged: true } })));
        if (ev === 'end') cb();
      },
    };
    const res = new ResStub();
    await handler(req, res as any);
    expect(res.statusCode).toBe(400);
  });

  it('keeps /api/analyze in deterministic mode when AI_PAID_ENABLED is not true', async () => {
    process.env.AI_PAID_ENABLED = 'false';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/repos/octocat/Hello-World')) {
          return Response.json({
            owner: { login: 'octocat' },
            name: 'Hello-World',
            private: false,
            archived: false,
            stargazers_count: 100,
            default_branch: 'main',
            created_at: '2020-01-01',
            pushed_at: '2026-01-01',
          });
        }
        return Response.json([]);
      }),
    );

    const req: any = {
      method: 'POST',
      url: '/api/analyze',
      headers: {},
      socket: { remoteAddress: '10.0.0.2' },
      on(ev: string, cb: (arg?: any) => void) {
        if (ev === 'data') cb(Buffer.from(JSON.stringify({ slug: 'octocat/Hello-World' })));
        if (ev === 'end') cb();
      },
    };
    const res = new ResStub();
    await handler(req, res as any);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.mode).toBe('heuristic');
    expect(body.paidDisabled).toBe(true);
  });

  it('rejects private repositories with 404 even when GitHub returns private: true', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          owner: { login: 'org' },
          name: 'secret-repo',
          private: true,
          archived: false,
          stargazers_count: 1,
          default_branch: 'main',
          created_at: '2020-01-01',
          pushed_at: '2026-01-01',
        }),
      ),
    );
    const req: any = {
      method: 'GET',
      url: '/api/github?slug=org/secret-repo',
      headers: {},
      socket: { remoteAddress: '10.0.0.3' },
    };
    const res = new ResStub();
    await handler(req, res as any);
    expect(res.statusCode).toBe(404);
  });

  it('isolates cached GitHub responses across different user credentials', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: true }, { headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await createGithubClient('tok-user-a', 'user:101').request('/repos/org/cache-iso');
    await createGithubClient('tok-user-b', 'user:202').request('/repos/org/cache-iso');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails over OpenAI credit_balance_exhausted without retry -> skips Grok -> Gemini succeeds on /api/analyze', async () => {
    process.env.AI_PAID_ENABLED = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
    process.env.OPENAI_API_KEY = 'sk-test';
    process.env.GEMINI_API_KEY = 'gem-test';
    delete process.env.GROQ_API_KEY;
    delete process.env.XAI_API_KEY;

    let openAiCalls = 0;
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
          referenceUrl: 'https://github.com/octocat/Hello-World-Failover',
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
          referenceUrl: 'https://github.com/octocat/Hello-World-Failover',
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
          referenceUrl: 'https://github.com/octocat/Hello-World-Failover/issues',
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

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('redis.example')) {
          const body = JSON.parse(String(init?.body || '[]'));
          if (body[0] === 'EVAL') return Response.json({ result: [1, 'ok', 1, 1] });
          return Response.json({ result: 1 });
        }
        if (url.includes('api.openai.com')) {
          openAiCalls += 1;
          return new Response(
            JSON.stringify({ error: { code: 'credit_balance_exhausted', type: 'insufficient_quota' } }),
            { status: 429, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return Response.json({
            candidates: [{ content: { parts: [{ text: JSON.stringify(validAi) }] }, finishReason: 'STOP' }],
          });
        }
        if (url.endsWith('/repos/octocat/Hello-World-Failover')) {
          return Response.json({
            owner: { login: 'octocat' },
            name: 'Hello-World-Failover',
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

    const req: any = {
      method: 'POST',
      url: '/api/analyze',
      headers: {},
      socket: { remoteAddress: '10.0.0.55' },
      on(ev: string, cb: (arg?: any) => void) {
        if (ev === 'data') cb(Buffer.from(JSON.stringify({ slug: 'octocat/Hello-World-Failover' })));
        if (ev === 'end') cb();
      },
    };
    const res = new ResStub();
    await handler(req, res as any);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.mode).toBe('ai');
    expect(body.intelligence.provenance.provider).toBe('gemini');
    expect(openAiCalls).toBe(1); // Non-transient billing error: never retried!

    // Verify per-provider-attempt quota was incremented via 1 atomic dual-key EVAL per attempt (admission + Gemini fallback = 2)
    const evalCalls = (globalThis.fetch as any).mock.calls.filter((c: any[]) => String(c[0]).includes('redis.example'));
    expect(evalCalls.length).toBe(2);

    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });
});
