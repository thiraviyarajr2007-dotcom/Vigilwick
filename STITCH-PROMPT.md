You are designing **Vigilwick**, a web app for a hackathon. Produce six screens as **plain HTML + CSS** (no framework, no build step, no React). I will port your markup into a Vite + TypeScript app, so semantic class names matter more than component libraries.

---

## What the app is

You paste the URL of an abandoned open-source repository. Vigilwick reads its death from public data — last commit, departing maintainers, unanswered issues, rotting pull requests — then the repository **testifies in its own words**: five lines, each a verbatim quote from its own commits and issues, each with date, author and link. The testimony only advances while the visitor keeps a flame lit with their attention. The session ends as a **death certificate**: verdict, cause of death, last words, a vitality number, a witness record, and three steps to revive the project.

Tone: a candle-lit reading room, not a Halloween store. Quiet, archival, exact. Grief handled with dignity, never with jump-scares. Nothing is cute.

---

## Art direction: **the night ledger**

The whole app should feel like a ledger kept by someone who sits with dying things and writes down exactly what they see.

**Palette** (define as CSS custom properties on `:root`):

```css
--void:      #0A0C0B;  /* page ground, near-black with a green cast */
--cellar:    #121614;  /* panel ground */
--smoke:     #1C221E;  /* raised surface, dividers */
--tallow:    #E9E2D1;  /* primary text — candle wax, not pure white */
--bone:      #A6ACA2;  /* secondary text */
--wick:      #3A3027;  /* burnt brown, hairlines, disabled */
--flame:     #F2B25C;  /* the flame, the primary accent, use sparingly */
--ember:     #C8672A;  /* warning / guttering state */
--verdigris: #6E8F80;  /* evidence links, provenance, "this is verifiable" */
--scab:      #7C2F2C;  /* ONLY for the words naming a cause of death */
```

`--flame` is the only thing on the page that may glow. Never glow a button, a badge or a card border.

**Type**

- Display / verdicts: a high-contrast serif — *Cormorant Garamond* or *EB Garamond*, 600 weight, generous letter-spacing on caps (0.08em).
- Body / the ghost's testimony: *Spectral* or *Source Serif 4*, 1.6–1.7 line-height, max 62 characters per line.
- **Every computed number, date, commit hash and link: monospace** — *JetBrains Mono*, tabular figures. This is a hard rule.

**The one governing rule: prose is spoken, numbers are engraved.** Anything the machine measured is monospace and precise (`14/100`, `2020-03-11`, `a3f9c21`). Anything the ghost says is serif and slow.

**Texture & light**

- A very faint paper grain (3–5% opacity, SVG noise) over parchment-coloured panels only.
- A single soot vignette from the bottom of the viewport, where the candle sits.
- Hairlines at 1px `--wick`, never `--smoke`, so structure reads without boxes.
- No drop shadows except one soft halo under the flame.

**Verdict treatment** — status is never a coloured pill. It is a word, set in display serif, with a monospace sub-line beneath it:

```
DEAD
14/100 · maintainer exhaustion · last commit 2020-03-11
```

---

## Screens

### 1. Threshold

Centred, almost empty. A small flame low on the screen. A single input on a hairline rule, label above in small caps `REPOSITORY`.

- Placeholder: `owner/repository`
- Below: six suggested repositories as text links in `--verdigris`, separated by thin dots, each with its verdict in monospace at the end: `facebook/react · ALIVE` / `… · BURIED`.
- A quiet line under the input: `Read from GitHub. Six readings are held locally for offline use.`
- No buttons with fills. A text action: `Begin the reading →`
- Footer, small: `No account. Nothing leaves your browser but the repository name.`

### 2. The Reading

A two-column ledger on `--cellar`. Left column: the verdict block. Right column: the metrics.

- Verdict block: huge word (ALIVE / DORMANT / DYING / DEAD / BURIED), then vitality as `14/100` in mono, then the cause with the only use of `--scab` in the app, then a hairline, then `evidence:` followed by one monospace sentence citing the numbers that produced the cause.
- Metrics table: label in `--bone` small caps, value right-aligned in mono. Rows: `days since last commit`, `commits / 90d`, `contributors active / total`, `open issues`, `median age of open issues`, `open PRs older than 180d`, `days since last release`, `archived`. Row hairline separators only; no zebra striping.
- A spread of eight small squares along the bottom — the vitality rendered as eight struck matches, lit ones in `--flame`, spent ones in `--wick`. Decorative but it must be labelled for screen readers.
- Bottom action: `Hear the testimony →`

### 3. The Testimony

The centrepiece. Three zones, vertically stacked, with a lot of dark air:

