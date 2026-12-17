import { renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage, type Locale, type MessageKey, type Translate } from '../../../../localization/index.mjs';
import { FAL_SEEDANCE_25_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, SEEDANCE2_VOLCENGINE_MODEL_OPTIONS, SEEDANCE_2_VIDEO_MODEL_ID } from '../../services/modelConfig';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../../services/promptBarSettingsView';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../../services/recraftConfig';
import { IDEOGRAM_46_MODEL_ID } from '../../services/ideogram46Config';
import { KLING_V45_VIDEO_MODEL_ID } from '../../services/klingV45Config';
import { MUSE_VIDEO_2_MODEL_ID } from '../../services/museVideo2Config';
import { NANO_BANANA_3_MODEL_ID } from '../../services/nanoBanana3Config';
import { getSeedance2VolcengineModelCapabilities } from '../../services/volcengineModels';
import { expandSettingControls } from '../../services/canvasAgent/settingControls';
import { createVariationsTool, editImageTool, generateImageTool, generateVideoTool, upscaleImageTool } from '../../services/canvasAgent/tools/generationTools';
import { listModelsTool } from '../../services/canvasAgent/tools/inspectTools';
import { setGenerationSettingsTool } from '../../services/canvasAgent/tools/settingsTools';
import { createToolContext } from '../../test/fakeAgentHost';
import type { CanvasImage } from '../../types';
import { useCanvasAgentHost, type CanvasAgentHostInput } from '../useCanvasAgentHost';
import { useFalSettings } from '../useFalSettings';
import { useFlux3PromptState } from '../useFlux3PromptState';
import { useSelectionState } from '../useSelectionState';

const translateTo = (locale: Locale): Translate => (key, values) => formatMessage(locale, key as MessageKey, values);

const item = (id: string, mediaType: 'image' | 'video' = 'image') => ({
  id, mediaType, x: 0, y: 0, width: 160, height: 90, rotation: 0, naturalWidth: 1600, naturalHeight: 900,
  element: document.createElement('img'), file: new File([id], `${id}.png`, { type: 'image/png' }),
}) as CanvasImage;

const ITEMS = [item('a'), item('b'), item('c'), item('clip', 'video')];
const DOCUMENT = { version: 1, images: ITEMS, state: { paths: [] } };
const NOOP = () => {};
const MODELS = { image: [RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, IDEOGRAM_46_MODEL_ID, NANO_BANANA_3_MODEL_ID], video: [FLUX_3_VIDEO_MODEL_ID, SEEDANCE_2_VIDEO_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, KLING_V45_VIDEO_MODEL_ID, MUSE_VIDEO_2_MODEL_ID] };
const DRAFT_VERSION = SEEDANCE2_VOLCENGINE_MODEL_OPTIONS.find(option => getSeedance2VolcengineModelCapabilities(option.value).supportsDraft)?.value ?? '';

