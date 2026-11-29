---
name: web-design-guidelines
description: Web Interface Guidelines compliance, WCAG contrast, keyboard accessibility, focus management, semantic forms, and layout rules sourced from vercel-labs/agent-skills (web-design-guidelines).
---

# Web Design Guidelines (`vercel-labs/agent-skills`)

Source Repository: `https://github.com/vercel-labs/agent-skills` (`--skill web-design-guidelines`)

## Accessibility, Focus & Interface Checklist

1. **Visible Focus States**:
   - Every button, link, tab, input, and custom control MUST provide a high-contrast `:focus-visible` focus ring (`focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:outline-none`). Never suppress focus with bare `outline-none` without a clear replacement.
2. **Accessible Names & Semantics**:
   - All icon-only buttons MUST declare `aria-label` (not only `title`).
   - Interactive containers (clickable project cards, KPI tiles) should be semantic or keyboard-activatable (`role="button"`, `tabIndex={0}`, `onKeyDown` for Enter/Space) or use native buttons without nested button collisions.
3. **Modal & Dialog Accessibility**:
   - Modal dialogs MUST use `role="dialog"`, `aria-modal="true"`, and support `Escape` key dismissal.
   - Secondary/cancel actions sit cleanly next to primary CTAs; destructive confirmations never auto-focus the destructive button on open.
4. **Forms & Inputs**:
   - Form fields MUST pair visible `<label>` elements cleanly and include `autoComplete` attributes on credential fields (`email`, `current-password`, `new-password`, `name`).
5. **Contrast & Color-Scheme**:
   - Enforce `color-scheme: dark` on `:root` / `html` so native scrollbars, range sliders, and select popups render cleanly in dark mode.
   - Body copy `>= 4.5:1` contrast, interactive borders and icons `>= 3:1`, and status indicators paired with text/icons rather than color alone.
