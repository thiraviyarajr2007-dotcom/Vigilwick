# Requirements Document

## Introduction

Vigilwick is a finished, running application that performs forensic readings on abandoned open-source repositories and lets them testify in their own words. This enhancement spec covers fourteen areas that must be lifted from functional-but-rough to production quality before the hackathon deadline. No rebuild. The existing `src/core/` pure logic, the five-screen hash-router, the vanilla TypeScript stack, and the dark archival identity are all preserved. Every requirement in this document describes an observable improvement to what already exists.

---

## Glossary

- **App** — the Vigilwick single-page application running in `src/`.
- **Candle** — the 64 × 64 px circular hold control, the only rounded element, the only light source.
- **Certificate** — the read-only document produced at the end of the vigil: verdict, cause, vitality, witness record, revival plan.
- **Evidence_String** — the one-sentence string from `cause.ts` naming the metric values behind a cause.
- **Fixture** — one of the six committed JSON snapshots in `public/fixtures/`.
- **Flame** — the SVG candle flame rendered in the vigil screen, `aria-hidden`, with a live-region text twin.
- **Guttering** — the vigil state where attention was lost but fewer than 60 s have elapsed and the flame can recover.
- **Hold_Control** — the circular button the visitor presses and holds for 800 ms to rekindle an extinguished flame.
- **Investigation** — a complete session from repository entry through certificate issuance.
- **Kit** — the downloadable ZIP containing `TRIAGE.md`, `.github/workflows/revive.yml`, and `MAINTENANCE.md`.
- **Metrics** — the nine computed values in `src/core/metrics.ts`: `daysSincePush`, `commits90d`, `contributorsActive`, `contributorsTotal`, `inactiveTopContributors`, `openIssues`, `medianOpenIssueAgeDays`, `staleOpenPrs`, `daysSinceRelease`, `archived`.
- **Quote** — a verbatim record `{ kind, text, at, author, url }` selected from the snapshot; never generated.
- **Reading** — the computed output of `src/core/index.ts`: snapshot, metrics, verdict, cause, evidence, vitality, testimony, plan.
- **Screen** — one of the five hash-routed views: threshold, reading, testimony, vigil, certificate.
- **Session** — the in-memory object tracking the current investigation from first load to certificate seal.
- **Slug** — the `owner/name` string identifying a GitHub repository.
- **Snapshot** — the immutable `RepoSnapshot` object captured from the GitHub API or a Fixture.
- **Spring_Transition** — a CSS or JS animation whose easing approximates spring physics: quick response, brief overshoot, settle. Implemented with `cubic-bezier` or the Web Animations API, never a constant-velocity linear.
- **Testimony** — the ordered sequence of up to five Quotes displayed one at a time during the vigil.
- **Threshold** — the entry screen at `#/` where the visitor names a repository.
- **Vigil** — the attention-gated ceremony at `#/read/{slug}/vigil` where the Testimony advances while the visitor keeps the Flame lit.
- **Vitality** — the integer 0–100 computed by `src/core/vitality.ts` from the five penalty terms.
- **Witness_Record** — the structured log `{ litAt, totalLitMs, interruptions[], completedAt }` produced by `src/core/vigil.ts`.

---

## Requirements

### Requirement 1: Spring-Based Interaction System

**User Story:** As a visitor, I want interactions to feel immediate and physically grounded, so that the app reads as a crafted artifact rather than a website template.

#### Acceptance Criteria

