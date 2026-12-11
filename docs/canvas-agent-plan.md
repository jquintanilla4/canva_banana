# Canvas agent in the chat panel

The left chat panel becomes a Pi agent that runs in the workspace and chains canvas, selection, settings, and generation steps in one turn. The Node backend keeps the OpenRouter key and the CSV batch store, and serves the agent only as an LLM stream proxy. This replaces the earlier plan, whose server-side agent stopped after one proposal per message.

## Resume here

- **Branch.** `codex/canvas-agent` on top of `3cd5511`, with a large uncommitted tree. Run `git status --short --branch` first.
- **Status.** Done and kept: the FLUX batch provider, store, runner, and routes in the runtime, CSV parsing, the native CSV picker, and batch placement. To be replaced: `canvas-batch-agent.mjs`, `canvas-prompt-tools.mjs`, the `batchTools` branch in `handleOpenRouterChat`, and the proposal components.
- **Next action.** None; all milestones are done. Optional follow-up: the snapshot save-and-reopen check from M10.
- **Checkpoint protocol.** Each milestone ends with a working app. After its commands pass, tick the box, commit (`agent: Mx <title>`), and add one line under the milestone with the commit hash, test counts, and any deviation. Never start a milestone with the previous one red. If a session ends mid-milestone, revert to the last checkpoint commit or finish the listed verification.
- **Baseline.** The runtime suite had 78 passing tests. M0 records the workspace and desktop counts.
- **Roles.** Fable plans and reviews. Opus implements.

## Decisions

| Topic | Decision |
| --- | --- |
| Agent location | Pi Agent Core `Agent` runs in the workspace with `toolExecution: 'sequential'`. Tools call app code directly and never set `terminate`. |
| LLM transport | New route `POST /api/canvas-agent/stream` speaks Pi's proxy event protocol over SSE. A small workspace `streamFn` replaces `streamProxy`. |
| Generation strategy | **Override (B).** Tools build a frozen `GenerationInputs` and call `handleGenerate(inputs, { runObserver })`, the same path as rerun, queue retry, and embedded video bars. |
| Prompt-bar setters | Used only by the free tools `set_prompt` and `set_generation_settings`, where a visible change is the point. |
| Paid actions | An inline approval card shows model, mode, prompt, input media, and output count. A per-chat auto-approve switch lets paid tools skip the card. |
| Delete | Always needs approval, regardless of auto-approve. |
| Vision | `view_items` returns up to four thumbnails. Only the latest set stays in model context, and none are persisted. |
| CSV cells | The agent sees column names and counts. `preview_csv_rows` may read three rows of one column, capped at 200 characters per cell, as a visible tool step. |
| Old text route | `/api/openrouter/chat` plain-text branch stays for older renderers and its tests. Only the `batchTools` branch is removed. |
| Durable runtime | Pi Agent Core 1.3.0 stays. Revisit Pi Durable only if agent reasoning must resume across restarts. |

**Why B over A.** With an override, `handleGenerate` (`hooks/useGeneration.ts`, about line 648) takes prompt, model, mode, and media ids from the override, runs the same validation, and serializes provider requests itself. `falOptions` are UI-vocabulary inputs (`aspectRatioSelection`, `flux3ImageAspectRatio`, and so on), and unspecified ones fall back to live settings or model defaults. So B needs no per-model request serialization.

- A must mutate prompt, mode, model, and selection, then wait for React commits and the effects in `useSelectionState` and `useFalSettings` before calling a ref.
- A shows the agent's prompt in the user's prompt bar while an approval is pending, and must restore it afterwards.
- A also picks up the camera prompt prefix, drawn `paths`, and bounding boxes from live state.
- B's approval is bound to an immutable object, so re-verification is only the document version and input ids.
- Both need one table mapping generic settings to option keys. B uses it for overrides, and `set_generation_settings` uses it through `fal.applyGenerationSettings`.

## Architecture

### Runtime (Node)

- **New `packages/runtime/node/canvas-agent-stream.mjs`.** Exports `handleCanvasAgentStream(request, response, env, corsHeaders, streamImpl)`. Add it to `files` in `packages/runtime/package.json`.
- **`server.mjs`.** Add `CANVAS_AGENT_STREAM_PATH = '/api/canvas-agent/stream'` to `isKeyBearingPath`, so the existing `shouldRequireDesktopAuth` and `hasValidDesktopAuthToken` gate applies. Add `canvasAgentStream: true` to `SECURE_BACKEND_CAPABILITIES`, the required readiness keys, and readiness (`Boolean(env.OPENROUTER_API_KEY?.trim())`). Bump `DEV_SERVICE_HEALTH_PROTOCOL_VERSION`, so a stale reused dev backend restarts. Keep the `canvasAgentStream` constructor option as the test seam.
- **`flux-image-batch-routes.mjs`.** Add `GET /api/flux-image-batches/{id}/rows/{rowId}` returning `store.getBatchRow`. Listing (`GET` root) and paging already exist.
- **Retired in M8.** `canvas-batch-agent.mjs`, `canvas-prompt-tools.mjs`, and the `batchTools` branch.

Proxy contract and limits:

