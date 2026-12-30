import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeOf, generateNode, graphOf, imageRecipe, item, made, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { GPT_IMAGE_26_MODEL_ID } from '../../services/modelConfig';
import type { NodeGraphState } from '../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';
import type { CanvasImage, FalQueueJob } from '../../types';
import type { GenerationRunObserver } from '../useGeneration';
import type { NodeRunOutcome } from '../useNodeRunner';

const DRAFT = graphOf({ nodes: [generateNode('draft')], positions: { draft: { x: 0, y: 0 } } });

type HeldRun = { observer: GenerationRunObserver; finish: () => void };

const open = (images: CanvasImage[] = [], nodeGraph: NodeGraphState = DRAFT) => {
  const workspace = openNodeWorkspace({ images, nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  const runs: HeldRun[] = [];
  const hold = (observer: GenerationRunObserver | undefined) => new Promise<void>(finish => { runs.push({ observer: observer ?? {}, finish }); });
  workspace.handlers.handleGenerate.mockImplementation((_inputs, { runObserver }) => hold(runObserver));
  const start = (id = 'draft') => {
    let outcome: Promise<NodeRunOutcome> | undefined;
    act(() => { outcome = workspace.current().nodeViewProps.runNode(id); });
    return async (): Promise<NodeRunOutcome> => {
      let settled: NodeRunOutcome = { status: 'not_started' };
      await act(async () => { settled = await (outcome ?? Promise.resolve(settled)); });
      return settled;
    };
  };
  const placeResult = (index: number, ...ids: string[]) => {
    workspace.place(...ids.map(id => item(id, { addedAt: 10 + index })));
    act(() => runs[index].observer.onPlaced?.({ mediaIds: ids, mediaType: 'image' }));
  };
  const statusOf = (id = 'draft') => workspace.current().graph.nodes.find(node => node.id === id)?.data.run;
  return { ...workspace, runs, start, placeResult, statusOf };
};

describe('running a node', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sends what the node shows and keeps the result with the node', async () => {
    const { handlers, start, runs, placeResult, graph, statusOf } = open();
    const finished = start();
    expect(statusOf()).toMatchObject({ status: 'running' });
    expect(handlers.handleGenerate.mock.calls[0][0]).toMatchObject({ prompt: 'Edited', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image' });
    expect(handlers.handleGenerate.mock.calls[0][1].keepsResultAfterDocumentChange).toBe(true);
    placeResult(0, 'a', 'b');
    runs[0].finish();
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['a', 'b'] });
    expect(graph().runs.draft.map(({ itemIds }) => itemIds)).toEqual([['a', 'b']]);
    expect(statusOf()).toMatchObject({ status: 'done' });
  });

  it('starts one paid job for a double click, a repeated shortcut and a run behind an open dialog', async () => {
    const { handlers, start, runs } = open();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const first = start();
    expect(await start()()).toEqual({ status: 'already_running' });
    now.mockReturnValue(60_000);
    expect(await start()()).toEqual({ status: 'already_running' });
    runs[0].finish();
    expect(await first()).toEqual({ status: 'not_started' });
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('ignores the second click of a double click when the first one ends at once', async () => {
    const { handlers, start } = open();
    handlers.handleGenerate.mockResolvedValue(undefined);
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    expect(await start()()).toEqual({ status: 'not_started' });
    expect(await start()()).toEqual({ status: 'already_running' });
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('goes back to idle after a declined dialog', async () => {
    const { start, runs, statusOf, graph } = open();
    const finished = start();
    runs[0].finish();
    expect(await finished()).toEqual({ status: 'not_started' });
    expect(statusOf()).toBeUndefined();
    expect(graph().runs).toEqual({});
  });

  it('shows why a run failed and can run again', async () => {
    const { handlers, start, runs, statusOf } = open();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const finished = start();
    act(() => runs[0].observer.onError?.('The provider is busy'));
    runs[0].finish();
    expect(await finished()).toEqual({ status: 'failed', message: 'The provider is busy', itemIds: [] });
    expect(statusOf()).toEqual({ status: 'failed', message: 'The provider is busy' });
    now.mockReturnValue(5_000);
    start();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
    expect(statusOf()).toMatchObject({ status: 'running' });
  });

  it('reports an exception instead of hanging', async () => {
    const { handlers, start, statusOf } = open();
    handlers.handleGenerate.mockRejectedValue(new Error('No network'));
    expect(await start()()).toMatchObject({ status: 'failed', message: 'No network' });
    expect(statusOf()).toMatchObject({ status: 'failed' });
  });

  it('keeps the results that arrived when a later one fails', async () => {
    const { start, runs, placeResult, graph, statusOf } = open();
    const finished = start();
    placeResult(0, 'a');
    act(() => runs[0].observer.onError?.('The second picture was refused'));
    runs[0].finish();
    expect(await finished()).toMatchObject({ status: 'failed', itemIds: ['a'] });
    expect(graph().runs.draft[0].itemIds).toEqual(['a']);
    expect(statusOf()).toMatchObject({ status: 'failed' });
  });

  it('keeps one record for a run that places its results one by one', async () => {
    const { start, runs, placeResult, graph } = open();
    const finished = start();
    placeResult(0, 'a');
    placeResult(0, 'b');
    runs[0].finish();
    await finished();
    expect(graph().runs.draft.map(({ itemIds }) => itemIds)).toEqual([['a', 'b']]);
  });

  it('removes a result and its record with one undo, and brings both back with one redo', async () => {
    const { start, runs, placeResult, graph, history } = open();
    const finished = start();
    placeResult(0, 'a');
    runs[0].finish();
    await finished();
    act(() => history().undo());
    expect([history().images.length, graph().runs, graph().nodes.length]).toEqual([0, {}, 1]);
    act(() => history().redo());
    expect([history().images.map(({ id }) => id), graph().runs.draft[0].itemIds]).toEqual([['a'], ['a']]);
  });

  it('keeps the result when an edit is undone while the run is going', async () => {
    const { current, start, runs, placeResult, graph, history } = open();
    act(() => current().nodeViewProps.edits.updateRecipe('draft', recipe => ({ ...recipe, prompt: 'Changed' })));
    const finished = start();
    act(() => history().undo());
    placeResult(0, 'a');
    runs[0].finish();
    await finished();
    expect(history().images.map(({ id }) => id)).toEqual(['a']);
    expect(graph().runs.draft[0].itemIds).toEqual(['a']);
  });

  it('leaves the result visible as its own node when the node was deleted during the run', async () => {
    const { current, start, runs, placeResult, graph, history } = open();
    const finished = start();
    act(() => { current().nodeViewProps.edits.remove(['draft']); });
    expect(graph().nodes).toEqual([]);
    placeResult(0, 'a');
    runs[0].finish();
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['a'] });
    expect(graph().runs).toEqual({});
    expect(history().images.map(({ id }) => id)).toEqual(['a']);
    expect(current().graph.view?.nodeIdByItemId.get('a')).toBeDefined();
  });

  it('writes nothing to another project and says where the result went', async () => {
    const { handlers, start, runs, graph, history, statusOf } = open();
    const finished = start();
    const { state } = history().getCanvasDocument();
    act(() => history().resetHistory({ ...state, images: [], nodeGraph: DRAFT }));
    act(() => runs[0].observer.onPlaced?.({ mediaIds: ['a'], mediaType: 'image' }));
    runs[0].finish();
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['a'] });
    expect(graph().runs).toEqual({});
    expect(handlers.showMessage).toHaveBeenCalledWith({ key: 'nodes.run.movedProject' });
    expect(statusOf()).toBeUndefined();
  });

  it('cannot start a node again when its project is opened again while it runs', async () => {
    const { handlers, start, runs, history, statusOf } = open();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const finished = start();
    const { state } = history().getCanvasDocument();
    act(() => history().resetHistory({ ...state, nodeGraph: graphOf() }));
    act(() => history().resetHistory(state));
    now.mockReturnValue(60_000);
    expect(statusOf()).toMatchObject({ status: 'running' });
    expect(await start()()).toEqual({ status: 'already_running' });
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    runs[0].finish();
    await finished();
    expect(statusOf()).toBeUndefined();
    start();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
  });

  it('stores a node made from canvas items only when its result lands, without moving it', async () => {
    const old = made('old', imageRecipe(), { addedAt: 1 });
    const { current, start, runs, placeResult, graph } = open([old], graphOf());
    const before = current().graph.nodes[0];
    const finished = start(before.id);
    expect(graph().nodes).toEqual([]);
    placeResult(0, 'new');
    runs[0].finish();
    await finished();
    expect(graph().nodes).toHaveLength(1);
    const [after] = current().graph.nodes;
    expect([after.id, after.position]).toEqual([before.id, before.position]);
    expect(after.data.items.map(({ id }) => id).sort()).toEqual(['new', 'old']);
    expect(after.data.pickedItem?.id).toBe('new');
  });

  it('runs a node twice after it became stored without losing the first run', async () => {
    const { start, runs, placeResult, graph } = open();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const first = start();
    placeResult(0, 'a');
    runs[0].finish();
    await first();
    now.mockReturnValue(9_000);
    const second = start();
    placeResult(1, 'b');
    runs[1].finish();
    await second();
    expect(graph().runs.draft.map(({ itemIds }) => itemIds)).toEqual([['a'], ['b']]);
    expect(graph().runs.draft[0].signature).toBe(graph().runs.draft[1].signature);
  });

  it('gives a run another signature when the file behind an input changes', async () => {
    const photo = item('photo', { addedAt: 1 });
    const graphWithInput = graphOf({ nodes: [generateNode('draft')], edges: [wire('w', { nodeId: 'media:photo' }, 'draft', 'source')], positions: { draft: { x: 500, y: 0 } } });
    const { start, runs, placeResult, graph, history, setImages, handlers } = open([photo], graphWithInput);
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const first = start();
    expect(handlers.handleGenerate.mock.calls[0][0].primaryImageId).toBe('photo');
    placeResult(0, 'a');
    runs[0].finish();
    await first();
    setImages(history().images.map(image => (image.id === 'photo' ? Object.assign({}, image, { file: new File(['new'], 'photo.bin') }) : image)));
    now.mockReturnValue(9_000);
    const second = start();
    placeResult(1, 'b');
    runs[1].finish();
    await second();
    expect(new Set(graph().runs.draft.map(({ signature }) => signature)).size).toBe(2);
  });

  it('sends text that was typed but not saved yet', async () => {
    const { current, handlers, start } = open();
    const { edits, editors } = current().nodeViewProps;
    editors.register('draft', { flush: () => edits.updateRecipe('draft', recipe => ({ ...recipe, prompt: 'Just typed' })) });
    start();
    expect(handlers.handleGenerate.mock.calls[0][0].prompt).toBe('Just typed');
  });

  it('does not run while a setting on the node holds an invalid value', async () => {
    const { current, handlers, start } = open();
    current().nodeViewProps.editors.register('draft', { flush: () => undefined, getError: () => 'Width must be a number' });
    expect(await start()()).toEqual({ status: 'blocked', message: 'Width must be a number' });
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('counts a new result once when the canvas already groups it with the node', async () => {
    const { current, start, runs, place, graph } = open([made('old', imageRecipe(), { addedAt: 1 })], graphOf());
    const finished = start(current().graph.nodes[0].id);
    place(made('new', imageRecipe(), { addedAt: 9 }));
    act(() => runs[0].observer.onPlaced?.({ mediaIds: ['new'], mediaType: 'image' }));
    runs[0].finish();
    await finished();
    expect(Object.values(graph().runs).flat().map(({ itemIds }) => itemIds)).toEqual([['new']]);
    expect(current().graph.nodes.map(({ data }) => data.items.map(({ id }) => id).sort())).toEqual([['new', 'old']]);
  });

  it('blocks a run with the reason and pays for nothing', async () => {
    const { handlers, start, update, statusOf } = open([], graphOf({ nodes: [generateNode('draft', { recipe: { provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: '', options: {} } })], positions: { draft: { x: 0, y: 0 } } }));
    expect(await start()()).toMatchObject({ status: 'blocked', failure: { code: 'prompt_required' } });
    update({ locked: true });
    expect(await start()()).toMatchObject({ status: 'blocked', message: expect.stringMatching(/canvas/i) });
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
    expect(statusOf()).toBeUndefined();
  });

  it('reports a finished job that is still waiting to be placed', async () => {
    const { start, runs, update } = open();
    const finished = start();
    act(() => runs[0].observer.onJobQueued?.('job-1'));
    update({ falJobs: [{ id: 'job-1' } as FalQueueJob] });
    runs[0].finish();
    expect(await finished()).toMatchObject({ status: 'failed', message: { key: 'nodes.run.notPlaced' } });
  });

  it('puts the result of a retried job back on the node that queued it', async () => {
    const { current, handlers, start, runs, placeResult, graph } = open();
    const finished = start();
    act(() => runs[0].observer.onJobQueued?.('job-1'));
    act(() => runs[0].observer.onError?.('Timed out'));
    runs[0].finish();
    await finished();
    handlers.retryFalJob.mockImplementation(async (_jobId, observer) => {
      runs.push({ observer: observer ?? {}, finish: () => undefined });
      return true;
    });
    await act(async () => { await current().retryJob('job-1'); });
    placeResult(1, 'late');
    expect(graph().runs.draft.map(({ itemIds }) => itemIds)).toEqual([['late']]);
  });

  it('retries a job that no node queued exactly as the canvas does', async () => {
    const { current, handlers } = open();
    const observer = {};
    await act(async () => { await current().retryJob('other', observer); });
    expect(handlers.retryFalJob).toHaveBeenCalledWith('other', observer);
  });

  it('shows the node as empty again once its results are deleted', async () => {
    const { start, runs, placeResult, setImages, current } = open();
    const finished = start();
    placeResult(0, 'a');
    runs[0].finish();
    await finished();
    setImages([]);
    expect(current().graph.nodes[0].data.items).toEqual([]);
    expect(nodeOf(current().graph.view ?? { nodes: [], edges: [], runEdges: [], positions: {}, sizes: {}, openNodeIds: new Set(), nodeIdByItemId: new Map(), groups: [] }, 'a')).toBe('missing');
  });
});
