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

## Build for people and the assistant

Everything a person can do in the app should also work through the canvas assistant (the chat side panel). Some users rely on it for access. Treat assistant support as part of every new feature or model, in the same change, not as a follow-up.

### Every new feature

- Put the action in a hook or service that both the UI and the assistant call. Do not write a second version for the assistant.
- Expose it through `CanvasAgentHost` (`services/canvasAgent/types.ts`, wired in `hooks/useCanvasAgentHost.ts`, faked in `test/fakeAgentHost.ts`), then add a tool in `services/canvasAgent/tools/`. These paths are under `packages/workspace/src/`.
- Prefer a new action on an existing tool over a new tool. Place new tools in a group in `toolGroups.ts`; only very common requests belong in the core set, which is sent with every message and has a size limit.
- Set the right `toolClass`. Anything that costs money is `paid`. Anything that deletes or replaces the user's work is `destructive`. Ask only when there is something to lose or pay for, so never ask to replace an empty canvas.
- Anything that changes what a generation sends must be part of the approval fingerprint, so that an approved request cannot change before it runs.
- Return results the assistant can act on: ids, what was applied, what was not, and why. A small model follows facts in a tool result more reliably than rules in the system prompt.
- Add the tool's label, running label, and approval text to `components/chat/agentToolLabels.ts` with keys in every locale.
- If the assistant must not do something, say so in the system prompt and the tool description. It never reads or sets API keys, toggles the blind test, or starts the microphone.

### Every new model

- Use a label with the family name first, then the version, then any variant, then the provider in brackets: `Seedream 5.5`, `Seedream 5 Lite`, `Seedream 5.5 (VE)`. fal models need no brackets, or use `(FAL)`. The assistant finds the newest version from this label.
- Give every setting a clear label. Select controls reach the assistant without extra work. For a new control kind, map it in `services/canvasAgent/settingControls.ts`, which feeds the assistant, the approval card, and the canvas prompt bars; a kind without a mapping does not compile.
- Write sizes in option labels as pixels (`2048x1152`), tiers (`2K`), ratios (`16:9`), or `Auto`. The assistant reads them to keep edits close to the size of the source picture.
- For video models that take either a start frame or references, use the option values `smart` or `standard` for the start frame and `reference` or `keyframes` for references. The assistant switches between them from the inputs it is given.
- When a model has a setting the assistant would not think to look for, such as colours or keyframe times, add a short note with the control ids to `services/canvasAgent/modelNotes.ts`.
- Behave the same on every provider of a model.
- Hide the model's name everywhere during a blind test. Add a new provider or a brand that is not the first word of a label to `PROVIDER_WORDS` in `services/canvasAgent/modelNames.ts`.

### Test it

- Unit-test assistant rules against the real model controls, as in `agentVideoInputMode.test.tsx`, `agentEditOutputSize.test.tsx`, `agentSettingControls.test.tsx`, and `newestModels.test.ts`. Add the new model to those tables.
- Ask the assistant for the feature in the running app, in plain words. Include Japanese, Chinese, and Korean when you change the system prompt or how it answers.
- The default assistant model is small and its answers vary. Repeat a request several times before trusting a wording change, starting from a different active model. Declining the approval card keeps these tries free of generation costs.
- Never run paid generations without the user's approval.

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