const setup = ({ locale = 'en', blind = false }: { locale?: Locale; blind?: boolean } = {}) => {
  const blindTestMapping = blind ? new Map<string, string>() : undefined;
  const rendered = renderHook(() => {
    const [prompt, setPrompt] = useState('');
    const fal = useFalSettings({ apiProvider: 'fal' });
    const selection = useSelectionState({ images: ITEMS, apiProvider: 'fal', fal, onError: NOOP, onReferenceLimit: NOOP });
    const flux3 = useFlux3PromptState({
      settings: fal, prompt, primaryImageId: selection.activePrimaryImage?.id ?? null, lastFrameImageId: selection.videoLastFrameImageId,
      referenceImageIds: selection.seedanceReferenceOrderIds, sourceVideoId: selection.sourceVideoId, selectedMediaIds: selection.selectedImageIds,
    });
    const modelControls = buildPromptBarModelControls(buildFooterPromptBarControlsInput({
      apiProvider: 'fal', fal, nanoBanana3Prompt: prompt,
      flux3: { keyframeError: flux3.keyframeError ?? undefined, onFlux3DurationChange: flux3.handleDurationChange, onFlux3KeyframeTimingChange: flux3.handleKeyframeTimingChange },
      hasFirstFrameImage: Boolean(selection.activePrimaryImage),
      hasLastFrameImage: Boolean(selection.videoLastFrameImageId),
      ideogram46SourceDimensions: selection.activePrimaryImage ? { width: selection.activePrimaryImage.naturalWidth, height: selection.activePrimaryImage.naturalHeight } : undefined,
      isLoading: false, shouldValidateFalOptions: false, isNumImagesInvalid: false,
    })) ?? [];
    const host = useCanvasAgentHost({
      getCanvasDocument: () => DOCUMENT, prompt, setPrompt, apiProvider: 'fal', fal, selection, falJobs: [], selectedModelId: fal.falModelId, modelControls, blindTestMapping,
      getModelOptions: mode => MODELS[mode].map(value => ({ value, label: value })), onModeChange: fal.handleModelModeChange, generationReady: true,
      submitPromptBar: async () => {}, ensureSelectionTool: NOOP, t: translateTo(locale), locale,
      runInputs: { promptPrefix: '', boundingBoxes: undefined, negativePrompt: '', secondShotPrompt: '', referenceOrder: selection.seedanceReferenceOrderIds, edit: null },
    } as unknown as CanvasAgentHostInput);
    return { fal, selection, flux3, host };
  });
  const run = async <T,>(work: () => Promise<T> | T) => {
    const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    environment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const outcome = await work();
      await rendered.result.current.host.waitForRender();
      return outcome;
    } finally {
      environment.IS_REACT_ACT_ENVIRONMENT = true;
    }
  };
  const host = () => rendered.result.current.host;
  const change = (modelId: string, settings: Array<{ control: string; value: string }>) => run(() => setGenerationSettingsTool.run({ modelId, settings }, createToolContext(host()).context));
  return { rendered, run, host, change, current: () => rendered.result.current };
};

const settingOf = (host: ReturnType<typeof useCanvasAgentHost>, id: string) => host.getSnapshot().settings.find(control => control.id === id);

describe('NanoBanana 3 through the assistant', () => {
  it.each([
    ['segment', 'red mug\nwooden spoon'],
    ['layers', 'clean room\ndesk\nmug'],
    ['perception', 'car\nSeparate overlapping vehicles'],
  ] as const)('shows the full %s prompt in the approval', async (mode, prompt) => {
    const { run, host, current } = setup();
    const { context, approvals } = createToolContext(host(), 'denied');
    await run(() => editImageTool.run({
      sourceId: 'a', prompt, modelId: NANO_BANANA_3_MODEL_ID,
      settings: [
        { control: 'fal-nano-banana-3-mode-select', value: mode },
        ...(mode === 'perception' ? [{ control: 'fal-nano-banana-3-perception-task-select', value: 'instance_segmentation' }] : []),
      ],
    }, context));
    expect(current().fal.nanoBanana3.mode).toBe(mode);
    expect(approvals[0].prompt).toBe(prompt);
    expect(host().getSnapshot().settings.map(item => item.id)).not.toContain('fal-nano-banana-3-system-prompt');
    if (mode === 'layers') expect(settingOf(host(), 'fal-nano-banana-3-num-layers-select')).toMatchObject({ disabled: true, value: '3' });
  });

  it('includes SVG mode and system instructions on the approval card with and without references', async () => {
    const { run, host, current } = setup();
    const { context, approvals } = createToolContext(host(), 'denied');
    const input = {
      prompt: 'A layered poster', modelId: NANO_BANANA_3_MODEL_ID,
      settings: [
        { control: 'fal-nano-banana-3-mode-select', value: 'create' },
        { control: 'fal-nano-banana-3-svg-select', value: 'on' },
        { control: 'fal-nano-banana-3-system-prompt', value: 'Keep text editable' },
      ],
    };
    await run(() => generateImageTool.run(input, context));
    await run(() => editImageTool.run({ ...input, sourceId: 'a', referenceIds: ['b'] }, context));
    expect(current().fal.nanoBanana3.mode).toBe('svg');
    expect(approvals.map(approval => approval.inputIds)).toEqual([[], ['a', 'b']]);
    for (const approval of approvals) {
      expect(approval.details).toEqual(expect.arrayContaining([
        { key: 'Mode', value: 'Create / Edit' }, { key: 'SVG', value: 'On' }, { key: 'System prompt', value: 'Keep text editable' },
      ]));
    }
  });
});