1. WHEN a visitor presses any interactive control, THE App SHALL apply a visual response within one animation frame of the pointer-down or key-down event, before any navigation or action fires.
2. WHEN a Spring_Transition is interrupted mid-flight by a new interaction, THE App SHALL start the new animation from the interrupted position rather than resetting to the initial state.
3. THE App SHALL animate only `transform` and `opacity` properties; THE App SHALL NOT animate `width`, `height`, `top`, `left`, `margin`, or any property that triggers layout reflow.
4. WHEN the visitor navigates between Screens, THE App SHALL anchor the outgoing screen in place and translate the incoming screen in from the direction of navigation rather than cutting instantly.
5. WHERE `prefers-reduced-motion: reduce` is set, THE App SHALL omit all transform and spring animations and SHALL substitute opacity-only transitions of 150 ms or less.
6. WHEN the visitor activates a button that triggers a destructive or irreversible action, THE App SHALL apply a 60 ms scale-down (to 0.97) and release before executing the action.

---

### Requirement 2: Refined Visual System

**User Story:** As a visitor, I want the visual design to feel precise and intentional, so that the archival ledger identity is unmistakable and every element has an evident purpose.

#### Acceptance Criteria

1. THE App SHALL apply the design token set exactly as specified in `src/ui/theme.css` with no colour values used outside the token set except for deliberate opacity steps on existing tokens.
2. THE App SHALL use `--flame` as the only glowing colour; `box-shadow` containing `rgba(242, 178, 92, …)` SHALL appear only on the Flame element and the Hold_Control when active.
3. THE App SHALL apply `--scab` exclusively to the cause-of-death label text and its left-border accent; `--scab` SHALL NOT appear on any other UI element.
4. THE App SHALL enforce `border-radius: 0` on every element except the Hold_Control, which uses `border-radius: 9999px`.
5. WHEN a text element displays a computed metric, date, hash, or count, THE App SHALL render it in `var(--mono)` with `font-variant-numeric: tabular-nums`.
6. WHEN a text element displays a verdict word or testimony quote, THE App SHALL render it in `var(--serif)`.
7. THE App SHALL maintain a visible focus indicator of 1 px `--flame` outline at 3 px offset on every interactive element; THE App SHALL NOT suppress `:focus-visible`.
8. WHEN the viewport width is below 768 px, THE App SHALL collapse the two-column folio layout to a single column without horizontal overflow.
9. WHEN the viewport width is below 480 px, THE App SHALL increase all interactive target sizes to a minimum of 44 × 44 px.

---

### Requirement 3: Repository Entry Experience

**User Story:** As a developer, I want to identify a repository and start an investigation confidently, so that I know immediately whether my input is valid and what happens next.

#### Acceptance Criteria

1. WHEN the visitor types in the repository input, THE App SHALL validate the value against the `owner/name` and full `https://github.com/owner/name` formats in real time, without waiting for form submission.
2. WHEN the value is invalid, THE App SHALL display an inline error adjacent to the input field within 300 ms of the last keystroke; THE App SHALL NOT navigate.
3. WHEN the value is valid and the visitor submits, THE App SHALL show a loading state naming the Slug within 100 ms and begin the GitHub API requests.
4. WHEN the visitor submits a Slug identical to the currently open investigation, THE App SHALL navigate directly to the existing Reading without issuing a new API request.
5. IF the visitor submits while a prior request for the same Slug is already in-flight, THEN THE App SHALL ignore the duplicate submission and await the in-flight result.
6. THE App SHALL display up to twelve recently investigated slugs on the Threshold screen, ordered by most-recent-first, each loadable by click without retyping.
7. WHEN the visitor clicks a recent-slug entry, THE App SHALL populate the input field with that slug, then navigate to the investigation on the next frame.
8. THE App SHALL accept full GitHub repository URLs (e.g. `https://github.com/owner/name`) in the input and SHALL normalise them to `owner/name` format before navigation.

---

### Requirement 4: Repository Investigation Engine

**User Story:** As a developer, I want the app to fetch complete, accurate data from GitHub, so that the Reading reflects the true state of the repository.

#### Acceptance Criteria

