import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIN_SAVING_MS, SAVED_MS } from '../useSaveProgress';
import { useSaveSnapshot } from '../useSaveSnapshot';
import type { SnapshotExportOutcome, SnapshotSaveNowOutcome } from '../useSnapshotIO';

const SAVED: SnapshotSaveNowOutcome = { status: 'saved', savedTo: 'file_and_backups' };

const setup = ({ hasFile = true, importing = false } = {}) => {
  const args = {
    saveSnapshotNow: vi.fn(async (): Promise<SnapshotSaveNowOutcome> => SAVED),
    isBlocked: false,
    documentVersion: 0,
    getPendingExport: vi.fn((): Promise<SnapshotExportOutcome> | null => null),
    exportSnapshot: vi.fn(async () => ({ status: 'cancelled' as const })),
    hasSnapshotFileTarget: () => hasFile,
    isSnapshotImporting: () => importing,
    flushEditors: vi.fn(),
    closeFileMenu: vi.fn(),
  };
  return { args, ...renderHook(() => useSaveSnapshot(args)) };
};

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useSaveSnapshot', () => {
  it('saves pending edits to the open file and keeps the line up long enough to see', async () => {
    const { args, result } = setup();
    await act(async () => { await result.current.handleSaveSnapshot(); });
    expect(args.flushEditors).toHaveBeenCalledBefore(args.saveSnapshotNow);
    expect(args.exportSnapshot).not.toHaveBeenCalled();
    expect(result.current.saveProgress?.phase).toBe('saving');
    await advance(MIN_SAVING_MS);
    expect(result.current.saveProgress?.phase).toBe('saved');
    await advance(SAVED_MS);
    expect(result.current.saveProgress).toBeNull();
  });

  it('exports when there is no file to write to', async () => {
    const { args, result } = setup({ hasFile: false });
    await act(async () => { await result.current.handleSaveSnapshot(); });
    expect(args.exportSnapshot).toHaveBeenCalledOnce();
    expect(args.saveSnapshotNow).not.toHaveBeenCalled();
    expect(result.current.saveProgress).toBeNull();
  });

  it('does nothing while another file is opening', async () => {
    const { args, result } = setup({ importing: true });
    await act(async () => { await result.current.handleSaveSnapshot(); });
    expect(args.saveSnapshotNow).not.toHaveBeenCalled();
    expect(args.exportSnapshot).not.toHaveBeenCalled();
  });

  it.each(['failed', 'cancelled'] as const)('leaves the old file alone after a %s export', async status => {
    const { args, result } = setup();
    args.getPendingExport.mockReturnValue(Promise.resolve({ status }));
    await act(async () => { await result.current.handleSaveSnapshot(); });
    expect(args.saveSnapshotNow).not.toHaveBeenCalled();
    expect(args.exportSnapshot).not.toHaveBeenCalled();
  });

  it('removes the line without showing success when the save fails', async () => {
    const { args, result } = setup();
    args.saveSnapshotNow.mockResolvedValue({ status: 'failed' });
    await act(async () => { await result.current.handleSaveSnapshot(); });
    expect(result.current.saveProgress).toBeNull();
  });

  it('shows success only after the newest of two overlapping saves is done', async () => {
    const { args, result } = setup();
    let finishSecond = (_outcome: SnapshotSaveNowOutcome) => {};
    await act(async () => { await result.current.handleSaveSnapshot(); });
    args.saveSnapshotNow.mockReturnValueOnce(new Promise(resolve => { finishSecond = resolve; }));
    act(() => { void result.current.handleSaveSnapshot(); });
    await advance(MIN_SAVING_MS * 5);
    expect(result.current.saveProgress?.phase).toBe('saving');
    await act(async () => { finishSecond(SAVED); });
    expect(result.current.saveProgress?.phase).toBe('saved');
  });
});
