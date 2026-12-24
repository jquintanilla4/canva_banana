import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expandSettingControls } from '../../services/canvasAgent/settingControls';
import { getJimengCanvasVideoModel } from '../../services/jimengCanvasVideoModels';
import { deriveGraphView } from '../../services/nodeGraph/deriveGraph';
import { getRecipePorts } from '../../services/nodeGraph/ports';
import { getRecipeProvider } from '../../services/nodeGraph/providerInput';
import { buildNodeRunInputs } from '../../services/nodeGraph/recipe';
import type { GraphEdge, NodeInputPortId, NodeRecipe, ProducingNode } from '../../services/nodeGraph/types';
import { graphOf, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { IMAGE_CASES, VIDEO_CASES } from '../../services/nodeGraph/__tests__/modelCases';
import { FAL_IMAGE_MODEL_OPTIONS, FAL_VIDEO_MODEL_OPTIONS, FLUX_3_TEXT_TO_IMAGE_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, MUSE_VIDEO_2_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID, SEEDREAM_55_MODEL_ID, WAN_VISION_ENHANCER_MODEL_ID } from '../../services/modelConfig';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../../services/recraftConfig';
import { SEEDREAM_55_VOLCENGINE_MODEL_ID } from '../../services/seedream55Config';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../../services/promptBarSettingsView';
import { Tool, type ApiProviderId, type AppMode, type CanvasImage, type CanvasMediaType, type FalQueueJob, type FluxImageBoundingBox, type GenerationInputs, type Path } from '../../types';
import { useFalSettings, type UseFalSettingsResult } from '../useFalSettings';
import { useGeneration } from '../useGeneration';
import { useNodeFalSettings } from '../useNodeFalSettings';
import { useSelectionState } from '../useSelectionState';

const { outbound, stop, upload } = vi.hoisted(() => {
  const calls: { service: string; args: unknown[] }[] = [];
  return {
    outbound: calls,
    stop: (service: string) => (...args: unknown[]) => {
      calls.push({ service, args });
      return Promise.reject(new Error('Stopped before the network'));
    },
    upload: (...args: unknown[]) => {
      calls.push({ service: 'upload', args });
      return Promise.resolve('https://example.com/uploaded.mp4');
    },
  };
});

vi.mock('../../services/falService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/falService')>(),
  generateImage: stop('fal text'),
  generateImageEdit: stop('fal edit'),
  generateImageToVideo: stop('fal video'),
  upscaleCrystalImage: stop('fal crystal'),
  upscaleSeedvrImage: stop('fal seedvr'),
  layerizeSeedream55Image: stop('fal layerize'),
  runNanoBanana3: stop('fal nano banana 3'),
  uploadVideoToFal: upload,
}));
vi.mock('../../services/geminiService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/geminiService')>(),
  generateImage: stop('google text'),
  generateImageEdit: stop('google edit'),
}));
vi.mock('../../services/tokenHubImageService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/tokenHubImageService')>(),
  generateTokenHubImage: stop('tokenhub text'),
  generateTokenHubImageEdit: stop('tokenhub edit'),
}));
vi.mock('../../services/tokenHubNanoBananaService', () => ({
  generateTokenHubNanoBanana: stop('tokenhub nano banana text'),
  generateTokenHubNanoBananaEdit: stop('tokenhub nano banana edit'),
}));
vi.mock('../../services/seedream55VolcengineService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/seedream55VolcengineService')>(),
  generateVolcengineSeedream55Image: stop('volcengine image'),
  layerizeVolcengineSeedream55Image: stop('volcengine layerize'),
}));
vi.mock('../../services/volcengineService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/volcengineService')>(),
  generateSeedanceVideo: stop('volcengine video'),
}));
vi.mock('../../services/jimengCanvasGeneration', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/jimengCanvasGeneration')>(),
  runJimengCanvasGeneration: stop('jimeng'),
}));
vi.mock('../../services/qianwenHappyWan', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/qianwenHappyWan')>(),
  generateQianwenHappyWan: stop('qianwen'),
}));
vi.mock('../../services/moonshotIntentService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/moonshotIntentService')>(),
  extractHeygenClipIntent: async () => ({ startTime: 1, endTime: 4 }),
}));

