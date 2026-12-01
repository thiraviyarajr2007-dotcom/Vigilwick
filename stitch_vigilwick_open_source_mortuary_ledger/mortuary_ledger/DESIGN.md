---
name: Mortuary Ledger
colors:
  surface: '#121413'
  surface-dim: '#121413'
  surface-bright: '#383a38'
  surface-container-lowest: '#0d0f0e'
  surface-container-low: '#1a1c1b'
  surface-container: '#1e201f'
  surface-container-high: '#282a29'
  surface-container-highest: '#333534'
  on-surface: '#e2e3e0'
  on-surface-variant: '#cbc6bb'
  inverse-surface: '#e2e3e0'
  inverse-on-surface: '#2f312f'
  outline: '#959087'
  outline-variant: '#49473f'
  surface-tint: '#ccc6b6'
  primary: '#ffffff'
  on-primary: '#333025'
  primary-container: '#e9e2d1'
  on-primary-container: '#696457'
  inverse-primary: '#625e51'
  secondary: '#fbba63'
  on-secondary: '#462a00'
  secondary-container: '#875600'
  on-secondary-container: '#ffd5a4'
  tertiary: '#ffffff'
  on-tertiary: '#16362a'
  tertiary-container: '#c7ebd9'
  on-tertiary-container: '#4b6b5d'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e9e2d1'
  primary-fixed-dim: '#ccc6b6'
  on-primary-fixed: '#1e1c11'
  on-primary-fixed-variant: '#4a473a'
  secondary-fixed: '#ffddb6'
  secondary-fixed-dim: '#fbba63'
  on-secondary-fixed: '#2a1800'
  on-secondary-fixed-variant: '#643f00'
  tertiary-fixed: '#c7ebd9'
  tertiary-fixed-dim: '#accebe'
  on-tertiary-fixed: '#002116'
  on-tertiary-fixed-variant: '#2e4d40'
  background: '#121413'
  on-background: '#e2e3e0'
  surface-variant: '#333534'
typography:
  display-lg:
    fontFamily: EB Garamond
    fontSize: 48px
    fontWeight: '400'
    lineHeight: 56px
    letterSpacing: -0.01em
  display-lg-mobile:
    fontFamily: EB Garamond
    fontSize: 32px
    fontWeight: '400'
    lineHeight: 40px
    letterSpacing: 0em
  display-md:
    fontFamily: EB Garamond
    fontSize: 36px
    fontWeight: '400'
    lineHeight: 44px
  verdict-title:
    fontFamily: EB Garamond
    fontSize: 28px
    fontWeight: '500'
    lineHeight: 36px
    letterSpacing: 0.02em
  body-lg:
    fontFamily: Literata
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 30px
  body-md:
    fontFamily: Literata
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  testimony:
    fontFamily: Literata
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  ledger-record:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 20px
    letterSpacing: 0.04em
  ledger-sub:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.06em
  metric-num:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 18px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 3rem
  margin-mobile: 1.5rem
  space-xs: 0.375rem
  space-sm: 0.75rem
  space-md: 1.5rem
  space-lg: 3rem
  space-xl: 4.5rem
---

## Brand & Style
The design system operates as a quiet, somber archival reading room for retired, abandoned, and archived open-source software. The emotional posture is reverence, historical finality, and meticulous record-keeping—eschewing novelty Halloween kitsch, macabre tropes, dripping blood, neon, or decorative skeletons. 

The aesthetic is grounded in classical editorial typography, archival ledger rulings, and nocturnal focus. Surfaces mimic aged register folios kept in low ambient light. Structure is defined by hair-thin rules, measured tabular metrics, and sprawling vertical margins. The single permissible atmospheric glow belongs exclusively to the candle flame icon or its live hold-state trigger; the remaining interface is dry, ink-like, and razor-sharp.

## Colors
The palette evokes an ink-and-parchment ledger bound in dark cloth, viewed by tallow candlelight.

- **Canvas & Ground (`--void: #0A0C0B`):** Deep near-black infused with a cold peat-green undertone. Applied to base canvases and page foundations.
- **Folio Surfaces (`--cellar: #121614` & `--smoke: #1C221E`):** Recessed panels and raised inspection surfaces. Contrast is achieved tonally without elevation blur.
- **Primary Ink (`--tallow: #E9E2D1`):** Unbleached candle wax and sheepskin parchment. Pure `#FFFFFF` is strictly forbidden.
- **Secondary Ink (`--bone: #A6ACA2`):** Dried lichen and chalk. Used for secondary metadata, field labels, and non-active state markers.
- **Archival Boundary (`--wick: #3A3027`):** Ash-charred carbon brown. Reserved strictly for 1px partition rules, bounding crosshairs, and inactive dividers.
- **The Living Flame (`--flame: #F2B25C` & `--ember: #C8672A`):** The primary and secondary warm accents. `--flame` carries the solitary localized light source; `--ember` represents terminal decline or waning vigor.
- **Provenance Ink (`--verdigris: #6E8F80`):** Weathered copper leaf. Applied to terminal hash links, repository commits, and external archival records.
- **Cause of Death (`--scab: #7C2F2C`):** A bruised, oxidized crimson. Used strictly and exclusively once per record: to mark the official autopsy finding or cause of abandonment.

