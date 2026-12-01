# Tasks — vigil-core

Order matters: the core is finished and proven before any screen is styled, because the property tests are the submission's technical argument.

## Phase 0 — Skeleton

- **T0.1** `npm create vite@latest vigilwick -- --template vanilla-ts`; enable `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
  **Verify:** `npx tsc --noEmit` exits 0.
- **T0.2** Add Vitest + fast-check; `npm test` runs with zero tests and exits 0.
  **Verify:** the command exits 0 on a clean tree.
- **T0.3** Create `src/core/index.ts` with the type exports only; create empty barrels for `ui/` and `io/`.
  **Verify:** `npm run build` succeeds and the bundle is under 30 KB.
- **T0.4** Copy `theme.css` tokens from the steering design language.
  **Verify:** `getComputedStyle(document.documentElement).getPropertyValue('--flame')` returns `#F2B25C` in the browser console.
- **T0.5** Confirm the three Kiro hooks fire (save a `.ts` file, save a file under `src/core/`, end a session).
  **Verify:** ESLint runs on save; the core test command appears in the output; `docs/kiro-usage.md` gains a line after `Stop`.

## Phase 1 — The core, proven

- **T1.1** `dates.ts`: `toDay`, `daysBetween` with future clamping.
  **Verify:** unit tests cover 2028-02-29, month ends and a negative interval.
- **T1.2** `metrics.ts`: all nine fields from `RepoSnapshot`.
  **Verify:** a hand-built snapshot with known values produces the expected `Metrics` object exactly.
- **T1.3** `verdict.ts`.
  **Verify:** tests at 179/180, 364/365, 729/730 and `archived`.
- **T1.4** `cause.ts` with evidence strings.
  **Verify:** one test per branch and one for `unknown`; each non-unknown evidence string matches `/\d/`.
- **T1.5** `vitality.ts`.
  **Verify:** integer output for 1,000 random metric sets; 0 for a fully rotten repo; 100 for a fresh one.
- **T1.6** `testimony.ts`.
  **Verify:** a snapshot missing releases yields four quotes; a snapshot missing issues yields at most two; no quote has an empty field.
- **T1.7** `revivalPlan.ts`.
  **Verify:** always three steps; every step's `basis` names a metric.
- **T1.8** Property tests P1–P11 in `core/*.property.test.ts`.
  **Verify:** `npm test` green with ≥ 90 % line coverage on `core/`; deliberately break P4 by returning a fabricated quote and confirm the suite fails.

## Phase 2 — Reading screen

- **T2.1** Router with `#/`, `#/read/:owner/:repo`, `.../testimony`, `.../certificate`, `#/archive`.
  **Verify:** every route renders on a cold load and on reload.
- **T2.2** `metrics-table.ts` as a real `<table>` with `<caption>` and `<th scope="row">`.
  **Verify:** keyboard focus order is input, link, action; a screen reader announces row labels.
- **T2.3** Verdict block and the eight-match vitality strip.
  **Verify:** the strip has an accessible label and all eight squares report their state in text.
- **T2.4** Provenance/evidence line, including `unknown`.
  **Verify:** the cause word is the only `--scab` text on the page.

## Phase 3 — Testimony and vigil

- **T3.1** `flame.ts` with `lit` / `guttering` / `out` and a visually-hidden live region.
  **Verify:** toggling the class changes the announced text; the element is `aria-hidden="true"`.
- **T3.2** Vigil reducer with the event union from the design.
  **Verify:** replaying a fixed event sequence produces a deterministic state snapshot; P9 passes.
- **T3.3** Presence wiring: `visibilitychange`, 25 s idle debounce, `blur`, 250 ms tick, teardown on unmount.
  **Verify:** switching tabs pauses within 300 ms; returning resumes at the same line; no interval survives navigation (check with the performance monitor).
- **T3.4** Hold-to-relight (800 ms) with a visible ring progress.
  **Verify:** a 400 ms press does nothing; an 800 ms press relights; keyboard `Enter` held for 800 ms also works.
- **T3.5** `release the vigil` control.
  **Verify:** releasing sets `watched: false` on the reading and the certificate renders `unwatched`.

## Phase 4 — Certificate

- **T4.1** Certificate layout per the design language, on tallow paper.
  **Verify:** at 1280×800 and at 390 px wide the card remains legible and nothing overlaps.
