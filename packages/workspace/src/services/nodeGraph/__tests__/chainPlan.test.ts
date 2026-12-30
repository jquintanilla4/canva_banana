import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { CRYSTAL_UPSCALER_MODEL_ID } from '../../modelConfig';
import { keepChainSteps, planChain, signChainStep, toPendingItemId, type ChainScope } from '../chainPlan';
import { deriveGraphView } from '../deriveGraph';
import { materializeNode, recordRun } from '../graphEdits';
import { createGroup } from '../groups';
import { buildNodeRunInputs } from '../recipe';
import { findStaleNodeIds, isNodeStale, signNodeRun, signTextInputs } from '../runSignature';
import { addDraft, createAiTextNode } from '../textDrafts';
import type { GraphEdge, GraphNode, NodeGraphState, NodeInputPortId, ProducingNode, TextDraftInfo } from '../types';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, sequentialIds, videoNode } from './fixtures';

const wire = (from: string, to: string, port: NodeInputPortId, itemId?: string): GraphEdge => ({
  id: `${from}-${to}-${port}`, from: { nodeId: from, ...(itemId ? { itemId } : {}) }, to: { nodeId: to, port, order: 0 },
});
const upscaler = (id: string): ProducingNode => ({
  id, kind: 'imageTool', tool: 'upscale', recipe: { provider: 'fal', modelId: CRYSTAL_UPSCALER_MODEL_ID, modelMode: 'image', prompt: '', options: { scaleFactor: 2 } },
});
const remover = (id: string): ProducingNode => ({ id, kind: 'imageTool', tool: 'removeBackground' });

const read = (graph: NodeGraphState, images: readonly CanvasImage[] = []) => ({ graph, images, view: deriveGraphView(images, graph) });
const plan = (graph: NodeGraphState, scope: ChainScope, images: readonly CanvasImage[] = []) => planChain(read(graph, images), scope);
const idsOf = ({ steps }: ReturnType<typeof planChain>) => steps.map(({ nodeId }) => nodeId);
const upstream = (nodeId: string): ChainScope => ({ kind: 'upstream', nodeId });
const ALL: ChainScope = { kind: 'all' };

const finish = (graph: NodeGraphState, nodeId: string, images: CanvasImage[], itemId = `${nodeId}-1`): { graph: NodeGraphState; images: CanvasImage[] } => {
  const { view } = read(graph, images);
  const ready = buildNodeRunInputs(view, nodeId, images);
  if (ready.ok === false) throw new Error(ready.reason.code);
  return {
    graph: recordRun(graph, nodeId, { runId: `run-${itemId}`, itemIds: [itemId], signature: signNodeRun(ready.signature, images, ready.inputItemIds), at: images.length + 1 }),
    images: [...images, item(itemId)],
  };
};

const CHAIN_NODES: GraphNode[] = [generateNode('draw'), upscaler('sharpen'), videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } })];
const CHAIN = graphOf({ nodes: CHAIN_NODES, edges: [wire('draw', 'sharpen', 'source'), wire('sharpen', 'film', 'start')] });
const edit = (graph: NodeGraphState, nodeId: string, prompt: string): NodeGraphState => ({
  ...graph, nodes: graph.nodes.map(node => (node.id === nodeId && node.kind === 'generate' ? { ...node, recipe: { ...node.recipe, prompt } } : node)),
});

