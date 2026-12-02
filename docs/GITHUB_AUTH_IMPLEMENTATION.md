# GitHub authentication implementation

## Architecture

Vite renders the existing Vigilwick interface. `api/index.mjs` exposes the shared Node handler through Vercel; `vercel.json` routes `/api/*` to it. Locally, `npm run server` starts the same handler on port 8787 and Vite proxies `/api` to that port. The browser only receives safe profile fields and public repository snapshots. `server/ai/router.mjs` retains OpenAI → xAI Grok → Gemini → deterministic fallback.

`server/auth.mjs` implements GitHub's authorization code flow with S256 PKCE, a random state and a separate HttpOnly browser nonce. Flow records have a ten minute TTL in Redis and are consumed with atomic `GETDEL`; authorization codes are exchanged only after state and nonce validation. A new 256 bit session ID is created after login; its HMAC keyed lookup points to an encrypted token and safe profile in Redis for seven days. AES-256-GCM encrypts the OAuth token with a separately configured key. Login rotates the previous session. Cookie: HttpOnly, SameSite=Lax, Secure on HTTPS. POST logout/disconnect requires the exact APP_URL origin and a custom same-origin header. Logout deletes the session. Disconnect revokes the token with GitHub and then deletes the session; if revocation fails, it reports failure and preserves the session for retry.

No OAuth scopes are requested: GitHub documents that this grants read-only access to public information. Existing GitHub grants with extra scopes are rejected when token exchange reports nonempty scopes. Create a fresh OAuth app for this integration to avoid older grants. GitHub OAuth scopes cannot express public read-only access more finely; an optional service token should be a fine-grained read-only PAT with access to public repositories only. No private repository is returned even if a service token can read it.

`server/github-client.mjs` selects the session token first, then optional `GITHUB_TOKEN`, then unauthenticated public API. It never falls back after an authorization or rate-limit error. Public repo responses are cached for two minutes within one credential identity; in-flight requests deduplicate. Rate headers are tracked per identity, and `/api/github/rate-limit` requests GitHub's current rate endpoint. Calls time out in nine seconds and retry transient 5xx twice with jitter. Repository metadata is checked for `private` before the other requests. The snapshot collector uses three concurrent requests and fetches up to two pages of 100 for commits, contributors, issues and PRs; releases, README and root contents are requested separately. The existing analysis, vitality, testimony, certificate and revival computation consume this snapshot unchanged. Public readings and held fixtures continue to work for guests.

## Endpoints

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/auth/github` | Start official OAuth flow |
| GET | `/api/auth/github/callback` | Validate state/PKCE, exchange code, create session |
| GET | `/api/auth/session` | Safe profile and connection state only |
| POST | `/api/auth/logout` | Invalidate local session |
| POST | `/api/auth/disconnect` | Revoke OAuth token and invalidate session |
| GET | `/api/github/rate-limit` | GitHub rate data for the selected credential |
| GET | `/api/github?slug=owner/name` | Public repository snapshot |

## Changed files and dependencies

Created `server/auth.mjs`, `server/github-client.mjs`, `api/index.mjs`, `vercel.json`, `server/__tests__/auth.test.ts`, this document and `docs/GITHUB_AUTH_MANUAL_SETUP.md`. Modified `server/index.mjs`, `src/io/github.ts`, `src/ui/screens/threshold.ts`, `src/ui/theme.css`, `.env.example`. No npm runtime dependency was added. Durable Upstash Redis REST or a compatible Redis REST service is required for connected sessions and OAuth flow state; Vercel function memory is not used for persistence. Guest reads work without OAuth configuration.

## Verification as of 2026-12-02

- `npm test`: 8 files, 93 tests passed. Four new tests mock GitHub and Redis to verify S256/empty scope, encrypted persistence, one-time state, nonce rejection, disconnect revocation, and credential/rate isolation.
- `npm run build`: TypeScript check and Vite production build passed.
- Browser E2E was attempted but Chromium was missing; the Playwright download returned HTTP 403 and the system Chromium wrapper had no executable. Real GitHub login and production Vercel function behavior have **not** been verified. No OAuth client credentials or Redis instance were supplied. No deployment was performed.

## Limits

- Analysis includes at most 200 records per paginated collection. A repository with more activity receives a bounded sample.
- Rate information is fetched when the threshold screen loads, not polled. It may change after the user makes requests; refresh the screen for current data.
- Redis REST endpoint must support atomic `GETDEL` and `SET ... EX`. Session expiry is fixed at seven days. If GitHub issues an expiring token, the session requires reauthentication when that token expires; refresh-token support is not implemented and `offline_access` is not requested.
- Browser and live OAuth tests require the manual setup below. The source is left uncommitted and undeployed as requested.
