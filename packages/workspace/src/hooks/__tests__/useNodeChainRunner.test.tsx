import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRYSTAL_UPSCALER_MODEL_ID } from '../../services/modelConfig';
import { generateNode, graphOf, item, klingNode, videoNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { ChainScope } from '../../services/nodeGraph/chainPlan';
import type { ChainReview } from '../../services/nodeGraph/chainReview';
import type { NodeGraphState, ProducingNode } from '../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';
import type { CanvasImage } from '../../types';
import type { GenerationRunObserver } from '../useGeneration';
import type { ChainStart } from '../useNodeChainRunner';
import { toChainRequest } from '../useNodeChains';

const upscaler = (id: string): ProducingNode => ({
  id, kind: 'imageTool', tool: 'upscale', recipe: { provider: 'fal', modelId: CRYSTAL_UPSCALER_MODEL_ID, modelMode: 'image', prompt: '', options: { scaleFactor: 2 } },
});
const film = videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } });
const joiningFilm: ProducingNode = { ...klingNode('film'), recipe: { ...klingNode('film').recipe, prompt: 'Runs' } };
const CHAIN = graphOf({
  nodes: [generateNode('draw'), upscaler('sharpen'), film],
  edges: [wire('w1', { nodeId: 'draw' }, 'sharpen', 'source'), wire('w2', { nodeId: 'sharpen' }, 'film', 'start')],
  positions: { draw: { x: 0, y: 0 }, sharpen: { x: 500, y: 0 }, film: { x: 1000, y: 0 } },
});
const ALL: ChainScope = { kind: 'all' };

type HeldRun = { images: string[]; observer: GenerationRunObserver; finish: () => void };

const open = (nodeGraph: NodeGraphState = CHAIN, images: CanvasImage[] = []) => {
  const workspace = openNodeWorkspace({ images, nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  const runs: HeldRun[] = [];
  const hold = (observer: GenerationRunObserver | undefined) => new Promise<void>(finish => {
    runs.push({ images: workspace.history().images.map(({ id }) => id), observer: observer ?? {}, finish });
  });
  workspace.handlers.handleGenerate.mockImplementation((_inputs, { runObserver }) => hold(runObserver));
  workspace.handlers.addWithoutBackground.mockImplementation((_itemId, observer) => hold(observer));
  const chains = () => workspace.current().nodeViewProps.chains;
  const review = (scope: ChainScope = ALL): ChainReview => {
    let prepared = { status: 'busy' } as ReturnType<ReturnType<typeof chains>['prepare']>;
    act(() => { prepared = chains().prepare(scope); });
    if (prepared.status !== 'ready') throw new Error(`The chain is ${prepared.status}`);
    return prepared.review;
  };
  const start = (confirmed: ChainReview = review()) => {
    let outcome: Promise<ChainStart> | undefined;
    act(() => { outcome = chains().start(toChainRequest(confirmed)); });
    return async (): Promise<ChainStart> => {
      let settled: ChainStart = { status: 'busy', steps: [] };
      await act(async () => { settled = await (outcome ?? Promise.resolve(settled)); });
      return settled;
    };
  };
  const waitForRun = (count: number) => waitFor(() => expect(runs).toHaveLength(count));
  const rest = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, 120); }); });
  const finishRun = async (index: number, id: string, mediaType: 'image' | 'video' = 'image') => {
    workspace.place(item(id, { addedAt: 10 + index, ...(mediaType === 'video' ? { mediaType } : {}) }));
    act(() => runs[index].observer.onPlaced?.({ mediaIds: [id], mediaType }));
    await act(async () => { runs[index].finish(); });
  };
  const failRun = async (index: number, message: string) => {
    act(() => runs[index].observer.onError?.(message));
    await act(async () => { runs[index].finish(); });
  };
  const changePrompt = (nodeId: string, prompt: string) => act(() => (
    workspace.current().nodeViewProps.edits.updateRecipe(nodeId, recipe => ({ ...recipe, prompt }))
  ));
  const statusOf = (id: string) => workspace.current().graph.nodes.find(node => node.id === id)?.data.run?.status;
  const runNode = async (id: string) => {
    let outcome: unknown;
    await act(async () => { outcome = await workspace.current().nodeViewProps.runNode(id); });
    return outcome;
  };
  return { ...workspace, chains, review, start, runs, waitForRun, rest, finishRun, failRun, changePrompt, statusOf, runNode };
};