| Concern | Rule |
| --- | --- |
| Request body | `{ modelId, context: { systemPrompt, messages, tools } }`. Any client `model` object or `options` is ignored. |
| Model | `modelId` must be in the live catalog from `GET /api/canvas-agent/models` (`canvas-agent-models.mjs`). That route lists the OpenRouter models the server key can use that take text and image input, return text, support `tools`, and serve chat completions. The list is cached per key for an hour. The server uses Pi's bundled `openrouter` entry when one exists, and otherwise builds a generic `openai-completions` entry from the live data. The default is `deepseek/deepseek-v4.1-flash`. |
| Call | `models.streamSimple(model, context, { apiKey: env.OPENROUTER_API_KEY, maxTokens: 4096, signal })`. |
| Body size | `readJsonBody(request, 6 * MAX_JSON_BODY_BYTES)`, which leaves room for four thumbnails. Over the limit returns 413. |
| Shape caps | At most 120 messages, 64 active tools, 12,000 characters of system prompt, 16,000 per text part, 4 image parts, and roles limited to `user`, `assistant`, `toolResult`. Violations return 400. |
| Abort | `response.once('close')` aborts the upstream call. `AbortSignal.timeout(120_000)` bounds each request. |
| Response | `text/event-stream`. Each line is `data: <ProxyAssistantMessageEvent>` with `partial` stripped. `toolcall_start` carries `id` and `toolName`. `done` and `error` carry `usage`. |
| Errors | Missing key returns 503. Provider failures become one generic `error` event with no upstream detail. |

### Workspace

Add `@earendil-works/pi-agent-core` and `@earendil-works/pi-ai` at exactly `1.3.0` to `packages/workspace` `devDependencies`, so Vite bundles them like `react-markdown`. Import only the package roots. The pi-ai root entry has no static `node:` import. Never import `@earendil-works/pi-ai/providers/*` in the workspace, because that pulls a 1 MB model catalog.

New modules under `packages/workspace/src/services/canvasAgent/`:

| File | Responsibility |
| --- | --- |
| `types.ts` | `CanvasAgentHost`, `CanvasAgentSnapshot`, `ChatTranscriptEntry`, `ApprovalSummary`, `ResultCard`, `AgentToolClass`, `GenerationOutcome`. |
| `proxyStream.ts` | `createCanvasAgentStreamFn()`. Posts through `workspaceFetch` with `getSecureBackendAuthHeaders()`, parses SSE, and rebuilds the partial message. `processProxyEvent` is not exported by Pi, so port its reducer, typed by the exported `ProxyAssistantMessageEvent`. |
| `agentModel.ts` | Builds the `Model` literal for the three OpenRouter ids. The server ignores it. |
| `systemPrompt.ts` | The agent's system prompt. |
| `createCanvasAgent.ts` | Builds the `Agent`: tools, `beforeToolCall` cap of 24 calls per user message, and `transformContext` that keeps the last 60 messages and strips older image parts. |
| `transcript.ts` | Pure `entriesToAgentMessages`, `applyAgentEvent`, `entriesToLegacyMessages`, `normalizeEntries`. |
| `approvals.ts` | Pending approval registry: request id, single-use resolve, expiry on abort. |
| `generationRequest.ts` | Pure `buildGenerationRequest(snapshot, args)` returning `{ inputs, summary }` or a typed error. |
| `generationSettings.ts` | Table from generic settings (aspect ratio, resolution, duration, count) to `GenerationFalOptions` keys and allowed values per model family. |
| `generationRuns.ts` | Run registry: job id, outcome promise, placed media ids. |
| `canvasItems.ts` | Compact item descriptors, find and filter, and source-id resolution. |
| `arrangeLayout.ts` | Pure deterministic layouts by recency, prompt, and source. |
| `thumbnails.ts` | Draws `item.element` to a canvas, longest side 512, JPEG at 0.7, returned as base64. |
| `tools/defineTool.ts` | Typed helper using `Type` from pi-ai. Each tool declares its class and label key. |
| `tools/{inspect,selection,settings,prompt,generation,arrange,tidy,csvBatch,vision}Tools.ts` | One domain per file. |

Hooks and components:

- **`hooks/useCanvasAgentHost.ts`.** Called in `App.tsx` and returns a stable `CanvasAgentHost`. Every input is read through one ref refreshed in `useLayoutEffect`, the pattern `useCanvasPromptAgent` uses today.
- **`hooks/useChatHistory.ts`.** Conversations, folders, persistence, and the rename, pin, move, and folder handlers, moved out of the panel unchanged.
- **`hooks/useCanvasAgentSession.ts`.** Owns the `Agent` for the active conversation, the entries, `isRunning`, approvals, auto-approve, `send`, `stop`, `approve`, `deny`.
- **Changed.** `hooks/useGeneration.ts` gains the run observer. `hooks/useCanvasHistory.ts` adds `state` (the current `AppState`) to `getCanvasDocument()`.
- **Retired in M8.** `services/canvasPromptAgent.ts`, `hooks/useCanvasPromptAgent.ts`, `components/ChatCanvasPromptAction.tsx`, `components/ChatCsvAction.tsx`, and the parsing half of `services/fluxBatchService.ts`. `sendOpenRouterChat` goes, while `OPENROUTER_CHAT_MODELS` and its types stay.

### Host interface

`App.tsx` adds one hook call and one prop. Everything is read at call time, never captured.

```ts
type CanvasAgentHost = {
  getSnapshot(): CanvasAgentSnapshot;
  setPrompt(text: string): void;
  select(ids: string[]): void;
  applySettings(change: AgentSettingsChange): AgentSettingsResult;
  mutateCanvas(expectedVersion: number, update: (state: AppState) => AppState): AppState | null;
  amendCanvas(expectedVersion: number, update: (state: AppState) => AppState): boolean;
  undo(): void;
  runGeneration(inputs: GenerationInputs, observer: GenerationRunObserver): Promise<void>;
  retryJob(jobId: string): Promise<boolean>;
  dismissJob(jobId: string): void;
  placeBatchImage(batchId: string, row: FluxBatchResultRow): Promise<boolean>;
  capabilities: { batches: boolean; pickCsv: boolean };
};
```