const mediaItem = (id: string, mediaType: CanvasMediaType = 'image'): CanvasImage => {
  const element = document.createElement(mediaType === 'video' ? 'video' : 'img') as HTMLImageElement | HTMLVideoElement;
  element.id = id;
  if (mediaType === 'video') Object.defineProperty(element, 'duration', { value: 6 });
  const [extension, type] = { image: ['png', 'image/png'], video: ['mp4', 'video/mp4'], audio: ['mp3', 'audio/mpeg'] }[mediaType];
  return {
    id, element, mediaType, x: 10, y: 20, width: 320, height: 180, rotation: 0, naturalWidth: 1280, naturalHeight: 720,
    file: new File(['bytes'], `${id}.${extension}`, { type }),
    ...(mediaType === 'audio' ? { audioDuration: 5 } : {}),
    ...(mediaType === 'video' ? { videoDuration: 6 } : {}),
  };
};
const IMAGES = [
  ...['start', 'end', 'reference', 'other'].map(id => mediaItem(id)),
  ...['clip', 'clip-reference', 'other-clip'].map(id => mediaItem(id, 'video')),
  mediaItem('voice', 'audio'),
];
const stroke = (tool: Tool, color: string): Path => ({ points: [{ x: 20, y: 30 }, { x: 200, y: 120 }], color, size: 12, tool });

const BOX: FluxImageBoundingBox = { label: 'Lamp', description: 'a lamp', box: { xMin: 0.1, yMin: 0.2, xMax: 0.5, yMax: 0.9 } };

type LiveState = {
  apiProvider: ApiProviderId;
  appMode: AppMode;
  tool: Tool;
  prompt: string;
  promptPrefix: string;
  paths: Path[];
  negativePrompt: string;
  happyWanAction?: 'edit' | 'extend';
  selectedIds: string[];
  referenceIds: string[];
};

const QUIET: LiveState = {
  apiProvider: 'fal', appMode: 'CANVAS', tool: Tool.SELECTION, prompt: '', promptPrefix: '', paths: [], negativePrompt: '', selectedIds: [], referenceIds: [],
};
const BUSY: LiveState = {
  apiProvider: 'fal',
  appMode: 'ANNOTATE',
  tool: Tool.ANNOTATE,
  prompt: 'LIVE PROMPT',
  promptPrefix: 'LIVE CAMERA ',
  paths: [stroke(Tool.ANNOTATE, '#00ff00'), stroke(Tool.FREE_SELECTION, '#0000ff')],
  negativePrompt: 'LIVE NEGATIVE',
  happyWanAction: 'extend',
  selectedIds: ['other'],
  referenceIds: ['reference', 'start'],
};

const describeArgument = (key: string, value: unknown): unknown => {
  if (typeof value === 'function') return 'function';
  if (value instanceof Element) return `element ${value.id}`;
  if (value instanceof File) return `file ${value.name} ${value.size}`;
  if (value instanceof AbortSignal) return 'signal';
  return ['jobId', 'requestId', 'createdAt', 'updatedAt', 'phaseStartedAt'].includes(key) ? undefined : value;
};
const toPlain = (value: unknown): unknown => JSON.parse(JSON.stringify(value, describeArgument));

const jimengModes = ['t2v', 'm2v', 'first_last_frame'].map(name => ({ name, flags: [] }));
const JIMENG_CATALOG: Parameters<typeof getJimengCanvasVideoModel>[1] = [
  ['seedance_2.0', 'seedance2.0'], ['seedance_2.0_fast', 'seedance2.0fast'], ['seedance_2.5', 'seedance2.5'],
].map(([model, alias]) => ({ model, aliases: [alias], type: 'video', displayName: model, modes: jimengModes }));