1. WHEN a live investigation is opened, THE App SHALL issue exactly six GitHub API requests in parallel: repository metadata, up to 100 commits, contributors, issues (all states), pull requests (all states), and up to five releases.
2. WHEN a request returns HTTP 404, THE App SHALL show a not-found message naming the Slug and SHALL NOT fall back to a Fixture.
3. IF a request returns HTTP 403 or 429 with `x-ratelimit-remaining: 0`, THEN THE App SHALL show a rate-limit message offering to load a Fixture instead if one exists for the Slug.
4. WHEN a network request does not complete within 8 s, THE App SHALL abort the request, fall back to a Fixture if one exists for the Slug, and show which source was used.
5. IF no Fixture exists and the network fails, THEN THE App SHALL show a recovery message naming the failure type and SHALL NOT show a blank or broken screen.
6. WHEN a repository is private and returns a 404 from the public API, THE App SHALL identify the error as "not found" rather than a network failure.
7. WHEN a repository has no commits, THE App SHALL compute `daysSincePush` from the repository creation date and SHALL NOT throw.
8. WHEN a repository has no releases, THE App SHALL set `daysSinceRelease` equal to `daysSincePush` and SHALL NOT omit the metric from the display.
9. WHEN a repository has no open issues, THE App SHALL set `medianOpenIssueAgeDays` to 0 and SHALL render the metric as `0 d`.
10. THE Snapshot SHALL record `capturedAt` as the UTC calendar date at time of capture; THE App SHALL display this date on every screen that renders a Reading.

---

### Requirement 5: Repository Vitality Assessment

**User Story:** As a developer, I want to understand a repository's health score and how it was computed, so that I can judge whether the number is credible.

#### Acceptance Criteria

1. THE App SHALL display the Vitality score as an integer in the range [0, 100] on the Reading screen and on the Certificate.
2. THE App SHALL display the five penalty terms that produced the Vitality score — commit decay, issue age, stale PRs, release silence, contributor attrition — individually alongside their numeric inputs.
3. WHEN the visitor views the penalty breakdown, THE App SHALL show the raw metric value next to each penalty term so the derivation is traceable without reading the source code.
4. THE Vitality score SHALL be computed by integer arithmetic only and SHALL be deterministic: the same Snapshot and `today` produce the same integer on every invocation.
5. WHEN any single metric worsens, THE App SHALL ensure the Vitality score does not increase.
6. THE App SHALL classify the Vitality score into exactly five bands: Alive (80–100), Dormant (60–79), Fading (40–59), Critical (20–39), Presumed Abandoned (0–19); THE App SHALL display the band label alongside the numeric score.
7. THE App SHALL map each Vitality band to the corresponding Verdict: Alive maps to `alive`, Dormant to `dormant`, Fading to `dying`, Critical to `dying`, Presumed Abandoned to `dead` or `buried`; the final Verdict is determined by the existing `verdict.ts` rules, not the band label alone.

---

### Requirement 6: Repository Testimony Experience

**User Story:** As a visitor, I want to read the repository's testimony at a contemplative pace, so that the content registers emotionally before the vigil begins.

#### Acceptance Criteria

1. THE App SHALL select Testimony quotes in this priority order: oldest open issue title, last commit message, top contributor's final commit message, most-commented open issue title, last release body. Each quote carries `kind`, `text`, `at`, `author`, and `url`.
2. THE App SHALL render the `text` field byte-for-byte equal to the source record's text after Unicode whitespace normalisation; THE App SHALL NOT truncate, paraphrase, or generate any part of a quote.
3. WHEN a source record for a quote slot does not exist in the Snapshot, THE App SHALL omit that slot; THE App SHALL NOT substitute a placeholder, ellipsis, or generated line.
4. WHEN the Snapshot contains no quotable records, THE App SHALL show the "silent repository" state with a plain statement that no record exists.
5. THE App SHALL display all five quote attributes — kind label, text, ISO date, author login, and source URL as a link — for every rendered quote.
6. WHEN a quote is rendered, its source URL SHALL be a valid `https://github.com/…` link present in the Snapshot; THE App SHALL NOT construct a URL from parts or link to any other domain.
7. THE App SHALL present quotes one at a time in a centred reading column with a maximum measure of 62 ch; THE App SHALL NOT show all quotes simultaneously on the testimony screen.