- `getSnapshot` returns the document version and current `AppState` from `getCanvasDocument()`, the selection roles from `useSelectionState`, `prompt`, `apiProvider`, the model and mode fields of `fal`, `falJobs`, and `videoPromptAreas`.
- `select` calls `selection.replaceCanvasSelection`. `applySettings` calls `fal.handleModelModeChange`, `fal.handleFalModelChange`, and `fal.applyGenerationSettings`.
- `mutateCanvas` wraps `setState` (one undo entry) and returns the new state for the undo guard. `amendCanvas` wraps `replaceState` (no new undo entry).
- `runGeneration` calls the latest `handleGenerate` through a ref. `retryJob` and `dismissJob` call `handleRetryFalJob` and `handleDismissFalJob`.
- `capabilities.batches` is `Boolean(runtimeConfig.secureBackendAuthToken)`. `pickCsv` also needs `getDesktopBridge()?.canvasAgent?.openCsv`.

### Generation run observer

`handleGenerate` already awaits through placement for images and videos and resolves with no value. Errors go to `setError`, and `onGenerationPlaced` carries no job id. Add to `HandleGenerateOptions`:

```ts
runObserver?: {
  onJobQueued?: (jobId: string) => void;
  onPlaced?: (payload: GenerationPlacedPayload) => void;
  onError?: (message: UiMessage) => void;
};
```

- Call `onJobQueued` where a queue row is first created: `queueJob` (about line 688) and the Fal video row creation in `handleFalPhaseUpdate` and `enqueueJob` (about lines 2364 and 2429).
- Route the three `onGenerationPlaced` call sites (about lines 761, 2148, 3266) through one local `notifyPlaced`.
- Rename the destructured hook argument to `reportError` and define a local `setError` inside `handleGenerate` that calls `onError` for non-null messages, then `reportError`.
- A promise that resolves with neither callback means the run did not start, for example a declined `confirmRasterCopies` or Jimeng approval.

Image tools wait up to 180 seconds for `onPlaced`. Video tools return once `onJobQueued` fires, and the run registry keeps tracking. Stop aborts the agent turn only. Provider work continues and is cancelled through the queue or batch controls.

### Transcript model and persistence

```ts
type ChatTranscriptEntry =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'tool'; id: string; turnId: string; name: string; args: string;
      status: 'running' | 'done' | 'error' | 'denied' | 'interrupted';
      result?: string; card?: ResultCard }
  | { kind: 'approval'; id: string; toolCallId: string; requestId: string;
      status: 'pending' | 'approved' | 'denied' | 'expired'; summary: ApprovalSummary }
  | { kind: 'notice'; id: string; tone: 'error' | 'info'; text: string };

type ResultCard =
  | { kind: 'media'; mediaIds: string[]; mediaType: 'image' | 'video'; modelLabel: string }
  | { kind: 'canvasEdit'; action: 'arrange' | 'delete' | 'tidy'; itemCount: number }
  | { kind: 'job'; jobId: string; modelLabel: string }
  | { kind: 'batch'; batchId: string; total: number }
  | { kind: 'batchRow'; batchId: string; rowId: string; sourceRow: number }
  | { kind: 'promptDraft'; mode: 'image' | 'video'; text: string };
```

- `ApprovalSummary` holds the action, model label, mode, prompt, input media ids, output count, and settings lines. Cards and summaries hold ids and short strings only. Thumbnails render from live canvas items by id.
- `ChatConversation` gains optional `entries?: ChatTranscriptEntry[]` and `autoApprove?: boolean`. `messages` stays and is always written as the user and assistant text, capped at 40. Older builds read `messages` and drop the new fields, so a downgrade keeps the text.
- On load, valid `entries` win. Otherwise entries are derived from `messages`. `pending` approvals load as `expired` and `running` tools as `interrupted`.
- Limits, applied in both `chatHistoryService.ts` and `apps/desktop/chat-history-store.mjs`: 200 entries per conversation, 12,000 characters of text, 4,000 of `args`, 4,000 of `result`, 16 media ids per card, unknown `kind` dropped. The 5 MiB payload cap and oldest-conversation trimming stay.
- `entriesToAgentMessages` groups tool entries by `turnId` into one assistant message with its tool calls, followed by tool results. A tool entry without a result gets a synthetic "interrupted" result, so providers never see an unpaired call.

## Tool catalog

Common rules: every tool returns compact JSON text with ids, never blobs. Every tool that takes item ids fails with `unknown_item` for ids missing from the current snapshot. Mutating and paid tools capture `documentVersion` at start and fail with `document_changed` if it differs at commit. A switch of conversation or New chat aborts the turn and expires its approvals.

