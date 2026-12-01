# Vigilwick — concept, rationale, and demo

**One line:** Vigilwick performs a forensic reading on an abandoned open-source repository, and the repository testifies in its own words — but only for as long as you keep the flame lit.

**Category:** Resurrection.
**Tagline:** *Dead code doesn't haunt you. It waits.*

---

## 1. Why this shape wins

The previous concept (a job-application cemetery) was a **metaphor-CRUD**: beautiful surface, nothing underneath. It scored roughly Impact 5 / Tech 4 / Innovation 5 because the data was one person's, the computation was date subtraction, and the audience was the builder.

Vigilwick inverts it. There is a real tool, and the haunting is a costume on top of it:

| Layer | What it actually is | Judging criterion it feeds |
|---|---|---|
| **Reading** | A forensics engine over public GitHub data: commit cadence, contributor attrition, issue decay, PR rot, release silence → verdict, cause of death, vitality 0–100 | Impact, Tech |
| **Testimony** | The repo "speaks" in five lines, each one a **verified quote** from its own commits/issues/releases with date, author and link. Nothing is generated. | Innovation, Tech |
| **Vigil** | The testimony only advances while your attention holds the flame; leaving the tab makes it gutter. The session ends as a **witness record**. | Design, Presentation |
| **Certificate** | A shareable death certificate: verdict, cause, last words, vitality, witness record, and a three-step revival plan | Presentation |
| **Revival kit** | A downloadable first commit: real triage list, a CI workflow, a maintenance record. Nothing invented, nothing pushed. | Impact, Innovation |

The 85/15 split: **Séance is the product, Nightwatch is the ritual that surrounds it.** The attention mechanic is not a timer bolted on; it produces the second half of the artifact (the witness record) and sets the pacing that makes the ghost readable.

---

## 2. The four acts

### Act 1 — The Reading
Input: `owner/repo` (or one of six bundled repositories).

Computed and displayed:

- days since last commit
- commits in the last 90 days
- contributors active in the last 365 days vs. total
- open issues, and the **median age** of those still open
- open pull requests older than 180 days
- days since last release
- archived flag

Output: a **verdict**, a **cause of death**, and a **vitality** number.

| Verdict | Rule |
|---|---|
| `buried` | repo is archived |
| `dead` | ≥ 730 days since last commit |
| `dying` | ≥ 365 |
| `dormant` | ≥ 180 |
| `alive` | < 180 |

| Cause | Precedence |
|---|---|
| `archived` | the maintainer pulled the sheet over it |
| `maintainer-exhaustion` | median open issue age ≥ 180d **and** top contributor silent ≥ 365d |
| `stalled-release` | ≥ 3 stale open PRs **and** no release in ≥ 365d |
| `silent-abandonment` | no commit in ≥ 365d, but issues still unanswered |
| `unknown` | data insufficient — stated honestly, never guessed |

Every cause carries a one-line **evidence string** naming the numbers that produced it.

### Act 2 — The Testimony
Five lines, each one a real artifact:

1. The oldest **unresolved issue** — title, opened, link.
2. The **last commit message** — verbatim, dated.
3. The **top contributor's final commit** — their last word, dated.
4. The most-discussed **open issue** — title, comment count, link.
5. The **last release note**, or a plain "there was no release" line.

Hard rule: **a quote that does not exist in the fetched snapshot is impossible.** Every line renders from a record object carrying `kind`, `text`, `at`, `author`, `url`. Tests assert byte-equality after whitespace normalisation, so paraphrasing, summarising or generating text is detectable — and property-based tests make it un-shippable.

### Act 3 — The Vigil
The testimony advances only while the flame is lit:

- `document.visibilityState === 'visible'`
- no pointer/keyboard idle longer than 25 s

Leave → the flame **gutters**, the testimony pauses, the witness log records `{at, reason}`. Return → it resumes from the same line, never from the start. Guttering for more than 60 s **extinguishes** the flame; relighting requires an 800 ms hold, which is a small deliberate ceremony rather than a click.