---

### Requirement 7: Interactive Candle

**User Story:** As a visitor, I want the candle to respond to my actions in a way that feels like a physical object, so that the vigil ceremony feels present and deliberate.

#### Acceptance Criteria

1. THE Candle SHALL cycle through exactly these states in order: `idle` → `lighting` → `burning` → `guttering` → `out` → `relighting` → `burning`. The `completed` state is entered from `burning` when all Testimony lines are delivered.
2. WHEN the Candle transitions between states, THE App SHALL animate the flame SVG using opacity and vertical transform only; THE App SHALL NOT use JavaScript-driven per-frame position tracking of the mouse cursor.
3. WHEN the Candle is in the `burning` state, THE App SHALL apply the flame breathe animation: 2.2 s ease-in-out loop, ≤ 2 % scale variation, ≤ 0.6 deg skew.
4. WHEN the Candle is in the `guttering` state, THE App SHALL extend the breathe animation period to 4 s and reduce flame opacity to 0.6, and THE App SHALL announce "The flame is low" in the live region.
5. WHEN the Candle is in the `out` state, THE App SHALL reduce flame opacity to 0.12, stop the breathe animation, and announce "The vigil has lapsed" in the live region.
6. WHEN the Candle is in the `out` state, THE App SHALL show the Hold_Control and SHALL NOT advance the Testimony.
7. WHEN the visitor holds the Hold_Control for 800 ms without releasing, THE App SHALL transition the Candle to `relighting` then `burning`, announce "The flame is lit", and resume Testimony advancement from the current line.
8. THE Hold_Control SHALL respond to pointer events, keyboard Space and Enter keys, and touch events on mobile; THE App SHALL set `touch-action: manipulation` to prevent scroll interference.
9. WHERE `prefers-reduced-motion: reduce` is set, THE App SHALL replace the flame SVG animation with a static shape and SHALL convey all Candle state changes through the live region only.
10. THE Candle flame SVG SHALL be `aria-hidden="true"` on every screen; every Candle state change SHALL be announced through a `role="status"` or `aria-live="polite"` live region.

---

### Requirement 8: Evidence Timeline

**User Story:** As a visitor, I want to see key events from the repository's history in chronological order, so that I understand the narrative leading to its current state.

#### Acceptance Criteria

1. THE App SHALL derive a timeline of significant events from the Snapshot, including: repository creation, first commit, last active contributor departure, oldest unanswered issue opening, most-discussed issue opening, last commit, last release, and archive date if applicable.
2. WHEN an event exists in the Snapshot, THE App SHALL display it with an ISO date, an event-type label, the actor login if available, and a source URL.
3. THE App SHALL order timeline events chronologically, oldest first.
4. WHEN a source URL exists for a timeline event, THE App SHALL render it as an anchor linking to `https://github.com/…` and opening in a new tab with `rel="noopener noreferrer"`.
5. WHEN the visitor focuses or activates a timeline event, THE App SHALL show the full event detail inline without navigating away from the current Screen.
6. IF a timeline event has no corresponding record in the Snapshot, THEN THE App SHALL omit the entry rather than showing a placeholder.
7. THE App SHALL NOT require the visitor to leave the Evidence Timeline to return to the investigation; THE App SHALL provide a visible navigation path back to the current Screen state.

---

### Requirement 9: Repository Death Certificate

**User Story:** As a visitor, I want a complete, printable death certificate at the end of the vigil, so that I have a shareable record of the investigation.

#### Acceptance Criteria