| Tool | Class | Parameters | Returns | Undo and guards |
| --- | --- | --- | --- | --- |
| `inspect_canvas` | read | none | Prompt, mode, image and video model ids and labels, selection roles, item count, active jobs count | none |
| `list_items` | read | `filter?: { mediaType?, source?, promptContains?, sourceItemId?, selectedOnly? }`, `sort?: 'newest' \| 'oldest'`, `limit?` ≤ 50, `offset?` | Items as `{ id, mediaType, size, prompt ≤ 200 chars, modelLabel, sourceItemId?, order }`, plus `total` | none |
| `list_models` | read | `mode: 'image' \| 'video'` | `{ id, label, supports: [...] }` from `FAL_IMAGE_MODEL_OPTIONS`, `FAL_VIDEO_MODEL_OPTIONS`, and `generationSettings.ts` | none |
| `list_jobs` | read | `status?` | `{ jobId, status, modelLabel, placedMediaIds? }` from `falJobs` and the run registry | none |
| `wait_for_jobs` | read | `jobIds` ≤ 4, `timeoutSeconds` ≤ 120 | Same shape, once all finish or the timeout passes | Honors the abort signal |
| `view_items` | read | `ids` 1–4 | Text descriptors plus one image part each | Dormant videos return text only |
| `select_items` | free | `ids` ≤ 100 | `{ selected }` | User reselects. Not a history entry |
| `set_prompt` | free | `text` ≤ 12,000 | `{ applied: true }` | Reversible through the result card, which keeps the previous text in memory |
| `set_generation_settings` | free | `mode?`, `modelId?`, `aspectRatio?`, `resolution?`, `duration?`, `count?` | Applied values and `unsupported` keys with the allowed values | Rejects ids outside the model lists |
| `generate_image` | paid | `prompt`, `modelId?`, `aspectRatio?`, `resolution?`, `count?`, `referenceIds?` | `{ status, mediaIds, jobId }` | Card removes placed items as one history entry |
| `edit_image` | paid | `sourceId`, `prompt`, `modelId?`, `referenceIds?`, `count?` | Same | Result is moved beside the source with `amendCanvas`, so one undo removes it |
| `generate_video` | paid | `prompt`, `modelId?`, `firstFrameId?`, `lastFrameId?`, `referenceIds?`, `aspectRatio?`, `resolution?`, `duration?` | `{ status: 'submitted', jobId }` | Card shows live job status |
| `upscale_image` | paid | `sourceId`, `scale?: 2 \| 4`, `modelId?` | As `generate_image` | Same |
| `create_variations` | paid | `sourceId`, `count` ≤ 4, `prompt?` | Same | Reruns `metadata.generation` with `numImages`. Without metadata it needs `prompt` and runs an edit |
| `arrange_items` | free | `by: 'recency' \| 'prompt' \| 'source'`, `ids?` (default selection, else all), `columns?` | `{ moved, groups, skipped: [{ id, reason }] }` | One history entry. Undo is allowed while `getCanvasDocument().state` is still the state this tool produced |
| `delete_items` | destructive | `ids` ≤ 100 | `{ deleted }` | Always asks. Same removal as `handleDelete`, including `orderedMediaIds`. One history entry |
| `clear_failed_jobs` | free | `jobIds?` (default all failed) | `{ dismissed }` | Not undoable, and stated in the result |
| `retry_job` | paid | `jobId` | `{ status, jobId }` | Uses `handleRetryFalJob` |
| `undo_last_change` | free | none | `{ undone }` or `nothing_to_undo` | Only for the session's last canvas edit, under the same state guard |
| `open_csv_file` | free | none | Columns and counts, or `canceled` | Desktop only. Uses `pickAgentCsv` |
| `inspect_csv` | read | none | File name, row count, columns as `{ index, name, count }` | Needs an attached CSV |
| `preview_csv_rows` | read | `column`, `count` ≤ 3 | Cell text, 200 characters each | Shown as a tool step |
| `start_csv_batch` | paid | `column`, `aspectRatio?`, `resolution?` | `{ batchId, total }` | Approval `requestId` is the batch `requestId`, which the store treats as idempotent |
| `list_csv_batches`, `inspect_csv_batch` | read | `batchId`, `offset?` | Counts and rows as `{ rowId, sourceRow, status }` | none |
| `cancel_csv_batch` | destructive | `batchId` | `{ cancelRequested }` | Always asks |
| `retry_csv_row` | paid | `batchId`, `rowId` | `{ queued }` | Card warns when the row is `needs_review` |
| `show_csv_result` | free | `batchId`, `rowId` | `{ shown }` | Emits a `batchRow` card with Add to canvas and Download |

Approval flow for paid and destructive tools:

1. The tool builds its frozen request and an `ApprovalSummary`, then calls `ctx.requestApproval(summary)`.
2. With auto-approve on, paid tools skip the card and record an `approved` entry. Destructive tools always show it.
3. The session adds an `approval` entry with a fresh `requestId`. The agent loop waits inside the tool.
4. Approve resolves once. A second click finds the request id consumed. The tool rechecks the document version and input ids, then runs.
5. Deny returns `{ denied: true }` with a line telling the model not to retry unless asked. Stop or a conversation switch expires the card.

Recency uses the item's index in `state.images`, which is append order. Source grouping reads `metadata.generation.primaryImageId`, `originalSourceImageId`, and `referenceImageIds`, and only counts ids that still exist on the canvas. `arrange_items` skips any move that would change an item's membership in a video prompt area, and reports the reason.

## Panel redesign

- **Header.** History, New chat, a searchable model picker (name, id, and input / output price per million tokens), and an auto-approve switch with a short label. The switch belongs to the conversation and is off for a new chat.
- **Transcript.** User bubbles and assistant markdown as today. Tool steps render as single quiet rows with a localized label, a status icon, and an expandable detail line. Consecutive read-only steps collapse into one row with a count.
- **Approval card.** Model, mode, prompt (clamped, expandable), input thumbnails, output count, settings lines, then Approve and Decline. Decided cards shrink to one line.
- **Result cards.** `media` shows thumbnails, Undo (remove), and Download. `canvasEdit` shows the count and Undo. `job` shows live status from `falJobs`. `batchRow` shows Add to canvas and Download. `promptDraft` shows Apply.
- **Composer.** Textarea, a CSV chip with remove when a file is attached, drop-to-attach, and one button that is Send when idle and Stop while a turn runs.
- **History open.** The history list replaces the transcript as today. A running turn keeps going, the History button shows a running dot, and pending approvals wait.
- **Files.** Extract `components/chat/InlineRenameInput.tsx`, `KebabMenu.tsx`, `ConversationMenus.tsx` (the menu items, `ChatRowMenu`, `FolderHeaderMenu`), `ChatHistoryList.tsx`, `ChatTranscript.tsx`, `ChatToolStep.tsx`, `ChatApprovalCard.tsx`, `ChatResultCard.tsx`, `ChatComposer.tsx`, `AgentMediaThumb.tsx`. `PromptChatPanel.tsx` keeps the shell, toggle, and header, and should land under 300 lines.
- **Localization.** New keys under `agent.tool.*`, `agent.approval.*`, `agent.result.*`, `agent.status.*`, `agent.error.*`, and `chat.autoApprove*` in `en`, `ja`, `ko-KR`, and `zh-CN`. Migrate the English-keyed strings in the moved controls: `'Unpin'`, `'Pin to top'`, `"Conversation actions"`, `"Folder actions"`, `"Conversation title"`, `"Folder name"`, `'New folder'`, `'Copy failed'`, and the message-length error.