describe('Recraft colours through the assistant', () => {
  it('sets, replaces and clears the colours the way the pickers do', async () => {
    const { change, current, host } = setup();
    const outcome = await change(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, [
      { control: 'recraft-background-color-picker', value: '0C2238' },
      { control: 'recraft-colors', value: '#ff0000, #00FF00 #0000ff' },
    ]);
    expect(outcome.result).toMatchObject({ unsupported: [], applied: [{ value: '#0c2238' }, { value: '#ff0000, #00ff00, #0000ff' }] });
    expect(current().fal.recraftBackgroundColor).toEqual({ r: 12, g: 34, b: 56 });
    expect(current().fal.recraftColors).toHaveLength(3);
    expect(host().getSettingsDisplay()).toContainEqual({ key: 'Preferred colors', value: '#ff0000, #00ff00, #0000ff' });
    expect(host().getSnapshot().settings.filter(control => control.id.startsWith('recraft-color'))).toHaveLength(1);

    await change(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, [{ control: 'recraft-colors', value: 'none' }]);
    expect(current().fal.recraftColors).toEqual([]);
  });

  it('explains the form it needs when a colour cannot be used', async () => {
    const { change, current } = setup();
    const outcome = await change(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, [
      { control: 'recraft-background-color-picker', value: 'navy' },
      { control: 'recraft-colors', value: '#111111,#222222,#333333,#444444,#555555,#666666' },
    ]);
    expect(outcome.result).toMatchObject({ applied: [], unsupported: [
      { reason: 'value_not_allowed', allowed: [expect.stringContaining('hex colour')] },
      { reason: 'value_not_allowed', allowed: [expect.stringContaining('up to 5')] },
    ] });
    expect(current().fal.recraftColors).toEqual([]);
  });

  it('shows the colours on the approval card of a generation', async () => {
    const { run, host } = setup();
    const { context, approvals } = createToolContext(host(), 'denied');
    await run(() => generateImageTool.run({ prompt: 'A poster', modelId: RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, settings: [{ control: 'recraft-colors', value: '#ff0000' }] }, context));
    expect(approvals[0].details).toContainEqual({ key: 'Preferred colors', value: '#ff0000' });
  });
});

