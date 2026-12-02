# Remaining Manual Tasks (Final)

All local engineering, HTTP cancellation fixes, 5-viewport × 6-screen responsive fixes, per-attempt Redis Lua quota tests, and Playwright E2E checks are complete. Only external deployment and live production checks remain:

1. **Vercel Environment Variables**: Confirm `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL=https://vigilwick.vercel.app/api/auth/github/callback`, `APP_URL=https://vigilwick.vercel.app`, `SESSION_SECRET` (64 hex), `TOKEN_ENCRYPTION_KEY` (distinct 64 hex), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AI_PAID_ENABLED=false`, `AI_QUOTA_USER_HOURLY=10`, `AI_QUOTA_GUEST_HOURLY=3`, `AI_QUOTA_GLOBAL_DAILY=200`.
2. **Authorize Commit, Push & Deploy**: Stage the reviewed release files (excluding `.env`, `node_modules/`, `dist/`), commit, push to `origin/main`, and redeploy on Vercel.
3. **Production Release Gate (`https://vigilwick.vercel.app/`)**: Verify `/api/health`, `/api/github`, 404 handling, real GitHub OAuth login, refresh persistence, logout, disconnect, live Redis persistence, and Lighthouse.
4. **Optional Paid AI Activation**: Keep `AI_PAID_ENABLED=false` until ready; resolve OpenAI billing credits / xAI Grok 403 access if you want primary/secondary providers active ahead of Gemini.