1. THE Certificate SHALL include: repository Slug, `capturedAt` date, Verdict word, cause label and Evidence_String, Vitality score, the first Testimony quote with its full provenance, the Witness_Record summary string, and the three revival plan steps each citing its source metric.
2. WHEN the Certificate is viewed without a completed vigil, THE App SHALL show a placeholder explaining that a vigil is required, with a link to start one; THE App SHALL NOT show a partially filled certificate.
3. THE App SHALL provide a "Print / save as PDF" action that calls `window.print()` without any additional JavaScript transformation.
4. THE App SHALL provide a "Copy the reading" action that writes the certificate as plain text to the clipboard; WHEN `navigator.clipboard.writeText` is unavailable, THE App SHALL fall back to `execCommand('copy')`.
5. WHEN the cause is `unknown`, THE App SHALL display "cause undetermined — data insufficient" and SHALL NOT render a revival plan.
6. THE App SHALL provide a "Download the revival kit" action that generates and downloads the Kit ZIP when the Verdict is not `alive`.
7. WHEN the Verdict is `alive`, THE App SHALL NOT show the kit download control, not even disabled.
8. THE Certificate SHALL include a `role="article"` landmark and an accessible heading hierarchy beginning with the repository name as `h1`.
9. THE App SHALL provide a "Start a new investigation" action on the Certificate screen that returns to the Threshold and clears the in-memory Session without deleting stored certificates.

---

### Requirement 10: AI Resurrection Recommendations

**User Story:** As a maintainer considering adoption, I want three specific, evidence-grounded revival steps, so that I know what to do first rather than staring at a report.

#### Acceptance Criteria

1. THE App SHALL generate exactly three revival plan steps from the computed Reading; each step SHALL name the specific Metric that produced it.
2. WHEN the cause is `unknown`, THE App SHALL generate zero plan steps and SHALL NOT invent recommendations without metric support.
3. THE App SHALL derive each plan step from the Metrics and Snapshot only; THE App SHALL NOT call an external AI API from the client.
4. WHEN the Verdict is `alive`, THE App SHALL generate zero plan steps and SHALL NOT show the revival plan section.
5. WHEN the highest-penalty metric is `daysSincePush` ≥ 365, THE plan SHALL include a step addressing commit activity.
6. WHEN `staleOpenPrs` ≥ 3, THE plan SHALL include a step addressing pull request triage.
7. WHEN `medianOpenIssueAgeDays` ≥ 180, THE plan SHALL include a step addressing issue age.
8. WHEN `inactiveTopContributors` ≥ 3, THE plan SHALL include a step addressing contributor re-engagement.
9. THE plan step text SHALL include: the observed problem as a plain sentence, the supporting Metric value, and the recommended engineering action; THE App SHALL NOT express blame or negative judgment of past maintainers.

---

### Requirement 11: Session Continuity

**User Story:** As a visitor who closes and reopens the tab, I want my investigation history to be available, so that I can retrieve a past certificate or resume where I left off.

#### Acceptance Criteria

1. THE App SHALL persist completed Certificates in `localStorage` under the key `vigilwick.v1` with `schemaVersion: 1`.
2. WHEN the visitor reopens the app, THE App SHALL restore the archive of completed Certificates and SHALL display them on the archive screen.
3. WHEN the visitor navigates to a Slug whose Certificate is already stored, THE App SHALL show the stored Certificate immediately without requiring a new vigil.
4. IF `localStorage` is unavailable or throws, THEN THE App SHALL continue to function for the current session and SHALL display a one-time notice that history will not be kept.
5. THE App SHALL provide an explicit "Delete this record" action on each stored Certificate; executing it SHALL remove all data for that Slug from `localStorage`.
6. THE App SHALL provide an explicit "Clear all records" action on the archive screen; THE App SHALL require a second confirmation before executing it.
7. WHEN the app loads and finds a stored `schemaVersion` that is not `1`, THE App SHALL discard the stored data and start with an empty archive; THE App SHALL log the migration event to `console.warn` only, not to any external service.
8. THE App SHALL export the full archive as a JSON file on demand; importing a JSON file SHALL validate the schema before merging and SHALL reject documents that fail validation with a human-readable error.