describe('FLUX 3 keyframes through the assistant', () => {
  it('turns references into keyframes in the order given and sets their times', async () => {
    const { run, host, current } = setup();
    const { context, approvals } = createToolContext(host(), 'denied');
    await run(() => generateVideoTool.run({
      prompt: 'Seasons change', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['c', 'a', 'b'],
      settings: [{ control: 'flux3-duration-select', value: '10 (10s)' }, { control: 'flux3-keyframes-button-2', value: '2.5 s' }],
    }, context));
    expect(current().fal.flux3Variant).toBe('keyframes');
    expect(current().flux3.runPlan).toMatchObject({ error: null, keyframeTimings: [
      { imageId: 'c', timestampSeconds: 0 }, { imageId: 'a', timestampSeconds: 2.5 }, { imageId: 'b', timestampSeconds: 10 },
    ] });
    expect(approvals[0].details).toContainEqual({ key: 'Keyframe timing', value: '0s, 2.5s, 10s' });
    expect(settingOf(host(), 'flux3-keyframes-button-2')).toMatchObject({ label: 'Keyframe 2 time', value: '2.5', itemId: 'a' });
  });

  it('follows a new picture order for the same pictures', async () => {
    const { run, host, current } = setup();
    const generate = (referenceIds: string[]) => run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds }, createToolContext(host(), 'denied').context));
    await generate(['a', 'b']);
    await generate(['b', 'a']);
    expect(current().flux3.runPlan.keyframeTimings).toEqual([{ imageId: 'b', timestampSeconds: 0 }, { imageId: 'a', timestampSeconds: 5 }]);
  });

  it('keeps times that were already set when the same pictures are used again', async () => {
    const { run, host, change, current } = setup();
    const generate = () => run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['a', 'b', 'c'] }, createToolContext(host(), 'denied').context));
    await generate();
    await change(FLUX_3_VIDEO_MODEL_ID, [{ control: 'flux3-keyframes-button-2', value: '1' }]);
    await generate();
    expect(current().flux3.runPlan.keyframeTimings.map(entry => entry.timestampSeconds)).toEqual([0, 1, 5]);
  });

  it('keeps the asked times when the duration changes in the same request', async () => {
    const { run, host, change } = setup();
    await run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['a', 'b', 'c'] }, createToolContext(host(), 'denied').context));
    const outcome = await change(FLUX_3_VIDEO_MODEL_ID, [{ control: 'flux3-keyframes-button-2', value: '4' }, { control: 'flux3-duration-select', value: '10' }]);
    expect(outcome.result).toMatchObject({ unsupported: [], applied: expect.arrayContaining([{ control: 'flux3-keyframes-button-2', value: '4' }]) });
    expect(settingOf(host(), 'flux3-keyframes-button-2')?.value).toBe('4');
  });

  it('accepts the keyframe mode when the assistant names it', async () => {
    const { run, host, current } = setup();
    await run(() => generateVideoTool.run({
      prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, firstFrameId: 'a', referenceIds: ['b'],
      settings: [{ control: 'flux3-variant-select', value: 'keyframes' }, { control: 'flux3-keyframes-button-2', value: '3' }],
    }, createToolContext(host(), 'denied').context));
    expect(current().flux3.runPlan.keyframeTimings).toEqual([{ imageId: 'a', timestampSeconds: 0 }, { imageId: 'b', timestampSeconds: 3 }]);
  });

  it('picks the start, first and last, and extend modes from the inputs', async () => {
    const { run, host, current } = setup();
    const modeFor = async (inputs: { firstFrameId?: string; lastFrameId?: string }) => {
      await run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, ...inputs }, createToolContext(host(), 'denied').context));
      return current().fal.flux3Variant;
    };
    expect(await modeFor({ firstFrameId: 'a', lastFrameId: 'b' })).toBe('first-last-frame');
    expect(current().selection.videoLastFrameImageId).toBe('b');
    expect(await modeFor({ firstFrameId: 'clip' })).toBe('extend');
    expect(await modeFor({ firstFrameId: 'a' })).toBe('smart');
  });

  it('reports times that clash and refuses times outside the video', async () => {
    const { run, host, change } = setup();
    await run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['a', 'b'] }, createToolContext(host(), 'denied').context));
    const outcome = await change(FLUX_3_VIDEO_MODEL_ID, [{ control: 'flux3-keyframes-button-2', value: '60' }, { control: 'flux3-keyframes-button-2', value: '0' }]);
    expect(outcome.result).toMatchObject({ applied: [{ value: '0' }], unsupported: [{ reason: 'value_not_allowed', allowed: [expect.stringContaining('from 0 to 5')] }] });
    expect(settingOf(host(), 'flux3-keyframes-button-1')?.problem).toContain('unique frames');
  });
});

