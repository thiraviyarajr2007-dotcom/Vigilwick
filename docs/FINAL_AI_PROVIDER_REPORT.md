# Vigilwick — Final AI Provider & Quota Report

## Provider Priority & Production Status

Priority chain: **Groq Cloud (`openai/gpt-oss-120b`) -> OpenAI (`gpt-4o-mini`) -> xAI Grok (`grok-3-mini`) -> Google Gemini (`gemini-3.5-flash-lite`) -> Deterministic Heuristic (`vigilwick-rules-v1`)**.

- **Groq Cloud Integration (`server/ai/providers/groq.mjs`):**
  - Endpoint: `https://api.groq.com/openai/v1/chat/completions` (`GROQ_API_KEY`, `GROQ_MODEL=openai/gpt-oss-120b`, alternative `openai/gpt-oss-20b`).
  - Uses strict JSON Schema (`ANALYSIS_JSON_SCHEMA`), `max_completion_tokens: 3000`, `reasoning_effort: 'low'` for `openai/gpt-oss-*` models, and `validateAndMergeAnalysis` citation validation.
  - **Live Groq Smoke Test (`node server/smoke-test.mjs --provider=groq`):** Passed (`groq (openai/gpt-oss-120b): PASS | schema=2026-12-01.v3 | recs=3`); model discovery (`/openai/v1/models`) confirmed `openai/gpt-oss-120b` and `openai/gpt-oss-20b` available.
- **Production (`/api/health`):** `paidEnabled: false`, `distributedQuotaConfigured: true`, `deterministicFallback: true`; provider credentials remain unconfigured on Vercel Production until owner-approved secret entry in Vercel Dashboard.
- **Local Workspace `.env`:** Contains `GROQ_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, `GEMINI_API_KEY`, `GITHUB_TOKEN`, and model/timeout settings (values never logged or committed).

## Request Admission vs. Provider-Attempt Budgets

- **Configured Limits:** `AI_QUOTA_USER_HOURLY=10`, `AI_QUOTA_GUEST_HOURLY=3`, `AI_QUOTA_GLOBAL_DAILY=200`.
- **Request Admission (`server/index.mjs`):** When `AI_PAID_ENABLED=true` and repository evidence is complete, `checkDistributedAiQuota` runs one atomic dual-key Lua `EVAL` admission check before calling `aiRouter.analyze`.
- **Provider-Attempt Budget (`server/ai/router.mjs`):**
  - **Cache hits & shared in-flight requests:** Return before `onProviderAttempt` is called -> **0 extra provider-attempt quota units**.
  - **First provider attempt (`attemptIndex === 1`):** Covered by the initial admission unit.
  - **Retries and cross-provider fallbacks (`attemptIndex >= 2`):** Each additional provider attempt calls `checkDistributedAiQuota` via `onProviderAttempt`.
