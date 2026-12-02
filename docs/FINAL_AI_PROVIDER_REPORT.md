# Vigilwick — Final AI Provider & Quota Report

## Provider Priority & Production Status

Priority chain: **OpenAI (`gpt-4o-mini`) -> xAI Grok (`grok-3-mini`) -> Google Gemini (`gemini-3.5-flash-lite`) -> Deterministic Heuristic (`vigilwick-rules-v1`)**.

- **Production (`/api/health`):** `paidEnabled: false`, `distributedQuotaConfigured: true`, `deterministicFallback: true`; all three provider `configured` flags are `false` on Vercel Production.
- **Local Workspace `.env`:** Contains `OPENAI_API_KEY`, `XAI_API_KEY`, `GEMINI_API_KEY`, `GITHUB_TOKEN`, and timeout/model settings (values not logged). Previously observed account statuses: OpenAI `429 credit_balance_exhausted`, Grok `403`, Gemini `gemini-3.5-flash-lite` structured smoke test passed.

## Request Admission vs. Provider-Attempt Budgets

- **Configured Limits:** `AI_QUOTA_USER_HOURLY=10`, `AI_QUOTA_GUEST_HOURLY=3`, `AI_QUOTA_GLOBAL_DAILY=200`.
- **Request Admission (`server/index.mjs`):** When `AI_PAID_ENABLED=true` and repository evidence is complete, `checkDistributedAiQuota` runs one atomic dual-key Lua `EVAL` admission check before calling `aiRouter.analyze`.
- **Provider-Attempt Budget (`server/ai/router.mjs`):**
  - **Cache hits & shared in-flight requests:** Return before `onProviderAttempt` is called -> **0 extra provider-attempt quota units**.
  - **First provider attempt (`attemptIndex === 1`):** Covered by the initial admission unit.
  - **Retries and cross-provider fallbacks (`attemptIndex >= 2`):** Each additional provider attempt calls `checkDistributedAiQuota` via `onProviderAttempt`, consuming 1 unit per retry/fallback so bounded retries (`AI_MAX_RETRIES=1`) and fallbacks cannot bypass hourly/daily budgets.
