import { describe, expect, it } from 'vitest';
import { Tool, type CanvasImage, type GenerationInputs, type Path } from '../../../types';
import { resolveHappyWanSettings, HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID } from '../../happyWanConfig';
import { IDEOGRAM_46_MODEL_ID } from '../../ideogram46Config';
import { KLING_V4_VIDEO_MODEL_ID } from '../../klingV4Config';
import { KLING_V45_VIDEO_MODEL_ID } from '../../klingV45Config';
import { MUSE_VIDEO_2_MODEL_ID } from '../../museVideo2Config';
import {
  CRYSTAL_UPSCALER_MODEL_ID, FAL_SEEDANCE_2_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID, VEO_31_IMAGE_TO_VIDEO_MODEL_ID, WAN_ANIMATE_MODEL_ID,
} from '../../modelConfig';
import { NANO_BANANA_3_MODEL_ID, resolveNanoBanana3Settings } from '../../nanoBanana3Config';
import { SEEDREAM_55_JIMENG_CANVAS_MODEL_ID, SEEDREAM_55_MODEL_ID } from '../../seedream55Config';
import { TOKENHUB_GPT_IMAGE_25_MODEL_ID } from '../../tokenHubGptImage25Config';
import { deriveGraphView } from '../deriveGraph';
import { buildNodeRunInputs, completeRecipe, type NodeRunPlan } from '../recipe';
import type { GraphEdge, GraphNode, NodeInputPortId, NodeRecipe, ProducingNode } from '../types';
import { generateNode, graphOf, imageRecipe, item, made, wire } from './fixtures';

const IMAGES: readonly CanvasImage[] = [
  ...['a', 'b', 'c'].map(id => item(id)),
  ...['clip', 'clip2'].map(id => item(id, { mediaType: 'video' })),
  item('voice', { mediaType: 'audio' }),
];
const STROKE: Path = { points: [{ x: 1, y: 2 }, { x: 3, y: 4 }], color: '#ff0000', size: 8, tool: Tool.ANNOTATE };

const SMART = { seedance2Variant: 'smart' } as const;

type Wires = readonly (readonly [itemId: string, port: NodeInputPortId])[];

const recipe = (modelId: string, overrides: Partial<NodeRecipe> = {}): NodeRecipe => ({
  provider: 'fal', modelId, modelMode: 'image', prompt: 'A red fox', options: {}, ...overrides,
});
const video = (modelId: string, options: NodeRecipe['options'] = {}, overrides: Partial<NodeRecipe> = {}): NodeRecipe => (
  recipe(modelId, { modelMode: 'video', options, ...overrides })
);
const edgesOf = (wires: Wires): GraphEdge[] => wires.map(([itemId, port], index) => (
  wire(`wire-${index}`, { nodeId: `source-${itemId}`, itemId }, 'node', port, index)
));
const planOfNode = (node: ProducingNode, wires: Wires = [], images = IMAGES): NodeRunPlan => (
  buildNodeRunInputs(deriveGraphView(images, graphOf({ nodes: [node], edges: edgesOf(wires) })), 'node', images)
);
const planOf = (nodeRecipe: NodeRecipe, wires: Wires = [], images = IMAGES): NodeRunPlan => (
  planOfNode(generateNode('node', { recipe: nodeRecipe }), wires, images)
);
const inputsOf = (plan: NodeRunPlan): GenerationInputs => {
  if (plan.ok === false) throw new Error(JSON.stringify(plan.reason));
  return plan.inputs;
};
const reasonOf = (plan: NodeRunPlan) => {
  if (plan.ok === true) throw new Error('The plan runs');
  return plan.reason;
};

