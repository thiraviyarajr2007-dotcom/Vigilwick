# UI prompt — single paste

One prompt, one paste. Everything the designer needs is inside the block; nothing refers to another document.

---

```
Design a web app called Vigilwick. It performs a forensic reading on an abandoned
open-source repository, then lets that repository testify in its own words while the
visitor keeps a candle flame lit with their attention. The reading ends in a death
certificate and a downloadable revival kit.

The look is a candle-lit reading room at night: an editorial, print-inspired
mortuary ledger, not a dashboard. Quiet, archival, exact. Not a Halloween app —
no skulls, bats, pumpkins, cobwebs, dripping blood, purple-green gradient,
glassmorphism, neon or glow except the flame itself.

COLOUR (define as CSS variables on :root)
--void      #0A0C0B   page ground, near-black with a green cast
--cellar    #121614   panel ground
--smoke     #1C221E   raised surface
--tallow    #E9E2D1   primary text, candle wax, never pure white
--bone      #A6ACA2   secondary text
--wick      #3A3027   1px hairlines, spent elements
--flame     #F2B25C   accent, the only thing allowed to glow
--ember     #C8672A   the flame guttering
--verdigris #6E8F80   links and provenance
--scab      #7C2F2C   used exactly once on the whole app, on the words naming a
                      cause of death

TYPE
Cormorant Garamond — display, verdicts, the certificate title.
Spectral — body copy and the quoted testimony.
JetBrains Mono — every number, date, hash, count and link, tabular figures.
The governing rule: prose is spoken, numbers are engraved. Anything the machine
measured is monospace.

STRUCTURE
Hairlines and dark air, never cards. 1px rules in --wick, a 24px base unit, a long
vertical rhythm, generous negative space, no drop shadows. No rounded corners
except one circular hold control. Status is never a pill or a badge — it is a large
display word with a monospace sub-line beneath it:

  DEAD
  14/100 · maintainer exhaustion · last commit 2020-03-11

SIX SCREENS at 1280x800. Dark ground on all of them except the certificate.

1. THRESHOLD — almost empty, centred low. A single input sitting on a hairline rule,
   small-caps label REPOSITORY, placeholder "owner/repository". Below it six
   suggested repositories as text links in verdigris separated by thin dots, each
   with its verdict in monospace at the end: facebook/react · ALIVE. A quiet note:
   "Read from GitHub. Six readings are held locally for offline use." One text
   action: "Begin the reading →". A small footer: "No account. Nothing leaves your
   browser but the repository name."

2. THE READING — a two-column ledger on --cellar. Left: the verdict as a very large
   display word, then "6/100" in monospace, then the cause, then a hairline, then
   "evidence:" followed by one monospace sentence citing the numbers that produced
   it. Right: eight metric rows — label left in --bone small caps, value right in
   monospace tallow, hairline separators between rows, no zebra striping: days since
   last commit, commits / 90d, contributors active / total, open issues, median age
   of open issues, open PRs older than 180d, days since last release, archived.
   Along the bottom, eight small struck matches, lit ones in flame, spent ones in
   wick.

3. THE TESTIMONY — the hero screen, give it the most care and the most air.
   Top: a candle stub with a 120px flame and one soft radial halo.
   Middle: the ghost's single line in 32px Spectral, one line visible at a time, and
   beneath it a monospace provenance row: ISSUE #2314 · opened 2019-06-02 · by
   mislav · ↗ with the arrow in verdigris.
   Bottom: five small ticks, delivered ones tallow, the current one flame, the rest
   wick, and the instruction "hold the flame — do not look away".

4. THE VIGIL — the testimony scene with everything behind dimmed to 35% opacity.
   The flame guttering at half height and desaturated. One centred serif line:
   "The flame is low." Monospace beneath: "paused at line 3 of 5 · 00:41". Below it
   a 64px circular outline containing HOLD, with "press and hold 0.8s" under it.

5. THE CERTIFICATE — the only light screen, and it should feel earned. Tallow paper,
   portrait, about 560x780, 4% grain texture, like a printed card. Small caps
   CERTIFICATE OF DEATH; the repository name in display serif; a hairline with a
   tiny flame glyph centred on it; three label-value rows VERDICT / CAUSE /
   VITALITY in monospace; LAST WORDS as a serif quotation with its monospace
   provenance beneath; THE REVIVAL PLAN as three numbered one-line steps, each
   ending in the metric it came from, in monospace; WITNESS RECORD in monospace —
   "kept the vigil 3m 48s · guttered twice · finished 21:04". Outside the card,
   three text actions: Save as image, Copy the reading, Download the revival kit.

6. THE ARCHIVE — a dense ledger list. One row per reading: repository name in serif,
   verdict in small caps, vitality monospace right-aligned, date read monospace,
   "open →" in verdigris. Four counters above the list in monospace: readings,
   buried, dead, revived. Empty state: "No readings yet. / The first one is free."

CONTENT — use real names, not lorem ipsum. The dead example is github/hub: BURIED,
6/100, cause archived, last commit 2021-06-04. The living example is facebook/react:
ALIVE, 94/100. Sample issue titles and provenance are placeholder copy that will be
replaced by live data at runtime.

Motion is restrained: the flame sways over 1.8s and nothing else moves.

Deliver semantic HTML and CSS, the token block at the top of the stylesheet, and one
file per screen. Use real <table>, <ol>, <dl> and <blockquote> where they fit. If you
can only make one screen exceptional, make it the Testimony.
```
