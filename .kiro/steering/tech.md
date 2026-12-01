---
inclusion: always
---

# Tech

## Stack

- **Vite** + **TypeScript** in `strict` mode, `noUncheckedIndexedAccess` on.
- **No UI framework.** Stitch exports plain HTML and CSS; vanilla DOM keeps that mapping one-to-one and keeps the bundle small.
- **Vitest** for unit tests, **fast-check** for property tests.
- **Plain CSS** with custom properties in `src/ui/theme.css`. No Sass, no Tailwind, no CSS-in-JS.
- Static build in `dist/`, deployable to any static host.

## Structural rules

1. `src/core/**` is pure: no DOM, no `window`, no `fetch`, no storage, no `Date.now()`. Time is always injected as an ISO date string. This is what makes the invariants testable.
2. `src/core/**` never imports from `src/ui/**`. `src/ui/**` may import from `src/core/**`.
3. One immutable store. State transitions return a new object; nothing mutates in place.
4. All I/O lives in `src/io/**` behind an interface, so tests use fixtures and never the network.
5. Dates are ISO `YYYY-MM-DD` calendar strings compared as civil dates. Never compare timestamps, never construct `Date` from a partial string.
6. User-controlled text reaches the DOM through `textContent` or `setAttribute` on a validated URL. `innerHTML` is forbidden for anything that came from the network or the visitor.
7. Any URL rendered as a link must be `https://github.com/...` and must have come from the snapshot. Reject anything else.

## Determinism

The scoring model is integer arithmetic only. No floating point in the vitality path, no `Math.random()`, no locale-dependent formatting. Given a snapshot and a `today` string, the output is byte-identical across machines.

## Budgets

- Initial JS ≤ 200 KB gzip. No dependency without a written reason in the spec.
- First meaningful paint ≤ 1.5 s on a cold static host.
- Fixture load ≤ 40 ms per repository.

## Testing floor

- `src/core/` line coverage ≥ 90 %, with every property in the spec implemented as a fast-check test.
- The eight metrics each get a hand-written boundary test (13/14/15 days, 29/30/31, 179/180, 364/365, 729/730).
- The quote-integrity property must fail loudly if someone introduces generated text.

## Accessibility

WCAG AA on text contrast, full keyboard operation, visible focus, `prefers-reduced-motion` honoured, and no state conveyed by the flame alone — every flame state has a text equivalent.