describe('run inputs', () => {
  it('puts image roles in their fields and keeps the wire order', () => {
    const plan = planOf(recipe(GPT_IMAGE_26_MODEL_ID), [['c', 'references'], ['a', 'source'], ['b', 'references'], ['a', 'references']]);
    expect(inputsOf(plan)).toMatchObject({ kind: 'image_edit', primaryImageId: 'a', referenceImageIds: ['c', 'b'] });
    expect(plan).toMatchObject({ ok: true, inputItemIds: ['a', 'c', 'b'] });
  });

  it('puts frames and each kind of reference in their fields', () => {
    expect(inputsOf(planOf(video(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { seedance2Variant: 'smart' }), [['b', 'end'], ['a', 'start']]))).toMatchObject({
      kind: 'video', primaryImageId: 'a', videoLastFrameImageId: 'b', referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [],
    });
    const references = inputsOf(planOf(video(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { seedance2Variant: 'reference' }), [
      ['voice', 'references'], ['clip', 'references'], ['b', 'references'], ['clip2', 'references'], ['a', 'references'],
    ]));
    expect(references).toMatchObject({
      referenceImageIds: ['b', 'a'], referenceVideoIds: ['clip', 'clip2'], referenceAudioIds: ['voice'], elementImageIds: [],
    });
    expect(references).not.toHaveProperty('primaryImageId');
  });

  it('puts the source video and voice in their fields', () => {
    expect(inputsOf(planOf(video(HEYGEN_V3_LIPSYNC_MODEL_ID), [['clip', 'sourceVideo'], ['voice', 'sourceAudio']]))).toMatchObject({
      sourceVideoId: 'clip', sourceAudioId: 'voice',
    });
  });

  it('sends an edited Grok video in both fields the run path reads', () => {
    expect(inputsOf(planOf(video(GROK_IMAGINE_VIDEO_MODEL_ID), [['clip', 'sourceVideo']]))).toMatchObject({ primaryImageId: 'clip', sourceVideoId: 'clip' });
  });

  it.each([
    ['fal', video(FAL_SEEDANCE_2_VIDEO_MODEL_ID, SMART), 'falOptions'],
    ['volcengine', video(SEEDANCE_2_VIDEO_MODEL_ID, SMART), 'volcengineOptions'],
    ['volcengine', video(SEEDANCE_2_VIDEO_MODEL_ID, { ...SMART, seedance2VolcengineModel: 'tokenhub20' }), 'volcengineOptions'],
    ['jimeng', video(JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, SMART), 'jimengOptions'],
    ['tokenhub', recipe(TOKENHUB_GPT_IMAGE_25_MODEL_ID), 'falOptions'],
    ['qianwen', video(QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID), 'falOptions'],
    ['google', recipe('anything', { provider: 'google' }), 'falOptions'],
  ] as const)('sends %s settings where the run path reads them', (provider, nodeRecipe, field) => {
    const inputs = inputsOf(planOf(nodeRecipe));
    expect(inputs.provider).toBe(provider);
    expect((['falOptions', 'volcengineOptions', 'jimengOptions'] as const).filter(key => inputs[key])).toEqual([field]);
  });

  it('always names the Google model, so the footer model cannot choose the aspect ratio', () => {
    expect(inputsOf(planOf(recipe('some-old-model', { provider: 'google', options: { aspectRatioSelection: '16:9' } })))).toMatchObject({
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID, falOptions: { aspectRatioSelection: 'default' },
    });
  });

  it('passes saved markings through and sends neutral ones otherwise', () => {
    const extras = { editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: [STROKE], editPathSpace: 'picture', originalSourceImageId: 'first' } as const;
    expect(inputsOf(planOf(recipe(GPT_IMAGE_26_MODEL_ID, { extras: { ...extras, editPaths: [STROKE], drawnOn: { strokes: { itemId: 'a' } } } }), [['a', 'source']]))).toMatchObject(extras);
    expect(inputsOf(planOf(recipe(GPT_IMAGE_26_MODEL_ID), [['a', 'source']]))).toMatchObject({
      editAppMode: 'CANVAS', editTool: Tool.SELECTION, editPaths: [], editPathSpace: 'picture',
    });
  });

  it('leaves the space of old canvas markings unnamed, so the run path converts them', () => {
    expect(inputsOf(planOf(recipe(GPT_IMAGE_26_MODEL_ID, { extras: { editPaths: [STROKE] } }), [['a', 'source']]))).not.toHaveProperty('editPathSpace');
  });

  it('keeps an Ideogram context box', () => {
    const box = { xMin: 0, yMin: 64, xMax: 1024, yMax: 1088 };
    const options: NodeRecipe['options'] = { ideogram46EditPrecision: 'high', ideogram46ContextWindow: 'box', ideogram46ContextWindowBox: box };
    expect(inputsOf(planOf(recipe(IDEOGRAM_46_MODEL_ID, { options }), [['a', 'source']])).falOptions).toMatchObject(options);
  });

  it('reads the Happy Wan action from the prompt and the wires', () => {
    const run = (prompt: string, wires: Wires) => inputsOf(planOf(video(HAPPY_WAN_VIDEO_MODEL_ID, { happyWan: resolveHappyWanSettings(undefined) }, { prompt }), wires)).falOptions?.happyWan?.action;
    expect(run('A fox runs', [])).toBe('generate');
    expect(run('Extend this video with a sunset', [['clip', 'sourceVideo']])).toBe('extend');
    expect(run('Make the fox blue', [['clip', 'sourceVideo']])).toBe('edit');
  });

  it('freezes the inputs and signs them by content', () => {
    const plan = planOf(recipe(GPT_IMAGE_26_MODEL_ID, { extras: { editPaths: [STROKE] } }), [['a', 'source']]);
    const inputs = inputsOf(plan);
    expect([inputs, inputs.falOptions, inputs.editPaths?.[0].points[0]].every(Object.isFrozen)).toBe(true);
    expect(planOf(recipe(GPT_IMAGE_26_MODEL_ID, { extras: { editPaths: [STROKE] } }), [['a', 'source']])).toEqual(plan);
    const signatureOf = (nodeRecipe: NodeRecipe, wires: Wires) => {
      const candidate = planOf(nodeRecipe, wires);
      return candidate.ok && candidate.signature;
    };
    const base = signatureOf(recipe(GPT_IMAGE_26_MODEL_ID), [['a', 'source']]);
    expect(signatureOf(recipe(GPT_IMAGE_26_MODEL_ID), [['b', 'source']])).not.toBe(base);
    expect(signatureOf(recipe(GPT_IMAGE_26_MODEL_ID, { options: { numImages: 3 } }), [['a', 'source']])).not.toBe(base);
    expect(signatureOf(recipe(GPT_IMAGE_26_MODEL_ID, { options: { klingV4Duration: '9' } }), [['a', 'source']])).toBe(base);
  });
});