describe('planning a chain', () => {
  it('runs every step without a result, sources first', () => {
    const chain = plan(CHAIN, upstream('film'));
    expect(idsOf(chain)).toEqual(['draw', 'sharpen', 'film']);
    expect(chain.steps.map(({ needs }) => needs)).toEqual([[], ['draw'], ['sharpen']]);
    expect(chain.steps[2].inputItemIds).toEqual([toPendingItemId('sharpen')]);
    expect(chain.blocked).toEqual([]);
  });

  it('skips steps that are up to date and always runs the target', () => {
    const drawn = finish(CHAIN, 'draw', []);
    expect(idsOf(plan(drawn.graph, upstream('film'), drawn.images))).toEqual(['sharpen', 'film']);
    const sharpened = finish(drawn.graph, 'sharpen', drawn.images);
    const filmed = finish(sharpened.graph, 'film', sharpened.images);
    expect(idsOf(plan(filmed.graph, upstream('film'), filmed.images))).toEqual(['film']);
    expect(plan(filmed.graph, ALL, filmed.images)).toEqual({ steps: [], blocked: [] });
  });

  it('runs a changed step and everything that depends on it', () => {
    const drawn = finish(CHAIN, 'draw', []);
    const sharpened = finish(drawn.graph, 'sharpen', drawn.images);
    const filmed = finish(sharpened.graph, 'film', sharpened.images);
    const changed = edit(filmed.graph, 'draw', 'A blue fox');
    expect(idsOf(plan(changed, ALL, filmed.images))).toEqual(['draw', 'sharpen', 'film']);
    expect(idsOf(plan(changed, upstream('sharpen'), filmed.images))).toEqual(['draw', 'sharpen']);
  });

  it('runs the listed nodes with what they need, and leaves finished and other nodes alone', () => {
    const graph = { ...CHAIN, nodes: [...CHAIN.nodes, generateNode('other'), generateNode('unlisted')] };
    const nodes: ChainScope = { kind: 'nodes', nodeIds: ['film', 'other'] };
    expect(idsOf(plan(graph, nodes)).sort()).toEqual(['draw', 'film', 'other', 'sharpen']);
    const drawn = finish(graph, 'draw', []);
    const othered = finish(drawn.graph, 'other', drawn.images);
    expect(idsOf(plan(othered.graph, nodes, othered.images))).toEqual(['sharpen', 'film']);
  });

  it('never pulls in a step behind a pinned wire or a canvas item', () => {
    const drawn = finish(CHAIN, 'draw', []);
    const pinned = { ...edit(drawn.graph, 'draw', 'A blue fox'), edges: [wire('draw', 'sharpen', 'source', 'draw-1'), CHAIN.edges[1]] };
    expect(idsOf(plan(pinned, upstream('film'), drawn.images))).toEqual(['sharpen', 'film']);
    const photo = graphOf({ nodes: [upscaler('sharpen')], edges: [wire('media:photo', 'sharpen', 'source')] });
    expect(idsOf(plan(photo, upstream('sharpen'), [item('photo')]))).toEqual(['sharpen']);
  });

  it('breaks ties by row and lists each shared source once', () => {
    const graph = graphOf({
      nodes: [generateNode('low'), generateNode('high'), generateNode('join')], positions: { low: { x: 0, y: 500 }, high: { x: 0, y: 0 }, join: { x: 900, y: 0 } },
      edges: [wire('low', 'join', 'references'), wire('high', 'join', 'references'), wire('high', 'join', 'source')],
    });
    expect(idsOf(plan(graph, upstream('join')))).toEqual(['high', 'low', 'join']);
  });

  it('lists what blocks a run instead of running part of it', () => {
    const graph = { ...CHAIN, nodes: [generateNode('draw', { recipe: { ...generateNode('draw').recipe, prompt: ' ' } }), CHAIN_NODES[1], CHAIN_NODES[2]] };
    expect(plan(graph, upstream('film'))).toMatchObject({ steps: [], blocked: [{ nodeId: 'draw', reason: { code: 'prompt_required' } }, { nodeId: 'sharpen' }, { nodeId: 'film' }] });
    const all = plan({ ...graph, nodes: [...graph.nodes, generateNode('other')] }, ALL);
    expect(idsOf(all)).toEqual(['other']);
    expect(all.blocked.map(({ nodeId }) => nodeId)).toEqual(['draw', 'sharpen', 'film']);
  });

  it('keeps the result of a step that can no longer run', () => {
    const drawn = finish(CHAIN, 'draw', []);
    const sharpened = finish(drawn.graph, 'sharpen', drawn.images);
    const retired = { ...edit(sharpened.graph, 'draw', 'A blue fox'), nodes: edit(sharpened.graph, 'draw', 'A blue fox').nodes.map(node => (
      node.id === 'sharpen' && node.kind === 'imageTool' && node.recipe ? { ...node, recipe: { ...node.recipe, modelId: 'fal-ai/unknown-model' } } : node
    )) };
    expect(idsOf(plan(retired, upstream('film'), sharpened.images))).toEqual(['film']);
  });

  it('stops at a loop', () => {
    const graph = graphOf({ nodes: [generateNode('a'), generateNode('b')], edges: [wire('a', 'b', 'source'), wire('b', 'a', 'source')] });
    expect(plan(graph, upstream('a'))).toMatchObject({ steps: [], blocked: [{ reason: { code: 'loop' } }, { reason: { code: 'loop' } }] });
    expect(plan(graph, ALL).steps).toEqual([]);
  });

  it('never counts a node that only shows canvas history', () => {
    const images = [made('fox', imageRecipe())];
    expect(plan(graphOf(), ALL, images)).toEqual({ steps: [], blocked: [] });
    expect(idsOf(plan(graphOf(), upstream(nodeOf(deriveGraphView(images, graphOf()), 'fox')), images))).toHaveLength(1);
  });

  it('runs a group without leaving it', () => {
    const grouped = createGroup(CHAIN, { id: 'g', title: 'Two', color: 'image', nodeIds: ['sharpen', 'film'] });
    expect(plan(grouped, { kind: 'group', groupId: 'g' })).toMatchObject({ steps: [], blocked: [{ nodeId: 'sharpen', reason: { code: 'input_waiting' } }, { nodeId: 'film' }] });
    const drawn = finish(grouped, 'draw', []);
    expect(idsOf(plan(edit(drawn.graph, 'draw', 'A blue fox'), { kind: 'group', groupId: 'g' }, drawn.images))).toEqual(['sharpen', 'film']);
    expect(plan(grouped, { kind: 'group', groupId: 'missing' })).toEqual({ steps: [], blocked: [] });
  });

  it('drops the steps that need a dropped step', () => {
    const { steps } = plan({ ...CHAIN, nodes: [...CHAIN.nodes, generateNode('other')] }, ALL);
    expect(keepChainSteps(steps, new Set(['sharpen'])).map(({ nodeId }) => nodeId).sort()).toEqual(['draw', 'other']);
    expect(keepChainSteps(steps, new Set())).toEqual(steps);
  });
});

