# Design Document

## Feature: Vigilwick Enhancement

---

## Overview

Vigilwick is a finished, running application. This enhancement lifts fourteen areas from functional-but-rough to production quality before the hackathon deadline. The design preserves every existing architectural decision: vanilla TypeScript, Vite, Vitest + fast-check, the hash-router, the five-screen layout, the dark archival identity, and the pure-core / IO / UI separation. No rebuild, no new npm dependencies, no framework.

Each section below maps to one or more requirements, identifies which files change, and specifies the exact interface contract. The only new source files are `src/core/band.ts` and `src/core/timeline.ts`.

---

## Architecture

The existing three-layer separation is preserved and governs every change in this spec.

```
┌─────────────────────────────────────────────────────────┐
│  UI layer  (src/ui/)                                    │
│  DOM, events, animation, screen lifecycle               │
│  No business logic. No direct localStorage access.      │
├─────────────────────────────────────────────────────────┤
│  IO layer  (src/io/)                                    │
│  GitHub API, fixture loading, localStorage, ZIP         │
│  No DOM. Returns typed values only.                     │
├─────────────────────────────────────────────────────────┤
│  Core layer  (src/core/)                                │
│  Pure functions. No DOM. No fetch. No localStorage.     │
│  Same input always produces the same output.            │
└─────────────────────────────────────────────────────────┘
```

**Render lifecycle (unchanged):**

1. `hashchange` fires → `app.ts` increments `renderToken`
2. `app.ts` calls `teardown()` on the outgoing screen
3. `app.ts` calls `screen.mount(root)` on the incoming screen; `mount` returns a new teardown function
4. All event listeners, intervals, and animation frames registered by a screen are captured in that teardown closure

**Screen interface (unchanged):**

```typescript
interface Screen {
  body: Markup;      // server-rendered HTML string (via html`` tag)
  title: string;
  mount?(root: HTMLElement): (() => void) | void;
}
```

**Spring transition approach:**

All animated state changes use CSS custom-property-driven transitions, not JavaScript per-frame loops. A JS interaction adds or removes a CSS class; the transition runs entirely in the browser's compositor thread. The `mount()` function may set a timeout to remove a transient class, but it never drives coordinates frame-by-frame.

---

## Components and Interfaces

### 1. Spring-Based Interaction System (`src/ui/theme.css`, `src/ui/app.ts`)

**New CSS custom properties added to `:root`:**

```css
--spring: cubic-bezier(0.34, 1.56, 0.64, 1);  /* overshoot, then settle */
--snap:   cubic-bezier(0.25, 0.46, 0.45, 0.94); /* snap-back for press release */
--ease:   cubic-bezier(0.25, 0.46, 0.45, 0.94); /* standard ease-out */
```

**Press state protocol:**
- Every `<button>` and interactive control gets a `pointerdown` / `pointerup` / `pointercancel` listener added once in a delegated handler in `app.ts` (or per-screen in `mount()`).
- On `pointerdown`: add class `.is-pressed` → CSS applies `transform: scale(0.97); transition: transform 60ms var(--snap)`.
- On `pointerup` / `pointercancel`: remove `.is-pressed` → CSS reverts with `transition: transform 200ms var(--spring)`.
- The scale-down completes before navigation because navigation fires inside the `click` event which follows `pointerup`.

**Screen transitions:**
- Outgoing screen: stays at `transform: translateX(0)` — no movement.
- Incoming screen from forward navigation (deeper): starts at `transform: translateX(100%)`, transitions to `translateX(0)` using `--spring` over 300 ms.
- Incoming screen from backward navigation (shallower): starts at `transform: translateX(-40%)`, transitions to `translateX(0)`.
- Direction is inferred from the navigation depth order: threshold(0) → reading(1) → testimony(2) → vigil(3) → certificate(4). Moving to a higher index = forward.
- `app.ts` adds a data attribute `data-nav-dir="forward"|"backward"` to the `#view` element before mounting; CSS applies the initial translate.
- After one `requestAnimationFrame`, the class `.nav-entered` is added to trigger the transition.

**`prefers-reduced-motion` block (in theme.css):**

```css
@media (prefers-reduced-motion: reduce) {
  :root {
    --spring: linear;
    --snap:   linear;
    --ease:   linear;
  }
  *, *::before, *::after {
    transition-duration: 0ms !important;
    animation-duration: 0ms !important;
  }
}
```

Exception: the vigil flame breathe animation is replaced by a static shape (see §7).

**Animated properties:** Only `transform` and `opacity`. No `width`, `height`, `top`, `left`, `margin`, or any layout-triggering property is animated anywhere.

