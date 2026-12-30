import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UiMessage } from '../../localization/uiMessage';
import type { MediaToolSettings, NodeGraphState } from '../../services/nodeGraph/types';
import { graphOf, item, toolNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { openNodeWorkspace } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';
import type { CanvasImage } from '../../types';
import type { NodeRunOutcome } from '../useNodeRunner';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../services/mediaToolOperations')>('../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));
import { ToolRunError } from '../../services/mediaToolOperations';

type HeldTool = { settings: MediaToolSettings; source: CanvasImage; signal: AbortSignal; finish: (result: CanvasImage) => void; fail: (error: Error) => void };

const fileOf = (name: string) => new File([name], name, { type: 'image/png' });
const photo: CanvasImage = { ...item('photo'), file: fileOf('photo.png') };
const clip: CanvasImage = { ...item('clip', { mediaType: 'video' }), file: new File(['clip'], 'clip.mp4', { type: 'video/mp4' }) };
const made = (id: string, overrides: Partial<CanvasImage> = {}): CanvasImage => ({
  ...item(id, { metadata: { source: 'derived', revision: `rev-${id}` } }), file: fileOf(`${id}.png`), ...overrides,
});
const madeVideo = (id: string): CanvasImage => {
  const element = Object.assign(document.createElement('video'), { __videoObjectUrl: `blob:${id}` });
  return { ...made(id), mediaType: 'video', element };
};

const CROP = graphOf({ nodes: [toolNode('crop', 'crop')], edges: [wire('w', { nodeId: 'media:photo' }, 'crop', 'source')] });
const TRIM = graphOf({ nodes: [toolNode('trim', 'trim')], edges: [wire('w', { nodeId: 'media:clip' }, 'trim', 'media')] });

