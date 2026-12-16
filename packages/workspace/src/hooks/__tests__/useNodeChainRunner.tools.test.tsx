import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, toolNode, videoNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { ChainScope } from '../../services/nodeGraph/chainPlan';
import type { MediaToolSettings, NodeGraphState } from '../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';
import type { CanvasImage, CanvasMediaType } from '../../types';
import type { ChainStart } from '../useNodeChainRunner';
import { toChainRequest } from '../useNodeChains';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../services/mediaToolOperations')>('../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));

type HeldTool = { settings: MediaToolSettings; source: CanvasImage; finish: (result: CanvasImage) => void; fail: (error: Error) => void };

const fileOf = (name: string) => new File([name], name, { type: 'image/png' });
const photo: CanvasImage = { ...item('photo'), file: fileOf('photo.png') };
const result = (id: string): CanvasImage => ({ ...item(id, { metadata: { source: 'derived', revision: `rev-${id}` } }), file: fileOf(`${id}.png`) });
const film = videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } });
const CHAIN = graphOf({
  nodes: [generateNode('draw'), toolNode('crop', 'crop'), toolNode('resize', 'resize'), film],
  edges: [wire('w1', { nodeId: 'draw' }, 'crop', 'source'), wire('w2', { nodeId: 'crop' }, 'resize', 'source'), wire('w3', { nodeId: 'resize' }, 'film', 'start')],
  positions: { draw: { x: 0, y: 0 }, crop: { x: 400, y: 0 }, resize: { x: 800, y: 0 }, film: { x: 1200, y: 0 } },
});
const FREE_PAIR = graphOf({
  nodes: [toolNode('left', 'crop'), toolNode('right', 'resize')],
  edges: [wire('w1', { nodeId: 'media:photo' }, 'left', 'source'), wire('w2', { nodeId: 'media:photo' }, 'right', 'source')],
  positions: { left: { x: 400, y: 0 }, right: { x: 400, y: 600 } },
});

const open = (nodeGraph: NodeGraphState = CHAIN, images: CanvasImage[] = []) => {
  const workspace = openNodeWorkspace({ images, nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  const tools: HeldTool[] = [];
  mocks.runMediaTool.mockImplementation((settings: MediaToolSettings, source: CanvasImage) => (
    new Promise<CanvasImage>((finish, fail) => { tools.push({ settings, source, finish, fail }); })
  ));
  let count = 0;
  const queued: { prompt?: string; primaryImageId?: string; revision?: string }[] = [];
  workspace.handlers.handleGenerate.mockImplementation(async ({ prompt, primaryImageId, modelMode }, { runObserver }) => {
    count += 1;
    queued.push({ prompt, primaryImageId, revision: workspace.history().getCanvasDocument().images.find(image => image.id === primaryImageId)?.metadata?.revision });
    const id = `made-${count}`;
    const mediaType: CanvasMediaType = modelMode === 'video' ? 'video' : 'image';
    workspace.place(item(id, { addedAt: count, mediaType }));
    act(() => runObserver?.onPlaced?.({ mediaIds: [id], mediaType }));
  });
  const start = (scope: ChainScope) => {
    const { chains } = workspace.current().nodeViewProps;
    let settled: ChainStart | undefined;
    act(() => {
      const prepared = chains.prepare(scope);
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      void chains.start(toChainRequest(prepared.review)).then(outcome => { settled = outcome; });
    });
    return async (): Promise<ChainStart> => {
      await vi.waitFor(async () => {
        await act(async () => { await new Promise(resolve => { setTimeout(resolve, 5); }); });
        if (!settled) throw new Error('The chain has not ended');
      }, { timeout: 5_000 });
      return settled ?? { status: 'busy', steps: [] };
    };
  };
  const startAll = () => start({ kind: 'all' });
  const waitForTool = (amount: number) => waitFor(() => expect(tools).toHaveLength(amount));
  const rest = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, 60); }); });
  const items = () => workspace.history().getCanvasDocument().images;
  const find = (id: string) => items().find(image => image.id === id);
  const editPrompt = () => act(() => workspace.current().nodeViewProps.edits.updateRecipe('draw', recipe => ({ ...recipe, prompt: 'Another fox' })));
  return { ...workspace, tools, queued, start, startAll, waitForTool, rest, items, find, editPrompt };
};

