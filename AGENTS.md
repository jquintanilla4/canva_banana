# Agents Guidelines

This document defines the guardrails for Typescript. Use it whenever you add a new agent, refactor an existing one, or review contributions.

---

## No code comments

- Do not add code comments, including inline, trailing, block, or documentation comments.
- Use clear names, types, and small functions to make code understandable without comments.

---

## UI localization

- For every new UI label, tooltip, or validation message, add a stable key to the [shared translation catalogs](packages/localization/) and reference it from the UI. Add the same key and placeholders to every supported locale.
- When editing an older control that finds translations by its English wording, migrate that control to a stable key as part of the same change.
- Apply translations when rendering UI text. Preserve backend request values, model IDs, and stored option values.

---

## TypeScript Agents

### Philosophy
1. **Lean core** – Keep each agent focused on a single responsibility (input parsing, planning, tool orchestration, etc.).
2. **Modularity** – Prefer small, composable utilities that can be tree-shaken and tested independently.
3. **Strict typing** – Use TypeScript’s generics and discriminated unions to make agent states and tool contracts explicit.

### Required Practices
- **File Structure**
  - One agent per file whenever possible; export helper utilities from `/utils` or `/services` instead of nesting them inside components.
  - When a feature grows beyond a few responsibilities, split it into multiple files (e.g., avoid a monolithic `App.tsx` by breaking out hooks, store slices, and UI pieces).
  - Keep `App.tsx` lean—only place minimal wiring there (providers, router, top-level layout). Move data fetching, state management, side effects, and business logic into dedicated hooks/utilities while preserving intended functionality.
- **State Modeling**
  - Define clear interfaces for context objects and tool payloads. Use `type` aliases for union-heavy shapes, `interface` for extendable contracts.
- **Error Surfaces**
  - Wrap external API calls with typed error objects so upstream consumers can branch without `instanceof` guessing.
- **Testing & Tooling**
  - Favor lightweight unit tests that mock tool calls; use integration tests only for cross-agent workflows to keep suites fast.

### Implementation Checklist
1. Does the agent expose a minimal public API?
2. Are shared helpers extracted into dedicated modules?
3. Are async flows broken into awaitable steps, each tested independently?
4. Are type guards provided for any dynamic data inputs?

### Anti-Patterns
- God objects that mix planning, tool execution, and rendering logic.
- Re-exporting large dependency barrels that prevent tree shaking.
- Using `any` when a discriminated union or generic constraint would suffice.

---

## Testing Policy
- Run unit and integration tests first.
- Use Playwright for repeatable browser behavior, DOM inspection, console/network debugging, and regression tests.
- Use Computer Use for final user-visible acceptance testing, native or Electron UI, OS dialogs, visual interaction, and bugs requiring real GUI behavior.
- When UI behavior is central to the request, do not consider testing complete until the relevant flow has been exercised with Computer Use.
- On macOS, use the full bundle path with `cua.getApp` to select this checkout's Electron dev app. Multiple local projects share the generic `com.github.Electron` bundle ID, which makes lookup by ID ambiguous.

  ```javascript
  let app = await cua.getApp(
    "/Users/jquintanilla/Developer/canva_banana/node_modules/electron/dist/Electron.app"
  );
  ```

  For other checkouts, append `node_modules/electron/dist/Electron.app` to the absolute path of the repo root.

---

## Review Tips
- Check that TypeScript agents remain slim, modular, and leverage the existing utility surface before adding new abstractions.
- Request tests when control paths rely on the documented conventions above.
- Treat large snapshot save, export, import, and open support as a product invariant; do not add media-size rejection or lower existing byte limits to address resource concerns.
- Do not re-flag `ensureRealSnapshotFile` materialization without a concrete streaming or disk-backed replacement that preserves large-media workflows.
- Prefer streaming and concurrency controls that leave one large snapshot operation fully supported.

---

## Commands

### TypeScript
```bash
npm install                        # Install dependencies
npm run dev                        # Interactive CLI (Steps 1-4)
npm run build                      # Build CLI
npm run typecheck                  # Type check all packages
npm run test                       # Run tests across all packages
```
