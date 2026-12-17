import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeNode } from '../../../test/fakeAgentHost';
import type { ChainStart } from '../../../hooks/useNodeChainRunner';
import { FLUX_3_VIDEO_MODEL_ID } from '../../modelConfig';
import type { AgentChainStep, AgentNodeChain, AgentNodeSummary } from '../types';
import { AgentToolError } from '../tools/defineTool';
import { appChromeTool } from '../tools/chromeTools';
import { editNodesTool, nodeGraphTool, removeNodesTool, runNodeTool } from '../tools/nodeTools';

type ListResult = { total: number; nextOffset: number | null; cutForSize?: boolean; order: string; nodes: AgentNodeSummary[] };

const open = (overrides: Parameters<typeof createFakeAgentHost>[0], ...decide: Parameters<typeof createToolContext> extends [unknown, ...infer Rest] ? Rest : never) => {
  const fake = createFakeAgentHost(overrides);
  return { ...fake, ...createToolContext(fake.host, ...decide) };
};

const listOf = (outcome: { result: unknown }) => outcome.result as ListResult;

describe('node_graph', () => {
  it('lists nodes newest first in pages', async () => {
    const { context } = open({ nodes: Array.from({ length: 5 }, (_, index) => fakeNode(`n${index}`)) });
    const first = listOf(await nodeGraphTool.run({ action: 'list', limit: 2 }, context));
    expect(first).toMatchObject({ total: 5, nextOffset: 2, order: 'newest first' });
    expect(first.nodes.map(({ id }) => id)).toEqual(['n4', 'n3']);
    const last = listOf(await nodeGraphTool.run({ action: 'list', limit: 2, offset: 4 }, context));
    expect(last).toMatchObject({ nextOffset: null, nodes: [{ id: 'n0' }] });
  });

  it('cuts a page to the size budget and says where to continue', async () => {
    const nodes = Array.from({ length: 30 }, (_, index) => fakeNode(`n${index}`, { promptPreview: 'x'.repeat(900) }));
    const result = listOf(await nodeGraphTool.run({ action: 'list', limit: 30 }, open({ nodes }).context));
    expect(result.cutForSize).toBe(true);
    expect(result.nextOffset).toBe(result.nodes.length);
    expect(JSON.stringify(result).length).toBeLessThan(12_500);
  });

  it('gets a node by the item it made, with its settings and their allowed values', async () => {
    const settings = [{ id: 'size', label: 'Size', value: 'a', disabled: false, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'Big' }] }];
    const { context } = open({ nodes: [fakeNode('n', { resultIds: ['made'], settings })] });
    expect((await nodeGraphTool.run({ action: 'get', itemId: 'made' }, context)).result).toMatchObject({
      id: 'n', prompt: 'A red fox', settings: [{ id: 'size', value: 'a', options: ['a (A)', 'b (Big)'] }], ports: [{ id: 'prompt', max: 1 }, { id: 'source' }],
    });
    await expect(async () => nodeGraphTool.run({ action: 'get', nodeId: 'ghost' }, context)).rejects.toMatchObject({ code: 'unknown_node' });
    await expect(async () => nodeGraphTool.run({ action: 'get' }, context)).rejects.toMatchObject({ code: 'missing_node' });
  });

  it('adds a note for a model with settings that are not obvious, but not in a blind test', async () => {
    const { context, host } = open({ nodes: [fakeNode('n', { model: { id: FLUX_3_VIDEO_MODEL_ID, label: 'Flux 3' } })] });
    expect((await nodeGraphTool.run({ action: 'get', nodeId: 'n' }, context)).result).toMatchObject({ note: expect.stringContaining('references') });
    host.modelNamesHidden = () => true;
    expect((await nodeGraphTool.run({ action: 'get', nodeId: 'n' }, context)).result).not.toHaveProperty('note');
  });

  it('shortens long option lists and texts to stay in budget', async () => {
    const options = Array.from({ length: 200 }, (_, index) => ({ value: `option-${index}`, label: `A long option label ${index}` }));
    const settings = Array.from({ length: 10 }, (_, index) => ({ id: `s${index}`, label: 'Setting', value: 'option-0', disabled: false, options }));
    const { context } = open({ nodes: [fakeNode('n', { prompt: 'p'.repeat(5000), settings })] });
    const { result } = await nodeGraphTool.run({ action: 'get', nodeId: 'n' }, context);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(12_000);
    expect(result).toMatchObject({ promptTruncated: true, settings: expect.arrayContaining([expect.objectContaining({ moreOptions: expect.any(Number) })]) });
  });
});

