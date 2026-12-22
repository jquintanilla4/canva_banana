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
- Set the right `toolClass`. Anything that costs money is `paid`. Anything that deletes or replaces the user's work is `destructive`. An edit that one undo reverts, such as a crop, is `free`. Ask only when there is something to lose or pay for, so never ask to replace an empty canvas.
- Anything that changes what a generation sends must be part of the approval fingerprint, so that an approved request cannot change before it runs.
- Return results the assistant can act on: ids, what was applied, what was not, and why. A small model follows facts in a tool result more reliably than rules in the system prompt.
- Add the tool's label, running label, and approval text to `components/chat/agentToolLabels.ts` with keys in every locale.
- If the assistant must not do something, say so in the system prompt and the tool description. It never reads or sets API keys, toggles the blind test, or starts the microphone.

### Changing an image's pixels

Use `cropCanvasImage` in `services/imageOperations.ts` as the example.

- Save a new file and set a new `metadata.revision`. Without it, nodes that use the image can keep showing as up to date with the old picture.
- Decide what happens to SVG and GIF files (`services/stillImagePolicy.ts`), to an image that is turned, and to drawings and masks on the image, which do not move with its pixels.
- Check that the image has not changed before you replace it, since the edit takes time.

### Every new model

- Get endpoint ids, inputs, and limits from the provider's documentation, or ask. Never guess them.
- Search for a finished model with the same inputs and go through every file it appears in: MiniMax H3 for a start frame or references, Kling 4 for both together, Nano Banana 3 for images. Search in every spelling, for example `grep -riE "minimax_?h3"`, since one spelling finds only about half the files. These places fail without an error when you miss them:
  - `MODEL_REFERENCE_IMAGE_LIMITS` in `services/modelConfig.ts`: the app allows 13 reference images.
  - `services/videoModelInputProfiles.ts`: the node has no input for references.
  - `services/snapshotService.ts` and `utils/generationTransferSettings.ts`: the setting is lost when a project is reopened or a result is reused.
  - The request builders in `services/fal/`: the setting shows but is never sent. Test the request in `services/__tests__/falService.<model>.test.ts`, because the other model tests stop before it.
- Use a label with the family name first, then the version, then any variant, then the provider in brackets: `Seedream 5.5`, `Kling 2.5 Turbo`, `Seedream 5.5 (VE)`. fal models need no brackets, or use `(FAL)`. The assistant finds the newest version from this label.
- Give every setting a clear label. Select controls reach the assistant without extra work. For an on/off setting, use a select with the two labels `On` and `Off`; nodes show it as a switch. For a new control kind, map it in `services/canvasAgent/settingControls.ts`, which feeds the assistant, the approval card, and the canvas prompt bars; a kind without a mapping does not compile.
- Write sizes in option labels as pixels (`2048x1152`), tiers (`2K`), ratios (`16:9`), or `Auto`. The assistant reads them to keep edits close to the size of the source picture.
- For video models that take either a start frame or references, use the option values `smart` or `standard` for the start frame and `reference` or `keyframes` for references. The assistant switches between them from the inputs it is given.
- When a model has a setting the assistant would not think to look for, such as colours or keyframe times, add a short note with the control ids to `services/canvasAgent/modelNotes.ts`.
- Behave the same on every provider of a model.
- Hide the model's name everywhere during a blind test. Add a new provider or a brand that is not the first word of a label to `PROVIDER_WORDS` in `services/canvasAgent/modelNames.ts`.

### Every view

The app has three views of the same project: the canvas, the node view, and both side by side. Every new feature and model must work in all three, in the same change. Paths below are under `packages/workspace/src/`.

