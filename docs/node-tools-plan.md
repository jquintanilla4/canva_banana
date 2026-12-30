# Tool nodes

Every small tool under an item on the canvas becomes a node that can be wired between other nodes: Crop, Resize, Rotate and flip, Capture frame, Trim, Audio from video and Transcribe. The in-place item actions stay.

## Resume here

- **Branch.** `feat/nodes`, clean at `560ca70`. Run `git status --short --branch` first.
- **Roles.** Fable plans and reviews. Opus implements.
- **Rules.** [AGENTS.md](../AGENTS.md) in full, and the house rules, search hygiene and path rule of [node-view-plan.md](node-view-plan.md#resume-here). No code comments. Paths without `apps/`, `packages/` or `docs/` are under `packages/workspace/src/`.
- **Checks after every milestone**, safe while the owner's dev server runs: `npx tsc -p packages/workspace/tsconfig.json --noEmit`, `npm run test:workspace`, ESLint on changed files (28 older errors exist; add none). Never `npm run build` or `npm run typecheck` in this checkout. Run the app only from a temporary copy, as AGENTS.md describes.
- **Checkpoint.** One commit per milestone (`nodes: Tx <title>`), with one result line under the milestone: hash, test counts, deviations. T4 and T5 are released together, because T4 has no assistant part.
- **Read first.** `autoDownload`, `aiText` and `removeBackground` in every file they appear in. The type check finds only some of the places.

## User decisions (not reopened)

1. Free tool nodes run on Run: on the node, on a node after it (out of date free steps before it run first), or Run all. Never by themselves.
2. Running a free tool node again replaces its result: one canvas item per tool node. One undo brings the old one back. Generation nodes keep stacking.
3. Flip is a setting of the Rotate node. Trim takes audio as well as video. There is an Audio from video node.
4. The item "..." menu keeps its in-place actions and gains an "Add as node" group.

## What the code says today

These change the brief, so read them before the design.

| Finding | Where | Effect |
| --- | --- | --- |
| Trim never makes a canvas item. It only downloads a file. | `components/canvas/VideoTimeline.tsx:209`, `hooks/useCanvasAgentHost.ts:445` | The Trim node is the first trim that places an item. |
| There is no audio trim and no audio extraction. The export refuses a file without video, and reads only video containers. | `services/videoTrimExport.ts:51`, `:63` | Both are new. T2 extends that file. |
| Transform on the canvas changes layout only (x, y, size, angle), never pixels. | `hooks/useCanvasMediaActions.ts` `handleStartTransform` | Rotate and flip needs a new pixel operation. |
| Run on a node never runs anything before it. With an input that has no result yet, Run is disabled. | `hooks/useNodeRunner.ts:276`, `components/nodes/GenerateNodeBody.tsx:189` | Decision 1 changes Run for every node. See [Free steps](#free-steps-run-run-all-and-the-assistant). |
| A captured frame copies the video's `generation` and `prompt`. | `services/videoFrame.ts:88-90` | A node result must not carry them. |
| `hasAudio` on an imported video is a guess made before decoding, and is often false. | `hooks/useCanvasMediaActions.ts:188-195` | Never block Audio from video or Transcribe on it. |
| A transcript lives on the item, and a second request for the same item is free. | `hooks/useItemTranscription.ts:40` | The Transcribe node stores no text. |

## Decisions

| # | Topic | Decision | Reason |
| --- | --- | --- | --- |
| 1 | Saved shape | Two new kinds. `mediaTool` holds the six free tools as a union of settings. `transcribe` is its own kind. `imageTool` is unchanged. | `imageTool` means a paid image step with an optional model recipe, and 52 places assume that. The free tools have typed settings, no model, and three output types. Transcribe gives text and stores no result, like nothing in `imageTool`. |
| 2 | Output type | A property of the tool, except Trim, which gives what it is given. Trim with no wire gives video. | One Trim node (decision 3). The type is worked out when the view is derived, so nothing stored can drift from the wires. |
| 3 | Ports | Crop, Resize, Rotate: `source` (image). Capture frame, Audio from video: `sourceVideo`. Trim, Transcribe: new port `media` (video or audio). All required, one wire. | Existing ids keep existing labels and input code. No existing port takes "video or audio". |
| 4 | Turned inputs | Tools read the stored file, not the canvas layout. The angle and drawn size of the input are ignored. The node says so when the input is turned. | Same as the canvas crop (`cropCanvasImage` crops unturned) and as Write with AI. The crop box in the node then matches the thumbnail exactly. The Rotate node is the way to turn pixels. |
| 5 | SVG and GIF | A tool node always adds a new item and never touches its input, so the raster-copy question (`confirmRasterCopies`) is never asked. SVG stays SVG in Crop, Resize and Rotate. GIF gives a PNG of the first frame, and the node says so. | The canvas keeps the original for the same reason. Vector output is already what `wrapSvgCrop` and the SVG export do. |
| 6 | Output format | Images keep the input's type, as resize does today. Rotate by an angle that is not a multiple of 90 gives PNG, for the clear corners. Frames are PNG. Trimmed video is what `exportTrimmedVideo` gives (MP4, or WebM with alpha). Audio output is WAV. | WAV needs no encoder, so it cannot fail for a missing codec. No new choice for the person to make. |
| 7 | Size limit | Each side of an image result is 1 to 8192 px (`MAX_PIXEL_SIZE`, moved from `tools/editTools.ts:121` to `services/imageOperations.ts`). A larger result blocks the node with the reason. No limit on video or audio length. | One limit for the assistant's `resize_pixels` and the node. Large media stays supported. |
| 8 | Replace on rerun | The result item keeps its id and gets the new file, a new `metadata.revision`, its old centre, angle, layer, favourite and `addedAt`. One history entry holds the item and the run record. | Same shape as an in-place edit, which every part of the app already understands through `revision`. |
| 9 | Hand-edited result | If the result was edited in place since the node made it, the run does not replace it. The edited item stays where it is as a plain media node, and the new result is added beside the source. A notice says so. | Undo would cover a replacement, but only for 30 steps and only if the person notices. This loses nothing and asks nothing. |
| 10 | Result metadata | `{ source: 'derived', revision }`, plus `videoFrame` for Capture frame. Never `generation`, `prompt`, `modelLabel` or `transcript`. | Without a run record (older app, deleted node) the item is a plain media node, and a frame keeps its wire to its video. It can never join a generation's stack. |
| 11 | Placement | First result: beside the source with `placeFrameBeside`, drawn at the source's scale. Later results: in place. | Same place as captured frames and background copies. |
| 12 | Plain Run | Run first runs every out of date free step before the node that is reached through free steps only, then the node, with no question. Paid steps before it are never started by Run. | Decision 1. One paid step without a question is what Run already is. |
| 13 | Confirmation | Only free steps: no dialog and no approval card. Mixed: one list, free steps marked Free. The fingerprint covers every step. | AGENTS.md: ask only when there is something to pay or lose. |
| 14 | Size of a result that does not exist yet | A free image step's pending item gets its real size, worked out from its input. Paid steps keep 1024. Trim's pending item gets its real media type. | The size is a pure function that the node shows anyway, and model checks read it. |
| 15 | Transcribe | Output is the input item's `metadata.transcript.text`. With a transcript the node is up to date and cannot run. Without one, Run is a paid step. Language is a node setting used only when it runs. | Same rule as the canvas button, one copy of the text, and the text survives without the graph. |
| 16 | Add as node on the canvas | No new canvas button. "Open in nodes" leads to the item's node, whose menu has "Add as node". The assistant does it in every view. | The canvas row already has up to fourteen buttons. |
| 17 | Local steps at once | One local step at a time in a chain (`RunLane` `local`). | Encoding is heavy, and one large operation must stay fully supported. |
| 18 | Older app, newer file | The build at `560ca70` drops both kinds, their wires and their records without an error (`guards.ts:177`). The result items stay and show as media nodes. Saving there loses the tool nodes. | Cannot be changed in old builds. Same as decision 18 of the node view. Put it in the release note. |

## Data model

`services/nodeGraph/types.ts`:

```ts
export type NodeInputPortId = /* existing ids */ | 'media';

export type CropAspect = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '3:2' | '2:3' | '16:9' | '9:16';
export type CropRect = { x: number; y: number; width: number; height: number };

export type MediaToolSettings =
  | { tool: 'crop'; rect: CropRect; aspect: CropAspect }
  | { tool: 'resize'; mode: 'exact' | 'percent' | 'longestSide'; width: number; height: number; keepRatio: boolean; percent: number; longestSide: number }
  | { tool: 'rotate'; degrees: number; flipHorizontal: boolean; flipVertical: boolean }
  | { tool: 'captureFrame'; at: 'first' | 'last' | 'time'; seconds: number }
  | { tool: 'trim'; start: number; end: number | null }
  | { tool: 'extractAudio' };

export type MediaToolKind = MediaToolSettings['tool'];

export type MediaToolNode = GraphNodeBase & {
  kind: 'mediaTool';
  settings: MediaToolSettings;
  pickedItemId?: string;
  recipe?: undefined;
  adoptedGroupKey?: undefined;
};
export type TranscribeNode = GraphNodeBase & { kind: 'transcribe'; language?: string };

export type ProducingNode = GenerateNode | ImageToolNode | MediaToolNode;
export type GraphNode = MediaSlotNode | TextNode | AiTextNode | AutoDownloadNode | TranscribeNode | ProducingNode;

export type NodeRunRecord = { runId: string; itemIds: string[]; signature: string; at: number; resultRevision?: string };
```

- `CropRect` is in fractions of the input, 0 to 1. `degrees` is clockwise, -180 to 180. `seconds`, `start` and `end` are seconds; `end: null` means to the end.
- `recipe?: undefined` is the idiom `NodeRunWork` already uses. It lets the many `node.recipe` reads on `ProducingNode` compile and be false.
- `isProducingNode` returns true for `mediaTool`. `transcribe` is runnable but not producing.
- A `mediaTool` node has at most one record in `runs[id]`, with one item id.

Defaults, in new `services/nodeGraph/mediaTools.ts` (`MEDIA_TOOLS`, `createToolSettings(tool)`): crop `{ rect: 0, 0, 1, 1; aspect: 'free' }`; resize `{ mode: 'percent', percent: 50, width: 1024, height: 1024, keepRatio: true, longestSide: 1024 }`; rotate `{ degrees: 90, both flips false }`; captureFrame `{ at: 'first', seconds: 0 }`; trim `{ start: 0, end: null }`.

### Guards (`services/nodeGraph/guards.ts`)

- `INPUT_PORTS` gains `media`. Without it every wire into Trim and Transcribe is dropped on reopening (`:32`, `:185`).
- `case 'mediaTool'`: `normalizeToolSettings(value.settings)`. An unknown `tool` drops the node, as an unknown image tool does. A known tool with missing or wrong fields keeps the node and takes the default for each bad field. Numbers are clamped: rect inside 0 to 1 with a width and height of at least 0.001; pixel sides 1 to 8192; percent 1 to 400; degrees -180 to 180; times 0 or more; an `end` that is not above `start` becomes `null`.
- `case 'transcribe'`: keeps `language` only when it matches `TRANSCRIPT_LANGUAGE_PATTERN`.
- `normalizeRun` keeps `resultRevision` when it is a non-empty string.
- A `mediaTool` node keeps only its newest record and one item id.

### Derived view (`services/nodeGraph/deriveGraph.ts`, `connections.ts`)

```ts
export type ProducingNodeView = { /* as today */ kind: 'generate' | 'imageTool' | 'mediaTool'; outputType?: CanvasMediaType };
export type TranscribeNodeView = { origin: 'stored'; id: string; kind: 'transcribe'; node: TranscribeNode; pendingText?: string };
export type RunnableNodeView = ProducingNodeView | AiTextNodeView | TranscribeNodeView;
```

- `outputType` is set for `mediaTool` only: image for crop, resize, rotate and captureFrame, audio for extractAudio. For trim, in a pass after the node views are built: the type of the item on its `media` wire (a pinned item's type, or the source node's output type, following Trim into Trim with a visited set), else the type of its picked result, else video.
- `getOutputType` (`connections.ts:19`) returns `view.outputType` for `mediaTool` and `'text'` for `transcribe`. Today it ends in `view.kind === 'imageTool' ? 'image' : 'text'`, which would call a tool node text.
- `isProducingView` and `isRunnableView` cover the new kinds.
- Tool nodes are never derived from items. Their results have no `generation`.

### Ports and inputs (`ports.ts`, `recipe.ts`)

- `getNodePorts`: as decision 3. The `media` port is `{ id: 'media', accepts: ['video', 'audio'], max: 1, required: true }`.
- `resolveNodeInputs` (`recipe.ts:138`) maps `media` by the item's type: a video to `sourceVideoId`, audio to `sourceAudioId`. The tool's input is then `ids.primaryImageId ?? ids.sourceVideoId ?? ids.sourceAudioId`, exported as `getToolSourceId`. This is not optional: the stale check caches on these ids (`runSignature.ts:102`), so a port it does not know would never go stale.
- `RunItem.metadata` becomes `Pick<CanvasImageMetadata, 'revision' | 'transcript'>`.
- `getDeliveredText` (`recipe.ts:121`) takes the items and returns, for a `transcribe` source, `pendingText ?? transcript text of its input item`.

## Operations

Pure sizes, in new `services/nodeGraph/toolGeometry.ts` (no DOM, fully unit tested):

```ts
export type PixelSize = { width: number; height: number };
export const resolveCropPixels: (settings: CropSettings, input: PixelSize) => { x: number; y: number; width: number; height: number };
export const fitCropRect: (rect: CropRect, aspect: CropAspect, input: PixelSize) => CropRect;
export const resolveResizePixels: (settings: ResizeSettings, input: PixelSize) => PixelSize;
export const resolveRotatedSize: (settings: RotateSettings, input: PixelSize) => PixelSize;
export const getToolOutputSize: (settings: MediaToolSettings, input: PixelSize) => PixelSize | undefined;
export const resolveTrimRange: (settings: TrimSettings, duration: number | undefined) => { start: number; end: number | undefined } | { problem: 'starts_after_end' };
```

- **Crop on any input.** With `aspect: 'free'` the fractions are used as they are. With a ratio, the box keeps its centre and its fraction of the width, takes its height from the ratio in pixels, and shrinks around its centre until it fits. `original` is the input's own ratio. Results are whole pixels, at least 1.
- **Resize.** `exact` with `keepRatio` uses `width` and takes the height from the input's ratio; without it, both. `percent` scales both sides. `longestSide` scales so the longer side equals the value. Rounded, at least 1.
- **Rotate.** Flip first, then turn. The result is the bounding box of the turned picture.
- **Trim on a shorter input.** The end is cut to the length of the input. A start at or after the length blocks the node (`tool_range`). The node shows "The input is shorter. The trim ends at 0:07." when it cut the end. The length is unknown for a result that does not exist yet, so the check then happens when the step runs.
- **Capture frame past the end.** The last frame is used, and the node says so.

Pixels and media:

| File | Change |
| --- | --- |
| `services/imageOperations.ts` | New `rotateCanvasImage(image, { degrees, flipHorizontal, flipVertical })`, written like `cropCanvasImage`: new file, new `revision`, same id. Raster: a canvas of `resolveRotatedSize`, clear background, source type kept for multiples of 90 and PNG otherwise. SVG: wrapped with a transform, as the SVG export does (`:112-119`), with the flip added. `resizeCanvasImage` gains a fourth argument `{ pixels: true }`: for an SVG it returns a wrapped SVG at the new size (`wrapSvgCrop` with the whole viewport), for a GIF a PNG of the first frame. Without the argument it behaves as today (`:178` only changes the drawn size). `cropCanvasImage` is used unchanged. Export `MAX_PIXEL_SIZE`. |
| `services/videoTrimExport.ts` | New `exportMediaClip({ source, start?, end?, output: 'video' \| 'audio', signal })`. `exportTrimmedVideo` becomes a call to it with `output: 'video'`, so the timeline and the assistant do not change. `output: 'audio'` discards video (`video: { discard: true }`), writes `WavOutputFormat`, accepts audio containers as input, and throws a typed `no_audio` error when there is no audio track. Keep `withSnapshotMediaLease`, the abort handling and the empty-output check. Mediabunny is pinned at 1.66.7: read the names (`ALL_FORMATS` or the audio formats, `WavOutputFormat`) from its type file before use. |
| `services/canvasMediaItems.ts` (new) | `loadCanvasVideo(file)` and `loadCanvasAudio(file)`, moved out of `handleFilesDrop` (`hooks/useCanvasMediaActions.ts:170-272`), which then calls them. No behaviour change there. Tool results use them, so there is no fourth copy of the audio and waveform set-up. |
| `services/mediaToolOperations.ts` (new) | `runMediaTool(settings, source: CanvasImage, signal): Promise<CanvasImage>`. One switch over the six tools that calls the functions above and `captureVideoFrame`, then `toToolResult`: new id, `rotation: 0`, no `isFavorite`, no `addedAt`, metadata as decision 10, drawn at the source's scale (`naturalWidth * source.width / source.naturalWidth`; video and audio take the source's drawn size). Throws `ToolRunError` with a `UiMessage`. Also `discardToolResult(item)`, which revokes a video or audio URL that never reached the canvas. |

## Running

### Plan and signature (`recipe.ts`, `runRules.ts`, `runSignature.ts`)

```ts
export type ToolRun = { settings: MediaToolSettings; sourceId: string };
export type Transcription = { itemId: string; language: string | null };
export type NodeRunWork = /* three existing members, each with toolRun?: undefined; transcription?: undefined */
  | { toolRun: ToolRun; inputs?: undefined; backgroundItemId?: undefined; textRequest?: undefined; transcription?: undefined }
  | { transcription: Transcription; inputs?: undefined; backgroundItemId?: undefined; textRequest?: undefined; toolRun?: undefined };
```

- `buildNodeRunInputs` handles both kinds before the recipe path. Failures use `NodeRunFailure`: the existing `input_required`, `input_missing`, `input_waiting`, `input_empty`, plus new `{ code: 'tool_range' }`, `{ code: 'tool_size'; limit: number }` and `{ code: 'already_transcribed' }`. Each needs `nodes.blocked.<code>` in every locale and a case in `describeRunFailure`.
- Tool plan signature: `stableJson({ tool: settings })`. It holds settings only, never sizes.
- New `signPlan(plan, images)` in `runSignature.ts`, used by `useNodeRunner.check` (`:253`), `chainPlan.getPlanFor` (`:58`) and `readStaleness` (`:89`). For a tool or transcribe plan it describes inputs with `describeFile` (name, size, revision), for others with `describePlacedFile` as today. So turning an input on the canvas does not make a tool node out of date (decision 4), and replacing an input in place does.
- `isNodeStale` works for `mediaTool` through the run record. It is always false for `transcribe`.

### Local steps (`hooks/useNodeRunner.ts`, new `hooks/useMediaToolRuns.ts`)

`useMediaToolRuns({ getCanvasDocument, setState, getOpenState, showMessage })` returns `runTool(request, signal): Promise<{ status: 'placed'; itemIds: string[] } | { status: 'failed'; message: UiMessage } | { status: 'cancelled' }>`. `useNodeWorkspace` creates it and passes it to `useNodeRunner` as `runTool`, with `transcribeItem` from `useItemTranscription`.

1. Read the source from the committed document. Call `runMediaTool`.
2. Afterwards, drop the result (`discardToolResult`, status `cancelled`) when the signal is aborted, the document version changed, the node is gone, or the source is no longer the same file (`image.id` and `image.file`, as the crop checks at `useCanvasMediaActions.ts:486`).
3. One `setState` with `placeToolResult` (below). Stop playback of a video or audio item that is being replaced first (`stopCanvasMediaPlaybackByIds`).
4. Wait until the committed document holds an item with the new `revision` (16 ms steps, 5 s at most), then return `placed`. See trap 3.

In `useNodeRunner`:

- `run` branches on `checked.toolRun` and `checked.transcription` before the last branch (`:285-287`), which otherwise passes an undefined id to `addWithoutBackground`.
- Free local runs use `store.start` and `store.finish` only, not `noteRunStarted`. The journal exists to say "may still have been charged" after a reload.
- The `textRuns` map (`:263`) becomes `abortableRuns` and also holds local and transcribe runs, so `cancel`, chain Stop and a project change stop them. `transcribeMediaWithFal` already takes `abortSignal`; `transcribeItem` gains an optional `signal` and passes it on.
- Transcribe: `transcribeItem(itemId, { language, signal })`. `stored: false` is a failure (`nodes.transcribe.notStored`). Success is `{ status: 'written', text }`. It keeps the journal, because it is paid.
- Errors are `UiMessage`s: `nodes.tool.failed`, `nodes.tool.noAudio`, `nodes.tool.encoderFailed`, and the existing transcribe messages.
- A project opened during a free run: the result is dropped and nothing is shown. Nothing was paid.

### Placing and replacing (`services/nodeGraph/toolResults.ts`, new, pure)

```ts
export const placeToolResult: (state: AppState, placement: {
  nodeId: string; sourceId: string; result: CanvasImage; runId: string; signature: string; at: number;
}) => { state: AppState; itemId: string; outcome: 'added' | 'replaced' | 'kept_edited' } | null;
```

| Case | What happens |
| --- | --- |
| Node no longer stored | `null`. The caller discards the result. |
| No earlier result, or it was deleted | The result is added beside the source (`placeFrameBeside`), or after the canvas tail if the source is gone. `added`. |
| Earlier result, unedited, same media type | Replaced at the same index. Kept: id, centre, `rotation`, `isFavorite`, `addedAt`. Drawn size: the new pixels at the old item's scale. `replaced`. |
| Earlier result, unedited, other media type (Trim rewired) | The old item is removed and the new one takes its index with a new id. `replaced`. |
| Earlier result edited by hand (`record.resultRevision !== item.metadata?.revision`) | The old item stays untouched and leaves the node. The new result is added beside the source. `kept_edited`, and the runner shows `nodes.tool.keptEdited`. |

- The record becomes `runs[nodeId] = [{ runId, itemIds: [itemId], signature, at, resultRevision }]` and `pickedItemId = itemId`, through a new `recordToolRun` in `graphEdits.ts`. `recordRun` (`:168`) appends, which is wrong here.
- Everything is one `setState`, so one undo restores the old item and the old record, and one redo brings the new ones back.
- **Same id, by design.** Wires from the node, earlier generations that used it, and notes on it keep pointing at it and now show the new picture. Nodes after it go out of date, because their signatures hold `revision`. A drawing made on it for another node is owned by id and size (`drawings.ts`), so a changed size brings up the existing mismatch notice. Strokes on the canvas do not move, as with a crop.
- **Copies.** `recordCopies` (`graphEdits.ts:307`) skips records of `mediaTool` nodes, so a duplicate of a tool result is its own media node and never a second result.
- **Old files' URLs.** Do nothing. History owns object URLs and revokes one when no entry holds its element (`useCanvasHistory.ts:364-383`). Revoking by hand would break undo. Only a result that never reached `setState` is revoked (`discardToolResult`).
- **Thumbnails and the canvas image cache** are keyed by `file` and by element, so they refresh as after a crop.
- **Auto download.** Its memory is keyed by node and item id (`autoDownloads.ts:10`), so a replaced result would never be saved again. For a source of kind `mediaTool`, add the run id to the key. Other sources keep their keys.

## Free steps: Run, Run all and the assistant

New `services/nodeGraph/runCost.ts`: `getStepCost(view): 'free' | 'paid'`. `mediaTool` is free. Everything else that runs is paid.

| Part | Change |
| --- | --- |
| `chainPlan.ts` | `ChainStep.cost`. New scope `{ kind: 'freeUpstream'; nodeId }`: like `upstream`, but `allowed` holds only the target and free nodes, so a paid node before it is never a step. `hasNodeResult(reading, node)`: for `transcribe`, the input item has a transcript. Pending results are built in step order by `toPendingItems`: a `mediaTool` gets `view.outputType` and, for images, `getToolOutputSize` of its input (real or pending); otherwise 1024 as today (`:18`, `:30`). A pending Transcribe gets `pendingText: 'pending:<id>'`, which `chainReview.ts` already turns into "Result of step n". Export `runsFreeInputsFirst(reading, nodeId)`: true when the `freeUpstream` plan includes the node. |
| `chainSchedule.ts` | `getRunLane` returns `'local'` for a tool run. |
| `chainReview.ts` | `ChainReviewStep.cost`. For a tool step, `details` is `describeToolSettings` and `modelName` is empty. For Transcribe, `details` is the cost hint used on the canvas. |
| `components/nodes/NodeView.tsx` | `run(nodeId)` (`:622`): prepare `freeUpstream`; with more than one step call `chains.start` with no dialog, else `runNode` as today. `requestChain` (`:633`): when there are steps and none is paid, start at once and, if nodes are blocked, show `nodes.chain.someBlocked`. Otherwise the dialog, as today. |
| Run buttons | Run is enabled when the plan fails with `input_waiting` and `runsFreeInputsFirst` is true (`GenerateNodeBody.tsx:189` and `:235`, and the new tool body). Evaluate it only in that case. |
| `NodeChainDialog.tsx` | Free steps are rows in the same list with a "Free" badge and the same checkbox. With a free step present the note reads `nodes.chain.mixed` or `nodes.chain.mixedParallel` ("Steps marked Free cost nothing. Every other step uses a paid service."). The confirm button is unchanged. |
| `useNodeChainRunner.ts` | No change to the checks. `signChainStep` signs every step against pending results, so it does not move when an earlier step replaces its result under the same id. The token of a finished step (`readResult`, `:42`) holds `revision`, and step 4 of the local run makes sure the wait at `:87` sees the new item. Add the test in T5. |
| Fingerprint | Unchanged in form. It lists every step, free ones included, so a free step that feeds a paid one cannot change after approval. |

A paid node whose only out of date steps before it are free: Run runs those, then the node, with no question. If one of them fails, the node is skipped and shows the usual chain ending.

## The nodes on screen

New `components/nodes/MediaToolNode.tsx` (shell, header, summary, like `GenerateNode.tsx`) and `components/nodes/TranscribeNode.tsx`, both registered in `NODE_TYPES` (`NodeView.tsx:68`). A kind missing there renders as a blank default node with no error. Editors live in `components/nodes/tools/`: `CropEditor.tsx`, `ResizeEditor.tsx`, `RotateEditor.tsx`, `FrameEditor.tsx`, `TrimEditor.tsx`. Rows reuse `NodeField.tsx` and the row styles of `NodeSettings.tsx`.

Settings have one description for people and the assistant, in new `services/nodeGraph/toolSettings.ts`:

```ts
export type ToolControl = { id: string; labelKey: MessageKey; kind: 'select' | 'number' | 'switch'; value: string; options?: readonly { value: string; labelKey: MessageKey }[]; min?: number; max?: number; step?: number; unit?: 'px' | 'percent' | 'seconds' | 'degrees' };
export const listToolControls: (settings: MediaToolSettings, input?: PixelSize) => ToolControl[];
export const applyToolControl: (settings: MediaToolSettings, id: string, value: string, input?: PixelSize) => { ok: true; settings: MediaToolSettings } | { ok: false; reason: 'unknown_control' | 'invalid_value'; allowed?: string[]; min?: number; max?: number };
export const describeToolSettings: (settings: MediaToolSettings, t: Translate, input?: PixelSize) => string[];
```

Edits go through a new `edits.updateTool(id, update)` in `hooks/useNodeGraphEdits.ts`, written like `updateRecipe`. Typing and dragging are drafts; a commit happens on blur, on pointer up, or on a choice, and is one undo step.

| Node | Body |
| --- | --- |
| Crop | The input's thumbnail (`useNodeThumbnail`) with a crop box: drag inside to move, eight handles to resize, the outside dimmed. Classes `nodrag nopan` so the node does not move. The box is focusable: arrows move it 1 percent (Shift 10), Alt and arrows resize it, and its label reads its size and place in pixels. Below: Aspect (select), then X, Y, Width, Height as number fields in pixels of the current input. With no input they show percent and the box is drawn on an empty 16:9 frame. Choosing a ratio centres the largest box of that ratio. The fields are the screen reader route; the box is the pointer route. |
| Resize | Mode (Percent, Longest side, Exact size), then the fields of that mode: Percent; Longest side; or Width, Height and a Keep ratio switch, where Height is read-only while the switch is on. A line "Result: 1024 × 576" when the input is known. |
| Rotate and flip | Angle (number), two buttons "Turn left 90°" and "Turn right 90°" that change the angle, switches Flip horizontal and Flip vertical. |
| Capture frame | Frame (First, Last, At time). For At time: seconds (number), a slider over the input's length that also seeks the input (`items.seek`), so the input's own preview and the canvas show the frame, and "Use current position". |
| Trim | Start and End (numbers; an empty End means to the end), and a bar with two native range thumbs over the input's length, over the waveform image for audio. Moving a thumb seeks the input. |
| Audio from video | No settings. |
| Transcribe | Language (Auto, English, Japanese, Korean, Chinese, Spanish, French, German; stored as a code), the cost line the canvas shows (`nodes.preview.transcribeCost`, `...WithLength`), and the transcript in a read-only box with the copy button. Run reads "Transcribe". |

- **All tool nodes.** Results (`NodeResults`), then the footer with the result's size or length, "Run with inputs" when it applies, and Run with the stale dot. While a local step runs, the footer has Stop.
- **Notes under the settings**, one line each, only when true: the input is turned (decision 4), the input is a GIF, the end was cut to the input's length, the frame is past the end.
- **Header and folded summary.** `describeToolSettings`, for example "16:9 · 1920 × 1080", "50%", "90° · flipped", "At 0:03", "0:02 to 0:07".
- **Sizes.** `getNodeWidth` (`nodeMetrics.ts:70`): 336 for both kinds. `measureOpenNode` (`:181`) gets a branch for each, using a new `measureToolSettings(settings, inputItem)` built from named parts in `NODE_PARTS`. The editors use the same constants, so a node never grows after it is drawn.
- **Zoomed out, folded, grouped.** Nothing new: the shell draws these. The editors exist only at full detail.
- **Read-only project.** Run is blocked by the existing `blockedReason`. Check that the fields cannot be changed.
- **Item actions on a tool result.** All of them work, since it is an ordinary item. Rerun, Send to prompt bar and Copy prompt do not show, because there is no `generation`. An in-place edit makes it hand-edited (decision 9).
- **Names.** `nodePresentation.ts`: `getStoredKindLabel` returns `nodes.kind.<tool>` and `nodes.kind.transcribe`. `getNodeModelName` must return nothing for these kinds.
- **Add menu and Tools menu.** `NodeMenuItem` gains `heading?: string`, drawn as a small label above the item. Order: Generate image, Generate video, Text, Write with AI, Add media; **Image tools**: Upscale, Remove background, Split into layers, Crop, Resize, Rotate and flip; **Video and audio tools**: Capture frame, Trim, Audio from video, Transcribe; then Auto download and My workflows. The bottom bar gets no new button; its Tools menu shows the two sections. `getOutputs` (`NodeAddMenu.tsx:25`): image for the three image tools and Capture frame, video and audio for Trim, audio for Audio from video, text for Transcribe. That drives the wire filter and the icon colour (Trim uses the video colour).
- **Icons.** `components/Icons.tsx`: `CropNodeIcon`, `ResizeNodeIcon`, `RotateNodeIcon`, `CaptureFrameNodeIcon`, `TrimNodeIcon`, `ExtractAudioNodeIcon`, `TranscribeNodeIcon`, with the props of `UpscaleNodeIcon` and the shapes of the canvas buttons. Register them in `NodeKindIcon.tsx` and `NodeAddMenu.tsx`.
- **Add as node.** `NodeItemActions.tsx`: a group with the heading "Add as node". Image: Crop, Resize, Rotate and flip. Video: Capture frame, Trim, Audio from video, Transcribe. Audio: Trim, Transcribe. It calls a new `addToolFor(flowId, itemId, choice)` in `NodeActions`, which adds the node beside the item's node, as `writeFrom` does (`NodeView.tsx:764`). The wire is pinned to that item when its node is a generation or image tool node, so a later run does not change what was chosen. A wire out of a free tool node is never pinned (see the review fixes under T8). Capture frame added this way starts at the item's current position when that is above zero. The item and the in-place actions are untouched.
- **Duplicate and workflows.** `copyNode` (`graphEdits.ts:318`) already drops `pickedItemId` for producing nodes. `templates.ts` `cleanNode` (`:57`) gets `case 'mediaTool'` (settings only) and `case 'transcribe'` (language only). Neither holds personal or machine data. `newNodes.ts`: `AddChoice`, `createChosenNode` and `listAddChoices` (`:25`), so an untouched tool node counts as fresh.

## Assistant

| Part | Change |
| --- | --- |
| `tools/nodeTools.ts` | `ADD_KINDS` (`:41`) gains `crop`, `resize`, `rotate`, `captureFrame`, `trim`, `extractAudio`, `transcribe`. `PORT_NAMES` (`:37`) gains `media`. The `edit_nodes` description names them in one sentence and says which are free. `run_node`: see below. |
| `types.ts` | `AgentNodeEdit` add takes the new tools. `AgentNodeRun` and each `AgentNodeChain` step gain `cost`. `AgentNodeSummary` gains `free?: true` and `outputSize?: string` (written `1920x1080`). `AgentSettingsControl` gains optional `min` and `max`. |
| `nodes/prepareNodeEdit.ts` | `add` creates the node with `createToolSettings`. `settings: [{ control, value }]` on a tool or transcribe node goes through `applyToolControl`, with no settings engine, and reports `unknown_control` and `invalid_value` with the allowed values or range. Other change fields are refused with the existing `not_used_by_tool`. |
| `nodes/describeNodes.ts` | Summary: `tool`, `makes` (the output type, or `text`), `free`, `outputSize`, results, `stale`, `blockedReason`. Detail: `settings` from `listToolControls`. Transcribe: `makes: 'text'`, the transcript's start as `promptPreview`, and the cost hint. |
| `hooks/useNodeAgent.ts` | `prepareRun` handles both kinds: `modelLabel` is the kind's name, `details` are `describeToolSettings` or the cost hint, `cost` from `getStepCost`. `prepareChain` passes `cost` through. |
| `run_node` | With `nodeId` and no `withUpstream` it plans `freeUpstream`, as the Run button does. A single free step runs with no approval and returns `{ status: 'placed', nodeId, mediaIds, replaced, free: true }`. A chain with no paid step runs with no approval. A chain with a paid step shows the card with every step, free ones marked. The static `toolClass` stays `paid`; the description says free steps are not asked about. Split `runPaidTool` (`tools/paidRun.ts:309`) so the part after the approval can be called alone. Auto-approve needs no change (`useCanvasAgentSession.ts:120`). |
| `systemPrompt.ts` | Two sentences in the nodes paragraph: the tool nodes by name, and that the free ones run without approval and replace their own result. Run `toolGroups.test.ts` and the stream proxy's size checks after the wording change. |
| `components/chat/agentToolLabels.ts` | A "Free" mark and step names for the approval card, in every locale. |
| `test/fakeAgentHost.ts` | The new kinds, `cost`, and a free run that places without approval. |

"Crop this to 16:9 in a node" is then `edit_nodes add` with `kind: 'crop'`, `itemId`, and `settings: [{ control: 'aspect', value: '16:9' }]`, then `run_node`, with no card.

## Localization

Stable keys in `packages/localization/{en,ja,ko-KR,zh-CN}.json`, the same keys and placeholders in each:

- `nodes.kind.{crop,resize,rotate,captureFrame,trim,extractAudio,transcribe}`. English: Crop, Resize, Rotate and flip, Capture frame, Trim, Audio from video, Transcribe.
- `nodes.add.section.{imageTools,mediaTools}`, `nodes.item.addAsNode`.
- `nodes.port.media`: "Video or audio".
- `nodes.tool.*`: every setting label and option (aspect and its nine choices, x, y, width, height, mode and its three choices, keepRatio, percent, longestSide, angle, turnLeft, turnRight, flipHorizontal, flipVertical, frame and its three choices, seconds, useCurrent, start, end, toEnd), `resultSize`, `stop`, the four notes, `keptEdited`, `failed`, `noAudio`, `encoderFailed`, and the summary pieces used by `describeToolSettings`.
- `nodes.crop.*`: the box's name with size and place, the handle names, the keys hint.
- `nodes.transcribe.*`: `language`, the eight choices, `run`, `empty`, `notStored`.
- `nodes.blocked.{tool_range,tool_size,already_transcribed}`.
- `nodes.chain.{free,mixed,mixedParallel,someBlocked}`.
- `agent.*`: the Free mark and any new approval or result text.

Say image, never picture, in English.

## Milestones

- [x] **T1. Model, guards, ports and the derived view.** `types.ts`, `guards.ts`, new `mediaTools.ts`, `ports.ts`, `connections.ts`, `deriveGraph.ts`, `recipe.ts` (`media` in `resolveNodeInputs`, `RunItem`), `graphEdits.ts` (`recordToolRun`, `recordCopies`), `templates.ts`, `newNodes.ts`, `nodePresentation.ts`, `runCost.ts`, and placeholder entries in `NODE_TYPES`, `NodeKindIcon`, `nodeMetrics` and the four locales (`nodes.kind.*`, `nodes.port.media`) so nothing renders blank. Go through all 52 `'imageTool'` matches in 23 files and decide each. No way to add the nodes yet. *Tests:* `guards.mediaTools.test.ts` (round trip of each tool, each damaged field, unknown tool dropped, wires on `media` kept, records kept with `resultRevision`, a graph saved by `560ca70` unchanged); `deriveGraph.mediaTools.test.ts` (Trim's type with a video wire, an audio wire, a pinned item, Trim into Trim, no wire with and without a result); `connections` cases (Trim into a video port and into an audio port, Transcribe into `prompt`); `templates` cases; a save and reopen case in `snapshotService.nodeGraph.test.ts`.
  - *Result:* `tsc` exit 0, workspace tests exit 0 (356 files, 5916 tests; 353 and 5853 before T1), ESLint clean on changed files. Both kinds have a plain placeholder body (`MediaToolNode.tsx`, `TranscribeNode.tsx`), replaced in T4 and T7. The Add menu knows their names and icons but does not list them.
  - *Deviations:* `MAX_PIXEL_SIZE` is exported from `services/nodeGraph/toolGeometry.ts`, not `imageOperations.ts`: the guards need it, and `imageOperations.ts` brings in browser and snapshot code. `recipe?: undefined` did not make spreads such as `{ ...node, recipe }` compile, so `types.ts` also has `RecipeNode` (generate or imageTool) and `withNodeRecipe`.
- [x] **T2. Operations.** `toolGeometry.ts`, `imageOperations.ts`, `videoTrimExport.ts`, `canvasMediaItems.ts`, `mediaToolOperations.ts`. *Tests:* `toolGeometry.test.ts` (crop on square, wide and tall inputs for every ratio, rounding, the 1 px floor; the three resize modes; rotated sizes; trim ranges against shorter inputs); `imageOperations.rotate.test.ts` and resize `pixels` cases for PNG, JPEG, SVG and GIF with a mocked canvas, as the existing image tests do; `videoTrimExport` cases for audio output, an audio input and `no_audio` with mediabunny mocked; `mediaToolOperations.test.ts` (metadata of each result, `rotation: 0`, source untouched, abort discards). The existing upload tests must pass unchanged.
  - *Result:* `tsc` exit 0, workspace tests exit 0 (360 files, 6016 tests), ESLint clean on changed files. The upload tests pass unchanged. The audio cases of `videoTrimExport.test.ts` cut and extract real WAV and MKV data with the real mediabunny; only the encoder choices and the stop case use a fake conversion.
  - *Deviations:* Crop of a raster image gives PNG, because `cropCanvasImage` is used unchanged (decision 6 says the input's type). Audio taken from a video is drawn at the waveform's own 400 by 80, not at the video's size. A video with several sound tracks gives its main one, since WAV holds one. `exportMediaClip` throws `MediaClipError` with `no_audio`, `empty_range` or `encoder_failed`, and keeps today's message texts for the timeline and the assistant. A WAV above 4 GB is written as RF64, so there is no length limit. The loaders take an optional `signal` and release their own element when they stop or fail. The `nodes.tool.*` messages and `nodes.blocked.tool_range` and `tool_size` were added here, because the operations throw them.
- [x] **T3. Running and replacing.** `recipe.ts` (plans), `runRules.ts`, `nodeMessages.ts`, `runSignature.ts` (`signPlan`), `toolResults.ts`, `useMediaToolRuns.ts`, `useNodeRunner.ts`, `useNodeWorkspace.ts`, `chainSchedule.ts`, `autoDownloads.ts`, `useNodeGraphEdits.ts` (`updateTool`). *Tests:* `toolResults.test.ts` (each row of the table; kept centre, angle, favourite and layer; one record); `useNodeRunner.tools.test.tsx` (first run adds, second replaces under the same id, one undo restores item and record, redo; hand-edited result kept; deleted result; node deleted during the run; project swapped during the run; source changed during the run; cancel; error message; double click; no journal entry); `runSignature` cases (turning the input does not stale a tool node, an in-place edit of the input does, replacing a tool's result stales the node after it); `autoDownloads` case (a replaced result is saved again, a canvas crop is not).
  - *Result:* `tsc` exit 0, workspace tests exit 0 (364 files, 6061 tests), desktop tests exit 0 (56 files, 495 tests), ESLint clean on changed files. Also tested: a saved and reopened result is still up to date and still replaceable, and one edited by hand is still kept. Nine faults put into the code on purpose, such as skipping the hand-edit check or returning before the commit, each made a test fail. Not yet tried in the running app, because the node bodies arrive with T4.
  - *Deviations:* Everything for Transcribe (its plan, its runner branch, `already_transcribed` and the `signal` in `useItemTranscription`) is left to T7, which lists it, so a Transcribe node cannot run yet. `useMediaToolRuns` takes no `getOpenState`, because it never stores a node. The auto-download memory keeps the plain key next to the one with the run id, so that a result which leaves its node after an edit by hand is not saved twice. `useAutoDownloads.ts` also changed: a file that is replaced while it waits for a folder is saved once, in its newest version. `getClipDuration` takes a smaller type, so that a plan can read the length of a clip. If the canvas does not show a result within 5 seconds, the run fails with `nodes.run.notPlaced` and the URL is left to the history, which may still get the item. The check for the visible result is tested in `useMediaToolRuns.test.tsx`.
- [x] **T4. The nodes on screen.** `MediaToolNode.tsx`, the five editors, `toolSettings.ts`, `nodeMetrics.ts`, `NodeAddMenu.tsx`, `NodeMenu.tsx`, `NodeBar.tsx`, `Icons.tsx`, `NodeKindIcon.tsx`, `NodeItemActions.tsx`, `NodeViewContext.ts`, `NodeView.tsx`, `flowElements.ts`, locales. *Tests:* `MediaToolNode.test.tsx` (each tool's fields edit the stored settings in one undo step; crop box by keyboard and by fields; pixel fields follow the input; notes show); `toolSettings.test.ts`; `NodeAddMenu` cases (sections, wire filters both ways); `NodeItemActions` cases (the group by media type, pinned wire); `nodeMetrics` cases (measured height equals the rendered height for each tool); `NodeView.keyboard` case (add, wire and run a Crop node by keyboard); `nodeBlindTest` extended (no model name appears). *Pass:* the manual list, people's part.
  - *Result:* `tsc` exit 0, ESLint exit 0, workspace tests exit 0 (371 files, 6238 tests, T6 included), desktop tests exit 0 (56 files, 495 tests). Manual items 1, 2, 3, 5, 6, 8, 9 and 10 were run in Electron on a temporary copy, with every provider key empty and outside addresses blocked. Trim of a real 8 s MP4 from 2 s to 5 s gives 3.0 s of H.264 video with AAC sound that plays, which closes the open question from T3. A 110 s trim at 1080p took about 20 s. The run found and fixed four faults: a second Run within a second was ignored even when a setting had changed (`useNodeRunner.ts`); the note about a turned input did not show until something else redrew the node (`useNodeGraph.ts`); a clip whose start was past the end also said that its end was cut (`toolSettings.ts`); and the package build failed on an unnamed type in `NodeAddMenu.tsx`, which `tsc --noEmit` does not report.
  - *Deviations:* Transcribe is not listed in the Add menu, the Tools menu or "Add as node" until T7, because it cannot run yet. The crop box is one slider with its value as text; its handles are for the pointer only. The trim bar and the time slider are always drawn, disabled without an input, so the node height does not change when a length loads late. An import whose file cannot be written ("Snapshot imported read-only") still allows edits and runs, as for every other node; only the file stays unchanged. While an edit is open on the canvas, settings can be changed and Run says "Finish the edit on the canvas first". A replaced result keeps its centre, so a larger one can overlap its source on the canvas. Zoomed out, a node shows a landscape result cut to its frame, by the rule all nodes share.
- [x] **T5. Assistant for the free nodes.** Everything in [Assistant](#assistant) except Transcribe. *Tests:* `nodeTools.test.ts` and `canvasAgentNodes.test.tsx`: add each tool with settings, each refusal, `node_graph get` controls, a free run with no approval request, the result fields, a blind test. *Pass:* in the running copy, in plain words, several times and from different active models: "crop this to 16:9 in a node", "make a node that halves this image and run it", "trim this video to its first three seconds with a node", "pull the sound out of this video with a node". One of them in Japanese, Chinese and Korean.
  - *Result:* tsc and eslint pass, workspace tests 6,258 in 372 files. New tests: `canvasAgentToolNodes.test.tsx` and the free run cases in `canvasAgentChains.test.tsx`. Not committed.
  - *Deviations:* One free node run on its own returns `{ status: 'placed', nodeId, free, mediaIds }` with `added`, `replaced` or `added` and `kept`, each a list of item ids, and a note. Steps of a longer run carry the same fields. The run outcome passes this on as `place` (`outcome`, `previousId`). Steps and runs carry `free: true` instead of a `cost` field, as the approval card already did. `runPaidTool` is not split: a free node has its own short path, because `startAndWait` waits for an observer that a local run never calls. A control that exists only after another choice is refused with `needs_another_setting` and that choice, and settings may come in any order. The choices of the node tools are now written as `enum` instead of one schema for each value, which with shorter wording takes them from 13,498 to about 12,700 characters, so the limit stays at 13,500. Asking the live assistant is in T8.
- [x] **T6. Free steps in chains.** `chainPlan.ts`, `chainReview.ts`, `NodeChainDialog.tsx`, `NodeView.tsx` (`run`, `requestChain`), the Run buttons, `useNodeAgent.ts` and `run_node` for chains. *Tests:* `chainPlan` cases (`freeUpstream` stops at paid nodes; pending sizes and Trim's type; all-free and mixed plans); `useNodeChainRunner` cases (image, Crop, Resize, video with a fake queue: the Crop result is replaced under the same id and the chain goes on without `inputs_changed`; a free step fails and the paid step is skipped; one local step at a time); `NodeView` cases (Run on a paid node with a stale Crop before it runs both with no dialog; Run all with only free steps shows no dialog; a mixed Run all shows the badge and the mixed note); agent cases (a free chain asks nothing; a mixed chain's card lists every step; a setting of a free step changed while the card waits gives `inputs_changed`).
  - *Result:* The same checks as T4. Manual item 4 was run with a fake queue: Generate image, Crop, Generate video. Run on the video node with a stale Crop ran the Crop again and sent only the video request, with no dialog. Run all listed three steps, one marked Free, and sent nothing before it was confirmed.
  - *Deviations:* Unticking the image step also unticks the Crop and the video, since both need its result, as chains already did. A free node run by the assistant returns the chain result shape (`status: 'finished', steps`); the `placed` shape is left to T5. The node tool descriptions are about 13,498 of the 13,500 characters `toolGroups.test.ts` allows, so T5 has to shorten them or raise the limit. The approval card and the assistant's chain run were tested with unit tests only, not with a live assistant.
- [x] **T7. Transcribe node.** `TranscribeNode.tsx`, the plan, the runner branch, `chainPlan` (`hasNodeResult`, pending text), `useItemTranscription.ts` (`signal`), assistant parts, locales. *Tests:* text reaches a `prompt` port and a Write with AI node; an item with a transcript makes the node up to date and Run blocked; Run calls `transcribeItem` once with the language; a replaced Trim result before it makes it runnable again; the chain review lists it as paid with the cost; the approval card for the assistant; stop; `stored: false`. Never send a real request.
  - *Result:* `tsc` and ESLint exit 0, workspace tests exit 0 (375 files, 6288 tests), desktop tests exit 0 (56 files, 495 tests). New tests: `transcribeNodes.test.ts`, `TranscribeNode.test.tsx` and the Transcribe cases in `canvasAgentToolNodes.test.tsx` and `useItemTranscription.test.tsx`. Manual item 11 was run in Electron on a temporary copy with sample replies: the cost line, the language in the request, an error from the provider, no key, no speech, stop, the text sent by a Generate image node, a duplicate, an exported workflow with no words in it, save and reopen, and an item with a transcript that feeds a prompt with no run. The run found one fault, now fixed: the node was drawn 12 px shorter than its content.
  - *Deviations:* `NodeRunWork` is a mapped type over the kinds of work, with `transcription` as a new one. A caller that stops ends only its own wait; the request is stopped when nobody waits for it any more. The approval card and the review name the step "Transcribe", and say the price, the clip length and the language, with no provider name, so a blind test has nothing to hide. Text for the assistant is cut at 3,000 characters, marked `textTruncated`. The node has no empty result row, since its text is shown in the Transcript box. The assistant is tested through the real host, not the fake one. Two Transcribe nodes on the same item in one run are both listed as paid, but the item is sent only once. A second click on Transcribe within a moment lands on Stop, as on Write with AI. The chat card now says "Replaced 1" where a rerun replaced a result; before, it said "Added 1" (found in manual item 12, missed in T5).
- [x] **T8. Documents and acceptance.** Update the [parity table](node-view-plan.md#parity-with-the-canvas) with the rows below, add the tool nodes to the Resume section there, and add `crop` to the examples in "A new kind of node" in AGENTS.md as the step that is free and replaces its result. Run the manual list in a temporary copy with every provider key empty. Then a Fable review: replace and undo, the fingerprint with free steps, same-id traps, one copy of each operation, blind test.
  - *Result:* The parity table, the Resume section and the AGENTS.md example are updated. Manual items 1 to 13 were run on the final build in a temporary copy, with every provider key empty and outside addresses answered by the script or blocked. For item 12 the assistant was driven in the app with scripted replies: each tool added by a tool call, a free run and a free chain with no card, a rerun that says "replaced", a mixed chain and a transcription whose cards were declined with nothing sent, and a crop box changed while a card waited, which stopped the approved run. For item 13 a project saved by `560ca70` opens, saves and reopens unchanged, and a new project opens in a build of `560ca70` with every item there and the new nodes gone.
  - *Review:* The Fable review is done, and its findings are fixed:
    - *Pinned wires, which could cost money.* A wire made from a result of a free tool held that result's id, so the chain did not see that the node after it depends on the tool. Run did not bring a stale crop up to date, Run all sent a video with the old crop, and a trimmed clip that had text was not transcribed again. A wire out of a free tool node now never holds a result. One file does this, `toolWires.ts`, used where a wire is stored (`connect`, `fillSlot`), where a project file is read (`normalizeNodeGraph`) and where the view is derived (`deriveGraphView`, so also for copies and for wires worked out from history). Two wires that become the same are kept once. After a rerun that keeps a result edited by hand, the wire gives the new result, and the kept item is a node of its own that can be wired. Wires out of generation nodes keep their pins. The assistant gets `refused` with `pinItemId` and `tool_keeps_one_result` when it asks for a pin on such a node. An Auto download node wired to a result of a free tool now saves every later version too.
    - *Stopping a transcription.* Stopping one node no longer stops the request that the canvas button or a second node waits for.
    - *The note in the run review* follows the ticked steps, and has a text for a list of free steps only (`nodes.chain.onlyFree`).
    - *Length of a sleeping video.* A video from a project file with no saved length left the Trim bar disabled for good. `hooks/useClipLength.ts` now loads it and redraws the tool settings.
    - *Tests* for a result dropped after its commit, when the project or the input is gone.
    - *Checked in the app, no change needed:* Capture frame from a video that was not loaded yet in a reopened project; the fields of tool nodes in a project imported read-only, which can be changed like those of the other nodes; the sound of a 20 minute video (472 MB in, a 230 MB WAV out, about 10 seconds), which plays and saves.
    - *Result after these fixes:* `tsc` and ESLint exit 0, workspace tests exit 0 (376 files, 6317 tests), desktop tests exit 0 (56 files, 495 tests). The manual scripts were run again on a new temporary copy, together with one for each case above; the video request in the pinned wire case carried the new crop (500 × 900), once.
    - *Stopping with the workspace.* A shared transcription kept running after the workspace closed. Now it stops: `transcribe.ts` now joins the caller's signal with the workspace's.
  - *Live assistant, 17 December 2026, DeepSeek V4.1 Flash, 50 messages, about 2 US cents:* every generation key blank and every card declined, so nothing paid was sent. Three rounds of ten requests in English (add, chain, run, change and run again, a frame, a trim, the sound, a transcription, a mixed workflow) and one round of three in Japanese, Chinese and Korean. All free tools were built, wired and run with no card. The mixed workflow asked each time. Transcribing asked with the card in five of six tries; in the other the assistant built the node and left the run to the user.
    - Fixed on the way: "Crop this image to a square" with an image selected in the node view was right in one of two tries, because `inspect_canvas` gave the node selection and an older canvas selection side by side. It now also gives `thisMeans`, the item "this" refers to in the view in use. After that, six of six were right. The assistant is free to crop in place or with a node, and did both.
    - *Result after these fixes:* `tsc` and ESLint exit 0, workspace tests exit 0 (376 files, 6320 tests), desktop tests exit 0.
  - *Known:* At 1440 px in split view with the assistant open, the node bar is cut off on the left and touches the round buttons on the right. A build of `560ca70` has the same positions to the pixel, so it is not from this work and was left.

## Traps

1. `guards.ts:177` drops an unknown kind with no error, and `:32` an unknown port. `:221` keeps records only for producing nodes. Forgetting any of the three loses nodes, wires or results on reopening, and no type error says so.
2. `connections.ts:19-23` and `chainPlan.ts:30` assume a tool gives an image. `NodeAddMenu.tsx:25` does the same for the menu.
3. A replaced result keeps its id. `useNodeChainRunner.ts:87-99` waits for "an item with this id", which is true before the new file is committed. The token it then stores is the old one, and the next check ends the chain with `inputs_changed`. The local run must not return before the commit is visible.
4. `runSignature.ts:102-115` caches staleness on the ids `resolveNodeInputs` returns. A port that function does not map never invalidates.
5. `useNodeRunner.ts:285-287` treats every plan without `inputs` as background removal.
6. `useCanvasHistory.ts:27-38` compares states by item id, place, size and the file's name, size and `lastModified`. A replacement is seen because the new `File` has a new time. Do not build result files with a fixed `lastModified`.
7. `services/videoFrame.ts:88-90` puts the video's `generation` on a frame. Strip it for node results, or a frame's node shows a model name and a Rerun action.
8. `hooks/useCanvasMediaActions.ts:142`: history owns a media URL only once the item is committed. A result dropped before that must be revoked by the code that made it.
9. `autoDownloads.ts:10` remembers by item id.
10. `NodeView.tsx:68`: a kind missing from `NODE_TYPES` renders as an empty default node.
11. `imageOperations.ts:178`: `resizeCanvasImage` returns the same file for SVG and GIF. Only the new `pixels` argument changes that.
12. `videoTrimExport.ts:63-69` throws "no video" before anything else. The audio path must not reach it.
13. `GenerateNodeBody.tsx:54-55` and `GenerateNode.tsx:19-21` test `view.kind === 'imageTool'` for footer and header text. The new node has its own component, so do not widen those tests.
14. `flowElements.ts` counts results as `items.length`; for Transcribe use 1 or 0.
15. The run journal (`useNodeRunner.ts:132-135`) would tell people after a reload that a free crop "may still have been charged".

## Parity table rows

Change in "Selected-item actions":

| Canvas capability | In the node view | Shared code |
| --- | --- | --- |
| Crop | Edit session, and a Crop node | `handleStartCrop`, `cropCanvasImage` |
| Transform | Edit session for layout. Rotate and flip node for pixels. | `handleStartTransform`, `rotateCanvasImage` |
| Capture frame | Item action, and a Capture frame node | `captureVideoFrame` |
| Video timeline: trim, download trim, frames | Timeline edit session, and a Trim node that keeps the clip on the canvas | `VideoTimeline`, `exportMediaClip` |
| Show transcript, transcribe | Item actions, and a Transcribe node whose text can be wired | `useItemTranscription` |
| Add as node | In a node item's "..." menu. On the canvas: Open in nodes, then that menu. No canvas button, because the row is full. | `addToolFor` |

Change in "Toolbar": Resize selected becomes "Item action Resize, and a Resize node" (`resizeCanvasImage`).

Add, only in the node view: Audio from video node (`exportMediaClip`); Trim for audio.

Not nodes, with the reason to record:

| Capability | Reason |
| --- | --- |
| Bring forward, send back | Layer order is canvas layout. |
| Play, pause, scrubbing | Playback state, not a result. |
| Favourite, duplicate, download, delete, add note, show on canvas, open in nodes | They act on one item and make nothing to wire. |
| Copy prompt, reuse settings | They read an item's recipe. |
| Rerun | The node's Run button is the rerun. |
| Free select, draw mask, regions, context window | Drawn by hand on one picture. They are edit sessions that feed a generation node. |
| Edit SVG layers | Hand edits tied to one file's layers. |
| Render Seedance draft, retry last frame | Follow-ups of one generation result. |

## Manual acceptance

In a temporary copy, Electron started by Playwright with its own user data folder, every provider key empty, provider addresses answered by the test or blocked. Look at the screenshots.

1. **Nodes view.** Add each node from the add menu and from Tools. Wire an image into Crop, Resize and Rotate in a line. Set 16:9 by the box, by the fields and by keyboard. Run the last node: all three run, with no dialog. Change the crop and run again: each result is replaced, and the canvas has three items, not six. Undo three times and redo.
2. **Different inputs.** Replace the input with a tall image, an SVG, a GIF and a turned image. Check the pixel fields, the notes and the results (SVG stays SVG, GIF gives a PNG).
3. **Video and audio.** Capture first, last and a chosen time. Trim a video and an audio file with the bar. Trim past the end of a shorter clip. Stop a long trim. Audio from video on a clip with sound and on one without.
4. **Mixed chain.** Generate image, Crop, Generate video, with a fake queue. Run on the video node with a stale Crop: no dialog. Run all with both paid steps stale: the dialog lists three steps, one marked Free. Untick the image step.
5. **Hand edit.** Crop a tool result on the canvas, run the node again, and see both items and the notice.
6. **Other cases.** Delete a result and run. Duplicate a result. Wire from a result and replace it. Wire a result into Auto download and run twice. Save, quit, reopen: nodes, wires, settings and results are back and up to date.
7. **Canvas view.** Results appear beside their sources, replace in place, and undo works with the node view closed. Open in nodes from a result shows its tool node.
8. **Split view.** With each side active in turn: run from the node side and watch the canvas item change; edit the result on the canvas and watch the node. At 1440 and 1100 px, with the assistant and notes panes open.
9. **Add as node.** From an image, a video and an audio item's menu. The original is unchanged and the in-place actions still work.
10. **Folded, zoomed out, in a group, Run group, a read-only project, a blind test, duplicate node, save as workflow, export, insert in an empty project.**
11. **Transcribe.** The cost shows before running. With a real OpenRouter key only, ask the assistant and decline the card. An item that already has a transcript feeds a prompt port with no run.
12. **Assistant.** The T5 requests, then "run this whole workflow" on the mixed chain, declining the card.
13. **Older file.** Open a project saved by `560ca70` and save it. Open a new project in a build of `560ca70` and confirm every item is there.

## Risks

| Risk | Answer |
| --- | --- |
| WAV files are large. | Accepted for a first version. An encoded format is a later setting, not a design change. |
| Moving the upload code into `canvasMediaItems.ts` could change uploads. | Move it unchanged and keep the upload tests green. If it resists, leave uploads alone and write the two loaders new; record the second copy as a finding. |
| A video that is not loaded yet (lazy snapshot video) may give no frame. | `captureVideoFrame` already loads its own source element. Check with a reopened project in acceptance step 3. |
| Run now starts free steps before a node. | Only steps reached through free nodes, and only when out of date. Announced once per run through the existing chain status. |
| The `edit_nodes` description grows. | One sentence. Check the proxy's limits in T5. |