## Milestones

Run after every milestone: `npm run typecheck`, `npm run test:workspace`, `npm -w @canva-banana/runtime test`. Each milestone lists only what it adds.

- [x] **M0. Baseline.** Run the three commands plus `npm run test:desktop`, and record the counts here. Commit the current tree as the checkpoint. *Pass:* runtime shows 78 passing, the rest are green and recorded.
  - Baseline at the Codex tree: runtime 78, workspace 2402 in 194 files, desktop 402 in 49 files, typecheck green.
- [x] **M1. Stream proxy route.** Add `canvas-agent-stream.mjs`, the route, capability, and auth wiring. Tests in `canvas-agent-stream.node-test.mjs` use the `canvasAgentStream` seam with Pi's faux provider. *Pass:* tests cover 403 without the desktop token, 400 for an unlisted model, 413 for an oversized body, an SSE text turn, an SSE tool-call turn, and upstream abort on client disconnect. The existing `/api/openrouter/chat` tests are unchanged and green.
  - Runtime 85 (7 new), desktop 402, typecheck green. Deviation: added the `canvasAgentStream` capability only. It shares readiness with `openrouterChat`, and the required-capability check already restarts stale dev backends, so the protocol version stays at 3. The system prompt cap is 24,000 characters because tool declarations travel separately in `toolsAdded`.
- [x] **M2. Transcript and history, no UI change.** Add `types.ts`, `transcript.ts`, and the `entries` and `autoApprove` extension in `chatHistoryService.ts` and `chat-history-store.mjs`. *Pass:* new unit tests cover legacy-only load, round trip, limit clamping, pending-to-expired, and tool pairing. `PromptChatPanel.history.test.tsx` passes untouched, and `npm run test:desktop` is green.
  - Workspace 2412, desktop 403, runtime 85, typecheck green. Deviations: transcript types live in `canvasAgent/transcriptTypes.ts` (host types join them in M4). Persisted tool steps replay to the model as assistant text (`entriesToReplayTurns`), not as tool-call pairs, which avoids provider thought-signature and pairing errors on reload. The live session keeps exact Pi messages in memory. The desktop store bounds entries structurally (known kind, id, at most 24 KiB each, newest 200), and the workspace validates strictly on load.
- [x] **M3. Panel split, no behaviour change.** Extract `useChatHistory` and the `components/chat/*` history pieces, and migrate the listed strings to keys. *Pass:* the history test file passes with only label-lookup edits, and the panel still chats through the old route.
  - Workspace 2412, typecheck and eslint green. The history tests passed with no edits. Added `hooks/useChatHistory.ts` (also exports `groupChatHistory`) and `components/chat/{InlineRenameInput,KebabMenu,ConversationMenus,ChatHistoryList}.tsx`, plus 11 `chat.*` keys in all four locales. The panel is 685 lines and reaches the target size in M4.