## Typography
The system enforces a dual-register typestyle: **Prose is spoken; numbers are engraved.**

1. **The Classical Voice (EB Garamond & Literata):** Dignified, literary, humanistic. Used for ledger titles, repository epitaphs, verdicts, and quoted maintainer testimony. Typesetting must employ proportional figures when integrated into literary prose.
2. **The Archival Metric (JetBrains Mono):** Cold, exact, indelible. Used for commit hashes, star counts, fork lineages, timestamps, file sizes, and tabular breakdowns. Tabular numerals (`tnum`) must remain active across all monospace levels.
3. **Status Stacking:** A repository's status is always composed of a large serif verdict word (`EB Garamond`) anchored directly above an all-caps, letterspaced monospace diagnostic string (`JetBrains Mono`) separated by an 8px vertical offset.

## Layout & Spacing
The layout relies on a strict 24px baseline rhythm paired with generous vertical air, evocative of bound folio leaves.

- **Column Structure:** A 12-column fluid grid on desktop (`1280px+`) with `1.5rem` (24px) gutters and `3rem` (48px) margins. Collapses to 6 columns on tablet and 2 columns on mobile.
- **Rulings Over Containers:** Structural divisions must use 1px solid rules in `--wick` rather than elevated cards or nested boxes. Content rests directly on the ledger ground (`--void` or `--cellar`).
- **Vertical Pacing:** Use `space-lg` (48px) and `space-xl` (72px) between sequential sections to create an unhurried, contemplative reading pace. Dense vertical clustering is strictly disallowed.

## Elevation & Depth
Elevation is non-physical and flat, achieved exclusively through color stepping and structural ruling:

- **No Dropshadows:** Box shadows, ambient glows on containers, and directional light models are entirely prohibited.
- **Tonal Stepping:** Surfaces exist on three planes: the canvas ground (`--void`), recessed ledgers (`--cellar`), and active reading strips (`--smoke`).
- **Hairline Framing:** Depth transitions are delineated by razor-sharp 1px lines using `--wick`. Outer boundaries may feature simple crosshair intersections (+) at grid coordinates to invoke ledger engraving.
- **The Solitary Glow:** The flame token (`--flame`) is the sole entity permitted optical dispersion. When the solitary candle element or the vigil circular hold control is active, apply a tight, non-diffuse radial warmth: `box-shadow: 0 0 24px -4px rgba(242, 178, 92, 0.25)`. No other UI component may emit light.

## Shapes
All UI surfaces, dividers, inputs, chips, and panels must have `0px` border radius (strict rectilinear forms). 

The only exception across the entire design system is the singular **Vigil Hold Control**: a precise 64px diameter circle (`border-radius: 9999px`) used for holding vigil over a deceased project. No other pill, capsule, or rounded shape is permitted.

## Components

### 1. Ledger Entry (Replaces Cards)
- **Structure:** Framed on top and bottom by 1px solid `--wick` rules. No side borders, no corner rounding, no background elevation unless actively hovered.
- **Hover State:** Background shifts subtly from transparent to `--cellar`.
- **Layout:** Two-tier vertical stack: Top line features the display serif verdict (`display-md`), bottom line displays repository coordinates, final commit timestamp, and lines-of-code metric in `JetBrains Mono`.

### 2. Cause of Death Banner
- **Rule of Singularity:** May appear only once per repository folio.
- **Treatment:** Set in a full-width flat panel colored `--cellar` with a left hairline border (2px) of `--scab` (`#7C2F2C`).
- **Text:** The label `CAUSE OF DISSOLUTION` appears in `ledger-sub` colored `--bone`, followed by the exact diagnosis in `Literata` colored `--tallow`.

### 3. Vigil Action Button & Controls
- **Standard Action:** Text-only or bordered flat box. 1px `--wick` border, `--void` background, `--tallow` text. Hover state switches border to `--flame`.
- **Vigil Hold Button (The Sole Circle):** A 64px × 64px circular trigger centered on the registry terminal. Outlined in 1px `--wick`. When pressed and held, fills progressively with `--flame` from the bottom up, emitting the interface's only soft radial glow upon completion.

### 4. Input Fields & Search Ledgers
- **Styling:** Recessed hairline underline only: a single 1px bottom border in `--wick`. Transparent background.
- **Focus:** Underline shifts to `--tallow`. Caret is non-blinking and colored `--flame`.
- **Typography:** Typed query is rendered in `JetBrains Mono` (`ledger-record`).

### 5. Chips & Metadata Badges
- **Form:** Sharp 0px rectangles with 1px `--wick` borders. No background fill.
- **Content:** Monospace text in `--bone` with numbers formatted in `--tallow`.
- **Spacing:** Inner padding of 4px horizontal, 2px vertical.