describe('what a wire delivers', () => {
  const sourceOf = (nodes: GraphNode[], edges: GraphEdge[], images: readonly CanvasImage[]) => (
    buildNodeRunInputs(deriveGraphView(images, graphOf({ nodes, edges })), 'node', images)
  );
  const target = generateNode('node', { recipe: recipe(GPT_IMAGE_26_MODEL_ID) });

  it('follows the picked result, and stays on a pinned one', () => {
    const images = [made('old', imageRecipe(), { addedAt: 1 }), made('new', imageRecipe(), { addedAt: 900_000 })];
    const maker = generateNode('maker', { pickedItemId: 'new' });
    const run = (from: GraphEdge['from']) => buildNodeRunInputs(deriveGraphView(images, graphOf({
      nodes: [maker, target],
      edges: [wire('w', from, 'node', 'source')],
      runs: { maker: [{ runId: 'r1', itemIds: ['old', 'new'], signature: '', at: 1 }] },
    })), 'node', images);
    expect(inputsOf(run({ nodeId: 'maker' }))).toMatchObject({ primaryImageId: 'new' });
    expect(inputsOf(run({ nodeId: 'maker', itemId: 'old' }))).toMatchObject({ primaryImageId: 'old' });
  });

  it('blocks a wire whose item is gone or whose node has no result yet', () => {
    const gone = planOf(recipe(GPT_IMAGE_26_MODEL_ID), [['deleted', 'source']]);
    expect(gone).toMatchObject({ ok: false, reason: { code: 'input_missing', port: 'source' }, blockedPort: 'source' });
    const waiting = sourceOf([generateNode('maker'), target], [wire('w', { nodeId: 'maker' }, 'node', 'source')], []);
    expect(waiting).toMatchObject({ ok: false, reason: { code: 'input_waiting', port: 'source' } });
    const empty = sourceOf([{ id: 'slot', kind: 'media', itemId: null, accepts: 'image' }, target], [wire('w', { nodeId: 'slot' }, 'node', 'source')], []);
    expect(empty).toMatchObject({ ok: false, reason: { code: 'input_empty', port: 'source' } });
  });

  it('puts wired text before the typed prompt, and uses either one alone', () => {
    const typed = (prompt: string): ProducingNode => generateNode('node', { recipe: recipe(GPT_IMAGE_26_MODEL_ID, { prompt }) });
    const run = (text: string, prompt: string) => sourceOf([{ id: 'words', kind: 'text', text }, typed(prompt)], [wire('w', { nodeId: 'words' }, 'node', 'prompt')], []);
    expect(inputsOf(run('A blue owl\n', ' At night')).prompt).toBe('A blue owl\n\nAt night');
    expect(inputsOf(run('A blue owl', '  ')).prompt).toBe('A blue owl');
    expect(inputsOf(run(' ', 'At night')).prompt).toBe('At night');
    expect(reasonOf(run('', ''))).toEqual({ code: 'prompt_required' });
    const drafts: GraphNode = { id: 'words', kind: 'aiText', instruction: '', llmModelId: '', drafts: ['one', 'two'], pickedDraft: 1 };
    expect(inputsOf(sourceOf([drafts, typed('')], [wire('w', { nodeId: 'words' }, 'node', 'prompt')], [])).prompt).toBe('two');
    expect(reasonOf(sourceOf([{ ...drafts, drafts: [], pickedDraft: 0 }, target], [wire('w', { nodeId: 'words' }, 'node', 'prompt')], []))).toEqual({
      code: 'input_waiting', port: 'prompt',
    });
  });
});

