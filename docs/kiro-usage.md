# Kiro usage log

One entry per working session, appended not rewritten. This file exists because the Devpost write-up needs specific, dated evidence — and because "we used Kiro" is a claim while a log is a record.

## Template

```
## YYYY-MM-DD — <one-line title>

Shipped: <what a user can now do that they could not do before>
Kiro features: <spec / steering / hook / MCP / property test / agent — only the ones actually used>
Asked: <the prompt or intent given to Kiro, in one sentence>
Produced: <what Kiro generated, and what you rejected or rewrote>
Caught: <the one thing the spec or a test found before the browser did>
Credits: <rough spend, if known>
```

---

## 2026-11-23 — Concept replaced, spec written before any code

Shipped: nothing runnable yet. The product changed from a job-application cemetery to Vigilwick, and the whole spec was rewritten around it.

Kiro features: spec (requirements / design / tasks), steering (product, tech, structure, design language), hooks (lint on save, core tests on save, session log), MCP config.

Asked: "Read the repository and write a spec for a tool that performs a forensic reading on an abandoned repository, lets it testify only in verified quotes, and gates the reading on the visitor's attention."

Produced: a first design that proposed a single `computeReading()` function returning everything. Rejected: splitting verdict, cause, vitality and testimony into four functions is what makes each rule independently testable — a god-function would have made the property suite cosmetic.

Caught: the quote-integrity property (P4). Writing it forced the `Quote` type to require `url`, `at` and `author`, which removed any way to render a line without provenance. That constraint would not have survived three days of feature work; the spec caught it while it was still free.

Credits: 0 spent (spec written by hand, then reviewed against the docs).

---

## Notes for later entries

- The Windows hook matcher needs double-escaped backslashes in JSON: `"src[\\\\/]core[\\\\/].*\\.ts$"` matches `src/core/x.ts` and `src\core\x.ts`.
- Watch the credit burn on `agent`-type hooks: the `Stop` hook injects a prompt every session end, which is intentional but not free.
- Every entry should be able to answer: *what did Kiro do that I would have got wrong alone?* If an entry cannot, it is not evidence, it is a diary.
