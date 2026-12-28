# Node view

The on-canvas video prompt areas are replaced by a node view in the spirit of ComfyUI, Runway Workflows and Dreamina. The canvas stays the default. A person can switch fully to nodes or use a split view with the canvas on the left and nodes on the right. Both are views of one document: every canvas item is a node, linked by what made it, and either view can be edited at any time. Everything a person can do on the canvas has a route in the node view, and everything works through the canvas assistant.

## Resume here

- **Branch.** `feat/nodes`, cut from `codex/canvas-agent`, clean at `252f2aa`. Run `git status --short --branch` first.
- **Status.** Built, 16 December 2026. M0 to M12 are done. M13 was checked by tests, in the browser, in the Electron app and with the live assistant on two models, with a fake queue and every paid request declined.
- **Phase 2.** Combining wired and typed prompts, the Auto download node, parallel branches, hover-to-play, notes on any node and a saved position for each project are done. Nothing from phase 2 is left. Two Fable reviews found no must-fix problem; their findings are fixed.
- **Tool nodes.** Crop, Resize, Rotate and flip, Capture frame, Trim, Audio from video and Transcribe are nodes too. The design, the decisions, the results and what is left are in [node-tools-plan.md](node-tools-plan.md). The first six run on this computer, cost nothing and replace their own result on a rerun, with one undo to bring the old one back. Transcribe is paid, and its text can be wired into a prompt. They are in the working tree on top of `560ca70`, not committed.
- **Next action.** One thing is left in M13: VoiceOver. For the tool nodes: a review, then commits.
- **Checkpoint protocol.** Each milestone ends with a working app. After its commands pass, tick the box, commit (`nodes: Mx <title>`), and add one line under the milestone with the commit hash, test counts, and any deviation. Never start a milestone with the previous one red. If a session ends mid-milestone, revert to the last checkpoint commit or finish the listed verification.
- **Baseline.** At `252f2aa`: `npm run typecheck` passes, `npm run test:workspace` passes 3,115 tests in 268 files, and `npm run lint` already fails with 28 errors (video timeline, run-settings overloads, one test). Add no new lint errors; do not fix the old ones here. M0 records the runtime, desktop and web counts.
- **Roles.** Fable plans and reviews. Opus implements.
- **House rules.** No code comments in new or edited code. Every new label, tooltip and message gets a stable key in `packages/localization/{en,ja,ko-KR,zh-CN}.json`. Every feature ships with its assistant tool in the same milestone. Never run paid generations without the user's approval; use the fake FAL queue and scripted model from the canvas-agent milestones for Playwright checks.
- **Search hygiene.** `.amp/in/**` holds stale copies of the source tree. Exclude it from every grep (`--exclude-dir=.amp --exclude-dir=node_modules --exclude-dir=dist`).
- **Paths.** Unless a path starts with `apps/`, `packages/` or `docs/`, it is relative to `packages/workspace/src/`.

## Decisions

Rows 1 to 4 are the user's decisions and are not reopened. The rest are settled here, each with its reason.

