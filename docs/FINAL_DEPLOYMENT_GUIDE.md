# Vigilwick — Final Deployment Guide

## Build & Vercel Configuration
- **Build Command**: `npm run build` (runs `tsc --noEmit`, builds `server/core-bundle.mjs` via Rolldown, and builds `dist/` via Vite).
- **Output Directory**: `dist`
- **Serverless Routing**: `vercel.json` rewrites `/api/:path*` to `/api/index` (`api/index.mjs` -> `server/index.mjs` `handler`).

## Required Production Environment Variables (Server-Only, No `VITE_` Prefix)
- `APP_URL=https://vigilwick.vercel.app`
- `GITHUB_CALLBACK_URL=https://vigilwick.vercel.app/api/auth/github/callback`
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- `SESSION_SECRET` (64 hex chars), `TOKEN_ENCRYPTION_KEY` (distinct 64 hex chars)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- Optional: `GITHUB_TOKEN`, `AI_PAID_ENABLED=false` (set `true` only after Redis & provider budgets are ready), `OPENAI_API_KEY`, `XAI_API_KEY`, `GEMINI_API_KEY`, `AI_QUOTA_USER_HOURLY=10`, `AI_QUOTA_GUEST_HOURLY=3`, `AI_QUOTA_GLOBAL_DAILY=200`.

## Authorized Deployment & Live Verification Gate
1. Approve and run `git add -A && git commit` and `git push origin main`.
2. Trigger Redeploy in Vercel Dashboard.
3. Verify live: `GET /api/health` (200 JSON), `GET /api/github?slug=octocat/Hello-World` (200), `GET /api/github?slug=nonexistent/repo-xyz` (404 JSON), GitHub OAuth sign-in, refresh persistence, logout, and disconnect.
