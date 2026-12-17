import { Type } from '@earendil-works/pi-ai';
import { CRYSTAL_UPSCALER_MODEL_ID, NANO_BANANA_3_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID } from '../../modelConfig';
import { NANO_BANANA_3_MAX_INPUT_IMAGES } from '../../nanoBanana3Config';
import { AgentToolError, defineTool } from './defineTool';
import { applySettingChanges, settingChangesParameter } from './settingsTools';
import { MAX_PROMPT_CHARS } from './promptTools';
import { assertFal, assertKnownIds, preparePromptBarRun, runPaidTool, setUpPromptBar } from './paidRun';

const MAX_REFERENCES = 10;
const MAX_VARIATIONS = 4;
const IMAGE_COUNT_CONTROL = 'fal-num-images-select';
const UPSCALE_MODEL_IDS: readonly string[] = [CRYSTAL_UPSCALER_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID, NANO_BANANA_3_MODEL_ID];

const promptParameter = Type.String({ minLength: 1, maxLength: MAX_PROMPT_CHARS });
const modelParameter = Type.Optional(Type.String({ maxLength: 160 }));
const idParameter = Type.String({ maxLength: 128 });
const idListParameter = Type.Optional(Type.Array(idParameter, { maxItems: MAX_REFERENCES }));

const withoutId = (ids: readonly string[], id?: string) => ids.filter(candidate => candidate !== id);

export const generateImageTool = defineTool({
  name: 'generate_image',
  toolClass: 'paid',
  description: 'Generate new images from a text prompt with no input images. The assistant fills the prompt bar, clears the selection, and switches to the image model you name (an id from list_models) and the settings you pass (control ids from get_generation_settings), so the user sees the exact request. The user approves the cost first. Returns the placed media ids.',
  parameters: Type.Object({
    prompt: promptParameter,
    modelId: modelParameter,
    settings: settingChangesParameter,
  }),
  run: ({ prompt, modelId, settings }, context) => runPaidTool(async () => {
    const outcome = await setUpPromptBar(context.host, { mode: 'image', modelId, selectIds: [], prompt, settings, imageToolMode: 'create' });
    return preparePromptBarRun(context.host, 'generate_image', 'placed', outcome);
  }, context),
});

export const editImageTool = defineTool({
  name: 'edit_image',
  toolClass: 'paid',
  description: 'Edit an image on the canvas with a text instruction, optionally guided by reference images. The source becomes the primary selection and references follow it. The app keeps the source size and shape; set them only if the user asks. The user approves the cost first. Returns the placed media ids.',
  parameters: Type.Object({
    sourceId: idParameter,
    prompt: promptParameter,
    referenceIds: Type.Optional(Type.Array(idParameter, { maxItems: NANO_BANANA_3_MAX_INPUT_IMAGES - 1 })),
    modelId: modelParameter,
    settings: settingChangesParameter,
  }),
  run: ({ sourceId, prompt, referenceIds = [], modelId, settings }, context) => runPaidTool(async () => {
    const selectIds = [sourceId, ...withoutId(referenceIds, sourceId)];
    const outcome = await setUpPromptBar(context.host, { mode: 'image', modelId, selectIds, prompt, settings, imageToolMode: 'edit', matchSizeOf: sourceId });
    return preparePromptBarRun(context.host, 'edit_image', 'placed', outcome);
  }, context),
});

export const upscaleImageTool = defineTool({
  name: 'upscale_image',
  toolClass: 'paid',
  description: 'Upscale one image on the canvas. Uses Crystal Upscaler unless you name another upscale model from list_models. Pass settings by control id to change the scale or other upscaler options. The user approves the cost first.',
  parameters: Type.Object({
    sourceId: idParameter,
    modelId: modelParameter,
    settings: settingChangesParameter,
  }),
  run: ({ sourceId, modelId, settings }, context) => runPaidTool(async () => {
    const { host } = context;
    const available = host.getModelOptions('image').map(option => option.value).filter(id => UPSCALE_MODEL_IDS.includes(id));
    const chosen = modelId ?? available[0];
    if (!chosen || !available.includes(chosen)) {
      throw new AgentToolError('not_an_upscaler', 'That model does not upscale images.', { upscaleModels: available });
    }
    const outcome = await setUpPromptBar(host, { mode: 'image', modelId: chosen, selectIds: [sourceId], settings, imageToolMode: 'upsample' });
    return preparePromptBarRun(host, 'upscale_image', 'placed', outcome, { includePrompt: false });
  }, context),
});

