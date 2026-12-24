import { StringEnum } from '@earendil-works/pi-ai';
import { obj, str } from '@earendil-works/pi-schema';
import type { CanvasImage } from '../../../types';
import { formatSeedanceFinalResolution, getVideoDraft, type SeedanceFinalResolution } from '../../seedanceDraft/draft';
import { getDraftFinalResolutions } from '../../seedanceDraft/finalizers';
import { isRetiredImageModelId } from '../../fal/models';
import { isRetiredVideoModelId } from '../../modelConfig';
import { findUnknownIds } from '../canvasItems';
import { collectGenerationInputIds } from '../runInputsDigest';
import { draftFinalModelLabel, getDraftFinalState } from '../seedanceDraftState';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertKnownIds, runFingerprint, runPaidTool } from './paidRun';

const findItem = (host: CanvasAgentHost, id: string) => {
  assertKnownIds(host, [id]);
  return host.getSnapshot().items.find(item => item.id === id) as CanvasImage;
};

const savedGeneration = (host: CanvasAgentHost, id: string) => findItem(host, id).metadata?.generation;

export const rerunItemTool = defineTool({
  name: 'rerun_item',
  toolClass: 'paid',
  description: 'Generate again with exactly the saved inputs of a generated item: its model, prompt, settings and input items, as the item\'s rerun button does. The prompt bar is not used or changed. This costs money and asks the user first. Use create_variations instead to change the prompt or model.',
  parameters: obj({ id: str({ maxLength: 128 }) }),
  run: ({ id }, context) => runPaidTool(async () => {
    const { host } = context;
    const generation = savedGeneration(host, id);
    if (!generation) throw new AgentToolError('no_saved_settings', 'That item has no saved generation settings to run again.');
    if (isRetiredImageModelId(generation.modelId) || isRetiredVideoModelId(generation.modelId)) {
      throw new AgentToolError('model_retired', 'The saved model is no longer supported. Choose an available model to create a variation.');
    }
    const inputIds = collectGenerationInputIds(generation);
    const missing = findUnknownIds(host.getSnapshot().items, inputIds);
    if (missing.length > 0) {
      throw new AgentToolError('missing_inputs', 'Some items this generation used are no longer on the canvas, so it cannot run the same way again.', { missing });
    }
    const isVideo = generation.modelMode === 'video' || generation.kind === 'video';
    return {
      summary: {
        tool: 'rerun_item',
        toolClass: 'paid',
        modelLabel: host.describeModel(generation.modelId, generation.modelLabel),
        mode: isVideo ? 'video' : 'image',
        prompt: generation.prompt,
        inputIds,
        details: [],
      },
      fingerprint: () => JSON.stringify([
        JSON.stringify(savedGeneration(host, id) ?? null),
        host.getItemsSignature(inputIds),
        runFingerprint(host.getSnapshot(), host.getRunInputsSignature()),
        host.getSavedRunFallbackSignature(),
      ]),
      waitFor: isVideo ? 'queued' : 'placed',
      start: observer => host.rerunItem(id, observer),
    };
  }, context),
});

const STATE_ERRORS: Record<'on_canvas' | 'expired' | 'needs_user_recovery', [string, string]> = {
  on_canvas: ['already_rendered', 'The final video at that resolution is already on the canvas.'],
  expired: ['expired', 'This draft has expired. Generate a new draft to render a final video.'],
  needs_user_recovery: ['needs_user_recovery', 'A render at that resolution was sent but the app could not confirm it. The user must enter its task ID, or clear it, in the draft\'s Final controls on the canvas. Ask them to do that; never start a second render yourself.'],
};

export const renderSeedanceDraftTool = defineTool({
  name: 'render_seedance_draft',
  toolClass: 'paid',
  description: 'Render a draft video (Seedance 2.5 at 1080p or 4K, or Kling 4.5 Preview at 1080p) as a final video, as the draft\'s Final buttons do. list_items shows drafts with their supported resolutions and state per resolution: "render" starts a new paid render, "resume" and "restore" continue or download one already paid for. The user is always asked, even with auto-approve on. The result reports the queued job; use wait_for_jobs to follow it.',
  parameters: obj({
    id: str({ maxLength: 128 }),
    resolution: StringEnum(['1080p', '4k'] as const),
  }),
  run: ({ id, resolution }, context) => runPaidTool(async () => {
    const { host } = context;
    const item = findItem(host, id);
    const draft = getVideoDraft(item);
    if (!draft) throw new AgentToolError('not_a_draft', 'That item is not a draft video.');
    const supported = getDraftFinalResolutions(draft.provider, item.metadata?.generation?.modelId);
    if (!supported.includes(resolution as SeedanceFinalResolution)) {
      throw new AgentToolError(
        'unsupported_resolution',
        `That draft only supports finalizing at: ${supported.map(formatSeedanceFinalResolution).join(', ')}.`,
      );
    }
    const stateOf = () => {
      const items = host.getSnapshot().items;
      const current = items.find(candidate => candidate.id === id);
      return current ? getDraftFinalState(items, current, resolution as SeedanceFinalResolution) : null;
    };
    const state = stateOf();
    if (!state) throw new AgentToolError('not_a_draft', 'That item is not a draft video.');
    if (state === 'on_canvas' || state === 'expired' || state === 'needs_user_recovery') {
      const [code, message] = STATE_ERRORS[state];
      throw new AgentToolError(code, message);
    }
    const generation = item.metadata?.generation;
    return {
      summary: {
        tool: 'render_seedance_draft',
        toolClass: 'paid',
        alwaysAsk: true,
        modelLabel: host.describeModel(generation?.modelId, draftFinalModelLabel(item, resolution)),
        mode: 'video',
        ...(generation?.prompt ? { prompt: generation.prompt } : {}),
        inputIds: [id],
        details: [],
        draftRender: { resolution, action: state },
      },
      fingerprint: () => JSON.stringify([stateOf(), host.getItemsSignature([id])]),
      waitFor: 'queued',
      start: observer => host.renderSeedanceDraft(id, resolution, observer),
    };
  }, context),
});

export const rerunTools = [rerunItemTool, renderSeedanceDraftTool];
