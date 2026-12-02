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
| `server/ai/` | Modular provider adapters (`providers/openai.mjs`, `providers/grok.mjs`, `providers/gemini.mjs`), failover `router.mjs` (circuit breaker, bounded retries, `Retry-After`, overall deadline), `schema.mjs` (JSON schema & URL/file citation guard), `cache.mjs` (bounded LRU + dedupe), and `errors.mjs`. |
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

- **Automated Tests**: `npm test` runs 89 tests across unit, property-based (`fast-check`), 6-case impact evaluation, and 15-case AI failover/security suites.
- **Browser E2E**: `npm run build` then `npm run test:e2e` runs Playwright across Threshold validation, Reading, Testimony, Vigil pause/resume, Certificate, Revival Kit ZIP download, share-link restoration, and mobile viewport.
- **Live Smoke Check**: `npm run smoke` tests configured providers with a minimal prompt without printing keys.

## Licence

MIT. See `LICENSE`.