---

### 2. Visual System Refinements (`src/ui/theme.css`)

**New tokens added to `:root`:**

```css
/* Semantic surface aliases */
--surface-01: var(--cellar);   /* primary background */
--surface-02: var(--smoke);    /* raised card / folio surface */

/* Spacing scale */
--step-xs:  4px;
--step-sm:  8px;
--step-md:  12px;
--step-base: 16px;
--step-lg:  24px;
--step-xl:  32px;
--step-2xl: 48px;
--step-3xl: 64px;
```

**Typography enforcement:**
- All `<dd>`, `.nums`, and `.metric-value` elements: `font-family: var(--mono); font-variant-numeric: tabular-nums; font-feature-settings: "tnum"`.
- Verdict word and testimony quote `<blockquote>`: `font-family: var(--serif)`.

**Token-only colour rule enforcement (no code change — CSS audit):**
- `--flame` glow (`box-shadow` with `rgba(242,178,92,…)`): only on `.flame-stage[data-evidence="lit"]` and `.hold.active`.
- `--scab`: only on `.cause-label` text and its `border-left`.
- All other colour usage uses named tokens exclusively.

**Focus ring (already correct — no change needed):**
```css
:focus-visible { outline: 1px solid var(--flame); outline-offset: 3px; }
```

**`prefers-contrast: more` block:**
```css
@media (prefers-contrast: more) {
  button, input, a[role="button"] {
    border-color: var(--bone);
  }
}
```

**Touch target utility class:**
```css
.touch-target {
  min-width: 44px;
  min-height: 44px;
}
@media (max-width: 480px) {
  button, [role="button"] { min-width: 44px; min-height: 44px; }
}
```

---

### 3. Threshold Screen (`src/ui/screens/threshold.ts`)

**Real-time validation:**

The existing `input` handler updates the character count. It is extended to:
1. Call `parseSlug(value)` from `github.ts` on every keystroke.
2. If `parseSlug` returns `null` and the value is non-empty: set `aria-invalid="true"` on the input, show `.form-error` with `aria-describedby`, update text to "A repository is written owner/name, e.g. github/hub."
3. If `parseSlug` returns a valid result: clear `aria-invalid`, hide `.form-error`.

The `submit` handler's existing regex check remains as a final guard.

**Recent slugs:**

`threshold()` calls `recentSlugs()` from `storage.ts`. When the result is non-empty, a "Recently investigated" section replaces the static exemplar display below the form. Each entry is a `<button class="recent-entry">` with `data-slug`, showing the slug and its stored verdict chip if a certificate exists.

```typescript
// In threshold.ts mount():
for (const btn of root.querySelectorAll<HTMLButtonElement>('.recent-entry')) {
  btn.addEventListener('click', () => {
    const slug = btn.dataset.slug ?? '';
    if (input) { input.value = slug; update(); }
    window.location.hash = `#/read/${slug}`;
  });
}
```

**Duplicate-request guard (`app.ts`):**

```typescript
let inflightSlug: string | null = null;

// In render(), before open():
const normalised = parsed.owner + '/' + parsed.name; // from parseSlug
if (inflightSlug === normalised) return; // await existing open()
inflightSlug = normalised;
try {
  opened = await open(slug);
} finally {
  inflightSlug = null;
}
```

---

### 4. GitHub Investigation Engine (`src/io/github.ts`, `src/core/metrics.ts`)

**Empty commits guard (metrics.ts — already works, confirm only):**

`metricsFor()` uses `s.repo.pushedAt` via `daysBetween(s.repo.pushedAt, cap)` for `daysSincePush`. This is correct when `s.commits` is empty. `commits90d` correctly returns 0 for an empty array. No code change needed; this is a documentation/test coverage gap only.

**Empty releases (metrics.ts — already correct):**

`daysSinceRelease` falls back to `daysSincePush` when `s.releases[0]` is undefined. Already correct.

**Empty issues (metrics.ts — already correct):**

`median([])` returns 0. Already correct.

**`capturedAt` on reading screen:**

The reading screen header already shows `isoDate(s.capturedAt)` in the folio head and in the vital-signs aside header. The requirement is satisfied; no code change is needed here.

**Rate-limit fixture fallback path (github.ts — already correct):**

The `catch` block in `fetchSnapshot` falls back to `heldFor(owner/name)` if any error type other than `NotFoundError` is thrown, and `RateLimitError` is re-thrown as-is for the UI to handle via `messageFor()`. The `app.ts` `messageFor()` already shows the held-readings offer for `RateLimitError`.

---

### 5. Vitality Assessment — new file: `src/core/band.ts`

**Interface:**

```typescript
export interface VitalityBand {
  label: string;    // "Alive" | "Dormant" | "Fading" | "Critical" | "Presumed Abandoned"
  cssClass: string; // "v-alive" | "v-dormant" | "v-fading" | "v-dying" | "v-dead"
}

