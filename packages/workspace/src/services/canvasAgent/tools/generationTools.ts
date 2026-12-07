import { Type } from '@earendil-works/pi-ai';
import { englishMessage, renderUiMessage } from '../../../localization/uiMessage';
import type { GenerationPlacedPayload } from '../../../types';
import { findUnknownIds } from '../canvasItems';
import type { ApprovalSummary } from '../transcriptTypes';
import type { CanvasAgentHost, CanvasAgentSnapshot } from '../types';
import { AgentToolError, defineTool, type AgentToolContext, type AgentToolOutcome } from './defineTool';
import { applyModelAndMode, applySettingChanges, settingChangesParameter, type SettingChange } from './settingsTools';
import { MAX_PROMPT_CHARS } from './promptTools';

export const IMAGE_WAIT_MS = 180_000;
const MAX_DETAILS = 12;
const MAX_REFERENCES = 8;

export type GenerationRunResult =
  | { status: 'placed'; mediaIds: string[]; mediaType: 'image' | 'video'; modelLabel?: string; jobId?: string }
  | { status: 'running'; mediaIds: string[]; jobId?: string }
  | { status: 'failed'; message: string; mediaIds: string[]; jobId?: string }
  | { status: 'not_started' };

type PreparedRun = {
  toolName: string;
  prompt: string;
  selectIds: string[];
  modelId?: string;
  settings?: SettingChange[];
};

export const runFingerprint = (snapshot: CanvasAgentSnapshot) => JSON.stringify({
  prompt: snapshot.prompt,
  mode: snapshot.mode,
  model: snapshot.selectedModelId,
  settings: snapshot.settings.map(control => [control.id, control.value]),
  selected: snapshot.selection.selectedIds,
});

const activeModelLabel = (host: CanvasAgentHost, snapshot: CanvasAgentSnapshot) => (
  host.getModelOptions(snapshot.mode).find(option => option.value === snapshot.selectedModelId)?.label ?? snapshot.selectedModelId
);

export const buildApprovalSummary = (host: CanvasAgentHost, snapshot: CanvasAgentSnapshot, toolName: string): ApprovalSummary => ({
  tool: toolName,
  toolClass: 'paid',
  modelLabel: activeModelLabel(host, snapshot),
  mode: snapshot.mode,
  prompt: snapshot.prompt,
  inputIds: [...snapshot.selection.selectedIds],
  details: host.getSettingsDisplay().slice(0, MAX_DETAILS),
});

export const runGenerationAndWait = (host: CanvasAgentHost, waitMs: number, signal?: AbortSignal) => new Promise<GenerationRunResult>(resolve => {
  let jobId: string | undefined;
  let settled = false;
  const placed: GenerationPlacedPayload[] = [];
  const mediaIds = () => placed.flatMap(payload => payload.mediaIds);
  const finish = (result: GenerationRunResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    resolve(result);
  };
  const onAbort = () => finish({ status: 'running', mediaIds: mediaIds(), jobId });
  const timer = setTimeout(() => finish({ status: 'running', mediaIds: mediaIds(), jobId }), waitMs);
  signal?.addEventListener('abort', onAbort, { once: true });
  host.runGeneration({
    onJobQueued: id => { jobId ??= id; },
    onPlaced: payload => { placed.push(payload); },
    onError: message => finish({ status: 'failed', message: renderUiMessage(message, englishMessage), mediaIds: mediaIds(), jobId }),
  }).then(
    () => {
      const first = placed[0];
      if (first) finish({ status: 'placed', mediaIds: mediaIds(), mediaType: first.mediaType, modelLabel: first.modelLabel, jobId });
      else finish(jobId ? { status: 'failed', message: 'The generation finished without a result.', mediaIds: [], jobId } : { status: 'not_started' });
    },
    error => finish({ status: 'failed', message: error instanceof Error ? error.message : String(error), mediaIds: mediaIds(), jobId }),
  );
});