describe('edit_nodes', () => {
  it('folds and unfolds one node, named by its id or an item it shows', async () => {
    const { context, state } = open({ nodes: [fakeNode('draft', { resultIds: ['fox'] })] });
    expect((await editNodesTool.run({ action: 'fold', nodeId: 'draft' }, context)).result).toMatchObject({ nodeId: 'draft', showSettings: false });
    expect(state.nodeFolds).toEqual({ draft: true });
    expect((await editNodesTool.run({ action: 'unfold', nodeId: 'fox' }, context)).result).toMatchObject({ nodeId: 'draft', showSettings: true });
    expect(state.nodeFolds).toEqual({ draft: false });
    await expect(async () => editNodesTool.run({ action: 'fold', nodeId: 'ghost' }, context)).rejects.toMatchObject({ code: 'unknown_node' });
    expect((await editNodesTool.run({ action: 'fold' }, context)).result).toMatchObject({ everyNode: true, showSettings: false, undoStep: false });
    expect(state.workspaceView.showSettings).toBe(false);
    state.viewLocked = true;
    await expect(async () => editNodesTool.run({ action: 'fold', nodeId: 'draft' }, context)).rejects.toMatchObject({ code: 'view_locked' });
  });

  it('sends one edit, offers undo and says when the node view is closed', async () => {
    const { context, state } = open({ nodes: [fakeNode('n')] });
    const outcome = await editNodesTool.run({ action: 'connect', itemId: 'photo', nodeId: 'n', port: 'source' }, context);
    expect(state.nodeEdits).toEqual([{ action: 'connect', from: 'photo', to: 'n', port: 'source', pinItemId: undefined }]);
    expect(outcome).toMatchObject({ result: { changed: true, node: { id: 'n' }, note: expect.stringContaining('set_view_mode') }, card: { action: 'nodes', editId: 'node-edit-1' } });
  });

  it('names parameters the action does not use', async () => {
    const { context } = open({ nodes: [fakeNode('n')] });
    const { result } = await editNodesTool.run({ action: 'tidy', prompt: 'ignored' }, context);
    expect(result).toMatchObject({ unusedParameters: ['prompt'] });
  });

  it.each([
    [{ action: 'add' } as const, 'missing_kind'],
    [{ action: 'add', kind: 'image', itemId: 'a', from: 'b' } as const, 'conflicting_sources'],
    [{ action: 'connect', from: 'a' } as const, 'missing_to'],
    [{ action: 'connect', to: 'a' } as const, 'missing_from'],
    [{ action: 'set', prompt: 'x' } as const, 'missing_node_id'],
    [{ action: 'set', nodeId: 'n' } as const, 'nothing_to_set'],
    [{ action: 'move' } as const, 'missing_positions'],
  ])('refuses %j before touching the canvas', async (parameters, code) => {
    const { context, state } = open({ nodes: [fakeNode('n')] });
    await expect(editNodesTool.run(parameters, context)).rejects.toMatchObject({ code });
    expect(state.nodeEdits).toEqual([]);
  });

  it('explains how to add a tool node when kind is missing', async () => {
    const { context } = open({ nodes: [fakeNode('n')] });
    await expect(editNodesTool.run({ action: 'add', from: 'n' }, context)).rejects.toThrow(/"kind": "upscale"/);
  });

  it('passes a refusal on with its details, and waits while the user is editing', async () => {
    const refused = open({ nodeEditResult: { ok: false, code: 'port_full', message: 'Full', details: { limit: 1 } } });
    await expect(editNodesTool.run({ action: 'connect', from: 'a', to: 'b' }, refused.context)).rejects.toMatchObject({ code: 'port_full', extra: { limit: 1 } });
    await expect(editNodesTool.run({ action: 'tidy' }, open({ canvasBusy: true }).context)).rejects.toMatchObject({ code: 'canvas_busy' });
  });

  it('refuses after another project was opened', async () => {
    const { context, state } = open({ nodes: [fakeNode('n')] });
    await nodeGraphTool.run({ action: 'list' }, context);
    state.documentVersion += 1;
    await expect(editNodesTool.run({ action: 'tidy' }, context)).rejects.toMatchObject({ code: 'project_changed' });
    expect(state.nodeEdits).toEqual([]);
  });
});

