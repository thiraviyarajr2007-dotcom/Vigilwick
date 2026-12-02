# Vigilwick — Final Security Report

## Security Architecture

- **GitHub OAuth:** Authorization Code flow with S256 PKCE, CSRF-protected state cookies, and `X-Vigilwick-Action: 1` header enforcement on state-changing auth POST endpoints (`/api/auth/logout`, `/api/auth/disconnect`).
- **Session & Token Isolation:** Upstash Redis-backed encrypted sessions (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`); OAuth tokens never leave the server or appear in client bundles (`dist/assets/`).
- **Public-Only Repository Scope:** Server-side GitHub proxy enforces canonical public `owner/name` slug validation (`400` on malformed/extra fields) and rejects private repositories.
- **Atomic Distributed AI Quotas:** `server/ai/quota.mjs` uses a single atomic dual-key Lua `EVAL` script (`ATOMIC_DUAL_QUOTA_LUA`) checking both actor (`vw:q:user:*` / `vw:q:guest:*`, `3600s` TTL) and global (`vw:q:global:d:*`, `86400s` TTL) limits before committing either `INCR`. Fails closed into deterministic heuristic mode (`quota-unavailable`) if Redis is unconfigured or unreachable.
- **Safety Refusals & Citation Integrity:** `server/ai/router.mjs` never fails over across providers on safety refusals, and `server/ai/schema.mjs` rejects fabricated citations or invalid schemas.

## Security Checks

- `npm audit --audit-level=moderate`: **0 vulnerabilities**.
- `git diff --check`: **0 whitespace/conflict issues**.
- Secret scan: No API keys, OAuth secrets, Redis tokens, or session cookies exist in source files, `dist/` bundles, or documentation.

## Credential Rotation Advisory

Previously shared OAuth (`GITHUB_CLIENT_SECRET`), Redis (`UPSTASH_REDIS_REST_TOKEN`), session/encryption (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`), and AI provider keys should be rotated by the owner in Vercel Production when convenient. Rotating `SESSION_SECRET` / `TOKEN_ENCRYPTION_KEY` invalidates active OAuth sessions (users simply re-authenticate via GitHub).