const mountEditor = (live: LiveState) => {
  const errors: unknown[] = [];
  let jobs: FalQueueJob[] = [];
  const view = renderHook(() => {
    const fal = useFalSettings({ apiProvider: live.apiProvider });
    const selection = useSelectionState({ images: IMAGES, apiProvider: live.apiProvider, fal, onError: () => {}, onReferenceLimit: () => {} });
    const generation = useGeneration({
      appMode: live.appMode,
      tool: live.tool,
      prompt: live.prompt,
      promptPrefix: live.promptPrefix,
      happyWanAction: live.happyWanAction,
      apiProvider: live.apiProvider,
      tokenHubSeedanceEnabled: true,
      fal,
      selection: { ...selection, selectedImageIds: live.selectedIds, primaryImageId: live.selectedIds[0] ?? null, referenceImageIds: live.referenceIds },
      images: IMAGES,
      paths: live.paths,
      videoNegativePrompt: live.negativePrompt,
      setError: message => { if (message) errors.push(message); },
      setIsLoading: () => {},
      setFalJobs: next => { jobs = typeof next === 'function' ? next(jobs) : next; },
      setState: () => {},
      setToastMessage: () => {},
      setTool: () => {},
      resolveJimengCanvasVideoModel: version => getJimengCanvasVideoModel(version, JIMENG_CATALOG),
      requestJimengCanvasApproval: async () => 'approve',
    });
    return { fal, generation };
  });
  const send = async (inputs: GenerationInputs) => {
    outbound.length = 0;
    errors.length = 0;
    jobs = [];
    await act(() => view.result.current.generation.handleGenerate(inputs));
    return {
      requests: outbound.map(call => toPlain(call)),
      saved: jobs.map(({ prompt, modelId, modelLabel, provider, retryInputs }) => toPlain({ prompt, modelId, modelLabel, provider, retryInputs })),
      errors: [...errors],
    };
  };
  return { ...view, send };
};

const readFooterControls = (fal: UseFalSettingsResult) => expandSettingControls(buildPromptBarModelControls(buildFooterPromptBarControlsInput({
  apiProvider: 'fal',
  tokenHubSeedanceEnabled: true,
  fal,
  flux3: { onFlux3DurationChange: fal.handleFlux3DurationChange, onFlux3KeyframeTimingChange: () => {} },
  hasFirstFrameImage: false,
  nanoBanana3Prompt: '',
  nanoBanana3HasCanvasVideo: false,
  ideogram46HasMask: false,
  isLoading: false,
  shouldValidateFalOptions: true,
  isNumImagesInvalid: false,
})) ?? []);

const turnEveryFooterControl = (editor: ReturnType<typeof mountEditor>, { modelId, modelMode }: NodeRecipe) => {
  act(() => { editor.result.current.fal.applyGenerationSettings({ kind: modelMode === 'video' ? 'video' : 'text_to_image', prompt: '', provider: 'fal', modelId, modelMode }); });
  expect([editor.result.current.fal.falImageModelId, editor.result.current.fal.falVideoModelId]).toContain(modelId);
  const before = readFooterControls(editor.result.current.fal);
  before.forEach(({ id }) => {
    const control = readFooterControls(editor.result.current.fal).find(candidate => candidate.id === id);
    const choice = control?.options.filter(option => !option.disabled && option.value !== 'placeholder' && option.value !== control.value).at(-1);
    if (control && choice) act(() => { control.apply(choice.value); });
  });
};

type Wires = readonly (readonly [itemId: string, port: NodeInputPortId])[];

const toNode = (recipe: NodeRecipe): ProducingNode => ({ id: 'node', kind: 'generate', recipe });

const buildPlan = (node: ProducingNode, wires: Wires) => {
  const edges: GraphEdge[] = wires.map(([itemId, port], index) => wire(`w${index}`, { nodeId: 'source', itemId }, 'node', port, index));
  return buildNodeRunInputs(deriveGraphView(IMAGES, graphOf({ nodes: [node], edges })), 'node', IMAGES);
};

