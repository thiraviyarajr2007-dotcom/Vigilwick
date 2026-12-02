# Vigilwick — Final Test Report

## 1. Automated Unit & Integration Tests (`npm test` / Vitest)

- **Result:** **14 test files passed, 123/123 tests passed** (mocked/local deterministic tests).
- Key suites:
  - `server/ai/__tests__/groq.test.ts` (6 tests): Groq Cloud primary priority (`groq -> openai -> grok -> gemini`), primary success, unconfigured skip, 401/403/429/network/timeout/schema/citation failover, 4-provider cascade, safety refusal non-bypass, shared in-flight, cancellation, and no `GROQ_API_KEY` in `dist/`.
  - `server/__tests__/quota.test.ts` (8 tests): Atomic dual-key Lua `EVAL` (`ATOMIC_DUAL_QUOTA_LUA`), `BUG-001` regression (actor-rejected requests do not increment global quota), global exhaustion, TTLs (`3600s` / `86400s`), fail-closed fallback.
  - `server/__tests__/ai-e2e.test.ts` (2 tests): Real Node HTTP `/api/analyze` failover from OpenAI `429 credit_balance_exhausted` and Grok `403` to Gemini, plus Redis quota rejection and Redis unavailability returning deterministic heuristic with 0 provider calls.
  - `server/__tests__/http-analyze.test.ts` (1 test): Real HTTP POST lifecycle, normal body completion not aborting AI generation, single-client disconnect not cancelling shared in-flight work.
  - `server/ai/__tests__/failover.test.ts` (15 tests): Priority order (`openai -> grok -> gemini -> deterministic`), schema/citation validation, 429 retry, timeout bounds, deduplication, cache provenance, safety refusal non-bypass, no secret leakage in `dist/`.
  - `src/core/__tests__/evidence-semantics.test.ts` (4 tests): Failed release history (`unknown` + `no release recorded`), sparse testimony disclosure, `lastCommitAt: null` counted as unknown rather than inactive, empty releases yielding `daysSinceRelease: null` with 0 penalty.
  - `src/core/__tests__/reading.test.ts` (35 tests), `properties.test.ts` (12 tests), `vigil.test.ts` (13 tests), `evaluation.test.ts` (7 tests), `recency.test.ts` (3 tests), `src/io/__tests__/github.test.ts` (6 tests), `zip.test.ts` (4 tests), `server/__tests__/auth.test.ts` (4 tests).

## 2. Live Upstash Redis Integration Test

- **Command:** `node server/__tests__/redis-live-integration.mjs` (against `https://large-gannet-234131.upstash.io` with isolated temporary keys `vw:q:it:<runId>:*` and automatic `DEL` cleanup).
- **Result:** **Passed** (`{"ok":true,"concurrentAllowed":2,"concurrentRejected":3,"globalAfterActorExhaustion":2,"ttlActor1":30,"ttlGlobal":60,"providerAttemptsConsumed":3}`).
- Verified: actual Lua `EVAL` execution, concurrent `Promise.all` admission, actor & global exhaustion, rejected actor leaving global at 2, actual `TTL` values, fail-closed Redis error handling, and 3-attempt retry/fallback quota accounting.

## 3. Playwright Browser & E2E Verification (`npm run test:e2e`)

- **Coverage (`e2e/verify.mjs`):**
  - API health, CSRF `403`, invalid session, forged `/api/analyze` `400`, OAuth denial notice.
  - Guest state, inline validation, reading/outage fallback, testimony keyboard nav, touch targets `>= 44px`.
  - Guest analysis after logout (`#github-logout` -> guest state restored -> `#/read/octocat/Hello-World` -> testimony -> vigil -> certificate + reload, never `about:blank`).
  - Real touch-context `TouchEvent` + `PointerEvent(touch)` long-press (`850ms+`) advancing `#hold` on mobile (`390x844`, `hasTouch: true`).
  - Certificate print PDF & Revival Kit ZIP (3 files).
  - 5-viewport (`1440x900`, `1280x800`, `768x1024`, `390x844`, `360x800`) x 6-screen responsive & zero horizontal overflow, zero console/page errors.