1. Top: the flame on a candle stub, roughly 120px tall, with a soft halo. It has three visual states — provide all three as separate elements with modifier classes `.flame--lit`, `.flame--guttering`, `.flame--out`.
2. Middle: the ghost's line. This is the largest serif text on the screen (28–34px), one line at a time, appearing with a slow 600ms fade-and-rise. Beneath it, a **provenance row** in mono at 12–13px: `ISSUE #412 · opened 2019-06-02 · by mdo · ↗` where the arrow is a link in `--verdigris`.
3. Bottom: five small ticks, one per line of testimony. Delivered ticks are `--tallow`, the current one is `--flame`, the rest `--wick`. Beside them, the hold instruction: `hold the flame — do not look away`.

Show one line mid-delivery with a partially drawn flame-height progress bar (a thin vertical rule beside the flame, not a horizontal bar).

### 4. The Vigil — interruption state

A full-bleed dimming of the testimony (not a modal, not a dialog). The flame is guttering, roughly half height and desaturated.

- A single centred line in serif: `The flame is low.`
- Mono beneath: `paused at line 3 of 5 · 00:41`
- A hold-to-relight control: a circular outline 64px with `HOLD` inside, and the instruction `press and hold 0.8s`.
- Everything else is `opacity: 0.35` behind it.

Also design the *extinguished* variant: flame gone, a curl of smoke (simple CSS shape, no image), `The vigil has lapsed.` and `Relight` as a text action.

### 5. The Certificate

A portrait object (roughly 560 × 780) that looks like a printed card on `--tallow` paper with the grain texture — the only light-surface screen in the app, so it should feel earned.

Contents, top to bottom:

- Small caps header: `CERTIFICATE OF DEATH`
- The repository name in display serif, large.
- A hairline rule with a tiny flame glyph in the centre.
- `VERDICT` / `CAUSE` / `VITALITY` as a three-row label-value block, values in mono.
- `LAST WORDS` — one quoted line in serif with quotation marks, then the provenance in mono.
- `THE REVIVAL PLAN` — three numbered actions, each one sentence, each with the metric it is based on in mono at the end.
- `WITNESS RECORD` — `kept the vigil 3m 48s · guttered twice · finished 21:04`
- Footer hairline and `vigilwick` in small caps, plus the capture date in mono.
- Two text actions outside the card: `Save as image`, `Copy the reading`, and — for a dead or dying repository — `Download the revival kit`, which is a small download glyph beside three mono filenames: `TRIAGE.md` · `revive.yml` · `MAINTENANCE.md`. Design it as the second-strongest action on the screen after `Save as image`, because it is the one that leaves the visitor with something to commit.

### 6. The Archive

Dense, ledger-like. A list of past readings, one row each:

`owner/repo` (serif) · verdict (small caps) · vitality (mono, right-aligned) · date read (mono) · `open →` (verdigris)

Above the list, four counters in mono: `readings`, `buried`, `dead`, `revived`. Empty state: `No readings yet. / The first one is free.` with the flame mark.

---

## Constraints

- Plain HTML and CSS only. One `.html` file per screen is fine, plus one shared `theme.css`. You may include a tiny bit of vanilla JS for the flame flicker and the hold-to-relight ring.
- Semantic markup: real `<table>` for metrics, `<ol>` for the plan, `<dl>` for the certificate labels, `<blockquote>` + `<cite>` for last words.
- All text must be selectable real text — no text baked into images.
- Contrast: body text ≥ 4.5:1 on its ground; the mono provenance text ≥ 4.5:1. `--flame` on `--void` is for accent and large text only.
- Keyboard: visible `:focus-visible` ring in `--verdigris` on every interactive element.
- `prefers-reduced-motion`: substitute opacity changes for the flicker and the fade-rise; never leave a state that is conveyed only by movement.
- No web fonts loaded from Google Fonts if you can avoid it — use `@font-face` placeholders with correct fallbacks, I will swap the real files in.
- Desktop first at 1280 × 800, but every screen must survive 390px wide (the certificate scales down, the metrics table stacks label-over-value).

## Do not

- No skulls, bats, pumpkins, cobwebs, dripping blood, or "spooky" display fonts.
- No purple-and-green Halloween gradient.
- No glassmorphism, no neon glow, no rounded-corner cards with shadows.
- No emoji anywhere in the UI.
- No invented statistics or fake repository names — use real, well-known ones.

---

## What to send me back

A zip containing:

1. `theme.css` with the token block at the top.
2. Six `.html` files, named `threshold.html`, `reading.html`, `testimony.html`, `vigil.html`, `certificate.html`, `archive.html`.
3. Any images you used.

I will wire the markup into the TypeScript app, keep the class names, and bind the computed values to the elements — so please give the key slots stable hooks, e.g. `data-bind="verdict"`, `data-bind="vitality"`, `data-bind="testimony-line"`, `data-bind="provenance"`.

If you need to make one screen more beautiful than the rest, make it **the Testimony**.
