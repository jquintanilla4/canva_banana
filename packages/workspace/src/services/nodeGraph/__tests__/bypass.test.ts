import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { findArrivals, NOTHING_SEEN, rememberOpened } from '../autoDownloads';
import { areAllBypassed, canBypass } from '../bypass';
import { listBypassed, planChain } from '../chainPlan';
import { deriveGraphView } from '../deriveGraph';
import { bypassNodes, duplicateNode, recordRun, removeNodes } from '../graphEdits';
import { normalizeNodeGraph } from '../guards';
import { mediaNodeId } from '../nodeIds';
import { buildNodeRunInputs, resolveNodeInputs } from '../recipe';
import { findStaleNodeIds, signPlan } from '../runSignature';
import { createTemplate, insertTemplate, parseTemplate } from '../templates';
import { createAiTextNode } from '../textDrafts';
import type { GraphEdge, GraphNode, NodeGraphState } from '../types';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, producing, sequentialIds, toolNode, videoNode, wire } from './fixtures';

const PHOTO = item('photo');
const OTHER = item('other');
const CLIP = item('clip', { mediaType: 'video' });
const fromItem = (itemId: string) => ({ nodeId: mediaNodeId(itemId), itemId });
const FILM = videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } });
const OFF = { bypassed: true } as const;

const viewOf = (graph: NodeGraphState, images: readonly CanvasImage[]) => deriveGraphView(images, graph);
const inputsOf = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId = 'film') => resolveNodeInputs(viewOf(graph, images), nodeId, images);
const planOf = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId = 'film') => buildNodeRunInputs(viewOf(graph, images), nodeId, images);
const reasonOf = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId = 'film') => {
  const plan = planOf(graph, images, nodeId);
  return plan.ok === false ? plan.reason : undefined;
};
const setBypass = (graph: NodeGraphState, images: readonly CanvasImage[], nodeIds: string[], isOn = true) => (
  bypassNodes(graph, viewOf(graph, images), nodeIds, isOn, sequentialIds('new'))
);
const chain = (crop: Partial<GraphNode>, edges: GraphEdge[] = []) => graphOf({
  nodes: [toolNode('crop', 'crop', {}, crop as object), FILM],
  edges: [wire('a', fromItem('photo'), 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'film', 'start'), ...edges],
});

describe('what a bypassed node passes on', () => {
  it('sends the uncropped picture, and the cropped one again when bypass is off', () => {
    const images = [PHOTO, item('cut')];
    const cropped = { ...chain({}), runs: { crop: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 1 }] } };
    expect(inputsOf(cropped, images).ids.primaryImageId).toBe('cut');
    const off = setBypass(cropped, images, ['crop']).graph;
    expect(inputsOf(off, images).ids.primaryImageId).toBe('photo');
    const on = setBypass(off, images, ['crop'], false).graph;
    expect(on).toEqual(cropped);
  });

  it('passes the source of an image node, never its references', () => {
    const withSource = graphOf({
      nodes: [generateNode('paint', OFF), FILM],
      edges: [wire('r', fromItem('other'), 'paint', 'references'), wire('s', fromItem('photo'), 'paint', 'source'), wire('b', { nodeId: 'paint' }, 'film', 'start')],
    });
    expect(inputsOf(withSource, [PHOTO, OTHER]).ids.primaryImageId).toBe('photo');
    const withoutSource = { ...withSource, edges: withSource.edges.filter(({ id }) => id !== 's') };
    expect(reasonOf(withoutSource, [PHOTO, OTHER])).toEqual({ code: 'input_bypassed', port: 'start' });
  });

  it('follows several bypassed nodes in a row, and stops at a loop', () => {
    const row = graphOf({
      nodes: [toolNode('crop', 'crop', {}, OFF), toolNode('turn', 'rotate', {}, OFF), FILM],
      edges: [wire('a', fromItem('photo'), 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'turn', 'source'), wire('c', { nodeId: 'turn' }, 'film', 'start')],
    });
    expect(inputsOf(row, [PHOTO]).ids.primaryImageId).toBe('photo');
    const loop = { ...row, edges: [wire('a', { nodeId: 'turn' }, 'crop', 'source'), ...row.edges.slice(1)] };
    expect(reasonOf(loop, [PHOTO])).toEqual({ code: 'input_bypassed', port: 'start' });
  });

  it('passes nothing when the types differ', () => {
    const graph = graphOf({
      nodes: [videoNode('shoot', OFF), toolNode('trim', 'trim')],
      edges: [wire('a', fromItem('photo'), 'shoot', 'start'), wire('b', { nodeId: 'shoot' }, 'trim', 'media')],
    });
    expect(reasonOf(graph, [PHOTO], 'trim')).toEqual({ code: 'input_bypassed', port: 'media' });
  });

  it('passes a clip through a trim, and text through a writing node', () => {
    const trimmed = graphOf({
      nodes: [toolNode('trim', 'trim', {}, OFF), toolNode('frame', 'captureFrame')],
      edges: [wire('a', fromItem('clip'), 'trim', 'media'), wire('b', { nodeId: 'trim' }, 'frame', 'sourceVideo')],
    });
    expect(inputsOf(trimmed, [CLIP], 'frame').ids.sourceVideoId).toBe('clip');
    const written = graphOf({
      nodes: [{ id: 'words', kind: 'text', text: 'A kite' }, { ...createAiTextNode('write'), ...OFF }, generateNode('draw')],
      edges: [wire('a', { nodeId: 'words' }, 'write', 'text'), wire('b', { nodeId: 'write' }, 'draw', 'prompt')],
    });
    expect(inputsOf(written, [], 'draw').wiredText).toBe('A kite');
  });

  it('passes its input on even where the wire was fixed to one result', () => {
    const images = [PHOTO, item('one'), item('two')];
    const graph = graphOf({
      nodes: [generateNode('paint', OFF), FILM],
      edges: [wire('s', fromItem('photo'), 'paint', 'source'), wire('b', { nodeId: 'paint', itemId: 'one' }, 'film', 'start')],
      runs: { paint: [{ runId: 'r', itemIds: ['one', 'two'], signature: 's', at: 1 }] },
    });
    expect(inputsOf(graph, images).ids.primaryImageId).toBe('photo');
  });

  it('says the input is missing when what it would pass was deleted', () => {
    expect(reasonOf(chain(OFF), [])).toEqual({ code: 'input_missing', port: 'start' });
  });

  it('leaves the wires as they are drawn, and changes nothing without a bypass', () => {
    const view = viewOf(chain(OFF), [PHOTO]);
    expect(view.edges.map(({ from }) => from.nodeId)).toContain('crop');
    expect(view.runEdges.find(({ id }) => id === 'b')?.from).toEqual(fromItem('photo'));
    const plain = viewOf(chain({}), [PHOTO]);
    expect(plain.runEdges).toBe(plain.edges);
  });
});

