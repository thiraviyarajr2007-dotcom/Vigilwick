# Vigilwick — Final Test Report

## 1. Automated Vitest Suite (`npm test`)
- **Result**: **10 test files, 107 tests passed** (0 skipped, 0 relaxed assertions).
  - `src/core/__tests__/reading.test.ts`: 35 passed
  - `server/ai/__tests__/failover.test.ts`: 15 passed (mocked providers + `dist/` secret scan)
  - `src/core/__tests__/vigil.test.ts`: 13 passed
  - `src/core/__tests__/properties.test.ts`: 12 passed
  - `server/__tests__/quota.test.ts`: 8 passed (atomic Redis Lua `EVAL` quota, Redis fail-safe, `AI_PAID_ENABLED`, private repo 404, cross-user cache isolation, full `/api/analyze` OpenAI `credit_balance_exhausted` -> Gemini failover without retry)
  - `src/core/__tests__/evaluation.test.ts`: 7 passed
  - `src/io/__tests__/github.test.ts`: 6 passed (slug parsing, HTML 404 fall-through, JSON 404/429, vitalityBreakdown)
  - `server/__tests__/auth.test.ts`: 4 passed (mocked GitHub OAuth & Redis)
  - `src/io/__tests__/zip.test.ts`: 4 passed
  - `src/core/__tests__/recency.test.ts`: 3 passed

## 2. Build, Hygiene & Lighthouse
- `npm run build` (`tsc --noEmit && rolldown ... && vite build`): **Passed** (`server/core-bundle.mjs` 42.17 kB, `dist/assets/index-BJcYJ-cN.css` 35.45 kB, `dist/assets/index-BhnTBjmw.js` 338.16 kB).
- `npm audit`: **0 vulnerabilities**.
- `git diff --check`: **Passed**.
- `lighthouse`: Not installed locally (`LIGHTHOUSE_NOT_INSTALLED`).

## 3. Browser E2E (`npm run test:e2e`, Playwright Chromium)
- Executed against `node server/index.mjs` serving `dist/` (`AI_PAID_ENABLED=false`, `reducedMotion: 'reduce'`):
  - `/api/health` 200, unconfigured OAuth 503, CSRF logout 403, invalid session, forged `/api/analyze` 400
  - Threshold guest state, inline validation, `?auth=denied` notice
  - Reading (`github/hub` -> `mislav/hub`), Testimony keyboard navigation (`Tab`/`Enter`) & landmark/aria-live semantics
  - Touch target `>= 44×44` & touch tap on `#hold`, fresh-browser share-link recipient
  - Vigil pause/resume & release, Certificate, 3-file Revival Kit ZIP download (`TRIAGE.md`, `.github/workflows/revive.yml`, `MAINTENANCE.md`), Archive, Share link restoration
  - **5 viewports** (`1440×900`, `1280×800`, `768×1024`, `390×844`, `360×800`): **0 horizontal overflow**, navigation visible, **0 console/page errors**
  - Sanitized screenshots saved in `docs/evidence/screenshots/`.