describe('remove_nodes', () => {
  it('does not ask for empty drafts, and skips nodes that show canvas items', async () => {
    const { context, approvals, state } = open({ nodes: [fakeNode('draft', { isDraft: true }), fakeNode('shown', { origin: 'derived' })] });
    const outcome = await removeNodesTool.run({ nodeIds: ['draft', 'shown', 'ghost'] }, context);
    expect(approvals).toEqual([]);
    expect(outcome.result).toEqual({ removed: ['draft'], skipped: [{ id: 'shown', reason: 'shows_canvas_items' }, { id: 'ghost', reason: 'unknown_node' }] });
    expect(state.nodes.map(({ id }) => id)).toEqual(['shown']);
  });

  it('asks for anything else, and keeps the nodes when declined or changed', async () => {
    const declined = open({ nodes: [fakeNode('n'), fakeNode('draft', { isDraft: true })] }, 'denied');
    expect((await removeNodesTool.run({ nodeIds: ['n', 'draft'] }, declined.context)).denied).toBe(true);
    expect(declined.approvals).toEqual([expect.objectContaining({ tool: 'remove_nodes', toolClass: 'destructive', outputCount: 2 })]);
    const changed = open({ nodes: [fakeNode('n')] }, async () => {
      changed.state.nodes = [fakeNode('n', { prompt: 'Mine' })];
      return 'approved';
    });
    await expect(removeNodesTool.run({ nodeIds: ['n'] }, changed.context)).rejects.toMatchObject({ code: 'nodes_changed' });
    expect([declined.state.nodes.length, changed.state.nodes.length]).toEqual([2, 1]);
  });
});

