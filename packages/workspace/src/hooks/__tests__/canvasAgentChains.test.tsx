import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../../../localization/index.mjs';
import type { BlindTestMapping } from '../../services/blindTestService';
import { createModelNameScrubber } from '../../services/canvasAgent/modelNames';
import { editNodesTool, nodeGraphTool, runNodeTool } from '../../services/canvasAgent/tools/nodeTools';
import { CRYSTAL_UPSCALER_MODEL_ID, NANO_BANANA_3_MODEL_ID } from '../../services/modelConfig';
import { generateNode, graphOf, item, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState, ProducingNode } from '../../services/nodeGraph/types';
import { openNodeAgent } from '../../test/nodeAgentHarness';

type Step = { nodeId: string; status: string; mediaIds: string[]; message?: string };
type ChainResult = { status: string; steps: Step[]; notRun?: Array<{ nodeId: string; reason: string }> };
type NodeResult = { node: { id: string; tool?: string; model?: { id: string }; inputs: unknown[]; state: string; stale?: true; groupId?: string }; groupId?: string };

const upscaler = (id: string): ProducingNode => ({
  id, kind: 'imageTool', tool: 'upscale', recipe: { provider: 'fal', modelId: CRYSTAL_UPSCALER_MODEL_ID, modelMode: 'image', prompt: '', options: { scaleFactor: 2 } },
});
const PAIR = graphOf({
  nodes: [generateNode('draw'), upscaler('sharpen')],
  edges: [wire('w1', { nodeId: 'draw' }, 'sharpen', 'source')],
  positions: { draw: { x: 0, y: 0 }, sharpen: { x: 500, y: 0 } },
});

const open = (nodeGraph: NodeGraphState = PAIR, options: Parameters<typeof openNodeAgent>[0] = {}) => {
  const app = openNodeAgent({ nodeGraph, ...options });
  let count = 0;
  const placeNext: Parameters<typeof app.handleGenerate.mockImplementation>[0] = async (_inputs, { runObserver }) => {
    count += 1;
    const id = `result-${count}`;
    act(() => app.history().setState(current => ({ ...current, images: [...current.images, item(id, { addedAt: count })] })));
    act(() => runObserver?.onPlaced?.({ mediaIds: [id], mediaType: 'image', modelLabel: 'Result' }));
  };
  app.handleGenerate.mockImplementation(placeNext);
  return { ...app, placeNext };
};

const chainOf = ({ result }: { result: unknown }) => result as ChainResult;

