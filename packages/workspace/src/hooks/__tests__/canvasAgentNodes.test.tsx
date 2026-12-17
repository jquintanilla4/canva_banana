import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getBlindTestModelLabel, type BlindTestMapping } from '../../services/blindTestService';
import { createModelNameScrubber, PROVIDER_WORDS } from '../../services/canvasAgent/modelNames';
import { canvasFilesTool } from '../../services/canvasAgent/tools/fileTools';
import { editNodesTool, nodeGraphTool, removeNodesTool, runNodeTool } from '../../services/canvasAgent/tools/nodeTools';
import { FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID, SEEDANCE_2_VIDEO_MODEL_ID } from '../../services/modelConfig';
import { getSeedanceVideoPickerModelId } from '../../services/seedanceVideoPicker';
import { KLING_V4_VIDEO_MODEL_ID } from '../../services/klingV4Config';
import { NANO_BANANA_3_MODEL_ID } from '../../services/nanoBanana3Config';
import { generateNode, graphOf, imageRecipe, item, klingNode, made, videoNode, videoRecipe, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { migrateVideoAreas } from '../../services/nodeGraph/legacyVideoAreas';
import { installFakeSaveFolders } from '../../test/fakeSaveFolders';
import { openNodeAgent } from '../../test/nodeAgentHarness';
import { withGoogleModel } from '../useNodeModels';

type Result = Record<string, unknown>;
type Wire = { port: string; from: string; itemId?: string };
type NodeResult = { id: string; title?: string; state: string; blockedReason?: string; inputs: Wire[]; model: { id: string; label: string }; resultIds: string[] };
type Control = { id: string; label: string; value: string; options?: string[] };

const nodeOf = (outcome: { result: unknown }) => (outcome.result as { node: NodeResult }).node;
const settingsOf = (outcome: { result: unknown }) => (outcome.result as { settings: Control[] }).settings;

const SLOW_TEST_MS = 20_000;

describe('node tools on the real workspace', () => {
  it('builds a video node from a picture with model, prompt and settings in one undo step', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const before = app.state();
    const outcome = await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', itemId: 'photo', port: 'start', modelId: FLUX_3_VIDEO_MODEL_ID, prompt: 'The kite climbs' }, context));
    const node = nodeOf(outcome);
    expect(node).toMatchObject({ state: 'ready', inputs: [{ port: 'start', itemId: 'photo' }], model: { id: FLUX_3_VIDEO_MODEL_ID } });
    expect(app.state().nodeGraph.nodes).toHaveLength(1);
    const read = await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: node.id }, context));
    const duration = settingsOf(read).find(({ label }) => /duration/i.test(label));
    expect(duration?.options?.length).toBeGreaterThan(1);
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before.nodeGraph);
  });

  it('adds an Auto download node on an item, lets the user pick its folder and reports what was saved', async () => {
    const folders = installFakeSaveFolders();
    try {
      const app = openNodeAgent({ images: [{ ...item('photo'), file: new File(['x'], 'photo.png') }] });
      const { context } = app.tools();
      const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'autoDownload', itemId: 'photo' }, context)));
      const read = async () => ((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: id }, context))).result as { autoDownload: Result }).autoDownload;
      expect(await read()).toEqual({ folder: null, savedSinceOpened: 0, waiting: 1 });
      const chosen = await app.run(() => canvasFilesTool.run({ action: 'choose_save_folder', nodeId: id }, context));
      expect(chosen.result).toMatchObject({ chosen: true, folder: 'Campaign' });
      await waitFor(() => expect(folders.names()).toEqual(['photo.png']));
      expect(await read()).toEqual({ folder: 'Campaign', savedSinceOpened: 1, lastFile: 'photo.png' });
      await expect(app.run(() => editNodesTool.run({ action: 'set', nodeId: id, prompt: 'x' }, context))).rejects.toThrow('Only the title');
      await expect(app.run(() => runNodeTool.run({ nodeId: id }, context))).rejects.toThrow();
    } finally {
      window.canvaBananaDesktop = undefined;
    }
  });

  it('keeps saving new results when the assistant connects a generated item, and says when a fixed result will not', async () => {
    const app = openNodeAgent({ images: [made('first', imageRecipe(), { addedAt: 1 }), made('second', imageRecipe({ prompt: 'An owl' }), { addedAt: 2 })] });
    const { context } = app.tools();
    const saver = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'autoDownload', itemId: 'first' }, context))) as NodeResult & { autoDownload: Result };
    expect(saver.inputs).toEqual([{ port: 'files', from: expect.any(String), itemId: 'first' }]);
    expect(saver.autoDownload).not.toHaveProperty('neverSavesNewResultsOf');
    const connected = nodeOf(await app.run(() => editNodesTool.run({ action: 'connect', from: 'second', to: saver.id }, context)));
    expect(connected.inputs.every(input => !('pinned' in input))).toBe(true);
    const fixed = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'autoDownload', from: 'second', pinItemId: 'second' }, context))) as NodeResult & { autoDownload: Result };
    expect(fixed.inputs).toEqual([expect.objectContaining({ itemId: 'second', pinned: true })]);
    expect(fixed.autoDownload.neverSavesNewResultsOf).toEqual([fixed.inputs[0].from]);
  });

  it('names a node that came from a video prompt area, and stops extending when its prompt changes', async () => {
    const clip = item('clip', { mediaType: 'video' });
    const { graph } = migrateVideoAreas(graphOf({}), [clip], {
      areas: [{ id: 'area', label: 'Video prompt area 02', orderedMediaIds: ['clip'], promptBarId: 'bar' }],
      bars: [{ id: 'bar', assignedAreaId: 'area', prompt: 'Keep panning', modelId: 'alibaba/happy-wan', falOptions: { happyWan: { action: 'extend' } } }],
      footer: undefined,
    });
    const app = openNodeAgent({ images: [clip], nodeGraph: graph });
    const { context } = app.tools();
    const { nodes } = (await app.run(() => nodeGraphTool.run({ action: 'list' }, context))).result as { nodes: { id: string; title?: string }[] };
    expect(nodes).toContainEqual(expect.objectContaining({ id: graph.nodes[0].id, title: 'Video prompt area 02' }));
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: graph.nodes[0].id, prompt: 'Make the fox blue' }, context));
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { prompt: 'Make the fox blue', options: { happyWan: { action: 'generate' } } } });
  });

  it('names a node while adding it and later, in one undo step each, and takes the name away', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', title: ' Hero\nshot ', prompt: 'The kite climbs' }, context)));
    expect(app.state().nodeGraph.nodes).toEqual([expect.objectContaining({ title: 'Hero shot' })]);
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, title: 'Kite' }, context));
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ title: 'Hero shot' });
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'media:photo', title: 'Sky' }, context));
    expect(app.state().nodeGraph.mediaNames).toEqual({ 'media:photo': 'Sky' });
    const { nodes } = (await app.run(() => nodeGraphTool.run({ action: 'list' }, context))).result as { nodes: { id: string; title?: string }[] };
    expect(nodes.map(({ title }) => title).sort()).toEqual(['Hero shot', 'Sky']);
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, title: '' }, context));
    expect(app.state().nodeGraph.nodes[0]).not.toHaveProperty('title');
  });

  it('dismisses the note about a run that was cut off, without an undo step', async () => {
    window.localStorage.setItem('node-runs-in-progress', JSON.stringify({ draft: Date.now() }));
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('draft')] }) });
    const { context } = app.tools();
    const dismiss = async () => (await app.run(() => editNodesTool.run({ action: 'dismiss_cut_off', nodeId: 'draft' }, context))).result;
    expect(await dismiss()).toMatchObject({ dismissed: true });
    expect(window.localStorage.getItem('node-runs-in-progress')).toBeNull();
    expect((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, context))).result).not.toHaveProperty('lastRunInterrupted');
    expect(await dismiss()).toMatchObject({ dismissed: false });
    expect(app.history().canUndo).toBe(false);
    await expect(app.run(() => editNodesTool.run({ action: 'dismiss_cut_off' }, context))).rejects.toMatchObject({ message: expect.stringContaining('nodeId') });
  });

  it('knows that the last run was cut off, and says so before a person approves another one', async () => {
    window.localStorage.setItem('node-runs-in-progress', JSON.stringify({ draft: Date.now() }));
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('draft', { title: 'Hero shot' })] }) });
    window.localStorage.removeItem('node-runs-in-progress');
    const asked: string[] = [];
    const { context } = app.tools(async summary => { asked.push(JSON.stringify(summary)); return 'denied'; });
    const read = await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, context));
    expect(read.result).toMatchObject({ lastRunInterrupted: true });
    for (const request of [{ nodeId: 'draft' }, { all: true }]) await app.run(() => runNodeTool.run(request, context)).catch(() => undefined);
    expect(asked).toHaveLength(2);
    asked.forEach(card => {
      expect(card).toContain('May still be charged');
      expect(card).toContain('Hero shot');
    });
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('changes settings by control id, and refuses others with the allowed values and controls', async () => {
    const app = openNodeAgent({ images: [item('photo')], nodeGraph: graphOf({ nodes: [videoNode('clip')] }) });
    const { context } = app.tools();
    const settings = settingsOf(await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'clip' }, context)));
    const resolution = settings.find(({ id }) => /resolution/.test(id));
    const value = resolution?.options?.map(option => option.split(' (')[0]).find(option => option !== resolution.value) ?? '';
    const outcome = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'clip', settings: [{ control: resolution?.id ?? '', value }, { control: 'nonsense', value: '1' }] }, context));
    expect(outcome.result).toMatchObject({ changed: true, applied: [{ field: 'settings', control: resolution?.id }], refused: [{ control: 'nonsense', reason: 'unknown_control' }] });
    const refused = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'clip', settings: [{ control: resolution?.id ?? '', value: 'huge' }] }, context));
    expect(refused).toMatchObject({ result: { changed: false, refused: [{ reason: 'invalid_value' }] } });
    expect((refused.result as { refused: Array<{ allowed: string[] }> }).refused[0].allowed.length).toBeGreaterThan(1);
    expect(refused.card).toBeUndefined();
    const reread = settingsOf(await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'clip' }, context)));
    expect(reread.find(({ id }) => id === resolution?.id)?.value).not.toBe(resolution?.value);
  });

  it('switches the model and says which wires it no longer uses', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const added = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', itemId: 'photo', modelId: FLUX_3_VIDEO_MODEL_ID }, context)));
    const changed = nodeOf(await app.run(() => editNodesTool.run({ action: 'set', nodeId: added.id, modelId: KLING_V4_VIDEO_MODEL_ID }, context)));
    expect(changed.model.id).toBe(KLING_V4_VIDEO_MODEL_ID);
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { modelId: expect.stringContaining('kling') } });
  });

  it('gives a reason for every wire it refuses, and adds nothing when an input does not fit', async () => {
    const app = openNodeAgent({
      images: [item('photo'), item('sound', { mediaType: 'audio' })],
      nodeGraph: graphOf({ nodes: [generateNode('first'), generateNode('second'), { id: 'words', kind: 'text', text: 'hi' }] }),
    });
    const { context } = app.tools();
    const connect = (from: string, to: string, port?: 'prompt' | 'source' | 'start') => app.run(() => editNodesTool.run({ action: 'connect', from, to, port }, context));
    await expect(connect('ghost', 'first')).rejects.toMatchObject({ code: 'unknown_node' });
    await expect(connect('sound', 'first')).rejects.toMatchObject({ code: 'type_mismatch' });
    await expect(connect('photo', 'first', 'prompt')).rejects.toMatchObject({ code: 'type_mismatch', extra: { ports: expect.arrayContaining([expect.objectContaining({ id: 'prompt', accepts: ['text'] })]) } });
    await expect(connect('photo', 'first', 'start')).rejects.toMatchObject({ code: 'unknown_port' });
    await expect(connect('photo', 'words')).rejects.toMatchObject({ code: 'takes_no_inputs' });
    expect((await connect('photo', 'first')).result).toMatchObject({ changed: true, connectedTo: 'source' });
    await expect(connect('photo', 'first', 'source')).rejects.toMatchObject({ code: 'already_connected' });
    expect((await connect('first', 'second')).result).toMatchObject({ changed: true });
    await expect(connect('second', 'first')).rejects.toMatchObject({ code: 'cycle' });
    const before = app.state();
    await expect(app.run(() => editNodesTool.run({ action: 'add', kind: 'image', itemId: 'sound' }, context))).rejects.toMatchObject({ code: 'type_mismatch' });
    expect(app.state()).toBe(before);
  });

  it('chooses the one mode with the wanted frame input, in the same undo step, when it adds a node', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const modelId = getSeedanceVideoPickerModelId(SEEDANCE_2_VIDEO_MODEL_ID, 'standard');
    const before = app.state();
    const added = await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', itemId: 'photo', port: 'start', modelId }, context));
    expect(added.result).toMatchObject({ connectedTo: 'start', applied: expect.arrayContaining([expect.objectContaining({ field: 'settings', neededForPort: 'start' })]) });
    expect(nodeOf(added).inputs).toEqual([expect.objectContaining({ port: 'start', itemId: 'photo' })]);
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before.nodeGraph);
  }, SLOW_TEST_MS);

  it('connects several pictures in one step and says which were left out', async () => {
    const app = openNodeAgent({ images: ['a', 'b', 'c'].map((id, index) => item(id, { addedAt: index + 1 })) });
    const { context } = app.tools();
    const before = app.state().nodeGraph;
    const added = await app.run(() => editNodesTool.run({ action: 'add', kind: 'image', nodeIds: ['a', 'b', 'c'], modelId: GPT_IMAGE_26_MODEL_ID, prompt: 'Together' }, context));
    expect(added.result).toMatchObject({ changed: true, connected: [{ from: 'a', port: 'source' }, { from: 'b', port: 'references' }, { from: 'c', port: 'references' }] });
    expect(nodeOf(added).inputs).toHaveLength(3);
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before);
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'upscale' }, context)));
    const connected = await app.run(() => editNodesTool.run({ action: 'connect', nodeIds: ['a', 'b'], to: id }, context));
    expect(connected.result).toMatchObject({ connected: [{ from: 'a', port: 'source' }], notConnected: [{ from: 'b', reason: 'port_full', message: expect.stringContaining('Limit: 1') }] });
    const swapped = await app.run(() => editNodesTool.run({ action: 'connect', nodeIds: ['b', 'c'], to: id }, context));
    expect(swapped.result).toMatchObject({ connected: [{ from: 'b', port: 'source' }], replacedInputs: [{ port: 'source', itemId: 'a' }] });
    await expect(app.run(() => editNodesTool.run({ action: 'connect', from: 'c', nodeIds: ['a'], to: id }, context))).rejects.toMatchObject({ code: 'conflicting_sources' });
    await expect(app.run(() => editNodesTool.run({ action: 'connect', nodeIds: ['a', 'ghost'], to: id }, context))).rejects.toMatchObject({ code: 'unknown_node' });
  }, SLOW_TEST_MS);

  it('chooses the mode for a node that is there already, when it connects or sets', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const modelId = getSeedanceVideoPickerModelId(SEEDANCE_2_VIDEO_MODEL_ID, 'standard');
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', modelId }, context)));
    const alone = app.state().nodeGraph;
    const connected = await app.run(() => editNodesTool.run({ action: 'connect', from: 'photo', to: id, port: 'start' }, context));
    expect(connected.result).toMatchObject({ connectedTo: 'start', applied: [{ neededForPort: 'start' }] });
    expect(nodeOf(connected).inputs).toEqual([expect.objectContaining({ port: 'start', itemId: 'photo' })]);
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(alone);

    const set = await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, port: 'end' }, context));
    expect(set.result).toMatchObject({ changed: true, applied: [{ field: 'settings', neededForPort: 'end' }, { field: 'port', value: 'end' }] });
  }, SLOW_TEST_MS);

  it('chooses the mode of a node that only exists because of its result, and keeps its id', async () => {
    const clip = made('clip', videoRecipe({ modelId: SEEDANCE_2_VIDEO_MODEL_ID, falOptions: { seedance2Variant: 'reference' } }), { mediaType: 'video', addedAt: 5 });
    const app = openNodeAgent({ images: [item('photo', { addedAt: 1 }), clip] });
    const { context } = app.tools();
    const listed = (await app.run(() => nodeGraphTool.run({ action: 'list' }, context))).result as { nodes: Array<{ id: string; kind: string }> };
    const id = listed.nodes.find(({ kind }) => kind === 'generate')?.id ?? '';
    expect(app.state().nodeGraph.nodes).toHaveLength(0);
    const connected = await app.run(() => editNodesTool.run({ action: 'connect', from: 'photo', to: id, port: 'start' }, context));
    expect(connected.result).toMatchObject({ connectedTo: 'start', applied: [{ neededForPort: 'start' }], node: { id } });
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toHaveLength(0);
  }, SLOW_TEST_MS);

  it('keeps the mode when choosing another would lose an input, and lists what it would take', async () => {
    const app = openNodeAgent({ images: [item('photo'), item('style')] });
    const { context } = app.tools();
    const modelId = getSeedanceVideoPickerModelId(SEEDANCE_2_VIDEO_MODEL_ID, 'standard');
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'video', itemId: 'style', port: 'references', modelId }, context)));
    const before = app.state();
    await expect(app.run(() => editNodesTool.run({ action: 'connect', from: 'photo', to: id, port: 'start' }, context))).rejects.toMatchObject({
      code: 'unknown_port', extra: { modesWithThisPort: [{ dropsInputs: true }] },
    });
    const set = await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, port: 'start' }, context));
    expect(set.result).toMatchObject({ changed: false, refused: [{ field: 'port', reason: 'would_drop_inputs' }] });
    expect(app.state()).toBe(before);
  }, SLOW_TEST_MS);

  it('lists the modes when several have the frame input, and adds the node once one is named', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const { context } = app.tools();
    const { id } = nodeOf(await app.run(() => editNodesTool.run({
      action: 'add', kind: 'video', modelId: FLUX_3_VIDEO_MODEL_ID, settings: [{ control: 'flux3-variant-select', value: 'keyframes' }],
    }, context)));
    const before = app.state();
    const refusal = await app.run(() => editNodesTool.run({ action: 'connect', from: 'photo', to: id, port: 'start' }, context)).catch((error: unknown) => error);
    expect(refusal).toMatchObject({
      code: 'unknown_port',
      extra: { hint: expect.stringContaining('settings'), modeSettings: [expect.anything()], modesWithThisPort: [{ value: 'smart' }, { value: 'first-last-frame' }] },
    });
    expect(app.state()).toBe(before);
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, settings: [{ control: 'flux3-variant-select', value: 'smart' }] }, context));
    expect((await app.run(() => editNodesTool.run({ action: 'connect', from: 'photo', to: id, port: 'start' }, context))).result).toMatchObject({ connectedTo: 'start' });
  }, SLOW_TEST_MS);

  it('never overrides a mode the caller asked for', async () => {
    const app = openNodeAgent({ images: [item('photo')] });
    const modelId = getSeedanceVideoPickerModelId(SEEDANCE_2_VIDEO_MODEL_ID, 'standard');
    await expect(app.run(() => editNodesTool.run({
      action: 'add', kind: 'video', itemId: 'photo', port: 'start', modelId, settings: [{ control: 'seedance2-variant-select', value: 'reference' }],
    }, app.tools().context))).rejects.toMatchObject({ code: 'unknown_port' });
    expect(app.state().nodeGraph.nodes).toHaveLength(0);
  }, SLOW_TEST_MS);

  it('undoes an assistant edit from its card, and a person undo takes the same single step', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    const { context } = app.tools();
    const outcome = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', prompt: 'A blue fox' }, context));
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { prompt: 'A blue fox' } });
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'nodes' });
    const editId = outcome.card?.kind === 'canvasEdit' ? outcome.card.editId : '';
    act(() => { app.host().undoEdit(editId); });
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { prompt: 'Edited' } });
    expect((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'first' }, context))).result).toMatchObject({ prompt: 'Edited' });
    await app.run(() => editNodesTool.run({ action: 'move', positions: [{ nodeId: 'first', x: 5, y: 5 }] }, context));
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { prompt: 'Edited' } });
  });

  it('reports no change without adding an undo step', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    const before = app.state();
    const outcome = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', prompt: 'Edited' }, app.tools().context));
    expect(outcome.result).toMatchObject({ changed: false });
    expect(outcome.card).toBeUndefined();
    expect(app.state()).toBe(before);
  });

  it('keeps a derived node id usable after its first edit', async () => {
    const app = openNodeAgent({ images: [made('fox', imageRecipe())] });
    const { context } = app.tools();
    const listed = await app.run(() => nodeGraphTool.run({ action: 'get', itemId: 'fox' }, context));
    const { id } = listed.result as { id: string };
    expect(id).toMatch(/^gen:/);
    await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, prompt: 'Changed' }, context));
    expect((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: id }, context))).result).toMatchObject({ id, origin: 'stored', prompt: 'Changed' });
  });

  it('lists the chain that led to an item, sources first', async () => {
    const app = openNodeAgent({ images: [item('photo'), item('other'), made('edit', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }))] });
    const { result } = await app.run(() => nodeGraphTool.run({ action: 'list', focusItemId: 'edit' }, app.tools().context));
    const { nodes, total } = result as { nodes: NodeResult[]; total: number };
    expect(total).toBe(2);
    expect(nodes[0]).toMatchObject({ itemId: 'photo' });
    expect(nodes[1]).toMatchObject({ resultIds: ['edit'], inputs: [{ port: 'source', itemId: 'photo' }] });
  });

  it('removes a node without deleting its results, and undo brings it back', async () => {
    const app = openNodeAgent({ images: [item('result')], nodeGraph: graphOf({ nodes: [generateNode('first')], runs: { first: [{ runId: 'r', itemIds: ['result'], signature: 's', at: 1 }] } }) });
    const { context, approvals } = app.tools();
    const outcome = await app.run(() => removeNodesTool.run({ nodeIds: ['first', 'media:ghost'] }, context));
    expect(approvals).toHaveLength(1);
    expect(outcome.result).toMatchObject({ removed: ['first'], skipped: [{ id: 'media:ghost', reason: 'unknown_node' }], itemsKeptOnCanvas: 1 });
    expect(app.state().images).toHaveLength(1);
    expect(app.state().nodeGraph.nodes).toHaveLength(0);
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toHaveLength(1);
  });

  it.each([
    { name: 'nothing', change: () => null },
    { name: 'a title', change: () => ({ title: 'Hero' }) },
    { name: 'another model', change: () => ({ modelId: NANO_BANANA_3_MODEL_ID }) },
    { name: 'a changed setting', change: (settings: Control[]) => {
      const { id = '', value, options = [] } = settings.find(({ options: offered = [] }) => offered.length > 1) ?? { value: '' };
      return { settings: [{ control: id, value: options.find(option => !option.startsWith(value)) ?? '' }] };
    } },
  ])('asks before removing a new node, unless it was given $name', async ({ name, change }) => {
    const app = openNodeAgent();
    const { context, approvals } = app.tools('denied');
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind: 'image' }, context)));
    const changes = change(settingsOf(await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: id }, context))));
    if (changes) {
      const set = await app.run(() => editNodesTool.run({ action: 'set', nodeId: id, ...changes }, context));
      expect(set.result).toMatchObject({ changed: true });
    }
    await app.run(() => removeNodesTool.run({ nodeIds: [id] }, context));
    expect([approvals.length, app.state().nodeGraph.nodes.length]).toEqual(name === 'nothing' ? [0, 0] : [1, 1]);
  });

  it.each(['video', 'text', 'aiText', 'upscale', 'removeBackground', 'layerize'] as const)('removes an untouched %s node without asking', async kind => {
    const app = openNodeAgent();
    const { context, approvals } = app.tools('denied');
    const { id } = nodeOf(await app.run(() => editNodesTool.run({ action: 'add', kind }, context)));
    await app.run(() => removeNodesTool.run({ nodeIds: [id] }, context));
    expect([approvals.length, app.state().nodeGraph.nodes.length]).toEqual([0, 0]);
  });

  it('runs a node once after approval and returns the placed ids', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    app.placeResults(item('new'));
    const { context, approvals } = app.tools();
    const outcome = await app.run(() => runNodeTool.run({ nodeId: 'first' }, context));
    expect(approvals).toEqual([expect.objectContaining({ tool: 'run_node', toolClass: 'paid', prompt: 'Edited', mode: 'image' })]);
    expect(app.handleGenerate).toHaveBeenCalledTimes(1);
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['new'], nodeId: 'first' });
  });

  it('never runs a declined request', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    const outcome = await app.run(() => runNodeTool.run({ nodeId: 'first' }, app.tools('denied').context));
    expect(outcome.denied).toBe(true);
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('spends nothing when the node, its wired text or its project changes while the card waits', async () => {
    const nodeGraph = graphOf({
      nodes: [generateNode('first'), { id: 'words', kind: 'text', text: 'A red fox' }],
      edges: [{ id: 'wire', from: { nodeId: 'words' }, to: { nodeId: 'first', port: 'prompt', order: 0 } }],
    });
    const attempt = (change: (app: ReturnType<typeof openNodeAgent>) => void) => {
      const app = openNodeAgent({ nodeGraph });
      const { context } = app.tools(async () => { act(() => change(app)); return 'approved'; });
      return { app, outcome: app.run(() => runNodeTool.run({ nodeId: 'first' }, context)) };
    };
    const wired = attempt(app => { app.workspace().nodeViewProps.edits.setText('words', 'A blue fox'); });
    await expect(wired.outcome).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(wired.app.handleGenerate).not.toHaveBeenCalled();
    wired.app.unmount();
    const swapped = attempt(app => { app.history().resetHistory(app.state()); });
    await expect(swapped.outcome).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(swapped.app.handleGenerate).not.toHaveBeenCalled();
  });

  it('adds a typed prompt to wired text, shows both parts, and can clear its own', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({
      nodes: [generateNode('first'), { id: 'words', kind: 'text', text: 'Watercolor' }],
      edges: [{ id: 'wire', from: { nodeId: 'words' }, to: { nodeId: 'first', port: 'prompt', order: 0 } }],
    }) });
    const { context } = app.tools();
    const set = async (prompt: string) => (await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', prompt }, context))).result;
    const read = async () => (await app.run(async () => nodeGraphTool.run({ action: 'get', nodeId: 'first' }, context))).result;
    expect(await set('An owl at night')).toMatchObject({ changed: true, applied: [{ field: 'prompt' }] });
    expect(await read()).toMatchObject({ prompt: 'Watercolor\n\nAn owl at night', ownPrompt: 'An owl at night', promptFrom: 'words' });
    await set('');
    expect(await read()).toMatchObject({ prompt: 'Watercolor', ownPrompt: '' });
  });

  it('refuses a second run while the first is going', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    app.handleGenerate.mockImplementation(() => new Promise(() => {}));
    const { context, approvals } = app.tools(async () => {
      if (app.handleGenerate.mock.calls.length === 0) act(() => { void app.workspace().nodeViewProps.runNode('first'); });
      return 'approved';
    });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'first' }, context))).rejects.toMatchObject({ code: 'inputs_changed' });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'first' }, context))).rejects.toMatchObject({ code: 'already_running' });
    expect(approvals).toHaveLength(1);
    expect(app.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('refuses an edit after another project was opened, until the nodes are read again', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    const { context } = app.tools();
    await app.run(() => nodeGraphTool.run({ action: 'list' }, context));
    act(() => app.history().resetHistory(app.state()));
    await expect(app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', prompt: 'Lost' }, context))).rejects.toMatchObject({ code: 'project_changed' });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'first' }, context))).rejects.toMatchObject({ code: 'project_changed' });
    await app.run(() => nodeGraphTool.run({ action: 'list' }, context));
    expect((await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', prompt: 'Kept' }, context))).result).toMatchObject({ changed: true });
  });

  it('does not overwrite what the user changed while settings were loading', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first')] }) });
    const { context } = app.tools();
    const pending = app.run(() => {
      const work = editNodesTool.run({ action: 'set', nodeId: 'first', modelId: FLUX_3_VIDEO_MODEL_ID }, context);
      setTimeout(() => { app.workspace().nodeViewProps.edits.update('first', { recipe: { ...generateNode('x').recipe, prompt: 'Mine' } }); }, 0);
      return work;
    });
    await expect(pending).rejects.toMatchObject({ code: 'node_changed' });
    expect(app.state().nodeGraph.nodes[0]).toMatchObject({ recipe: { prompt: 'Mine', modelId: GPT_IMAGE_26_MODEL_ID } });
  });

  it('keeps every model and provider name out of results, errors and approvals in a blind test', async () => {
    const blindTestMapping: BlindTestMapping = new Map();
    const app = openNodeAgent({
      images: [item('photo'), made('fox', imageRecipe())], nodeGraph: graphOf({ nodes: [generateNode('first'), videoNode('clip')] }), blindTestMapping,
    });
    app.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => { runObserver?.onError?.('fal-ai/queue: GPT Image 2.6 Sunburst is down'); });
    const { context, approvals } = app.tools();
    const seen: unknown[] = [];
    const record = async (work: () => unknown) => {
      const outcome = await app.run(work).catch((error: { code: string; message: string; extra?: Result }) => ({ code: error.code, message: error.message, extra: error.extra }));
      seen.push(outcome);
      return outcome as { result: unknown };
    };
    await record(() => nodeGraphTool.run({ action: 'list' }, context));
    const clip = await record(() => nodeGraphTool.run({ action: 'get', nodeId: 'clip' }, context));
    const [control] = settingsOf(clip).filter(({ options = [] }) => options.length > 1);
    const value = control.options?.find(option => !option.startsWith(control.value)) ?? '';
    const set = await record(() => editNodesTool.run({ action: 'set', nodeId: 'clip', settings: [{ control: control.id, value }, { control: control.id, value: 'bad' }, { control: 'bad', value: '1' }] }, context));
    expect(set.result).toMatchObject({ changed: true });
    expect(control.id).toMatch(/^setting-/);
    await record(() => editNodesTool.run({ action: 'set', nodeId: 'first', modelId: 'bad' }, context));
    await record(() => editNodesTool.run({ action: 'add', kind: 'video', modelId: getBlindTestModelLabel(GPT_IMAGE_26_MODEL_ID, blindTestMapping) }, context));
    await record(() => runNodeTool.run({ nodeId: 'first' }, context));
    await record(() => removeNodesTool.run({ nodeIds: ['first'] }, context));
    expect(approvals).toHaveLength(2);
    const text = JSON.stringify([seen, approvals]).replace(/media:|gen:/g, '');
    expect(createModelNameScrubber(['Flux', 'Kling', 'Seedance', 'Seedream'])(text, '#')).toBe(text);
    PROVIDER_WORDS.filter(word => word.length > 3).forEach(word => expect(text.toLowerCase()).not.toContain(word.toLowerCase()));
    expect(text).not.toMatch(/fal-ai|sunburst|gpt/i);
  }, 20_000);

  it('follows the picked result, keeps a pinned one, and cuts one wire', async () => {
    const app = openNodeAgent({ images: [item('one'), item('two')], nodeGraph: graphOf({ nodes: [generateNode('first'), klingNode('clip')], runs: { first: [{ runId: 'r', itemIds: ['one', 'two'], signature: 's', at: 1 }] } }) });
    const { context } = app.tools();
    await app.run(() => editNodesTool.run({ action: 'connect', from: 'first', to: 'clip', port: 'start' }, context));
    const pick = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', pickedItemId: 'two' }, context));
    expect(pick.result).toMatchObject({ changed: true, applied: [{ field: 'pickedItemId', value: 'two' }] });
    expect((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'clip' }, context))).result).toMatchObject({ inputs: [{ port: 'start', itemId: 'two' }] });
    const pinned = await app.run(() => editNodesTool.run({ action: 'connect', from: 'one', to: 'clip', port: 'end' }, context));
    expect(nodeOf(pinned).inputs).toContainEqual(expect.objectContaining({ port: 'end', itemId: 'one', pinned: true }));
    const cut = await app.run(() => editNodesTool.run({ action: 'disconnect', to: 'clip', port: 'end' }, context));
    expect(cut.result).toMatchObject({ disconnected: [{ port: 'end', itemId: 'one' }] });
    const wrong = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'first', pickedItemId: 'ghost' }, context));
    expect(wrong.result).toMatchObject({ changed: false, refused: [{ reason: 'not_a_result', allowed: ['one', 'two'] }] });
  });

  it('copies a node with its settings and wires but not its results, in one undo step', async () => {
    const app = openNodeAgent({
      images: [item('photo'), item('other')],
      nodeGraph: graphOf({
        nodes: [generateNode('draft', { title: 'Hero' })], runs: { draft: [{ runId: 'r', itemIds: ['other'], signature: 's', at: 1 }] },
        edges: [wire('w', { nodeId: 'media:photo' }, 'draft', 'references')],
      }),
    });
    const { context } = app.tools();
    const copy = nodeOf(await app.run(() => editNodesTool.run({ action: 'duplicate', nodeId: 'other' }, context)));
    expect(copy.id).not.toBe('draft');
    expect(copy).toMatchObject({ title: 'Hero', inputs: [{ port: 'references', itemId: 'photo' }] });
    expect(copy.resultIds ?? []).toEqual([]);
    expect(app.state().nodeGraph.nodes).toHaveLength(2);
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toHaveLength(1);
    await expect(app.run(() => editNodesTool.run({ action: 'duplicate', nodeId: 'media:photo' }, context))).rejects.toMatchObject({ code: 'not_copyable' });
    await expect(app.run(() => editNodesTool.run({ action: 'duplicate', nodeId: 'ghost' }, context))).rejects.toMatchObject({ code: 'unknown_node' });
    await expect(app.run(() => editNodesTool.run({ action: 'duplicate' }, context))).rejects.toMatchObject({ code: 'missing_node_id' });
  });

  it('moves a wire to another place in its port, in one undo step', async () => {
    const names = ['one', 'two', 'three'];
    const app = openNodeAgent({
      images: names.map(name => item(name)),
      nodeGraph: graphOf({ nodes: [generateNode('draft')], edges: names.map((name, order) => wire(name, { nodeId: `media:${name}` }, 'draft', 'references', order)) }),
    });
    const { context } = app.tools();
    const reorder = (change: object) => app.run(() => editNodesTool.run({ action: 'reorder', to: 'draft', ...change }, context));
    const listInputs = async () => ((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, context))).result as NodeResult).inputs.map(({ itemId }) => itemId);
    expect((await reorder({ itemId: 'three', position: 1 })).result).toMatchObject({ changed: true, connectedTo: 'references' });
    expect(await listInputs()).toEqual(['three', 'one', 'two']);
    act(() => app.history().undo());
    expect(await listInputs()).toEqual(names);
    expect(app.history().canUndo).toBe(false);
    await reorder({ from: 'media:one', port: 'references', position: 2 });
    expect(await listInputs()).toEqual(['two', 'one', 'three']);
    expect((await reorder({ from: 'media:one', position: 2 })).result).toMatchObject({ changed: false });
    await expect(reorder({ from: 'media:one', position: 4 })).rejects.toMatchObject({ code: 'position_out_of_range' });
    await expect(reorder({ position: 1 })).rejects.toMatchObject({ code: 'several_wires' });
    await expect(reorder({ from: 'ghost', position: 1 })).rejects.toMatchObject({ code: 'not_connected' });
    await expect(reorder({ from: 'media:one' })).rejects.toMatchObject({ code: 'missing_position' });
  });

  it('never asks to run a model whose key is not set up', async () => {
    const google = { ...generateNode('draft'), recipe: withGoogleModel(generateNode('n').recipe) };
    const ready = openNodeAgent({ nodeGraph: graphOf({ nodes: [google] }) });
    const isReady = (await ready.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, ready.tools().context))).result as NodeResult;
    expect(isReady.state).toBe('ready');
    ready.unmount();

    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [google] }), hasGoogle: false });
    const { context, approvals } = app.tools();
    expect((await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, context))).result).toMatchObject({ state: 'blocked', blockedReason: expect.stringContaining('API key') });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'draft' }, context))).rejects.toMatchObject({ code: 'not_ready', message: expect.stringContaining('API key') });
    await expect(app.run(() => runNodeTool.run({ all: true }, context))).rejects.toMatchObject({ code: 'not_ready' });
    expect(approvals).toEqual([]);
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it.each([
    ['a text', { id: 'n', kind: 'text', text: 'hi' }, { text: 'bye' }],
    ['an empty media', { id: 'n', kind: 'media', itemId: null }, { title: 'Photo' }],
    ['a generate', generateNode('n'), { title: 'Photo' }],
  ] as const)('reports that %s node was removed before its change was made', async (_name, node, change) => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [node] }) });
    const { nodes } = app.workspace().agentWorkspace;
    const prepared = await nodes.prepareEdit({ action: 'set', nodeId: 'n', ...change });
    act(() => { app.workspace().nodeViewProps.edits.remove(['n']); });
    expect(prepared.ok).toBe(true);
    if (prepared.ok) expect(prepared.commit()).toMatchObject({ ok: false });
  });

  it('moves and tidies nodes as one step each', async () => {
    const app = openNodeAgent({ nodeGraph: graphOf({ nodes: [generateNode('first'), generateNode('second')] }) });
    const { context } = app.tools();
    await app.run(() => editNodesTool.run({ action: 'move', positions: [{ nodeId: 'first', x: 900, y: 40 }, { nodeId: 'second', x: 900, y: 1400 }] }, context));
    expect(app.state().nodeGraph.positions).toMatchObject({ first: { x: 900, y: 40 }, second: { x: 900, y: 1400 } });
    expect((await app.run(() => editNodesTool.run({ action: 'tidy' }, context))).result).toMatchObject({ changed: true, nodeCount: 2 });
    act(() => app.history().undo());
    expect(app.state().nodeGraph.positions).toMatchObject({ first: { x: 900, y: 40 } });
    await expect(app.run(() => editNodesTool.run({ action: 'move', positions: [{ nodeId: 'ghost', x: 0, y: 0 }] }, context))).rejects.toMatchObject({ code: 'unknown_node' });
  });
});