describe('running a chain with free steps', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:x'); static revokeObjectURL = vi.fn(); });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('replaces the free results under the same ids the second time, and goes on to the paid step', async () => {
    const { tools, queued, startAll, waitForTool, find, items, editPrompt, graph } = open();
    const first = startAll();
    await waitForTool(1);
    tools[0].finish(result('cropped'));
    await waitForTool(2);
    expect(tools[1].source.id).toBe('cropped');
    tools[1].finish(result('resized'));
    expect((await first()).status).toBe('finished');
    const before = items().length;

    editPrompt();
    const second = startAll();
    await waitForTool(3);
    expect(tools[2].source.id).toBe('made-3');
    tools[2].finish(result('cropped-again'));
    await waitForTool(4);
    expect(tools[3].source).toMatchObject({ id: 'cropped', metadata: { revision: 'rev-cropped-again' } });
    tools[3].finish(result('resized-again'));
    const ended = await second();
    expect(ended.status).toBe('finished');
    expect(ended.steps.map(({ itemIds }) => itemIds)).toEqual([['made-3'], ['cropped'], ['resized'], ['made-4']]);
    expect(find('resized')?.metadata?.revision).toBe('rev-resized-again');
    expect(find('cropped-again')).toBeUndefined();
    expect(items()).toHaveLength(before + 2);
    expect(queued.at(-1)?.primaryImageId).toBe('resized');
    expect(graph().runs.crop).toHaveLength(1);
  });

  it('does not start the paid step when a free step before it fails', async () => {
    const { tools, queued, startAll, waitForTool } = open();
    const ended = startAll();
    await waitForTool(1);
    tools[0].fail(new Error('No canvas'));
    const { status, steps } = await ended();
    expect(status).toBe('failed');
    expect(steps.map(step => step.status)).toEqual(['done', 'failed', 'skipped', 'skipped']);
    expect(queued).toHaveLength(1);
    expect(tools).toHaveLength(1);
  });

  it('runs one free step at a time, also when they do not need each other', async () => {
    const { tools, startAll, waitForTool, rest } = open(FREE_PAIR, [photo]);
    const ended = startAll();
    await waitForTool(1);
    await rest();
    expect(tools).toHaveLength(1);
    tools[0].finish(result('cropped'));
    await waitForTool(2);
    tools[1].finish(result('resized'));
    expect((await ended()).status).toBe('finished');
  });

  describe('behind a wire made from one result', () => {
    const cropped = result('cropped');
    const CROPPED = graphOf({
      nodes: [toolNode('crop', 'crop', {}, { pickedItemId: 'cropped' }), toolNode('resize', 'resize'), film],
      edges: [wire('w1', { nodeId: 'media:photo' }, 'crop', 'source')],
      positions: { crop: { x: 400, y: 0 }, resize: { x: 800, y: 0 }, film: { x: 800, y: 600 } },
      runs: { crop: [{ runId: 'r1', itemIds: ['cropped'], signature: 'older settings', at: 1, resultRevision: 'rev-cropped' }] },
    });
    const connect = ({ current }: ReturnType<typeof open>, nodeId: string, port: 'source' | 'start') => {
      act(() => { current().nodeViewProps.edits.connect({ nodeId: 'crop', itemId: 'cropped' }, { nodeId, port }); });
    };
    const listStale = ({ current }: ReturnType<typeof open>) => current().graph.nodes.filter(({ data }) => data.isStale).map(({ id }) => id);

    it('runs the stale crop again before the node after it', async () => {
      const app = open(CROPPED, [photo, cropped]);
      connect(app, 'resize', 'source');
      expect(app.current().nodeViewProps.chains.hasFreeInputsToRun('resize')).toBe(true);
      const ended = app.start({ kind: 'freeUpstream', nodeId: 'resize' });
      await app.waitForTool(1);
      expect(app.tools[0].settings.tool).toBe('crop');
      app.tools[0].finish(result('cropped-again'));
      await app.waitForTool(2);
      expect(app.tools[1].source).toMatchObject({ id: 'cropped', metadata: { revision: 'rev-cropped-again' } });
      app.tools[1].finish(result('resized'));
      expect((await ended()).status).toBe('finished');
    });

    it('sends the paid step the new crop, once, and leaves nothing out of date', async () => {
      const app = open(CROPPED, [photo, cropped]);
      connect(app, 'film', 'start');
      const ended = app.startAll();
      await app.waitForTool(1);
      await app.rest();
      expect(app.queued).toEqual([]);
      app.tools[0].finish(result('cropped-again'));
      expect((await ended()).status).toBe('finished');
      expect(app.queued).toEqual([{ prompt: 'Runs', primaryImageId: 'cropped', revision: 'rev-cropped-again' }]);
      expect(listStale(app)).toEqual([]);
    });

    it('follows the node to its new result when the old one was edited by hand, and lets the kept item be wired alone', async () => {
      const edited = { ...cropped, metadata: { source: 'derived' as const, revision: 'by-hand' } };
      const app = open(CROPPED, [photo, edited]);
      connect(app, 'film', 'start');
      const ended = app.startAll();
      await app.waitForTool(1);
      app.tools[0].finish(result('fresh'));
      expect((await ended()).status).toBe('finished');
      expect(app.find('cropped')?.metadata?.revision).toBe('by-hand');
      expect(app.queued.map(({ primaryImageId }) => primaryImageId)).toEqual(['fresh']);
      act(() => { app.current().nodeViewProps.edits.connect({ nodeId: 'media:cropped' }, { nodeId: 'resize', port: 'source' }); });
      expect(app.graph().edges.at(-1)?.from).toEqual({ nodeId: 'media:cropped' });
      void app.current().nodeViewProps.runNode('resize');
      await app.waitForTool(2);
      expect(app.tools[1].source.id).toBe('cropped');
    });
  });
});