describe('inputs when the mode changes in the same request', () => {
  const request = (session: ReturnType<typeof setup>, modelId: string, inputs: { firstFrameId?: string; lastFrameId?: string; referenceIds?: string[] }) => (
    session.run(() => generateVideoTool.run({ prompt: 'Go', modelId, ...inputs }, createToolContext(session.host(), 'denied').context))
  );

  it('keeps the pictures when FLUX 3 leaves or enters keyframes', async () => {
    const session = setup();
    const selected = () => session.current().selection.selectedImageIds;
    await request(session, FLUX_3_VIDEO_MODEL_ID, { referenceIds: ['a', 'b'] });
    await request(session, FLUX_3_VIDEO_MODEL_ID, { firstFrameId: 'a' });
    expect(selected()).toEqual(['a']);
    await request(session, FLUX_3_VIDEO_MODEL_ID, { referenceIds: ['a', 'b'] });
    await request(session, FLUX_3_VIDEO_MODEL_ID, { firstFrameId: 'a', lastFrameId: 'b' });
    expect(session.current().selection).toMatchObject({ primaryImageId: 'a', videoLastFrameImageId: 'b' });
    await request(session, FLUX_3_VIDEO_MODEL_ID, { firstFrameId: 'clip' });
    expect(selected()).toEqual(['clip']);
    await request(session, FLUX_3_VIDEO_MODEL_ID, { referenceIds: ['a', 'b'] });
    expect(session.current().selection.seedanceReferenceOrderIds).toEqual(['a', 'b']);
  });

  it('keeps the picture when the model changes away from keyframes', async () => {
    const session = setup();
    await request(session, FLUX_3_VIDEO_MODEL_ID, { referenceIds: ['a', 'b'] });
    await request(session, MINIMAX_H3_VIDEO_MODEL_ID, { firstFrameId: 'b' });
    expect(session.current().selection.selectedImageIds).toEqual(['b']);
  });

  it.each([SEEDANCE_2_VIDEO_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID])('numbers references in the order given on %s', async modelId => {
    const session = setup();
    await request(session, modelId, { firstFrameId: 'a' });
    await request(session, modelId, { referenceIds: ['c', 'a'] });
    expect(session.current().selection.seedanceReferenceOrderIds).toEqual(['c', 'a']);
  });
});

describe('Seedance advanced settings on Volcengine through the assistant', () => {
  const ADVANCED = 'seedance2-ark-settings';

  it('changes several advanced settings without losing any', async () => {
    const { run, change, current, host } = setup();
    await change(SEEDANCE_2_VIDEO_MODEL_ID, []);
    await run(() => current().fal.handleSeedance2VolcengineModelChange(DRAFT_VERSION));
    const advancedId = host().getSnapshot().settings.find(control => control.id.endsWith('-draft'))?.id.replace(/-draft$/, '') ?? ADVANCED;
    const outcome = await change(SEEDANCE_2_VIDEO_MODEL_ID, [
      { control: `${advancedId}-draft`, value: 'ON' },
      { control: `${advancedId}-webSearch`, value: 'true' },
      { control: `${advancedId}-watermark`, value: 'true' },
      { control: `${advancedId}-watermark`, value: 'off' },
    ]);
    expect(outcome.result).toMatchObject({ unsupported: [] });
    expect(current().fal.seedanceArkSettings).toEqual({ draft: true, webSearch: true, watermark: false });
    const display = host().getSettingsDisplay();
    expect(display).toEqual(expect.arrayContaining([{ key: 'Draft mode', value: 'ON' }, { key: 'Web search', value: 'ON' }]));
    expect(display.some(detail => detail.key === 'Watermark')).toBe(false);
  });

  it('clears saved references and priority, and offers them only when they exist', () => {
    const onSettingsChange = vi.fn();
    const expand = (settings: object) => expandSettingControls([{ kind: 'volcengine-settings', id: 'ark', settings, supportsDraft: false, onSettingsChange, disabled: false }]);
    expect(expand({}).map(control => control.id)).toEqual(['ark-returnLastFrame', 'ark-webSearch', 'ark-watermark']);
    const saved = { priority: 3, watermark: true, assets: [{ mediaType: 'image', assetId: 'x' }] };
    expand(saved).find(control => control.id === 'ark-assets')?.apply('clear');
    expect(onSettingsChange).toHaveBeenLastCalledWith({ priority: 3, watermark: true });
    expand(saved).find(control => control.id === 'ark-priority')?.apply('clear');
    expect(onSettingsChange).toHaveBeenLastCalledWith({ watermark: true, assets: saved.assets });
  });
});