describe('the assistant runs several nodes', () => {
  it.each([[{ all: true }], [{ nodeId: 'sharpen', withUpstream: true }]])('asks once for %j, then runs each step with the result before it', async parameters => {
    const app = open();
    const { context, approvals } = app.tools();
    const outcome = await app.run(() => runNodeTool.run(parameters, context));
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({ outputCount: 2, steps: [{ prompt: 'Edited', fromSteps: [] }, { fromSteps: [1], details: expect.arrayContaining([expect.stringMatching(/2/)]) }] });
    expect(chainOf(outcome)).toMatchObject({ status: 'finished', steps: [{ nodeId: 'draw', status: 'done', mediaIds: ['result-1'] }, { nodeId: 'sharpen', status: 'done', mediaIds: ['result-2'] }] });
    expect(app.handleGenerate).toHaveBeenCalledTimes(2);
    expect(app.handleGenerate.mock.calls[1][0]).toMatchObject({ primaryImageId: 'result-1' });
    expect((await app.run(() => runNodeTool.run({ all: true }, context))).result).toMatchObject({ status: 'up_to_date' });
    expect(approvals).toHaveLength(1);
  });

  it('refuses a list with a node that does not run, instead of calling it up to date', async () => {
    const app = open();
    act(() => app.history().setState(state => ({ ...state, nodeGraph: { ...state.nodeGraph, nodes: [...state.nodeGraph.nodes, { id: 'words', kind: 'text', text: 'Hi' }] } })));
    const { context, approvals } = app.tools();
    await expect(app.run(() => runNodeTool.run({ nodeIds: ['draw', 'words'] }, context))).rejects.toMatchObject({ code: 'not_ready', message: expect.stringContaining('words') });
    expect(approvals).toHaveLength(0);
  });

  it('spends nothing when a step changes while the card waits, whichever step it is', async () => {
    const app = open();
    const { context } = app.tools(async () => {
      act(() => app.workspace().nodeViewProps.edits.updateRecipe('sharpen', recipe => ({ ...recipe, options: { scaleFactor: 4 } })));
      return 'approved';
    });
    await expect(app.run(() => runNodeTool.run({ all: true }, context))).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('does not run a node that was added while the card waits', async () => {
    const app = open();
    const { context } = app.tools(async () => {
      act(() => app.history().setState(current => ({ ...current, nodeGraph: { ...current.nodeGraph, nodes: [...current.nodeGraph.nodes, generateNode('extra')] } })));
      return 'approved';
    });
    await expect(app.run(() => runNodeTool.run({ all: true }, context))).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('keeps to the approved list when a node is added during the run, and stops when a later step changes', async () => {
    const app = open();
    app.handleGenerate.mockImplementationOnce(async (inputs, options) => {
      act(() => app.workspace().nodeViewProps.edits.updateRecipe('sharpen', recipe => ({ ...recipe, options: { scaleFactor: 4 } })));
      await app.placeNext(inputs, options);
    });
    const { context } = app.tools();
    const outcome = await app.run(() => runNodeTool.run({ all: true }, context));
    expect(chainOf(outcome)).toMatchObject({ status: 'inputs_changed', steps: [{ status: 'done', mediaIds: ['result-1'] }, { status: 'skipped' }] });
    expect(app.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('reports a failed step, and continues from it the next time', async () => {
    const app = open();
    app.handleGenerate.mockImplementationOnce(app.placeNext).mockImplementationOnce(async (_inputs, { runObserver }) => { runObserver?.onError?.('Down'); });
    const { context, approvals } = app.tools();
    expect(chainOf(await app.run(() => runNodeTool.run({ all: true }, context)))).toMatchObject({ status: 'failed', steps: [{ status: 'done' }, { status: 'failed', message: 'Down' }] });
    await app.run(() => runNodeTool.run({ all: true }, context));
    expect(approvals.map(({ outputCount }) => outputCount)).toEqual([2, 1]);
    expect(app.handleGenerate).toHaveBeenCalledTimes(3);
  });

  it('runs branches at the same time, and a failure skips only the steps that need it', async () => {
    const app = open(graphOf({
      nodes: [generateNode('draw'), upscaler('sharpen'), generateNode('other')],
      edges: PAIR.edges, positions: { ...PAIR.positions, other: { x: 0, y: 900 } },
    }));
    let finishOther = () => {};
    const otherStarted = new Promise<void>(started => { finishOther = started; });
    app.handleGenerate
      .mockImplementationOnce(async (_inputs, { runObserver }) => { await otherStarted; runObserver?.onError?.('Down'); })
      .mockImplementationOnce(async (inputs, options) => { finishOther(); await app.placeNext(inputs, options); });
    const { context, approvals } = app.tools();
    const { result } = await app.run(() => runNodeTool.run({ all: true }, context));
    expect(approvals).toHaveLength(1);
    expect(Object.fromEntries((result as ChainResult).steps.map(({ nodeId, status }) => [nodeId, status]))).toEqual({ draw: 'failed', sharpen: 'skipped', other: 'done' });
    expect(result).toMatchObject({ status: 'failed', message: expect.stringContaining('do not need it still ran') });
  });

  it('runs a list of nodes after one approval, and refuses an unknown id', async () => {
    const app = open(graphOf({ nodes: [...PAIR.nodes, generateNode('other')], edges: PAIR.edges, positions: { ...PAIR.positions, other: { x: 0, y: 900 } } }));
    const { context, approvals } = app.tools();
    await expect(app.run(() => runNodeTool.run({ nodeIds: ['sharpen', 'gone'] }, context))).rejects.toMatchObject({ code: 'unknown_node' });
    const { result } = await app.run(() => runNodeTool.run({ nodeIds: ['sharpen', 'draw'] }, context));
    expect(result).toMatchObject({ status: 'finished', steps: [{ nodeId: 'draw' }, { nodeId: 'sharpen' }] });
    expect(approvals).toHaveLength(1);
    expect(app.handleGenerate).toHaveBeenCalledTimes(2);
  });

  it('starts nothing while a person runs the same nodes', async () => {
    const app = open();
    app.handleGenerate.mockImplementation(() => new Promise(() => {}));
    act(() => { void app.workspace().nodeViewProps.runNode('draw'); });
    const { context, approvals } = app.tools();
    await expect(app.run(() => runNodeTool.run({ all: true }, context))).rejects.toMatchObject({ code: 'already_running' });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'sharpen', withUpstream: true }, context))).rejects.toMatchObject({ code: 'already_running' });
    expect(approvals).toEqual([]);
    expect(app.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('runs only the nodes of a group, and says which are blocked', async () => {
    const app = open(graphOf({ nodes: [generateNode('draw'), generateNode('other'), { id: 'loose', kind: 'imageTool', tool: 'removeBackground' }] }));
    const { context, approvals } = app.tools();
    const grouped = (await app.run(() => editNodesTool.run({ action: 'group', nodeIds: ['draw', 'loose'], title: 'Fox', color: 'amber' }, context))).result as NodeResult;
    const outcome = chainOf(await app.run(() => runNodeTool.run({ groupId: grouped.groupId }, context)));
    expect(outcome).toMatchObject({ status: 'finished', steps: [{ nodeId: 'draw' }], notRun: [{ nodeId: 'loose', reason: expect.any(String) }] });
    expect(approvals[0]).toMatchObject({ steps: [{}], blocked: [{ reason: expect.any(String) }] });
    expect(app.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('keeps every model name out of the list in a blind test', async () => {
    const blindTestMapping: BlindTestMapping = new Map();
    const app = open(PAIR, { blindTestMapping });
    app.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => { runObserver?.onError?.('fal-ai/crystal-upscaler: GPT Image 2.6 is down'); });
    const { context, approvals } = app.tools();
    const outcome = await app.run(() => runNodeTool.run({ all: true }, context));
    const text = JSON.stringify([outcome, approvals]);
    expect(createModelNameScrubber(['Crystal', 'Flux'])(text, '#')).toBe(text);
    expect(text).not.toMatch(/fal-ai|gpt|clarity|crystal/i);
  });
});

describe('the assistant builds tool nodes and groups', () => {
  it.each(['upscale', 'removeBackground', 'layerize'] as const)('adds a %s node wired to an image, in one undo step', async tool => {
    const app = open(graphOf({}), { images: [item('photo')] });
    const { context } = app.tools();
    const { node } = (await app.run(() => editNodesTool.run({ action: 'add', kind: tool, itemId: 'photo' }, context))).result as NodeResult;
    expect(node).toMatchObject({ tool, inputs: [{ port: 'source', itemId: 'photo' }], state: 'ready' });
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toEqual([]);
  });

  it('chooses a model the tool offers, and refuses others with the list', async () => {
    const app = open(graphOf({}), { images: [item('photo')] });
    const { context } = app.tools();
    const { node } = (await app.run(() => editNodesTool.run({ action: 'add', kind: 'upscale', itemId: 'photo', modelId: CRYSTAL_UPSCALER_MODEL_ID }, context))).result as NodeResult;
    expect(node.model?.id).toBe(CRYSTAL_UPSCALER_MODEL_ID);
    const changed = (await app.run(() => editNodesTool.run({ action: 'set', nodeId: node.id, modelId: NANO_BANANA_3_MODEL_ID }, context))).result as NodeResult;
    expect(changed.node.model?.id).toBe(NANO_BANANA_3_MODEL_ID);
    await expect(app.run(() => editNodesTool.run({ action: 'set', nodeId: node.id, modelId: 'alibaba/happy-wan' }, context))).rejects.toMatchObject({ code: 'unknown_model', extra: { allowed: expect.arrayContaining([CRYSTAL_UPSCALER_MODEL_ID]) } });
  });

  it('runs background removal beside the source, and calls it paid without a model', async () => {
    const app = open(graphOf({ nodes: [{ id: 'cut', kind: 'imageTool', tool: 'removeBackground' }], edges: [wire('w', { nodeId: 'media:photo', itemId: 'photo' }, 'cut', 'source')] }), { images: [item('photo')] });
    const { context, approvals } = app.tools('denied');
    expect((await app.run(() => runNodeTool.run({ nodeId: 'cut' }, context))).denied).toBe(true);
    expect(approvals).toEqual([expect.objectContaining({ toolClass: 'paid', inputIds: ['photo'], modelLabel: expect.stringMatching(/background/i) })]);
  });

  it('makes, renames, recolours and ungroups a group, each as one undo step', async () => {
    const app = open();
    const { context } = app.tools();
    const list = async () => (await app.run(() => nodeGraphTool.run({ action: 'list' }, context))).result as { groups?: Array<{ id: string; title: string; color: string; nodeIds: string[] }> };
    const { groupId } = (await app.run(() => editNodesTool.run({ action: 'group', nodeIds: ['draw', 'sharpen'] }, context))).result as NodeResult;
    expect((await list()).groups).toEqual([expect.objectContaining({ id: groupId, title: 'Group 1', color: 'blue', nodeIds: ['draw', 'sharpen'] })]);
    await app.run(() => editNodesTool.run({ action: 'update_group', groupId, title: 'Opening', color: 'purple' }, context));
    expect((await list()).groups).toEqual([expect.objectContaining({ title: 'Opening', color: 'purple' })]);
    act(() => app.history().undo());
    expect((await list()).groups).toEqual([expect.objectContaining({ title: 'Group 1', color: 'blue' })]);
    await app.run(() => editNodesTool.run({ action: 'ungroup', groupId }, context));
    expect(await list()).not.toHaveProperty('groups');
    expect(app.state().nodeGraph.nodes).toHaveLength(2);
    await expect(app.run(() => editNodesTool.run({ action: 'ungroup', groupId }, context))).rejects.toMatchObject({ code: 'unknown_group' });
    await expect(app.run(() => editNodesTool.run({ action: 'group', nodeIds: ['ghost'] }, context))).rejects.toMatchObject({ code: 'unknown_node' });
  });

  it('names a group in the language of the app when it gets no title', async () => {
    const app = open(PAIR, { t: (key, values) => formatMessage('ja', key, values) });
    await app.run(() => editNodesTool.run({ action: 'group', nodeIds: ['draw'] }, app.tools().context));
    expect(app.state().nodeGraph.groups).toEqual([expect.objectContaining({ title: formatMessage('ja', 'nodes.group.defaultName', { number: 1 }) })]);
    expect(app.state().nodeGraph.groups?.[0].title).not.toBe('Group 1');
  });

  it('marks a node whose settings changed after its result', async () => {
    const app = open();
    const { context } = app.tools();
    await app.run(() => runNodeTool.run({ all: true }, context));
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'draw', prompt: 'A blue fox' }, context));
    const { nodes } = (await app.run(() => nodeGraphTool.run({ action: 'list' }, context))).result as { nodes: Array<{ id: string; stale?: true }> };
    expect(nodes.find(({ id }) => id === 'draw')?.stale).toBe(true);
    vi.restoreAllMocks();
  });
});