const prepareRun = async (host: CanvasAgentHost, run: PreparedRun) => {
  const unknownIds = findUnknownIds(host.getSnapshot().items, run.selectIds);
  if (unknownIds.length > 0) throw new AgentToolError('unknown_item', 'Some ids are not on the canvas. Call list_items to get current ids.', { unknownIds });
  if (host.getSnapshot().provider !== 'fal') throw new AgentToolError('unsupported_provider', 'The assistant can only generate with the FAL provider.');
  await applyModelAndMode(host, { mode: 'image', modelId: run.modelId });
  host.select(run.selectIds);
  host.setPrompt(run.prompt);
  await host.waitForRender();
  const { applied, unsupported } = await applySettingChanges(host, run.settings ?? []);
  const snapshot = host.getSnapshot();
  if (!snapshot.generation.ready) {
    throw new AgentToolError('not_ready', snapshot.generation.blockedReason ?? 'The prompt bar cannot generate with these inputs.', { unsupported });
  }
  return { snapshot, applied, unsupported };
};

export const runPaidImageTool = async (run: PreparedRun, { host, signal, requestApproval }: AgentToolContext): Promise<AgentToolOutcome> => {
  const { snapshot, applied, unsupported } = await prepareRun(host, run);
  const fingerprint = runFingerprint(snapshot);
  const decision = await requestApproval(buildApprovalSummary(host, snapshot, run.toolName));
  if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
  if (decision !== 'approved') {
    return {
      result: { denied: true, message: 'The user declined this request. Do not retry unless they ask again.' },
      denied: true,
    };
  }
  if (runFingerprint(host.getSnapshot()) !== fingerprint) {
    throw new AgentToolError('inputs_changed', 'The prompt bar or selection changed while waiting for approval. Prepare the request again.');
  }
  const outcome = await runGenerationAndWait(host, IMAGE_WAIT_MS, signal);
  const extras = { ...(applied.length ? { appliedSettings: applied } : {}), ...(unsupported.length ? { unsupportedSettings: unsupported } : {}) };
  switch (outcome.status) {
    case 'placed':
      return {
        result: { status: 'placed', mediaIds: outcome.mediaIds, jobId: outcome.jobId, ...extras },
        card: { kind: 'media', mediaIds: outcome.mediaIds, mediaType: outcome.mediaType, modelLabel: outcome.modelLabel ?? activeModelLabel(host, snapshot) },
      };
    case 'running':
      return { result: { status: 'running', jobId: outcome.jobId, mediaIds: outcome.mediaIds, message: 'Still generating. Check list_jobs later.', ...extras } };
    case 'failed':
      throw new AgentToolError('generation_failed', outcome.message, { jobId: outcome.jobId });
    default:
      throw new AgentToolError('not_started', 'The app did not start this generation. A confirmation in the app may have been declined.');
  }
};

const promptParameter = Type.String({ minLength: 1, maxLength: MAX_PROMPT_CHARS });
const modelParameter = Type.Optional(Type.String({ maxLength: 160 }));

export const generateImageTool = defineTool({
  name: 'generate_image',
  toolClass: 'paid',
  description: 'Generate new images from a text prompt with no input images. The assistant fills the prompt bar, clears the selection, and switches to the image model you name (an id from list_models) and the settings you pass (control ids from get_generation_settings), so the user sees the exact request. The user approves the cost first. Returns the placed media ids.',
  parameters: Type.Object({
    prompt: promptParameter,
    modelId: modelParameter,
    settings: settingChangesParameter,
  }),
  run: ({ prompt, modelId, settings }, context) => runPaidImageTool({ toolName: 'generate_image', prompt, modelId, settings, selectIds: [] }, context),
});

export const editImageTool = defineTool({
  name: 'edit_image',
  toolClass: 'paid',
  description: 'Edit an image on the canvas with a text instruction, optionally guided by reference images. The source becomes the primary selection and references follow it. Pick a model that edits images (for example NanoBanana Pro). The user approves the cost first. Returns the placed media ids.',
  parameters: Type.Object({
    sourceId: Type.String({ maxLength: 128 }),
    prompt: promptParameter,
    referenceIds: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { maxItems: MAX_REFERENCES })),
    modelId: modelParameter,
    settings: settingChangesParameter,
  }),
  run: ({ sourceId, prompt, referenceIds = [], modelId, settings }, context) => {
    const selectIds = [sourceId, ...referenceIds.filter(id => id !== sourceId)];
    return runPaidImageTool({ toolName: 'edit_image', prompt, modelId, settings, selectIds }, context);
  },
});

export const generationTools = [generateImageTool, editImageTool];
