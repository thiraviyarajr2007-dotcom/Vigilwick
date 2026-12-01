# Mentor update — paste into the Kiroween 2026 ChatGPT project

Copy everything inside the block below into the ChatGPT project chat.

```
KIROWEEN 2026 — PROJECT STATUS (23 Nov 2026)

DEADLINE: Fri 4 Dec 2026, 2:00 PM PT = Sat 5 Dec 2026, 3:30 AM IST.
Judging: 16 Dec 2026 – 29 Jan 2027. Winners around 3 Feb 2027.
The app must stay free and online for judges until 29 Jan 2027.

1. WHAT WE ARE BUILDING
Vigilwick — "a vigil for abandoned software".

Paste an abandoned open-source repository. The app performs a forensic reading of
its death from public GitHub data, then lets the repository testify in its own
words: five lines, each a verbatim quote from its own commits, issues and releases,
each carrying date, author and link. It never generates a quote — a line that is
not in the snapshot cannot be rendered at all.

The testimony only advances while the visitor keeps a flame lit with their
attention (tab visible, no 25s idle). Leaving makes the flame gutter, pauses the
reading, records the interruption, and resumes at the same line. That produces a
witness record, which is half of what the visitor takes away.

The reading ends in a death certificate (verdict, cause of death with written
evidence, vitality 0-100, witness record) and a downloadable revival kit: a triage
list built from the real unresolved issues, a working CI workflow, and a
maintenance record.

Design split: 85% forensic tool (Séance), 15% attention ritual (Nightwatch). The
attention mechanic is not a second feature bolted on; it produces the artifact and
sets the pacing.

2. CATEGORY — Resurrection, conditional
The rules define it as "Bring your favorite dead technology back to life". A tool
that only diagnoses would be an arguable theme fit, and Stage One is pass/fail on
theme fit, so the revival kit exists to make the product produce the first commit
of the resurrection rather than a report about one.

HEDGE: the category is one form field and the app carries no theme-specific code.
If the kit is not working end-to-end by 1 Dec (feature freeze), we flip the field
to Costume Contest ("build any app, haunting UI") at zero build cost. Decision
date is 1 Dec, not 4 Dec.

3. RULES AUDIT — complete, full text read 23 Nov
Confirmed: India is eligible; deadline is fixed with no extensions; /.kiro must be
at the repo root and must NOT be gitignored (could disqualify); repo must be public
GitHub with a license visible in About; video under 3 minutes, public on YouTube, no
copyrighted music; 4,000 credits requested by 1 Dec 12:00 PM PT, redeemed by 4 Dec.

New or notable:
- Registration opened 13 Oct and closes 4 Dec.
- Prizes: Overall $30k / $20k / $10k; Category $5k x4; Best Student per category
  $1,500 + 1 year Kiro Pro Max (4 awards); Best Demo $1,000 (requires top 10% of
  overall scores AND top Presentation); Blog 2,000 credits x100; Social Blitz
  3 months Pro+ x5.
- An entry can win one Overall OR one Category prize, plus any number of Bonus prizes.
- Stage One may use "automated AI-driven analysis", so the plain-text description
  should name Kiro, spec, hooks and steering explicitly.
- Redeemed credits expire 31 Dec 2026, 11:59 PM PT.
- All submission materials must be in English.

4. STACK
Vite + TypeScript strict, vanilla DOM (Stitch exports plain HTML/CSS, so it maps
1:1), plain CSS custom properties, Vitest + fast-check, static build.

Hard rule: src/core is pure — no DOM, no fetch, no storage, no clock. Time is
injected as an ISO date string. That single decision is what makes the invariants
testable rather than aspirational.

5. KIRO EVIDENCE — built into the repo, not written up at the end
- Spec: .kiro/specs/vigil-core/{requirements,design,tasks}.md — EARS requirements
  plus 11 correctness properties.
- Steering: product, tech, structure, design-language (fileMatch on css + ui).
- Hooks: lint on save; run the property suite on every src/core save; append to the
  usage log on Stop.
- MCP: Playwright server for visual verification of rendered states.
- PBT with fast-check, the technical centrepiece:
  P1 totality; P2 vitality monotone in staleness; P3 determinism;
  P4 quote integrity (every quote must exist in the snapshot);
  P5 provenance completeness; P6 verdict severity monotone in time;
  P7 terminal immunity (archived => buried); P8 boundary exactness at 179/180,
  364/365 and 729/730; P9 vigil log monotonicity; P10 cause evidence;
  P11 kit integrity (no issue number in the kit that is not in the snapshot).
- Still to do: use one Kiro power, create one custom agent (a quote auditor), and
  log both.

6. REPOSITORY
vigilwick/ — README.md; STITCH-PROMPT.md (six screens); LICENSE (MIT, author name
still a placeholder); docs/concept.md (rationale, scoring, 3-minute video script,
Devpost category answer); docs/kiro-usage.md; .kiro/{specs,steering,hooks,settings}.

7. STATUS
Done: concept locked; spec, steering and hooks written and JSON-validated; rules
audited; Stitch prompt ready.
Not done: Devpost signup, Kiro account and IDE, the 4,000 credit request, the
GitHub repo, the Stitch design pass, any application code.
Next seven days: core logic and property tests (24-25 Nov); reading, testimony and
vigil screens (26-28); certificate and revival kit (29); polish and accessibility
(30); deploy (30 Nov - 1 Dec).

8. QUESTIONS FOR THE MENTOR
a) Theme fit. Does a revival kit — a real triage list, a working CI workflow and a
   maintenance record, downloaded rather than pushed — read as "bringing something
   back to life" in a pass/fail Stage One? If not, Costume Contest is the fallback.
b) The attention gate is the riskiest design choice: dramatic on video, possibly
   irritating to a judge who tabs away mid-review. With a 25s idle threshold, a
   visible "release the vigil" control, and a certificate marked "unwatched" when
   released, is that enough mitigation, or should the gate default to off in the
   live build and only be switched on in the video?
c) Which Kiro feature is most under-used by other entrants that we should lean into
   without spreading thin over the remaining eleven days?
```