describe('signing a chain', () => {
  const chainIds = new Set(['draw', 'sharpen', 'film']);
  const signAll = (graph: NodeGraphState, images: readonly CanvasImage[] = []) => [...chainIds].map(nodeId => signChainStep(read(graph, images), nodeId, chainIds));

  it('keeps each signature when an earlier step finishes', () => {
    const before = plan(CHAIN, upstream('film')).steps.map(({ signature }) => signature);
    expect(signAll(CHAIN)).toEqual(before);
    const drawn = finish(CHAIN, 'draw', []);
    expect(signAll(drawn.graph, drawn.images)).toEqual(before);
  });

  it('changes when the prompt, a setting, a wire or an input changes', () => {
    const [draw, sharpen, film] = signAll(CHAIN);
    expect(signAll(edit(CHAIN, 'draw', 'Other'))[0]).not.toBe(draw);
    const scaled = { ...CHAIN, nodes: CHAIN.nodes.map(node => (node.kind === 'imageTool' && node.recipe ? { ...node, recipe: { ...node.recipe, options: { scaleFactor: 4 } } } : node)) };
    expect(signAll(scaled)[1]).not.toBe(sharpen);
    expect(signAll({ ...CHAIN, edges: [CHAIN.edges[0], wire('draw', 'film', 'start')] })[2]).not.toBe(film);
    expect(signAll({ ...CHAIN, edges: [CHAIN.edges[1]] })[1]).toBeNull();
    expect(signAll({ ...CHAIN, nodes: CHAIN.nodes.slice(1) })[0]).toBeNull();
  });
});