The ending is a **witness record**: `you kept the vigil 3m 48s · the flame guttered twice · the ghost finished its sentence at 21:04`.

A "release the vigil" control exists and is visible. Using it turns the gate off for the session and marks the certificate **unwatched** — honest rather than hidden.

### Act 4 — The first commit
The certificate is a record; the kit is an act. For any reading that is not `alive`, the app emits a download containing three files:

- `TRIAGE.md` — the real unresolved issues, oldest first, capped at twenty, each with number, title, age and link
- `.github/workflows/revive.yml` — a working CI workflow, no secrets, no network calls
- `MAINTENANCE.md` — verdict, cause, evidence and capture date, stated without flattery

Nothing is invented and nothing is pushed. It is the first commit of the resurrection, handed over as a file instead of described in prose.

---

## 3. Why this scores

| Criterion | Score | Argument |
|---|---|---|
| **Potential Impact** | 8/10 | "Is this dependency already dead?" is a question every developer asks, and maintenance health is an established category (npm health, Snyk, OpenSSF). The framing makes the answer memorable instead of a table. |
| **Technological Implementation** | 8/10 | Real API integration with a fixture fallback, a deterministic scoring model, and nine property-based invariants — including provable quote integrity and monotonicity. Then Kiro steering, hooks, MCP and a spec that a judge can read. |
| **Design** | 9/10 | The metaphor is literal, not a palette: the flame *is* the reading's progress, and the certificate is a physical-feeling object. |
| **Innovation** | 8/10 | Public dataset + unusual combination (forensics + vigil ritual + attention economy), and the "no fabricated quote" rule is a genuinely rare stance for an AI-era hackathon. |
| **Presentation** | 9/10 | Three visible state changes in 20 seconds: alive → dead, flame guttering, certificate forming. |

Honest risks:

- **Presence gating can annoy judges.** Mitigated by the 25 s threshold, the visible release control, and the fact that the gate only dims — it never destroys progress.
- **Network at demo time.** Mitigated by six committed fixtures; the app says which source it used.
- **GitHub rate limit (60/h unauthenticated).** ~6 requests per repository, fixtures cover the rest.
- **Theme fit.** The rules define Resurrection as *"bring your favorite dead technology back to life"*. A reading alone would be an arguable fit, which is why the revival kit exists — and why the fallback on Dec 1 is Costume Contest, which constrains nothing and costs no eligibility.

---

## 4. The 3-minute video script

| Time | Shot |
|---|---|
| 0:00 | "Every dependency you use will die. Nobody marks the grave." |
| 0:15 | Paste a living repo → tall flame, `ALIVE`, metrics cited. |
| 0:35 | Paste a dead repo → the room dims, the verdict lands: `DEAD · maintainer-exhaustion · 14/100`. |
| 1:00 | The testimony begins. Five lines, each with date, author, link on screen. |
| 1:30 | Tab away. The flame gutters. Cut back: it resumed mid-sentence. |
| 1:50 | Witness record appears under the testimony. |
| 2:10 | The revival plan: three concrete actions derived from the data. |
| 2:30 | Certificate forms, exports. |
| 2:45 | Kiro evidence: spec files, a hook firing, a property test failing then passing. |

---

## 5. Devpost category answer (paste this)

> We're building for **Resurrection**. Vigilwick performs a forensic reading on an abandoned open-source repository — when it last committed, which maintainers left and when, which issues were never answered — and lets the repository testify in its own words, using only verified quotes from its own commits and issues, never generated ones. You have to keep a flame lit with your attention while it speaks, and you leave with a death certificate plus a revival kit — the real triage list and a working CI workflow — which is the first commit of the resurrection rather than a report about one.

---

## 6. Naming

**Vigilwick** — *vigil* (the watch you keep) + *wick* (the thing that burns down). Both halves of the 85/15 blend are in the name, and it is not a real product: the only web hit is an unrelated people-search artefact.

Rejected: *Wickwatch* (an existing Apple candle-safety app and an open-source trading dashboard), *Thanatosis* (previous concept, dead), *Séance* (crowded), *Necrology* (generic).
