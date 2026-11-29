---
name: vercel-react-next-best-practices
description: Performance, data-fetching, Server/Client boundary, and rendering best practices sourced from vercel-labs/agent-skills (vercel-react-best-practices) and vercel/next.js agent skills.
---

# Vercel React & Next.js Best Practices (`vercel-labs/agent-skills`)

Source Repositories: `https://github.com/vercel-labs/agent-skills` & `https://github.com/vercel/next.js`

## Prioritized Engineering Rules

1. **Eliminating Waterfalls (`async-parallel` — CRITICAL)**:
   - Run independent server/database/telemetry calls concurrently with `Promise.all()` rather than sequential `await` chains.
2. **Bundle Size Optimization (`bundle-` — CRITICAL)**:
   - Avoid loading heavy client components upfront when tabbed/modal views can stay cleanly structured or use direct tree-shakeable icon imports.
   - Prefer `next/font` or local font configuration over render-blocking `@import url(...)` CSS font cascades where network reliability varies.
3. **Server-Side Performance & Security (`server-` — HIGH)**:
   - Validate auth cleanly in Server Components and API Route Handlers; serialize only safe public DTOs (never full DB rows or sensitive tokens).
   - Enable `reactStrictMode: true` in `next.config.ts` to catch impure effects and stale subscriptions early.
4. **Re-render & Subscription Hygiene (`rerender-` & `client-` — MEDIUM)**:
   - Keep `useEffect` dependency arrays complete or use stable refs/callbacks (`useCallback` / functional state updaters) to prevent stale closures in polling intervals (`setInterval`).
   - Pause background polling when `document.visibilityState === "hidden"` to avoid wasted server telemetry calls and browser GPU/CPU churn.
   - Use keyed lists (stable IDs instead of array indices where rows change) and memoize derived arrays (`useMemo`).