const open = (images: CanvasImage[] = [photo], nodeGraph: NodeGraphState = CROP) => {
  const workspace = openNodeWorkspace({ images, nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  const runs: HeldTool[] = [];
  mocks.runMediaTool.mockImplementation((settings: MediaToolSettings, source: CanvasImage, signal: AbortSignal) => (
    new Promise<CanvasImage>((finish, fail) => { runs.push({ settings, source, signal, finish, fail }); })
  ));
  const start = (id = 'crop') => {
    let outcome: Promise<NodeRunOutcome> | undefined;
    act(() => { outcome = workspace.current().nodeViewProps.runNode(id); });
    return async (): Promise<NodeRunOutcome> => {
      let settled: NodeRunOutcome | undefined;
      void outcome?.then(result => { settled = result; });
      await vi.waitFor(async () => {
        await act(async () => { await new Promise(resolve => { setTimeout(resolve, 5); }); });
        if (!settled) throw new Error('The run has not ended');
      });
      return settled ?? { status: 'not_started' };
    };
  };
  const runOnce = async (result: CanvasImage, id = 'crop') => {
    clock += 10_000;
    const finished = start(id);
    const run = runs.at(-1);
    if (!run) throw new Error('The tool did not start');
    run.finish(result);
    return finished();
  };
  const items = () => workspace.history().getCanvasDocument().images;
  const find = (id: string) => items().find(image => image.id === id);
  const changeItem = (id: string, change: Partial<CanvasImage>) => (
    act(() => workspace.history().setState(state => ({ ...state, images: state.images.map(image => (image.id === id ? { ...image, ...change } : image)) })))
  );
  const statusOf = (id = 'crop') => workspace.current().graph.nodes.find(node => node.id === id)?.data.run;
  return { ...workspace, runs, start, runOnce, items, find, changeItem, statusOf };
};

let clock = 0;
let revoke = vi.fn();

describe('running a free tool', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    clock = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    revoke = vi.fn();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:x'); static revokeObjectURL = revoke; });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('adds the first result and records it', async () => {
    const { start, runs, items, graph, statusOf } = open();
    const finished = start();
    expect(statusOf()).toMatchObject({ status: 'running' });
    expect(runs[0]).toMatchObject({ settings: { tool: 'crop' }, source: { id: 'photo' } });
    runs[0].finish(made('a'));
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['a'], place: { outcome: 'added' } });
    expect(items().map(({ id }) => id)).toEqual(['photo', 'a']);
    expect(graph().runs.crop).toEqual([expect.objectContaining({ itemIds: ['a'], resultRevision: 'rev-a' })]);
    expect(statusOf()).toMatchObject({ status: 'done', resultCount: 1 });
  });

  it('replaces the result under the same id; one undo brings back the item and its record, and one redo the new ones', async () => {
    const { runOnce, find, items, graph, history } = open();
    await runOnce(made('a'));
    const [firstItem, firstRecord] = [find('a'), graph().runs.crop];
    expect(await runOnce(made('b', { naturalWidth: 50 }))).toEqual({ status: 'placed', itemIds: ['a'], place: { outcome: 'replaced', previousId: 'a' } });
    expect(items().map(({ id }) => id)).toEqual(['photo', 'a']);
    const [secondItem, secondRecord] = [find('a'), graph().runs.crop];
    expect(secondItem).toMatchObject({ metadata: { revision: 'rev-b' }, naturalWidth: 50 });
    expect(secondRecord).toHaveLength(1);
    expect(secondRecord[0].resultRevision).toBe('rev-b');

    act(() => history().undo());
    expect(find('a')).toBe(firstItem);
    expect(graph().runs.crop).toEqual(firstRecord);
    act(() => history().redo());
    expect(find('a')).toBe(secondItem);
    expect(graph().runs.crop).toEqual(secondRecord);
    act(() => { history().undo(); });
    act(() => { history().undo(); });
    expect(items().map(({ id }) => id)).toEqual(['photo']);
    expect(graph().runs.crop ?? []).toEqual([]);
  });

  it('keeps a result that was edited by hand and says so', async () => {
    const { runOnce, changeItem, find, items, graph, handlers } = open();
    await runOnce(made('a'));
    changeItem('a', { file: fileOf('by-hand.png'), metadata: { source: 'derived', revision: 'by-hand' } });
    const edited = find('a');
    expect(await runOnce(made('b'))).toEqual({ status: 'placed', itemIds: ['b'], place: { outcome: 'kept_edited', previousId: 'a' } });
    expect(find('a')).toBe(edited);
    expect(items().map(({ id }) => id)).toEqual(['photo', 'a', 'b']);
    expect(graph().runs.crop.map(({ itemIds }) => itemIds)).toEqual([['b']]);
    expect(handlers.showMessage.mock.calls).toEqual([[{ key: 'nodes.tool.keptEdited' }]]);
  });

  it('keeps an edit made to the result while the tool is running', async () => {
    const { runOnce, start, runs, changeItem, find, items } = open();
    await runOnce(made('a'));
    clock += 10_000;
    const finished = start();
    changeItem('a', { file: fileOf('by-hand.png'), metadata: { source: 'derived', revision: 'by-hand' } });
    runs[1].finish(made('b'));
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['b'], place: { outcome: 'kept_edited', previousId: 'a' } });
    expect(find('a')?.metadata?.revision).toBe('by-hand');
    expect(items()).toHaveLength(3);
  });

  it('adds the result again after it was deleted', async () => {
    const { runOnce, history, items } = open();
    await runOnce(made('a'));
    act(() => history().setState(state => ({ ...state, images: state.images.filter(({ id }) => id !== 'a') })));
    expect(await runOnce(made('b'))).toEqual({ status: 'placed', itemIds: ['b'], place: { outcome: 'added' } });
    expect(items().map(({ id }) => id)).toEqual(['photo', 'b']);
  });

  it('keeps the URLs of a replaced video, and stops it from playing', async () => {
    const { runOnce, find, history } = open([clip], TRIM);
    const first = madeVideo('a');
    await runOnce(first, 'trim');
    const pause = vi.spyOn(first.element as HTMLVideoElement, 'pause');
    await runOnce(madeVideo('b'), 'trim');
    expect(pause).toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
    act(() => history().undo());
    expect(find('a')?.element).toBe(first.element);
    expect(revoke).not.toHaveBeenCalled();
  });

  const interruptions: [string, (workspace: ReturnType<typeof open>) => void][] = [
    ['the node is deleted', ({ current }) => act(() => { current().nodeViewProps.edits.remove(['trim']); })],
    ['another project is opened', ({ history }) => act(() => history().resetHistory({ images: [clip], paths: [], notes: [], nodeGraph: TRIM }))],
    ['its input is replaced', ({ changeItem }) => changeItem('clip', { file: new File(['other'], 'other.mp4', { type: 'video/mp4' }) })],
    ['its input is deleted', ({ history }) => act(() => history().setState(state => ({ ...state, images: [] })))],
    ['it is cancelled', ({ current }) => act(() => { current().nodeViewProps.cancelRun('trim'); })],
  ];

  it.each(interruptions)('drops the result and releases its URL when %s during the run', async (_name, interrupt) => {
    const workspace = open([clip], TRIM);
    const finished = workspace.start('trim');
    interrupt(workspace);
    const before = workspace.history().getCanvasDocument().state;
    expect(revoke).not.toHaveBeenCalled();
    workspace.runs[0].finish(madeVideo('late'));
    expect(await finished()).toEqual({ status: 'cancelled' });
    expect(workspace.history().getCanvasDocument().state).toBe(before);
    expect(revoke.mock.calls).toEqual([['blob:late']]);
    expect(workspace.statusOf('trim')).toBeUndefined();
    expect(workspace.handlers.showMessage).not.toHaveBeenCalled();
  });

  it('places the result when its input is only moved or turned during the run, and is up to date', async () => {
    const { start, runs, changeItem, current } = open();
    const finished = start();
    changeItem('photo', { x: 700, rotation: 1 });
    runs[0].finish(made('a'));
    expect(await finished()).toEqual({ status: 'placed', itemIds: ['a'], place: { outcome: 'added' } });
    expect(current().graph.nodes.find(({ id }) => id === 'crop')?.data.isStale).toBeFalsy();
  });

  it('tells the tool to stop on cancel, and calls that no failure', async () => {
    const { start, runs, current, statusOf } = open();
    const finished = start();
    act(() => { current().nodeViewProps.cancelRun('crop'); });
    expect(runs[0].signal.aborted).toBe(true);
    runs[0].fail(new DOMException('Stopped', 'AbortError'));
    expect(await finished()).toEqual({ status: 'cancelled' });
    expect(statusOf()).toBeUndefined();
  });

  it.each<[string, Error, UiMessage]>([
    ['its own message', new ToolRunError({ key: 'nodes.tool.noAudio' }), { key: 'nodes.tool.noAudio' }],
    ['a general message', new Error('decoder 0x80'), { key: 'nodes.tool.failed' }],
  ])('shows %s when the tool fails, and keeps the last result', async (_name, error, message) => {
    const { runOnce, start, runs, statusOf, find } = open();
    await runOnce(made('a'));
    clock += 10_000;
    const finished = start();
    runs[1].fail(error);
    expect(await finished()).toEqual({ status: 'failed', message, itemIds: [] });
    expect(statusOf()).toEqual({ status: 'failed', message });
    expect(find('a')?.metadata?.revision).toBe('rev-a');
  });

  it('runs once for a double click, also when the first run ends at once', async () => {
    const { start, runs } = open();
    const first = start();
    expect(await start()()).toEqual({ status: 'already_running' });
    runs[0].finish(made('a'));
    await first();
    expect(await start()()).toEqual({ status: 'already_running' });
    expect(runs).toHaveLength(1);
  });

  it('runs again at once when a setting changed after a quick run', async () => {
    const { start, runs, current, find } = open();
    const first = start();
    runs[0].finish(made('a'));
    await first();
    act(() => current().nodeViewProps.edits.updateTool('crop', settings => (settings.tool === 'crop' ? { ...settings, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } } : settings)));
    const second = start();
    expect(runs).toHaveLength(2);
    runs[1].finish(made('b'));
    expect(await second()).toMatchObject({ status: 'placed' });
    expect(find('a')?.metadata?.revision).toBe('rev-b');
  });

  it('leaves nothing in the journal of paid runs', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const { start, runs } = open();
    const before = JSON.stringify(window.localStorage);
    write.mockClear();
    const finished = start();
    expect(write).not.toHaveBeenCalled();
    expect(JSON.stringify(window.localStorage)).toBe(before);
    runs[0].finish(made('a'));
    await finished();
    expect(write).not.toHaveBeenCalled();
  });

  it('goes out of date with its settings; one settings change is one undo step and no change is none', async () => {
    const { runOnce, current, history, graph } = open();
    await runOnce(made('a'));
    const isStale = () => Boolean(current().graph.nodes.find(({ id }) => id === 'crop')?.data.isStale);
    const { edits } = current().nodeViewProps;
    const before = graph();
    act(() => edits.updateTool('crop', settings => settings));
    expect(graph()).toBe(before);
    expect(isStale()).toBe(false);
    act(() => edits.updateTool('crop', settings => (settings.tool === 'crop' ? { ...settings, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } } : settings)));
    expect(graph().nodes[0]).toMatchObject({ settings: { rect: { width: 0.5 } } });
    expect(isStale()).toBe(true);
    act(() => history().undo());
    expect(graph()).toEqual(before);
    expect(isStale()).toBe(false);
  });
});