const planOf = (node: ProducingNode, wires: Wires) => {
  const plan = buildPlan(node, wires);
  if (plan.ok === false) throw new Error(JSON.stringify(plan.reason));
  return plan.inputs;
};

const pickInputIds = ({
  primaryImageId, videoLastFrameImageId, sourceVideoId, sourceAudioId, referenceImageIds, referenceVideoIds, referenceAudioIds,
}: GenerationInputs) => ({
  primaryImageId, videoLastFrameImageId, sourceVideoId, sourceAudioId, referenceImageIds, referenceVideoIds, referenceAudioIds,
});

const SINGLE_INPUTS: Partial<Record<NodeInputPortId, string>> = { source: 'start', start: 'start', end: 'end', sourceVideo: 'clip', sourceAudio: 'voice' };

const requiredWires = (recipe: NodeRecipe): Wires => {
  if (recipe.modelId === GROK_IMAGINE_VIDEO_MODEL_ID) return [['start', 'start']];
  return getRecipePorts(recipe).flatMap(({ id, required }): Wires => {
    if (!required) return [];
    if (id !== 'references') return [[SINGLE_INPUTS[id] ?? 'start', id]];
    return ['edit', 'extend'].includes(recipe.options.seedance2Variant ?? '') ? [['clip-reference', id]] : [['reference', id], ['end', id]];
  });
};

const richWires = (recipe: NodeRecipe): Wires => {
  const ports = new Set(getRecipePorts(recipe).map(({ id }) => id));
  const action = recipe.options.happyWan?.action;
  if (action === 'edit') return [['clip', 'sourceVideo'], ['reference', 'references'], ['voice', 'references']];
  if (action === 'extend') return [['clip', 'sourceVideo']];
  if (recipe.modelId === GROK_IMAGINE_VIDEO_MODEL_ID) return [['clip', 'sourceVideo']];
  if (ports.has('source')) return [['start', 'source'], ...(ports.has('references') ? [['reference', 'references'] as const] : [])];
  if (ports.has('start') && ports.has('end')) return [['start', 'start'], ['end', 'end']];
  if (ports.has('start')) return [['start', 'start']];
  return requiredWires(recipe);
};

const toRecipe = (modelId: string, modelMode: NodeRecipe['modelMode'], options: NodeRecipe['options'] = {}, provider: NodeRecipe['provider'] = 'fal'): NodeRecipe => ({
  provider, modelId, modelMode, prompt: 'A red fox', options,
});

const ROWS = [
  ...IMAGE_CASES.map(({ name, modelId, options }) => ({ name, recipe: toRecipe(modelId, 'image', options) })),
  ...VIDEO_CASES.map(({ name, modelId, options }) => ({ name, recipe: toRecipe(modelId, 'video', options) })),
  { name: 'Google', recipe: toRecipe(NANO_BANANA_PRO_EDIT_MODEL_ID, 'image', { aspectRatioSelection: '16:9' }, 'google') },
  { name: 'Google without a known model', recipe: toRecipe('gemini', 'image', {}, 'google') },
].flatMap(row => [
  { ...row, wiring: 'required inputs', wires: requiredWires(row.recipe) },
  { ...row, wiring: 'more inputs', wires: richWires(row.recipe) },
]);