- **T4.2** PNG export via canvas at 2×, with fonts awaited before drawing.
  **Verify:** the exported PNG contains the verdict, the quote and the witness record, checked visually.
- **T4.3** Copy as text.
  **Verify:** the clipboard content contains no markup and no missing fields.
- **T4.4** `revivalKit()` in `core/` — three files, deterministic, nothing invented.
  **Verify:** a golden-file test against the dead fixture; two consecutive calls are byte-identical; every issue number in `TRIAGE.md` exists in the snapshot (P11).
- **T4.5** Store-only zip writer and the download action.
  **Verify:** the produced zip opens in Windows Explorer and `unzip -t` reports no errors; the three paths land exactly as named, including the dotted workflow folder.
- **T4.6** The "Revive" control on the certificate, absent for an `alive` reading.
  **Verify:** an alive fixture shows no control; a dead fixture downloads a kit containing exactly three files.

## Phase 5 — Archive

- **T5.1** `storage.ts` with `schemaVersion: 1`, migration hook and quota handling.
  **Verify:** writing with a full quota does not throw; the UI shows the "history will not be kept" note.
- **T5.2** Archive list, four counters, empty state.
  **Verify:** deleting a reading removes it after reload; export/import round-trips byte-identically.
- **T5.3** Reject malformed import documents.
  **Verify:** importing a truncated JSON shows an error and leaves the archive unchanged.

## Phase 6 — Data paths

- **T6.1** `fixtures.ts` and six commit snapshots with a `manifest.json`.
  **Verify:** all six load offline with the network throttled to offline.
- **T6.2** `github.ts` adapter: repo, commits, contributors, issues, pulls, releases; 8 s timeout; rate-limit detection.
  **Verify:** with a mocked 403 the reading falls back to a fixture; with no fixture the recovery message names the failure.
- **T6.3** Threshold screen with six suggestions and the source note.
  **Verify:** invalid input shows an inline error and does not navigate.

## Phase 7 — Polish

- **T7.1** Motion per the design language, including `prefers-reduced-motion`.
  **Verify:** with reduced motion on, no element translates or sways; states still change.
- **T7.2** Accessibility sweep: focus-visible, 44 px targets, heading order, AA contrast.
  **Verify:** axe reports zero violations on all six screens.
- **T7.3** `?demo=1` seeded path that opens a dead repository instantly.
  **Verify:** one URL takes a judge from cold load to testimony in under two seconds.
- **T7.4** Error, empty and "silent repository" states.
  **Verify:** each is reachable with a fixture that triggers it; none shows a blank screen.

## Phase 8 — Ship

- **T8.1** `npm run build`, relative base path, deploy to a static host.
  **Verify:** incognito load, hard refresh on a deep route, and the whole flow on a phone.
- **T8.2** Record the 3-minute video to the script in `docs/concept.md`.
  **Verify:** under 3:00, public on YouTube, the app visibly running end to end.
- **T8.3** Devpost write-up: category, features, Kiro evidence, live URL, repo URL.
  **Verify:** a stranger can read the write-up and reproduce the reading without asking a question.

## Phase 9 — Evidence

- **T9.1** Keep `docs/kiro-usage.md` current from the first session, not at the end.
  **Verify:** at least one dated entry per working day.
- **T9.2** Confirm `.kiro/` is committed and absent from `.gitignore`.
  **Verify:** `git ls-files .kiro | wc -l` is greater than zero.
- **T9.3** Rehearse the video twice against a stopwatch before the final take.
  **Verify:** two consecutive runs under 3:00.
- **T9.4** Use at least one Kiro power and record which one, and the moment it changed a decision.
  **Verify:** `docs/kiro-usage.md` names it; the write-up answers the powers prompt without hand-waving.
- **T9.5** Create one custom agent — a quote auditor that re-checks every rendered line against the snapshot — and record where it ran.
  **Verify:** the agent rejects a deliberately corrupted quote, and the rejection is in the log.
- **T9.6** Decide the category on **Dec 1**, at the feature freeze, together with T9.4.
  **Verify:** the revival kit works end to end → Resurrection. It does not → Costume Contest, and the Devpost category field is changed the same day, not on Dec 4.
