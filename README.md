# Vigilwick

**A vigil for abandoned software — and an evidence-grounded path to revival or respectful interment.**

Vigilwick reads a public GitHub repository's history from real records — commits, departing maintainers, unresolved issues, stale pull requests, releases, README notices, and root build files — and lets the repository testify in its own words before helping contributors decide whether it should be revived, stabilized, migrated, or preserved as-is.

Entry for **Kiroween 2026**, Resurrection category.

---

## Quick Start

```bash
npm install
npm run dev      # Vite frontend (http://localhost:5173)
npm test         # Unit, property-based, evaluation & failover tests (89 tests)
npm run test:e2e # Playwright browser end-to-end verification
npm run build    # TypeScript check + production bundle in dist/
```

### Multi-Provider AI & Server-Side Proxy

Vigilwick works 100% offline for its 6 held exemplars and works against the public GitHub REST API without a backend. Running the Node server (`npm run server`) enables server-side GitHub caching, optional `GITHUB_TOKEN` auth, and a **fixed-priority multi-provider AI failover chain**:

1. **OpenAI** (`OPENAI_API_KEY`, default `gpt-4o-mini`) — Primary provider (`response_format: json_schema`, `strict: true`).
2. **xAI Grok** (`XAI_API_KEY`, default `grok-3-mini`) — Secondary provider; automatically skipped until `XAI_API_KEY` is configured (no code change required).
3. **Google Gemini** (`GEMINI_API_KEY`, default `gemini-3.5-flash-lite`) — Fallback provider (`responseMimeType: application/json`, `responseSchema`).
4. **Deterministic Intelligence** — Final offline safety net (`src/core/intelligence.ts`).

Copy `.env.example` to `.env` locally (never commit `.env`):

```bash
npm run server   # Serves /api/* and dist/ on port 8787
npm run smoke    # Local-only live connectivity smoke test (never prints keys)
```

---

## Architecture & Data Flow

| Layer | Responsibility |
|---|---|
| `src/core/` | Pure deterministic domain logic (zero DOM/network): metrics, 5-factor vitality breakdown, verdicts, cause inference, verbatim testimony selection, vigil state machine, evidence-grounded intelligence (`intelligence.ts`), and 3-file Revival Kit (`kit.ts`). |
| `src/io/` | GitHub REST client (`github.ts`, proxy-first with direct public fallback), `/api/analyze` client (`ai.ts`), `localStorage`/`sessionStorage` persistence (`storage.ts`), offline fixtures (`fixtures.ts`), and deterministic ZIP builder (`zip.ts`). |
| `src/ui/` | Six-act archival ledger UI, critically damped spring & pointer-capture hold physics (`spring.ts`, `hold.ts`), accessibility & reduced-motion/transparency/contrast support (`theme.css`). |
| `server/ai/` | Modular provider adapters (`providers/groq.mjs`, `providers/openai.mjs`, `providers/grok.mjs`, `providers/gemini.mjs`), failover `router.mjs` (priority `groq -> openai -> grok -> gemini`, circuit breaker, bounded retries, `Retry-After`, overall deadline), `schema.mjs` (JSON schema & URL/file citation guard), `cache.mjs` (bounded LRU + dedupe), and `errors.mjs`. |
| `server/index.mjs` | Zero-dependency Node HTTP server providing `/api/health`, `/api/github`, `/api/analyze`, rate limiting, and `dist/` static serving. |

---

## Security, Provenance & Cost Controls

- **Zero Credential Exposure**: All API keys and `GITHUB_TOKEN` live strictly server-side (`process.loadEnvFile` on `.env`/`.env.local`). Never use `VITE_` prefixes for secrets.
- **Untrusted Input & Citation Guard**: Repository text is HTML-escaped (`html.ts`), stripped of control characters (`sanitizeText`), and delimited in `<UNTRUSTED_REPO_EVIDENCE>`. `validateAndMergeAnalysis` rejects any AI-cited `referenceUrl` or `files` path not present in the captured snapshot.
- **Safety Refusals**: Policy/safety refusals do not trigger failover across providers.
- **Cost Controls**: Sequential (never parallel) provider calls, bounded evidence prompt budget, `max_tokens` / `maxOutputTokens` caps, per-IP rate limiting (60 req/min), concurrent request deduplication, and snapshot-hashed LRU caching (15m TTL for AI results, 60s TTL for deterministic fallback).
- **Provenance**: Every analysis records server-generated `mode`, `provider`, `model`, `snapshotId`, `analyzedAt`, `schemaVersion`, and `cacheStatus`.

---

## Testing & Hackathon Demo Workflow

- **Automated Tests**: `npm test` runs **123 tests across 14 suites** (unit, property-based `fast-check`, evidence-semantics, Groq Cloud primary & 4-provider failover/E2E, HTTP cancellation, and atomic Redis quota tests).
- **Browser E2E**: `npm run build` then `npm run test:e2e` runs Playwright across 5 viewports (`1440x900`, `1280x800`, `768x1024`, `390x844`, `360x800`), Threshold validation, guest-after-logout, Reading/outage fallback, Testimony keyboard nav, Vigil pause/resume & real `TouchEvent` long-press, Certificate PDF, Revival Kit ZIP, and share-link restoration.
- **GitHub OAuth & Redis Sessions**: Authorization Code + S256 PKCE flow (`/api/auth/github`, `/api/auth/github/callback`) with encrypted Upstash Redis sessions (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`) and CSRF-guarded logout/disconnect (`X-Vigilwick-Action: 1`).
- **Distributed AI Quotas**: Atomic dual-key Redis Lua `EVAL` (`server/ai/quota.mjs`) enforcing `AI_QUOTA_USER_HOURLY=10`, `AI_QUOTA_GUEST_HOURLY=3`, and `AI_QUOTA_GLOBAL_DAILY=200` with fail-closed deterministic fallback when `AI_PAID_ENABLED=false` or Redis is unavailable.
- **Scope & Limitations**: Public GitHub repositories only; massive repositories (e.g. `torvalds/linux`) use bounded commit pagination (200) and respect GitHub API contributor-list limits (`Partial GitHub sample` disclosure). Historical held exemplars (`mislav/hub`, etc.) are bundled offline for deterministic demonstration alongside live GitHub API readings.
- **Vercel Deployment**: See [docs/FINAL_DEPLOYMENT_GUIDE.md](docs/FINAL_DEPLOYMENT_GUIDE.md) and [docs/REMAINING_MANUAL_TASKS_FINAL.md](docs/REMAINING_MANUAL_TASKS_FINAL.md).

## Licence

MIT. See `LICENSE`.
