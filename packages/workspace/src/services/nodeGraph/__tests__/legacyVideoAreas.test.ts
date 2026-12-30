import { describe, expect, it } from 'vitest';
import type { CanvasMediaType, VideoInputRole } from '../../../types';
import { HAPPY_WAN_ENDPOINTS, HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID } from '../../happyWanConfig';
import { KLING_V4_DEFAULTS, KLING_V4_VIDEO_MODEL_ID } from '../../klingV4Config';
import {
  FAL_SEEDANCE_25_VIDEO_MODEL_ID, FAL_SEEDANCE_2_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, INFINITALK_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, KLING_O3_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID, SYNC_LIPSYNC_MODEL_ID, VEO_31_IMAGE_TO_VIDEO_MODEL_ID, WAN_27_VIDEO_MODEL_ID,
} from '../../modelConfig';
import { deriveGraphView } from '../deriveGraph';
import { normalizeNodeGraph } from '../guards';
import { migrateVideoAreas } from '../legacyVideoAreas';
import { listMentionOptions } from '../mentions';
import { buildStoredControlsInput } from '../nodeControls';
import { buildNodeRunInputs, resolveNodeInputs } from '../recipe';
import { EMPTY_NODE_GRAPH, type GenerateNode, type NodeGraphState, type NodeRecipe } from '../types';
import { item } from './fixtures';

const MEDIA_TYPES: Record<string, CanvasMediaType> = { i: 'image', v: 'video', a: 'audio' };
const mediaOf = (...ids: string[]) => ids.map(id => item(id, { mediaType: MEDIA_TYPES[id[0]] }));

type Options = NodeRecipe['options'];
type Saved = { modelId?: string; options?: Options; media?: string; roles?: Record<string, VideoInputRole>; bar?: object };

const listOf = (words = ''): string[] => words.split(' ').filter(Boolean);

const openArea = ({ modelId, options, media, roles, bar }: Saved) => {
  const ids = listOf(media);
  const images = mediaOf(...ids);
  const { graph } = migrateVideoAreas(EMPTY_NODE_GRAPH, images, {
    areas: [{ id: 'area', label: 'Fox scene', orderedMediaIds: ids, mediaRoles: roles, promptBarId: 'bar' }],
    bars: [{ id: 'bar', assignedAreaId: 'area', prompt: 'A fox runs', modelId, falOptions: options, ...bar }],
    footer: undefined,
  });
  const [node] = graph.nodes as GenerateNode[];
  const view = deriveGraphView(images, graph);
  const wires = view.edges.filter(({ to }) => to.nodeId === node.id);
  const listWires = (active: boolean) => wires.filter(wire => wire.active === active);
  return {
    graph, node, view, images,
    used: listWires(true).map(({ from, to }) => `${to.port}:${from.itemId}`).join(' '),
    unused: listWires(false).map(({ from }) => from.itemId).join(' '),
    mentions: listMentionOptions(node.recipe, node.recipe.prompt, resolveNodeInputs(view, node.id, images).ids).join(' '),
  };
};

const nodesOf = (graph: NodeGraphState) => graph.nodes as GenerateNode[];

