# Vigilwick — Final Performance Report

## Baseline vs. Post-Optimization Measurements

- **Previous Manus Lab Lighthouse Baseline (`https://vigilwick.vercel.app/`):**
  - Performance: `86`, Accessibility: `96`, Best Practices: `100`, SEO: `100`
  - LCP: `3.8s`, CLS: `0.017`, TBT: `160ms`
- **Fresh Playwright Mobile (`390x844`) Baseline on Production (`https://vigilwick.vercel.app/`):**
  - TTFB: `263ms`, FCP: `1452ms`, LCP: `1684ms`, CLS: `0.0406`
  - Render-blocking resources: `fonts.googleapis.com/css2?...` and `assets/index-Bf3Ewvb2.css`
- **Post-Optimization Local Production Build (`http://localhost:8790/`, `390x844`):**
  - Change: Switched Google Fonts `<link rel="stylesheet">` in `index.html` to non-render-blocking `rel="preload" as="style"` with `onload` activation and `<noscript>` fallback, preserving all fonts and visual design (`apple-design/SKILL.md` referenced).
  - TTFB: `17ms`, FCP: `196ms`, LCP: `396ms`, CLS: `0.0049`
  - Render-blocking resources: `fonts.googleapis.com` removed from render-blocking list; only local `assets/index-Bf3Ewvb2.css` (`7.01 kB` gzip) remains.

*Note: `lighthouse` CLI is not installed locally; production Lighthouse re-scoring should be run after deploying the updated `index.html`.*
