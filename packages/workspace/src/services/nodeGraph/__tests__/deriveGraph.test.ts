import { describe, expect, it } from 'vitest';
import type { CanvasImage, GenerationInputs } from '../../../types';
import {
  FLUX_3_VIDEO_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, KLING_V3_IMAGE_TO_VIDEO_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID,
} from '../../modelConfig';
import { SEEDREAM_55_MODEL_ID } from '../../seedream55Config';
import { deriveGraphView } from '../deriveGraph';
import { EMPTY_NODE_GRAPH } from '../types';
import { frameOf, generateNode, graphOf, imageRecipe, inputsOf, item, klingNode, made, media, nodeOf, producing, runsOf, videoNode, videoRecipe, wire } from './fixtures';

const derive = (images: readonly CanvasImage[], graph = EMPTY_NODE_GRAPH) => deriveGraphView(Object.freeze(images), graph);
const keyOf = (image: CanvasImage) => nodeOf(derive([image]), image.id).replace('gen:', '');

describe('derived nodes', () => {
  it('shows nothing for an empty canvas', () => {
    expect(derive([])).toEqual({ groups: [], nodes: [], edges: [], runEdges: [], positions: {}, sizes: {}, openNodeIds: new Set(), nodeIdByItemId: new Map() });
  });

  it('gives every item without a recipe its own media node', () => {
    const view = derive([item('photo'), item('clip', { mediaType: 'video' }), item('voice', { mediaType: 'audio' })]);
    expect(view.nodes).toHaveLength(3);
    expect(media(view, 'media:clip')).toMatchObject({ origin: 'derived', itemId: 'clip', mediaType: 'video' });
    expect(media(view, 'media:voice').mediaType).toBe('audio');
  });

  it('treats an unreadable recipe as plain media', () => {
    const unreadable: GenerationInputs = JSON.parse('{"prompt":"fox"}');
    expect(nodeOf(derive([made('odd', unreadable)]), 'odd')).toBe('media:odd');
  });

  it('groups re-runs of one recipe and splits their runs by placement time', () => {
    const recipe = imageRecipe();
    const view = derive([
      made('old-1', recipe, { addedAt: 10 }), made('old-2', { ...recipe }, { addedAt: 10 }),
      made('new-1', recipe, { addedAt: 20 }), made('other', imageRecipe({ prompt: 'A hound' }), { addedAt: 20 }),
    ]);
    const nodeId = nodeOf(view, 'old-1');
    expect(nodeId).toMatch(/^gen:[0-9a-f]{12}$/);
    expect(runsOf(view, nodeId)).toEqual([['new-1'], ['old-1', 'old-2']]);
    expect(producing(view, nodeId).pickedItemId).toBe('new-1');
    expect(nodeOf(view, 'other')).not.toBe(nodeId);
    expect(view.nodes).toHaveLength(2);
  });

  it('groups video re-runs although each result saved its own address', () => {
    const view = derive([
      made('a', videoRecipe({ url: 'https://example.test/a.mp4' }), { mediaType: 'video', addedAt: 1 }),
      made('b', videoRecipe({ url: 'https://example.test/b.mp4' }), { mediaType: 'video', addedAt: 2 }),
    ]);
    expect(nodeOf(view, 'a')).toBe(nodeOf(view, 'b'));
  });

  it('puts items without a placement time in one oldest run', () => {
    const recipe = imageRecipe();
    const view = derive([made('a', recipe), made('b', recipe, { addedAt: 5 }), made('c', recipe)]);
    expect(runsOf(view, nodeOf(view, 'a'))).toEqual([['b'], ['a', 'c']]);
  });

  it('keeps duplicates and cropped copies with the recipe that made them', () => {
    const original = made('original', imageRecipe(), { addedAt: 1 });
    const copy: CanvasImage = { ...original, id: 'copy', addedAt: 2 };
    const cropped = item('cropped', { addedAt: 3, metadata: { ...original.metadata, source: 'derived' } });
    const view = derive([original, copy, cropped]);
    expect(view.nodes).toHaveLength(1);
    expect(runsOf(view, nodeOf(view, 'original'))).toEqual([['cropped'], ['copy'], ['original']]);
  });

  it('completes the recipe with model defaults and keeps saved settings', () => {
    const view = derive([made('clip', videoRecipe(), { mediaType: 'video' })]);
    const { node } = producing(view, nodeOf(view, 'clip'));
    expect(node.recipe).toMatchObject({ provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID, modelMode: 'video', prompt: 'The fox runs' });
    expect(node.recipe?.options.flux3Duration).toBe('5');
    expect(node.recipe?.options.flux3Resolution).toBeDefined();
  });

  it.each([
    ['upscale', imageRecipe({ kind: 'upscale', modelId: SEEDVR_UPSCALER_MODEL_ID, primaryImageId: 'photo' })],
    ['layerize', imageRecipe({ kind: 'layerize', modelId: SEEDREAM_55_MODEL_ID, primaryImageId: 'photo' })],
  ] as const)('keeps a %s result as a tool so it cannot re-run as a generation', (tool, recipe) => {
    const view = derive([item('photo'), made('result', recipe)]);
    expect(producing(view, nodeOf(view, 'result')).node).toMatchObject({ kind: 'imageTool', tool });
  });

  it('marks retired models and keeps their saved id', () => {
    const view = derive([
      made('retired', videoRecipe({ modelId: KLING_V3_IMAGE_TO_VIDEO_MODEL_ID }), { mediaType: 'video' }),
      made('current', imageRecipe()),
    ]);
    expect(producing(view, nodeOf(view, 'retired'))).toMatchObject({ retired: true, node: { recipe: { modelId: KLING_V3_IMAGE_TO_VIDEO_MODEL_ID } } });
    expect(producing(view, nodeOf(view, 'current')).retired).toBe(false);
  });
});