describe('roles of area members', () => {
  it.each<Saved & { name: string; used: string; unused?: string; mentions?: string }>([
    { name: 'a lone HappyWan image stays a start frame', modelId: HAPPY_WAN_VIDEO_MODEL_ID, media: 'i1', used: 'start:i1' },
    {
      name: 'HappyWan takes one source clip and the rest as references', modelId: HAPPY_WAN_VIDEO_MODEL_ID, media: 'i1 a1 v1 v2',
      used: 'sourceVideo:v1 references:i1 references:v2 references:a1', mentions: '@Video1 @Video2 @Image1 @Audio1',
    },
    {
      name: 'HappyWan keeps clips saved as references', modelId: QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, media: 'i1 a1 v1 v2', roles: { v1: 'reference', v2: 'reference' },
      used: 'references:i1 references:v1 references:v2 references:a1', mentions: '@Video1 @Video2 @Image1 @Audio1',
    },
    {
      name: 'Kling 4 takes images and clips in order, and no audio', modelId: KLING_V4_VIDEO_MODEL_ID, media: 'i2 v2 i1 v1 a1',
      used: 'references:i2 references:i1 references:v2 references:v1', unused: 'a1', mentions: '@Image1 @Image2 @Video1 @Video2',
    },
    {
      name: 'Kling 4 Edit takes one source clip', modelId: KLING_V4_VIDEO_MODEL_ID, options: { klingV4Variant: 'edit' }, media: 'i2 v2 i1 v1 a1',
      used: 'sourceVideo:v2 references:i2 references:i1', unused: 'v1 a1', mentions: '@Image1 @Image2 @Video1',
    },
    {
      name: 'clips over the limit stay unused', modelId: SEEDANCE_2_VIDEO_MODEL_ID, media: 'i1 v1 a1 v2 v3 v4',
      used: 'references:i1 references:v1 references:v2 references:v3 references:a1', unused: 'v4', mentions: '@Image1 @Video1 @Video2 @Video3 @Audio1',
    },
    { name: 'Seedance 2 Smart takes the first two images', modelId: SEEDANCE_2_VIDEO_MODEL_ID, bar: { seedance2Variant: 'smart' }, media: 'i1 v1 i2 a1 i3', used: 'start:i1 end:i2', unused: 'v1 a1 i3' },
    { name: 'Seedance 2 Extend ignores images and audio', modelId: SEEDANCE_2_VIDEO_MODEL_ID, bar: { seedance2Variant: 'extend' }, media: 'v1 i1 a1', used: 'references:v1', unused: 'i1 a1', mentions: '@Video1' },
    {
      name: 'Seedance 2.5 Extend also takes images', modelId: SEEDANCE_2_VIDEO_MODEL_ID, bar: { seedance2Variant: 'extend', seedance2VolcengineModel: 'seedance25' }, media: 'v1 i1 a1',
      used: 'references:i1 references:v1', unused: 'a1', mentions: '@Image1 @Video1',
    },
    { name: 'FAL Seedance 2 reads a stale Extend as Reference', modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID, bar: { seedance2Variant: 'extend' }, media: 'i1 v1 a1', used: 'references:i1 references:v1 references:a1', mentions: '@Image1 @Video1 @Audio1' },
    { name: 'FAL Seedance 2.5 without settings is Reference', modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID, media: 'i1 i2', used: 'references:i1 references:i2', mentions: '@Image1 @Image2' },
    { name: 'MiniMax H3 Standard takes two frames', modelId: MINIMAX_H3_VIDEO_MODEL_ID, options: { miniMaxH3Variant: 'standard' }, media: 'i1 i2 v1', used: 'start:i1 end:i2', unused: 'v1' },
    { name: 'Flux 3 first and last', modelId: FLUX_3_VIDEO_MODEL_ID, options: { flux3Variant: 'first-last-frame' }, media: 'i1 i2 v1', used: 'start:i1 end:i2', unused: 'v1', mentions: '@Image1 @Image2' },
    { name: 'Flux 3 keyframes', modelId: FLUX_3_VIDEO_MODEL_ID, options: { flux3Variant: 'keyframes' }, media: 'i1 i2', used: 'references:i1 references:i2', mentions: '@Image1 @Image2' },
    { name: 'Flux 3 Extend uses its clip as the source', modelId: FLUX_3_VIDEO_MODEL_ID, options: { flux3Variant: 'extend' }, media: 'v1 i1', used: 'sourceVideo:v1', unused: 'i1', mentions: '@Video1' },
    { name: 'Grok Imagine reads a stale reference as the start frame', modelId: GROK_IMAGINE_VIDEO_MODEL_ID, media: 'i1', roles: { i1: 'reference' }, used: 'start:i1' },
    { name: 'Kling O3 elements and references', modelId: KLING_O3_VIDEO_MODEL_ID, media: 'i1 i2', roles: { i1: 'element', i2: 'reference' }, used: 'references:i2 elements:i1', mentions: '@Image1 @Element1' },
    {
      name: 'Kling O3 counts its limit without the start frame', modelId: KLING_O3_VIDEO_MODEL_ID, media: 'i1 i2 i3 i4 i5 i6',
      roles: { i1: 'primary', i2: 'reference', i3: 'reference', i4: 'reference', i5: 'reference', i6: 'reference' },
      used: 'start:i1 references:i2 references:i3 references:i4 references:i5', unused: 'i6',
    },
    { name: 'Wan 2.7 Reference clips', modelId: WAN_27_VIDEO_MODEL_ID, options: { wan27VideoVariant: 'reference' }, media: 'v1', used: 'references:v1' },
    { name: 'Veo 3.1 Extend source', modelId: VEO_31_IMAGE_TO_VIDEO_MODEL_ID, options: { veo31Variant: 'extend' }, media: 'v1', used: 'sourceVideo:v1' },
    { name: 'Sync source clip and voice', modelId: SYNC_LIPSYNC_MODEL_ID, media: 'v1 a1', used: 'sourceVideo:v1 sourceAudio:a1' },
    { name: 'Infinitalk source clip and voice', modelId: INFINITALK_VIDEO_MODEL_ID, media: 'v1 a1', used: 'sourceVideo:v1 sourceAudio:a1' },
  ])('$name', ({ used, unused = '', mentions = '', ...saved }) => {
    const opened = openArea(saved);
    expect({ used: opened.used, unused: opened.unused }).toEqual({ used, unused });
    if (mentions) expect(opened.mentions.split(' ').sort()).toEqual(mentions.split(' ').sort());
  });
});

