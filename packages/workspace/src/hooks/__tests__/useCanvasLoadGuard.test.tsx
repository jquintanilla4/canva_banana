import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../useCanvasHistory';
import { useCanvasLoadGuard } from '../useCanvasLoadGuard';

const stateOf = (): AppState => ({ images: [], paths: [], notes: [], videoPromptAreas: [], videoPromptBars: [] });

const setup = (save: (keepIds?: readonly string[]) => Promise<'saved' | 'skipped_empty'>) => {
  const canvas = { state: stateOf() };
  const setToastMessage = vi.fn();
  const rendered = renderHook(({ saveSafetyBackup }) => useCanvasLoadGuard({ getCanvasDocument: () => canvas, saveSafetyBackup, setToastMessage }), { initialProps: { saveSafetyBackup: save } });
  return { canvas, setToastMessage, ...rendered };
};

afterEach(() => { vi.restoreAllMocks(); });

describe('useCanvasLoadGuard', () => {
  it('saves a copy, spares the backup being loaded, and never asks when it works', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const save = vi.fn(async () => 'saved' as const);
    const { result } = setup(save);
    await expect(result.current(['backup-1'])).resolves.toBe(true);
    expect(save).toHaveBeenCalledWith(['backup-1']);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([true, false])('asks when the copy fails and returns the answer %s', async answer => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(answer);
    const { result } = setup(async () => { throw new Error('Disk full'); });
    await expect(result.current()).resolves.toBe(answer);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Load anyway?'));
  });

  it('copies again when the canvas changes during the copy, using the newest canvas', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const newest = vi.fn(async () => 'saved' as const);
    const { result, canvas, rerender } = setup(vi.fn(async () => {
      canvas.state = stateOf();
      act(() => rerender({ saveSafetyBackup: newest }));
      return 'saved' as const;
    }));
    await expect(result.current()).resolves.toBe(true);
    expect(newest).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('uses the canvas as it is when a long-open picker finally returns', async () => {
    const stale = vi.fn(async () => 'saved' as const);
    const current = vi.fn(async () => 'saved' as const);
    const { result, canvas, rerender } = setup(stale);
    const guardFromClick = result.current;
    canvas.state = stateOf();
    rerender({ saveSafetyBackup: current });
    await expect(guardFromClick()).resolves.toBe(true);
    expect(stale).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledTimes(1);
  });
});
