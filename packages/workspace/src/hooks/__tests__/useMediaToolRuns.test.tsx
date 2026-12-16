import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { graphOf, item, toolNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { CanvasImage } from '../../types';
import type { AppState } from '../useCanvasHistory';
import { useMediaToolRuns, type MediaToolOutcome } from '../useMediaToolRuns';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../services/mediaToolOperations')>('../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));

const CLIP = item('clip', { mediaType: 'video' });
const START: AppState = {
  images: [CLIP], paths: [], notes: [],
  nodeGraph: graphOf({ nodes: [toolNode('trim', 'trim')], edges: [wire('w', { nodeId: 'media:clip' }, 'trim', 'media')] }),
};
const madeVideo = (id: string): CanvasImage => ({
  ...item(id, { mediaType: 'video', metadata: { source: 'derived', revision: `rev-${id}` } }),
  element: Object.assign(document.createElement('video'), { __videoObjectUrl: `blob:${id}` }),
});

const open = () => {
  let shown = { version: 1, state: START };
  let pending: ((state: AppState) => AppState) | undefined;
  const setState = vi.fn((updater: (state: AppState) => AppState) => {
    updater(shown.state);
    pending = updater;
  });
  const showMessage = vi.fn();
  const { result } = renderHook(() => useMediaToolRuns({ getCanvasDocument: () => ({ ...shown, images: shown.state.images }), setState, showMessage }));
  const controller = new AbortController();
  const outcomes: MediaToolOutcome[] = [];
  mocks.runMediaTool.mockResolvedValue(madeVideo('a'));
  const run = () => void result.current({
    nodeId: 'trim', version: 1, runId: 'r', signature: 's', toolRun: { settings: { tool: 'trim', start: 0, end: null }, sourceId: 'clip' },
  }, controller.signal).then(outcome => { outcomes.push(outcome); });
  return {
    run, outcomes, setState, showMessage, stop: () => controller.abort(),
    render: () => { if (pending) { shown = { ...shown, state: pending(shown.state) }; } },
    openOther: () => { shown = { version: 2, state: START }; },
    removeSource: () => { shown = { ...shown, state: { ...shown.state, images: [] } }; },
    shownIds: () => shown.state.images.map(({ id }) => id),
  };
};

let revoke = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL { static revokeObjectURL = revoke; });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('returns only after the result is visible in the committed document, however often the update is replayed', async () => {
  const { run, outcomes, setState, render, shownIds } = open();
  run();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(setState).toHaveBeenCalledTimes(1);
  expect(outcomes).toEqual([]);
  render();
  expect(shownIds()).toEqual(['clip', 'a']);
  await vi.advanceTimersByTimeAsync(20);
  expect(outcomes).toEqual([{ status: 'placed', itemIds: ['a'], place: { outcome: 'added' } }]);
  expect(revoke).not.toHaveBeenCalled();
});

it('releases a result whose project closes before it becomes visible', async () => {
  const { run, outcomes, openOther } = open();
  run();
  await vi.advanceTimersByTimeAsync(100);
  openOther();
  await vi.advanceTimersByTimeAsync(20);
  expect(outcomes).toEqual([{ status: 'cancelled' }]);
  expect(revoke.mock.calls).toEqual([['blob:a']]);
});

it('releases a result that was committed just before another project opened, and reports nothing placed', async () => {
  const { run, outcomes, render, openOther, shownIds, setState, showMessage } = open();
  run();
  await vi.advanceTimersByTimeAsync(0);
  expect(setState).toHaveBeenCalledTimes(1);
  render();
  expect(shownIds()).toEqual(['clip', 'a']);
  openOther();
  await vi.advanceTimersByTimeAsync(20);
  expect(outcomes).toEqual([{ status: 'cancelled' }]);
  expect(revoke.mock.calls).toEqual([['blob:a']]);
  expect(shownIds()).toEqual(['clip']);
  expect(setState).toHaveBeenCalledTimes(1);
  expect(showMessage).not.toHaveBeenCalled();
});

it('releases a result whose input left the canvas while the update was waiting', async () => {
  const { run, outcomes, render, removeSource, shownIds } = open();
  run();
  await vi.advanceTimersByTimeAsync(0);
  removeSource();
  render();
  await vi.advanceTimersByTimeAsync(20);
  expect(outcomes).toEqual([{ status: 'cancelled' }]);
  expect(revoke.mock.calls).toEqual([['blob:a']]);
  expect(shownIds()).toEqual([]);
});

it('counts a stop that comes after the placement as placed', async () => {
  const { run, outcomes, stop, render } = open();
  run();
  await vi.advanceTimersByTimeAsync(20);
  stop();
  render();
  await vi.advanceTimersByTimeAsync(20);
  expect(outcomes).toEqual([{ status: 'placed', itemIds: ['a'], place: { outcome: 'added' } }]);
  expect(revoke).not.toHaveBeenCalled();
});

it('gives up with a message when the canvas never shows the result, and leaves its URL to the canvas', async () => {
  const { run, outcomes } = open();
  run();
  await vi.advanceTimersByTimeAsync(5_100);
  expect(outcomes).toEqual([{ status: 'failed', message: { key: 'nodes.run.notPlaced' } }]);
  expect(revoke).not.toHaveBeenCalled();
});