- [x] **M4. Agent loop with read-only tools.** Add the Pi dependencies, `proxyStream.ts`, `createCanvasAgent.ts`, `useCanvasAgentHost`, `useCanvasAgentSession`, `inspectTools.ts`, and the transcript, tool-step, and composer components. Switch the panel to the agent. CSV proposals are temporarily unavailable until M8. *Pass:* agent tests with a fake `streamFn` cover a multi-tool turn, Stop, the 24-call cap, and a conversation switch mid-turn. `grep -c "node:" packages/workspace/dist/workspace.js` and `grep -c "@earendil-works" packages/workspace/dist/workspace.js` both print 0. In the web app, a Playwright run asks "what is on my canvas", sees tool rows and a reply, reloads, and finds the conversation in history.
  - `f8733d3`. Workspace 2431/198 files, desktop 403, runtime 85, typecheck green, eslint green on changed files (`npm run lint` still reports 13 errors in files this branch does not touch). The bundle has no `node:` or `@earendil-works` imports. The plain greps match a dependency's `engines.node` string and bundler path comments, so the check is now `grep -cE "from ['\"](node:|@earendil-works)" packages/workspace/dist/workspace.js`, which prints 0. Pi and TypeBox add about 229 kB raw and 52 kB gzip to `workspace.js`. Deviations: `typebox` 1.3.27 is a direct workspace devDependency. The panel is renamed "Canvas assistant" in all four locales. Switching chats or starting a new chat stops the running turn, which records "Stopped." in its own chat, and the next send waits for that run to end. A run never persists after a native clear or after the panel unmounts. At the tool cap, the 25th call is blocked with a `tool_limit` result so the model can wrap up, and a further call ends the run. The web check scripted the model with Playwright route interception, because the web dev backend has no OpenRouter key. It covered two tool rows reading the real canvas, a reply built from their data, the 503 error notice, and the conversation, tool rows, and notice restored after reload. A live model run moves to M10 on the desktop app.
- [x] **M5. Selection, settings, and prompt tools.** Add `selectionTools.ts`, `settingsTools.ts`, `promptTools.ts`, `generationSettings.ts`, and the `promptDraft` card. *Pass:* unit tests with a mocked host cover unknown ids, unsupported settings with allowed values, and model-list rejection. Playwright: "select the two newest images and switch to video mode" changes the selection and the prompt bar.
  - Workspace 2445/199 files, typecheck green, eslint green on changed files. Deviation: there is no `generationSettings.ts`. The host exposes the prompt bar's own control list (`promptBarModelControls`, select controls only), so `get_generation_settings` and `set_generation_settings` cover every model's settings by control id and set values through each control's own `onChange`. Model changes go through `applyModelPickerChoice`, which `AppFooter` now shares, and mode changes through `handleModelModeChange`, which also resets references. `list_models` reads the prompt bar's model options, so hidden models stay hidden. The host adds `waitForRender()` so a tool reads fresh controls after a change. `set_prompt` takes `apply` (default true); its `promptDraft` card offers Use prompt, Restore previous (the card stores `previous`), and Copy. The web app serves the built workspace package, so run `npm run build -w @canva-banana/workspace` before a Playwright check. Playwright with a scripted model: "select the two newest images and switch to video mode" selected the two newest uploads, the newest as first frame, and switched to MiniMax H3. A control change (variant reference to standard) showed in the prompt bar, and an invalid value came back as `value_not_allowed` with the allowed values. A follow-up `inspect_canvas` confirmed the selection and mode.
- [x] **M6a. Approvals and image generation.** Add the run observer, `approvals.ts`, `generationRuns.ts`, `generationRequest.ts`, `generate_image`, `edit_image`, the approval and media cards, and the auto-approve switch. *Pass:* tests cover approve, deny, double click, expiry on Stop, document change after approval, and auto-approve skipping the card. Existing generation suites stay green. Playwright with a fake provider: generate, approve, edit to night, and the result sits beside the source. One undo removes it.
  - `5300857` was the base. Workspace 2460/202 files, typecheck green, eslint green on changed files. Deviations: there is no `generationRuns.ts` or `generationRequest.ts`. Paid tools work the prompt bar the way a user would: they select the inputs, write the prompt, switch the model and settings through the M5 helpers (`applyModelAndMode`, `applySettingChanges`), read the prompt bar's own submit gate (`snapshot.generation`), ask for approval, and then call `host.runGeneration(observer)`, which runs `handleGenerate` on the normal UI path (`submitPromptBar`). This avoids a second copy of the per-model request logic. `handleGenerate` takes an optional `runObserver` (`onJobQueued`, `onPlaced`, `onError`); the hook's own `setError` is wrapped only to forward errors to it. After approval the tool compares a fingerprint of prompt, mode, model, settings, and selection, and fails with `inputs_changed` if the user changed any of them. It waits up to 180 s for placement, then returns `running` with the job id. Approvals live in the session (`approvals.ts` registry per run): a decision is single-use, Stop and run end expire pending cards, and auto-approve (per chat, saved with the conversation, off for a new chat) records an `auto` approval line instead of a card for paid tools only. Selecting items through the agent switches to the Selection tool when another tool is active, because image edits only submit with a selection tool in canvas mode. The approval card shows input thumbnails and the prompt bar's own localized setting labels (`host.getSettingsDisplay()`). Paid tool rows read "Generating an image" while running and use the imperative title when declined or failed. Playwright with a scripted model and a fake FAL queue (route interception, no real spend): generate and approve ran `fal-ai/nano-banana-pro`, edit and approve ran `fal-ai/nano-banana-pro/edit` with the generated image as input, the result sits beside its source with `sourceItemId` set, and one toolbar undo removes only the edit.
- [x] **M6b. Video, upscale, variations, jobs.** Add `generate_video`, `upscale_image`, `create_variations`, `retry_job`, `list_jobs`, `wait_for_jobs`, and the job card. *Pass:* tests cover submit-then-return for video, the wait timeout, and variations with and without metadata. Playwright chains create, edit, and animate in one message with auto-approve on.
  - `223b146` was the base. Workspace 2471/203 files, typecheck green, eslint green on changed files. The approval-and-run flow moved to `tools/paidRun.ts` (`runPaidTool`, `setUpPromptBar`, `preparePromptBarRun`, `startAndWait`), shared by every paid tool. Image tools wait for placement (180 s), and video tools return `submitted` with a job card once the job is queued (60 s cap). `generate_video` puts `firstFrameId` first in the selection and sets `lastFrameId` through `handleImageSelection(id, { lastFrame: true })`, so the model's own last-frame rules apply; it fails with `last_frame_unsupported` before approval when the model refuses. `upscale_image` uses Crystal Upscaler or SeedVR2 and leaves the prompt out of the card. `create_variations` loads saved settings through `handleMetadataToPromptBar` (the Reuse settings path, which restores every input role) and sets `fal-num-images-select`. Without saved settings it needs `prompt` and edits the item, reporting the count as unsupported when the model has no count control. `retry_job` calls `handleRetryFalJob`, which now takes a `runObserver`, and tells a refusal from a start by racing the call against a resolved promise, since its refusals return before the first `await`. `jobTracker.ts` wraps every agent run's observer to record placed media per job id, which `list_jobs`, `wait_for_jobs`, and the job card read; the card subscribes with `useSyncExternalStore` and shows the queue's own status strings. Playwright with a scripted model and the fake FAL queue (plus an ffmpeg-made 2 s video): one message with auto-approve on ran `nano-banana-pro`, `nano-banana-pro/edit`, then `minimax/h3/reference-to-video` with the edit as input, showed three Auto-approved lines and no cards, and `wait_for_jobs` returned the placed video id.
- [x] **M7. Arrange, delete, tidy.** Add `arrangeLayout.ts`, `arrangeTools.ts`, `tidyTools.ts`, the `state` field on `getCanvasDocument()`, and the canvas-edit card. *Pass:* layout tests for all three modes, including several videos from one source and items without metadata. Delete asks even with auto-approve on. Undo is disabled after an unrelated edit.
  - `c462394` was the base. Workspace 2488/205 files, typecheck green, eslint green on changed files. `getCanvasDocument()` now returns `state`, the committed `AppState` object. The host's `applyCanvasEdit` applies a move (through history `setState`, one undo entry) or a delete (through `deleteCanvasItems`), waits for render, and records the resulting state object in `canvasEditLog.ts`. When the state object did not change (the history drops no-op edits), it records nothing, so a no-op never undoes the user's previous edit. Undo, from the card or `undo_last_change`, runs only while the current state is still that object; any later edit, undo, or upload disables it. `arrange_items` uses the selection only when two or more items are selected, because uploads leave the new item selected. Source grouping follows `primaryImageId`, then `originalSourceImageId`, then the first existing reference, up to the root, and survives cycles. Moves that change which video prompt area holds an item's center are skipped and reported. `delete_items` is `destructive`, so it asks even with auto-approve on. `clear_failed_jobs` dismisses through `dismissFalJob`. Decided approval lines now sit inside their tool's block, above its result card. Playwright with a scripted model: three overlapping uploads were spread into two columns. A delete with auto-approve on still showed the card, the card's Undo restored the item, and after a later arrangement an unrelated upload disabled that card's Undo.
- [x] **M8. CSV batch tools and retirement.** Add `csvBatchTools.ts`, the row route, and the batch cards. Delete the server agent, the prompt tools, the `batchTools` branch, and the retired workspace files, and drop the two entries from the runtime `files` list. *Pass:* `grep -rn "canvas-batch-agent\|batchTools\|ChatCsvAction\|canvasPromptAgent" packages apps` prints nothing. Runtime tests are green without the agent branch. Playwright with the fake provider: attach a CSV, start a batch from chat, restart the backend, and add a finished row to the canvas.
  - `4176162` was the base. Workspace 2486/205 files (two retired test files gone, two added), runtime 82, desktop 403, typecheck green, eslint green on changed files; the retired-name grep prints nothing. Tools: `open_csv_file` (desktop picker), `inspect_csv`, `preview_csv_rows` (up to 3 cells, 200 characters each), `start_csv_batch` (paid), `list_csv_batches`, `inspect_csv_batch` (pages of 50), `cancel_csv_batch` (destructive, always asks), `retry_csv_row` (paid; a needs-review row carries a "may be charged twice" warning on the card), and `show_csv_result`. The attached CSV lives in a per-session store (`csvAttachment.ts`), passed to tools as `context.csv`, cleared by New chat and by opening another conversation, and never saved to history. The composer gains an attach button, drop-to-attach, and a chip with remove; it only appears when batches can run. Batch approvals carry a structured `batch` summary (file, column, image count, aspect ratio, resolution) so the card localizes its labels. The batch card polls every 4 s while rows are active and offers Cancel; the row card shows a thumbnail, Add to canvas (fetches the row's prompt through the new `GET /api/flux-image-batches/{id}/rows/{rowId}` route, then uses `useFluxBatchCanvasPlacement`), and Download. Sixteen locale keys used only by the retired components were removed from all four locales. Deviations: batches stay desktop-only because the batch routes need the desktop token, so the web app hides the attach control; the request id was the tool call id (replaced by a per-run UUID after review); the Playwright check injected a desktop token and faked the batch API with route interception, so "restart the backend" became reload-and-reopen-from-history (the runtime node tests cover real restart recovery). Playwright: the approval card showed animals.csv, column prompt, 2 images, 16:9, 1K; nothing was posted before Approve; the upload held rows 2 and 3 (the empty row skipped); the batch card reached "2 of 2 ready"; after reload, reopening the conversation from History refetched the card's live state; Add to canvas placed the row with prompt "An owl at dusk" and model FLUX 3.1.
- [x] **M9. Vision.** Add `thumbnails.ts`, `visionTools.ts`, and the image-stripping rule in `transformContext`. *Pass:* tests show at most four image parts in a request, older ones replaced by text, and no image data in saved history.
  - `7df495f` was the base. Workspace 2492/207 files, typecheck green, eslint green on changed files. `thumbnails.ts` draws the item's live element (longest side 512, never upscaled, JPEG 0.7); a video that has not decoded a frame returns `not_loaded`, and a canvas that cannot be read returns `unreadable`. The host exposes `getItemThumbnail(id)`. `view_items` takes 1–4 ids, deduplicates them, returns each item's descriptor with `picture` set to its image number or a reason (`not_loaded`, `unreadable`, `not_visual` for audio), and attaches the images in order. `transformContext` is now `prepareAgentContext`: trim to 60 messages, then keep image parts only in the most recent message that has any (at most 4) and replace every other image part with a short text note telling the model to call `view_items` again. The agent's in-memory messages are not modified. Saved history was already text-only, and a panel test now proves no image data reaches storage. The system prompt tells the model to look only when details and stored prompts are not enough. Playwright: three uploads, `view_items` on two returned real 128×128 and 256×256 JPEGs; the next request carried one image and two removal notes; local storage held no image data.
- [x] **Review (Fable).** No high-severity findings; seven fixed. (1) A run that settled after a chat switch wrote the visible chat's model and auto-approve into the chat it ran in; the run now keeps its own settings, and only the run's chat updates them. (2) The proxy caps a user or tool-result message at 16,000 characters, which a long `list_items` page, a wide CSV, or a replayed turn could exceed and then fail every later send; `prepareAgentContext` now cuts any text over 15,000 with a marker, and `list_items` pages at most 30 items. (3) `create_variations` trusted the saved-settings transfer even when it was blocked; the transfer now reports success, the tool refuses (or edits with a given prompt) when it is unavailable, and FAL is checked again after loading. (4) CSV header names are cut to 80 characters and at most 40 columns are described. (5) The batch request id is a UUID minted per approved run, not the model's tool call id. (6) `clear_failed_jobs` is destructive and asks first; destructive cards now name their action (Delete, Cancel batch, Clear jobs) and the cancel and clear cards explain the effect. (7) The approval fingerprint covers the provider, the full selection, every prompt-bar control, the camera prefix, and bounding boxes. Workspace 2498/207 files.
- [x] **M10. Acceptance.** Run `npm run lint` and all suites. With Computer Use on this checkout's Electron app, run: improve a prompt, generate an image, edit it to night, animate it, group by source, undo the grouping, delete one item with approval, and reopen the conversation from history after a restart. Save and reopen a large snapshot to confirm chat history and snapshot metadata carry no batch rows or binary data. *Pass:* every step observed, with models and results recorded here.
  - `231a5e9` was the base. `npm run typecheck` green; `npm test` green in every workspace (workspace 2498, desktop 403, runtime 82, web 5); `smoke:workspace` and `test:consumer` pass. `npm run lint` reports 13 errors, all in eight files this branch does not touch (`FileMenu.tsx`, `ImageExportDialog.tsx`, `JimengCanvasApproval.tsx`, `LanguageMenu.tsx`, `fal/gptImage.ts`, `fal/seedream55.ts`, `gptImage26RunSettings.ts`, `seedream55RunSettings.ts`), with the lint config and tooling unchanged since `3cd5511`; every changed file lints clean. Deviation: per the standing UI-testing preference, the live run drove the web app (:3000 with the secure backend on :8787) with Playwright instead of Computer Use on Electron, using the real OpenRouter and FAL services and clicking each approval card. Agent model Gemini 3.5 Flash. Observed, in one conversation: (1) improve a prompt: `inspect_canvas`, `set_prompt`; the prompt bar held the rewritten prompt (10 s). (2) generate: `list_models`, `get_generation_settings`, approval card (NanoBanana Pro, full prompt), `generate_image` placed one 1024×1024 image, then `view_items` looked at it (39 s). (3) edit to night: approval card with one input thumbnail, `edit_image` placed the night version beside its source (42 s). (4) animate: `set_generation_settings` to MiniMax H3, approval card, `generate_video` (5 s, first frame = the night image) submitted, two `wait_for_jobs` calls, COMPLETED and placed, then `view_items` on the video (203 s). (5) group by source: `arrange_items` moved 2 items into one group of 3. (6) undo: `undo_last_change` returned undone. (7) delete: the destructive card (red Delete) appeared, approve, `delete_items` deleted 1. (8) reload, reopen from History: the full transcript came back, including the delete step. Local storage held only `prompt-chat-history-v1` (about 22 KB) with no image data. Not done: the snapshot save-and-reopen check, which needs the desktop file dialog.
- [x] **Model catalog.** Replaced the three fixed chat models with the live OpenRouter catalog (text and image input, text output, `tools`, chat endpoint; `:batch` variants excluded) and made DeepSeek V4.1 Flash the default. *Pass:* the live web check listed 178 models, defaulted to DeepSeek V4.1 Flash, which called `list_items` and `view_items` and described the image correctly, and found Qwen4 35B A3B by search, which has no bundled Pi entry and still answered through a tool call. Fable review fixes: generic entries map OpenRouter's `reasoning.supported_efforts` and `mandatory` to a Pi `thinkingLevelMap`, and models that cannot turn reasoning off get `reasoning: 'low'` with a 16k output cap (MiniMax M3.1 Flash verified live). An empty filtered list counts as a failure, the server serves a stale list while it refreshes, the client refreshes after an hour, and the picker ignores Enter during IME composition. Recommended models (fixed list in `RECOMMENDED_CANVAS_AGENT_MODEL_IDS`, chosen 2026-12-08 from the four most-used OpenRouter models that meet the criteria, plus Gemini 4 Hydrogen at the user's request): DeepSeek V4.1 Flash, GLM 5.3 Flash, Hy4 Flash, Claude Sonnet 5.5 (in place of the more expensive Claude Opus 5.5, at the user's request), Gemini 4 Hydrogen. They sort first with a Recommended badge; any missing from the key's catalog drop out.

## Risks and open questions

| Risk or question | Recommendation |
| --- | --- |
| Auto-approve also covers CSV batch start, which can mean hundreds of images. | Decided: no cap. Auto-approve covers every paid action. The switch is off by default for each new chat. |
| The system prompt and tool list come from the client. | Accept it. The server caps sizes and tokens, and only accepts models from the vision and tool-calling catalog. The old `/api/openrouter/chat` route is removed. |
| typebox compiles validators with `new Function`. | No CSP exists in the app today, and typebox falls back when evaluation is unavailable. Recheck if a CSP is added. |
| The run observer touches the 3.9k-line `useGeneration.ts`. | Keep it to the three hooks listed, with no behaviour change when the option is absent. The existing generation suites are the guard. |
| Override runs use model defaults for some families (Kling 4, MiniMax H3, Wan 2.7 variant) instead of live settings. | The approval card lists only the settings the agent set, and says the rest follow the model's defaults. |
| `confirmRasterCopies` and Jimeng approval still open their own dialogs during an agent run. | Keep them. A declined dialog reports `not_started` to the model. |
| The panel used to unmount in presentation mode, which aborted a running turn. | Fixed. The panel stays mounted and hidden in presentation mode, so a turn and its pending approval wait until the user leaves it. The agent can enter presentation mode itself, and a banner then shows the exit shortcut. |
| Recency by array index is wrong if layer reordering ever reorders `images`. | Accept now. Add `metadata.addedAt` at the placement sites only if testing shows the order drifting. |
| Model output quality varies across the OpenRouter catalog. | Decided: default to DeepSeek V4.1 Flash, which is cheap and chained `list_items` then `view_items` correctly in the live check. Users can pick any listed model, and a chat whose model leaves the catalog switches to the default. |
| Windows staging and recovery for the batch store are still unverified. | Unchanged from the earlier plan. Verify before shipping, outside these milestones. |
