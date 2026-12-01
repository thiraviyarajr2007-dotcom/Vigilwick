---
inclusion: always
---

# Structure

```
.kiro/
  specs/vigil-core/          requirements · design · tasks
  steering/                  product · tech · structure · design-language
  hooks/                     lint-on-save · test-core-on-save · log-session
  settings/mcp.json          Playwright server
docs/
  concept.md                 idea, scoring, demo script
  kiro-usage.md              running log of Kiro sessions
public/
  fixtures/*.json            six repository snapshots, committed
  fixtures/manifest.json     name, verdict label, captured date per fixture
src/
  core/                      PURE. no DOM, no network, no storage, no clock
    types.ts                 RepoSnapshot, Metrics, Verdict, Cause, Quote, VigilLog
    dates.ts                 calendar-day arithmetic between ISO date strings
    metrics.ts               snapshot -> Metrics
    verdict.ts               Metrics + today -> Verdict
    cause.ts                 Metrics -> Cause + evidence string
    vitality.ts              Metrics -> integer 0..100
    testimony.ts             snapshot -> Quote[] (selection only, never text)
    vigil.ts                 presence events + clock -> evidence state + log
    index.ts                 the only public surface of core
  io/                        everything impure
    github.ts                REST adapter, 6 requests, 8s timeout
    fixtures.ts              bundled snapshot loader
    storage.ts               localStorage with schemaVersion + migration
  ui/
    theme.css                tokens and primitives
    app.ts                   boot, store, subscription
    router.ts                hash routes
    screens/
      threshold.ts  reading.ts  testimony.ts  certificate.ts  archive.ts
    components/
      flame.ts  metrics-table.ts  provenance.ts
  main.ts
```

## Rules

1. **`core/` is pure.** Importing `document`, `window`, `localStorage`, `fetch`, `Date.now()` or `Math.random()` inside `src/core/` is a bug. Time arrives as a parameter: `compute(snapshot, today)`.
2. **One direction of dependency.** `main.ts → ui → core`. `io` is injected into `ui` at boot. Never `core → ui`, never `core → io`.
3. **One function per rule.** `verdict.ts` decides the verdict and nothing else. `cause.ts` decides the cause and nothing else. Do not merge them into a "reading" god-function; each must be testable alone.
4. **Quotes carry provenance or they do not render.** A `Quote` is `{ kind, text, at, author, url }`. There is no quote type without a `url`.
5. **Screens are functions, not classes.** Each screen exports `render(state): HTMLElement` and `mount(el, store): () => void` for the teardown of listeners and timers.
6. **Every timer is cancelled on unmount.** The vigil clock is the only repeating timer; a leaked interval in a screen is a bug.
7. **Fixtures are data, not code.** Anything in `public/fixtures/` must be a verbatim trimmed API response with `capturedAt` recorded.

## Definition of done for any task

- [ ] Types compile with `strict` and `noUncheckedIndexedAccess`
- [ ] Logic lives in `core/` and has a unit test
- [ ] Any new invariant has a fast-check property in `core/*.property.test.ts`
- [ ] No `innerHTML` with network or visitor data
- [ ] Keyboard path works
- [ ] Reduced-motion path works
- [ ] `npm run build` stays inside the 200 KB budget