describe('running around a bypassed node', () => {
  it('never runs it, and lists it for the review', () => {
    const graph = chain(OFF);
    const reading = { graph, images: [PHOTO], view: viewOf(graph, [PHOTO]) };
    expect(reasonOf(graph, [PHOTO], 'crop')).toEqual({ code: 'bypassed' });
    const plan = planChain(reading, { kind: 'all' });
    expect(plan.steps.map(({ nodeId, inputItemIds }) => [nodeId, inputItemIds])).toEqual([['film', ['photo']]]);
    expect(plan.blocked).toEqual([]);
    const namesIn = (scope: Parameters<typeof listBypassed>[1]) => listBypassed(reading.view, scope, planChain(reading, scope)).map(({ id }) => id);
    expect(namesIn({ kind: 'all' })).toEqual(['crop']);
    expect(namesIn({ kind: 'upstream', nodeId: 'film' })).toEqual(['crop']);
    expect(namesIn({ kind: 'nodes', nodeIds: ['film'] })).toEqual(['crop']);
    expect(namesIn({ kind: 'group', groupId: 'none' })).toEqual([]);
  });

  it('lists only the bypassed nodes next to the steps of one node, not those behind a current result', () => {
    const graph = graphOf({
      nodes: [toolNode('early', 'crop', {}, OFF), toolNode('turn', 'rotate'), toolNode('late', 'resize', {}, OFF), FILM],
      edges: [wire('a', fromItem('photo'), 'early', 'source'), wire('b', { nodeId: 'early' }, 'turn', 'source'), wire('c', { nodeId: 'turn' }, 'late', 'source'), wire('d', { nodeId: 'late' }, 'film', 'start')],
    });
    const namesIn = (current: NodeGraphState, images: CanvasImage[]) => {
      const reading = { graph: current, images, view: viewOf(current, images) };
      const scope = { kind: 'upstream', nodeId: 'film' } as const;
      return listBypassed(reading.view, scope, planChain(reading, scope)).map(({ id }) => id).sort();
    };
    expect(namesIn(graph, [PHOTO])).toEqual(['early', 'late']);
    const plan = planOf(graph, [PHOTO], 'turn');
    if (plan.ok === false) throw new Error(plan.reason.code);
    const turned = recordRun(graph, 'turn', { runId: 't', itemIds: ['turned'], signature: signPlan(plan, [PHOTO]), at: 1 });
    expect(namesIn(turned, [PHOTO, item('turned')])).toEqual(['late']);
  });

  it('waits for the step before the bypassed one', () => {
    const graph = graphOf({
      nodes: [generateNode('draw'), toolNode('crop', 'crop', {}, OFF), FILM],
      edges: [wire('a', { nodeId: 'draw' }, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'film', 'start')],
    });
    const { steps } = planChain({ graph, images: [], view: viewOf(graph, []) }, { kind: 'upstream', nodeId: 'film' });
    expect(steps.map(({ nodeId, needs }) => [nodeId, needs])).toEqual([['draw', []], ['film', ['draw']]]);
  });

  it('marks the next node as out of date, and as current again once bypass is off', () => {
    const images = [PHOTO, item('cut')];
    const cropped = { ...chain({}), runs: { crop: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 1 }] } };
    const plan = planOf(cropped, images);
    if (plan.ok === false) throw new Error(plan.reason.code);
    const after = [...images, item('movie', { mediaType: 'video' })];
    const filmed = recordRun(cropped, 'film', { runId: 'f', itemIds: ['movie'], signature: signPlan(plan, images), at: 2 });
    const isFilmStale = (graph: NodeGraphState) => findStaleNodeIds({ graph, images: after, view: viewOf(graph, after) }).has('film');
    expect(isFilmStale(filmed)).toBe(false);
    const off = setBypass(filmed, after, ['crop']).graph;
    expect(isFilmStale(off)).toBe(true);
    expect(isFilmStale(setBypass(off, after, ['crop'], false).graph)).toBe(false);
  });

  it('also marks a node that was made on the canvas from the result', () => {
    const base = chain({});
    const cut = item('cut');
    const edited = made('edited', imageRecipe({ primaryImageId: 'cut' }));
    const images = [PHOTO, cut, edited];
    const graph = { ...base, runs: { crop: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 1 }] } };
    const staleIn = (current: NodeGraphState) => {
      const view = viewOf(current, images);
      return findStaleNodeIds({ graph: current, images, view }).has(nodeOf(view, 'edited'));
    };
    expect(staleIn(graph)).toBe(false);
    expect(staleIn(setBypass(graph, images, ['crop']).graph)).toBe(true);
  });
});