describe('run_node', () => {
  it('always asks, runs once and returns the new media', async () => {
    const { context, approvals, state } = open({ nodes: [fakeNode('n')] });
    expect((await runNodeTool.run({ nodeId: 'n' }, context)).result).toMatchObject({ status: 'placed', mediaIds: ['node-result-1'], nodeId: 'n' });
    expect(approvals).toEqual([expect.objectContaining({ tool: 'run_node', toolClass: 'paid', modelLabel: 'Image A', prompt: 'A red fox' })]);
    expect(state.nodeRuns).toEqual(['n']);
  });

  it('returns the job of a video without waiting for it', async () => {
    const { context } = open({ nodes: [fakeNode('n', { makes: 'video' })] });
    expect(await runNodeTool.run({ nodeId: 'n' }, context)).toMatchObject({ result: { status: 'submitted', jobId: 'node-job-1' }, card: { kind: 'job' } });
  });

  it.each([['denied'], ['expired']] as const)('never runs when the request is %s', async decision => {
    const { context, state } = open({ nodes: [fakeNode('n')] }, decision);
    expect((await runNodeTool.run({ nodeId: 'n' }, context)).denied).toBe(true);
    expect(state.nodeRuns).toEqual([]);
  });

  it.each([
    ['the prompt', { prompt: 'Another' }],
    ['an input', { inputs: [{ port: 'source', from: 'media:b', itemId: 'b' }] }],
    ['the results', { resultIds: ['other'] }],
    ['the state', { state: 'running' }],
  ] as const)('spends nothing when %s changed after approval', async (_name, change) => {
    const fake = open({ nodes: [fakeNode('n')] }, async () => {
      fake.state.nodes = [fakeNode('n', change as Parameters<typeof fakeNode>[1])];
      return 'approved';
    });
    await expect(runNodeTool.run({ nodeId: 'n' }, fake.context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(fake.state.nodeRuns).toEqual([]);
  });

  it('does not ask for a node that is blocked, running or unknown', async () => {
    const { context, approvals } = open({ nodes: [fakeNode('blocked', { state: 'blocked', blockedReason: 'Write a prompt first' }), fakeNode('busy', { state: 'running' })] });
    await expect(runNodeTool.run({ nodeId: 'blocked' }, context)).rejects.toMatchObject({ code: 'not_ready', message: 'Write a prompt first' });
    await expect(runNodeTool.run({ nodeId: 'busy' }, context)).rejects.toMatchObject({ code: 'already_running' });
    await expect(runNodeTool.run({ nodeId: 'ghost' }, context)).rejects.toMatchObject({ code: 'unknown_node' });
    expect(approvals).toEqual([]);
  });

  it.each([
    [{ status: 'inputs_changed' } as const, 'inputs_changed'],
    [{ status: 'already_running' } as const, 'already_running'],
    [{ status: 'blocked', message: 'No input' } as const, 'not_ready'],
    [{ status: 'failed', message: 'Down', itemIds: [] } as { status: 'failed'; message: string; itemIds: string[] }, 'generation_failed'],
    [{ status: 'not_started' } as const, 'not_started'],
  ])('reports the outcome %j as %s', async (nodeRunOutcome, code) => {
    const { context } = open({ nodes: [fakeNode('n')], nodeRunOutcome });
    const error = await Promise.resolve(runNodeTool.run({ nodeId: 'n' }, context)).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AgentToolError);
    expect(error).toMatchObject({ code });
  });
});

describe('set_view_mode with focusItemId', () => {
  it('returns the highlighted chain with ids, names and ports, within budget', async () => {
    const ids = Array.from({ length: 80 }, (_, index) => `n${index}`);
    const nodes = ids.map((id, index) => fakeNode(id, { resultIds: [`item-${index}`], inputs: [{ port: 'source', from: `n${index - 1}`, itemId: `item-${index - 1}` }] }));
    const items = [{ id: 'photo' }] as never;
    const { context } = open({ nodes: nodes.slice(0, 2), nodeChains: { photo: ['n0', 'n1'] }, items });
    const { result } = await appChromeTool.run({ action: 'set_view_mode', viewMode: 'nodes', focusItemId: 'photo' }, context);
    expect(result).toMatchObject({ highlighted: { nodeCount: 2, nodes: [{ id: 'n0' }, { id: 'n1', name: 'Generate image: Image A', itemIds: ['item-1'], inputs: [{ port: 'source', from: 'n0', itemId: 'item-0' }] }] } });
    const long = open({ nodes, nodeChains: { photo: ids }, items });
    const big = (await appChromeTool.run({ action: 'set_view_mode', viewMode: 'nodes', focusItemId: 'photo' }, long.context)).result as { highlighted: { nodeCount: number; nodes: unknown[]; notListed: number } };
    expect(big.highlighted.nodeCount).toBe(80);
    expect(big.highlighted.nodes.length + big.highlighted.notListed).toBe(80);
    expect(JSON.stringify(big).length).toBeLessThan(6_000);
  });
});

const chainStep = (nodeId: string, change: Partial<AgentChainStep> = {}): AgentChainStep => ({
  nodeId, needs: [], signature: `sign-${nodeId}`, name: `Step ${nodeId}`, modelLabel: 'Image A', details: ['Scale: 2x'], prompt: 'A red fox', inputIds: [], fromSteps: [], mode: 'image', ...change,
});
const chainOf = (...steps: AgentChainStep[]): Extract<AgentNodeChain, { ok: true }> => ({ ok: true, documentVersion: 1, steps, blocked: [], bypassed: [] });
const THREE_STEPS = chainOf(chainStep('a'), chainStep('b', { needs: ['a'], fromSteps: [1] }), chainStep('c', { needs: ['b'], fromSteps: [2] }));

describe('run_node for several nodes', () => {
  const nodes = ['a', 'b', 'c'].map(id => fakeNode(id));

  it.each([
    [{}], [{ nodeId: 'a', all: true }], [{ nodeId: 'a', groupId: 'g' }], [{ all: true, groupId: 'g' }], [{ withUpstream: true }], [{ all: false }],
  ])('needs exactly one target, not %j', async parameters => {
    const { context, approvals } = open({ nodes, nodeChain: THREE_STEPS });
    await expect(async () => runNodeTool.run(parameters, context)).rejects.toMatchObject({ code: 'missing_target' });
    expect(approvals).toEqual([]);
  });

  it.each([[{ all: true }], [{ groupId: 'g' }], [{ nodeId: 'c', withUpstream: true }]])('lists every step of %j once, and runs that list', async parameters => {
    const { context, approvals, state } = open({ nodes, nodeChain: THREE_STEPS });
    const outcome = await runNodeTool.run(parameters, context);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({ tool: 'run_node', toolClass: 'paid', outputCount: 3, steps: [{ name: 'Step a', details: ['Scale: 2x'], prompt: 'A red fox' }, { fromSteps: [1] }, { fromSteps: [2] }] });
    expect(approvals[0]).not.toHaveProperty('alwaysAsk');
    expect(state.nodeChainRuns).toEqual([{ documentVersion: 1, steps: THREE_STEPS.steps }]);
    expect(state.nodeRuns).toEqual([]);
    expect(outcome).toMatchObject({
      result: { status: 'finished', steps: [{ nodeId: 'a', status: 'done', mediaIds: ['a-result'] }, { nodeId: 'b' }, { nodeId: 'c' }] },
      card: { kind: 'media', mediaIds: ['a-result', 'b-result', 'c-result'] },
    });
  });

  it('names the model of the results only when they share one', async () => {
    const { context, state } = open({ nodes, nodeChain: chainOf(chainStep('a'), chainStep('b')) });
    expect((await runNodeTool.run({ all: true }, context)).card).toMatchObject({ modelLabel: 'Image A' });
    state.nodeChain = chainOf(chainStep('a'), chainStep('b', { modelLabel: 'Image B' }));
    expect((await runNodeTool.run({ all: true }, context)).card).toMatchObject({ modelLabel: '' });
  });

  it('lists a hundred steps without cutting the list', async () => {
    const { context, approvals } = open({ nodes, nodeChain: chainOf(...Array.from({ length: 100 }, (_, index) => chainStep(`n${index}`))) });
    await runNodeTool.run({ all: true }, context);
    expect(approvals[0].steps).toHaveLength(100);
  });

  it('leaves out a skipped node and everything that needs it, and renumbers the rest', async () => {
    const nodeChain = chainOf(chainStep('a'), chainStep('x'), chainStep('b', { needs: ['a'], fromSteps: [1] }), chainStep('y', { needs: ['x'], fromSteps: [2] }));
    const { context, approvals, state } = open({ nodes, nodeChain });
    await runNodeTool.run({ all: true, skipNodeIds: ['a'] }, context);
    expect(approvals[0].steps?.map(({ name, fromSteps }) => [name, fromSteps])).toEqual([['Step x', []], ['Step y', [1]]]);
    expect(state.nodeChainRuns[0].steps.map(({ nodeId }) => nodeId)).toEqual(['x', 'y']);
  });

  it('still names the blocked nodes when the request is declined', async () => {
    const { context } = open({ nodes, nodeChain: { ...chainOf(chainStep('a')), blocked: [{ nodeId: 'b', name: 'B', reason: 'Write a prompt first', message: 'Write a prompt first' }] } }, 'denied');
    expect((await runNodeTool.run({ all: true }, context)).result).toMatchObject({ denied: true, notRun: [{ nodeId: 'b', reason: 'Write a prompt first' }] });
  });

  it.each([['denied'], ['expired']] as const)('starts nothing when the request is %s', async decision => {
    const { context, state } = open({ nodes, nodeChain: THREE_STEPS }, decision);
    expect((await runNodeTool.run({ all: true }, context)).denied).toBe(true);
    expect(state.nodeChainRuns).toEqual([]);
  });

  it.each<[string, AgentNodeChain]>([
    ['a step was added', chainOf(...THREE_STEPS.steps, chainStep('d'))],
    ['a step is gone', chainOf(...THREE_STEPS.steps.slice(0, 2))],
    ['a step changed', chainOf(chainStep('a', { signature: 'other' }), ...THREE_STEPS.steps.slice(1))],
    ['the project changed', { ...THREE_STEPS, documentVersion: 2 }],
    ['one of the nodes is running', { ok: false, code: 'already_running', message: 'Busy' }],
  ])('starts nothing when %s after approval', async (_name, changed) => {
    const fake = open({ nodes, nodeChain: THREE_STEPS }, async () => {
      fake.state.nodeChain = changed;
      return 'approved';
    });
    await expect(async () => runNodeTool.run({ all: true }, fake.context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(fake.state.nodeChainRuns).toEqual([]);
  });

  it('does not ask when nothing is left to run, and lists what is blocked', async () => {
    const { context, approvals, state } = open({ nodes, nodeChain: chainOf() });
    expect((await runNodeTool.run({ all: true }, context)).result).toMatchObject({ status: 'up_to_date', steps: [] });
    state.nodeChain = { ...chainOf(), blocked: [{ nodeId: 'a', name: 'Step a', reason: 'Schreib etwas', message: 'Write a prompt first' }] };
    await expect(async () => runNodeTool.run({ all: true }, context)).rejects.toMatchObject({ code: 'not_ready', extra: { notRun: [{ nodeId: 'a', reason: 'Write a prompt first' }] } });
    state.nodeChain = { ok: false, code: 'already_running', message: 'Busy' };
    await expect(async () => runNodeTool.run({ all: true }, context)).rejects.toMatchObject({ code: 'already_running' });
    expect(approvals).toEqual([]);
  });

  it('reports what finished, failed and was skipped', async () => {
    const { context } = open({
      nodes, nodeChain: THREE_STEPS,
      nodeChainOutcome: { status: 'failed', steps: [{ nodeId: 'a', status: 'done', itemIds: ['one'] }, { nodeId: 'b', status: 'failed', itemIds: [], message: 'Down' }, { nodeId: 'c', status: 'skipped', itemIds: [] }] },
    });
    expect((await runNodeTool.run({ all: true }, context)).result).toMatchObject({
      status: 'failed', steps: [{ status: 'done', mediaIds: ['one'] }, { status: 'failed', message: 'Down' }, { status: 'skipped' }], message: expect.stringContaining('kept'),
    });
  });

  it('says nothing was charged when the list changed before its first step', async () => {
    const { context } = open({ nodes, nodeChain: THREE_STEPS, nodeChainOutcome: { status: 'inputs_changed', steps: [{ nodeId: 'a', status: 'skipped', itemIds: [] }] } });
    await expect(async () => runNodeTool.run({ all: true }, context)).rejects.toMatchObject({ code: 'inputs_changed' });
  });

  it('runs a node alone when nothing before it has to run', async () => {
    const { context, approvals, state } = open({ nodes, nodeChain: chainOf(chainStep('a')) });
    await runNodeTool.run({ nodeId: 'a', withUpstream: true }, context);
    expect(approvals).toEqual([expect.not.objectContaining({ steps: expect.anything() })]);
    expect(state.nodeRuns).toEqual(['a']);
  });

  it('stops before the next step when the chat is stopped', async () => {
    const controller = new AbortController();
    const { context, host, state } = open({ nodes, nodeChain: THREE_STEPS });
    host.startNodeChain = () => new Promise(() => {});
    const running = runNodeTool.run({ all: true }, { ...context, signal: controller.signal });
    await new Promise(resolve => { setTimeout(resolve, 0); });
    controller.abort();
    expect((await running).result).toMatchObject({ status: 'stopping', message: expect.stringContaining('no further step starts') });
    expect(state.nodeChainStops).toBe(1);
  });

  it('reports how the run ended when it stops at once with the chat', async () => {
    const controller = new AbortController();
    const { context, host } = open({ nodes, nodeChain: THREE_STEPS });
    const end: { run?: (outcome: ChainStart) => void } = {};
    host.startNodeChain = () => new Promise(resolve => { end.run = resolve; });
    host.stopNodeChain = () => {
      setTimeout(() => end.run?.({ status: 'stopped', steps: ['a', 'b', 'c'].map((nodeId, index) => ({ nodeId, status: index === 0 ? 'done' as const : 'skipped' as const, itemIds: [] })) }), 5);
      return true;
    };
    const running = runNodeTool.run({ all: true }, { ...context, signal: controller.signal });
    await new Promise(resolve => { setTimeout(resolve, 0); });
    controller.abort();
    expect((await running).result).toMatchObject({ status: 'stopped', steps: [{ nodeId: 'a', status: 'done' }, { status: 'skipped' }, { status: 'skipped' }] });
  });

  it('says that every node to run was left out, not that all is up to date', async () => {
    const { context, approvals } = open({ nodes, nodeChain: THREE_STEPS });
    const { result } = await runNodeTool.run({ all: true, skipNodeIds: ['a', 'b', 'c'] }, context);
    expect(result).toMatchObject({ status: 'all_skipped', leftOut: ['a', 'b', 'c'] });
    expect(approvals).toEqual([]);
  });

  it('leaves a run of several nodes alone when the named node is not writing', async () => {
    const { context, state } = open({ nodes, nodeChain: THREE_STEPS });
    expect((await editNodesTool.run({ action: 'stop_run', nodeId: 'a' }, context)).result).toMatchObject({ stopping: false, message: expect.stringContaining('without nodeId') });
    await expect(async () => editNodesTool.run({ action: 'stop_run', nodeId: 'ghost' }, context)).rejects.toMatchObject({ code: 'unknown_node' });
    expect(state.nodeChainStops).toBe(0);
  });

  it('asks for a source when add names only a port', async () => {
    const { context, state } = open({ nodes });
    for (const request of [{ port: 'start' }, { pinItemId: 'fox' }] as const) {
      await expect(async () => editNodesTool.run({ action: 'add', kind: 'video', ...request }, context)).rejects.toMatchObject({ code: 'missing_source', message: expect.stringContaining('itemId') });
    }
    expect(state.nodeEdits).toEqual([]);
  });

  it('stops a run on request', async () => {
    const { context, state } = open({ nodes, nodeChain: THREE_STEPS });
    expect((await editNodesTool.run({ action: 'stop_run' }, context)).result).toMatchObject({ stopping: true });
    expect(state.nodeChainStops).toBe(1);
  });
});
