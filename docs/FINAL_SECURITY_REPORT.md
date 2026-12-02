# Vigilwick — Final Security Report

- **OAuth & Session Security**: S256 PKCE, random 256-bit `state`, separate `HttpOnly` `vw_flow` cookie, atomic Redis `GETDEL`, empty `scope` enforcement, AES-256-GCM token encryption (`TOKEN_ENCRYPTION_KEY`), HMAC-SHA256 session keys (`SESSION_SECRET`), `HttpOnly`/`SameSite=Lax`/`Secure` (HTTPS) cookies, session rotation on login, origin + `X-Vigilwick-Action: 1` CSRF guard, and GitHub token revocation on disconnect.
- **Private Repository Prevention**: `server/index.mjs` rejects `repo.private === true` with HTTP 404 before collecting commits/issues/README.
- **AI Security & Distributed Cost Control**:
  - `/api/analyze` accepts only `{ slug }`, fetches canonical public evidence server-side, and recomputes reading/heuristic via `server/core-bundle.mjs`.
  - `AI_PAID_ENABLED` defaults to `false`; when enabled, `server/ai/quota.mjs` enforces single-round-trip **atomic Upstash Redis Lua `EVAL` (`INCR` + conditional `EXPIRE`)** quotas (`vw:q:user:*`, `vw:q:guest:*`, `vw:q:global:*`) and fails safely into deterministic mode if Redis is unavailable.
  - OpenAI `insufficient_quota` / `credit_balance_exhausted` responses are classified as non-transient `BILLING_ERROR` (skipped without retries; circuit breaker opened).
  - Guest IP extraction prioritizes Vercel-trusted headers (`x-vercel-forwarded-for`, `x-real-ip`, `socket.remoteAddress`) over raw `x-forwarded-for`.
  - Untrusted GitHub text is HTML-escaped (`html.ts`), control-char stripped (`sanitizeText`), and delimited in `<UNTRUSTED_REPO_EVIDENCE>`. `validateAndMergeAnalysis` rejects fabricated URLs or file paths.
- **Dependency & Bundle Audit**: `npm audit` reported **0 vulnerabilities**; `failover.test.ts` verifies no AI/GitHub secrets appear in `dist/assets/`.
