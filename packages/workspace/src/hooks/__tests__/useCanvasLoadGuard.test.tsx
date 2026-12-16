import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCanvasContent, type CanvasContent } from '../useCanvasContent';
import { useCanvasLoadGuard } from '../useCanvasLoadGuard';
import type { SafetyBackupOutcome } from '../useSnapshotIO';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

type Save = (keepIds?: readonly string[]) => Promise<SafetyBackupOutcome>;

const emptyContent: CanvasContent = { images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH, prompt: '' };
const always = () => true;

const setup = (save: Save, areNodesRunning: () => boolean = () => false) => {
  const setToastMessage = vi.fn();
  const rendered = renderHook(({ content, saveSafetyBackup }: { content: CanvasContent; saveSafetyBackup: Save }) => (
    useCanvasLoadGuard({ getCanvasContent: useCanvasContent(content), saveSafetyBackup, setToastMessage, areNodesRunning })
  ), { initialProps: { content: emptyContent, saveSafetyBackup: save } });
  return { setToastMessage, ...rendered };
};

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('useCanvasLoadGuard', () => {
  it.each([true, false])('asks before anything else while a node runs, and follows the answer %s', async answer => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(answer);
    const save = vi.fn(async () => 'saved' as const);
    const { result, setToastMessage } = setup(save, always);
    await expect(result.current(always)).resolves.toBe(answer);
    expect(confirm.mock.calls).toEqual([[expect.stringContaining('A node is still running')]]);
    expect(save).toHaveBeenCalledTimes(answer ? 1 : 0);
    expect(setToastMessage.mock.calls).toEqual(answer ? [] : [[{ key: 'snapshot.loadCancelled' }]]);
  });

  it('asks when a run starts while the safety copy is saved', async () => {
    let isRunning = false;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = setup(async () => { isRunning = true; return 'saved'; }, () => isRunning);
    await expect(result.current(always)).resolves.toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('saves a copy, spares the backup being loaded, and never asks when it works', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const save = vi.fn(async () => 'saved' as const);
    const { result } = setup(save);
    await expect(result.current(always, ['backup-1'])).resolves.toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(['backup-1']);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([true, false])('asks when the copy fails and returns the answer %s', async answer => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(answer);
    const { result, setToastMessage } = setup(async () => { throw new Error('Disk full'); });
    await expect(result.current(always)).resolves.toBe(answer);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Load anyway?'));
    expect(setToastMessage.mock.calls).toEqual(answer ? [] : [[{ key: 'snapshot.loadCancelled' }]]);
  });

  it.each([
    ['a note that is still being typed', { notes: [{ id: 'note' }] as unknown as CanvasContent['notes'] }],
    ['the prompt', { prompt: 'a new prompt' }],
  ])('copies again with the newest canvas when the user changes %s during the copy', async (_label, change) => {
    const newest = vi.fn(async () => 'saved' as const);
    const rendered = setup(vi.fn(async () => {
      act(() => rendered.rerender({ content: { ...emptyContent, ...change }, saveSafetyBackup: newest }));
      return 'saved' as const;
    }));
    await expect(rendered.result.current(always)).resolves.toBe(true);
    expect(newest).toHaveBeenCalledTimes(1);
  });

  it('asks when the canvas changes during every copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const save: Save = vi.fn(async () => {
      act(() => rendered.rerender({ content: { ...emptyContent, notes: [] }, saveSafetyBackup: save }));
      return 'saved' as const;
    });
    const rendered = setup(save);
    await expect(rendered.result.current(always)).resolves.toBe(false);
    expect(save).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['fails', async () => { throw new Error('Closed'); }],
    ['finishes after a change', async () => 'saved' as const],
  ] as [string, Save][])('stays quiet when a newer load takes over and the copy %s', async (_label, finish) => {
    const confirm = vi.spyOn(window, 'confirm');
    let current = true;
    const save: Save = vi.fn(async () => {
      current = false;
      act(() => rendered.rerender({ content: { ...emptyContent, notes: [] }, saveSafetyBackup: save }));
      return finish();
    });
    const rendered = setup(save);
    await expect(rendered.result.current(() => current)).resolves.toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    expect(rendered.setToastMessage).not.toHaveBeenCalled();
  });

  it('shows progress only when the copy is slow, then clears it', async () => {
    vi.useFakeTimers();
    let finish!: (outcome: SafetyBackupOutcome) => void;
    const { result, setToastMessage } = setup(() => new Promise(resolve => { finish = resolve; }));
    const guarded = result.current(always);
    vi.advanceTimersByTime(399);
    expect(setToastMessage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(setToastMessage).toHaveBeenLastCalledWith({ key: 'snapshot.savingSafetyCopy' });
    finish('saved');
    await expect(guarded).resolves.toBe(true);
    expect(setToastMessage).toHaveBeenLastCalledWith(null);
  });

  it('asks about closing, and reports the safety copy only when one was made', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onSafetyCopy = vi.fn();
    const running = setup(async () => 'saved', always);
    await expect(running.result.current(always, [], { intent: 'close', onSafetyCopy })).resolves.toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('If you close the snapshot now'));
    expect(running.setToastMessage).toHaveBeenCalledWith({ key: 'snapshot.closeCancelled' });
    expect(onSafetyCopy).not.toHaveBeenCalled();

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    confirm.mockReturnValue(true);
    const failing = setup(async () => { throw new Error('Disk full'); });
    await expect(failing.result.current(always, [], { intent: 'close', onSafetyCopy })).resolves.toBe(true);
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Close anyway?'));
    expect(onSafetyCopy).not.toHaveBeenCalled();

    const working = setup(async () => 'saved');
    await expect(working.result.current(always, [], { intent: 'close', onSafetyCopy })).resolves.toBe(true);
    expect(onSafetyCopy).toHaveBeenCalledExactlyOnceWith('saved');
  });
});