describe('a node that is out of date', () => {
  const photo = item('photo');
  const GRAPH = graphOf({ nodes: [remover('cut'), generateNode('draw')], edges: [wire('media:photo', 'cut', 'source')] });
  const isStale = (graph: NodeGraphState, images: CanvasImage[], nodeId: string) => {
    const reading = read(graph, images);
    const node = reading.view.nodes.find(({ id }) => id === nodeId);
    const stale = node !== undefined && isNodeStale(reading, node);
    expect(findStaleNodeIds(reading).has(nodeId)).toBe(stale);
    return stale;
  };

  it('follows its settings and its input', () => {
    const drawn = finish(GRAPH, 'draw', [photo]);
    const cut = finish(drawn.graph, 'cut', drawn.images);
    expect(isStale(cut.graph, cut.images, 'draw')).toBe(false);
    expect(isStale(cut.graph, cut.images, 'cut')).toBe(false);
    expect(isStale(edit(cut.graph, 'draw', 'Other'), cut.images, 'draw')).toBe(true);
    const other = item('other');
    expect(isStale({ ...cut.graph, edges: [wire('media:other', 'cut', 'source')] }, [...cut.images, other], 'cut')).toBe(true);
    expect(isStale({ ...cut.graph, edges: [] }, cut.images, 'cut')).toBe(false);
  });

  it('notices an input that was turned, edited in place or drawn at another size', () => {
    const { graph, images } = finish(GRAPH, 'cut', [photo]);
    const withPhoto = (change: Partial<CanvasImage>) => images.map(image => (image.id === 'photo' ? { ...image, ...change } : image));
    expect(isStale(graph, withPhoto({ rotation: Math.PI / 2 }), 'cut')).toBe(true);
    expect(isStale(graph, withPhoto({ rotation: Math.PI * 2 }), 'cut')).toBe(false);
    expect(isStale(graph, withPhoto({ metadata: { source: 'derived', revision: 'r2' } }), 'cut')).toBe(true);
    expect(isStale(graph, withPhoto({ x: 900, y: 40, width: 50, height: 50, isFavorite: true }), 'cut')).toBe(false);
    expect(isStale(graph, images, 'cut')).toBe(false);

    const drawing = { ...photo, file: new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }) };
    const traced = finish(GRAPH, 'cut', [drawing]);
    const resized = traced.images.map(image => (image.id === 'photo' ? { ...image, width: image.width * 2, height: image.height * 2 } : image));
    expect(isStale(traced.graph, traced.images, 'cut')).toBe(false);
    expect(isStale(traced.graph, resized, 'cut')).toBe(true);
  });

  it('signs the images of a text node as they are sent, without their placement', () => {
    const request = { modelId: 'deepseek/deepseek-v4.1-flash' as const, instruction: 'Describe', text: '', imageIds: ['photo'] };
    const signature = signTextInputs(request, [photo]);
    expect(signTextInputs(request, [{ ...photo, rotation: 1 }])).toBe(signature);
    expect(signTextInputs(request, [{ ...photo, metadata: { revision: 'r2' } }])).not.toBe(signature);
  });

  it('writes a draft again after its writing model changes, but not a draft saved without its model', () => {
    const writer = createAiTextNode('writer', { instruction: 'Describe a storm' });
    const ready = buildNodeRunInputs(read(graphOf({ nodes: [writer] })).view, 'writer', []);
    if (!ready.ok || !ready.textRequest) throw new Error('not ready');
    const signature = signTextInputs(ready.textRequest, []);
    const { modelId } = ready.textRequest;
    const stepsFor = (info: TextDraftInfo, llmModelId: string) => (
      idsOf(plan(graphOf({ nodes: [{ ...addDraft(writer, 'Rain', info), llmModelId }] }), ALL))
    );
    const otherModelId = 'vendor/other-writer';
    expect(stepsFor({ signature, modelId }, modelId)).toEqual([]);
    expect(stepsFor({ signature, modelId }, otherModelId)).toEqual(['writer']);
    expect(stepsFor({ signature }, otherModelId)).toEqual([]);
  });

  it('runs a step again after its input was turned, and stops a chain whose input is turned', () => {
    const { graph, images } = finish(GRAPH, 'cut', [photo]);
    const turned = images.map(image => (image.id === 'photo' ? { ...image, rotation: 0.4 } : image));
    expect(plan(graph, ALL, images).steps.map(({ nodeId }) => nodeId)).not.toContain('cut');
    expect(plan(graph, ALL, turned).steps.map(({ nodeId }) => nodeId)).toContain('cut');
    expect(signChainStep(read(graph, turned), 'cut', new Set(['cut']))).not.toBe(signChainStep(read(graph, images), 'cut', new Set(['cut'])));
  });

  it('compares adopted history with what made it', () => {
    const images = [photo, made('fox', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }))];
    const nodeId = nodeOf(deriveGraphView(images, graphOf()), 'fox');
    const stored = materializeNode(graphOf(), deriveGraphView(images, graphOf()), nodeId, sequentialIds());
    if (!stored) throw new Error('missing');
    expect(isStale(stored.graph, images, stored.nodeId)).toBe(false);
    expect(isStale(edit(stored.graph, stored.nodeId, 'Other'), images, stored.nodeId)).toBe(true);
    expect(isStale({ ...stored.graph, edges: [wire('media:other', stored.nodeId, 'source')] }, [...images, item('other')], stored.nodeId)).toBe(true);
    expect(isStale(graphOf(), images, nodeId)).toBe(false);
  });

  it('compares wired text and the typed prompt together with what made the result', () => {
    const images = [made('fox', imageRecipe({ prompt: 'Watercolor\n\nA red fox' }))];
    const nodeId = nodeOf(deriveGraphView(images, graphOf()), 'fox');
    const stored = materializeNode(graphOf(), deriveGraphView(images, graphOf()), nodeId, sequentialIds());
    if (!stored) throw new Error('missing');
    const typed = edit(stored.graph, stored.nodeId, 'A red fox');
    const withText = (text: string) => ({ ...typed, nodes: [...typed.nodes, { id: 'style', kind: 'text' as const, text }], edges: [...typed.edges, wire('style', stored.nodeId, 'prompt')] });
    expect(isStale(typed, images, stored.nodeId)).toBe(true);
    expect(isStale(withText('Watercolor'), images, stored.nodeId)).toBe(false);
    expect(isStale(withText('Charcoal'), images, stored.nodeId)).toBe(true);
  });
});
