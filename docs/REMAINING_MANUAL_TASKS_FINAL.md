# Vigilwick — Remaining Manual & Owner Actions

Only genuinely owner-controlled actions remain:

1. **Authorize & Push/Deploy Updated Code:**
   - Review the modified files (`server/ai/quota.mjs`, `src/core/*`, `src/ui/screens/reading.ts`, `index.html`, `e2e/verify.mjs`, tests, and `docs/`) and approve `git commit`, `git push origin main`, and Vercel production deployment.
2. **Optional Paid AI Activation (when ready):**
   - Add rotated, funded `OPENAI_API_KEY`, `XAI_API_KEY`, and/or `GEMINI_API_KEY` in Vercel Production Environment Variables.
   - Set `AI_PAID_ENABLED=true` only after confirming provider billing/credits.
3. **Credential Rotation (Recommended):**
   - Rotate previously shared `GITHUB_CLIENT_SECRET`, `UPSTASH_REDIS_REST_TOKEN`, `SESSION_SECRET`, and `TOKEN_ENCRYPTION_KEY` in Vercel/GitHub/Upstash dashboards.
4. **External Screen-Reader & Hardware Touch Spot Check:**
   - Optional NVDA/VoiceOver pass and physical phone touch check in production after deployment.