const expectIndependent = async (recipe: NodeRecipe, inputs: GenerationInputs) => {
  const quiet = mountEditor(QUIET);
  const expected = await quiet.send(inputs);
  expect(expected.requests.length).toBeGreaterThan(0);
  expect(expected.errors.map(error => JSON.stringify(error)).filter(message => !message.includes('Stopped before the network'))).toEqual([]);

  const busy = mountEditor(BUSY);
  turnEveryFooterControl(busy, recipe.provider === 'google' ? toRecipe(NANO_BANANA_PRO_EDIT_MODEL_ID, 'image') : recipe);
  expect(await busy.send(inputs)).toEqual(expected);

  const elsewhere = mountEditor({ ...BUSY, apiProvider: recipe.provider === 'google' ? 'fal' : 'google', happyWanAction: 'edit' });
  turnEveryFooterControl(elsewhere, toRecipe(recipe.modelMode === 'video' ? GPT_IMAGE_26_MODEL_ID : FLUX_3_VIDEO_MODEL_ID, recipe.modelMode === 'video' ? 'image' : 'video'));
  expect(await elsewhere.send(inputs)).toEqual(expected);
  return expected;
};

describe('a node run', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(ROWS)('$name with $wiring ignores the canvas and the footer', async ({ recipe, wires }) => {
    await expectIndependent(recipe, planOf(toNode(recipe), wires));
  });

  it.each(ROWS.filter(({ recipe }) => recipe.provider !== 'google'))('$name with $wiring sends every choice its controls show', async ({ recipe, wires }) => {
    const inputs = planOf(toNode(recipe), wires);
    const onChange = vi.fn<(next: NodeRecipe) => void>();
    const settings = renderHook(props => useNodeFalSettings({
      ...props, prompt: recipe.prompt, ids: pickInputIds(inputs), tokenHubSeedanceEnabled: true, onChange,
    }), { initialProps: { recipe } });
    const readControls = () => {
      const { controlsInput } = settings.result.current;
      return controlsInput ? expandSettingControls(buildPromptBarModelControls(controlsInput) ?? []) : [];
    };
    const editor = mountEditor(QUIET);
    const base = await editor.send(inputs);
    const choices = readControls().filter(control => !control.disabled).flatMap(({ id, options, value: shown }) => (
      options.filter(({ disabled, value }) => !disabled && value !== 'placeholder' && value !== shown).map(({ value }) => ({ id, value }))
    ));
    for (const { id, value } of choices) {
      settings.rerender({ recipe });
      onChange.mockClear();
      act(() => { readControls().find(control => control.id === id)?.apply(value); });
      act(() => { settings.result.current.flush(); });
      expect(onChange, `${id}=${value}`).toHaveBeenCalledTimes(1);
      const [written] = onChange.mock.calls[0];
      settings.rerender({ recipe: written });
      const plan = buildPlan(toNode(written), wires);
      if (plan.ok === false) expect(['input_required', 'video_required'], `${id}=${value}`).toContain(plan.reason.code);
      else expect((await editor.send(plan.inputs)).requests, `${id}=${value}`).not.toEqual(base.requests);
    }
  });

  it('sends its own saved strokes, not the ones on the canvas', async () => {
    const recipe: NodeRecipe = {
      ...toRecipe(GPT_IMAGE_26_MODEL_ID, 'image'),
      extras: { editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: [stroke(Tool.ANNOTATE, '#ff0000')], editPathSpace: 'picture', drawnOn: { strokes: { itemId: 'start' } } },
    };
    const { requests } = await expectIndependent(recipe, planOf(toNode(recipe), [['start', 'source']]));
    expect(requests).toMatchObject([{ args: [{ tool: Tool.ANNOTATE, paths: [{ color: '#ff0000' }] }, {}] }]);
  });

  it.each([SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID])('splits a picture into layers with %s alone', async modelId => {
    const recipe = toRecipe(modelId, 'image');
    await expectIndependent(recipe, planOf({ id: 'node', kind: 'imageTool', tool: 'layerize', recipe }, [['start', 'source']]));
  });

  it('sends the aspect ratio of a saved Google picture', async () => {
    const recipe = toRecipe(NANO_BANANA_PRO_EDIT_MODEL_ID, 'image', { aspectRatioSelection: '16:9' }, 'google');
    const { requests } = await mountEditor(BUSY).send(planOf(toNode(recipe), []));
    expect(requests).toEqual([{ service: 'google text', args: ['A red fox', { aspectRatio: '16:9' }] }]);
  });

  it.each<[string, NodeRecipe, Wires, object]>([
    ['colors', toRecipe(RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID, 'image', { recraftColors: [{ r: 1, g: 2, b: 3 }] }), [], {
      recraftRunSettings: expect.objectContaining({ colors: [{ r: 1, g: 2, b: 3 }] }),
    }],
    ['image boxes', toRecipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID, 'image', { fluxImageBoundingBoxes: [BOX] }), [], {
      flux3ImageRunSettings: expect.objectContaining({ boundingBoxes: [BOX] }),
    }],
    ['keyframe times', toRecipe(FLUX_3_VIDEO_MODEL_ID, 'video', {
      flux3Variant: 'keyframes', flux3Duration: '10', flux3KeyframeTimings: [{ imageId: 'reference', timestampSeconds: 0 }, { imageId: 'end', timestampSeconds: 4 }],
    }), [['reference', 'references'], ['end', 'references']], { flux3KeyframeTimestampsSeconds: [0, 4] }],
  ])('sends %s that have no list of choices', async (_name, recipe, wires, sent) => {
    const { requests } = await expectIndependent(recipe, planOf(toNode(recipe), wires));
    expect(requests).toMatchObject([{ args: expect.arrayContaining([expect.objectContaining(sent)]) }]);
  });

  it('sends its own negative prompt', async () => {
    const recipe = toRecipe(WAN_VISION_ENHANCER_MODEL_ID, 'video', { negativePrompt: 'blur' });
    const { requests } = await expectIndependent(recipe, planOf(toNode(recipe), [['clip', 'sourceVideo']]));
    expect(requests.at(-1)).toMatchObject({ args: ['A red fox', null, { negativePrompt: 'blur' }] });
  });

  it.each([
    ['settings', FLUX_3_VIDEO_MODEL_ID, 'video', []],
    ['strokes', GPT_IMAGE_26_MODEL_ID, 'image', [['start', 'source']]],
    ['negative prompt', WAN_VISION_ENHANCER_MODEL_ID, 'video', [['clip', 'sourceVideo']]],
  ] as const)('would pick up the live %s if it sent only what the recipe names', async (_name, modelId, modelMode, wires) => {
    const recipe = toRecipe(modelId, modelMode);
    const { kind, prompt, provider, ...rest } = planOf(toNode(recipe), wires);
    const bare: GenerationInputs = { kind, prompt, provider, modelId, modelMode, ...pickInputIds({ kind, prompt, provider, ...rest }) };
    const quiet = await mountEditor(QUIET).send(bare);
    const busy = mountEditor(BUSY);
    turnEveryFooterControl(busy, recipe);
    expect((await busy.send(bare)).requests).not.toEqual(quiet.requests);
  });

  it.each([
    ...FAL_IMAGE_MODEL_OPTIONS.map(({ value }) => [value, 'image', 'video'] as const),
    ...FAL_VIDEO_MODEL_OPTIONS.map(({ value }) => [value, 'video', 'image'] as const),
  ])('refuses %s for the wrong kind of result, and never another model in its place', async (modelId, ownMode, wrongMode) => {
    expect(buildPlan(toNode(toRecipe(modelId, ownMode)), [])).not.toMatchObject({ reason: { code: 'unknown_model' } });
    expect(buildPlan(toNode(toRecipe(modelId, wrongMode)), [])).toMatchObject({ ok: false, reason: { code: 'unknown_model', modelId } });

    const provider = getRecipeProvider({ provider: 'fal', modelId });
    const sent = await mountEditor(BUSY).send({
      kind: wrongMode === 'video' ? 'video' : 'text_to_image', prompt: 'A red fox', provider, modelId, modelMode: wrongMode, primaryImageId: 'start',
    });
    expect(sent.saved.filter(job => JSON.stringify(job).includes(modelId) === false)).toEqual([]);
    if (sent.requests.length === 0) expect(sent.errors.length).toBeGreaterThan(0);
    else expect(sent.saved).not.toEqual([]);
  });

  it.each([
    ['an image model in a video run', { kind: 'video', modelMode: 'video', provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID }],
    ['a video model in an image run', { kind: 'text_to_image', modelMode: 'image', provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID }],
    ['a model nobody knows', { kind: 'text_to_image', modelMode: 'image', provider: 'fal', modelId: 'fal-ai/not-a-model' }],
    ['another video model under Volcengine', { kind: 'video', modelMode: 'video', provider: 'volcengine', modelId: FLUX_3_VIDEO_MODEL_ID }],
    ['another video model under Jimeng', { kind: 'video', modelMode: 'video', provider: 'jimeng', modelId: FLUX_3_VIDEO_MODEL_ID }],
  ] as const)('sends nothing for %s', async (_name, request) => {
    const { requests, saved, errors } = await mountEditor(BUSY).send({ ...request, prompt: 'A red fox', primaryImageId: 'start' });
    expect({ requests, saved, errors }).toEqual({ requests: [], saved: [], errors: [{ key: 'generation.modelMismatch' }] });
  });

  it.each([
    ['a Krea endpoint', { kind: 'text_to_image', provider: 'fal', modelId: 'krea/v3/edit' }],
    ['an old Recraft id', { kind: 'text_to_image', provider: 'fal', modelId: 'fal-ai/recraft/v4/pro/text-to-image' }],
    ['a Flux 3 video without a saved mode', { kind: 'video', provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID }],
    ['Volcengine without a model', { kind: 'video', modelMode: 'video', provider: 'volcengine' }],
    ['Jimeng without a model', { kind: 'video', modelMode: 'video', provider: 'jimeng' }],
  ] as const)('still runs %s', async (_name, request) => {
    const { requests, errors } = await mountEditor(QUIET).send({ ...request, prompt: 'A red fox', primaryImageId: 'start', referenceImageIds: ['reference'] });
    expect(errors).not.toContainEqual({ key: 'generation.modelMismatch' });
    expect(requests.length).toBeGreaterThan(0);
  });

  it('merges selected image and audio references in live Muse Video 2 Continue runs and rejects extra selected videos', async () => {
    const withRefs = mountEditor({
      ...QUIET,
      prompt: 'Continue @Video1 with @Image1 and @Audio1',
      selectedIds: ['clip', 'reference', 'voice'],
    });
    act(() => {
      withRefs.result.current.fal.handleModelModeChange('video');
      withRefs.result.current.fal.handleFalModelChange(MUSE_VIDEO_2_MODEL_ID);
      withRefs.result.current.fal.handleMuseVideo2VariantChange('continue');
    });
    outbound.length = 0;
    await act(() => withRefs.result.current.generation.handleGenerate());
    expect(toPlain(outbound.at(-1))).toMatchObject({
      service: 'fal video',
      args: [
        'Continue @Video1 with @Image1 and @Audio1',
        null,
        {
          modelId: MUSE_VIDEO_2_MODEL_ID,
          museVideo2Variant: 'continue',
          sourceVideoUrl: 'https://example.com/uploaded.mp4',
          referenceImages: ['element reference'],
          referenceAudios: ['file voice.mp3 5'],
        },
      ],
    });

    const withExtraVideo = mountEditor({
      ...QUIET,
      prompt: 'Continue @Video1',
      selectedIds: ['clip', 'clip-reference'],
    });
    act(() => {
      withExtraVideo.result.current.fal.handleModelModeChange('video');
      withExtraVideo.result.current.fal.handleFalModelChange(MUSE_VIDEO_2_MODEL_ID);
      withExtraVideo.result.current.fal.handleMuseVideo2VariantChange('continue');
    });
    outbound.length = 0;
    await act(() => withExtraVideo.result.current.generation.handleGenerate());
    expect(outbound).toEqual([]);
  });
});