---

### Requirement 12: Accessibility and Responsive Behaviour

**User Story:** As a visitor using a keyboard, screen reader, or mobile device, I want to complete a full investigation without encountering any barrier, so that the tool is usable on the equipment I have.

#### Acceptance Criteria

1. THE App SHALL be fully keyboard-operable: every interactive element SHALL be reachable via Tab and activated via Space or Enter; focus SHALL never be trapped outside a deliberate modal or dialog.
2. THE App SHALL announce all dynamic state changes — loading start, loading complete, error messages, Candle state changes, vigil interruptions, and certificate seal — through `aria-live` regions or `role="status"` elements.
3. THE App SHALL use semantic HTML landmarks: one `<main>`, a `<header>` for the masthead, a `<footer>`, and `<section>` or `<article>` elements with `aria-labelledby` for each major content block.
4. WHEN form validation fails, THE App SHALL associate the error message with the input using `aria-describedby` and SHALL set `aria-invalid="true"` on the input.
5. THE App SHALL maintain a text contrast ratio of at least 4.5:1 for all body and monospace text against the background colour used by that element.
6. THE App SHALL ensure all interactive targets are at least 44 × 44 px in both width and height on screens narrower than 480 px.
7. WHEN the visitor has set `prefers-reduced-motion: reduce`, THE App SHALL remove all `transform` animations and SHALL replace them with 150 ms opacity transitions only.
8. WHEN the visitor has set `prefers-contrast: more`, THE App SHALL increase border colours from `--wick` to `--bone` on interactive elements.
9. THE App SHALL render without horizontal scrolling at viewport widths from 320 px to 1440 px.
10. THE App SHALL apply `lang="en"` to the root HTML element and SHALL mark any non-English quotes with `lang` attributes when their language is known.

---

### Requirement 13: Performance and Technical Quality

**User Story:** As a visitor on a typical laptop or phone, I want the app to load and respond quickly, so that the ceremony is not broken by latency.

#### Acceptance Criteria

1. THE App SHALL produce an initial JS bundle no larger than 200 KB gzip after `npm run build`.
2. THE App SHALL render the Threshold screen within 1.5 s on a cold static host with no prior cache.
3. THE App SHALL complete a full Reading computation from a Fixture in under 300 ms on a mid-range laptop.
4. THE App SHALL cancel all event listeners, animation frames, and timers registered by a Screen when the visitor navigates away from that Screen.
5. WHEN the visitor navigates away from the vigil Screen before the flame is extinguished, THE App SHALL call `run.stop()` and SHALL ensure no interval or animation frame continues firing.
6. THE App SHALL deduplicate concurrent API requests for the same Slug: a second navigation to an in-flight Slug SHALL await the existing request rather than issuing a new one.
7. THE App SHALL sanitise all text from the Snapshot before rendering: user-controlled Snapshot fields SHALL reach the DOM only through `textContent` or `setAttribute` on a validated URL attribute; `innerHTML` SHALL NOT be used for any Snapshot-sourced string.
8. WHEN a URL is rendered as a link, THE App SHALL verify it matches `^https://github.com/` before setting the `href`; non-matching URLs SHALL be rendered as plain text.
9. THE App SHALL log no errors to the console during a normal investigation using a Fixture on a cold load.
10. WHERE the GitHub token or any other credential is used, THE App SHALL keep it server-side only; THE App SHALL NOT embed tokens, API keys, or secrets in client-side code or in `public/`.

---

### Requirement 14: Eliminate Incomplete Functionality

**User Story:** As a visitor, I want every visible control to do what it says, so that I am never confused by a button that does nothing or a route that is broken.

#### Acceptance Criteria