- Decide how the feature appears in the node view before you build it, and choose the first of these that fits:
  1. It is about the whole app and not about an item, such as a panel or a shortcut. Make it work whichever view is open and whichever side is active.
  2. It acts on an item. Add it to the node's item actions (`components/nodes/NodeItemActions.tsx`) through the same handler the canvas uses.
  3. It changes what a generation sends. Show it in the node's settings, and save it in the node's recipe.
  4. It makes something from inputs, or is a step people would chain or run again. Give it a node of its own, or add it to an existing tool node.
  5. It only makes sense on the canvas, such as drawing. Open it from the node as an edit session (`hooks/useNodeEditSession.ts`).
- If it does not belong in the node view, such as layer order, write down why instead of skipping it silently.
- Add or update its row in the [parity table](docs/node-view-plan.md#parity-with-the-canvas).
- A new model needs no node of its own. It appears in the Generate image or Generate video node, or in a tool node through `services/nodeGraph/toolModels.ts`. For each new model:
  - Add a row to `IMAGE_CASES` or `VIDEO_CASES` in `services/nodeGraph/__tests__/modelCases.ts`. A test fails while a model in the pickers has no row. Check that the ports match the inputs the model takes.
  - Give each new setting a section and a short label in `services/nodeGraph/settingRows.ts`.
  - Check that a result reopens in its node with the same model, settings, and inputs, and that changing a setting or an input marks the node as out of date.
- A new kind of node has more parts than it seems. Follow [A new kind of node](#a-new-kind-of-node).
- Keep one copy of the logic. The views share the same items, history, queue, and handlers, so never write a second version for nodes.

### A new kind of node

Use a finished node as the example. Search for `autoDownload` for a step that only takes files in, `aiText` for a step that writes text, `crop` for a step that is free and replaces its result, and `removeBackground` for a step that makes an image without choosing a model. Every file they appear in is one to consider. The type check catches only a few of them, and not the one that loses saved nodes, so go through the whole list. Paths are under `packages/workspace/src/`.

| Part | Where |
| --- | --- |
| Saved shape of the node | `services/nodeGraph/types.ts` |
| Reopening a project, and refusing damaged data | `services/nodeGraph/guards.ts`. A kind it does not know is dropped without an error, so a node missing here disappears when the project is reopened. Add a save and reopen test. A kind that makes images, video, or audio must also count in `isProducingNode`, or its results come loose from it on reopening. |
| Add menu and the bottom bar | `services/nodeGraph/newNodes.ts`, `components/nodes/NodeAddMenu.tsx`, `components/nodes/NodeKindIcon.tsx` |
| Inputs, outputs, and which wires fit | `services/nodeGraph/ports.ts`, `services/nodeGraph/connections.ts` |
| What the view shows, and its size | `services/nodeGraph/deriveGraph.ts`, and `flowElements.ts`, `nodePresentation.ts`, and `nodeMetrics.ts` in the same folder |
| The node itself | A component in `components/nodes/`, registered in `components/nodes/NodeView.tsx`, with its menu from `useNodeMenuItems.ts` |
| Edits and undo | `hooks/useNodeGraphEdits.ts`. One action is one undo step. |
| Duplicate and saved workflows | `services/nodeGraph/templates.ts`. Never save personal or machine details, such as a folder, in a workflow that can be exported. |
| Running, Run all, and "out of date" | `services/nodeGraph/recipe.ts`, `chainPlan.ts`, `chainReview.ts`, and `runSignature.ts` in the same folder, `hooks/useNodeRunner.ts`, and `hooks/useNodeChainRunner.ts`. Only for nodes that run. Anything that costs money must show in the Run all review. `services/nodeGraph/runCost.ts` decides whether a step is free or paid, for that review and for the assistant's `run_node`. A new kind counts as paid unless you add it there. Free steps run without asking, and Run on a node first runs the out-of-date free steps before it, so mark a step free only if it never calls a paid service. |
| Assistant | `services/canvasAgent/types.ts`, `nodes/describeNodes.ts`, `nodes/prepareNodeEdit.ts`, `tools/nodeTools.ts`, and `systemPrompt.ts` in the same folder, `hooks/useNodeAgent.ts`, and `test/fakeAgentHost.ts` |
| Names and screen reader text | `nodes.kind.*`, `nodes.add.*`, `nodes.port.*`, and `nodes.a11y.*` in every locale |

Also check that it works folded, zoomed far out, in a group, in a project opened read-only, and during a blind test if it shows a model name.

### Test it

- Try the change in the running app in the canvas, the node view, and the split view, with each side active in turn. Include a narrow window and open side panels when you change the layout.
- Unit-test assistant rules against the real model controls, as in `agentVideoInputMode.test.tsx`, `agentEditOutputSize.test.tsx`, `agentSettingControls.test.tsx`, and `newestModels.test.ts`. Add the new model wherever it fits.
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
- On macOS, use the full bundle path with `cua.getApp` to select the Electron app you started, which is normally the one in your [temporary copy](#try-a-change-without-touching-the-owners-app-or-spending-money) and not this checkout's. Multiple local projects share the generic `com.github.Electron` bundle ID, which makes lookup by ID ambiguous.

  ```javascript
  let app = await cua.getApp(
    "<folder you started it from>/node_modules/electron/dist/Electron.app"
  );
  ```

### Try a change without touching the owner's app or spending money

The owner may have the app open from this checkout while you work.

- Do not build in this checkout while a dev server may be running (port 3000). `npm run build`, `npm run build:workspace`, `npm run typecheck`, `npm run smoke:workspace`, and `npm run test:consumer` all replace files the running app uses. These are safe at any time, from the repo root:

  ```bash
  npx tsc -p packages/workspace/tsconfig.json --noEmit
  npm run test:workspace
  npm run test:desktop
  ```

- To run the app, copy the repo to a temporary folder, without `.git`, `dist`, `out`, `.venv`, and any `.env*` file. Copy the root `node_modules` too (`cp -Rc` is quick on macOS). Do not link it: its `@canva-banana/*` entries are relative links, so a copy uses the copied packages and a link uses this checkout. Then run `npm run build:workspace` and `npm run build:web` there.
- Start that copy with Playwright (`_electron.launch`) and its own `--user-data-dir`, so it never opens the owner's projects or settings.
- Start it with every provider key set to an empty value. Answer the generation requests from the test (`page.route`) with sample files, and block every other outside address. A request that reaches a provider costs money.
- For the assistant, only the OpenRouter key may be real. Keep every generation key empty and decline each approval card. If you have no key, ask for one or report that the assistant was not checked.
- Use a copy of a project file, never the original.
- Stop only the programs you started, by process id.
- Judge a check by its exit code, and look at screenshots yourself. A script can pass while the screen is wrong.

---

## Desktop packages

- Keep finished builds in `out/<version>/<platform>-<arch>/`, following the 0.3.4 layout. Preserve earlier versions.
- Put the Mac app, `The Institute-<version>-arm64.dmg`, and `The Institute-darwin-arm64-<version>.zip` in `mac-arm64/`. Put the Windows installer and portable ZIP in `windows-x64/`.
- Keep QA files in `out/qa/` and leave intermediate build files in the temporary build directory.

---

## Review Tips
- Check that TypeScript agents remain slim, modular, and leverage the existing utility surface before adding new abstractions.
- Request tests when control paths rely on the documented conventions above.
- Treat large snapshot save, export, import, and open support as a product invariant; do not add media-size rejection or lower existing byte limits to address resource concerns.
- Do not re-flag `ensureRealSnapshotFile` materialization without a concrete streaming or disk-backed replacement that preserves large-media workflows.
- Prefer streaming and concurrency controls that leave one large snapshot operation fully supported.

---

## Commands

```bash
npm install                        # Install dependencies
npm run dev                        # Web app on port 3000
npm run dev:desktop                # Desktop app
npm run test                       # Run tests across all packages
npm run test:workspace             # Run the shared app's tests only
npm run lint                       # Lint everything
npm run typecheck                  # Build, then type check all packages. Not while a dev server runs.
```