describe('model notes for the assistant', () => {
  it('name controls that exist on the real models, and stay away during a blind test', async () => {
    const { run, host, change, current } = setup();
    const noteOf = async (mode: 'image' | 'video', id: string) => {
      const { result } = await listModelsTool.run({ mode }, createToolContext(host()).context);
      return (result as { models: Array<{ id: string; note?: string }> }).models.find(model => model.id === id)?.note ?? '';
    };
    const controlsIn = (note: string) => [...new Set(note.match(/(?:recraft|flux3|fal-ideogram-46|kling-v45|muse-video-2)-[a-z0-9-]+/g))];
    const unknownControls = (note: string) => controlsIn(note).filter(id => !settingOf(host(), id));
    await change(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, []);
    const recraftNote = await noteOf('image', RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID);
    expect(controlsIn(recraftNote)).toHaveLength(2);
    expect(unknownControls(recraftNote)).toEqual([]);
    await run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['a', 'b'] }, createToolContext(host(), 'denied').context));
    const fluxNote = await noteOf('video', FLUX_3_VIDEO_MODEL_ID);
    expect(controlsIn(fluxNote)).toHaveLength(2);
    expect(unknownControls(fluxNote)).toEqual([]);
    await run(() => editImageTool.run({
      sourceId: 'a',
      prompt: 'Change the sign',
      modelId: IDEOGRAM_46_MODEL_ID,
      settings: [
        { control: 'fal-ideogram-46-context-window-box', value: '100, 100, 700, 700' },
        { control: 'fal-ideogram-46-context-window-select', value: 'box' },
        { control: 'fal-ideogram-46-edit-precision-select', value: 'high' },
      ],
    }, createToolContext(host(), 'denied').context));
    const ideogramNote = await noteOf('image', IDEOGRAM_46_MODEL_ID);
    expect(controlsIn(ideogramNote)).toHaveLength(4);
    expect(unknownControls(ideogramNote)).toEqual([]);
    expect(current().fal.ideogram46ContextWindowBox).toEqual({ xMin: 100, yMin: 100, xMax: 700, yMax: 700 });
    expect(host().getSettingsDisplay()).toContainEqual({ key: 'Region', value: '100, 100, 700, 700' });

    const nb3Note = await noteOf('image', NANO_BANANA_3_MODEL_ID);
    const nb3ControlsInNote = [...new Set(nb3Note.match(/fal-nano-banana-3-[a-z0-9-]+/g))];
    expect(nb3ControlsInNote.length).toBeGreaterThanOrEqual(5);
    await change(NANO_BANANA_3_MODEL_ID, [
      { control: 'fal-nano-banana-3-mode-select', value: 'create' },
      { control: 'fal-nano-banana-3-web-search', value: 'true' },
      { control: 'fal-nano-banana-3-image-search', value: 'true' },
      { control: 'fal-nano-banana-3-output-format', value: 'jpeg' },
      { control: 'fal-nano-banana-3-system-prompt', value: 'Editorial macro' },
    ]);
    expect(current().fal.nanoBanana3).toMatchObject({
      mode: 'create',
      webSearch: true,
      imageSearch: true,
      outputFormat: 'jpeg',
      systemPrompt: 'Editorial macro',
    });
    expect(host().getSettingsDisplay()).toEqual(expect.arrayContaining([
      { key: 'Format', value: 'JPEG' },
      { key: 'Web search', value: 'ON' },
      { key: 'Image search', value: 'ON' },
      { key: 'System prompt', value: 'Editorial macro' },
    ]));
    await run(() => upscaleImageTool.run({ sourceId: 'a', modelId: NANO_BANANA_3_MODEL_ID, settings: [{ control: 'fal-nano-banana-3-resolution-select', value: '4K' }] }, createToolContext(host(), 'denied').context));
    expect(current().fal.nanoBanana3).toMatchObject({ mode: 'upsample', resolution: '4K' });
    expect(host().getSettingsDisplay()).toContainEqual({ key: 'Mode', value: 'Upscale' });
    await run(() => editImageTool.run({ sourceId: 'a', prompt: 'Add warm light', modelId: NANO_BANANA_3_MODEL_ID }, createToolContext(host(), 'denied').context));
    expect(current().fal.nanoBanana3).toMatchObject({ mode: 'create' });
    await change(NANO_BANANA_3_MODEL_ID, [{ control: 'fal-nano-banana-3-mode-select', value: 'layers' }]);
    await run(() => editImageTool.run({ sourceId: 'a', prompt: 'Split foreground and background', modelId: NANO_BANANA_3_MODEL_ID }, createToolContext(host(), 'denied').context));
    expect(current().fal.nanoBanana3).toMatchObject({ mode: 'layers' });
    await run(() => createVariationsTool.run({ sourceId: 'a', count: 2, prompt: 'Warmer light' }, createToolContext(host(), 'denied').context));
    expect(current().fal.nanoBanana3).toMatchObject({ mode: 'create' });
    const longSystemPrompt = 'Editorial studio lighting with soft diffused shadows, natural skin texture, crisp micro-contrast, and subtle 35mm film grain across the frame.';
    expect(longSystemPrompt.length).toBeGreaterThan(120);
    await change(NANO_BANANA_3_MODEL_ID, [{ control: 'fal-nano-banana-3-system-prompt', value: longSystemPrompt }]);
    expect(current().fal.nanoBanana3.systemPrompt).toBe(longSystemPrompt);

    await run(() => generateVideoTool.run({ prompt: 'Stale text', modelId: KLING_V45_VIDEO_MODEL_ID }, createToolContext(host(), 'denied').context));
    const klingV45Note = await noteOf('video', KLING_V45_VIDEO_MODEL_ID);
    expect(controlsIn(klingV45Note)).toEqual(['kling-v45-resolution-select', 'kling-v45-duration-select']);
    expect(unknownControls(klingV45Note)).toEqual([]);
    const klingEmptyPrompt = createToolContext(host(), 'denied');
    await run(() => generateVideoTool.run({
      modelId: KLING_V45_VIDEO_MODEL_ID,
      lastFrameId: 'a',
      settings: [
        { control: 'kling-v45-resolution-select', value: '480p' },
        { control: 'kling-v45-duration-select', value: 'auto' },
      ],
    }, klingEmptyPrompt.context));
    expect(klingEmptyPrompt.approvals[0]?.prompt).toBe('');
    expect(current().fal.klingV45Resolution).toBe('480p');
    expect(current().fal.klingV45Duration).toBe('auto');
    expect(settingOf(host(), 'kling-v45-aspect-ratio-select')).toMatchObject({ disabled: true, value: 'source' });

    const blind = setup({ blind: true });
    await blind.run(() => {
      blind.current().fal.handleModelModeChange('video');
      blind.current().fal.handleFalModelChange(KLING_V45_VIDEO_MODEL_ID);
    });
    expect(JSON.stringify(blind.host().getSnapshot().settings)).not.toMatch(/kling/i);
    const blindVideos = await listModelsTool.run({ mode: 'video' }, createToolContext(blind.host()).context);
    expect(JSON.stringify(blindVideos.result)).not.toContain('note');
    await blind.run(() => {
      blind.current().fal.handleModelModeChange('image');
      blind.current().fal.handleFalModelChange(NANO_BANANA_3_MODEL_ID);
      blind.current().fal.handleNanoBanana3Change({ ...blind.current().fal.nanoBanana3, mode: 'upsample', resolution: '4K' });
    });
    const blindNb3Settings = JSON.stringify(blind.host().getSnapshot().settings);
    expect(blindNb3Settings).not.toMatch(/google|nanobanana|nano banana/i);
    await blind.run(() => generateImageTool.run({ prompt: 'A glass teacup' }, createToolContext(blind.host(), 'denied').context));
    expect(blind.current().fal.nanoBanana3).toMatchObject({ mode: 'create' });
    const listed = await listModelsTool.run({ mode: 'image' }, createToolContext(blind.host()).context);
    expect(JSON.stringify(listed.result)).not.toContain('note');
  }, 20_000);

  it('exposes Muse Video 2 controls and hides Meta/Muse names during a blind test', async () => {
    const { run, host, current } = setup();
    await run(() => generateVideoTool.run({
      prompt: 'Continue @Video1 with @Image1',
      modelId: MUSE_VIDEO_2_MODEL_ID,
      firstFrameId: 'clip',
      referenceIds: ['a'],
      settings: [
        { control: 'muse-video-2-variant-select', value: 'continue' },
        { control: 'muse-video-2-aspect-ratio-select', value: '16:9' },
        { control: 'muse-video-2-duration-select', value: '12' },
      ],
    }, createToolContext(host(), 'denied').context));
    const { result } = await listModelsTool.run({ mode: 'video' }, createToolContext(host()).context);
    const museNote = (result as { models: Array<{ id: string; note?: string }> }).models.find(model => model.id === MUSE_VIDEO_2_MODEL_ID)?.note ?? '';
    const controlsInNote = [...new Set(museNote.match(/muse-video-2-[a-z0-9-]+/g))];
    expect(controlsInNote).toEqual([
      'muse-video-2-variant-select',
      'muse-video-2-duration-select',
      'muse-video-2-resolution-select',
      'muse-video-2-aspect-ratio-select',
    ]);
    expect(controlsInNote.filter(id => !settingOf(host(), id))).toEqual([]);
    expect(current().fal.museVideo2Variant).toBe('continue');
    expect(current().fal.museVideo2AspectRatio).toBe('16:9');
    expect(current().fal.museVideo2Duration).toBe('12');
    expect(settingOf(host(), 'muse-video-2-resolution-select')).toMatchObject({ value: '720p' });

    const blind = setup({ blind: true });
    await blind.run(() => {
      blind.current().fal.handleModelModeChange('video');
      blind.current().fal.handleFalModelChange(MUSE_VIDEO_2_MODEL_ID);
    });
    expect(JSON.stringify(blind.host().getSnapshot().settings)).not.toMatch(/muse|meta/i);
    const blindVideos = await listModelsTool.run({ mode: 'video' }, createToolContext(blind.host()).context);
    expect(JSON.stringify(blindVideos.result)).not.toContain('note');
  });
});

