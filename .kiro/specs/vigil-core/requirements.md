# Requirements — vigil-core

## Glossary

- **Snapshot** — a trimmed, immutable capture of one repository: metadata, up to 100 commits, contributors, issues, pull requests, releases, plus `capturedAt`.
- **Reading** — the computed result: metrics, verdict, cause, vitality.
- **Verdict** — one of `alive | dormant | dying | dead | buried`.
- **Cause** — one of `archived | maintainer-exhaustion | stalled-release | silent-abandonment | unknown`.
- **Quote** — a verbatim string from the snapshot with `kind`, `at`, `author`, `url`. Never generated.
- **Vigil** — the attention gate over the testimony.
- **Witness record** — what the visitor did during the vigil.

---

## R1 — Enter a subject

**As** a developer evaluating a dependency, **I want** to name a repository, **so that** I get a reading.

- **R1.1** When the visitor submits a value matching `owner/repo`, the system shall obtain a snapshot and show which source supplied it (`live` or `fixture`).
- **R1.2** When the network request fails, times out after 8 s, or is rate-limited, the system shall fall back to a bundled fixture **only if** one exists for that repository; otherwise it shall show a recovery message naming the failure.
- **R1.3** If the submitted value is not `owner/repo`, the system shall show an inline error and shall not navigate.
- **R1.4** The system shall display the snapshot's `capturedAt` date on every screen that renders the reading.

## R2 — The reading

- **R2.1** The system shall derive exactly these metrics: `daysSincePush`, `commits90d`, `contributorsActive`, `contributorsTotal`, `openIssues`, `medianOpenIssueAgeDays`, `staleOpenPrs`, `daysSinceRelease`, `archived`.
- **R2.2** The system shall compute the verdict from `archived` and `daysSincePush` only, by the thresholds in design.md, and the visitor shall not be able to override it.
- **R2.3** The system shall compute the cause by precedence, and shall render a one-sentence evidence string naming the metric values used.
- **R2.4** When no rule matches, the cause shall be `unknown` and the evidence string shall say the data was insufficient.
- **R2.5** The system shall compute vitality as an integer in `[0, 100]` from the five penalties in design.md.

## R3 — The testimony

- **R3.1** The system shall compose up to five quotes in this order: oldest open issue, last commit message, top contributor's final commit, most-commented open issue, last release note.
- **R3.2** Each quote shall carry `kind`, `text`, `at`, `author` and `url`, and the UI shall render all five attributes.
- **R3.3** The rendered `text` shall equal the source record's text after whitespace normalisation. No paraphrasing, truncation with ellipsis, or generated text.
- **R3.4** When a source record does not exist, that quote shall be omitted; the system shall not substitute a placeholder quotation.
- **R3.5** When the snapshot holds no quotable record at all, the system shall show the "silent repository" state instead of an empty testimony.

## R4 — The vigil

- **R4.1** While the document is visible and no pointer or keyboard event has occurred for 25 s, the system shall advance the testimony.
- **R4.2** When attention breaks, the system shall pause advancement, set the flame to `guttering`, and append `{ at, reason }` to the witness log.
- **R4.3** When attention returns, advancement shall resume at the current line; delivered lines shall not be replayed or lost.
- **R4.4** After 60 s of continuous interruption the flame shall be `out`; relighting shall require a press-and-hold of at least 800 ms.
- **R4.5** The system shall always offer a visible `release the vigil` control; using it shall disable the gate for the session and mark the resulting certificate `unwatched`.
- **R4.6** The witness record shall contain `litAt`, `totalLitMs`, `interruptions[]` and `completedAt`.
- **R4.7** The vigil gate shall never delete or rewrite delivered quotes.

## R5 — The certificate

- **R5.1** The certificate shall show repository, `capturedAt`, verdict, cause, vitality, one last-words quote with provenance, the witness record and a three-step revival plan.
- **R5.2** Each revival step shall cite the metric that produced it.
- **R5.3** The certificate shall be exportable as a PNG and copyable as plain text.
- **R5.4** When the cause is `unknown`, the certificate shall say so and shall not present a revival plan as a diagnosis.