describe('settings of prompt bars', () => {
  it.each([
    ['HappyWan saved with a Qianwen marker', { modelId: HAPPY_WAN_VIDEO_MODEL_ID, falOptions: { happyWan: { provider: 'qianwen' } } }, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, 'qianwen'],
    ['HappyWan on FAL', { modelId: HAPPY_WAN_VIDEO_MODEL_ID, falOptions: { happyWan: { provider: 'fal' } } }, HAPPY_WAN_VIDEO_MODEL_ID, 'fal'],
    ['an old HappyWan endpoint', { modelId: HAPPY_WAN_ENDPOINTS.extend }, HAPPY_WAN_VIDEO_MODEL_ID, 'fal'],
    ['another model with stale Qianwen settings', { modelId: MINIMAX_H3_VIDEO_MODEL_ID, falOptions: { happyWan: { provider: 'qianwen' } } }, MINIMAX_H3_VIDEO_MODEL_ID, 'fal'],
    ['a removed Hailuo model', { modelId: 'fal-ai/minimax/hailuo-2.3/pro/image-to-video' }, 'fal-ai/minimax/hailuo-2.3/pro/image-to-video', 'fal'],
    ['a removed animation model', { modelId: 'fal-ai/one-to-all-animation/14b' }, 'fal-ai/one-to-all-animation/14b', 'fal'],
    ['Jimeng multiframe', { modelId: JIMENG_MULTIFRAME_VIDEO_MODEL_ID }, JIMENG_MULTIFRAME_VIDEO_MODEL_ID, 'jimeng'],
    ['a model this version never had', { modelId: 'someone/else' }, SEEDANCE_2_VIDEO_MODEL_ID, 'volcengine'],
  ])('keeps the model and provider of %s', (_name, bar, modelId, provider) => {
    const { graph } = migrateVideoAreas(EMPTY_NODE_GRAPH, [], { areas: [], bars: [bar], footer: {} });
    expect(nodesOf(graph)[0].recipe).toMatchObject({ modelId, provider, modelMode: 'video' });
  });

  it.each<{ name: string; bar: Record<string, unknown>; options: Options }>([
    { name: 'an Extend action saved as an endpoint', bar: { modelId: HAPPY_WAN_ENDPOINTS.extend }, options: { happyWan: expect.objectContaining({ action: 'extend' }) } },
    { name: 'Kling 4 defaults for invalid values', bar: { modelId: KLING_V4_VIDEO_MODEL_ID, falOptions: { klingV4Variant: 'x', klingV4Resolution: '4k', klingV4AspectRatio: 'source', klingV4Duration: '31' } }, options: KLING_V4_DEFAULTS },
    { name: 'valid keyframe times only', bar: { modelId: FLUX_3_VIDEO_MODEL_ID, falOptions: { flux3Variant: 'keyframes', flux3Duration: '10', flux3KeyframeTimings: [null, { imageId: 'i1', timestampSeconds: 0 }, { imageId: 'i1', timestampSeconds: 5 }, { imageId: '', timestampSeconds: 1 }, { imageId: 'i2', timestampSeconds: '2' }] } }, options: { flux3Variant: 'keyframes', flux3Duration: '10', flux3KeyframeTimings: [{ imageId: 'i1', timestampSeconds: 0 }] } },
    { name: 'Volcengine files', bar: { modelId: SEEDANCE_2_VIDEO_MODEL_ID, falOptions: { seedanceArkSettings: { seed: 0, assets: [null, { mediaType: 'other', assetId: 'bad' }, { mediaType: 'image', assetId: 'asset://image-1' }] } } }, options: { seedanceArkSettings: { assets: [{ mediaType: 'image', assetId: 'image-1' }] } } },
    { name: 'Auto duration on Volcengine', bar: { modelId: SEEDANCE_2_VIDEO_MODEL_ID, seedance2Duration: 'auto' }, options: { seedance2Duration: 'auto' } },
    { name: 'the Jimeng channel and its 1080p', bar: { modelId: JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, seedance2JimengModelVersion: 'seedance2.0_vip', seedance2Resolution: '1080p' }, options: { seedance2JimengModelVersion: 'seedance2.0_vip', seedance2Resolution: '1080p' } },
    { name: 'a Jimeng channel saved in the options', bar: { modelId: JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, seedance2Resolution: '1080p', falOptions: { seedance2JimengModelVersion: 'seedance2.0_vip' } }, options: { seedance2JimengModelVersion: 'seedance2.0_vip', seedance2Resolution: '1080p' } },
    { name: 'values Jimeng can run in place of stale ones', bar: { modelId: JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, seedance2JimengModelVersion: 'seedance2.0fast', seedance2AspectRatio: 'adaptive', seedance2Resolution: '1080p' }, options: { seedance2AspectRatio: '16:9', seedance2Resolution: '720p' } },
    { name: 'Jimeng 2.5 defaults', bar: { modelId: JIMENG_SEEDANCE_25_VIDEO_MODEL_ID }, options: { seedance25Variant: 'reference', seedance25AspectRatio: '16:9', seedance25Duration: '5' } },
    {
      name: 'the second shot and negative prompt of a Kling 3 bar',
      bar: { modelId: 'fal-ai/kling-video/v3/pro', negativePrompt: 'blur', klingV3MultiPromptEnabled: true, klingV3MultiPrompt: 'It jumps', klingV3Shot1Duration: '4', klingV3Shot2Duration: '6' },
      options: { negativePrompt: 'blur', klingV3MultiPromptEnabled: true, klingV3MultiPrompt: 'It jumps', klingV3Shot1Duration: '4', klingV3Shot2Duration: '6' },
    },
  ])('keeps $name', ({ bar, options }) => {
    const { graph } = migrateVideoAreas(EMPTY_NODE_GRAPH, [], { areas: [], bars: [{ ...bar, prompt: 'A fox' }], footer: {} });
    expect(nodesOf(graph)[0].recipe).toMatchObject({ prompt: 'A fox', options });
  });
});