export const createVariationsTool = defineTool({
  name: 'create_variations',
  toolClass: 'paid',
  description: 'Make variations of an item. When the item has saved generation settings, they are loaded into the prompt bar (model, settings, inputs, and prompt) and run again with the image count you ask for; pass prompt to change the wording. Without saved settings, prompt is required and the item is edited with the active image model. The user approves the cost first.',
  parameters: Type.Object({
    sourceId: idParameter,
    count: Type.Integer({ minimum: 1, maximum: MAX_VARIATIONS }),
    prompt: Type.Optional(promptParameter),
  }),
  run: ({ sourceId, count, prompt }, context) => runPaidTool(async () => {
    const { host } = context;
    assertKnownIds(host, [sourceId]);
    assertFal(host);
    const countSetting = count > 1 ? [{ control: IMAGE_COUNT_CONTROL, value: String(count) }] : [];
    const loaded = host.loadItemSettings(sourceId);
    if (loaded === 'unavailable' && prompt === undefined) {
      throw new AgentToolError('saved_settings_unavailable', 'The saved settings of this item cannot be loaded, because its model or provider is not available. Pass a prompt to make variations as an edit with the active model instead.');
    }
    if (loaded === 'loaded') {
      await host.waitForRender();
      assertFal(host);
      if (prompt !== undefined) host.setPrompt(prompt);
      await host.waitForRender();
      const isVideo = host.getSnapshot().mode === 'video';
      const outcome = await applySettingChanges(host, isVideo ? [] : countSetting);
      const prepared = preparePromptBarRun(host, 'create_variations', isVideo ? 'queued' : 'placed', outcome);
      return { ...prepared, extras: { ...prepared.extras, loadedSavedSettings: true } };
    }
    if (prompt === undefined) {
      throw new AgentToolError('no_saved_settings', 'This item has no saved generation settings. Pass a prompt to make variations as an edit.');
    }
    const outcome = await setUpPromptBar(host, { mode: 'image', selectIds: [sourceId], prompt, settings: countSetting, imageToolMode: 'create', matchSizeOf: sourceId });
    const prepared = preparePromptBarRun(host, 'create_variations', 'placed', outcome);
    return { ...prepared, extras: { ...prepared.extras, loadedSavedSettings: false } };
  }, context),
});

export const generateVideoTool = defineTool({
  name: 'generate_video',
  toolClass: 'paid',
  description: 'Generate a video. firstFrameId becomes the primary selection (the start frame or main input), referenceIds follow it, and lastFrameId sets the end frame on models that take one. To animate a picture, pass it as firstFrameId. Models with a Reference variant (Seedance, MiniMax H3, Wan 2.7) pick the variant from these inputs; set it only to edit or extend a clip, or if asked. With referenceIds they use firstFrameId as a reference too, not as the start. FLUX 3 uses referenceIds in order as keyframes, each with a time setting. Get models from list_models and settings from get_generation_settings after switching. The user approves the cost first. Returns once the job is queued; use wait_for_jobs to wait for the result. HappyWan animates a still image passed as firstFrameId. With a video as firstFrameId it edits that video, or extends it when the prompt opens by asking to extend, continue, or lengthen the video, clip, shot, or scene (for example "Extend the video"). Do not open a still-image prompt with that wording. The result reports the chosen happyWanAction.',
  parameters: Type.Object({
    prompt: Type.Optional(Type.String({ maxLength: MAX_PROMPT_CHARS })),
    modelId: modelParameter,
    firstFrameId: Type.Optional(idParameter),
    lastFrameId: Type.Optional(idParameter),
    referenceIds: idListParameter,
    settings: settingChangesParameter,
  }),
  run: ({ prompt, modelId, firstFrameId, lastFrameId, referenceIds = [], settings }, context) => runPaidTool(async () => {
    const references = withoutId(withoutId(referenceIds, firstFrameId), lastFrameId);
    const selectIds = [...(firstFrameId ? [firstFrameId] : []), ...references];
    const videoInputs = { firstFrameId, lastFrameId, referenceIds: references };
    const outcome = await setUpPromptBar(context.host, { mode: 'video', modelId, selectIds, lastFrameId, prompt: prompt ?? '', settings, videoInputs });
    return preparePromptBarRun(context.host, 'generate_video', 'queued', outcome);
  }, context),
});

export const generationTools = [generateImageTool, editImageTool, upscaleImageTool, createVariationsTool, generateVideoTool];
