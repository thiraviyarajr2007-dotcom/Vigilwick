/**
 * Bounded live GitHub API smoke test (separate from deterministic `npm run test:e2e`).
 * Usage:
 *   npm run test:e2e:live
 *   VIGILWICK_BASE_URL=https://vigilwick.vercel.app npm run test:e2e:live
 */
import assert from 'node:assert/strict';

const BASE_URL = (process.env.VIGILWICK_BASE_URL || 'https://vigilwick.vercel.app').replace(/\/$/, '');

async function main() {
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200, 'Expected /api/health 200');
  const health = await healthRes.json();
  assert.equal(health.ok, true);

  const okRes = await fetch(`${BASE_URL}/api/github?slug=${encodeURIComponent('octocat/Hello-World')}`);
  assert.equal(okRes.status, 200, 'Expected octocat/Hello-World 200');
  const okData = await okRes.json();
  assert.equal(okData.snapshot?.repo?.owner, 'octocat');

  const linuxRes = await fetch(`${BASE_URL}/api/github?slug=${encodeURIComponent('torvalds/linux')}`);
  assert.equal(linuxRes.status, 200, 'Expected torvalds/linux 200');
  const linuxData = await linuxRes.json();
  assert.equal(linuxData.snapshot?.collectionStatus?.commits?.status, 'truncated');

  const missRes = await fetch(
    `${BASE_URL}/api/github?slug=${encodeURIComponent('thiraviyarajr2007-dotcom/nonexistent-vigilwick-99999')}`,
  );
  assert.equal(missRes.status, 404, 'Expected nonexistent repository 404');

  console.log(
    JSON.stringify({
      ok: true,
      baseUrl: BASE_URL,
      healthOk: health.ok,
      oauthConfigured: health.oauthConfigured,
      distributedQuotaConfigured: health.ai?.distributedQuotaConfigured,
      paidEnabled: health.ai?.paidEnabled,
      helloWorldOwner: okData.snapshot?.repo?.owner,
      linuxCommitsStatus: linuxData.snapshot?.collectionStatus?.commits?.status,
      linuxContributorsStatus: linuxData.snapshot?.collectionStatus?.contributors?.status,
      missingStatus: missRes.status,
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