describe('the same settings elsewhere', () => {
  it('hides names during a blind test and still applies what the assistant writes', async () => {
    const { run, host, current } = setup({ blind: true });
    await run(() => { current().fal.handleFalModelChange(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID); });
    const settings = host().getSnapshot().settings;
    expect(JSON.stringify(settings)).not.toMatch(/recraft/i);
    const colors = settings.find(control => control.label === 'Preferred colors');
    expect(await run(() => host().setControl(colors?.id ?? '', '#abcdef'))).toBe(true);
    await vi.waitFor(() => expect(current().fal.recraftColors).toEqual([{ r: 171, g: 205, b: 239 }]));

    await run(() => {
      current().selection.replaceCanvasSelection(['a']);
      current().fal.handleFalModelChange(IDEOGRAM_46_MODEL_ID);
      current().fal.handleIdeogram46EditPrecisionChange('high');
      current().fal.handleIdeogram46ContextWindowChange('box');
    });
    const ideogramSettings = host().getSnapshot().settings;
    expect(JSON.stringify(ideogramSettings)).not.toMatch(/ideogram/i);
    const region = ideogramSettings.find(control => control.label === 'Region');
    expect(await run(() => host().setControl(region?.id ?? '', '120, 120, 620, 620'))).toBe(true);
    expect(current().fal.ideogram46ContextWindowBox).toEqual({ xMin: 120, yMin: 120, xMax: 620, yMax: 620 });
  });

  it.each(['ja', 'ko-KR', 'zh-CN'] as const)('translates the approval details in %s', async locale => {
    const { run, host } = setup({ locale });
    const { context, approvals } = createToolContext(host(), 'denied');
    await run(() => generateVideoTool.run({ prompt: 'Go', modelId: FLUX_3_VIDEO_MODEL_ID, referenceIds: ['a', 'b'] }, context));
    expect(approvals[0].details.some(detail => detail.key === translateTo(locale)('flux.timing'))).toBe(true);
    expect(approvals[0].details.some(detail => detail.key === 'Keyframe timing')).toBe(false);
  });
});