| # | Topic | Decision | Reason |
| --- | --- | --- | --- |
| 1 | Scope of the graph | One graph per project. Every canvas item belongs to exactly one node. The node button focuses that item's part of the graph and dims the rest. | User decision. |
| 2 | Settings | Settings live inside each node: prompt, model picker, settings, results, run button. | User decision. |
| 3 | Re-running | Every result is kept. Each run adds items to the canvas. The node shows its results as a stack, and the picked one feeds downstream nodes. | User decision. |
| 4 | First version | Media input, prompt text, image generation, video generation, image tools (upscale, remove background, split into layers), chain run with one confirmation, AI text node, saved templates. | User decision. |
| 5 | Parity | Every image and video model on every provider, with all settings, modes and input roles, works in the node view in phase 1. Every canvas capability has a row in the [parity table](#parity-with-the-canvas). | User requirement. |
| 6 | Graph library | `@xyflow/react` at exactly `13.1.0`, as a workspace `devDependency` so Vite bundles it. Import `@xyflow/react/base.css` only. | See [Graph library](#graph-library). |
| 7 | What is stored | The file stores only what cannot be derived: nodes the user created or edited, wires the user drew, positions the user set, and which run produced which items. Media is never copied; nodes hold item ids. | Old files open as a graph with no migration of media, and the canvas stays the single owner of items. |
| 8 | Result membership | A stored node's results are run records in the graph (`runs[nodeId]`), holding item ids. Items with no record are grouped into derived nodes from `metadata.generation`. | Keeps `CanvasImageMetadata` and the snapshot metadata whitelist (`normalizeSnapshotImageMetadata`, `services/snapshotService.ts:1775`) unchanged, and makes membership undoable with the rest of `AppState`. |
| 9 | Node settings engine | Each fully rendered generation node mounts its own `useFalSettings` instance, hydrated with `applyGenerationSettings` and read back with one name map. The footer's `buildFooterPromptBarControlsInput` and `buildPromptBarModelControls` render the controls unchanged. | See [Node settings engine](#node-settings-engine). It is the only option with no second per-model table. |
| 10 | Node body | The node body is the existing `PromptBar` with a new `layout="node"`. | `PromptBar` already runs inline inside the canvas (`components/Canvas.tsx:1837`, `layout="inline"`), so mentions, negative prompt, second-shot prompt, model picker, controls and the settings popover come with it. |
| 11 | Execution | A node builds a frozen, complete `GenerationInputs` and calls `handleGenerate(inputs, { runObserver })`. | Same path as rerun, queue retry and embedded bars (`App.tsx:1327`). No provider code is duplicated. |
| 12 | Drawing tools from a node | Drawing happens in split view: the picture opens in the existing canvas on the left, and the node stays open and usable on the right. Strokes, regions and the context window appear in the node as they are drawn. The node can be edited and run without leaving the drawing. | User request. See [Editing a picture from a node](#editing-a-picture-from-a-node). Reuses all canvas code; a second editor would duplicate `useCanvasInteractions` and `drawCanvas`. |
| 13 | Chain order | Topological. A step starts when every step it needs has finished, with at most four steps at once. | Phase 1 ran one step at a time. The audit of `useGeneration.ts` for phase 2 found that jobs, placement and confirmations are already safe together, except the three cases under Chain execution. |
| 14 | View mode storage | Per user, in `localStorage` under `workspaceStorageKey('workspace-view-v1')`, with the split ratio. Not in the file. | A view preference must not dirty the document or surprise someone opening a shared file. |
| 15 | Node viewport and focus | The viewport is in memory and is written to the project file (`meta.nodeView`) whenever the project is saved for another reason. Opening a project shows that place; a view that showed everything shows everything again at the new window size. A missing or damaged place, or one that shows no node, falls back to fitting. Focus is in memory only and goes before the saved place. | Panning must not create history entries or autosaves. |
| 16 | Layout | Our own deterministic layered layout, per connected component. Hand-set positions are stored and win. | No layout dependency (elkjs is EPL-2.0 and 8 MB unpacked; dagre adds 1.4 MB unpacked). Stable across openings because it is a pure function of the graph. |
| 17 | Snapshot format | Manifest stays `version: 2` with a new optional `state.nodeGraph`. Legacy `videoPromptAreas` and `videoPromptBars` are read and converted, never written. | `parseBinarySnapshotFile` rejects any version other than 2 (`services/snapshotService.ts:1011`), so a bump would make new files unreadable in older apps. |
| 18 | Older app, newer file | An older app opens the file, shows every item, ignores `nodeGraph`, and drops it if it saves. | Unavoidable without changing old builds. Media and recipes survive, because they live on the items. Draft nodes, hand-drawn wires and positions are lost. Stated in the release note. |
| 19 | Linked selection | Highlighting works both ways. Canvas selection highlights the matching nodes, and selecting a node draws a passive outline around its items on the canvas. The outline never changes the canvas selection; "Show on canvas" does. | Canvas selection drives the footer's input roles (`hooks/useSelectionState.ts`). Clicking around the graph must not silently change what the footer would send. |
| 20 | Side panes | The assistant and notes panes lie on top of every view and never move what is under them. | See [Layout and side panes](#layout-and-side-panes). Changed on 17 December 2026: split and nodes views used to make room for an open pane, which shifted the nodes. |
| 21 | AI text transport | The assistant stream with no tools and at most four thumbnails. | OpenRouter and DeepSeek use the secure backend. ChatGPT uses the desktop account bridge. |
| 22 | Templates | App-level store: desktop bridge file `node-templates.json` in `userData`, `localStorage` on the web, plus export and import as a `.json` file. Templates hold no media. | Mirrors `services/chatHistoryService.ts`. Works in any project because media nodes become empty slots. |
| 23 | Deleting nodes | Deleting a node never deletes canvas items. Its results fall back to derived nodes. Deleting items goes through the existing delete. | Decision 1 means an item always has a node. |

### Graph library

Checked on 2026-12-15 against the npm registry and the published tarball (unpacked in the scratchpad, not installed).

| Question | Finding |
| --- | --- |
| Version and licence | `@xyflow/react` 13.1.0, MIT. |
| React 19 | Peer range is `react >=18` and `react-dom >=18`. The repo runs React 19.3.1. |
| Size | `dist/index.js` is 149 kB raw and 51 kB gzip. Dependencies are `@xyflow/system` 1.0.2 (d3-drag, d3-zoom, d3-selection, d3-interpolate), `zustand`, `classcat`, `react-compiler-runtime`. Expect about 70 to 80 kB gzip in `workspace.js`. M0 records the real delta. |
| Styling | `base.css` (14 kB, 607 lines) holds only layout rules for `.react-flow*` classes and has no `:root`, `html` or `body` selector. `style.css` and `xy-theme.css` are not imported. |
| CSS scoping | `scopeCss.ts` wraps the bundle in `@scope (.canva-banana-workspace, .canva-banana-portal)` and rescales `rem`. `base.css` passes through unchanged in meaning. M0 adds a case to `test/scopeCss.test.ts`. |
| Custom nodes, controlled state | `nodes`, `edges`, `onNodesChange`, `onEdgesChange`, `onConnect`, `isValidConnection`, `onConnectEnd` with `connectionState.to` for "drop a wire on empty space" (Context7 `/websites/reactflow_dev`). |
| Visible-only rendering | `onlyRenderVisibleElements` is present in the 13.1.0 bundle. |
| Accessibility | `nodesFocusable`, `edgesFocusable`, Tab, Enter, arrow-key moves, and `ariaLabelConfig` for localized strings. |
| Host embedding | One `document.querySelector` call and one portal in the bundle. Portals target the flow's own DOM. Verify in M0 that nothing renders outside the workspace root. |
| Not verified | Context7 has no v13-specific pages and served current docs. The props above were confirmed by name in the 13.1.0 `index.d.ts` and `index.js`, not by reading v13 release notes. M0 confirms behaviour in a jsdom test. |

Building it ourselves means pan and zoom, wire routing, hit testing, marquee selection, keyboard focus and visible-only rendering, roughly the weeks already spent on `components/canvas/**`, for no product difference. Rejected.

### Node settings engine

The question is how a node gets its own settings for every model without a second per-model table.

| Option | Evidence | Verdict |
| --- | --- | --- |
| A. Pure controls-input adapter over stored `falOptions` | This is what embedded bars do. It took `buildEmbeddedPromptBarValues` and `createEmbeddedPromptBarHandlers` in `services/promptBarSettingsView.ts`, `normalizeEmbeddedPromptBarForModel` in `utils/embeddedVideoPromptBarView.ts`, `utils/embeddedFlux3.ts` and `utils/embeddedVideoRouting.ts`, for video models only. Image values "pass through fal untouched". It also bypasses the normalizing effects in `hooks/useFalSettings.ts:788-960`. | Rejected. It is the second table, and image models would double it. |
| B. Node-scoped `useFalSettings` instance | `useFalSettings({ apiProvider })` takes one argument and holds no storage (`hooks/useFalSettings.ts:615`). `applyGenerationSettings(generation)` hydrates it from a recipe through one setter table (`:1623-1790`). `buildFooterPromptBarControlsInput` (`services/promptBarSettingsView.ts:706`) builds the full controls input from any instance. `resolveGenerationTransferOptions` (`utils/generationTransferSettings.ts:253`) fills model defaults for anything a recipe omits. | Chosen. |

What option B adds:

- **One name map, both directions.** `services/nodeGraph/falSettingsOptions.ts` exports `FAL_OPTION_STATE_KEYS`, mapping each `GenerationTransferOptions` key to the `UseFalSettingsResult` value it reads from. All but eleven keys have the same name (`imageSizeSelection` to `falImageSizeSelection`, `aspectRatioSelection`, `resolutionSelection`, `numImages`, `scaleFactor`, `noiseScale`, `creativity`, `videoDuration`, `multiframeDuration`, `multiframeResolution`, `sessionId`). `readGenerationOptions(fal)` walks the map. A type-level test requires the map's keys to equal the keys of the setter table in `applyGenerationSettings`, so the two cannot drift. This is a key map, not a per-model table.
- **`hooks/useNodeFalSettings.ts`.** Mounts an instance, hydrates when the node's recipe changes from outside (load, undo, assistant edit), and writes back only after a user edit. User edits are detected by wrapping every `on*` handler of the controls input once (`wrapPromptBarHandlers`), so hydration and normalizing effects never dirty the document. Write-back is debounced 150 ms and commits one history entry.
- **A headless instance for the assistant and for chain runs.** `components/nodes/NodeSettingsScratch.tsx` mounts one hidden instance. The host hydrates it with a node's recipe, awaits `waitForRender`, reads controls through `services/canvasAgent/settingControls.ts`, applies a change through the control's own `apply`, and reads the options back. This is how the assistant already drives the footer.
- **Cost control.** An instance is about 150 state cells and 12 effects. Only nodes at full detail mount one (see [Performance](#performance)). Collapsed and zoomed-out nodes render from stored data.
- **Completeness.** A stored recipe always holds the full option set from `readGenerationOptions`, so `handleGenerate` never falls back to live footer settings (`hooks/useGeneration.ts:941-950` reads `falOptionsOverride.x ?? liveX`). M3 proves it with a footer-independence test.

## Data model

New file `services/nodeGraph/types.ts`.

```ts
import type { CanvasMediaType, GenerationInputs, GenerationProviderId, Point } from '../../types';
import type { GenerationTransferOptions } from '../../utils/generationTransferSettings';

export type NodePortType = 'text' | CanvasMediaType;

export type NodeInputPortId =
  | 'prompt'
  | 'source'
  | 'start'
  | 'end'
  | 'references'
  | 'elements'
  | 'sourceVideo'
  | 'sourceAudio'
  | 'text'
  | 'pictures';

export type NodeRecipeExtras = Pick<
  GenerationInputs,
  'editAppMode' | 'editTool' | 'editPaths' | 'editPathSpace' | 'originalSourceImageId' | 'url'
>;

export type NodeRecipe = {
  provider: GenerationProviderId;
  modelId: string;
  modelMode: 'image' | 'video';
  prompt: string;
  options: GenerationTransferOptions;
  extras?: NodeRecipeExtras;
};

type GraphNodeBase = { id: string; title?: string; expanded?: boolean; bypassed?: true };

export type ImageToolKind = 'upscale' | 'removeBackground' | 'layerize';

export type GraphNode =
  | (GraphNodeBase & { kind: 'media'; itemId: null; accepts?: CanvasMediaType })
  | (GraphNodeBase & { kind: 'text'; text: string })
  | (GraphNodeBase & { kind: 'aiText'; instruction: string; llmModelId: string; drafts: string[]; pickedDraft: number })
  | (GraphNodeBase & { kind: 'generate'; recipe: NodeRecipe; adoptedGroupKey?: string; pickedItemId?: string })
  | (GraphNodeBase & { kind: 'imageTool'; tool: ImageToolKind; recipe?: NodeRecipe; pickedItemId?: string });

export type GraphEdge = {
  id: string;
  from: { nodeId: string; itemId?: string };
  to: { nodeId: string; port: NodeInputPortId; order: number };
};

export type NodeRunRecord = { runId: string; itemIds: string[]; signature: string; at: number };

export type NodeGraphState = {
  version: 1;
  nodes: GraphNode[];
  edges: GraphEdge[];
  positions: Record<string, Point>;
  runs: Record<string, NodeRunRecord[]>;
};

export const EMPTY_NODE_GRAPH: NodeGraphState = { version: 1, nodes: [], edges: [], positions: {}, runs: {} };
```

The view model, derived and never stored, in `services/nodeGraph/deriveGraph.ts`:

```ts
export type NodeOrigin = 'stored' | 'derived';

export type NodeResultRun = { runId: string; itemIds: string[]; at: number };

export type NodePortSpec = {
  id: NodeInputPortId;
  accepts: readonly NodePortType[];
  max: number;
  required: boolean;
  labelKey: string;
};

export type GraphNodeView =
  | { origin: NodeOrigin; id: string; kind: 'media'; itemId: string | null; mediaType?: CanvasMediaType; node?: GraphNode }
  | { origin: NodeOrigin; id: string; kind: 'text' | 'aiText'; node: GraphNode }
  | {
      origin: NodeOrigin;
      id: string;
      kind: 'generate' | 'imageTool';
      node: GraphNode;
      results: NodeResultRun[];
      pickedItemId?: string;
      ports: NodePortSpec[];
      retired: boolean;
    };

export type GraphEdgeView = GraphEdge & { origin: NodeOrigin; active: boolean; missing?: 'source' | 'item' };

export type GraphView = {
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
  positions: Record<string, Point>;
  nodeIdByItemId: ReadonlyMap<string, string>;
};

export const deriveGraphView: (images: readonly CanvasImage[], graph: NodeGraphState) => GraphView;
```

`AppState` (`hooks/useCanvasHistory.ts:10`) gained `nodeGraph: NodeGraphState` in M2 and lost `videoPromptAreas` and `videoPromptBars` in M8.

### Stored and derived

| Thing | Rule |
| --- | --- |
| Imported, uploaded, recorded or otherwise unrecorded item with no `metadata.generation` | Derived `media` node with id `media:<itemId>`. Never stored. |
| Captured video frame (`metadata.videoFrame`) | Derived `media` node with one derived wire from the source video, so the graph shows where the frame came from. |
| In-place canvas edits (crop, transform, resize, SVG layers) | The item keeps its id and recipe, so it stays in its node. The thumbnail cache is keyed by `file` and refreshes. |
| Item with `metadata.generation` and no run record | Derived `generate` node with id `gen:<groupKey>`. Its recipe is `metadata.generation` completed by `resolveGenerationTransferOptions`. |
| Group key | A 12-hex FNV-1a hash of the recipe signature: stable JSON of the recipe without `seedanceDraft`, `seedanceFinal`, `fluxImageRetryPlacement` and `modelLabel`. Items with the same key share one node. Collisions get a numeric suffix in sorted order. |
| Runs inside a derived node | Items with the same `addedAt` form one run (`stampAddedImages` stamps every item placed by one commit, `hooks/useCanvasHistory.ts:66`). Files without `addedAt` get one run holding every item. |
| Derived wires | From the recipe's input ids: `primaryImageId` to `source` (image) or `start` (video), `videoLastFrameImageId` to `end`, `referenceImageIds`, `referenceVideoIds` and `referenceAudioIds` to `references` in that order, `elementImageIds` to `elements`, `sourceVideoId`, `sourceAudioId`. Each derived wire is pinned to the exact item (`from.itemId`). |
| Deleted input | A derived wire whose item is gone is dropped from the view. A stored wire whose source is gone stays in the file, is shown as a broken stub with "Input was deleted", and blocks Run with a reason. Undo restores it. |
| Deleted result | Run records and `pickedItemId` are filtered against the live items when the view is derived. The file is not rewritten. Undo of the delete brings the result back into the stack. |
| Derived becomes stored | On the first edit of prompt, model, setting or wire, or on Run. `materializeNode` creates a stored `generate` node with a fresh uuid and `adoptedGroupKey`, copies its derived wires as stored pinned wires and its position, and rewrites stored references from `gen:<key>` to the new id. This is part of the same history entry as the edit. |
| Stored node's results | Items in `runs[node.id]`, plus unrecorded items whose group key equals `adoptedGroupKey`. |
| Empty media slot | Stored `media` node with `itemId: null`. Filling it (drop, upload, pick from canvas) rewrites its wires to `media:<itemId>` and removes the slot. |
| Pinned and following wires | A wire with `from.itemId` delivers that item. A wire without it delivers the source node's picked result. Hand-drawn wires follow. History wires are pinned. A wire out of a free tool node (Crop, Trim and the like) always follows, because the node keeps one result and replaces it; `services/nodeGraph/toolWires.ts` takes the pin off. The stack marks a pinned item with a small dot. |
| Picked result | `pickedItemId`, or the newest live result when unset or deleted. A new run picks its first result. |

### Positions and layout

`services/nodeGraph/layout.ts`, `layoutGraph(view) => Record<string, Point>`.

- Rank is the longest path from a source. Columns are 380 px apart. Within a rank, order by the mean row of parents, then by the oldest item, then by id.
- Connected components stack vertically, oldest first, 96 px apart. A new component is appended at the bottom, so existing nodes do not move.
- Heights come from a fixed table per kind and collapsed state, not from the DOM.
- A stored position always wins. Dragging stores one. "Tidy up" clears the positions of the selection, or all, as one undoable edit.

### History, autosave and empty checks

**Autosave rule.** A committed graph change autosaves after 5 seconds without another graph change, because each autosave rewrites the whole file with its media. A change that removes items, such as undoing a run, does not autosave, so the file keeps paid results until the next save or graph edit. Opening a document never autosaves.

| Site | Change |
| --- | --- |
| `getStateSignature` (`hooks/useCanvasHistory.ts:26`) | Append `graphSignature(state.nodeGraph)`, a `JSON.stringify` memoized in a `WeakMap` by object identity. Without it `setState` and `replaceState` drop graph-only edits. |
| Drafts | Node editors keep their own typed text and commit it on blur or after 600 ms idle, and a drag commits on drag end (`hooks/useNodeGraphEdits.ts`). `CommitOverrides` has no `nodeGraph`. |
| `isSameCanvasContent`, `useCanvasContent` (`hooks/useCanvasContent.ts`) | Compare and carry `nodeGraph` by identity. |
| `isCanvasContentEmpty` | Also requires `nodeGraph.nodes.length === 0` and no stored edges. A project holding only draft nodes is not empty, so replace-canvas flows still ask. |
| `useWorkspaceApi` (`hooks/useWorkspaceApi.ts:76`) | `loadMedia` resets to `EMPTY_NODE_GRAPH`. Checkpoints already hold whole `AppState` objects. |
| Run records | Written in `onPlaced` with `replaceState`, so the placement and its record are one undo step. |

## Ports, wires and recipes

### Port profiles

`services/nodeGraph/ports.ts`, `getNodePorts(view) => NodePortSpec[]`.

- **Video models.** From `getVideoPromptAreaCapabilityProfile(modelId, variant, options)`, which M3 moves unchanged to `services/videoModelInputProfiles.ts` as `getVideoModelInputProfile`. Role to port: `primary` to `start`, `tail` to `end`, `reference` to `references`, `element` to `elements`, `sourceVideo`, `sourceAudio`. A port exists when its limit is above zero. `references.max` is `maxImages + maxVideos + maxAudios` with per-type limits enforced on connect. `supportsTextOnly: false` makes the first media port required.
- **Image models.** `source` (one image, turns the run into `image_edit`) and `references` (`getModelReferenceCapabilities(modelId).referenceCapacity`, `services/modelReferenceCapabilities.ts`). Whether a model accepts a source at all comes from `getModelUiCapabilities` (`services/modelCapabilities.ts:500`). Not verified field by field; M3 lists the fields it used.
- **Every generation node** has `prompt` (text, one wire).
- **Image tools.** `source` (one image).
- **AI text.** `text` (one) and `pictures` (up to four images).

Frame roles for video frames (`utils/videoFrameRoles.ts`) are unchanged and feed the same ports when a captured frame is wired in.

### Connection rules

`services/nodeGraph/connections.ts`, `canConnect(view, from, to) => { ok: true } | { ok: false; reason: UiMessage }`, used by `isValidConnection`, by drop handling and by the assistant.

1. The source's output type must be in the port's `accepts`. Outputs: `media` gives its item's type, `text` and `aiText` give text, `generate` gives its mode, `imageTool` gives image.
2. No self wire and no cycle: the wire is refused if the source is reachable from the target.
3. A single port replaces its existing wire. A multi port refuses a wire beyond its limit and says which limit.
4. An empty media slot can only be a source once filled, unless it knows its type. Slots that came with a workflow do.

When the model or a mode setting changes, ports are recomputed. A wire whose port is gone or over its limit stays in the file and is shown inactive: dashed, parked under the last port, tooltip "Not used by this model". It is left out of the recipe and comes back if the model changes back. "Remove unused wires" in the node menu deletes them. Wires are never deleted silently.

A connected `prompt` wire adds its text before the node's own prompt, with a blank line between them. The node shows the incoming text read-only with the source's name, above a prompt box that stays editable.

### Building a run

`services/nodeGraph/recipe.ts`.

```ts
export type NodeRunPlan =
  | { ok: true; inputs: GenerationInputs; inputItemIds: string[]; signature: string }
  | { ok: false; reason: UiMessage; blockedPort?: NodeInputPortId };

export const buildNodeRunInputs: (view: GraphView, nodeId: string, images: readonly CanvasImage[]) => NodeRunPlan;
```

- Resolve each active wire to an item id: the pinned item, or the source's picked result. A missing item fails with the port named.
- `kind` is `video` for video mode, `image_edit` when `source` is wired, `text_to_image` otherwise, `upscale` and `layerize` for those tools.
- `provider` is `getModelUiCapabilities(modelId).provider`.
- Options are split by provider in `services/nodeGraph/providerInput.ts`: `falOptions` for FAL, TokenHub and Qianwen, `volcengineOptions` for Volcengine Seedance, `jimengOptions` for Jimeng. It keeps the safe-value helpers `buildEmbeddedVideoGenerationProviderInput` uses today (`getVolcengineSafeSeedance2Settings`, `getProviderSafeSeedance2Variant`, `getJimengSafeSeedance2Resolution`, `resolveFlux3Settings`, `resolveEmbeddedHappyWanSettings`) but reads from options, not from a bar.
- `extras` are passed through verbatim: edit strokes (`editPaths` in picture space, `editTool`, `editAppMode`), `originalSourceImageId`, `url`. `handleGenerate` already replays saved strokes (`hooks/useGeneration.ts:1205`). Bounding boxes travel in `options.fluxImageBoundingBoxes` and the Ideogram context window in `options.ideogram46ContextWindowBox`.
- **No live canvas values.** An override still falls back to the live brush strokes, tool, app mode and negative prompt when a field is absent (`hooks/useGeneration.ts:988`, `:1205`, `getSavedRunFallbacks` in `App.tsx`). A node therefore always sends `editPaths` (an empty array when it has no strokes), `editPathSpace: 'picture'`, `editAppMode`, `editTool`, `negativePrompt` (an empty string when unset), and the resolved Happy Wan action. Otherwise a node with no mask would pick up strokes lying on the canvas. M3's independence test varies these as well as the footer settings.
- The inputs object is frozen. `signature` is its stable JSON plus `host.getItemsSignature(inputItemIds)`.
- A run signature (`services/nodeGraph/runSignature.ts`) describes each input as it is sent: file name and size, `metadata.revision` (renewed by every in-place edit and saved with the project), and for turned images, SVGs and GIFs also the angle and displayed size. Text nodes leave out the angle and displayed size, because they send the image unturned.

Special recipes:

| Case | Behaviour |
| --- | --- |
| Edit strokes, masks, regions, context window | Shown as removable chips under the prompt ("Mask strokes", "3 regions", "Context window"). Edited through [Edit on canvas](#editing-a-picture-from-a-node). |
| Seedance draft result | `seedanceDraft` and `seedanceFinal` belong to the result item, not the recipe, and are stripped when a node is materialized. The result thumbnail carries a "Draft" badge and a "Render final" action that calls the existing `handleRenderSeedanceDraft`. The `seedance25Draft` setting stays in options. |
| Retired or unavailable model | `isRetiredVideoModelId`, `isRetiredImageModelId` and `isUnavailableLegacyTransferModelId` mark the node `retired`. It renders read-only with its saved prompt, inputs and results, a "Retired" pill, Run disabled with the existing `generation.videoModelRetired` or `generation.imageModelRetired` message, and a model picker that materializes the node with a new model. |
| Google provider | Recipe with `provider: 'google'` has no model controls. The node shows the prompt, inputs and Run. Creating a new Google node is offered when the provider is available (`AVAILABLE_PROVIDERS`, `App.tsx:627`). |
| HeyGen timing, Happy Wan action | Resolved inside `handleGenerate` from the prompt, as today. The node's submit label uses `HAPPY_WAN_SUBMIT_LABELS`. |

### Running one node

`hooks/useNodeRunner.ts`, the single implementation used by the Run button, the keyboard shortcut and the assistant.

1. Materialize the node if derived. Build the plan. Stop with the reason if it fails.
2. Mark the node `running` in the run store (`services/nodeGraph/runStore.ts`, an external store read with `useSyncExternalStore`, never saved).
3. Call `handleGenerate(inputs, { runObserver })`. `onJobQueued` links the queue row. `onPlaced` writes the run record with `replaceState` if the document version is unchanged. `onError` marks the node `failed` with the message.
4. A promise that resolves with neither callback means the run did not start (a declined dialog). The node returns to idle.

A single node runs without a confirmation, like the prompt bar's submit button.

### Bypassing a node

Asked for on 17 December 2026. A bypassed node keeps its settings and results, never runs, and passes its input to whatever it feeds. `services/nodeGraph/bypass.ts` holds the rule, and `GraphView.runEdges` the wires after it is applied: everything that builds a run, checks for out-of-date results or shows an input reads `runEdges`, and everything that draws or edits wires reads `edges`.

- **What passes.** The input whose type matches the node's output: the source picture of an image node, the source video of a video node, the text of a Write with AI node. References and elements never pass, also when the source is empty. Several bypassed nodes in a row pass the input of the first one on.
- **Nothing to pass.** A video node fed by a picture, or a node whose source is not wired, passes nothing. The next node is then blocked, with the reason.
- **Which nodes.** Every node that does a step, including Auto download, which saves nothing while bypassed and does not catch up afterwards. When a bypass before it is turned on or off, it saves only what then arrives, once; after a project is reopened, turning a bypass off saves no result that was there already. Files and text cannot be bypassed.
- **Out of date.** A node whose input changes through a bypass shows as out of date, and is current again when the bypass is turned off. A node made from a canvas result can show this too, but Run all never includes it until it is edited. "Run with inputs" and "Run selected" do include it, and list it in the review.
- **Where.** The node menu, the toolbar, the menu of a group frame and Cmd/Ctrl+B. With several nodes selected the action applies to all of them, as one undo step. Run all lists every bypassed node; the reviews for one node or a selection list only those next to the steps they run.
- **Saved.** In the project file, in duplicates and in workflows. Deleting a bypassed node keeps what the next node was receiving.

### Chain execution

`services/nodeGraph/chainPlan.ts` and `hooks/useNodeChainRunner.ts`.

| Concern | Rule |
| --- | --- |
| Which steps | The target, plus every upstream node reached through following wires that has no live picked result, or whose current signature differs from the signature of its picked result's run, or that depends on a step that will run. Pinned wires never pull a step in. Media, text and bypassed nodes never run. |
| Order | Topological, ties broken by layout row. Every step whose needed steps have finished starts at once, up to four (`MAX_PARALLEL_STEPS` in `services/nodeGraph/chainSchedule.ts`). |
| Steps that cannot overlap | Background removal (one at a time in `useCanvasMediaActions`), Google image models (one shared loading flag) and Jimeng each run one at a time within a run. Other steps continue beside them. |
| Confirmation | One dialog listing each paid step: kind, model name (alias in a blind test), output count or duration, and input thumbnails. AI text steps are listed as "Write prompt". A chain of one step shows no dialog. Bypassed nodes in scope are listed below the steps. |
| Approval fingerprint | The ordered list of `[nodeId, signature]`, where inputs that do not exist yet are written as `nodeId:port`. Before each step its signature is rebuilt and compared. A mismatch starts no further step, waits for the steps in progress, and ends with `inputs_changed`. |
| Fresh inputs | `handleGenerate` reads `images` from its render closure. After a step places its result, the runner waits until those item ids are in the committed document and a render has passed (`waitForRender`, as the assistant host does), then calls the latest `handleGenerate` through a ref. A step never holds a captured `handleGenerate`. |
| Waiting | Each step waits for `onPlaced`, with no time limit. The queue panel shows provider progress. |
| Failure | Only the steps that need the failed one are skipped. Other branches continue, and the chain ends as `failed`. Finished steps keep their results. The failed node shows the error. Running the chain again skips steps that are now up to date. |
| Cancel | No further step starts, and writing in progress stops. Provider jobs in flight are not cancelled, as with the assistant's Stop. Their results still land on their nodes, and the run ends after the last one. |
| Document swapped mid-run | The app asks first. While a node or chain runs, opening a file or a backup shows a question that says media will be added to the project that opens, and text being written and later steps are dropped; cancelling changes nothing (`hooks/useCanvasLoadGuard.ts`). Closing the snapshot asks the same question, and the media is then added to the empty canvas. The assistant's `replace_canvas` says the same in its approval card, also on an empty canvas, and replaces nothing if a run started after the user was asked. After a swap a chain ends as `aborted`. A step already running ends, and its paid result is added to the open project with a message, without a run record. A host that replaces the document through the API is not asked. |
| App closed mid-run | Chain and run state are memory only, and so is the queue today. On reopen every node is idle. Results placed before the close are in the file with their records. Running the chain again resumes from the first stale step. Jimeng Canvas results recovered after a restart arrive without an observer and appear as derived nodes. |

## Views, layout and side panes

### View modes

`hooks/useWorkspaceView.ts` owns `{ mode: 'canvas' | 'split' | 'nodes', splitRatio, activePane, focus, editSession }`.

- **Switcher.** A three-segment icon control (Canvas, Split, Nodes) in the right cell of the top control rail (`App.tsx:1911`), left of the zoom badge. Shortcut: `Cmd+Option+1`, `2`, `3` on Apple platforms, where the system takes `Cmd+Shift+3` to `5` for screenshots, and `Ctrl+Shift+1`, `2`, `3` elsewhere. It also works while typing in a field.
- **Node button.** A node icon button in the selected item's action row (`components/Canvas.tsx`, next to Duplicate, about line 2153), for images, videos, audio and SVG. It sets focus to that item and opens split, or nodes when split has no room.
- **Focus.** The focus set is the item's node and everything upstream of it. Other nodes and wires dim. A "Show all" chip at the top of the node pane and `Esc` clear it. The view fits the focus set.
- **Divider.** `role="separator"`, draggable, 30 to 70 percent, arrow keys move it 2 percent, double click resets to 50. Each pane is at least 420 px.
- **Active pane.** The pane that last received a pointer down or focus. A soft glow in the prompt bar blue (`blue-500`) appears below and beside its toolbar for about a second and a half when it becomes active, then fades (`.pane-focus-glow`).

### Layout and side panes

`utils/workspaceLayout.ts`, a pure function with tests:

```ts
export type WorkspaceLayout = {
  effectiveMode: 'canvas' | 'split' | 'nodes';
  splitAvailable: boolean;
  footerScope: 'workspace' | 'canvasPane' | 'hidden';
};

export const resolveWorkspaceLayout: (input: {
  width: number;
  preferredMode: 'canvas' | 'split' | 'nodes';
  activePane: 'canvas' | 'nodes';
  presentation: boolean;
}) => WorkspaceLayout;
```

| Rule | Behaviour |
| --- | --- |
| Every view | The assistant pane (left) and notes pane (right) overlay the view at `clamp(380px, 33vw, 620px)` (`utils/floatingPanelLayout.ts`). |
| Split needs | A workspace of at least 840 px. Otherwise the Split segment is disabled with the tooltip "Widen the window to use split view", and the effective mode is the active pane. The preference stays `split` and returns when there is room. Side panes do not count. |
| Editing a picture from a node | The panes that would cover the picture close while the edit is open and come back after it: the assistant in split view, both over the full canvas. |
| Both panes | Both work in all three views. Their toggles stay where they are. |
| Presentation mode | Effective mode is `canvas` while it is on. The preference is restored on exit. The assistant pane stays mounted and hidden, as today. |
| Annotate mode, free selection, regions, context window | The node pane stays fully usable in split view. With an edit session open, what is drawn belongs to the session's node. Without one, it belongs to the canvas, as today. |
| Crop, transform, video timeline | These are modal on the canvas today. While one is active the node pane can be panned, zoomed and read, and Run and edits are disabled with the reason "Finish the crop first" (or the matching tool). Nothing is dimmed or `inert`. |

### Keyboard, undo and the footer

| Concern | Rule |
| --- | --- |
| Shortcut ownership | `hooks/useKeyboardShortcuts.ts` gains `isNodeViewFocused` (`[data-node-view-root]`). When the node view has focus, the canvas tool keys (`V F H N B E M [ ]`), canvas zoom keys and canvas delete are skipped. The node view handles its own keys in `hooks/useNodeViewShortcuts.ts`. |
| Global keys | Undo, redo, presentation mode and the view switch work from either pane, handled once. |
| Generate | `Cmd/Ctrl+Enter` inside a node runs that node. With a node selected and no text focus it runs the node. Otherwise it submits the footer, as today, also in split view with the node pane active. In nodes view, where the footer is hidden, nothing is submitted without a selected node. |
| Delete | In the node view, `Delete` removes selected stored nodes and wires. On a derived node it does nothing and announces "This node shows canvas items. Delete the items to remove it." xyflow's own delete key is disabled (`deleteKeyCode={null}`). |
| Undo | One history. Node edits are entries in the same stack as canvas edits. |
| Footer prompt bar | Canvas view: unchanged. Split view: rendered inside the canvas pane and centred on it, `sizeMode="mini"` when the pane is under 760 px. Nodes view: hidden, because every node has its own prompt box. The provider switcher follows the footer. |
| Queue panel, toasts, banners, dialogs | Global in all views. |

### Editing a picture from a node

Tools that draw on the picture need the picture at working size, with the canvas's hit testing, brush rendering and overlays.

| Option | Assessment |
| --- | --- |
| Open the item in the existing canvas, focused, and return | Reuses `components/Canvas.tsx`, `useCanvasInteractions`, `drawCanvas`, `BoundingBoxesGuide`, `IdeogramContextWindowOverlay`, crop and transform handles and `SvgLayerEditor` with no change to them. Costs one small session hook and a chip. |
| A separate editor inside the node view | Needs a second pan and zoom surface, second brush and mask rendering, second overlays, and a second copy of every handler. Two code paths to keep equal for every future tool. |

Chosen: the first. `hooks/useNodeEditSession.ts`.

1. A node action ("Draw mask", "Free select", "Place regions", "Context window", "Crop", "Transform", "Edit SVG layers", "Timeline") starts a session `{ nodeId, itemId, purpose, returnMode }`.
2. From nodes view the view becomes split, with the node kept in sight on the right. In split view nothing moves. In a window too narrow for split, the canvas takes the whole area. An open side pane that would cover the picture closes until the session ends. When the window gets too narrow for split during a session, the session goes on in the full canvas until Done. The item is selected with `replaceCanvasSelection`, the canvas zooms to it (`zoomToSelectionTrigger`), and the tool is set through the existing `handleModeChange`, `handleToolChange`, `handleStartCrop`, `handleStartTransform`, `svgEditor.open` or `openTimeline`.
3. The canvas pane shows a small chip at its top centre, "Drawing for: <node title>", with a Done button. `Esc` does the same once the tool's own `Esc` handling has finished. In the full-canvas fallback the button reads "Back to node". The node on the right carries the same cyan outline as the chip, so it is clear which node receives the strokes.
4. For mask, free-select, region and context-window sessions the node is updated live. Each finished stroke or region change (pointer up, not pointer move) is captured into the node's recipe: strokes over the item as picture-space paths through `toPicturePaths` (`utils/annotationPaths.ts`), the tool and mode, the regions from `fluxImageLayout`, and the context box. The node shows a small overlay of the mask on its source thumbnail and its chips update. Each stroke is one undo step covering both views. The session starts by setting aside the canvas's own strokes and regions and loading the node's saved ones, so they can be edited again. On Done the canvas gets its own strokes and regions back, so nothing drawn for a node can leak into a footer run. While a session is open the footer submit is disabled with the reason "Finish drawing for the node first". Running the node during a session uses the strokes drawn so far and keeps the session open, so a person can draw, run, look and adjust. For crop, transform, SVG and timeline sessions nothing is captured, because the handler already changed or added items.
5. The previous view mode, node selection and viewport are restored.

## Parity with the canvas

Inventory taken from `components/Toolbar.tsx`, the selected-item action row in `components/Canvas.tsx` (about lines 2040 to 2170), `components/ViewToolbar.tsx`, `components/FileMenu.tsx`, `components/PromptBar.tsx` and `components/app/AppFooter.tsx`, `hooks/useKeyboardShortcuts.ts`, `utils/keyboardShortcutLabels.ts`, `components/FalQueuePanel.tsx`, `components/NotesPanel.tsx` and `components/PromptChatPanel.tsx`.

Item actions in the node view live in one place: a result or media thumbnail's hover row (four most used) and its "..." menu (everything). Both are rendered by `components/nodes/NodeItemActions.tsx` from the same handler props the canvas action row receives, collected in `hooks/useCanvasItemActions.ts` (M5), which `App.tsx` passes to both `Canvas` and the node view. No handler is written twice.

Phase 1 is M4 to M12. Phase 2 rows state why.

### Models and the prompt bar

| Canvas capability | In the node view | Shared code | Milestone |
| --- | --- | --- | --- |
| Every image model, all providers (FAL, TokenHub, Volcengine, Jimeng Canvas, Google) | Model picker in the node, same option list as the footer | `getPromptBarModelOptions`, `applyModelPickerChoice`, node `useFalSettings` | M5 ✓ |
| Every video model, all providers (FAL, Volcengine, Jimeng, Qianwen) | Same | Same | M5 ✓ |
| Image and video mode switch | A node has one mode, chosen when it is added ("Image" or "Video"). An entry in the node's menu converts it and re-evaluates wires. | `handleModelModeChange` on the node instance | M5 ✓ |
| All model settings and modes (variants, Nano Banana 3 modes, Kling, Seedance, Flux 3 keyframes, Recraft colours, Ark settings) | The same controls, three inline and the rest behind "More" | `buildFooterPromptBarControlsInput`, `buildPromptBarModelControls`, `PromptBarModelControlList`, `PromptBarSettingsPopover`, `Flux3KeyframesPopover`, `VolcengineSettingsPopover` | M5 ✓ |
| Input roles (start, end, reference, element, source video, source audio) | Typed ports | `getVideoModelInputProfile`, `getModelReferenceCapabilities` | M5 ✓ |
| Prompt | Prompt box in the node | `PromptBar` `layout="node"` | M5 ✓ |
| `@` mentions and suggestions (Kling references, Seedance and Seedance 2.5 references, Flux region mentions, Ark asset mentions) | Same suggestions, with options built from the node's wired references in port order | `PromptBar` suggestion props, `hooks/useKlingPromptMentions.ts`, `utils/seedancePromptMentions.ts`, `services/flux3ImageConfig.ts` mention helpers | M7 ✓ |
| Negative prompt | Second field when the model has one | `shouldShowKlingNegativePrompt`, `options.negativePrompt` | M5 ✓ |
| Second-shot prompt (Kling 3) | Third field when enabled. No model offered today uses it, so it only shows on old items. | `options.klingV3MultiPrompt` | M5 ✓ |
| Frame chips above the prompt (`PromptFrameInputs`) | Not shown. The ports show the same inputs as wires with thumbnails. | none needed | M5 ✓ |
| Camera settings (prompt prefix) | "Camera" chip in the node's More popover. The prefix is stored in the node and prepended when the recipe is built. | `CameraSettingsPopover`, `utils/cameraSettings.ts` | M7 ✓ |
| Submit, disabled reason, submit label | Run button with the same reason text | `buildNodeRunInputs` reason, `HAPPY_WAN_SUBMIT_LABELS` | M5 ✓ |
| Layerize accessory | "Split into layers" tool node, and an item action | `handleGenerate` with `kind: 'layerize'` | M9 ✓ |
| Provider switcher | Follows the footer. Google nodes are offered in the add menu when available. | `ProviderSwitcher` | M5, shown with one provider, switching not observed |
| Validation errors under controls | Same | `PromptBarModelControlErrors` | M5 ✓ |

### Toolbar

| Canvas capability | In the node view | Shared code | Milestone |
| --- | --- | --- | --- |
| Select | Default. Click selects, drag on empty space draws a marquee. | xyflow | M4 ✓ |
| Pan | Space-drag, middle-drag, or two-finger scroll in trackpad mode | xyflow, `useTrackpadMode` | M4 ✓ |
| Canvas and Annotate mode, brush, eraser, brush size and colour, clear markings | "Draw mask" on a node opens split view with the picture in Annotate mode, and the node updates as you draw | `handleModeChange`, canvas tools | M7 ✓ |
| Free selection | "Free select" edit session | `Tool.FREE_SELECTION` | M7 ✓ |
| Bounding boxes | "Place regions" edit session, captured into the node | `BoundingBoxesGuide`, `fluxImageLayout` | M7 ✓ |
| Ideogram context window | "Context window" edit session | `IdeogramContextWindowOverlay` | M7 ✓ |
| Note tool | "Add note" in a node's menu pins a note to the node's item | `createNote` in `hooks/useNotesPanel.ts` | M7 ✓ |
| Record audio (`M`) | Works in every view. The recording lands on the canvas and appears as a media node. The overlay is global. | `useAudioRecordingToCanvas`, `RecordingOverlay` | M4 ✓ |
| Video prompt area tool (`G`) | Removed. Replaced by nodes. `G` does nothing now. | none | M8 ✓ |
| Undo, redo | Same buttons and keys, one history | `useCanvasHistory` | M2 ✓ |
| Resize selected | Item action Resize, and a Resize node | `openResizeToast`, `useImageResize`, `resizeCanvasImage` | M5 ✓, node in tool nodes ✓ |
| Remove background | Item action, and a tool node | `handleBackgroundRemoval` moved to take an item id | M5 ✓, M9 ✓ |
| Upload | Toolbar button works in every view. Files dropped on the node pane or picked there are added to the canvas and their nodes are selected, laid out in a grid in file order and brought into view. Dropping on an empty media slot fills it. Dropping on a node with inputs places the files left of it and wires them in; a file never replaces a wire that is there. Files the app cannot open are named in a message, and a dragged link explains that it must be saved first. | `handleFilesDrop`, `handleUploadClick`, `attachItems` | M5 ✓ |
| Several inputs at once | Selected pictures, videos and sounds are wired into a node added from the bar or the add menu, and a wire dragged from one of them carries all of them. The first one takes the source or start frame, the others the references, and inputs that cannot run together are never mixed (`listConflictingPorts`). What did not fit is named. The assistant does the same with `nodeIds` on add and connect. | none | ✓ |
| Download (selection, with progress and SVG export format) | Item action "Download" for one item. The toolbar button downloads every result of the selected nodes and shows the same progress as on the canvas. | `handleDownload`, `ImageExportDialog` | M5 ✓ |
| Delete | Item action "Delete item" (asks as today). `Delete` on a stored node removes the node only. | `deleteCanvasItems` | M5 ✓ |
| Camera settings button | See above | | M7 ✓ |

In nodes view the top toolbar is replaced by `components/app/NodeToolbar.tsx`, which has upload, record, undo, redo, and favourite, download, group and delete for the selected nodes. Canvas-only tools (Select, Free select, Pan, Note, Brush, Erase, Bounding boxes, mode switch) are not shown there. In split view each side has its own toolbar (see **Split view** under the visual design).

### Selected-item actions

| Canvas capability | In the node view | Shared code | Milestone |
| --- | --- | --- | --- |
| Open in nodes | The new node button | `useWorkspaceView.focusItem` | M4 ✓ |
| Add as node | In a node item's "..." menu. On the canvas: Open in nodes, then that menu. No canvas button, because the row is full. | `addToolFor` | Tool nodes ✓ |
| Bring forward, send back | Not offered. Layer order is a canvas arrangement with no meaning in a graph. | none | not applicable |
| Play and pause | Click a video or audio thumbnail to open the node's preview, which plays the item's own element | `toggleMediaPlayback`, `useMediaPlayback` | M7 ✓ |
| Scrubbing | Slider in the preview | `CanvasVideoTransport`, `handleMediaSeek` | M7 ✓ |
| Video timeline: trim, download trim, start, end and reference frames | "Timeline" edit session on the canvas. Captured frames become media nodes, and "Use as start, end or reference" wires them to the node. A Trim node keeps the clip on the canvas. | `VideoTimeline`, `assignVideoFrame`, `getVideoFrameRoles`, `exportMediaClip` | M7 ✓, node in tool nodes ✓ |
| Capture frame | Item action, and a Capture frame node | `captureTimelineFrame`, `captureVideoFrame` | M7 ✓, node in tool nodes ✓ |
| Show transcript, transcribe | Item actions, with the same cost hint, and a Transcribe node whose text can be wired | `onTranscribeItem`, `TranscriptPopover`, `useItemTranscription` | M7 ✓, action and cost seen, not sent. Node in tool nodes ✓, tried with sample replies. |
| Separate stems | Canvas popover on audio and video items, and a Separate stems node (Seed Audio 1.5 and SAM Audio) that places labeled audio stem items and can be wired into downstream audio/media nodes | `useStemSeparation`, `StemSeparationPopover`, `SeparateStemsNode`, `separateAudioStemsWithFal` | Stem separation ✓ |
| Edit SVG layers | Edit session | `useSvgLayerEditor` | M7 ✓ |
| Transform | Edit session for layout. Rotate and flip node for pixels. | `handleStartTransform`, `rotateCanvasImage` | M7 ✓, node in tool nodes ✓ |
| Crop | Edit session, and a Crop node | `handleStartCrop`, `cropCanvasImage` | M7 ✓, node in tool nodes ✓ |
| Re-run | The node's Run button | `useNodeRunner` | M5 ✓ |
| Reuse settings in the prompt bar | "Send to prompt bar" item action. It switches to split or canvas, because the footer is hidden in nodes view. | `handleMetadataToPromptBar` | M5 ✓ |
| Copy prompt | Item action, and a copy button on the prompt box | `handleImagePromptCopy` | M5 ✓ |
| Duplicate | Item action. The copy is a new canvas item. A copy of a generated item keeps its recipe, so it joins that node's stack; when a stored node's run record holds the original, the copy is added to the same record in the same history entry, so an edited node keeps its copies too (M5); a copy of an imported item is a new media node. "Duplicate node" makes a separate workflow. | `handleDuplicateImage` | M5 ✓ |
| Favourite | Star in the item actions, and a small star on every favourite result without hover. The toolbar button acts on every result of the selected nodes. | `toggleImageFavorite` | M5 ✓ |
| Render Seedance draft, clear unconfirmed render | Badge and action on the result | `handleRenderSeedanceDraft`, `clearUnconfirmedRender` | M7 ✓, render seen with the fake queue, clearing not observed |
| Retry last-frame download | Action on the result while it is missing | `retryLastFrame` | M7 ✓, the request and its error seen, a finished download not observed |
| Move, resize handles, rotate | Not offered. A node's size and place are the node's. Canvas geometry is edited on the canvas ("Show on canvas"). | none | not applicable |
| Multi-select | Shift-click and marquee select nodes. The toolbar's download and favourite act on all their results. Delete removes stored nodes and keeps their results; with only derived nodes selected it deletes their items. | same handlers | M5 ✓ |

### Only in the node view

| Capability | Where | Shared code |
| --- | --- | --- |
| Take the sound out of a video | Audio from video node | `exportMediaClip` |
| Trim an audio item | Trim node, which takes a video or a sound | `exportMediaClip` |
| Skip a step without deleting it (bypass) | Node menu, toolbar, group menu and Cmd/Ctrl+B. The canvas has no steps to skip, so there is nothing to add there. In split view it works from the node side. | `services/nodeGraph/bypass.ts`, `edits.bypass` |

### Not nodes

Each of these stays an item action, an edit session or a canvas control.

| Capability | Reason |
| --- | --- |
| Bring forward, send back | Layer order is canvas layout. |
| Play, pause, scrubbing | Playback state, not a result. |
| Favourite, duplicate, download, delete, add note, show on canvas, open in nodes | They act on one item and make nothing to wire. |
| Copy prompt, reuse settings | They read an item's recipe. |
| Rerun | The node's Run button is the rerun. |
| Free select, draw mask, regions, context window | Drawn by hand on one image. They are edit sessions that feed a generation node. |
| Edit SVG layers | Hand edits tied to one file's layers. |
| Render Seedance draft, retry last frame | Follow-ups of one generation result. |

### View, file, queue and the rest

| Canvas capability | In the node view | Shared code | Milestone |
| --- | --- | --- | --- |
| Zoom to fit (`.`), zoom to selection (`,`), zoom in and out (`+ -`) | The same keys and the ViewToolbar button act on the active pane | `fitView`, `useZoomControls` | M4 ✓ |
| Zoom badge | Shows the active pane's zoom | `ZoomLevelBadge` store | M4 ✓ |
| Trackpad mode | Applies to the node pane (`panOnScroll`) | `useTrackpadMode` | M4 ✓ |
| Metadata overlay toggle | Prompt and model are drawn over the result of every node on screen, also in folded nodes. Nodes keep their size. Nothing is drawn below 30 percent. | `showMetadataOverlay`, `NodeDetails.tsx` | M12 ✓ |
| Blind test and open-source alias | Hides or aliases model names in nodes, pickers, the add menu, confirmations, templates and accessible names | `applyBlindTestMode`, `createModelNameScrubber`, `scrubPromptBarControl` | M5 ✓, workflow list and messages M11 ✓, hardened in M12 |
| Close snapshot, and the shortcuts for import (`Cmd/Ctrl+O`), export (`Cmd/Ctrl+Shift+S`) and close (`Cmd/Ctrl+W`) | Global, so they work in every view and with either side of the split active. Closing saves a safety copy to Backups, then leaves an empty canvas and graph with no file. With autosave on, the file gets the latest edits too, unless items it holds are gone from the canvas. The browser keeps `Cmd/Ctrl+W` for its own tab, so on the web Close snapshot has no shortcut. | `useCloseSnapshot`, `useSnapshotShortcuts`, `application-menu.mjs` | Added after M12 |
| Save (`Cmd/Ctrl+S`), with a thin blue line across the top of the window while it saves | Global, so it works in every view and with either side of the split active. It saves edits still being typed in a node, then writes to the open file. A project with no file it can write to is exported instead. The assistant's `snapshot_file` save uses the same function and shows the same line. | `useSaveSnapshot`, `useSnapshotShortcuts`, `application-menu.mjs` | Added after M12 |
| File menu: open, save, export, backups, autosave, sound captions, debug log, manage keys, Jimeng setup, language | Unchanged and global. Save and autosave include the graph. | `useSnapshotIO` | M2 ✓, menu, export and import seen, the other entries not opened |
| Manage backups | Select individual backups or all backups. A confirmation at the bottom of the list shows the selected copies, count and estimated space freed. Back returns to refreshed storage totals. Changed versions stay and partial failures are reported. The same version check protects newer saves in every view and either split pane. | `BackupsModal`, `deleteSelectedBackups`, assistant `delete_backup` | Global |
| Storage | One dialog in canvas, nodes and either split pane. Clear the cache, clean abandoned temporary files or open Backups directly from each row of the usage table. The web app reports preview memory separately from disk. | `StorageDialog`, assistant `app_storage` and `open_panel` with `storage` | Global |
| Manage Keys | One desktop dialog for canvas, nodes and both split panes. Named keys and the active selection belong to the app and stay out of projects and recipes. Volcengine groups Ark and the two upload credentials. Only the user can change credentials. | `DesktopSettingsModal`, `useDesktopIntegration`, assistant `open_panel` with `manage_keys` | Global |
| File name badge | Unchanged | | M4, not observed: it only shows in the desktop app |
| Presentation mode | Canvas only. The node view is an editing surface. | `resolveWorkspaceLayout` | M4 ✓ |
| Queue panel: progress, retry, dismiss | Global. A running node also shows its own state. Retry from the queue keeps its link to the node through the observer. | `FalQueuePanel`, `handleRetryFalJob` | M5 ✓ |
| "Generation ready" notifications | Activating one in nodes view focuses the node that received the result | `handleGenerationNotificationActivate` | M7 ✓ |
| Drop files | See Upload | | M5 ✓ |
| Paste | Cmd+V adds copied files and pictures in every view: in the middle of the canvas, or in the node view into the selected empty slot, otherwise beside the selected node or in the middle. Pasting into a text box is left alone, and nothing is pasted during an edit session or a presentation. The assistant has no clipboard. | `useFilePaste` | ✓ |
| Jimeng approval, raster-copy confirm, resize toast, export dialog, status banners | Global dialogs, unchanged | | M5 ✓, Jimeng approval not observed |
| Sound captions | Captions badge on audio and video thumbnails | `useSoundItems` | M7 ✓ |
| CSV batch results | Placed items appear as derived nodes with no extra work | `useFluxBatchCanvasPlacement` | M4 ✓ |
| Notes pane | See [Notes](#notes) | | M4 ✓, M7 ✓ |
| Write with AI | Workflow step in node and split views | Choose OpenRouter, direct DeepSeek Flash or a ChatGPT model per node. ChatGPT shares the desktop assistant sign-in and is disabled when signed out. The assistant can list writing models by provider, create, edit and run these nodes from any view. | M10 ✓ |
| Assistant pane | See [Assistant](#assistant) | The same assistant provider, model picker, and opt-in prompting Skills toggle (`$kling-4.5`, `$seedance-2.5`, `$seedance-2.6`, `$happywan`, hidden in blind test) work in every view and either split pane. Users can choose OpenRouter or direct DeepSeek Flash on desktop and web. Desktop users can also sign in with ChatGPT in the pane or Manage Keys. Only the user handles authentication. The AI text node saves its own provider and model. | M4 onward ✓ |

### Deferred rows

| Row | Phase | Reason |
| --- | --- | --- |
| Prompt wires that combine with the node's own text | 2 ✓ | Built 16 December 2026. Wired text goes first, then a blank line, then the prompt typed on the node (`services/nodeGraph/joinedPrompt.ts`). If one is empty the other is used alone. The order is fixed and a node still takes one text wire. `edit_nodes` `set` changes the typed part, and `node_graph` `get` shows it as `ownPrompt`. |

## Notes

- **Unanchored notes.** Unchanged in every view.
- **Anchored notes in the node view.** A pin whose anchor lies inside a canvas item's rectangle belongs to that item (`services/nodeGraph/notePins.ts`, using the existing rectangle test). The node holding the item shows a small numbered pin badge. Clicking it focuses the note in the pane (`focusNoteInPanel`).
- **Jump to anchor.** With the canvas visible it pans the canvas as today. In nodes view, a pin that belongs to an item focuses and fits that node. A pin on empty canvas switches to split, or canvas when there is no room, and pans.
- **Pinning to a node.** "Add note" in a node's menu creates an anchored note at the top centre of the node's picked item on the canvas, through `createNote`. It is a normal canvas pin, visible in both views. A node with no item (text, AI text, Auto download, an empty slot, a node that never ran) takes the note itself: `CanvasNote.nodeId` holds the stored node id in place of `anchor`. Its number shows in the node's header, and the notes pane names the node and leads to it; from the canvas view that opens split, or nodes when there is no room. The note stays on the node after it runs. When a file fills an empty slot, its notes become pins on that file. Deleting a node keeps its notes in the pane without a place, and undo links them again. Duplicates and saved workflows do not copy notes.
- **Signature and autosave.** `nodeId` is part of the note signature and of the saved project. An older app keeps the text and drops the place.
- **Assistant.** `notes` takes `nodeId` for `add`, and `list` gives `nodeId` and `nodeName` for notes on nodes and on the items they show.

## Assistant

The group `video_areas` in `services/canvasAgent/tools/toolGroups.ts` is replaced by `nodes`. The core set does not grow.

| Tool | Class | Actions and parameters | Returns | Guards |
| --- | --- | --- | --- | --- |
| `node_graph` | read | `list` (`offset`, `limit` at most 30, `focusItemId?`), `get` (`nodeId` or `itemId`) | Nodes as `{ id, kind, origin, model, promptPreview, inputs: [{ port, from, itemId }], unusedInputs, results, pickedItemId, state, blockedReason }`. `get` adds ports with limits and the node's setting controls. | Model names pass through `host.describeModel`. |
| `edit_nodes` | free | `add` (`kind`, `mode?`, `modelId?`, `prompt?`, `itemId?`; `kind` is `image`, `video`, `text`, `aiText`, `upscale`, `removeBackground` or `layerize`), `duplicate` (`nodeId`), `connect` (`from`, `to`, `port`, `pinItemId?`), `disconnect`, `reorder` (the same wire fields and `position`, 1 is first), `set` (`nodeId`, `prompt?`, `negativePrompt?`, `secondPrompt?`, `modelId?`, `settings?: [{ control, value }]`, `pickedItemId?`, `text?`, `instruction?`, `title?`), `move`, `tidy`, `group` (`nodeIds`, `title?`, `color?`), `update_group` (`groupId`, `title?`, `color?`), `ungroup` (`groupId`), `bypass` and `unbypass` (`nodeIds` or `groupId`), `stop_run` (with `nodeId` only that writing node), `dismiss_cut_off`. Choosing a file from disk stays with the person. | Ids created, what was applied, what was refused and why (`type_mismatch`, `port_full`, `cycle`, `unknown_control`, `invalid_value` with allowed values) | One history entry per call. Captures `documentVersion`. |
| `remove_nodes` | destructive | `nodeIds` | `{ removed, skipped: [{ id, reason }] }` | Asks, except when every node still equals a newly added one, with no wires and no results. Never deletes items. Derived nodes are skipped with `shows_canvas_items`. |
| `run_node` | paid | One of `nodeId` (with `withUpstream?`), `all` or `groupId`; `skipNodeIds?` for a chain | Image and tool steps: `{ status, mediaIds, jobId }`. Video: `{ status: 'submitted', jobId }`. Chain: `{ status, steps: [{ nodeId, status, mediaIds, message? }], notRun? }`, or `status: 'running'` after ten minutes, `stopping` when the chat turn was stopped during a step, or `all_skipped` when `skipNodeIds` leaves nothing to run. | Approval card lists every step. Fingerprint is the run or chain signature. After approval it is recomputed, and a change returns `inputs_changed`. Uses `runPaidTool` (`tools/paidRun.ts:301`). |
| `workflows` | free, `delete` asks | `list`, `insert` (`workflowId`), `save` (`nodeIds` or `groupId`, `name?`), `rename`, `delete`, `export` | The workflow with its node counts and groups, or the new node ids and any node whose model is no longer available | Never runs anything. `delete` uses the approval card and stops if the workflow changed while the user was deciding. |
| `app_chrome` (existing) | free | New `viewMode: 'canvas' \| 'split' \| 'nodes'`, `focusItemId?`. `set_node_view` folds or opens all nodes. `set_map` opens or turns off the map of the active pane. | Effective mode, and why it differs from the request | none |

Host additions in `services/canvasAgent/types.ts`, wired in `hooks/useCanvasAgentHost.ts`, faked in `test/fakeAgentHost.ts`: `getNodeGraph()`, `describeNode(nodeId)`, `applyNodeEdit(edit)`, `setNodeSetting(nodeId, controlId, value)`, `prepareNodeRun(nodeId, withUpstream)`, `startNodeRun(plan, observer)`, `getWorkflows()`, `getWorkspaceView()`, `setWorkspaceView()`. `CanvasEdit` gains `{ kind: 'nodeGraph'; update }` and loses `videoAreas` in M8.

What the assistant treats as current context:

| Existing tool | In the node view |
| --- | --- |
| `inspect_canvas` | Adds `view: { mode, activePane, visiblePanes }`, `selectedNodeIds`, and `focusItemId`. "This" and "the selected one" mean the selected node when the node pane is active, otherwise the canvas selection. The system prompt says so in one short paragraph. |
| `select_items` | Selects canvas items as today. The matching nodes are highlighted. When the node pane is active it also selects those nodes and brings them into view. |
| `get_view`, `set_view` | Take an optional `target: 'canvas' \| 'nodes'`, defaulting to the active pane. For nodes, `get_view` returns the scale and the nodes on screen with their item ids, and `set_view` supports `items` (also node ids, for a node without items), `fit`, `step` and `scale`. This answers "what am I looking at". |
| `view_items` | Unchanged. Thumbnails are by item id. |
| `arrange_items` | Always arranges canvas items. The result adds `canvasVisible: false` in nodes view so the model can say where the change is. Node layout is `edit_nodes` `tidy`. Its check for area membership was removed in M8. |
| `generate_image`, `edit_image`, `generate_video`, `upscale_image` | Unchanged. They drive the footer. Results appear as nodes. |
| `rerun_item`, `create_variations`, `layerize_image`, `remove_background` | Unchanged. |

The assistant still never reads or sets API keys, toggles the blind test or starts the microphone. In a blind test every tool result uses aliases, including `node_graph` and template names made by the assistant.

Labels: each new tool and action gets a label, running label and approval text in `components/chat/agentToolLabels.ts`, with keys under `agent.tool.*` and `agent.approval.*` in all four locales.

## AI text node

- **Purpose.** Writes or rewrites a prompt. Inputs: an optional text wire and up to four pictures. Output: text, wired into `prompt` ports.
- **Transport.** `services/nodeGraph/aiText.ts` calls `createDefaultCanvasAgentStreamFn()` (`services/canvasAgent/defaultStream.ts`), which uses the desktop bridge for ChatGPT and posts to `/api/canvas-agent/stream` with `getSecureBackendAuthHeaders()` for OpenRouter and DeepSeek. One user message, no tools, pictures as thumbnails from `services/canvasAgent/thumbnails.ts` (512 px JPEG). M10 verifies that the route accepts a context with no tools (`packages/runtime/node/canvas-agent-stream.mjs`); if it does not, relax that check there and add a node test.
- **Keys.** None in the workspace. A missing server key returns 503 and the node names the missing provider key and links to Manage Keys on desktop.
- **Model.** OpenRouter is the default. OpenRouter IDs keep their slash format. Direct DeepSeek Flash uses `deepseek:deepseek-flash` and works without the OpenRouter catalog. ChatGPT saves only `chatgpt:<model>` and uses the current desktop account. Changing accounts invalidates pending approvals. A saved ChatGPT node keeps its model while signed out and cannot run until the user signs in or selects another provider. The writing picker and the assistant share a catalog. The assistant can use `list_models` with mode `openrouter`, `deepseek` or `chatgpt` and an optional name or ID query. A catalog loads when its provider is needed, including during a background edit. Inserting a workflow only reports a missing model when the ID is unsupported or a loaded catalog excludes it. An explicit unsupported ID blocks the run. Only an empty legacy field gets the default. Changing providers in chat leaves each node unchanged. These are language models, not image models, and are not hidden in a blind test.
- **System prompt.** Fixed, in `aiText.ts`: return only the prompt text, in the language of the instruction, no preamble. Output capped at 4,000 characters.
- **Results.** `drafts` holds the last ten outputs, `pickedDraft` selects one. The picked draft is editable in place, which stores it as a new draft.
- **Stale rule.** The node is stale when its model, provider, instruction, text input or picture inputs changed since the picked draft.

## Templates

- **Shape.** `{ id, name, createdAt, nodes: GraphNode[], edges: GraphEdge[], positions, groups }`, with positions relative to the group's top left. On save, every media node and every media wire from outside the group becomes an empty media slot of the right type, and a text wire from outside becomes a Text node. Results, drafts and run records are dropped, `adoptedGroupKey` and `pickedItemId` are cleared, and strokes and regions are dropped because they belong to one picture. Camera settings are kept.
- **Insert.** New ids throughout, placed at the pointer or below the last component, as one history entry.
- **Store.** `services/nodeTemplateService.ts`. Desktop: `bridge.nodeTemplates.load/save`, new `apps/desktop/node-template-store.mjs` writing `node-templates.json` in `userData`, with handlers in `apps/desktop/main.mjs` and `apps/desktop/preload.cjs`. Web: `localStorage` under `workspaceStorageKey('node-templates-v1')`. Limits in both: 100 templates, 256 KiB, 200 nodes, 1,000 wires and 50 groups each. A host that sets its own storage namespace for each project gets a separate list for each. On desktop a file that is not valid, has no list or is too large is renamed to `node-templates.damaged-<time>.json` beside it, the list starts empty, and My workflows says so once. A file that cannot be read for another reason, such as permissions, is left alone.
- **Portability.** "Export" downloads one template as `.json`. "Import" validates it with the same guard.
- **Blind test.** Default names are "Workflow 1", "Workflow 2". Model names inside a template render through the same alias path as nodes.

## Auto download node

Asked for on 16 December 2026, after phase 1. An `autoDownload` node has one `files` input (up to 16 wires: images, SVGs, videos and audio) and a folder. It has no output and never runs.

- **What it saves.** Connecting a wire saves what that wire shows now. After that, every item of every new run is saved once. A pinned wire saves only its own item. Opening a project, undo, redo, picking an older result and drawing a wire again save nothing. "Save now" saves the shown items again. The rule is in `services/nodeGraph/autoDownloads.ts`; `hooks/useAutoDownloads.ts` runs it in every view, one file at a time.
- **Files.** The stored file is written unchanged (an SVG stays an SVG) under its own name. A taken name gets a number; nothing is overwritten.
- **Folder, desktop.** The main process owns the picker and keeps the chosen paths in `auto-download-folders.json` in the user data folder. The app and the project file only know an id and the folder's name, so a project from another computer asks for a folder again.
- **Folder, web.** `showDirectoryPicker`, with the handle in IndexedDB. The browser may ask for permission again after a restart; the node then shows "Allow saving". Browsers without it use their normal downloads folder.
- **Trouble.** Without a folder, or when one is gone, files wait on the node and are saved after the fix. A failed save never touches the generation. Waiting files are not kept after the app closes; the items stay on the canvas.
- **Workflows.** My workflows keep the folder. Exported workflow files do not.
- **Assistant.** `edit_nodes` adds and connects it, `canvas_files` `choose_save_folder` opens the picker (only the user can choose) and `save_now` saves again. A generated item connected by its id follows its node, so later results are saved; `neverSavesNewResultsOf` lists sources that are pinned.

## Migration of video prompt areas

`services/nodeGraph/legacyVideoAreas.ts` holds the legacy types (`LegacyVideoPromptArea`, `LegacyVideoPromptBar`, copied from `types.ts`), the membership builder moved from `utils/videoPromptAreas.ts`, and `migrateVideoAreas(graph, images, { areas, bars, footer }) => { graph, migratedCount }`. `footer` is the file's saved settings, because an old bar with no value of its own used them. Node ids are made from the order and the area or bar id, so the same file always gives the same graph.

| Legacy data | Becomes |
| --- | --- |
| Area with a bar | One stored video `generate` node. Title is the area label. Recipe: model, prompt, negative prompt and options from the bar, read through the logic that is today `getEmbeddedBarFalOptions` and `buildEmbeddedVideoGenerationProviderInput`, including the legacy top-level Kling 3 and Seedance 2 fields. |
| Area members | Pinned wires from each member's node to the port for its role, in area order, using the membership the area would have computed. |
| Ignored members | Wires to `references`, which show as unused. Nothing is dropped. |
| Bar with no area | A node with no wires. |
| Area with no bar | A node with the default video model, an empty prompt, and its members wired. |
| Area rectangle and border colour | Not carried over. Nodes are placed by the layout. This is the only data not kept, and it has no meaning in a graph. |
| Broken area or bar data | Every readable part is kept, the rest is skipped, and the rest of the project opens as usual. |
| Model that no longer exists | The node keeps its prompts, settings and inputs, says the model is not available, and cannot run. |

Both restore paths call it: binary v2 (`services/snapshotService.ts:1516`) and legacy JSON (`:1611`), and `services/storyboardSnapshot.ts` needs no change because it never carried areas. After load a toast says "N video prompt areas are now nodes" with an "Open nodes" action. Saving writes `nodeGraph` only.

Opening an old file never writes to it. Before the first save, autosave or export over a file that had areas, `services/originalSnapshotBackup.ts` copies its exact bytes to Backups as an original copy (`kind: 'original'`). If the copy fails, a save leaves the file as it was and says so, and the next save tries again. Original copies have their own limit of five, apart from safety copies and normal backups. Saving through a host's own storage (`writeSnapshot`) makes the copy when it can, but does not stop the save when it cannot.

## Visual design

The node view uses the existing dark language: `gray-900` surfaces at about 90 percent, `white/10` hairline borders, `rounded-xl`, quiet shadows, cyan for the assistant and focus, `blue-500` for active toggles.

### Approved design

Approved by the owner on 16 December 2026: [node-view-design.png](assets/node-view-design.png), halfway between a plain card view and ComfyUI. It wins over any older drawing or rule below. Its settings are examples; real nodes show what the model offers.

- **Nodes.** A header tinted by type, with the kind on the left and state, time or size on the right. Named inputs on the left with a small thumbnail of what is wired, named outputs on the right, hollow dots when empty. Then model, text box, settings in titled sections, results, and a footer with the run count and Run.
- **Controls by kind.** Menus for choices, sliders for ranges, steppers for counts, switches for on and off. Short settings pair up two to a row. Sections come from one shared map of control ids to section names. A control with no entry goes to a last section, so a new model never hides a setting.
- **Results.** A large preview of the picked result and a strip of the others.
- **Names.** Nodes that make something are Generate image and Generate video. Nodes that hold a file are named for what they hold: Picture, Video, Audio, SVG.
- **Bottom bar.** Add media (picture, video or sound), Text, Generate image, Generate video, Tools, My workflows (saved templates; use this name everywhere people see it), Run all. An entry appears only once its feature works. On narrow panes the labels give way to icons with tooltips, and the bar never covers the zoom, map or side pane buttons.
- **Map.** Bottom right, in the canvas and the node view. The last of the corner buttons, right of zoom to fit, turns it on and off. That is its only button: the map has none of its own and no minimized state. One remembered choice covers every view. Until the person chooses, it is open in a node pane at least 900 px wide and off elsewhere. Split view has one map, which follows the active pane, as the zoom badge does. Clicking moves the view there and dragging pans it. It is drawn only while open, hides in presentation mode, and sits above the prompt bar when the two would overlap. The assistant can open it and turn it off. Both maps use `components/app/WorkspaceMap.tsx`; the canvas feeds it through `canvasViewStore`, so panning redraws only the map.
- **Split view.** Each side has its own toolbar, centered over it (`components/app/TopRail.tsx`). Using a toolbar makes its side active. Both stay on the top line, as in the canvas and the node view: the file name is cut off to make room, with the full name in a tooltip, then a toolbar moves off center, then it shrinks. Only when one would shrink below 65% do both move to a second line. A new-result notice appears under the top line. The divider is a plain black bar 8 px wide that turns gray while it is pointed at or dragged. A short rounded line in its middle shows that it can be dragged, and gets brighter with it.
- **Groups.** Named, coloured frames with their own Run group button (M9a).

### Open nodes by default

Decided by the owner on 16 December 2026, after seeing M4: the view was too bare, looked almost nothing like ComfyUI, showed no text or settings, and its background did not match the canvas. This replaces every earlier rule that collapses nodes by default.

- **A node shows what it does.** Every generation, tool, text and AI text node is open by default, in old and new projects. It shows its named inputs and outputs, its text in a real text box, every setting the model offers as its own labelled row, its results and a Run button. Nothing sits behind More, except settings the footer itself treats as advanced.
- **Looks editable because it is.** All settings show their current value without the settings engine. The engine mounts on pointer over, focus or click, and the first click must already open the control. The swap changes no pixel.
- **Compact is a choice.** A node can be folded by hand, which is saved. The view has one switch, Show settings, that folds or opens every node. It is on by default, remembered, and available to the assistant.
- **Opens at a readable size.** The view opens at 70 to 100 percent on the focused node, the selection or the newest workflow. It fits everything only when that stays above 60 percent, or when asked.
- **Same ground as the canvas.** Black, with the canvas's own dot grid: same colour, size and spacing behaviour.
- **Calm, not empty.** One type size for labels and values, aligned columns, quiet dividers, colour only for types and state.

### Tokens

| Token | Value |
| --- | --- |
| Pane background | Black with the canvas's dot grid, sharing its constants from `components/Canvas.tsx` |
| Node surface | `bg-gray-900/92`, `border border-white/10`, `rounded-xl`, `shadow-lg` |
| Node width | 320 px generate and tool nodes, 240 px media, text and AI text |
| Padding and gaps | 12 px padding, 8 px gaps, 32 px header |
| Type | Title 12 px semibold `gray-100`. Body and prompt 13 px `gray-100`. Meta 11 px `gray-400`. Same UI font as the app. |
| Port | 10 px dot on the node edge, 24 px hit area, label 11 px `gray-400` inside the node |
| Port and wire colour | Text `#d1d5db`, image `#38bdf8`, video `#a78bfa`, audio `#fbbf24` |
| Wire | 1.5 px bezier in the source's colour at 70 percent. Pinned wires are the same with a small dot at the source end. Unused wires are dashed at 35 percent. |
| Hover | Border `white/20`. Hovered wire 2 px at 100 percent. |
| Selected | `ring-1 ring-cyan-300/70`, and connected wires at 100 percent |
| Canvas-selected item's node | `ring-1 ring-blue-400/60` |
| Selected node's items, on the canvas | A 1.5 px dashed `cyan-300/70` outline, drawn in screen space, with no handles and no action row |
| Running | A 2 px indeterminate bar under the header in the output colour, Run becomes a spinner with "Running" |
| Failed | Border `red-400/60`, a red dot in the header, one line of error text, "Try again" |
| Stale | A small amber dot on the Run button with the tooltip "Inputs changed since the last run" |
| Dimmed (out of focus) | 28 percent opacity for nodes, 15 percent for wires, still clickable |
| Reduced motion | No indeterminate animation (a static bar and the word "Running"), no fit or pan animation, no wire draw-in |

### Anatomy

A generation node, open (the default). Settings are full rows, label left and value right, not three chips:

```
┌──────────────────────────────────────────────┐
│ ▣ Video · Seedance 2.5            ●  ⋯   ▸   │  header: kind, model, state dot, menu, run
├──────────────────────────────────────────────┤
○ Prompt                                        │  ports on the left edge, coloured by type
● Start frame   [thumb]                         │
● End frame                                     │
● References 2/9 [thumb][thumb]                 │
│ ┌──────────────────────────────────────────┐ │
│ │ A slow dolly through the market at dusk… │ │  prompt box
│ └──────────────────────────────────────────┘ │
│ Aspect ratio                          16:9 ▾ │  every setting, one row each
│ Resolution                           1080p ▾ │
│ Duration                               5 s ▾ │
│ Generate audio                            on │
│ Mask strokes ×   3 regions ×                 │  recipe extras, only when present
├──────────────────────────────────────────────┤
│ [result][result][result]  +4        1 of 7   │  result stack, picked one outlined
└──────────────────────────────────────────────●  output port, coloured by type
```

Folded, only when the person folds it or turns Show settings off:

```
┌──────────────────────────────┐
● ▣ Image · FLUX 3.1        ▸  │
● A red fox in the snow, soft… │
│ [   picked result   ]  1/4   ●
└──────────────────────────────┘
```

Media and text nodes:

```
┌────────────────────┐      ┌────────────────────┐
│ ▤ Picture       ⋯  │      │ ¶ Text          ⋯  │
│ [   thumbnail   ]  ●      │ Golden hour, 35 mm ●
│ fox.png · 2048×1152│      └────────────────────┘
└────────────────────┘
```

Opinionated defaults:

- A node is open unless it was folded. Selecting another node never folds the previous one.
- Every setting is a visible row, in the footer's order.
- Negative prompt and second-shot prompt appear only when the model uses them.
- The result stack shows three thumbnails and a count. Clicking the count opens a grid popover with every run, newest first, and the item actions.
- The header menu holds: Run with upstream, Duplicate node, Save as template, Add note, Edit on canvas actions, Remove unused wires, Show on canvas, Delete node.
- The map can be turned off. There is no separate zoom panel: zoom is the ViewToolbar and the keys.
- Node titles are the kind and model. A custom title replaces them when set.

### Adding nodes

- Double click on empty space, or drag a wire into empty space, or press `A` or `Shift+A`, or use the "+" button at the bottom left of the pane.
- The menu is a 260 px popover with a search field and at most eight rows: Picture or media, Text, Write with AI, Image, Video, Upscale, Remove background, Split into layers, then a "Templates" section. Rows that cannot accept the dragged wire's type are hidden. The menu lists node kinds only, never model names.
- A node added from a dragged wire is connected to the first compatible port.

### Empty state

With no nodes, the pane shows, centred: a muted node glyph, "Build a workflow", one line "Add a node, or drop a picture here.", and two buttons, "Add node" and "Start from a template" (hidden when there are none). With an empty canvas this is how a workflow is built from nodes alone.

### Zoomed-out rendering

| Zoom | Rendering |
| --- | --- |
| 45 percent and above | Full detail, with text and settings. |
| 30 to 45 percent | Header and picked thumbnail in the same node frame. |
| Below 30 percent | A rounded block in the output colour at 30 percent with the picked thumbnail. No text, no ports. Wires stay. A group's menu opens by click, right click or `Space`. |

The smallest zoom is 1 percent, so a 300-item file fits at 800 px.

## Accessibility

- **Focus order.** Tab moves through nodes in layout order (rank, then row). A node that is off screen or mostly off screen is brought into view. Wires are not Tab stops: they are reached through the input thumbnails and `Shift+C`.
- **Names.** Each node has `role="group"` and a name such as "Video node, Seedance 2.5, 2 inputs, 7 results, running". Ports are buttons named "Start frame input, connected to Picture fox.png". Thumbnails are buttons named by file name and position in the stack. In a blind test names use aliases.
- **Building by keyboard.** `A` opens the add menu at the focused node. `C` on a focused node opens "Connect to": a listbox of compatible ports on other nodes, filtered by typing, which creates the wire. `Shift+C` lists the node's wires to remove. Arrow keys move a selected node, `Shift` for larger steps (xyflow). `Enter` expands a node and moves focus to its prompt. `F2` names a node; `F2` or `Enter` names a group. `Space` selects, `Shift+Space` adds to the selection, `Cmd/Ctrl+A` selects all. `Esc` leaves the node body, then clears focus mode, and the focus stays on the node. `Cmd/Ctrl+Enter` runs. Every menu and dialog gives the focus back to where it was opened.
- **Announcements.** One polite live region in the node view: wire added or refused with the reason, run started, finished with the count, failed with the message, focus mode on and off. Progress is not announced. A chain is announced at its start and end, not for each step.
- **Strings.** `ariaLabelConfig` is filled from the locale catalogs under `nodes.a11y.*`.
- **Divider.** `role="separator"` with `aria-valuenow`, operable by keyboard.
- **Assistant.** Everything above is also reachable through the `nodes` tools.

## Performance

Budget: 500 items, 60 frames per second while panning the node view on the reference laptop, and no change to canvas frame times when the node view is closed.

- The node view is not mounted in canvas view.
- `deriveGraphView` is memoized on the committed `images` and `nodeGraph`. It compares a cheap key (item ids and `metadata` references) so dragging items on the canvas does not rebuild the graph.
- `onlyRenderVisibleElements`, memoized node components, `nodeTypes` and `edgeTypes` defined at module scope.
- Level of detail by zoom, read with one store selector per node.
- Settings instances mount only for the node being pointed at, focused or edited. Every other open node draws its rows from stored data.
- No `<audio>` element is created in a node, and the only `<video>` is the hover preview (`components/nodes/HoverVideo.tsx`, `hooks/useHoverPreview.ts`). It plays with sound, as pointing at a clip on the canvas does, and falls back to silence when the browser blocks sound. It exists only while the pointer rests on a preview or a result in the strip, and is separate from the item's own element, so the saved position, history and the canvas do not change. `setSoundFocus` on the canvas view API keeps one clip audible at a time: the canvas goes quiet while a preview plays, and a clip that already plays gets its sound while its node is pointed at. It does not start while dragging, with touch, or when the system asks for reduced motion. Thumbnails come from `services/nodeGraph/thumbnailCache.ts`: a 512 px JPEG per item drawn from the item's existing element in idle time, keyed by the item's `file` in a `WeakMap`, with an LRU of 400 object URLs. The URLs are released when the node view closes or another project opens, and a failed thumbnail is drawn again the next time a node shows it. A video that has not decoded a frame shows a film glyph and its duration, as `thumbnails.ts` already reports `not_loaded`.
- Typing and dragging are drafts and do not touch history until committed.
- `graphSignature` is memoized by identity, so the per-edit signature cost does not grow with stroke data.
- The stress case in `hooks/useCanvasStressHarness.ts` has 500 items in chains of five. The numbers are under M12.

## Module list

New, under `packages/workspace/src/`:

| File | Responsibility |
| --- | --- |
| `services/nodeGraph/types.ts` | Stored graph types and `EMPTY_NODE_GRAPH`. |
| `services/nodeGraph/guards.ts` | `normalizeNodeGraph(value): NodeGraphState` for snapshot and template input. Unknown kinds and dangling wires are dropped. |
| `services/nodeGraph/recipeSignature.ts` | Stable JSON, FNV-1a group key, `graphSignature`. |
| `services/nodeGraph/deriveGraph.ts` | `deriveGraphView`. |
| `services/nodeGraph/layout.ts` | `layoutGraph`. |
| `services/nodeGraph/ports.ts` | `getNodePorts`. |
| `services/nodeGraph/connections.ts` | `canConnect`, cycle check. |
| `services/nodeGraph/graphEdits.ts` | Pure edits: add, remove, connect, disconnect, set, move, tidy, `materializeNode`, fill slot, record run. |
| `services/nodeGraph/falSettingsOptions.ts` | `FAL_OPTION_STATE_KEYS`, `readGenerationOptions`, `wrapPromptBarHandlers`. |
| `services/nodeGraph/providerInput.ts` | Options split by provider. |
| `services/nodeGraph/recipe.ts` | `completeRecipe`, `buildNodeRunInputs`. |
| `services/nodeGraph/chainPlan.ts` | `planChain`, chain signature. |
| `services/nodeGraph/runStore.ts` | Ephemeral run and chain state. |
| `services/nodeGraph/thumbnailCache.ts` | Node thumbnails. |
| `services/nodeGraph/notePins.ts` | Pin to item mapping. |
| `services/nodeGraph/aiText.ts` | AI text request. |
| `services/nodeGraph/templates.ts` | Template extraction and insertion. |
| `services/nodeGraph/nodeNames.ts` | Names that people give to nodes. |
| `services/nodeGraph/runJournal.ts` | Local marks for node runs that have not ended, with the run id, the project's file name (null when unsaved) and the start time. Marks older than 30 days are dropped. |
| `services/nodeGraph/legacyVideoAreas.ts` | Legacy types and migration. |
| `services/nodeTemplateService.ts` | Template store. |
| `services/videoModelInputProfiles.ts` | Moved capability profiles. |
| `utils/workspaceLayout.ts` | `resolveWorkspaceLayout`. |
| `hooks/useWorkspaceView.ts` | View mode, split ratio, active pane, focus. |
| `hooks/useNodeGraph.ts` | Derived view, selection, edit commits. Called once in `App.tsx`. |
| `hooks/useNodeFalSettings.ts` | Node-scoped settings instance. |
| `hooks/useNodeRunner.ts`, `hooks/useNodeChainRunner.ts` | Running. |
| `hooks/useNodeEditSession.ts` | Edit on canvas. |
| `services/nodeGraph/bypass.ts` | Which input a bypassed node passes on. |
| `hooks/useNodeViewShortcuts.ts` | Node view keys. |
| `hooks/useCanvasItemActions.ts` | One bundle of the item handlers `App.tsx` passes to `Canvas` today. |
| `hooks/useNodeTemplates.ts` | Template list and actions. |
| `hooks/useLeaveWarning.ts` | Warning before reload or close while a node runs. |
| `hooks/useRunAnnouncements.ts` | Start, finish and failure for the live region. |
| `hooks/useNodeTabbing.ts` | Tab between nodes, also off screen. |
| `components/nodes/NodeView.tsx` | `ReactFlow` shell, add menu, empty state, focus chip, live region. |
| `components/nodes/GenerateNode.tsx`, `MediaNode.tsx`, `TextNode.tsx`, `AiTextNode.tsx`, `ImageToolNode.tsx` | Node components. |
| `components/nodes/NodeShell.tsx`, `NodePort.tsx`, `NodeWire.tsx`, `NodeResultStack.tsx`, `NodeItemActions.tsx`, `NodePreview.tsx`, `NodeAddMenu.tsx`, `NodeConnectMenu.tsx`, `NodeChainDialog.tsx`, `NodeTemplatesMenu.tsx`, `NodeSettingsScratch.tsx`, `NodeNameField.tsx`, `NodeDetails.tsx` | Parts. |
| `components/app/WorkspaceSplit.tsx`, `ViewSwitcher.tsx`, `BackToNodeChip.tsx` | Layout chrome. |
| `services/canvasAgent/tools/nodeTools.ts` | `node_graph`, `edit_nodes`, `remove_nodes`, `run_node`. |

Changed: `App.tsx` (wiring only, and it shrinks in M8), `components/PromptBar.tsx` (`layout="node"`), `components/Canvas.tsx` (node button, then area removal), `components/Icons.tsx`, `hooks/useCanvasHistory.ts`, `hooks/useCanvasContent.ts`, `hooks/useKeyboardShortcuts.ts`, `hooks/useSnapshotIO.ts`, `hooks/useWorkspaceApi.ts`, `hooks/useCanvasAgentHost.ts`, `services/snapshotService.ts`, `services/canvasAgent/types.ts`, `services/canvasAgent/systemPrompt.ts`, `services/canvasAgent/tools/{toolGroups,index,chromeTools,viewTools,inspectTools,arrangeTools}.ts`, `components/chat/agentToolLabels.ts`, `test/fakeAgentHost.ts`, `style.css`, `packages/workspace/package.json`, the four locale files, and for templates `apps/desktop/{main.mjs,preload.cjs}`.

`App.tsx` rule: it gains at most one hook call per new hook and one `<WorkspaceSplit>` element. All node logic lives in the hooks above. M8 must leave it shorter than its 2,222 lines today.

## Removal list

Everything touched by video prompt areas, from a repository grep excluding `.amp`, `node_modules` and `dist`. All in M8 unless noted.

Deleted:

| File | Note |
| --- | --- |
| `hooks/useVideoPromptBars.ts` | |
| `utils/videoPromptAreaEdits.ts` | |
| `utils/videoPromptBarDefaults.ts` | |
| `utils/embeddedVideoPromptBarView.ts` | Submit-block rules are covered by `buildNodeRunInputs`. `getUnavailableVideoModelOption` moves to `services/nodeGraph/recipe.ts`. |
| `utils/embeddedFlux3.ts` | Flux 3 keyframe state comes from the node's settings instance and `hooks/useFlux3PromptState.ts`. |
| `utils/embeddedVideoRouting.ts` | Provider logic moves to `services/nodeGraph/providerInput.ts` in M3. `getEmbeddedVideoProvider` becomes `getVideoModelProvider` in `services/videoModelInputProfiles.ts`, and `services/modelCapabilities.ts:521` imports it from there. |
| `utils/videoPromptAreas.ts` | Profiles move in M3, membership moves to the legacy module in M8, geometry and sizing constants are deleted. |
| `services/canvasAgent/tools/videoAreaTools.ts` | Replaced by `nodeTools.ts`. |
| `test/App.video-prompt-area-gating.test.tsx`, `components/__tests__/Canvas.video-prompt-area.test.tsx`, `components/__tests__/Toolbar.video-prompt-area.test.tsx`, `hooks/__tests__/canvasAgentVideoAreas.test.tsx`, `utils/__tests__/embeddedFlux3.test.ts`, `utils/__tests__/embeddedVideoRouting.test.ts`, `utils/__tests__/videoPromptBarDefaults.test.ts` | Replaced by node tests. Port every model-rule assertion to `ports.test.ts`, `recipe.test.ts` or `legacyVideoAreas.test.ts` before deleting. |

Edited to remove areas and bars:

| File | Change |
| --- | --- |
| `types.ts` | Remove `Tool.VIDEO_PROMPT_AREA`, `CanvasVideoPromptArea`, `CanvasVideoPromptBar`, `VideoPromptAreaMembership`. Keep `VideoPromptAreaMediaRole` and `VideoModelCapabilityProfile` under the names `VideoInputRole` and `VideoModelInputProfile`. |
| `App.tsx` | Remove about 87 references: area and bar state, memberships, profiles, embedded submit, `agentVideoBars`, `showCreateVideoPromptBarButton`, and the fifteen area props on `<Canvas>`. |
| `components/Canvas.tsx` | Remove about 190 references: area drawing, bar rendering (the inline `PromptBar` at line 1837), drag and resize. |
| `components/canvas/hooks/useCanvasInteractions.ts` | Remove the area tool gestures, about 81 references. |
| `components/Toolbar.tsx`, `components/Icons.tsx`, `components/app/AppFooter.tsx` | Remove the tool button, its icon, `isEmbeddedPromptBarActive` and the create-bar accessory. |
| `hooks/useCanvasHistory.ts`, `hooks/useCanvasContent.ts`, `hooks/useWorkspaceApi.ts`, `hooks/useSnapshotIO.ts` | Remove the two slices and their signatures. |
| `services/snapshotService.ts` | Stop writing areas and bars. Read them as legacy input for migration. `normalizeSnapshotPromptBarFalOptions` stays for that path. |
| `services/promptBarSettingsView.ts` | Remove `buildEmbeddedPromptBarValues`, `createEmbeddedPromptBarHandlers`, `buildEmbeddedPromptBarControlsInput` and the `'embedded'` site of `deriveFirstFrameFlags`. |
| `services/modelCapabilities.ts`, `services/happyWanConfig.ts`, `utils/videoFrameRoles.ts`, `utils/generationPlacementSelection.ts`, `utils/canvasColorOptions.ts`, `utils/keyboardShortcutLabels.ts`, `hooks/useKeyboardShortcuts.ts`, `hooks/useCanvasReferenceLabels.ts`, `hooks/useGenerationPromptBarTransfer.ts` | Remove area branches, the `G` shortcut and the border colour list. `resolveEmbeddedHappyWanSettings` is renamed to take options. |
| `hooks/useCanvasAgentHost.ts`, `services/canvasAgent/types.ts`, `test/fakeAgentHost.ts` | Remove the eight video-bar host members, `VideoAreaSnapshot`, `VideoBarDescription`, `VideoBarRun`, `VideoBarSettingOutcome`, `AgentPromptArea`, and `'VIDEO_PROMPT_AREA'` from `AGENT_DRAWING_TOOLS`. |
| `services/canvasAgent/tools/{toolGroups,index,inspectTools,chromeTools,arrangeTools,editTools}.ts`, `services/canvasAgent/arrangeLayout.ts`, `services/canvasAgent/systemPrompt.ts`, `components/chat/agentToolLabels.ts` | Remove the `video_areas` group, area mentions and the membership check. |
| `packages/localization/*.json` | Remove `canvas.videoPromptArea`, `prompt.createBar` and the area tool labels (three keys per locale today). |
| Tests with `videoPromptAreas: []` or `videoPromptBars: []` in fixtures | Mechanical: replace with `nodeGraph: EMPTY_NODE_GRAPH`. About 45 files under `hooks/__tests__`, `services/__tests__`, `services/canvasAgent/__tests__`, `components/__tests__` and `utils/__tests__`. Snapshot tests that assert bar round trips (`snapshotService.klingV4`, `.recraft`, `.flux3`, `.seedance25`, `.happyWanPicker`, `useSnapshotIO.klingV3`, `useCanvasHistory.klingV3`) are rewritten to assert the migrated node. |
| `docs/canvas-agent-plan.md` | One historical mention. Left as is. |

`scripts/smoke-workspace-package.mjs`, `scripts/test-workspace-consumer.mjs` and `apps/**` have no reference to areas (grep). `WorkspaceHandle` in `workspaceTypes.ts` does not expose them, so the public surface is unchanged.

## Milestones

Run after every milestone: `npm run typecheck`, `npm run test:workspace`, `npm -w @canva-banana/runtime test`, and ESLint on changed files. Milestones that touch `apps/desktop` also run `npm run test:desktop`. Before any Playwright check run `npm run build:workspace`, because the web app serves the built package. Each milestone lists only what it adds.

**Parallel work.** M1 comes first, because M2 and M3 import its types. M2 and M3 then touch disjoint files and can run at the same time. M6 and M7 can run at the same time after M5; they share only append-only files (the four locale files, `agentToolLabels.ts`), so merge those by hand. M10 and M11 can run at the same time after M9 under the same rule, plus `toolGroups.ts` and the node type registry in `NodeView.tsx`. Everything else is in order.

- [x] **M0. Baseline and library.** Record counts for `npm run typecheck`, `npm run test:workspace`, `npm -w @canva-banana/runtime test`, `npm run test:desktop`, `npm run test:web`, `npm run smoke:workspace`, `npm run test:consumer`, and the raw and gzip size of `packages/workspace/dist/workspace.js` and `style.css`. Add `@xyflow/react` `13.1.0` (exact) to `packages/workspace` `devDependencies`. Import `@xyflow/react/base.css` from `style.css`. Add a `test/scopeCss.test.ts` case proving `.react-flow` rules land inside the `@scope` block and no selector targets `:root`, `html` or `body`. Add `components/nodes/__tests__/reactFlowSmoke.test.tsx`: render a controlled `ReactFlow` with two custom nodes and one edge inside a `.canva-banana-workspace` root in jsdom, with `onlyRenderVisibleElements`, and assert nothing is appended outside the root. *Pass:* all suites green, `smoke:workspace` and `test:consumer` pass, the size delta is recorded here, and `grep -cE "from ['\"]@xyflow" packages/workspace/dist/workspace.js` prints 0.
  - Result: Before: workspace 3,115 tests in 268 files, runtime 112, desktop 427, web 5, `smoke:workspace` and `test:consumer` pass, `workspace.js` 3,044,088 B raw and 729,377 B gzip, `style.css` 105,766 B raw and 15,820 B gzip. Change from M0, measured in an isolated copy of `252f2aa`: JS 0 (nothing imports the library yet), CSS +11,790 B raw and +1,974 B gzip. A trial export of `ReactFlow`, `Handle`, `Background` and `BaseEdge` adds about 330 kB raw and 96 kB gzip to `workspace.js`, above the 70 to 80 kB estimate. Deviation: v13 ships its CSS in `@layer xyflow`, so `style.css` declares the layer order and `scopeCss.ts` prefixes that layer.
- [x] **M1. Graph model, pure.** Add `services/nodeGraph/{types,guards,recipeSignature,deriveGraph,layout,connections,graphEdits}.ts`. `ports.ts` is stubbed to "prompt only" until M3. Tests in `services/nodeGraph/__tests__/`: derived media and generate nodes from fixture items; grouping by recipe and by `addedAt`, and files with no `addedAt`; pinned wires from every input field; deleted input and deleted result; stored node with records plus `adoptedGroupKey`; `materializeNode` rewriting references; slot filling; cycle, type and limit refusals; layout determinism (same input, same output; adding a component moves nothing else); `normalizeNodeGraph` dropping unknown kinds. *Pass:* about 60 new tests, no UI change, no file outside `services/nodeGraph/` touched.
  - Result: 113 new tests in 6 files; workspace now 3,235 tests in 276 files, of which 4 tests in 1 file belong to unrelated About dialog work in the same tree. Deviations: `recipe.ts` (`completeRecipe` only), `nodeIds.ts` and `derivedWires.ts` added; `url` left out of the group key and extras because it is a result address; group keys are computed from the snapshot-normalized recipe so they survive a reopen; upscale and layerize results derive as `imageTool` nodes; `createdAt` on nodes and `adoptedGroupKey` on `imageTool` added; `canConnect` returns reason codes, not `UiMessage`.
- [x] **M2. State and persistence.** Add `nodeGraph` to `AppState` with signature, content comparison and the empty check, as in [History, autosave and empty checks](#history-autosave-and-empty-checks). Write and read `state.nodeGraph` in `services/snapshotService.ts` (both restore paths, `buildSnapshotBinaryFromState`, `RestoredSnapshotState`) and thread it through `hooks/useSnapshotIO.ts` (lines 538, 638, 851, 971, 1148, 1721) and `hooks/useWorkspaceApi.ts`. Areas and bars are untouched. Tests: `useCanvasHistory.nodeGraph.test.tsx` (graph-only edit creates one entry, undo and redo, `replaceState` record write is not dropped), `snapshotService.nodeGraph.test.ts` (round trip, malformed graph normalized, file without the field loads as empty), `useCanvasContent` empty check with a draft node. *Pass:* a file saved by this build opens in the previous commit's build with all items (check with the previous commit's `restoreSnapshotFromFile` in a test fixture, or by hand once). All existing snapshot tests green with only fixture additions.
  - Result: 58 new tests in 6 new files plus cases in two existing ones; workspace 3,293 tests in 282 files, runtime 112. A file written by this build (PNG, generated PNG, SVG, WebM, WAV, area, bar, graph) was opened in headless Chromium by the `252f2aa` snapshot service: every item field and media hash matched, and only the graph was dropped. Deviations: autosave ran only after a generation, so `hooks/useCanvasAutosave.ts` now also saves 1 s after the last committed graph change, never for a newly opened document; an edit made from an older graph is merged onto the committed graph (`utils/nodeGraphDraftMerge.ts`) instead of replacing it, so a run record that lands while someone types is kept.
- [x] **M3. Recipes and the settings engine.** Move `getVideoPromptAreaCapabilityProfile` and its profile constants to `services/videoModelInputProfiles.ts` and re-export from `utils/videoPromptAreas.ts` so nothing else changes yet. Add `falSettingsOptions.ts`, `providerInput.ts`, `recipe.ts`, the real `ports.ts`, `hooks/useNodeFalSettings.ts` and `components/nodes/NodeSettingsScratch.tsx`. Export the setter-key type from `hooks/useFalSettings.ts` for the drift test (no behaviour change). Tests: `falSettingsOptions.test.tsx` (map keys equal setter keys at type level; hydrate then read back equals `resolveGenerationTransferOptions` for one recipe per model family); `ports.test.ts` against the real model lists, table style like `agentVideoInputMode.test.tsx`, covering every video model and variant and every image model; `recipe.test.ts` (each role lands in the right `GenerationInputs` field, provider split for FAL, Volcengine, Jimeng, TokenHub, Qianwen and Google, extras pass through, retired models blocked); `useGeneration.nodeRecipe.test.tsx`, the footer-independence test: for one model per family, run `handleGenerate(inputs)` under two different live states (footer settings, strokes on the canvas, active tool, app mode, negative prompt, camera prefix) with the mocked provider services and assert identical outbound requests; `useNodeFalSettings.test.tsx` (hydration does not write back, a user edit writes once, an outside change rehydrates). *Pass:* every model in `getPromptBarModelOptions('image')` and `('video')` has a ports row and passes the round trip. No UI change.
  - Result: 946 new tests in 6 new files plus cases in the M1 ones; workspace 4,244 tests in 288 files, runtime 112, lint still at its 28 older errors. Every model in both pickers, every variant and Volcengine channel has a ports row, an exact round trip, a check that each choice of each listed control is stored, changes the request or is blocked by a named input, and an independence run through the real `handleGenerate` under three live states. Deviations: the completion rules live in `recipeOptions.ts`, the run rules with typed reasons in `runRules.ts`, and the model lookup in `recipeModel.ts`; the Seedance normalizing effect of `useFalSettings` moved to `services/seedanceSelections.ts` so recipes share it; a recipe sends constant values for settings its model does not use; a reference on an image model needs a source. One live read cannot be closed from the inputs: `isSeedance15VideoModel` in `useGeneration.ts`, which only a retired model can set.
- [x] **M4. Views, split and read-only nodes.** Add `utils/workspaceLayout.ts`, `hooks/useWorkspaceView.ts`, `components/app/{WorkspaceSplit,ViewSwitcher}.tsx`, `hooks/useNodeGraph.ts`, `components/nodes/{NodeView,NodeShell,NodeWire,MediaNode,GenerateNode}.tsx` in collapsed, read-only form, `thumbnailCache.ts`, the node button in `components/Canvas.tsx`, focus and dimming, two-way highlighting with the passive canvas outline, the empty state, shortcut ownership in `hooks/useKeyboardShortcuts.ts`, zoom keys and badge on the active pane, side pane insets, presentation and inert rules, and the footer scoped to the canvas pane. Assistant: `view` in `inspect_canvas`, `viewMode` and `focusItemId` in `app_chrome`, `target` in `get_view` and `set_view`, host and fake, labels, one system prompt paragraph. Tests: `workspaceLayout.test.ts` (every rule in the table, at 1920, 1440, 1280, 1024 and 800 px, with zero, one and two panes); `NodeView.readonly.test.tsx` (items render as nodes, node button focuses and dims, `Esc` clears); `useKeyboardShortcuts` cases for node focus; agent tests for the new fields. *Pass, parity:* rows marked M4 in the parity tables. Playwright on the web app with a saved file of about 30 generated items: switch the three views, drag the divider, open the assistant and notes panes in each view at 1440 and 1100 px and confirm nothing is covered in split and nodes views, press the node button on an image, a video, an audio item and an SVG, record that old files show a correct graph. Ask the assistant "switch to the node view and show me what made this image".
  - Result: 128 new tests in 5 new files plus cases in existing ones; workspace 4,372 tests in 293 files, runtime 112, web 5, lint still at its 28 older errors, `smoke:workspace` and `test:consumer` pass in an isolated copy. Playwright at 1440 and 1100 px covered the three views, divider, side panes, node button on all four media types, shortcut ownership, blind test, presentation, light and dark system settings. A 300-item file (190 nodes) pans and zooms at a 16.7 ms median frame, 19.2 ms p95, 30.2 ms worst. Not yet done: the live assistant question, and the file name badge row was not seen with a named file. Deviations: loose components pack into six columns instead of one tall stack; the footer turns compact under 560 px, not 760 px, because the mini bar hides the model picker; `Cmd/Ctrl+Enter` does nothing while the node pane is active, so a hidden prompt bar cannot start a paid run; the canvas outline is dashed; far zoom shows a coloured border instead of a 30% tint; items made in the app show their kind or model, not their file name, because some file names contain model names. Also fixed: `vite.config.ts` uses `esmExternalRequirePlugin`, since React Flow's `react-compiler-runtime` called `require("react")` and the built package failed to load; `nodeGraph/types.ts` no longer pulls localization types into the published declarations.
- [x] **M5. Editable nodes and running.** `components/PromptBar.tsx` gains `layout="node"`. Finish `GenerateNode`, add `TextNode`, `NodePort`, `NodeResultStack`, `NodeItemActions`, `NodeAddMenu`, `hooks/useNodeRunner.ts`, `runStore.ts`, `hooks/useNodeViewShortcuts.ts`, `hooks/useCanvasItemActions.ts` (and pass its bundle to `Canvas` in place of the separate props, with no behaviour change), wiring with `isValidConnection` and `onConnectEnd`, model change with unused wires, materialization on edit, media slots and drop-to-upload, picked result, blind-test labels. Tests: `GenerateNode.test.tsx` (controls for three models from different families match the footer's control ids; model change parks a wire and restores it); `useNodeRunner.test.tsx` with a mocked `handleGenerate` (record written on placement, not written after a document swap, failure state, declined dialog returns to idle, one undo removes result and record); `NodeView.connect.test.tsx`; `nodeBlindTest.test.tsx` (no model label or `PROVIDER_WORDS` entry in text or accessible names). *Pass, parity:* rows marked M5. Playwright with the fake FAL queue, from an empty canvas in nodes view: add Text, Image and Video nodes, wire text to image prompt and image to video start frame, run the image node, run it again and see a stack of two, pick the first, run the video node and see it use the picked image, undo twice. Then on a node: download, duplicate, favourite, copy prompt, resize, delete item. Then switch models across FAL, a TokenHub image model, Volcengine Seedance and a Jimeng model and confirm each shows the same settings as the footer. This milestone has no assistant tool for editing nodes yet; M6 follows immediately and the two ship together.
  - Result: Workspace 4,800 tests in 303 files, runtime 112, desktop 434, web 5, lint still at its 28 older errors, `smoke:workspace` and `test:consumer` pass. Playwright with the fake FAL queue covered the scenario above at 1440 and 1100 px, a double-click run, a node deleted during its run, undo during a run, a project swapped during a run, a failed run and its retry, save and reopen, wiring, dropped files, blind test, the map open and minimized at 1440, 1100 and 800 px, and the view switcher at 612, 800, 1024 and 1100 px. With text only, all 30 picker models matched the footer: the 18 that can run sent the same request and the other 12 were blocked in both. With a picture wired in, all 16 image models matched (SeedVR2 apart from its random seed), and so did Flux 3, Grok Imagine, HappyWan, Kling v4, MiniMax H3, Seedance 2 and 2.5 on FAL. Wiring, adding or removing a node leaves every other node where it is, and new nodes keep room for a neighbour's first result. A 300-item file (190 nodes, all open) pans and zooms at a 16.6 to 16.8 ms median frame, 18.1 ms p95 and 26.4 ms worst. The assistant can fold nodes and minimize the map through `app_chrome` `set_node_view`; checked in the app with a scripted model, not a live one. Deviations: no Stop button or percentage, because the app cannot cancel a run or report progress; nodes made from canvas items cannot be deleted, only their items can; connecting the same source twice to one input is refused; a run that finishes after the project changed adds its result to the open project and says so. Not verified: the second-shot prompt, because no current picker model offers it; Google nodes; the size of a resized picture; and requests from Seedance on Volcengine, Jimeng, Wan Vision Enhancer, Sync 3 and HeyGen, whose controls and settings match but which sent nothing in the test setup. Weak points: nodes arranged while Show settings is off can overlap when it is turned on, until Tidy up; "added to canvas" notices still cover the top right of the node pane until they are closed (M7), and playing video or audio inside a node is M7.
  - Carried in from the M4 review:
    - Automatic layout must keep wires off unrelated nodes. In the 30-item project, long wires pass behind other cards, so the link is ambiguous. Order each column to reduce crossings and reserve a lane for wires that skip columns. Positions people set by hand never move.
    - In nodes view the toolbar shows only what works there (add, record, upload, undo, redo, download, delete and similar). Canvas-only tools are hidden, not greyed out. Split keeps the full toolbar while the canvas pane is active.
    - `Cmd/Ctrl+Enter` runs the selected node when the node pane is active.
  - Carried in from M3:
    - Call `flush()` from `useNodeFalSettings` and let the store update before building a run. Memoize `ids`. `controlsInput` is null for retired and Google recipes, where `selectModel` still works.
    - Wan Vision Enhancer sends `negativePrompt` with no control showing it. Add one, so a node never sends a hidden value.
    - Every `NodeRunFailure` code needs a message in all four locales.
    - `signature` covers inputs only. Combine it with the items' own signature to notice changed media.
    - Copying a result of a stored node adds the copy to the same run record in the same history entry.
    - Typing in a node must not make the assistant's `canvasBusy` true; dragging a node does.
- [x] **M6. Assistant tools for nodes.** Add `services/canvasAgent/tools/nodeTools.ts` (`node_graph`, `edit_nodes`, `remove_nodes`, `run_node` without `withUpstream`), the `nodes` group in `toolGroups.ts`, host members, fake host, labels in four locales, model notes where a node setting is not obvious, system prompt paragraph. Tests in `services/canvasAgent/__tests__/nodeTools.test.ts` with the fake host and `hooks/__tests__/canvasAgentNodes.test.tsx` against the real hook: list paging and size budget, add and connect with each refusal reason, setting by control id with `invalid_value` and allowed values, approval, deny, `inputs_changed` after approval, `remove_nodes` skipping approval for empty drafts, blind-test aliases in every result, `toolGroups.test.ts` updated. *Pass:* in the running app ask, in plain words and several times from different starting models: "make a node that turns this picture into a five second video and run it", "change that node to 1080p", "what does this node use as its start frame". Decline the approval card to keep the tries free. Repeat one request in Japanese, Chinese and Korean, because the system prompt changed.
  - Result: built. Still open: the live-model checks in *Pass*. Workspace 4,854 tests in 305 files (with M7 in progress in the same tree), runtime 112, desktop 434, lint still at its 28 older errors. A scripted model drove all four tools in Playwright with the fake FAL queue: chain listing, add, set, connect, disconnect, move, tidy, decline, approve, a prompt changed and a project opened while the card waited (no request sent in either case), a failed run, undo from the card and by tool, remove, and blind test with Auto-approve on. A one-off test switched a node to every picker model and changed every setting, with blind test on and off.
    - Edits run through `useNodeGraphEdits` and runs through `useNodeRunner`. `hooks/useNodeAgent.ts` connects them to the host, and settings go through `NodeSettingsScratch`. `useNodeRunner.run` takes the approved signature and returns `inputs_changed` when the inputs differ.
    - Fixed for people too: after an undo, `useNodeGraphEdits` kept reading the undone graph, so the next edit could bring the undone change back.
    - Changed from the plan: host members are `applyNodeEdit`, `prepareNodeRun` and `startNodeRun`, not `setNodeSetting` or a `nodeGraph` canvas edit. `edit_nodes` has no `title`, because nothing shows one. `run_node` follows the Auto-approve switch, like the other paid tools.
    - The stream proxy allowed 64 active tools, and the new tools would pass that when every group is loaded. The limit is now 80, so release the runtime package with or before the workspace package.
    - In a blind test, model variant names such as Sunburst still show as setting options, as they do in the app.
  - Carried in from the M4 live check: after `set_view_mode` with `focusItemId`, the assistant claimed only one item was highlighted when ten were, because the tool result does not name them. Return the highlighted chain (ids, names, ports), within the size budget.
  - Carried in from M5: edit through `useNodeGraphEdits` and run through `useNodeRunner`, so undo steps and double-run guards apply. Resolve flow ids with `edits.resolve`. The live check also covers `app_chrome` `set_node_view` (fold nodes, open and minimize the map), which has only met a scripted model.
  - Carried in from M3: use `NodeSettingsScratch` as `open`, then `readControls` and `apply`, then `readRecipe`, letting React commit between steps.
  - Live check on 16 December 2026, with generation keys blank and the cost card declined: DeepSeek V4.1 Flash, GLM 5.3 Flash and Hy4 Flash, in English, Japanese, Chinese and Korean. Building and running an image-to-video node, reading its start frame, tracing how a video was made, removing and undoing, a text to image to video workflow from an empty selection, folding settings, minimizing the map, and a blind test all worked. Two wording fixes came out of it: an image that should move is the start frame, and a node keeps its model unless the user agrees to change it. `run_node` now follows the Auto-approve switch, like the other paid tools.
  - Left for the M7 assistant follow-up: when `port: start` is asked for and one mode value provides it, apply that mode in the same call and report it, so the chat does not show a failed step first. Wire the M7 drawing chips and `useCanvasStrokes`. Replace the three private helpers in `GenerateNodeBody.tsx` with `services/nodeGraph/recipeSettings.ts`.
- [x] **M7. Parity, second batch.** Add `hooks/useNodeEditSession.ts`, `components/app/BackToNodeChip.tsx`, `components/nodes/NodePreview.tsx`, mention suggestions from wired references, camera settings in the node, capture of strokes, regions and context window into the recipe with their chips, timeline and frame actions, transcript and captions, Seedance draft and last-frame actions, `notePins.ts` with pin badges, "Add note" and jump to anchor, generation notifications in nodes view. Assistant: `edit_nodes` `set` accepts `useCanvasStrokes: true` to capture the current strokes and regions for a node, and `node_graph get` reports the chips. Tests: `useNodeEditSession.test.tsx` (each purpose sets the right tool and opens split view; a stroke reaches the node on pointer up as picture-space paths; the node runs during a session with the strokes so far; Done restores the canvas's own strokes; one undo removes one stroke from both views), `recipe.test.ts` cases for captured extras, `notePins.test.ts`, `NodePreview.test.tsx` (uses the item's element, creates none). *Pass, parity:* rows marked M7. Playwright: from a node in nodes view, start "Draw mask", confirm split view opens with the node still usable, draw, run the node with the fake queue without pressing Done, confirm the request carries the mask, draw more and run again; place two regions for a FLUX image node; crop; transform; edit an SVG layer; open the timeline, capture a frame and wire it as end frame; transcribe (decline the cost); pin a note to a node and jump to it from the notes pane in nodes view. Computer Use on the Electron dev app for the mask and crop flows, since they are pointer-heavy.
  - Carried in from the M5 check:
    - Changing the model can make the selected node taller, so its Run button slides under the bottom bar. When a person's own change grows the selected node, pan just enough to keep its Run button clear, unless they are dragging or panning. Respect reduced motion.
    - Nodes arranged while Show settings is off can overlap when it is turned on. Push overlapping nodes apart, keep their order, and make it one undo step or no stored change.
    - Leave out a section heading when its only row has the same name, such as Quality over Quality.
    - English labels say image, never picture. `nodes.kind.picture` and `nodes.port.pictures` keep their keys and read Image and Images.
    - Node heights come from `measureNodes`; add every new node part there. `getRoomForResult` reserves space for a first result.
  - Decided after M3: a drawing belongs to the picture it was made on. The recipe stores that item's id. If the source port now delivers a different picture, the run is blocked with a typed reason, and the node offers Use on this picture, Draw again and Clear drawing. It never replays or drops a mask silently.
  - Status on 16 December 2026: the person's side is built and checked in the browser with the fake queue at 1440, 1100 and 800 px. Open: the live-assistant and Computer Use checks on the assistant part below, and three actions checked only by unit tests because they need a real provider result: reading a saved transcript, rendering a Seedance draft, and retrying a last frame.
    - `hooks/useNodeEditSession.ts` replaces the paths, tool and handlers that `Canvas` and `Toolbar` receive. The canvas's own strokes stay in the document untouched, so every way out of a session shows them again. It does not call `handleModeChange` or `replaceCanvasSelection`, because those clear strokes and roles.
    - Drawings live in `services/nodeGraph/drawings.ts`. The owner is the item id and its size, so a crop of the same item also asks again. Typed reasons: `drawing_mismatch` and `drawing_without_source`. Every place that feeds a node uses the same functions.
    - A wire that only records history (into a media node) no longer counts as a loop, so a frame captured from a node's video can be wired back into that node.
    - Media in nodes plays the canvas item's own element. The node paints its frames on a `<canvas>` and creates no player.
    - 300 items: median frame 16.4 to 16.7 ms at every zoom, no frame over 33 ms.
  - Assistant follow-up on 16 December 2026: built and checked in the browser with a scripted model at 1440, 1100 and 800 px. Not yet tried with a live model.
    - `edit_nodes` `add` and `set` take `useCanvasStrokes`, `clear`, `moveDrawings` and `camera`, in one undo step (`services/canvasAgent/nodes/planDrawings.ts`). Only strokes that touch the source image are taken; the result says how many were left out. `node_graph` reports `drawings`, `camera`, `canUse` and `drawingMismatch` with the three choices.
    - The approval card lists strokes, bounding boxes and camera. A stroke drawn while the card waits gives `inputs_changed` and spends nothing.
    - `app_chrome` `start_node_edit` and `finish_node_edit` use the same session functions as the buttons.
    - When `add`, `connect` or `set` names port start or end, the one mode that has it is applied in the same call and listed in `applied`. It refuses when several modes have it, an input would be lost, or the caller chose the mode (`services/canvasAgent/nodes/portMode.ts`).
    - The node view keeps its place across view changes. An open session frames its own node again. The collapsed queue is a small button above the map, or above the corner buttons while the map is off.
    - A session hides the chat, because it covers the canvas, and with no room for two panes also the notes. It brings them back at the end.
  - Live check on 16 December 2026, generation keys blank: opening the mask tool from chat, drawing, finishing, running (declined), camera on and off, clearing the mask, undo, animating an image, adding an end frame by file name, changing the duration, and explaining a blocked node. It led to two changes: `list_items` returns `name` and takes `nameContains`, and new work in the node view becomes a new node.
- [x] **M8. Migration and removal of video prompt areas.** Add `legacyVideoAreas.ts` and call it from both restore paths, with the toast. Then carry out the [removal list](#removal-list). Tests: `legacyVideoAreas.test.ts` with fixtures for a Seedance 2 legacy bar with top-level fields, Kling 3 multi-prompt, Flux 3 keyframes, Kling O3 with elements, an area with ignored members, a bar with no area and an area with no bar; each asserts the migrated node's `buildNodeRunInputs` equals what `buildEmbeddedVideoRunInputs` returned for the same fixture (capture those expected values in the fixture before deleting the old function). *Pass:* `grep -rniE "videoPromptArea|VideoPromptBar|VIDEO_PROMPT_AREA|embeddedVideo|embeddedFlux3|video_areas" packages apps --exclude-dir=node_modules --exclude-dir=dist` prints only `services/nodeGraph/legacyVideoAreas.ts`, its test, and the legacy-read lines in `services/snapshotService.ts`. `App.tsx` is under 2,222 lines. Open a real older file with areas (ask the user for one, or build one from the previous commit) and confirm every area is a node that runs the same request. Ask the assistant to "make a video from these two pictures with a prompt area"; it should use nodes and say areas are gone.
  - Result: built. Workspace 5,214 tests in 316 files, runtime 112, desktop 434, web 5, lint at the same 28 older errors, `smoke:workspace` and `test:consumer` pass in an isolated copy. `App.tsx` is 2,220 lines. Still open: the live-model question in *Pass*, and opening an old file in Electron.
  - Requests: 216 fixtures captured from `252f2aa` before the removal (`legacyVideoAreas.fixture.json`). In the browser, 13 areas saved by the old build were run in both builds, and all 13 requests were the same.
  - The grep also prints the snapshot, open-and-save and stored-chat tests, whose names contain `legacyVideoAreas`.
  - Deviations. Each bar of an area becomes its own node. An area with more files than its model takes can now run, with the extra files shown as unused; the old build refused. A FAL Seedance 2.5 bar with no saved settings uses the values the old bar showed, not the live footer. `getUnavailableVideoModelOption` moved to `recipeModel.ts`. The `inline` layout of `PromptBar` went with the bars.
  - Added for parity: node titles show a migrated area's name, and the assistant reads it as `title`; a retired Kling 3 node still shows its second shot; changing the prompt of a HappyWan node that was extending a video turns it back to a normal run.
  - Small loss: nodes, like the footer, do not suggest `@` mentions for frame-only modes, Grok and lip sync. Old bars did. Text already in a prompt is sent unchanged.
- [x] **M9. Image tools and chains.** Add `ImageToolNode.tsx`, the three tools (upscale and layerize through `handleGenerate`; remove background through the operation behind `handleBackgroundRemoval`, refactored to take an item id and a placement of `replace` or `add`. The toolbar, item action and assistant keep `replace`, as today. The tool node uses `add`, so the source picture stays and every result is kept), `chainPlan.ts`, `hooks/useNodeChainRunner.ts`, `NodeChainDialog.tsx`, stale markers, "Run with upstream". Assistant: `run_node` `withUpstream`, `edit_nodes add` with the tool as `kind`. Tests: `chainPlan.test.ts` (stale detection, pinned wires excluded, order, signature with unresolved inputs), `useNodeChainRunner.test.tsx` (sequential waiting, the second step sees the item the first step placed, failure stops and marks skipped, cancel, document swap aborts, resume skips finished steps, mismatch after approval), agent tests for the chain approval card and fingerprint. *Pass:* Playwright with the fake queue: text, image, upscale, video in a line; "Run with upstream" on the video shows one dialog with three paid steps and runs them in order; make the second step fail and confirm the third is skipped and a second run resumes; reload mid-run and confirm nodes are idle and finished results are attached. Ask the assistant to "run this whole workflow" and check the card lists every step.
  - Added on 16 December 2026 after the M8 check:
    - **Run all** in the bottom bar covers every generation and tool node that has no result or is out of date, with its upstream steps, in one dialog. Nodes shown only for canvas items never count. The dialog lists every paid step, and each can be unticked, which also unticks the steps that need it. Blocked nodes are listed with their reason and do not run. Nothing starts until the person confirms the final list.
    - **Layout.** A migrated project stacks all 14 of its video nodes in one very tall column. When nodes at the same depth would make a column taller than about three screens, automatic layout and Tidy up wrap them into side-by-side columns, keep related nodes together and keep wires off other nodes. Positions people set never move.
    - A captured frame wired back into the node its video came from is not a loop for wiring, so the chain planner needs its own guard and must never run in circles.
  - Result: built. Workspace 5,329 tests in 322 files, runtime 112, desktop 434, web 5, lint at the same 28 older errors. `App.tsx` is 2,220 lines. Still open: the live assistant, and Electron (moves to M13).
  - Checked in the browser at 1440, 1100 and 800 px with a fake queue: the *Pass* scenario, unticked steps, blocked nodes, double clicks and held Enter, reload during a run, a saved file opened again during a run, the old file (its nodes now spread over columns), and 300 items (median frame 16.7 ms, none over 33 ms while moving or zooming). The assistant part used a scripted model.
  - Live assistant, 16 December 2026, DeepSeek V4.1 Flash and GLM 5.3 Flash, keys blank and every card declined: built text to image to upscale to video, ran it, ran a group, ran all but the video, grouped, ungrouped, added both other tools. Fixed on the way: image tools are now values of `kind` in `edit_nodes`, because GLM kept dropping a separate `tool` field; the missing kind error shows an example; a declined chain still reports the blocked nodes.
  - All three tools are paid services. The app knows no price for them, so the dialog and the card say that every step is paid and show no amount.
  - Deviations:
    - There is no `ImageToolNode.tsx`. Tool nodes use `GenerateNode.tsx`, so header, results and Run stay the same for both.
    - The button is called "Run with inputs". When only the node itself would run, it starts at once like Run; otherwise it opens the dialog. Run all and Run group always open it.
    - The check before each step covers every step still to come, so a change to a later step also stops the chain. Changing the picked result, or undoing it, stops the chain too.
    - For the assistant, one `run_node` call covers a node, its inputs, a group or everything. No new tool was added.
    - Transparent cover for 0.6 seconds after the dialog opens and closes, so the second press of a double click reaches nothing behind it (`utils/repeatClicks.ts`).
  - A node that is still running stays marked as running when the project is closed and opened again in the same window, so it cannot be started twice.
  - Limits: a page reload forgets the step in progress. Finished steps are in the saved file, but that one step is sent again if the person runs the workflow again. A long wired chain makes one wide row; at the smallest zoom, the widest part of the 300-item file does not quite fit.
- [x] **M9a. Groups.** Added after the approved design. A person selects nodes and groups them, names the group, picks one of the type colours, moves it with everything inside, ungroups it and runs it. `NodeGraphState` gains optional `groups` (`id`, `title`, `color`, `nodeIds`); the guards drop unknown nodes and empty groups, and old files open unchanged. The frame follows its nodes. Deleting a group keeps its nodes. Run group uses the chain runner with the same single confirmation, and only runs nodes inside the group. Groups are undoable, autosaved, kept by tidy and saved with My workflows. The assistant can create, rename, recolour, ungroup and run a group, with approval for running. Tests cover the guards, membership after deletes, moves as one history entry, and that a run never leaves the group.
  - Result: built with M9, same checks. Code: `services/nodeGraph/groups.ts`, `components/nodes/NodeGroups.tsx`, `services/canvasAgent/nodes/groupEdits.ts`. Cmd/Ctrl+G groups the selected nodes. A node belongs to one group at most.
  - The group's Run and menu buttons are hidden when the view is zoomed far out.
  - Groups are kept in My workflows since M11. A group is saved only when all its nodes are saved.
- [x] **M10. AI text node.** Add `aiText.ts`, `AiTextNode.tsx`, the chain step, and assistant support (`edit_nodes add kind: 'aiText'`, `set instruction`, `run_node`). Verify or relax the no-tools check in `packages/runtime/node/canvas-agent-stream.mjs` with a node test. Tests: `aiText.test.ts` with a fake stream (text only, with pictures, 503, abort, output cap), `AiTextNode.test.tsx` (drafts, pick, edit in place, stale). *Pass:* on the desktop app with the real backend, wire a picture and the instruction "describe this as a video prompt" and confirm text arrives and feeds a video node. On the web app without a key the node shows the setup message. No key appears in any workspace request body or log.
  - Result: built, 16 December 2026. The node is called "Write with AI" everywhere. Workspace 5,507 tests in 330 files, desktop 443, runtime 114, lint unchanged at 28 errors. Browser at 1440, 1100 and 800 px with a scripted stream: image and instruction to text to a video run, drafts, edit, stale mark, stop, no key, offline, a failed step in a chain and resuming it.
  - The proxy already accepted a context with no tools, so no check was relaxed. Its error replies now carry a `code` (`missing_key`, `models_unavailable`, `unknown_model`).
  - Stopping keeps nothing. Deleting a node while it writes lets the stream finish, so Undo brings the node back with its text.
  - Not yet checked: a real writing model, the "Manage Keys" link in the Electron app.
- [x] **M11. Templates.** Add `templates.ts`, `services/nodeTemplateService.ts`, `hooks/useNodeTemplates.ts`, `NodeTemplatesMenu.tsx`, `apps/desktop/node-template-store.mjs` with its test, the bridge in `preload.cjs` and handlers in `main.mjs`, export and import, and the assistant actions. Tests: `templates.test.ts` (media becomes slots, outside wires become slots, results and strokes dropped, new ids on insert), `nodeTemplateService.test.ts` (both backends, limits, malformed input), desktop store test. *Pass:* save a three-node group, open a new empty project, insert it, fill the slot and run. Repeat on the desktop app after a restart. In a blind test the template list shows no model name.
  - Result: built, 16 December 2026, same checks as M10. Browser: save a group, reload, insert into an empty project twice, undo, fill the slot, run all, rename, export, delete, import, and a broken file. Desktop store tested with temporary folders only; the restart check on the Electron app moves to M13.
  - The assistant uses one tool, `workflows` (`list`, `insert`, `save`, `rename`, `delete`, `export`), instead of template actions on `edit_nodes` and `remove_nodes`. Importing a file stays with the person.
  - Camera settings are kept, because they do not belong to one picture. Strokes, regions and masks are dropped.
  - A text wire from outside the saved nodes becomes a Text node with that text, not an empty slot.
  - A file with any unreadable part is refused whole. A stored entry this version cannot read is hidden but kept, and a damaged store file is reported and never overwritten.
  - An empty slot that came with a workflow knows its type, so it shows its port and wires, and can be wired before it is filled.
  - The bottom bar shows labels from 1080 px instead of 900 px, because it has one more button.
  - Live assistant, 16 December 2026, DeepSeek V4.1 Flash and GLM 5.3 Flash: built a writing node into a video node, edited its instruction, asked to run both; saved, listed, inserted, renamed and asked to delete a workflow. Fixed on the way: DeepSeek sometimes wraps ids and names in extra quotes, so `tools/unwrapQuotedArguments.ts` removes them for every tool, except in free text.
  - Fixed: an animated move in a pane with no size made React Flow's viewport `NaN`, and its map then re-rendered without end. `showViewport` does not animate such a pane, and the tests no longer need reduced motion.

- [x] **M12. Accessibility, performance and polish.** Keyboard connect menu, live region, `ariaLabelConfig`, focus order, reduced motion, zoom levels of detail, metadata overlay toggle in the node view, the 500-item stress case, and a final pass on spacing against the tokens. Tests: `NodeView.keyboard.test.tsx` (build a three-node graph and run it with the keyboard only), `NodeView.lod.test.tsx` (no settings instance and no media element below full detail), `nodeBlindTest.test.tsx` extended to the add menu, chain dialog, templates and accessible names. *Pass:* VoiceOver reads a node's name, ports and state. The stress numbers are recorded here and meet the budget. Canvas frame times with the node view closed match M0.
  - Added on 16 December 2026: people and the assistant can name any node (double click the header title, or `title` in `edit_nodes` `add` and `set`). Both live models tried to name nodes unprompted, and the name is ignored today.
  - Results, 16 December 2026: built. Workspace 5,550 tests in 336 files, desktop 450 in 55, runtime 114, lint unchanged at 28 errors, types clean, `smoke:workspace` and `test:consumer` pass in an isolated copy.
  - Names: header double click, menu and `F2`; `title` for the assistant. Kept in projects, workflows, undo and copies, and shown as typed in the chain dialog, approvals, accessible names and a blind test. A node message shown before a blind test starts is dropped when it starts.
  - A run that is cut off: FAL requests are not stored, so a job cannot safely be picked up again. The app warns before reload, close or quit while a node runs (a native dialog on desktop), keeps a mark in `localStorage`, and after reopening says on the node, in the chain dialog, in approvals and to the assistant (`lastRunInterrupted`) that the run was cut off and may still have been charged. The mark shows in the project whose file name it holds, or in any project when that project was never saved; saving a project under another name does not move its marks. A button beside the note, or the assistant's `edit_nodes` action `dismiss_cut_off`, removes it. On desktop a failed run asks the main process whether the app is leaving before it clears its mark, because the services stop before the page goes away. Jimeng Canvas jobs keep their own "Resume here". Footer generations are not covered. With the project open in two tabs, the note can show while the other tab still runs.
  - Performance, stress build, headless Chromium, 1440 × 900, 500 items. Node view panning from 1 to 103 percent: median 16.5 to 16.8 ms, p95 18.4 to 23.3 ms, worst 33 ms. Zooming: median 16.6 ms, p95 19.6 ms, worst 34.5 ms, two frames over 33 ms. Opening has one 124 ms task. At 100 percent 4 nodes are mounted and there is no `<video>` or `<audio>`. After closing there are no flow nodes, animation frames or DOM changes.
  - Canvas with the node view closed, against `252f2aa` in the same run: median 16.6 to 16.7 ms in both, p95 18.2 to 18.6 against 18.2 to 18.4 ms. The first pan after loading has one frame of about 50 ms that the base does not have (20.6 to 23.3 ms); about 13 ms of it is script and the cause was not found.
  - Bundle: `workspace.js` 981,553 bytes gzipped, from 729,377 at M0; `style.css` 21,827, from 15,820.
  - Fixed: a group's menu works at every zoom; the mismatched drawing notice stays above the bottom bar when the assistant causes it; fitted nodes stay below the "Showing" chip; the bottom bar no longer covers the view buttons and shows labels from 1200 px; the focus no longer falls to the page after `Esc`, `Space` or opening a menu by keyboard.
  - Deviations: wires are not Tab stops; the metadata overlay is drawn over results instead of expanding nodes; `Enter` still opens a node, so only `F2` names it.
  - Not checked: VoiceOver (names, roles and the live region were read from the browser's accessibility tree), the desktop dialog in Electron (unit tests only), CSV batch results, validation errors under controls, and runs on providers other than FAL.
  - Known: an error banner that was already open keeps its model name when a blind test is switched on, as before. Variant names such as Sunburst, which are values of a setting, still show in a blind test, in nodes and in the prompt bar alike, as before.
- [ ] **M13. Acceptance.** Run `npm run lint` and every suite. With Computer Use on this checkout's Electron app (`/Users/jquintanilla/Developer/canva_banana/node_modules/electron/dist/Electron.app`): open an old file with areas; press the node button on an image, a video, an audio item and an SVG; build a workflow from an empty canvas; run a chain after one confirmation; edit a mask from a node; use the assistant and notes panes in all three views at two window sizes; save, quit, reopen and confirm the graph. Walk every phase 1 row of the parity tables and tick it here. Then Fable reviews: correctness of derivation and migration, approval fingerprints, blind test, `App.tsx` size, and that no handler has a second version. *Pass:* every row observed, findings fixed and listed here.
  - Result: 16 December 2026. Workspace 5,680 tests, desktop 463, runtime 114, lint at the same 28 older errors. `App.tsx` is 2,221 lines.
  - Electron, driven by Playwright on an isolated copy and an empty profile instead of Computer Use: old file with 14 areas opened as nodes; the node button on an image, a video, an audio item and an SVG; a mask drawn from a node; a two-step chain after one confirmation; a workflow saved and found after a restart; save, quit and reopen. After the review fixes: the question before opening another project during a run (asked once, both answers), a quit during a run and the cut-off note afterwards, dismissing it, a damaged workflow file set aside, and favorites on results.
  - Fable review: one must-fix (`Enter` in the node view acted on the canvas) and twelve should-fix findings, all fixed, with most minor ones.
  - Found while checking the fixes: the assistant could not fold one node reliably, because `set_node_view` mixed one node with all nodes and one model repeated a refused call until its tool limit. Folding is now `edit_nodes` `fold` and `unfold`, for one node or for all, and `set_node_view` refuses `nodeId`. The bounding boxes button named FLUX 3.1 in a blind test, as it did before this branch; it no longer does.
  - Paid test, approved by the user, 16 December 2026, in the Electron app on an isolated copy and an empty profile: DeepSeek V4.1 Flash wrote a style text, NanoBanana 3 made a 1K image from it and a typed prompt, and a second NanoBanana 3 node edited that image. One request each, no retries. The saved project reopened with the same nodes, wires and results.
  - Paid video test, approved by the user, 16 December 2026, same setup: a HappyWan node (FAL) turned the edited image into a 5 s 720p clip with sound in 223 s. One request, no retries. It landed in the node and on the canvas, and the saved project reopened with it.
  - Not checked: "Run all" with real services, providers other than FAL, VoiceOver, the look of the native About window, and Windows.
  - Known: cut-off notes do not follow a project saved under another name. In the web app a damaged workflow list is reported, not set aside.
- [x] **Auto download node.** 16 December 2026. Checked in the Electron app on an isolated copy with a fake FAL queue and a real folder (images, SVG, video, audio, numbered names, missing folder, reopening), in Chromium with a folder, a lapsed permission and the downloads fallback, and by asking the assistant on two models. The assistant check found that it pinned generated items, so later results would not have been saved; fixed. Not checked: a paid run, Windows, Safari and Firefox themselves.
- [x] **Parallel branches.** 16 December 2026. `run_node` also takes `nodeIds`, so the assistant runs chosen nodes with one approval. Checked in the Electron app on an isolated copy with a fake FAL queue (two branches, one failing, resume, Stop), by asking the assistant on two models with every card declined, and with one paid run through FAL: two Seedream 5.5 images and two HappyWan clips, where the second branch's video started while the first branch was still making its image. Not checked: paid runs with other providers.
- [x] **Hover-to-play.** 16 December 2026. Checked in the Electron app on a copy of a project with two real clips (start, loop, leave, Keep playing with sound, pause, slider, result strip, reduced motion, split view) and by asking the assistant on two models. Not checked: Safari, Firefox, Windows.
- [x] **Notes on any node.** 16 December 2026. Checked in the Electron app with a fake provider (add, open, run, pin on the result, go to the node from the canvas, delete, undo, save, reopen) and by asking the assistant on two models. Not checked: Safari, Firefox, Windows.
- [x] **A saved position for each project.** 16 December 2026. `services/nodeGraph/nodeViewPlace.ts`. Checked in the Electron app (move, zoom, save, open another project and come back, restart, smaller window) and by asking the assistant on two models. Known: a move after the last save is lost on closing. Not checked: Safari, Firefox, Windows.
- [x] **Phase 2 review.** 16 December 2026. Two Fable reviews, one for prompts, Auto download and parallel branches and one for hover-to-play, notes and the saved position. No must-fix finding, one should-fix and eight minor ones. Fixed:
  - The node button of a note no longer leaves the canvas while a crop or transform is open.
  - A hover preview stops when its node is dragged.
  - Keep playing starts the clip in the same click, which Safari needs. Not checked in Safari.
  - Node headers read their notes from a context of their own, so a change of items does not draw them again.
  - Notes on one item, or on an empty node that a file fills, get places of their own.
  - A copy of a result made on the canvas is not saved by Auto download. A copy that is wired in itself still is.
  - After a folder is chosen the assistant says whether files are being saved or only new results will be.
  - `run_node` refuses a list with a node that does not run, instead of calling it up to date.
  - People can run chosen nodes too: with two or more nodes selected, Run all becomes Run selected, and Cmd+Enter does the same. It lists the steps first.
- [x] **Image input and bypass review.** 17 December 2026. Two Fable reviews, one for image input with `5899d36` and `9d2afdd`, one for bypass. No must-fix finding, four should-fix and some minor ones. Fixed: Auto download saved old results when a bypass was turned on again or turned off after reopening; a file dropped on a node moved other nodes while settings were hidden; the assistant was not told which wire a connection with several sources replaced; an upload that finished after another project was opened landed in that project.
  - *Left as they are:* connecting a wire while settings are hidden can still move nodes that were never placed. New nodes are brought into view without regard to an open assistant or notes pane, which can cover them.

## Risks and open points

| Risk or question | Recommendation |
| --- | --- |
| A node-scoped `useFalSettings` instance could behave differently from the footer through effects that assume one instance. | None were found: the hook takes only `apiProvider` and reads no storage. M3's round-trip and footer-independence tests cover every model family. If one family fails, fix the hook, not the node. |
| Stored option sets are large (about 130 keys) per edited node. | Accept. A few kilobytes per stored node, and derived nodes store nothing. Revisit only if a manifest passes a megabyte of graph. |
| An older app drops the graph when it saves a newer file. | Decided (decision 18). Put it in the release note. No extra notice in the new app. |
| Derived grouping merges unrelated items that share an identical recipe. | Intended: identical recipe means a re-run. Different seeds are not in the recipe today. |
| Results recovered after a restart (Jimeng Canvas) do not attach to their stored node. | Accept for phase 1. They appear as a derived node beside it. |
| `handleGenerate` run concurrently by a chain and by the footer. | The footer stays usable, as two footer submissions are today. If M9 testing shows interference through `isLoading`, disable the footer submit while a chain step is in flight. |
| The footer inside the canvas pane in split view. `PromptBar` positions itself with `absolute bottom-0 left-1/2` and clamps to the workspace width (`components/PromptBar.tsx:854`, `getWorkspaceSize`). | M4 gives it a containing pane and a width source. If that proves invasive, fall back to `sizeMode="mini"` centred on the pane with the pane's width passed as `maxInlineWidthPx`. |
| An edit session that ends abnormally (document swapped, app closed) could lose the canvas strokes it set aside. | The set-aside strokes stay in history and the session restores them on every exit path. M7 tests document swap, undo during a session, and autosave during a session. |
| Area border colours and rectangles are not migrated. | Stated in the migration table. These two cosmetic fields have no meaning in a graph. Told to the user. |
| `getModelUiCapabilities` fields for image-model source support were not verified field by field. | M3 lists the fields used and adds table tests against the real image model list. |
| The stream proxy may refuse a context with no tools. | M10 checks first and relaxes the check with a test if needed. |
| React Flow v13 behaviour was confirmed from the published bundle and current docs, not from v13 release notes. | M0's jsdom smoke test and M4's Playwright run are the proof. Pin the exact version. |
| xyflow shows a small attribution link by default. | The MIT licence does not require the on-screen link; it requires the licence notice to ship with the app. The maintainers ask projects that hide the link to subscribe to React Flow Pro. The user prefers a credit in About. That now exists in the native Mac and Windows About window and in the web app's About dialog, all reading `appInfo` from `packages/localization/index.mjs`. The user decided on 16 December 2026 to hide the link (`proOptions.hideAttribution` in `NodeView.tsx`) and keep the credit with its address in About: a link in the web app, text in the native windows. The built app does not yet include the React Flow licence text. The maintainers' request for a Pro subscription is the user's to settle. |
| Desktop `localStorage` durability for the view preference. | Low stakes. Other preferences (`useTrackpadMode`, `useSoundCaptions`) already use it. |
| Bundle growth of about 70 to 80 kB gzip in a library that hosts embed. | M0 records the real number. The single-file ES build stays, so no code splitting. |
| `App.tsx` is at 2,222 lines. | Each milestone adds wiring only. M8 removes more than the plan adds. Fable checks the count at review. |