## R6 — Archive and portability

- **R6.1** The system shall persist readings in `localStorage` under `vigilwick.v1` with a `schemaVersion` field and a migration path.
- **R6.2** The system shall export and import the archive as JSON, rejecting documents that fail schema validation.
- **R6.3** Deleting a reading shall remove all of its data.
- **R6.4** When `localStorage` is unavailable or full, the system shall continue to function for the session and shall say that history will not be kept.

## R7 — The revival kit

**As** an adopter or returning maintainer, **I want** the first actionable commit rather than a report about one, **so that** the resurrection actually starts.

- **R7.1** For any reading whose verdict is not `alive`, the system shall generate a downloadable kit containing exactly three files: `TRIAGE.md`, `.github/workflows/revive.yml` and `MAINTENANCE.md`.
- **R7.2** `TRIAGE.md` shall list only issues present in the snapshot — number, title, age and link — oldest first, capped at twenty, with the total count stated.
- **R7.3** `revive.yml` shall contain no secrets, no network calls and no third-party actions beyond the official checkout/setup pair, and shall invoke the project's declared test command.
- **R7.4** `MAINTENANCE.md` shall state the verdict, the cause, the evidence string and the snapshot's `capturedAt`, and shall not describe the project as healthy.
- **R7.5** The kit shall be generated entirely client-side. No repository is written to, no token is used, and no branch is created.
- **R7.6** Generation shall be deterministic: the same reading produces byte-identical files.
- **R7.7** For an `alive` reading the kit control shall be absent, not disabled.

## Non-functional

- **NFR-1** A full reading shall render in under 300 ms from a fixture on a mid-range laptop.
- **NFR-2** The app shall work fully offline using the six bundled fixtures.
- **NFR-3** Initial JS shall not exceed 200 KB gzip.
- **NFR-4** Every flame state shall have a text equivalent; the flame shall be `aria-hidden`.
- **NFR-5** All text contrast shall meet WCAG AA, and all interactive targets shall be at least 44 × 44 px.
- **NFR-6** No outbound request other than the public GitHub API for the submitted repository.

---

## Correctness properties (property-based tests)

These are the heart of the submission. Each must be implemented with fast-check against `core/`.

**P1 — Totality.** For any valid snapshot and any `today`, `compute()` returns a verdict in the enum, a cause in the enum and an integer vitality in `[0, 100]`. It never throws and never returns `NaN` or `Infinity`.

**P2 — Monotonic vitality.** Holding the other metrics fixed, increasing `daysSincePush`, `medianOpenIssueAgeDays`, `staleOpenPrs`, `daysSinceRelease` or `inactiveTopContributors` shall never increase vitality.

**P3 — Determinism.** The same snapshot and `today` shall produce deeply equal output on every call, in any order.

**P4 — Quote integrity.** For every returned quote, there exists a record in the snapshot whose normalised text equals the quote's normalised text, and whose `url` equals the quote's `url`. A quote with no source is unrepresentable.

**P5 — Quote provenance completeness.** No returned quote has an empty `url`, empty `at`, or empty `author`.

**P6 — Severity monotonicity in time.** For a fixed snapshot, as `today` advances, the verdict's severity shall never decrease (alive < dormant < dying < dead; `buried` is terminal).

**P7 — Terminal immunity.** Once `archived` is true, the verdict is `buried` and the cause is `archived`, regardless of every other field.

**P8 — Boundary exactness.** `daysSincePush` of 179/180, 364/365 and 729/730 shall map to `alive/dormant`, `dormant/dying`, `dying/dead` respectively. Negative intervals (future dates) shall clamp to 0.

**P9 — Vigil log monotonicity.** Interruptions append and never remove; `totalLitMs` never decreases; a resumed session never reports fewer delivered lines than before the interruption.

**P10 — Cause evidence.** A non-`unknown` cause shall always be accompanied by a non-empty evidence string containing at least one numeric value.

**P11 — Kit integrity.** Every issue referenced in a generated `TRIAGE.md` shall correspond to an issue in the snapshot with the same number and title; the kit contains no issue number that the snapshot does not contain, and no file other than the three declared ones.