describe('image tools', () => {
  const tool = (kind: 'upscale' | 'layerize' | 'removeBackground', nodeRecipe?: NodeRecipe): ProducingNode => ({
    id: 'node', kind: 'imageTool', tool: kind, ...(nodeRecipe ? { recipe: nodeRecipe } : {}),
  });
  const nanoBanana3 = (mode: 'upsample' | 'layers') => recipe(NANO_BANANA_3_MODEL_ID, {
    prompt: '', options: { nanoBanana3: { ...resolveNanoBanana3Settings(undefined), mode } },
  });

  it('runs upscalers and layer tools without a prompt', () => {
    const source: Wires = [['a', 'source']];
    expect(inputsOf(planOfNode(tool('upscale', recipe(CRYSTAL_UPSCALER_MODEL_ID, { prompt: '' })), source)).kind).toBe('upscale');
    expect(inputsOf(planOfNode(tool('upscale', nanoBanana3('upsample')), source)).kind).toBe('upscale');
    expect(inputsOf(planOfNode(tool('layerize', nanoBanana3('layers')), source)).kind).toBe('layerize');
    expect(inputsOf(planOfNode(tool('layerize', recipe(SEEDREAM_55_MODEL_ID)), source)).kind).toBe('layerize');
  });

  it('blocks a tool its model cannot do', () => {
    expect(reasonOf(planOfNode(tool('layerize', recipe(SEEDREAM_55_JIMENG_CANVAS_MODEL_ID)), [['a', 'source']]))).toEqual({ code: 'unsupported_tool', tool: 'layerize' });
    expect(reasonOf(planOfNode(tool('upscale', recipe(GPT_IMAGE_26_MODEL_ID)), [['a', 'source']]))).toEqual({ code: 'unsupported_tool', tool: 'upscale' });
  });

  it('removes a background without a model and needs an image', () => {
    expect(planOfNode(tool('removeBackground'), [['a', 'source']])).toMatchObject({ ok: true, backgroundItemId: 'a', inputItemIds: ['a'] });
    expect(reasonOf(planOfNode(tool('removeBackground'), []))).toEqual({ code: 'input_required', port: 'source' });
  });
});

