import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SafetyBackupOutcome, SnapshotCloseOptions, SnapshotCloseOutcome } from '../useSnapshotIO';
import { useCloseSnapshot } from '../useCloseSnapshot';

const setup = (outcome: SnapshotCloseOutcome, safetyCopy: SafetyBackupOutcome = 'saved') => {
  const closeSnapshot = vi.fn(async (options?: SnapshotCloseOptions) => {
    await options?.beforeActivate?.(() => true);
    return outcome;
  });
  const protectCanvas = vi.fn(async (_isCurrent: () => boolean, _keepIds?: readonly string[], options?: { onSafetyCopy?: (copied: SafetyBackupOutcome) => void }) => {
    options?.onSafetyCopy?.(safetyCopy);
    return true;
  });
  const args = { isBlocked: false, closeSnapshot, protectCanvas, closeFileMenu: vi.fn(), flushEditors: vi.fn(), endEditSessions: vi.fn(), showToast: vi.fn() };
  return { args, ...renderHook(() => useCloseSnapshot(args)) };
};

describe('useCloseSnapshot', () => {
  it.each([
    ['saved', 'snapshot.closedWithCopy'],
    ['skipped_unchanged', 'snapshot.closed'],
  ] as const)('ends open edits and says where the canvas went when the copy was %s', async (safetyCopy, key) => {
    const { args, result } = setup({ status: 'closed', fileName: 'scene.bcsnap' }, safetyCopy);
    await act(() => result.current.handleCloseSnapshot());
    expect(args.flushEditors).toHaveBeenCalledBefore(args.closeSnapshot);
    expect(args.protectCanvas).toHaveBeenCalledWith(expect.any(Function), [], expect.objectContaining({ intent: 'close' }));
    expect(args.endEditSessions).toHaveBeenCalledOnce();
    expect(args.showToast.mock.calls.map(([message]) => message)).toEqual([{ key }]);
  });

  it.each([
    ['nothing_open', [[{ key: 'snapshot.nothingOpen' }]]],
    ['exporting', [[{ key: 'snapshot.closeWhileExporting' }]]],
    ['cancelled', []],
    ['superseded', []],
  ] as const)('keeps open edits when the outcome is %s', async (status, toasts) => {
    const { args, result } = setup({ status });
    await act(() => result.current.handleCloseSnapshot());
    expect(args.endEditSessions).not.toHaveBeenCalled();
    expect(args.showToast.mock.calls.map(([message]) => [message])).toEqual(toasts);
  });

  it('keeps the result on screen while a held key repeats after closing', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const { args, result } = setup({ status: 'closed', fileName: null });
    await act(() => result.current.handleCloseSnapshot());
    args.closeSnapshot.mockResolvedValue({ status: 'nothing_open' });
    for (const time of [500, 1400, 2300]) {
      now.mockReturnValue(time);
      await act(() => result.current.handleCloseSnapshot());
    }
    expect(args.showToast).toHaveBeenCalledOnce();
    now.mockReturnValue(4000);
    await act(() => result.current.handleCloseSnapshot());
    expect(args.showToast).toHaveBeenLastCalledWith({ key: 'snapshot.nothingOpen' }, undefined);
    now.mockRestore();
  });

  it('does nothing behind an open window', async () => {
    const { args, result } = setup({ status: 'closed', fileName: null });
    args.isBlocked = true;
    await act(() => result.current.handleCloseSnapshot());
    expect(args.closeSnapshot).not.toHaveBeenCalled();
  });

  it('closes once when calls overlap, and works again later', async () => {
    const { args, result } = setup({ status: 'closed', fileName: null });
    await act(async () => { await Promise.all([result.current.handleCloseSnapshot(), result.current.handleCloseSnapshot()]); });
    expect(args.closeSnapshot).toHaveBeenCalledOnce();
    await act(() => result.current.handleCloseSnapshot());
    expect(args.closeSnapshot).toHaveBeenCalledTimes(2);
  });
});