describe('derived recipes', () => {
  it('keeps a Google recipe as saved, because it has no model controls', () => {
    const view = derive([made('google', imageRecipe({ provider: 'google', modelId: 'gemini-3-pro-image-preview', falOptions: undefined }))]);
    expect(producing(view, nodeOf(view, 'google')).node.recipe).toMatchObject({ provider: 'google', modelId: 'gemini-3-pro-image-preview', options: {} });
  });
});

describe('derived wires', () => {
  it('pins a wire to every image input', () => {
    const recipe = imageRecipe({ kind: 'image_edit', primaryImageId: 'base', referenceImageIds: ['r2', 'r1', 'r2'] });
    const view = derive([item('base'), item('r1'), item('r2'), made('out', recipe)]);
    expect(inputsOf(view, nodeOf(view, 'out'))).toEqual([
      { port: 'source', order: 0, itemId: 'base', nodeId: 'media:base' },
      { port: 'references', order: 0, itemId: 'r2', nodeId: 'media:r2' },
      { port: 'references', order: 1, itemId: 'r1', nodeId: 'media:r1' },
    ]);
    expect(view.edges.every(edge => edge.origin === 'derived' && edge.active && !edge.missing)).toBe(true);
  });

  it('pins a wire to every video input', () => {
    const recipe = videoRecipe({
      primaryImageId: 'first', videoLastFrameImageId: 'last', referenceImageIds: ['ri'], referenceVideoIds: ['rv'], referenceAudioIds: ['ra'],
      elementImageIds: ['el'], sourceVideoId: 'sv', sourceAudioId: 'sa',
    });
    const view = derive([
      ...['first', 'last', 'ri', 'el'].map(id => item(id)),
      ...['rv', 'sv'].map(id => item(id, { mediaType: 'video' })),
      ...['ra', 'sa'].map(id => item(id, { mediaType: 'audio' })),
      made('out', recipe, { mediaType: 'video' }),
    ]);
    expect(inputsOf(view, nodeOf(view, 'out')).map(({ port, order, itemId }) => [port, order, itemId])).toEqual([
      ['start', 0, 'first'], ['end', 0, 'last'], ['references', 0, 'ri'], ['references', 1, 'rv'], ['references', 2, 'ra'],
      ['elements', 0, 'el'], ['sourceVideo', 0, 'sv'], ['sourceAudio', 0, 'sa'],
    ]);
  });

  it('reads a legacy Grok edit video from the primary image field once', () => {
    const recipe = videoRecipe({ modelId: GROK_IMAGINE_VIDEO_MODEL_ID, primaryImageId: 'clip', sourceVideoId: 'clip' });
    const view = derive([item('clip', { mediaType: 'video' }), made('out', recipe, { mediaType: 'video' })]);
    expect(inputsOf(view, nodeOf(view, 'out'))).toEqual([{ port: 'sourceVideo', order: 0, itemId: 'clip', nodeId: 'media:clip' }]);
  });

  it('starts a wire at the node that made the input', () => {
    const view = derive([
      made('a', imageRecipe()), made('b', imageRecipe()), made('clip', videoRecipe({ primaryImageId: 'b' }), { mediaType: 'video' }),
    ]);
    expect(inputsOf(view, nodeOf(view, 'clip'))).toEqual([{ port: 'start', order: 0, itemId: 'b', nodeId: nodeOf(view, 'a') }]);
  });

  it('drops the wire of a deleted input and keeps the node', () => {
    const out = made('out', imageRecipe({ kind: 'image_edit', primaryImageId: 'gone', referenceImageIds: ['gone-too', 'here'] }));
    const view = derive([item('here'), out]);
    expect(nodeOf(view, 'out')).toBe(`gen:${keyOf(out)}`);
    expect(inputsOf(view, nodeOf(view, 'out')).map(input => input.itemId)).toEqual(['here']);
  });

  it('shows a captured frame as media wired from its video, not as a result of the video recipe', () => {
    const clip = made('clip', videoRecipe(), { mediaType: 'video', addedAt: 1 });
    const view = derive([clip, frameOf('frame', clip, 2)]);
    expect(media(view, 'media:frame').itemId).toBe('frame');
    expect(runsOf(view, nodeOf(view, 'clip'))).toEqual([['clip']]);
    expect(inputsOf(view, 'media:frame')).toEqual([{ port: 'sourceVideo', order: 0, itemId: 'clip', nodeId: nodeOf(view, 'clip') }]);
  });

  it('keeps a captured frame without a wire when its video is gone', () => {
    const view = derive([frameOf('frame', item('clip', { mediaType: 'video' }))]);
    expect(view.nodes.map(node => node.id)).toEqual(['media:frame']);
    expect(view.edges).toEqual([]);
  });

  it('survives items that list themselves or each other', () => {
    const view = derive([
      made('self', imageRecipe({ kind: 'image_edit', primaryImageId: 'self' })),
      made('a', imageRecipe({ kind: 'image_edit', prompt: 'a', primaryImageId: 'b' })),
      made('b', imageRecipe({ kind: 'image_edit', prompt: 'b', primaryImageId: 'a' })),
    ]);
    expect(inputsOf(view, nodeOf(view, 'self'))).toEqual([]);
    expect(inputsOf(view, nodeOf(view, 'a')).map(input => input.itemId)).toEqual(['b']);
    expect(inputsOf(view, nodeOf(view, 'b')).map(input => input.itemId)).toEqual(['a']);
    expect(Object.keys(view.positions)).toHaveLength(3);
  });
});