describe('turning bypass on and off', () => {
  it('skips files and text, and reports only what changed', () => {
    const graph = graphOf({ nodes: [{ id: 'words', kind: 'text', text: 'x' }, generateNode('draw'), generateNode('done', OFF)] });
    const changed = setBypass(graph, [PHOTO], ['words', 'draw', 'done', mediaNodeId('photo')]);
    expect(changed.changedIds).toEqual(['draw']);
    expect([...changed.skippedIds].sort()).toEqual([mediaNodeId('photo'), 'words'].sort());
    const { nodes } = viewOf(changed.graph, [PHOTO]);
    expect(areAllBypassed(nodes)).toBe(true);
    expect(nodes.filter(canBypass)).toHaveLength(2);
    expect(areAllBypassed(nodes.filter(node => !canBypass(node)))).toBe(false);
  });

  it('keeps the results and settings of a node that only shows a canvas result', () => {
    const images = [PHOTO, made('drawn', imageRecipe({ primaryImageId: 'photo' }))];
    const before = viewOf(graphOf(), images);
    const { graph, changedIds: [nodeId] } = setBypass(graphOf(), images, [nodeOf(before, 'drawn')]);
    const node = producing(viewOf(graph, images), nodeId);
    expect(node.node).toMatchObject({ bypassed: true, recipe: { prompt: 'A red fox' } });
    expect(node.pickedItemId).toBe('drawn');
  });

  it('survives a save and reopen on every kind of step, and never on files or text', () => {
    const steps: GraphNode[] = [
      generateNode('draw', OFF), { id: 'cut', kind: 'imageTool', tool: 'removeBackground', ...OFF }, toolNode('crop', 'crop', {}, OFF),
      { id: 'hear', kind: 'transcribe', ...OFF }, { ...createAiTextNode('write'), ...OFF }, { id: 'save', kind: 'autoDownload', ...OFF },
    ];
    const reopened = normalizeNodeGraph(JSON.parse(JSON.stringify(graphOf({ nodes: [...steps, { id: 'words', kind: 'text', text: 'x', ...OFF }, { ...generateNode('odd'), bypassed: 'yes' as unknown as true }] }))));
    expect(reopened.nodes.filter(({ bypassed }) => bypassed).map(({ id }) => id)).toEqual(steps.map(({ id }) => id));
  });

  it('stays in a duplicate and in a saved workflow', () => {
    const graph = chain(OFF);
    const view = viewOf(graph, [PHOTO]);
    const copy = duplicateNode(graph, view, 'crop', { at: 1, position: { x: 0, y: 0 } }, sequentialIds('copy'));
    expect(copy?.graph.nodes.find(({ id }) => id === copy.nodeId)?.bypassed).toBe(true);
    const saved = createTemplate(view, ['crop', 'film'], { id: 't', name: 'Film', createdAt: 1, updatedAt: 1 } as Parameters<typeof createTemplate>[2]);
    if (saved.ok === false) throw new Error(saved.reason);
    const read = parseTemplate(JSON.parse(JSON.stringify(saved.template)));
    if (read.ok === false) throw new Error(read.reason);
    const { graph: inserted } = insertTemplate(graphOf(), viewOf(graphOf(), []), read.template, { center: { x: 0, y: 0 }, at: 1 }, sequentialIds('in'));
    expect(inserted.nodes.filter(({ bypassed }) => bypassed).map(({ kind }) => kind)).toEqual(['mediaTool']);
  });

  it('keeps what the next node was receiving when a bypassed node is deleted', () => {
    const { graph } = removeNodes(chain(OFF), [PHOTO], ['crop']);
    expect(graph.edges).toEqual([wire('b', fromItem('photo'), 'film', 'start')]);
    const live = graphOf({
      nodes: [generateNode('draw'), toolNode('crop', 'crop', {}, OFF), FILM],
      edges: [wire('a', { nodeId: 'draw' }, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'film', 'start')],
    });
    expect(removeNodes(live, [], ['crop']).graph.edges).toEqual([wire('b', { nodeId: 'draw' }, 'film', 'start')]);
    const twice = graphOf({
      nodes: [toolNode('crop', 'crop', {}, OFF), generateNode('paint')],
      edges: [wire('a', fromItem('photo'), 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'paint', 'references'), wire('c', fromItem('photo'), 'paint', 'references', 1)],
    });
    expect(removeNodes(twice, [PHOTO], ['crop']).graph.edges).toEqual([twice.edges[2]]);
    const empty = { ...live, edges: live.edges.slice(1) };
    expect(removeNodes(empty, [], ['crop']).graph.edges).toEqual([]);
  });
});

