---
inclusion: fileMatch
fileMatchPattern: ["**/*.css", "src/ui/**/*.ts"]
---

# Design language — the night ledger

A reading room kept by an archivist. Quiet, exact, candle-lit. Never a Halloween store.

## Tokens

```css
:root {
  --void:      #0A0C0B;
  --cellar:    #121614;
  --smoke:     #1C221E;
  --tallow:    #E9E2D1;
  --bone:      #A6ACA2;
  --wick:      #3A3027;
  --flame:     #F2B25C;
  --ember:     #C8672A;
  --verdigris: #6E8F80;
  --scab:      #7C2F2C;
}
```

`--scab` is reserved for the words naming a cause of death. Nowhere else. `--flame` is the only colour permitted to glow, and only on the flame itself.

## Type

- Display and verdicts: Cormorant Garamond / EB Garamond, 600, caps with 0.08em tracking.
- Body and testimony: Spectral / Source Serif 4, 1.65 line-height, 62ch measure.
- **Every computed value is monospace** — JetBrains Mono, tabular figures: scores, dates, hashes, counts, links.

The governing rule: **prose is spoken, numbers are engraved.** If the machine measured it, it is monospace. If the ghost says it, it is serif and slow.

## Verdict treatment

Never a coloured pill, never a badge. A display-serif word with a monospace sub-line:

```
DEAD
14/100 · maintainer exhaustion · last commit 2020-03-11
```

| Verdict | Word colour | Note |
|---|---|---|
| `alive` | `--tallow` | full flame, warm halo |
| `dormant` | `--bone` | flame at two-thirds |
| `dying` | `--ember` | flame at one-third, slight smoke |
| `dead` | `--tallow` at 80 % | flame low, gutter loop |
| `buried` | `--wick` | no flame, a curl of smoke only |

Status is carried by the word and the sub-line, never by colour alone.

## Flame states

| Class | Visual | Required text equivalent |
|---|---|---|
| `.flame--lit` | full height, warm halo | `the flame is lit` |
| `.flame--guttering` | half height, desaturated, 1.8 s sway | `the flame is low` |
| `.flame--out` | absent, smoke curl | `the vigil has lapsed` |

The flame is the only animated object on any screen.

## Layout

- 24 px base unit. Vertical rhythm is 24 / 48 / 96.
- Hairlines at 1px `--wick`. Structure comes from rules and space, not from cards, borders or shadows.
- No shadow anywhere except a soft radial halo behind the flame.
- Ledger screens: label left in small caps `--bone`, value right in mono `--tallow`.
- The certificate is the only light surface (`--tallow` paper with 4 % grain). It should feel earned.

## Motion

- Testimony line: 600 ms fade-and-rise, 8 px travel. One line at a time, never two.
- Flame: 1.8 s ease-in-out sway, 1–2 % scale, staggered 400 ms per element.
- Vigil dim: 400 ms opacity to 0.35, no blur, no scale.
- Reduced motion: opacity only, no rise, no sway; the flame becomes a static shape and the text still changes state.

## Accessibility floor

- Body text ≥ 4.5:1; mono provenance ≥ 4.5:1 on `--cellar`.
- Focus ring: 2 px `--verdigris` at 2 px offset, always visible, never removed.
- Every interactive target ≥ 44 × 44 px.
- Headings in order; the verdict is the `h1` of its screen.
- The flame is `aria-hidden`; its state is announced through a visually-hidden live region.

## Forbidden

Skulls, bats, cobwebs, pumpkins, dripping blood, purple-green gradients, glassmorphism, neon glow, rounded card stacks, emoji, and any font whose name contains "Creepster".