describe('runs that stay blocked', () => {
  it.each<[string, NodeRecipe, Wires, object]>([
    ['a retired model', video(WAN_ANIMATE_MODEL_ID), [], { code: 'retired_model', modelId: WAN_ANIMATE_MODEL_ID }],
    ['a retired Veo model', video(VEO_31_IMAGE_TO_VIDEO_MODEL_ID), [], { code: 'retired_model', modelId: VEO_31_IMAGE_TO_VIDEO_MODEL_ID }],
    ['an unknown model', recipe('fal-ai/not-a-model'), [], { code: 'unknown_model', modelId: 'fal-ai/not-a-model' }],
    ['an empty prompt', recipe(GPT_IMAGE_26_MODEL_ID, { prompt: '  ' }), [], { code: 'prompt_required' }],
    ['references without a source', recipe(GPT_IMAGE_26_MODEL_ID), [['a', 'references']], { code: 'input_required', port: 'source' }],
    ['a missing required input', video(HEYGEN_V3_LIPSYNC_MODEL_ID), [['clip', 'sourceVideo']], { code: 'input_required', port: 'sourceAudio' }],
    ['an end frame alone', video(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { seedance2Variant: 'smart' }), [['a', 'end']], { code: 'input_required', port: 'start' }],
    ['Grok without media', video(GROK_IMAGINE_VIDEO_MODEL_ID), [], { code: 'input_required', port: 'start' }],
    ['Grok with both inputs', video(GROK_IMAGINE_VIDEO_MODEL_ID), [['a', 'start'], ['clip', 'sourceVideo']], { code: 'input_conflict', ports: ['start', 'sourceVideo'] }],
    ['Kling 4 frames with references', video(KLING_V4_VIDEO_MODEL_ID), [['a', 'start'], ['b', 'references']], { code: 'input_conflict', ports: ['start', 'references'] }],
    ['a Kling 4 mention beside a lone start', video(KLING_V4_VIDEO_MODEL_ID, {}, { prompt: 'Move @Image1' }), [['a', 'start']], { code: 'input_conflict', ports: ['prompt', 'start'] }],
    ['Happy Wan frames with references', video(HAPPY_WAN_VIDEO_MODEL_ID), [['a', 'end'], ['b', 'references']], { code: 'input_conflict', ports: ['end', 'references'] }],
    ['a voice without a picture', video(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { seedance2Variant: 'reference' }), [['voice', 'references']], { code: 'visual_required', port: 'references' }],
    ['an edit without its video', video(SEEDANCE_2_VIDEO_MODEL_ID, { seedance2Variant: 'edit' }), [['a', 'references']], { code: 'video_required', port: 'references' }],
    ['missing keyframes', video(FLUX_3_VIDEO_MODEL_ID, { flux3Variant: 'keyframes' }), [], { code: 'input_required', port: 'references' }],
  ])('names %s', (_name, nodeRecipe, wires, reason) => {
    expect(reasonOf(planOf(nodeRecipe, wires))).toEqual(reason);
  });

  it('lets Jimeng Seedance 2.5 run from a voice alone, without a prompt', () => {
    const plan = planOf(video(JIMENG_SEEDANCE_25_VIDEO_MODEL_ID, { seedance25Variant: 'reference' }, { prompt: '' }), [['voice', 'references']]);
    expect(inputsOf(plan)).toMatchObject({ prompt: '', referenceAudioIds: ['voice'] });
  });

  it('lets Kling 4.5 Preview run with an end frame alone and optional prompt, while requiring a prompt for text-to-video', () => {
    const endOnly = planOf(video(KLING_V45_VIDEO_MODEL_ID, {}, { prompt: '' }), [['a', 'end']]);
    expect(inputsOf(endOnly)).toMatchObject({ prompt: '', videoLastFrameImageId: 'a' });
    expect(reasonOf(planOf(video(KLING_V45_VIDEO_MODEL_ID, {}, { prompt: '  ' }), []))).toEqual({ code: 'prompt_required' });
  });

  it('validates Muse Video 2 generate conflicts, audio-only references, and continue source requirements', () => {
    const audioOnly = planOf(video(MUSE_VIDEO_2_MODEL_ID, { museVideo2Variant: 'generate' }, { prompt: 'Sing with @Audio1' }), [['voice', 'references']]);
    expect(inputsOf(audioOnly)).toMatchObject({ prompt: 'Sing with @Audio1', referenceAudioIds: ['voice'] });
    expect(reasonOf(planOf(video(MUSE_VIDEO_2_MODEL_ID, { museVideo2Variant: 'generate' }, { prompt: 'Go' }), [['a', 'start'], ['b', 'references']]))).toEqual({
      code: 'input_conflict',
      ports: ['start', 'references'],
    });
    expect(reasonOf(planOf(video(MUSE_VIDEO_2_MODEL_ID, { museVideo2Variant: 'continue' }, { prompt: 'Continue' }), []))).toEqual({
      code: 'input_required',
      port: 'sourceVideo',
    });
    const continueWithRefs = planOf(
      video(MUSE_VIDEO_2_MODEL_ID, { museVideo2Variant: 'continue' }, { prompt: 'Next scene @Image1 @Audio1' }),
      [['clip', 'sourceVideo'], ['a', 'references'], ['voice', 'references']],
    );
    expect(inputsOf(continueWithRefs)).toMatchObject({
      sourceVideoId: 'clip',
      referenceImageIds: ['a'],
      referenceAudioIds: ['voice'],
    });
  });

  it('names nodes that cannot run', () => {
    const view = deriveGraphView(IMAGES, graphOf({ nodes: [{ id: 'words', kind: 'text', text: 'Hi' }] }));
    expect(reasonOf(buildNodeRunInputs(view, 'words', IMAGES))).toEqual({ code: 'not_runnable' });
    expect(reasonOf(buildNodeRunInputs(view, 'nobody', IMAGES))).toEqual({ code: 'unknown_node' });
  });
});

describe('saved recipes', () => {
  it('builds the same run from a result and from its completed recipe', () => {
    const saved = imageRecipe({ kind: 'image_edit', primaryImageId: 'a', referenceImageIds: ['b'] });
    const images = [...IMAGES, made('result', saved)];
    const view = deriveGraphView(images, graphOf());
    const plan = buildNodeRunInputs(view, view.nodeIdByItemId.get('result') ?? '', images);
    expect(plan).toEqual(planOf(completeRecipe(saved), [['a', 'source'], ['b', 'references']]));
    expect(inputsOf(plan)).toMatchObject({ kind: 'image_edit', falOptions: { gptImage26Quality: 'high', numImages: 2 } });
  });
});