describe('Auto download around a bypass', () => {
  const STILLS = ['a1', 'a2', 'cut', 'b1', 'c1', 'd1'].map(id => item(id));
  const build = (crop: object, save: object, runs: string[][] = [['a1', 'a2']]) => graphOf({
    nodes: [generateNode('still'), toolNode('crop', 'crop', {}, crop), { id: 'saver', kind: 'autoDownload', ...save }],
    edges: [wire('a', { nodeId: 'still' }, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'saver', 'files')],
    runs: {
      still: runs.map((itemIds, index) => ({ runId: `r${index}`, at: index + 1, signature: 's', itemIds })),
      crop: [{ runId: 'c', at: 1, signature: 's', itemIds: ['cut'] }],
    },
  });
  const find = (graph: NodeGraphState, memory = NOTHING_SEEN) => {
    const found = findArrivals(viewOf(graph, STILLS), memory);
    return { ids: found.arrivals.map(({ itemId }) => itemId), memory: found.memory };
  };

  it('saves what now arrives once, not the whole history of the node before', () => {
    const first = find(build({}, {}));
    expect(first.ids).toEqual(['cut']);
    const passed = find(build(OFF, {}), first.memory);
    expect(passed.ids).toEqual(['a1']);
    expect(find(build({}, {}), passed.memory).ids).toEqual([]);
    expect(find(build(OFF, {}, [['a1', 'a2'], ['b1']]), passed.memory).ids).toEqual(['b1']);
  });

  it('saves only what arrives each time a bypass is turned on, not what was made in between', () => {
    const passed = find(build(OFF, {}), find(build({}, {})).memory);
    const made = [['a1', 'a2'], ['b1']];
    const back = find(build({}, {}, made), passed.memory);
    expect(back.ids).toEqual([]);
    const longer = [...made, ['c1'], ['d1']];
    const again = find(build(OFF, {}, longer), back.memory);
    expect(again.ids).toEqual(['d1']);
    expect(find(build(OFF, {}, longer), again.memory).ids).toEqual([]);
  });

  it('saves nothing old when a bypass is turned off after reopening, then every new result', () => {
    const opened = rememberOpened(viewOf(build(OFF, {}), STILLS));
    const back = find(build({}, {}), opened);
    expect(back.ids).toEqual([]);
    const graph = build({}, {});
    const rerun = { ...graph, runs: { ...graph.runs, crop: [{ runId: 'c2', at: 2, signature: 's', itemIds: ['cut'] }] } };
    expect(find(rerun, back.memory).ids).toEqual(['cut']);
    const unrelated = graphOf({ nodes: [...build(OFF, {}).nodes], edges: [], runs: build(OFF, {}).runs });
    expect(find(build({}, {}), rememberOpened(viewOf(unrelated, STILLS))).ids).toEqual(['cut']);
  });

  it('saves nothing while the saving node is bypassed, and does not catch up later', () => {
    const off = find(build({}, OFF));
    expect(off.ids).toEqual([]);
    expect(find(build({}, {}), off.memory).ids).toEqual([]);
  });
});
