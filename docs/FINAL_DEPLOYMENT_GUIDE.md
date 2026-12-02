# Vigilwick — Final Deployment & Rollback Guide

## Deployment Procedure

1. Verify local checks pass:
   - `npm run build`
   - `npm test`
   - `npm run test:e2e`
   - `npm audit --audit-level=moderate`
   - `git diff --check`
2. Stage only approved application, test, and documentation files (never `.env`, `.env.local`, or scratch artifacts).
3. Commit and push to `main` (never force-push):
   - `git push origin main`
4. Verify Vercel Production deployment (`https://vigilwick.vercel.app/`) reaches `Ready`:
   - `GET /api/health` -> `ok: true`, `oauthConfigured: true`, `ai.distributedQuotaConfigured: true`, `ai.deterministicFallback: true`
   - `GET /api/auth/session` -> `configured: true`
   - `GET /api/github?slug=octocat%2FHello-World` -> HTTP `200`

## Rollback Procedure

- **Vercel Instant Rollback:** In Vercel Deployments, select the previous verified `Ready` deployment (`CwY28CrcMom2nMJLkdgY7vN6NvmQ` on commit `260698fb80ed4c9f780684f3f5d25274b328de11`) and click **Promote to Production**.
- **Emergency AI Kill Switch:** Set `AI_PAID_ENABLED=false` in Vercel Production and redeploy to force deterministic heuristic mode with zero external AI calls.
