---
name: glass-dark-ui
description: Dark-mode Glassmorphism UI design system specification sourced from MengTo/Skills (glass-dark-ui). Enforces translucent frosted glass panels, backdrop-filter blur and saturation refraction, masked multi-stop gradient hairline borders, vibrant chromatic ambient backdrops, high-contrast typography, and prefers-reduced-transparency fallbacks.
---

# Glass Dark UI (`MengTo/Skills`)

Source Repository: `https://github.com/MengTo/Skills` (`--skill glass-dark-ui`)

## Core Architecture & Design Tokens

```css
:root {
  --bg-0: #020617;
  --bg-1: #0b1220;
  --glass-fill: rgba(15, 23, 42, 0.42);
  --glass-fill-strong: rgba(15, 23, 42, 0.62);
  --glass-well: rgba(6, 10, 22, 0.48);
  --text-main: #f1f5f9;
  --text-muted: #94a3b8;
  --accent: #60a5fa;
}
```

## Canonical Frosted Glass Patterns

1. **Multi-Layer Atmospheric Ambient Canvas (Refraction Layer)**:
   - Glass panels MUST sit over a rich chromatic mesh/aurora backdrop (indigo `#6366F1`, cyan `#22D3EE`, violet `#8B5CF6`, slate `#020617`) so `backdrop-filter` refracts real light and color instead of looking like flat opaque `#111420`.
2. **Frosted Panel (`.glass-panel`)**:
   - Combine linear specular top-light sheen (`linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.02))`) with translucent glass fill (`rgba(15, 23, 42, 0.42)`–`0.58`).
   - Pair `backdrop-filter: blur(16px) saturate(140%)` (and `-webkit-backdrop-filter`) for authentic refraction without muddy over-blur (`<= 24px`).
   - Apply dual elevation shadow: deep ambient drop shadow + crisp top inner specular highlight `inset 0 1px 0 rgba(255, 255, 255, 0.14)`.
3. **Masked Gradient Border (`.border-gradient`)**:
   - Replace flat solid hairline borders on hero surfaces, navigation frames, and modals with `::before` pseudo-element + CSS `mask-composite: exclude` gradient strokes (`rgba(148,163,184,0.28)` -> `rgba(96,165,250,0.38)` -> `rgba(168,85,247,0.32)`).
4. **Legibility & Accessibility Guardrails**:
   - Minimum `#e2e8f0` / `#f1f5f9` for primary text and `#94a3b8`+ for secondary labels over translucent glass surfaces.
   - Always honor `@media (prefers-reduced-transparency: reduce)` with high-contrast opaque fallbacks and visible `:focus-visible` rings.
