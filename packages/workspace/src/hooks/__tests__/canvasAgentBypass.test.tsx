import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { editNodesTool, nodeGraphTool, runNodeTool } from '../../services/canvasAgent/tools/nodeTools';
import { generateNode, graphOf, item, toolNode, videoNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { openNodeAgent } from '../../test/nodeAgentHarness';

const PHOTO = { nodeId: 'media:photo', itemId: 'photo' };
const GRAPH = graphOf({
  nodes: [toolNode('crop', 'crop'), generateNode('paint'), videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } })],
  edges: [wire('a', PHOTO, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'film', 'start')],
  groups: [{ id: 'g', title: 'Prep', color: 'image', nodeIds: ['crop', 'paint'] }],
});
const open = () => openNodeAgent({ nodeGraph: GRAPH, images: [item('photo')] });
const bypassedIn = (app: ReturnType<typeof open>) => app.state().nodeGraph.nodes.filter(({ bypassed }) => bypassed).map(({ id }) => id).sort();

describe('the assistant bypasses nodes', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('skips a step, says what arrives instead, and one undo brings it back', async () => {
    const app = open();
    const { context } = app.tools();
    const { result } = await app.run(() => editNodesTool.run({ action: 'bypass', nodeIds: ['crop', 'photo'] }, context));
    expect(result).toMatchObject({ changed: true, bypassed: ['crop'], cannotBeBypassed: { nodeIds: ['media:photo'] } });
    const film = await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'film' }, context));
    expect(film.result).toMatchObject({ inputs: [{ port: 'start', from: 'crop', itemId: 'photo', passedFrom: 'media:photo' }] });
    const crop = await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'crop' }, context));
    expect(crop.result).toMatchObject({ bypassed: true, state: 'blocked' });
    act(() => app.history().undo());
    expect(bypassedIn(app)).toEqual([]);
  });

  it('takes a group, turns it on again, and reports no change the second time', async () => {
    const app = open();
    const { context } = app.tools();
    await app.run(() => editNodesTool.run({ action: 'bypass', groupId: 'g' }, context));
    expect(bypassedIn(app)).toEqual(['crop', 'paint']);
    const again = await app.run(() => editNodesTool.run({ action: 'bypass', groupId: 'g' }, context));
    expect(again.result).toMatchObject({ changed: false });
    await app.run(() => editNodesTool.run({ action: 'unbypass', groupId: 'g' }, context));
    expect(bypassedIn(app)).toEqual([]);
    await expect(app.run(() => editNodesTool.run({ action: 'bypass', groupId: 'gone' }, context))).rejects.toThrow('group id');
    await expect(app.run(() => editNodesTool.run({ action: 'bypass', groupId: 'g', nodeIds: ['crop'] }, context))).rejects.toThrow('not both');
    await expect(app.run(() => editNodesTool.run({ action: 'bypass' }, context))).rejects.toThrow('needs nodeIds');
  });

  it('refuses to run a bypassed node, and lists it on the approval card of a run', async () => {
    const app = open();
    const { context, approvals } = app.tools('denied');
    await app.run(() => editNodesTool.run({ action: 'bypass', nodeIds: ['crop', 'paint'] }, context));
    await expect(app.run(() => runNodeTool.run({ nodeId: 'crop' }, context))).rejects.toThrow('bypassed');
    await expect(app.run(() => runNodeTool.run({ nodeId: 'crop', withUpstream: true }, context))).rejects.toThrow('bypassed');
    const { result } = await app.run(() => runNodeTool.run({ all: true }, context));
    expect(result).toMatchObject({ denied: true, bypassed: ['crop', 'paint'] });
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({ outputCount: 1, bypassed: ['Crop', 'Generate image'] });
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });
});