describe('opening files with video prompt areas', () => {
  const AREAS = [
    { id: 'area-1', label: 'Opening shot', orderedMediaIds: ['i1', 'gone', 'i1'], promptBarId: 'bar-1' },
    { id: 'area-2', label: 'Empty area', orderedMediaIds: [], promptBarId: null },
  ];
  const BARS = [{ id: 'bar-1', assignedAreaId: 'area-1', prompt: 'First' }, { id: 'bar-2', assignedAreaId: 'deleted', prompt: 'Loose' }, { id: 'bar-3', assignedAreaId: 'area-1', prompt: 'Second' }];
  const open = (graph = EMPTY_NODE_GRAPH) => migrateVideoAreas(graph, mediaOf('i1'), { areas: AREAS, bars: BARS, footer: {} });

  it('makes one node for each bar and for each area without a bar, in their old order', () => {
    const { graph, migratedCount } = open();
    expect(migratedCount).toBe(4);
    expect(nodesOf(graph).map(({ id, title, recipe }) => [id, title, recipe.prompt])).toEqual([
      ['video-area-0001-area-1', 'Opening shot', 'First'],
      ['video-area-0002-area-1', 'Opening shot', 'Second'],
      ['video-area-0003-area-2', 'Empty area', ''],
      ['video-area-0004-bar-2', undefined, 'Loose'],
    ]);
    expect(graph.edges.map(({ from, to }) => [from, to.nodeId])).toEqual([
      [{ nodeId: 'media:i1', itemId: 'i1' }, 'video-area-0001-area-1'], [{ nodeId: 'media:i1', itemId: 'i1' }, 'video-area-0002-area-1'],
    ]);
  });

  it('gives the same graph each time, and one that a saved file reads back unchanged', () => {
    const { graph } = open();
    expect(open().graph).toEqual(graph);
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(graph)))).toEqual(graph);
  });

  it('adds to a graph that is already in the file without touching it or its ids', () => {
    const existing: NodeGraphState = { ...EMPTY_NODE_GRAPH, nodes: [{ id: 'video-area-0001-area-1', kind: 'text', text: 'Mine' }], positions: { 'video-area-0001-area-1': { x: 1, y: 2 } } };
    const { graph } = open(existing);
    expect(graph.nodes[0]).toBe(existing.nodes[0]);
    expect(graph.positions).toBe(existing.positions);
    expect(graph.nodes.map(({ id }) => id).slice(0, 2)).toEqual(['video-area-0001-area-1', 'video-area-0001-area-1-2']);
  });

  it('changes nothing in a file without areas', () => {
    expect(migrateVideoAreas(EMPTY_NODE_GRAPH, [], { areas: undefined, bars: [], footer: undefined })).toEqual({ graph: EMPTY_NODE_GRAPH, migratedCount: 0 });
  });

  it.each([INFINITALK_VIDEO_MODEL_ID, JIMENG_MULTIFRAME_VIDEO_MODEL_ID, 'fal-ai/one-to-all-animation/14b', KLING_O3_VIDEO_MODEL_ID])(
    'keeps everything saved for the retired model %s and says why it cannot run',
    modelId => {
      const { node, view, images, graph } = openArea({ modelId, media: 'i1 v1 a1', bar: { negativePrompt: 'blur' } });
      expect(node.recipe).toMatchObject({ modelId, prompt: 'A fox runs', options: { negativePrompt: 'blur' } });
      expect(graph.edges.map(({ from }) => from.itemId).sort()).toEqual(['a1', 'i1', 'v1']);
      expect(buildNodeRunInputs(view, node.id, images)).toMatchObject({ ok: false, reason: { code: expect.stringMatching(/^(retired|unknown)_model$/), modelId } });
    },
  );

  const BROKEN: unknown[] = [null, undefined, 7, 'area', [], {}, [null, 7, 'x', [], {}], { 0: {} }];
  const BROKEN_AREAS: unknown[] = [
    { id: 5, label: {}, orderedMediaIds: 'i1', mediaRoles: 'primary', promptBarId: {} },
    { id: 'a', label: '', orderedMediaIds: [null, 1, {}, 'i1', 'missing', '__proto__'], mediaRoles: { i1: 'king', v1: null }, promptBarId: 'a' },
    { id: 'a', orderedMediaIds: ['i1'], mediaRoles: ['tail'] },
    { id: '__proto__', orderedMediaIds: ['i1'], mediaRoles: { i1: 'constructor' } },
  ];
  const BROKEN_BARS: unknown[] = [
    { id: 1, assignedAreaId: 2, prompt: 3, negativePrompt: [], modelId: {}, falOptions: 'x', seedanceArkSettings: 'y' },
    ...[SEEDANCE_2_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, KLING_V4_VIDEO_MODEL_ID, HAPPY_WAN_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_2_VIDEO_MODEL_ID].flatMap(modelId => [
      { id: modelId, assignedAreaId: 'a', modelId, falOptions: [] },
      { id: modelId, assignedAreaId: 'a', modelId, falOptions: null, seedance2Duration: 5, seedance2Resolution: null, klingV3Duration: {} },
      { id: modelId, assignedAreaId: 'a', modelId, falOptions: { happyWan: 'x', flux3KeyframeTimings: {}, seedanceArkSettings: [], miniMaxH3Variant: 4, seedance25Variant: {}, grokImagineVideoDuration: [] } },
    ]),
  ];

  it.each([
    ...BROKEN.flatMap(broken => [[broken, undefined], [undefined, broken], [broken, broken]]),
    ...BROKEN_AREAS.map(area => [[area], [{ id: 'bar', assignedAreaId: 'a', prompt: 'Kept' }]]),
    ...BROKEN_BARS.map(bar => [[{ id: 'a', orderedMediaIds: ['i1', 'v1', 'a1'] }], [bar]]),
    [BROKEN_AREAS, BROKEN_BARS],
  ])('opens broken data %j %j as nodes that still draw', (areas, bars) => {
    const images = mediaOf('i1', 'v1', 'a1');
    const { graph, migratedCount } = migrateVideoAreas(EMPTY_NODE_GRAPH, images, { areas, bars, footer: 'broken' });
    expect(graph.nodes).toHaveLength(migratedCount);
    expect(new Set(graph.nodes.map(({ id }) => id)).size).toBe(migratedCount);
    const view = deriveGraphView(images, normalizeNodeGraph(JSON.parse(JSON.stringify(graph))));
    expect(view.nodes.filter(({ kind }) => kind === 'generate')).toHaveLength(migratedCount);
    nodesOf(graph).forEach(({ id, recipe }) => {
      buildStoredControlsInput({ recipe, prompt: recipe.prompt, ids: resolveNodeInputs(view, id, images).ids, tokenHubSeedanceEnabled: true });
      buildNodeRunInputs(view, id, images);
    });
  });
});