1. THE App SHALL ensure every rendered button, link, and form control performs its labelled action; THE App SHALL NOT render controls that have no implementation.
2. THE App SHALL show no console errors, no `404` responses to its own assets, and no uncaught promise rejections during any navigation path covered by the six Fixtures.
3. WHEN the visitor navigates to an unrecognised hash route, THE App SHALL redirect to `#/` within one render cycle; THE App SHALL NOT show a blank screen or a JavaScript error.
4. WHEN the visitor navigates to `#/read/{slug}/certificate` for a Slug with no stored Certificate and no active Session, THE App SHALL show the placeholder certificate state with a link to start the vigil; THE App SHALL NOT show a broken or empty layout.
5. THE App SHALL remove all static placeholder text, mock statistics, and hard-coded sample data from production screens; demo values SHALL appear only in Fixture-backed exemplar readings.
6. WHEN a Testimony quote's source URL is absent or invalid, THE App SHALL omit the link and render the provenance line as plain text; THE App SHALL NOT render an `href` with an empty or non-GitHub value.
7. THE App SHALL pass `npm run build` with zero TypeScript errors and zero Vite warnings about unresolved imports.
8. WHEN the visitor uses the archive export/import round-trip, THE App SHALL produce a JSON file that re-imports cleanly and matches the original stored data byte-for-byte on all string fields.

---

## Correctness Properties (property-based tests)

The following properties extend the existing fast-check suite in `src/core/__tests__/`. Each new property targets logic introduced or modified by this enhancement.

**P-ENH-1 — Vitality band consistency.** For any valid Metrics, the computed Vitality integer falls within exactly one of the five bands (Alive, Dormant, Fading, Critical, Presumed Abandoned), and the band label returned by the band-classifier matches the integer.

**P-ENH-2 — Plan step count.** For any Reading whose cause is not `unknown` and whose Verdict is not `alive`, `plan.ts` returns exactly three steps. For `unknown` cause or `alive` Verdict, it returns zero steps.

**P-ENH-3 — Plan step metric citation.** For every PlanStep in a non-empty plan, the `basis` field contains a string that matches one of the nine Metric field names; no PlanStep has an empty `basis`.

**P-ENH-4 — Slug normalisation round-trip.** For any string that `parseSlug` returns non-null for, `parseSlug` applied to the full `https://github.com/{owner}/{name}` URL form produces the same `{ owner, name }` as `parseSlug` applied to the `owner/name` form.

**P-ENH-5 — Timeline monotonicity.** For any Snapshot, the derived timeline events are sorted in non-decreasing ISO date order; no event appears twice.

**P-ENH-6 — Certificate text round-trip.** For any Certificate serialised to plain text by `certificateText()`, the verdict word, slug, vitality integer, and witness string all appear verbatim in the output; parsing the output back extracts the same values.

**P-ENH-7 — Storage schema validation.** For any `Store` object serialised to JSON and immediately parsed back through `load()`, the result is structurally equal to the original; no field is dropped, coerced, or invented.

**P-ENH-8 — Animation property constraint.** No Spring_Transition registered by the UI layer sets `width`, `height`, `top`, `left`, or `margin` as an animated property; the only animated CSS properties are `transform` and `opacity`.

---

## Non-Functional Requirements

- **NFR-ENH-1** THE App SHALL pass WCAG 2.1 AA for all text colour combinations used in `theme.css`.
- **NFR-ENH-2** THE App SHALL produce a Lighthouse Performance score of ≥ 90 on a cold load with a Fixture reading.
- **NFR-ENH-3** THE App SHALL add no npm dependency without a written justification in this spec or the design document; the existing devDependencies (`fast-check`, `typescript`, `vite`, `vitest`) are the ceiling.
- **NFR-ENH-4** THE App SHALL deploy as a fully static build in `dist/` with no server-side rendering, no edge functions, and no credentials in the build output.
- **NFR-ENH-5** THE App SHALL honour all three user preference media queries: `prefers-reduced-motion`, `prefers-contrast`, and `prefers-color-scheme` (dark is the default; a forced-light override is out of scope).
