import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item } from '../../services/nodeGraph/__tests__/fixtures';
import { NODE_GRAPH_AUTOSAVE_DELAY_MS, useCanvasAutosave } from '../useCanvasAutosave';
import { useCanvasHistory, type AppState } from '../useCanvasHistory';

const drafted = (id: string) => graphOf({ nodes: [generateNode(id)] });

const setup = () => {
  const save = vi.fn();
  const rendered = renderHook(({ generationTick }: { generationTick: number }) => {
    const history = useCanvasHistory();
    useCanvasAutosave({
      autosaveSnapshot: () => save(history.nodeGraph),
      generationTick,
      images: history.images,
      nodeGraph: history.nodeGraph,
      documentVersion: history.getCanvasDocument().version,
    });
    return history;
  }, { initialProps: { generationTick: 0 } });
  const edit = (nodeGraph: AppState['nodeGraph']) => act(() => rendered.result.current.setState(state => ({ ...state, nodeGraph })));
  const wait = (ms = NODE_GRAPH_AUTOSAVE_DELAY_MS) => act(() => { vi.advanceTimersByTime(ms); });
  return { ...rendered, save, edit, wait };
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useCanvasAutosave', () => {
  it('saves once after a burst of graph-only edits, with the newest graph', () => {
    const { save, edit, wait } = setup();
    wait();
    expect(save).not.toHaveBeenCalled();
    edit(drafted('one'));
    wait(NODE_GRAPH_AUTOSAVE_DELAY_MS - 1);
    edit(drafted('two'));
    wait(NODE_GRAPH_AUTOSAVE_DELAY_MS - 1);
    expect(save).not.toHaveBeenCalled();
    wait(1);
    expect(save.mock.calls).toEqual([[drafted('two')]]);
  });

  it('does not save for an identical graph or another slice', () => {
    const { result, save, edit, wait } = setup();
    edit(drafted('one'));
    wait();
    save.mockClear();
    edit(structuredClone(result.current.nodeGraph));
    act(() => result.current.setState(state => ({ ...state, notes: [{ id: 'note', text: 'Hi' }] })));
    wait();
    expect(save).not.toHaveBeenCalled();
  });

  it('saves after undo of a graph edit', () => {
    const { result, save, edit, wait } = setup();
    edit(drafted('one'));
    wait();
    act(() => result.current.undo());
    wait();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('does not save when undo removes a result, and saves again after the next graph edit', () => {
    const { result, save, edit, wait } = setup();
    act(() => result.current.setState(state => ({ ...state, images: [item('paid')], nodeGraph: drafted('run') })));
    wait();
    save.mockClear();
    act(() => result.current.undo());
    expect(result.current.images).toEqual([]);
    wait();
    expect(save).not.toHaveBeenCalled();
    edit(drafted('next'));
    wait();
    expect(save.mock.calls).toEqual([[drafted('next')]]);
  });

  it('drops a waiting save when undo removes a result without changing the graph', () => {
    const { result, save, edit, wait } = setup();
    edit(drafted('one'));
    act(() => result.current.setState(state => ({ ...state, images: [item('paid')] })));
    wait();
    save.mockClear();
    edit(drafted('two'));
    act(() => result.current.setState(state => ({ ...state, images: [] })));
    wait();
    expect(save).not.toHaveBeenCalled();
  });

  it('never saves an opened document because of its graph or an edit to the previous one', () => {
    const { result, save, edit, wait } = setup();
    edit(drafted('one'));
    act(() => result.current.resetHistory({ ...result.current.getCanvasDocument().state, nodeGraph: drafted('opened') }));
    wait();
    expect(save).not.toHaveBeenCalled();
    edit(drafted('edited'));
    wait();
    expect(save.mock.calls).toEqual([[drafted('edited')]]);
  });

  it('still saves at once when a generation finishes', () => {
    const { save, rerender } = setup();
    rerender({ generationTick: 1 });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('saves a finished node run once, and the next graph edit as usual', () => {
    const { save, edit, rerender, wait } = setup();
    edit(drafted('run'));
    rerender({ generationTick: 1 });
    wait();
    expect(save.mock.calls).toEqual([[drafted('run')]]);
    edit(drafted('next'));
    wait();
    expect(save.mock.calls).toEqual([[drafted('run')], [drafted('next')]]);
  });

  it('still saves a graph edit made just after a result was saved', () => {
    const { save, edit, rerender, wait } = setup();
    rerender({ generationTick: 1 });
    edit(drafted('after'));
    wait();
    expect(save.mock.calls.at(-1)).toEqual([drafted('after')]);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
