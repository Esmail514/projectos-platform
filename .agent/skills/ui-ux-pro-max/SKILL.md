---
name: ui-ux-pro-max
description: Comprehensive UI/UX Glassmorphism style rules, visual hierarchy, color restraint, contrast verification, and pre-delivery quality checklist sourced from nextlevelbuilder/ui-ux-pro-max-skill.
---

# UI/UX Pro Max (`nextlevelbuilder/ui-ux-pro-max-skill`)

Source Repository: `https://github.com/nextlevelbuilder/ui-ux-pro-max-skill`

## Selected Style System: Full Glassmorphism

- **Concept**: Frosted glass depth layers (`backdrop-filter: blur(12px)` to `20px`), crisp translucent edges (`rgba(255, 255, 255, 0.12)` to `0.22`), glowing specular highlights, layered cards & modals floating over vibrant chromatic gradients.
- **Backdrop Refraction Palette**: Deep dark chromatic canvas infused with Electric Indigo (`#6366F1`), Neon Violet (`#8B5CF6`), Cyan Refraction (`#22D3EE`), and Emerald/Amber status glows.
- **Glass Surface Fidelity Rules**:
  1. Never mix opaque flat solid `#111420` boxes with glass panels inside the same interface — enforce 100% unified translucent glass elevation tiers (Shell Glass, Card Glass, Nested Well Glass, Modal Overlay Glass).
  2. Maintain clear surface contrast hierarchy: outer canvas -> translucent shell (`bg-slate-900/45 backdrop-blur-xl`) -> elevated card glass (`bg-slate-900/40 backdrop-blur-xl`) -> nested glass inputs/wells (`bg-slate-950/45 backdrop-blur-md`).
  3. Cap primary blur between `10px` (`blur-md`) and `20px` (`blur-xl`) to preserve frame rate on high-DPI displays and mobile viewports.

## Pre-Delivery UI/UX Audit Checklist

1. **Contrast & Readability**: All body typography over frosted panels meets WCAG AA (`>= 4.5:1`); large titles & controls meet `>= 3:1`.
2. **Icon & Vector Discipline**: Consistent Lucide SVG strokes throughout UI controls; zero raw emojis used as structural icons.
3. **Interactive Micro-Feedback**: Every clickable glass tile/button has clear hover border luminosity increase, specular tint shift, and active tactile press state (`active:scale-[0.98]`).
4. **RTL/LTR & Responsive Safe Areas**: Full bidirectional spacing (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) and clipping-free overflow scrolling on mobile.
