/**
 * Live Upstash Redis integration test for ATOMIC_DUAL_QUOTA_LUA and quota accounting.
 * Uses uniquely namespaced temporary keys (`vw:q:it:<runId>:*`) with short TTLs
 * and cleans up every test-owned key in `finally`. Never touches production keys.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ATOMIC_DUAL_QUOTA_LUA, checkDistributedAiQuota } from '../ai/quota.mjs';
import { createAiRouter } from '../ai/router.mjs';
import { analyzeRepository, computeReading } from '../core-bundle.mjs';

const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, '');
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

if (!url || !token) {
  console.log('SKIPPED: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required.');
  process.exit(0);
}

async function upstash(...args) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
  assert.equal(res.ok, true, `Upstash HTTP error: ${res.status}`);
  const data = await res.json();
  assert.equal(data.error, undefined, `Upstash command error: ${data.error}`);
  return data.result;
}

const runId = randomUUID().slice(0, 8);
const actor1Key = `vw:q:it:${runId}:actor1`;
const actor2Key = `vw:q:it:${runId}:actor2`;
const actor3Key = `vw:q:it:${runId}:actor3`;
const globalKey = `vw:q:it:${runId}:global`;
const createdKeys = [actor1Key, actor2Key, actor3Key, globalKey];

try {
  // 1 & 2. Actual Lua EVAL + Concurrent admission requests (actorLimit=2, globalLimit=3)
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () =>
      upstash('EVAL', ATOMIC_DUAL_QUOTA_LUA, 2, actor1Key, globalKey, 30, 2, 60, 3),
    ),
  );
  const allowed = concurrent.filter((r) => Number(r[0]) === 1);
  const rejected = concurrent.filter((r) => Number(r[0]) === 0);
  assert.equal(allowed.length, 2, 'Exactly 2 concurrent requests should be admitted');
  assert.equal(rejected.length, 3, 'Exactly 3 concurrent requests should be rejected');
  assert.ok(
    rejected.every((r) => r[1] === 'actor-quota-exceeded'),
    'Rejected requests must report actor-quota-exceeded',
  );

  // 3 & 4. Rejected actor requests MUST NOT consume global quota
  const globalAfterActorExhaustion = Number(await upstash('GET', globalKey));
  assert.equal(globalAfterActorExhaustion, 2, 'Global counter must stay at 2 after actor rejections');

  // 5. Multiple independent client instances + global quota exhaustion
  const actor2First = await upstash('EVAL', ATOMIC_DUAL_QUOTA_LUA, 2, actor2Key, globalKey, 30, 2, 60, 3);
  assert.equal(Number(actor2First[0]), 1, 'Second actor first request should succeed (global=3/3)');
  assert.equal(Number(actor2First[3]), 3);

  const actor3GlobalRejected = await upstash('EVAL', ATOMIC_DUAL_QUOTA_LUA, 2, actor3Key, globalKey, 30, 2, 60, 3);
  assert.equal(Number(actor3GlobalRejected[0]), 0, 'Third actor should be rejected when global=3/3');
  assert.equal(actor3GlobalRejected[1], 'global-quota-exceeded');
  const actor3Val = await upstash('GET', actor3Key);
  assert.equal(actor3Val, null, 'Global-rejected request must not create actor3 counter');

  // 6. Actual TTL behavior
  const ttlActor1 = Number(await upstash('TTL', actor1Key));
  const ttlGlobal = Number(await upstash('TTL', globalKey));
  assert.ok(ttlActor1 > 0 && ttlActor1 <= 30, `Expected actor TTL in (0, 30], got ${ttlActor1}`);
  assert.ok(ttlGlobal > 0 && ttlGlobal <= 60, `Expected global TTL in (0, 60], got ${ttlGlobal}`);

  // 7. Redis failure behavior (fail-closed deterministic)
  const failed = await checkDistributedAiQuota({
    env: { UPSTASH_REDIS_REST_URL: 'https://127.0.0.1:1', UPSTASH_REDIS_REST_TOKEN: 'invalid' },
    userId: 'test-fail',
  });
  assert.equal(failed.allowed, false);
  assert.equal(failed.reason, 'quota-unavailable');

  // 8. Provider retry and fallback accounting via createAiRouter + live Lua EVAL
  const snapshot = {
    capturedAt: new Date().toISOString(),
    repo: {
      owner: 'octocat',
      name: 'Hello-World',
      description: 'My first repository on GitHub!',
      stars: 100,
      forks: 20,
      openIssues: 1,
      license: 'MIT',
      createdAt: '2011-01-26T19:01:12Z',
      pushedAt: new Date().toISOString(),
      defaultBranch: 'master',
      archived: false,
      topics: [],
    },
    commits: [],
    contributors: [],
    issues: [],
    pulls: [],
    releases: [],
    readme: 'Hello World',
    rootFiles: ['README'],
    collectionStatus: {
      commits: { count: 0, complete: true, status: 'ok' },
      contributors: { count: 0, complete: true, status: 'ok' },
      issues: { count: 0, complete: true, status: 'ok' },
      pulls: { count: 0, complete: true, status: 'ok' },
      releases: { count: 0, complete: true, status: 'ok' },
      readme: { count: 1, complete: true, status: 'ok' },
      rootFiles: { count: 1, complete: true, status: 'ok' },
    },
  };
  const reading = computeReading(snapshot);
  const heuristic = analyzeRepository(reading);

  const retryActorKey = `vw:q:it:${runId}:retry-actor`;
  const retryGlobalKey = `vw:q:it:${runId}:retry-global`;
  createdKeys.push(retryActorKey, retryGlobalKey);

  let attemptCalls = 0;
  const router = createAiRouter({
    env: {
      OPENAI_API_KEY: 'sk-test-1',
      XAI_API_KEY: 'xai-test-1',
      AI_MAX_RETRIES: '1',
      AI_REQUEST_TIMEOUT_MS: '2000',
      AI_TOTAL_TIMEOUT_MS: '5000',
    },
    fetchImpl: async (reqUrl) => {
      if (String(reqUrl).includes('openai.com')) {
        return new Response(JSON.stringify({ error: { message: 'rate limit' } }), { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  postureSummary: 'Active sample repository with clean baseline.',
                  observedFacts: ['README is present.'],
                  inferredProblems: ['Baseline checks could be expanded.'],
                  unknowns: ['Private maintainer plans are unknown.'],
                  recommendations: [
                    {
                      problem: 'No automated tests detected in root files',
                      evidence: 'rootFiles: README',
                      action: 'Add a baseline test runner.',
                      referenceLabel: 'Repo',
                      referenceUrl: 'https://github.com/octocat/Hello-World',
                      files: ['README'],
                      skills: ['Testing'],
                      effort: 'Low (1h)',
                      benefit: 'Prevents regressions.',
                      acceptanceCriteria: ['Tests pass in CI'],
                      verificationSteps: ['Run npm test'],
                      risks: ['None'],
                    },
                    {
                      problem: 'Missing release cadence',
                      evidence: 'No releases recorded',
                      action: 'Tag an initial release.',
                      referenceLabel: 'Releases',
                      referenceUrl: 'https://github.com/octocat/Hello-World/releases',
                      files: ['README'],
                      skills: ['Release'],
                      effort: 'Low (30m)',
                      benefit: 'Clear versioning.',
                      acceptanceCriteria: ['Release published'],
                      verificationSteps: ['Check releases page'],
                      risks: ['None'],
                    },
                    {
                      problem: 'Documentation clarity',
                      evidence: 'Minimal README',
                      action: 'Document usage examples.',
                      referenceLabel: 'Repo',
                      referenceUrl: 'https://github.com/octocat/Hello-World',
                      files: ['README'],
                      skills: ['Documentation'],
                      effort: 'Low (30m)',
                      benefit: 'Improves onboarding.',
                      acceptanceCriteria: ['README updated'],
                      verificationSteps: ['Review README'],
                      risks: ['None'],
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    },
  });

  const aiRes = await router.analyze({
    snapshot,
    reading,
    heuristic,
    onProviderAttempt: async () => {
      attemptCalls += 1;
      const r = await upstash('EVAL', ATOMIC_DUAL_QUOTA_LUA, 2, retryActorKey, retryGlobalKey, 30, 5, 60, 10);
      return Number(r[0]) === 1;
    },
  });

  assert.equal(aiRes.mode, 'ai');
  assert.equal(aiRes.provenance.provider, 'grok');
  assert.equal(attemptCalls, 3, '2 OpenAI attempts (1 + 1 retry) + 1 Grok fallback = 3 quota units');
  assert.equal(Number(await upstash('GET', retryActorKey)), 3);
  assert.equal(Number(await upstash('GET', retryGlobalKey)), 3);

  console.log(
    JSON.stringify({
      ok: true,
      runId,
      concurrentAllowed: allowed.length,
      concurrentRejected: rejected.length,
      globalAfterActorExhaustion,
      ttlActor1,
      ttlGlobal,
      providerAttemptsConsumed: attemptCalls,
    }),
  );
} finally {
  await upstash('DEL', ...createdKeys);
}