const statusesOf = ({ steps }: ChainStart) => steps.map(({ status }) => status);

describe('running a chain', () => {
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

  it('waits for the step before when each step needs it', async () => {
    const { handlers, start, runs, waitForRun, rest, finishRun, statusOf, graph } = open();
    const finished = start();
    await waitForRun(1);
    await rest();
    expect(runs).toHaveLength(1);
    expect(['draw', 'sharpen', 'film'].map(statusOf)).toEqual(['running', 'waiting', 'waiting']);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    expect(runs[1].images).toEqual(['drawn']);
    expect(handlers.handleGenerate.mock.calls[1][0]).toMatchObject({ kind: 'upscale', primaryImageId: 'drawn', modelId: CRYSTAL_UPSCALER_MODEL_ID });
    await finishRun(1, 'sharp');
    await waitForRun(3);
    expect(handlers.handleGenerate.mock.calls[2][0]).toMatchObject({ primaryImageId: 'sharp', modelMode: 'video' });
    await finishRun(2, 'clip', 'video');
    expect(await finished()).toMatchObject({ status: 'finished', steps: [{ itemIds: ['drawn'] }, { itemIds: ['sharp'] }, { itemIds: ['clip'] }] });
    expect(Object.keys(graph().runs).sort()).toEqual(['draw', 'film', 'sharpen']);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(3);
  });

  it('has nothing left to run after it finished', async () => {
    const { start, review, waitForRun, finishRun } = open();
    const finished = start();
    await waitForRun(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    await finishRun(1, 'sharp');
    await waitForRun(3);
    await finishRun(2, 'clip', 'video');
    await finished();
    expect(review()).toMatchObject({ steps: [], blocked: [] });
  });

  it('stops at a failed step, keeps what finished, and resumes from there', async () => {
    const { handlers, start, review, waitForRun, finishRun, failRun, statusOf, graph, history } = open();
    const finished = start();
    await waitForRun(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    await failRun(1, 'The provider is busy');
    const outcome = await finished();
    expect(outcome.status).toBe('failed');
    expect(outcome.steps).toMatchObject([{ status: 'done' }, { status: 'failed', message: 'The provider is busy' }, { status: 'skipped' }]);
    expect(['draw', 'sharpen', 'film'].map(statusOf)).toEqual(['done', 'failed', 'skipped']);
    expect(history().images.map(({ id }) => id)).toEqual(['drawn']);
    expect(Object.keys(graph().runs)).toEqual(['draw']);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
    const again = review();
    expect(again.steps.map(({ nodeId }) => nodeId)).toEqual(['sharpen', 'film']);
    const resumed = start(again);
    await waitForRun(3);
    expect(statusOf('film')).toBe('waiting');
    await finishRun(2, 'sharp');
    await waitForRun(4);
    await finishRun(3, 'clip', 'video');
    expect(statusesOf(await resumed())).toEqual(['done', 'done']);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(4);
  });

  it('stops before the next step and keeps the result in progress', async () => {
    const { handlers, chains, start, waitForRun, finishRun, rest, history } = open();
    const finished = start();
    await waitForRun(1);
    act(() => chains().stop());
    act(() => chains().stop());
    expect(chains().store.get()).toMatchObject({ isStopping: true });
    await finishRun(0, 'drawn');
    const outcome = await finished();
    expect([outcome.status, statusesOf(outcome)]).toEqual(['stopped', ['done', 'skipped', 'skipped']]);
    await rest();
    expect(history().images.map(({ id }) => id)).toEqual(['drawn']);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the prompt of a later step', (view: ReturnType<typeof open>) => view.changePrompt('film', 'Something else')],
    ['a setting of a later step', (view: ReturnType<typeof open>) => act(() => (
      view.current().nodeViewProps.edits.updateRecipe('sharpen', recipe => ({ ...recipe, options: { ...recipe.options, scaleFactor: 4 } }))
    ))],
    ['the model of a later step', (view: ReturnType<typeof open>) => act(() => (
      view.current().nodeViewProps.edits.updateRecipe('sharpen', recipe => view.current().nodeViewProps.models.createToolRecipe('upscale', 'fal-ai/seedvr/upscale/image') ?? recipe)
    ))],
    ['a removed wire', (view: ReturnType<typeof open>) => act(() => { view.current().nodeViewProps.edits.disconnect('w2'); })],
    ['a deleted node', (view: ReturnType<typeof open>) => act(() => { view.current().nodeViewProps.edits.remove(['film']); })],
    ['a replaced input', (view: ReturnType<typeof open>) => {
      view.place(item('photo'));
      act(() => { expect(view.current().nodeViewProps.edits.connect({ nodeId: 'media:photo' }, { nodeId: 'sharpen', port: 'source' })).toMatchObject({ ok: true }); });
    }],
  ])('spends nothing more after a change to %s', async (_name, change) => {
    const view = open();
    const finished = view.start();
    await view.waitForRun(1);
    change(view);
    await view.finishRun(0, 'drawn');
    const outcome = await finished();
    expect([outcome.status, statusesOf(outcome)]).toEqual(['inputs_changed', ['done', 'skipped', 'skipped']]);
    expect(view.handlers.handleGenerate).toHaveBeenCalledTimes(1);
    expect(view.history().images.map(({ id }) => id)).toContain('drawn');
  });

  it('starts nothing when a step changed between the review and the confirmation', async () => {
    const { handlers, review, start, changePrompt } = open();
    const confirmed = review();
    changePrompt('draw', 'Another prompt');
    const outcome = await start(confirmed)();
    expect([outcome.status, statusesOf(outcome)]).toEqual(['inputs_changed', ['skipped', 'skipped', 'skipped']]);
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('stops when another result is picked for a step the next one needs', async () => {
    const { handlers, start, current, waitForRun, finishRun } = open(graphOf({
      ...CHAIN, nodes: [generateNode('draw'), upscaler('sharpen'), joiningFilm], edges: [...CHAIN.edges.slice(0, 1), wire('w2', { nodeId: 'draw' }, 'film', 'start'), wire('w3', { nodeId: 'sharpen' }, 'film', 'end')],
      runs: { draw: [{ runId: 'old', itemIds: ['old'], signature: 'old', at: 1 }] },
    }), [item('old')]);
    const finished = start();
    await waitForRun(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    act(() => current().nodeViewProps.edits.pickResult('draw', 'old'));
    await finishRun(1, 'sharp');
    const outcome = await finished();
    expect([outcome.status, statusesOf(outcome)]).toEqual(['inputs_changed', ['done', 'done', 'skipped']]);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
  });

  it('keeps a finished result and stops when its edit is undone during the run', async () => {
    const { handlers, start, changePrompt, history, waitForRun, finishRun } = open();
    changePrompt('film', 'Edited first');
    const finished = start();
    await waitForRun(1);
    act(() => history().undo());
    await finishRun(0, 'drawn');
    expect((await finished()).status).toBe('inputs_changed');
    expect(history().images.map(({ id }) => id)).toEqual(['drawn']);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('stops when the result the next step needs is undone', async () => {
    const { handlers, start, history, place, runs, waitForRun } = open();
    const finished = start();
    await waitForRun(1);
    place(item('drawn', { addedAt: 10 }));
    act(() => runs[0].observer.onPlaced?.({ mediaIds: ['drawn'], mediaType: 'image' }));
    act(() => history().undo());
    await act(async () => { runs[0].finish(); });
    const outcome = await finished();
    expect([outcome.status, statusesOf(outcome)]).toEqual(['inputs_changed', ['done', 'skipped', 'skipped']]);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    act(() => history().redo());
    expect(history().images.map(({ id }) => id)).toEqual(['drawn']);
  }, 10_000);

  it('never starts a node of the chain a second time by any route', async () => {
    const { handlers, chains, review, start, runNode, waitForRun, finishRun, rest } = open();
    const confirmed = review();
    const finished = start(confirmed);
    await waitForRun(1);
    expect(await start(confirmed)()).toMatchObject({ status: 'busy' });
    expect(chains().prepare(ALL)).toEqual({ status: 'busy' });
    expect(await runNode('draw')).toEqual({ status: 'already_running' });
    expect(await runNode('sharpen')).toEqual({ status: 'already_running' });
    expect(await runNode('film')).toEqual({ status: 'already_running' });
    await rest();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    expect(await runNode('draw')).toEqual({ status: 'already_running' });
    act(() => chains().stop());
    await finishRun(1, 'sharp');
    await finished();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
  });

  it('refuses a chain while one of its nodes is running alone', async () => {
    const { handlers, chains, current, review, start, waitForRun } = open();
    const confirmed = review();
    act(() => { void current().nodeViewProps.runNode('sharpen'); });
    act(() => { void current().nodeViewProps.runNode('draw'); });
    await waitForRun(1);
    expect(chains().prepare(ALL)).toEqual({ status: 'busy' });
    expect(await start(confirmed)()).toMatchObject({ status: 'busy' });
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('ends as aborted in another project, and the paid result still arrives', async () => {
    const { handlers, start, history, waitForRun, finishRun, rest, chains } = open();
    const finished = start();
    await waitForRun(1);
    act(() => history().resetHistory({ images: [], paths: [], notes: [], nodeGraph: CHAIN }));
    await finishRun(0, 'drawn');
    const outcome = await finished();
    expect(outcome.status).toBe('aborted');
    await rest();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    expect(handlers.showMessage).toHaveBeenCalledWith({ key: 'nodes.run.movedProject' });
    expect(history().images.map(({ id }) => id)).toEqual(['drawn']);
    expect(history().nodeGraph.runs).toEqual({});
    expect(chains().isRunning()).toBe(false);
  });

  it('cannot start a confirmation made for another project', async () => {
    const { handlers, review, start, history } = open();
    const confirmed = review();
    act(() => history().resetHistory({ images: [], paths: [], notes: [], nodeGraph: CHAIN }));
    expect((await start(confirmed)()).status).toBe('aborted');
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('starts nothing more after the app closes, and is idle when it opens again', async () => {
    const { handlers, start, waitForRun, finishRun, unmount, graph, history, runs } = open();
    start();
    await waitForRun(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    const saved = { nodeGraph: graph(), images: history().images };
    unmount();
    runs[1].observer.onPlaced?.({ mediaIds: ['late'], mediaType: 'image' });
    runs[1].finish();
    await new Promise(resolve => { setTimeout(resolve, 120); });
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(2);
    const reopened = open(saved.nodeGraph, saved.images);
    expect(['draw', 'sharpen', 'film'].map(reopened.statusOf)).toEqual([undefined, undefined, undefined]);
    expect(reopened.review().steps.map(({ nodeId }) => nodeId)).toEqual(['sharpen', 'film']);
  });

  describe('with branches', () => {
    const branches = (ids: readonly string[]) => graphOf({
      nodes: ids.flatMap(id => [generateNode(id), upscaler(`${id}-sharp`)]),
      edges: ids.map(id => wire(`wire-${id}`, { nodeId: id }, `${id}-sharp`, 'source')),
      positions: Object.fromEntries(ids.flatMap((id, row) => [[id, { x: 0, y: row * 400 }], [`${id}-sharp`, { x: 500, y: row * 400 }]])),
    });
    const runIndexOf = ({ handlers }: ReturnType<typeof open>, primaryImageId: string) => (
      handlers.handleGenerate.mock.calls.findIndex(([inputs]) => inputs?.primaryImageId === primaryImageId)
    );
    const stepOf = ({ steps }: ChainStart, id: string) => steps.find(({ nodeId }) => nodeId === id);

    it('starts branches together, and each continues as soon as its own input is ready', async () => {
      const view = open(branches(['a', 'b']));
      const finished = view.start();
      await view.waitForRun(2);
      expect(['a', 'a-sharp', 'b', 'b-sharp'].map(view.statusOf)).toEqual(['running', 'waiting', 'running', 'waiting']);
      await view.finishRun(1, 'second');
      await view.waitForRun(3);
      expect(runIndexOf(view, 'second')).toBe(2);
      expect(['a', 'b-sharp'].map(view.statusOf)).toEqual(['running', 'running']);
      await view.finishRun(0, 'first');
      await view.waitForRun(4);
      expect(runIndexOf(view, 'first')).toBe(3);
      await view.finishRun(3, 'first-sharp');
      await view.finishRun(2, 'second-sharp');
      const outcome = await finished();
      expect(outcome.status).toBe('finished');
      expect(['a', 'a-sharp', 'b', 'b-sharp'].map(id => stepOf(outcome, id)?.itemIds)).toEqual([['first'], ['first-sharp'], ['second'], ['second-sharp']]);
      expect(view.history().images).toHaveLength(4);
    });

    it('waits for every input of a step that joins two branches', async () => {
      const view = open(graphOf({
        nodes: [generateNode('a'), generateNode('b'), joiningFilm],
        edges: [wire('w1', { nodeId: 'a' }, 'film', 'start'), wire('w2', { nodeId: 'b' }, 'film', 'end')],
        positions: { a: { x: 0, y: 0 }, b: { x: 0, y: 400 }, film: { x: 500, y: 0 } },
      }));
      const finished = view.start();
      await view.waitForRun(2);
      await view.finishRun(0, 'first');
      await view.rest();
      expect(view.runs).toHaveLength(2);
      await view.finishRun(1, 'last');
      await view.waitForRun(3);
      await view.finishRun(2, 'clip', 'video');
      expect((await finished()).status).toBe('finished');
    });

    it('skips only what needs a failed step, and lets the other branch finish', async () => {
      const view = open(branches(['a', 'b']));
      const finished = view.start();
      await view.waitForRun(2);
      await view.failRun(0, 'The provider is busy');
      expect(['a', 'a-sharp', 'b', 'b-sharp'].map(view.statusOf)).toEqual(['failed', 'skipped', 'running', 'waiting']);
      expect(view.chains().isRunning()).toBe(true);
      await view.finishRun(1, 'second');
      await view.waitForRun(3);
      await view.finishRun(2, 'second-sharp');
      const outcome = await finished();
      expect(outcome.status).toBe('failed');
      expect(['a', 'a-sharp', 'b', 'b-sharp'].map(id => stepOf(outcome, id)?.status)).toEqual(['failed', 'skipped', 'done', 'done']);
      expect(view.review().steps.map(({ nodeId }) => nodeId)).toEqual(['a', 'a-sharp']);
    });

    it('starts nothing more after stop, and keeps every result in progress', async () => {
      const view = open(branches(['a', 'b']));
      const finished = view.start();
      await view.waitForRun(2);
      act(() => view.chains().stop());
      await view.finishRun(0, 'first');
      expect(view.chains().isRunning()).toBe(true);
      await view.finishRun(1, 'second');
      const outcome = await finished();
      expect(outcome.status).toBe('stopped');
      expect(['a', 'a-sharp', 'b', 'b-sharp'].map(id => stepOf(outcome, id)?.status)).toEqual(['done', 'skipped', 'done', 'skipped']);
      expect(view.runs).toHaveLength(2);
      expect(view.history().images.map(({ id }) => id)).toEqual(['first', 'second']);
    });

    it('waits for every step in progress after a change or another project', async () => {
      const changed = open(branches(['a', 'b']));
      const finished = changed.start();
      await changed.waitForRun(2);
      changed.changePrompt('a', 'Already sent');
      act(() => { changed.current().nodeViewProps.edits.disconnect('wire-b'); });
      await changed.finishRun(0, 'first');
      expect(changed.chains().isRunning()).toBe(true);
      await changed.finishRun(1, 'second');
      expect((await finished()).status).toBe('inputs_changed');
      expect(changed.runs).toHaveLength(2);
      cleanup();

      const moved = open(branches(['a', 'b']));
      const aborted = moved.start();
      await moved.waitForRun(2);
      act(() => moved.history().resetHistory({ images: [], paths: [], notes: [], nodeGraph: CHAIN }));
      await moved.finishRun(0, 'first');
      await moved.finishRun(1, 'second');
      expect((await aborted()).status).toBe('aborted');
      expect(moved.runs).toHaveLength(2);
      expect(moved.history().images.map(({ id }) => id)).toEqual(['first', 'second']);
    });

    it('runs at most four steps at once', async () => {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
      const view = open(graphOf({ nodes: ids.map(id => generateNode(id)), positions: Object.fromEntries(ids.map((id, row) => [id, { x: 0, y: row * 400 }])) }));
      const finished = view.start();
      await view.waitForRun(4);
      await view.rest();
      expect(view.runs).toHaveLength(4);
      await view.finishRun(2, 'r2');
      await view.waitForRun(5);
      for (const index of [0, 1, 3]) await view.finishRun(index, `r${index}`);
      await view.waitForRun(6);
      await view.finishRun(4, 'r4');
      await view.finishRun(5, 'r5');
      expect((await finished()).status).toBe('finished');
    });

    it('removes one background at a time while other steps run', async () => {
      const cut = (id: string): ProducingNode => ({ id, kind: 'imageTool', tool: 'removeBackground' });
      const view = open(graphOf({
        nodes: [cut('cut-1'), cut('cut-2'), generateNode('draw')],
        edges: [wire('w1', { nodeId: 'media:photo-1' }, 'cut-1', 'source'), wire('w2', { nodeId: 'media:photo-2' }, 'cut-2', 'source')],
        positions: { 'cut-1': { x: 500, y: 0 }, 'cut-2': { x: 500, y: 400 }, draw: { x: 500, y: 800 } },
      }), [item('photo-1'), item('photo-2')]);
      const finished = view.start();
      await view.waitForRun(2);
      await view.rest();
      expect(view.handlers.addWithoutBackground).toHaveBeenCalledTimes(1);
      expect(view.handlers.handleGenerate).toHaveBeenCalledTimes(1);
      const [first, other] = view.handlers.addWithoutBackground.mock.invocationCallOrder[0] < view.handlers.handleGenerate.mock.invocationCallOrder[0] ? [0, 1] : [1, 0];
      await view.finishRun(first, 'cutout-1');
      await view.waitForRun(3);
      expect(view.handlers.addWithoutBackground).toHaveBeenCalledTimes(2);
      await view.finishRun(other, 'drawn');
      await view.finishRun(2, 'cutout-2');
      expect((await finished()).status).toBe('finished');
    });
  });

  it('removes a background beside its source', async () => {
    const { handlers, start, waitForRun, finishRun } = open(graphOf({
      nodes: [generateNode('draw'), { id: 'cut', kind: 'imageTool', tool: 'removeBackground' }],
      edges: [wire('w1', { nodeId: 'draw' }, 'cut', 'source')], positions: { draw: { x: 0, y: 0 }, cut: { x: 500, y: 0 } },
    }));
    const finished = start();
    await waitForRun(1);
    await finishRun(0, 'drawn');
    await waitForRun(2);
    expect(handlers.addWithoutBackground.mock.calls[0][0]).toBe('drawn');
    expect(handlers.removeBackground).not.toHaveBeenCalled();
    await finishRun(1, 'cutout');
    expect((await finished()).status).toBe('finished');
  });
});