describe('stored nodes', () => {
  const recipe = imageRecipe();
  const adopted = [made('old', recipe, { addedAt: 1 }), made('again', recipe, { addedAt: 4 })];
  const groupKey = keyOf(adopted[0]);

  it('joins recorded runs with unrecorded items of the adopted recipe', () => {
    const recorded = made('recorded', imageRecipe({ prompt: 'Edited' }), { addedAt: 3 });
    const graph = graphOf({
      nodes: [generateNode('node', { adoptedGroupKey: groupKey })],
      runs: { node: [{ runId: 'run', itemIds: ['recorded'], signature: '', at: 3 }] },
    });
    const view = derive([...adopted, recorded], graph);
    expect(view.nodes.map(node => node.id)).toEqual(['node']);
    expect(runsOf(view, 'node')).toEqual([['again'], ['recorded'], ['old']]);
    expect(nodeOf(view, 'recorded')).toBe('node');
  });

  it('lets a run record win over the recipe the item carries', () => {
    const graph = graphOf({
      nodes: [generateNode('owner', { adoptedGroupKey: groupKey }), generateNode('runner')],
      runs: { runner: [{ runId: 'run', itemIds: ['again'], signature: '', at: 4 }] },
    });
    const view = derive(adopted, graph);
    expect(runsOf(view, 'owner')).toEqual([['old']]);
    expect(runsOf(view, 'runner')).toEqual([['again']]);
  });

  it('gives an item claimed twice to one node only', () => {
    const record = { runId: 'run', itemIds: ['old'], signature: '', at: 1 };
    const graph = graphOf({
      nodes: [generateNode('first', { adoptedGroupKey: groupKey }), generateNode('second', { adoptedGroupKey: groupKey })],
      runs: { second: [record], first: [record, record] },
    });
    const view = derive(adopted, graph);
    expect(runsOf(view, 'first').flat().sort()).toEqual(['again', 'old']);
    expect(runsOf(view, 'second')).toEqual([]);
  });

  it('hides deleted results without touching the records, and restores them', () => {
    const results = [item('a', { addedAt: 1 }), item('b', { addedAt: 1 }), item('c', { addedAt: 2 })];
    const graph = graphOf({
      nodes: [generateNode('node', { pickedItemId: 'b' })],
      runs: { node: [{ runId: '1', itemIds: ['a', 'b'], signature: '', at: 1 }, { runId: '2', itemIds: ['c'], signature: '', at: 2 }] },
    });
    expect(producing(derive(results, graph), 'node').pickedItemId).toBe('b');
    const afterDelete = derive([results[0], results[2]], graph);
    expect(runsOf(afterDelete, 'node')).toEqual([['c'], ['a']]);
    expect(producing(afterDelete, 'node').pickedItemId).toBe('c');
    expect(runsOf(derive([results[0]], graph), 'node')).toEqual([['a']]);
    expect(producing(derive([], graph), 'node').pickedItemId).toBeUndefined();
    expect(producing(derive(results, graph), 'node').pickedItemId).toBe('b');
  });

  it('ignores a pick that belongs to another node', () => {
    const graph = graphOf({ nodes: [generateNode('node', { adoptedGroupKey: groupKey, pickedItemId: 'photo' })] });
    expect(producing(derive([...adopted, item('photo')], graph), 'node').pickedItemId).toBe('again');
  });

  it('shows deleted inputs as broken stubs and repairs them when the item returns', () => {
    const photo = item('photo');
    const graph = graphOf({
      nodes: [generateNode('node')],
      edges: [wire('pinned', { nodeId: 'media:photo', itemId: 'photo' }, 'node', 'references'), wire('following', { nodeId: 'media:photo' }, 'node', 'references', 1)],
    });
    expect(derive([], graph).edges).toMatchObject([
      { id: 'pinned', missing: 'item', active: true }, { id: 'following', missing: 'source', active: true },
    ]);
    expect(derive([photo], graph).edges.map(edge => edge.missing)).toEqual([undefined, undefined]);
  });

  it('follows a pinned item to the node that holds it now', () => {
    const graph = graphOf({
      nodes: [generateNode('owner', { adoptedGroupKey: groupKey }), videoNode('clip')],
      edges: [wire('pinned', { nodeId: `gen:${groupKey}`, itemId: 'old' }, 'clip', 'references')],
    });
    expect(derive(adopted, graph).edges[0].from).toEqual({ nodeId: 'owner', itemId: 'old' });
  });

  it('parks wires beyond the port limit by order, and wires to ports the model lacks', () => {
    const graph = graphOf({
      nodes: [klingNode('node')],
      edges: [
        wire('second', { nodeId: 'media:b' }, 'node', 'start', 1), wire('first', { nodeId: 'media:a' }, 'node', 'start', 0),
        wire('audio', { nodeId: 'media:a' }, 'node', 'sourceAudio'),
      ],
    });
    const view = derive(['a', 'b'].map(id => item(id)), graph);
    expect(view.edges.filter(edge => edge.active).map(edge => edge.id)).toEqual(['first']);
    expect(view.edges).toHaveLength(3);
  });

  it('parks wires beyond the limit of one media type and keeps the other type', () => {
    const clips = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'];
    const graph = graphOf({
      nodes: [klingNode('node')],
      edges: [...clips, 'a'].map((id, order) => wire(id, { nodeId: `media:${id}` }, 'node', 'references', order)),
    });
    const view = derive([item('a'), ...clips.map(id => item(id, { mediaType: 'video' }))], graph);
    expect(view.edges.filter(edge => !edge.active).map(edge => edge.id)).toEqual(['v6']);
  });

  it('parks a wire whose picture the model cannot take in that port', () => {
    const graph = graphOf({ nodes: [generateNode('node')], edges: [wire('clip', { nodeId: 'media:clip' }, 'node', 'source')] });
    expect(derive([item('clip', { mediaType: 'video' })], graph).edges[0].active).toBe(false);
  });

  it('shows an empty media slot', () => {
    const view = derive([], graphOf({ nodes: [{ id: 'slot', kind: 'media', itemId: null, accepts: 'video' }] }));
    expect(media(view, 'slot')).toMatchObject({ origin: 'stored', itemId: null, mediaType: 'video' });
  });

  it('gives the same graph for the same input, whatever the stacking order of unrelated items', () => {
    const images = [item('photo', { addedAt: 1 }), ...adopted, made('clip', videoRecipe({ primaryImageId: 'old' }), { mediaType: 'video', addedAt: 5 })];
    const view = derive(images);
    const reordered = derive([...images].reverse());
    expect(derive(images)).toEqual(view);
    expect(reordered.nodes.map(node => node.id)).toEqual(view.nodes.map(node => node.id));
    expect(reordered.positions).toEqual(view.positions);
  });
});
