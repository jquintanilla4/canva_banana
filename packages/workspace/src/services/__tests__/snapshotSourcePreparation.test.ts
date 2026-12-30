import { describe, expect, it, vi } from 'vitest';
import type { SnapshotByteSource } from '../snapshotService';
import { prepareSnapshotSource } from '../snapshotSourcePreparation';

const setup = (retain: () => Promise<void> = async () => {}) => {
  const calls: string[] = [];
  const source = {
    retain: vi.fn(async () => { calls.push('retain'); await retain(); }),
    close: vi.fn(async () => { calls.push('close'); }),
  };
  return { calls, source: source as unknown as SnapshotByteSource };
};

describe('prepareSnapshotSource', () => {
  it('keeps the file open before the slow safety copy starts', async () => {
    const { calls, source } = setup();
    await prepareSnapshotSource(source, async () => { calls.push('copy'); });
    expect(calls).toEqual(['retain', 'copy']);
  });

  it('closes the file once when the copy fails', async () => {
    const { calls, source } = setup();
    const failed = new Error('Disk full');
    await expect(prepareSnapshotSource(source, async () => { throw failed; })).rejects.toBe(failed);
    expect(calls).toEqual(['retain', 'close']);
  });

  it('makes no copy when the file can no longer be kept open', async () => {
    const copy = vi.fn(async () => {});
    const { calls, source } = setup(async () => { throw new Error('gone'); });
    await expect(prepareSnapshotSource(source, copy)).rejects.toThrow('gone');
    expect(copy).not.toHaveBeenCalled();
    expect(calls).toEqual(['retain', 'close']);
  });
});