export function bandFor(vitality: number): VitalityBand {
  if (vitality >= 80) return { label: 'Alive',              cssClass: 'v-alive' };
  if (vitality >= 60) return { label: 'Dormant',            cssClass: 'v-dormant' };
  if (vitality >= 40) return { label: 'Fading',             cssClass: 'v-fading' };
  if (vitality >= 20) return { label: 'Critical',           cssClass: 'v-dying' };
  return               { label: 'Presumed Abandoned',       cssClass: 'v-dead' };
}
```

**New CSS classes (theme.css):**

```css
.v-fading   { color: var(--amber, #d4a017); }
/* v-alive, v-dormant, v-dying, v-dead already exist */
```

**Penalty breakdown export (`src/core/vitality.ts`):**

```typescript
export interface PenaltyBreakdown {
  commitDecay:         { penalty: number; raw: number; unit: 'days' };
  issueAge:            { penalty: number; raw: number; unit: 'days' };
  stalePrs:            { penalty: number; raw: number; unit: 'count' };
  releaseSilence:      { penalty: number; raw: number; unit: 'days' };
  contributorAttrition:{ penalty: number; raw: number; unit: 'count' };
}

export function penaltiesFor(m: Metrics): PenaltyBreakdown {
  return {
    commitDecay:          { penalty: Math.min(40, Math.floor(m.daysSincePush / 18)),          raw: m.daysSincePush,            unit: 'days' },
    issueAge:             { penalty: Math.min(20, Math.floor(m.medianOpenIssueAgeDays / 30)), raw: m.medianOpenIssueAgeDays,   unit: 'days' },
    stalePrs:             { penalty: Math.min(15, m.staleOpenPrs * 3),                        raw: m.staleOpenPrs,             unit: 'count' },
    releaseSilence:       { penalty: Math.min(15, Math.floor(m.daysSinceRelease / 90)),       raw: m.daysSinceRelease,         unit: 'days' },
    contributorAttrition: { penalty: Math.min(10, m.inactiveTopContributors * 2),             raw: m.inactiveTopContributors,  unit: 'count' },
  };
}
```

**Reading screen (reading.ts) — penalty breakdown section:**

A new `<section class="penalty-breakdown" aria-labelledby="penalty-heading">` is appended inside `.folio-aside`, after the metrics `<dl>`. It renders five rows using `penaltiesFor(r.metrics)`. Each row shows: term label, raw metric value + unit, penalty score out of max.

The vitality number in the aside gains a band label chip: `<span class="chip ${band.cssClass}">${band.label}</span>`.

**format.ts additions:**

```typescript
export function bandLabel(vitality: number): string { return bandFor(vitality).label; }
export function bandClass(vitality: number): string { return bandFor(vitality).cssClass; }
```

---

### 6. Testimony Experience (`src/ui/screens/testimony.ts`)

**Quote column width:** `.fragment { max-width: 62ch; }` added to theme.css.

**URL guard on provenance links:**

```typescript
const safeUrl = /^https:\/\/github\.com\//.test(quote.url) ? quote.url : null;
```

If `safeUrl` is null, render the provenance line as plain text with no `<a>` tag. `testimony.ts` already links with `href="${quote.url}"` — this guard is added before that render path.

**Silent repository state:**

When `r.testimony.length === 0`, the existing fallback blockquote already shows "The record holds no testimony this chamber can quote." This is enhanced to match the requirements spec:

```html
<div class="silent-repo">
  <div class="fragment-meta"><span>Silent repository</span></div>
  <p class="fragment">No record exists. This repository left no open issues, commits, or release notes that this chamber is willing to quote.</p>
</div>
```

**No truncation of quote text:** `clip()` is called only in `plan.ts`. It is not called in `testimony.ts` or `certificate.ts` for `quote.text`. This is confirmed by the existing code — no change needed.

---

### 7. Candle State Machine (`src/ui/screens/vigil.ts`)

**Display-state labels:**

The core `Evidence` type (`'idle' | 'lit' | 'guttering' | 'out'`) is not changed. Display labels are derived at render time in the `paint()` function:

```typescript
type DisplayState = 'unlit' | 'lighting' | 'burning' | 'dimming' | 'guttering' | 'extinguished' | 'complete';

function displayState(s: VigilState, now: number, startedAt: number): DisplayState {
  if (s.completedAt !== null) return 'complete';
  if (s.evidence === 'out') return 'extinguished';
  if (s.evidence === 'guttering') {
    const inDimWindow = s.gutteredAt !== null && (now - s.gutteredAt) < 400;
    return inDimWindow ? 'dimming' : 'guttering';
  }
  if (s.evidence === 'lit') {
    const inLightWindow = s.litAt !== null && (now - s.litAt) < 800;
    return inLightWindow ? 'lighting' : 'burning';
  }
  return 'unlit';
}
```

`startedAt` is captured once when `startVigil()` is called in `mount()`.

**`data-candle-state` attribute:**

In `paint(state: VigilState)`, after computing `displayState`:
```typescript
const aside = root.querySelector<HTMLElement>('.vigil-aside');
if (aside) aside.dataset.candleState = ds; // 'burning', 'guttering', etc.
```

**CSS transitions via attribute selector (theme.css):**

```css
.flame-stage[data-candle-state="burning"]     { opacity: 1; }
.flame-stage[data-candle-state="guttering"]   { opacity: 0.6; }
.flame-stage[data-candle-state="extinguished"]{ opacity: 0.12; }
.flame-stage[data-candle-state="lighting"]    { opacity: 0.8; }
.flame-stage[data-candle-state="dimming"]     { opacity: 0.6; }
```

**Breathe animation:**

```css
@keyframes breathe {
  0%, 100% { transform: scaleY(1) skewX(0deg); }
  50%       { transform: scaleY(1.02) skewX(0.6deg); }
}
.flame-stage[data-candle-state="burning"]   .flame { animation: breathe 2.2s ease-in-out infinite; }
.flame-stage[data-candle-state="guttering"] .flame { animation: breathe 4s ease-in-out infinite; }
.flame-stage:not([data-candle-state="burning"]):not([data-candle-state="guttering"])
  .flame { animation: none; }
```

**Reduced motion override:**

```css
@media (prefers-reduced-motion: reduce) {
  .flame-stage .flame { animation: none !important; transform: none !important; }
}
```

**Live region announcements (already in vigil.ts, enhanced):**

The `stateEl` (`aria-live="polite"`) announces: "The flame is lit" on `lighting`→`burning`, "The flame is low" on `guttering`, "The vigil has lapsed" on `extinguished`, "The vigil is complete" on `complete`.

---

### 8. Evidence Timeline — new file: `src/core/timeline.ts`

**Types:**

```typescript
export type TimelineKind =
  | 'created'
  | 'first-commit'
  | 'last-commit'
  | 'oldest-open-issue'
  | 'most-discussed-issue'
  | 'last-release'
  | 'archived'
  | 'contributor-silent';

export interface TimelineEvent {
  kind:   TimelineKind;
  label:  string;
  at:     string;        // ISO date yyyy-mm-dd
  actor?: string;        // GitHub login, if available
  url?:   string;        // https://github.com/… URL, validated before use
}
```

**`timelineFor(snapshot: RepoSnapshot): TimelineEvent[]`:**

Derives events in this order, then sorts by `at` ascending:

| Kind | Source field | Condition |
|---|---|---|
| `created` | `s.repo.createdAt` | always |
| `first-commit` | `s.commits[s.commits.length-1]` | non-empty commits |
| `last-commit` | `s.commits[0]` | non-empty commits |
| `oldest-open-issue` | oldest `state==='open'` issue | exists |
| `most-discussed-issue` | most comments open issue | exists and differs from oldest |
| `last-release` | `s.releases[0]` | exists |
| `archived` | `s.repo.archived === true` | use `s.repo.pushedAt` as `at` |
| `contributor-silent` | top contributor by commits whose `lastCommitAt` is earliest | exists |

Deduplication: if two events share the same `kind` and `at`, the second is omitted.

**URL validation:** Each `url` field is set only when the value starts with `^https://github.com/`. Otherwise `url` is omitted.

**Reading screen integration (`reading.ts`):**

A new `<section class="timeline" aria-labelledby="timeline-heading">` is appended after `.folio-foot`. It renders each `TimelineEvent` as a `<li>` in a `<ol>`. Each item shows: ISO date, kind label, actor (if available), and a `<a>` link (if URL exists). The list has `role="list"`.

Expandable detail: each `<li>` has a `<button class="timeline-expand" aria-expanded="false">` that toggles a `.timeline-detail` panel inline — no navigation.

---

### 9. Certificate (`src/ui/screens/certificate.ts`)

**Heading hierarchy (already `<h1>` for cert-title, add `<h2>` for sub-sections):**

```html
<h2>Primary cause</h2>          <!-- before causeBanner -->
<h2>Testimony on the record</h2>
<h2>Conditions for resurrection</h2>
<h2>Witness record</h2>
```

**`cause === 'unknown'` guard:**

```typescript
{r.cause !== 'unknown'
  ? html`<section class="conditions">...</section>`
  : html`<p class="dim">cause undetermined — data insufficient; no revival plan is generated</p>`}
```

**Kit download button — hide when `verdict === 'alive'`:**

```typescript
{r.verdict !== 'alive'
  ? html`<button class="btn" type="button" id="kit">Download the revival kit (ZIP) ↓</button>`
  : ''}
```

**"Start a new investigation" action:**

```html
<a class="btn-quiet" href="#/">Start a new investigation</a>
```

This link navigates to `#/` via hash routing. The in-memory session persists until `begin()` is called with a different slug. No localStorage data is deleted.

**`role="article"` on the cert sheet:** Already present (`<article class="cert-sheet">`). No change needed.

---

### 10. Plan / Resurrection Recommendations (`src/core/plan.ts`)

**`PlanStep.basis` must be a canonical metric field name string.** Current `plan.ts` puts human-readable sentences in `basis`. The design changes `basis` to use the metric field name as the primary key, with the value appended:

```typescript
// Before:
{ step: '...', basis: `median open issue age ${m.medianOpenIssueAgeDays}d` }

// After:
{ step: '...', basis: `medianOpenIssueAgeDays` }
```

The metric value is then looked up and rendered separately on the certificate. Each basis string is one of the nine `Metrics` field names: `daysSincePush`, `commits90d`, `contributorsActive`, `contributorsTotal`, `inactiveTopContributors`, `openIssues`, `medianOpenIssueAgeDays`, `staleOpenPrs`, `daysSinceRelease`.

**Certificate display — provenance chip:**

```typescript
// In certificate.ts render:
const metricValue = (r.metrics as Record<string, unknown>)[step.basis];
const valueDisplay = typeof metricValue === 'number'
  ? `${step.basis}: ${num(metricValue)}`
  : typeof metricValue === 'boolean'
  ? `${step.basis}: ${String(metricValue)}`
  : step.basis;
```

Rendered as: `<span class="basis">${valueDisplay}</span>` inside each plan `<li>`.

---

### 11. Session Continuity (`src/io/storage.ts`)

**New exported functions:**

```typescript
// Delete one certificate by slug
export function deleteRecord(slug: string): void {
  const store = load();
  delete store.certificates[slug];
  store.recent = store.recent.filter((s) => s !== slug);
  save(store);
}

// Export full archive as JSON string
export function exportArchive(): string {
  return JSON.stringify(load());
}

// Import archive JSON; validates schema before merge
export function importArchive(json: string): { ok: boolean; error?: string } {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ok: false, error: 'Not a valid JSON object.' };
    }
    const incoming = parsed as Record<string, unknown>;
    if (incoming.schemaVersion !== 1) {
      return { ok: false, error: `Unexpected schema version: ${String(incoming.schemaVersion)}.` };
    }
    // Validate each certificate before merging
    const current = load();
    if (typeof incoming.certificates === 'object' && incoming.certificates !== null) {
      for (const [slug, cert] of Object.entries(incoming.certificates as Record<string, unknown>)) {
        if (isCertificate(cert)) {
          current.certificates[slug] = cert;
          if (!current.recent.includes(slug)) current.recent.unshift(slug);
        }
      }
    }
    current.recent = current.recent.slice(0, 12);
    save(current);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not parse the file as JSON.' };
  }
}
```

**localStorage unavailable — one-time notice:**

A module-level boolean `let storageWarned = false` in `storage.ts`. The existing `save()` catch block sets `storageWarned = true` on first failure and returns a sentinel. `load()` checks this flag; callers in `app.ts` check a new `isStorageAvailable()` export and display a session-scoped `<div role="status">` notice once.

**Archive screen (`archive.ts`) additions:**

- Delete-per-entry: each stored certificate row has a `<button class="btn-quiet" data-delete-slug="…">Delete</button>`. Click handler calls `deleteRecord(slug)` and re-renders the row (or removes it from the DOM without full re-render).
- Clear-all: a `<button id="clear-all">Clear all records</button>` in the archive header. First click sets a confirmation flag and changes button text to "Confirm: delete all stored certificates". Second click calls `forgetEverything()` and navigates to `#/archive`.
- Export: `<button id="export">Export archive</button>` calls `exportArchive()`, creates a Blob, downloads as `vigilwick-archive.json`.
- Import: `<input type="file" id="import-file" accept=".json">` triggers `importArchive()` on change, shows `importArchive()` result via `aria-live` region.

---

### 12. Accessibility (`index.html`, `theme.css`, all screens)

**`lang="en"` on `<html>`:** Already present in `index.html` (`<html lang="en" class="dark">`). No change needed.

**`aria-live` audit:**

| Screen | Region | Already present? |
|---|---|---|
| Vigil | `#vigil-state` (`aria-live="polite"`) | Yes |
| Vigil | `#gutter-warning` (`aria-live="polite"`) | Yes |
| Testimony | `.testimony-gutter-note` (`aria-live="polite"`) | Yes |
| Threshold | `.form-error` (`role="alert"`) | Yes |
| App | loading/failure states | Added via `role="status"` wrapper in `paint()` |
| Certificate | `#action-status` (`aria-live="polite"`) | Yes |
| Archive | import/delete feedback | Added — `role="status"` region |

**Form validation accessibility (threshold.ts):**

```html
<input id="repo-input" aria-describedby="inquiry-meta repo-error" aria-invalid="false" … />
<p id="repo-error" role="alert" class="form-error" hidden></p>
```

The `hidden` attribute is toggled; `aria-invalid` is set to `"true"` when invalid.

**Semantic landmarks audit:**

```html
<header>  <!-- masthead() component — already in app.ts shell -->
<main id="view">  <!-- screen body — already present -->
<footer>  <!-- footer() component — already present -->
<section aria-labelledby="…">  <!-- for each major content block within screens -->
<article>  <!-- certificate sheet — already present -->
```

---

## Data Models

### New: `VitalityBand` (`src/core/band.ts`)

```typescript
interface VitalityBand {
  label:    string;  // human-readable band name
  cssClass: string;  // existing verdict CSS class
}
```

### New: `TimelineEvent` (`src/core/timeline.ts`)

```typescript
interface TimelineEvent {
  kind:   TimelineKind;
  label:  string;
  at:     string;    // yyyy-mm-dd
  actor?: string;
  url?:   string;    // only if starts with https://github.com/
}
```

### Modified: `PlanStep` (`src/core/types.ts`)

The `basis` field's value contract changes from a human sentence to a canonical `Metrics` field name string. The TypeScript type remains `string` to avoid a breaking change, but the documented invariant (P-ENH-3) is that `basis` must match one of the nine metric keys.

### `Store` schema (unchanged)

```typescript
interface Store {
  schemaVersion: 1;
  certificates: Record<string, StoredCertificate>;
  recent: string[];  // up to 12 slugs, most-recent first
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Vitality band consistency

*For any* Metrics object, the integer produced by `vitalityFor(m)` falls within [0, 100], and `bandFor(vitalityFor(m))` returns a band whose boundaries exactly contain that integer with no overlap or gap between the five bands.

**Validates: Requirements 5.1, 5.6**

### Property 2: Plan step count

*For any* RepoSnapshot and Metrics pair where the derived cause is not `'unknown'` and the derived verdict is not `'alive'`, `planFor(snapshot, metrics)` returns exactly three steps. When cause is `'unknown'` or verdict is `'alive'`, it returns zero steps.

**Validates: Requirements 10.1, 10.2, 10.4**

### Property 3: Plan step metric citation

*For any* RepoSnapshot and Metrics pair that produces a non-empty plan, every `PlanStep.basis` in the result is a non-empty string that equals one of the nine canonical Metrics field names (`daysSincePush`, `commits90d`, `contributorsActive`, `contributorsTotal`, `inactiveTopContributors`, `openIssues`, `medianOpenIssueAgeDays`, `staleOpenPrs`, `daysSinceRelease`).

**Validates: Requirements 10.1, 10.3**

### Property 4: Slug normalisation round-trip

*For any* `owner`/`name` pair that `parseSlug` returns non-null for in `owner/name` form, calling `parseSlug` with the full `https://github.com/owner/name` URL produces the same `{ owner, name }` object.

**Validates: Requirements 3.1, 3.8**

### Property 5: Timeline monotonicity

*For any* RepoSnapshot, the array returned by `timelineFor(snapshot)` has its events sorted in non-decreasing ISO date order, and no `(kind, at)` pair appears more than once.

**Validates: Requirements 8.1, 8.3**

### Property 6: Certificate text round-trip

*For any* `Reading` and `StoredCertificate` with known field values, the string returned by `certificateText(reading, cert, hash)` contains the verdict word, slug, vitality integer (as produced by `num()`), and witness string as verbatim substrings.

**Validates: Requirements 9.1, 9.4, 14.8**

### Property 7: Storage schema round-trip

*For any* `Store` object containing valid `StoredCertificate` entries, serialising via `JSON.stringify` and immediately parsing back via `load()` (after writing to a mock localStorage) produces a Store that is structurally equal to the original — no field is dropped, coerced, or invented.

**Validates: Requirements 11.1, 11.7, 14.8**

---

## Error Handling

### Network errors (`io/github.ts`)

| Condition | Error type | UI response |
|---|---|---|
| HTTP 404 | `NotFoundError` | "No public repository answers to that name. Check the spelling of owner/name." — no fixture fallback |
| HTTP 403/429 with `x-ratelimit-remaining: 0` | `RateLimitError` | "The public GitHub allowance is spent. The six held readings are still available." |
| Timeout (8 s) or network failure | `NetworkError` | Falls back to held fixture if available; shows which source was used |
| Private repo (also 404 from public API) | `NotFoundError` | Treated as not-found, same message |
| No fixture + network failure | `NetworkError` | "GitHub did not answer. The six held readings are still available." |

### Storage errors (`io/storage.ts`)

All `localStorage` calls are wrapped in try/catch. On first exception, `storageWarned` is set; `isStorageAvailable()` returns `false`. `app.ts` renders a one-time `<div role="status">` notice. All storage functions continue to execute safely (returning empty results) even when localStorage is unavailable.

### Schema mismatch (storage.ts, `load()`)

When `schemaVersion !== 1`, `load()` returns `empty()` and logs `console.warn('vigilwick: discarding stored data — unknown schema version', stored.schemaVersion)`. No external service is contacted.

### Import validation (storage.ts, `importArchive()`)

Returns `{ ok: false, error: '...' }` for: non-JSON input, non-object root, wrong `schemaVersion`, any `StoredCertificate` failing `isCertificate()` validation. Invalid entries are silently skipped; valid entries from the same file are still merged.

### URL sanitisation

Before any `href` attribute is set for a Snapshot-sourced URL, the value is checked against `/^https:\/\/github\.com\//`. Failing URLs are either omitted or rendered as plain text. This check appears in: `testimony.ts` (provenance links), `certificate.ts` (quote source link), `reading.ts` (timeline links), `archive.ts` (export).

### XSS prevention

All Snapshot-sourced strings reach the DOM through the `html` tagged template literal which escapes interpolated values, or through `element.textContent`. `innerHTML` is never assigned a Snapshot-sourced string directly.

---

## Testing Strategy

### Unit tests (example-based)

Existing test helpers in `src/core/__tests__/helpers.ts` (`makeSnapshot`, `issue`, `commit`, `pull`) are reused for all new core tests.

New unit test files:
- `src/core/__tests__/band.test.ts` — spot-check boundary values (79→Dormant, 80→Alive, 0→Presumed Abandoned, 100→Alive)
- `src/core/__tests__/timeline.test.ts` — example-based: snapshot with all event types present, snapshot with empty commits/issues/releases
- `src/io/__tests__/storage.test.ts` — example-based: round-trip, delete, export/import, invalid import rejection
- `src/io/__tests__/github.test.ts` — example-based: `parseSlug` for valid/invalid inputs, URL inputs, edge cases

### Property-based tests

All properties use **fast-check** (already a devDependency). Each test runs with a minimum of 100 samples. Tests are tagged with the property they validate.

**`src/core/__tests__/band.test.ts` (P-ENH-1)**

```typescript
// Feature: vigilwick-enhancement, Property 1: Vitality band consistency
fc.assert(fc.property(
  fc.record({ daysSincePush: fc.nat(2000), medianOpenIssueAgeDays: fc.nat(730), ... }),
  (m) => {
    const v = vitalityFor(m);
    const b = bandFor(v);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
    // band boundaries partition [0,100] without gap or overlap
    const boundaries: Array<[number, number, string]> = [
      [80, 100, 'Alive'], [60, 79, 'Dormant'], [40, 59, 'Fading'],
      [20, 39, 'Critical'], [0, 19, 'Presumed Abandoned'],
    ];
    const matching = boundaries.filter(([lo, hi]) => v >= lo && v <= hi);
    expect(matching.length).toBe(1);
    expect(b.label).toBe(matching[0]![2]);
  }
), { numRuns: 200 });
```

**`src/core/__tests__/plan.test.ts` (P-ENH-2 and P-ENH-3)**

```typescript
// Feature: vigilwick-enhancement, Property 2: Plan step count
fc.assert(fc.property(snapshotArb, metricsArb, (s, m) => {
  const { cause } = causeFor(m);
  const verdict = verdictFor(m);
  const plan = planFor(s, m);
  if (cause === 'unknown' || verdict === 'alive') {
    expect(plan.length).toBe(0);
  } else {
    expect(plan.length).toBe(3);
  }
}), { numRuns: 200 });

// Feature: vigilwick-enhancement, Property 3: Plan step metric citation
const METRIC_KEYS = new Set(['daysSincePush','commits90d','contributorsActive',
  'contributorsTotal','inactiveTopContributors','openIssues',
  'medianOpenIssueAgeDays','staleOpenPrs','daysSinceRelease']);
fc.assert(fc.property(snapshotArb, metricsArb, (s, m) => {
  const plan = planFor(s, m);
  for (const step of plan) {
    expect(step.basis.length).toBeGreaterThan(0);
    expect(METRIC_KEYS.has(step.basis)).toBe(true);
  }
}), { numRuns: 200 });
```

**`src/io/__tests__/github.test.ts` (P-ENH-4)**

```typescript
// Feature: vigilwick-enhancement, Property 4: Slug normalisation round-trip
const ownerArb = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9-]{0,10}$/);
const nameArb  = fc.stringMatching(/^[A-Za-z0-9._-]{1,20}$/);
fc.assert(fc.property(ownerArb, nameArb, (owner, name) => {
  const short = parseSlug(`${owner}/${name}`);
  if (short === null) return; // skip invalid combos
  const long  = parseSlug(`https://github.com/${owner}/${name}`);
  expect(long).toEqual(short);
}), { numRuns: 200 });
```

**`src/core/__tests__/timeline.test.ts` (P-ENH-5)**

```typescript
// Feature: vigilwick-enhancement, Property 5: Timeline monotonicity
fc.assert(fc.property(snapshotArb, (s) => {
  const events = timelineFor(s);
  for (let i = 1; i < events.length; i++) {
    expect(events[i]!.at >= events[i-1]!.at).toBe(true);
  }
  // no duplicate (kind, at) pairs
  const seen = new Set<string>();
  for (const e of events) {
    const key = `${e.kind}:${e.at}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
  }
}), { numRuns: 200 });
```

**`src/ui/__tests__/certificate-text.test.ts` (P-ENH-6)**

```typescript
// Feature: vigilwick-enhancement, Property 6: Certificate text round-trip
fc.assert(fc.property(readingArb, certArb, hashArb, (reading, cert, hash) => {
  const text = certificateText(reading, cert, hash);
  const slug = `${reading.snapshot.repo.owner}/${reading.snapshot.repo.name}`;
  expect(text).toContain(reading.verdict);
  expect(text).toContain(slug);
  expect(text).toContain(String(reading.vitality));
  expect(text).toContain(cert.witness);
}), { numRuns: 100 });
```

**`src/io/__tests__/storage.test.ts` (P-ENH-7)**

```typescript
// Feature: vigilwick-enhancement, Property 7: Storage schema round-trip
fc.assert(fc.property(storeArb, (store) => {
  const json = JSON.stringify(store);
  mockLocalStorage.setItem('vigilwick.v1', json);
  const result = load();
  for (const [slug, cert] of Object.entries(store.certificates)) {
    expect(result.certificates[slug]).toEqual(cert);
  }
  expect(result.schemaVersion).toBe(1);
}), { numRuns: 100 });
```

### P-ENH-8 (Animation property constraint) — static audit

P-ENH-8 is not a runtime property test. It is verified by:
1. Grepping the codebase for `animation` and `transition` declarations and asserting no `width|height|top|left|margin` appears as an animated property.
2. A comment in `theme.css` above each transition block: `/* animated: transform, opacity only */`.

This audit is performed as part of the PR review checklist, not as an automated test.

### Test file locations

| File | Properties covered |
|---|---|
| `src/core/__tests__/band.test.ts` | P-ENH-1 |
| `src/core/__tests__/plan.test.ts` | P-ENH-2, P-ENH-3 |
| `src/io/__tests__/github.test.ts` | P-ENH-4 |
| `src/core/__tests__/timeline.test.ts` | P-ENH-5 |
| `src/ui/__tests__/certificate-text.test.ts` | P-ENH-6 |
| `src/io/__tests__/storage.test.ts` | P-ENH-7 |

All property tests use `fast-check` (already installed). No new test infrastructure is needed.

### End-to-end coverage via fixtures

The six held fixtures exercise all reading paths without network. `npm run test` (which runs `vitest run`) validates all core properties. Manual smoke testing against each fixture covers the full five-screen flow for Requirement 14.
