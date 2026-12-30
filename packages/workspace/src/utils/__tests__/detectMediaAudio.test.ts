import { describe, expect, it, vi } from 'vitest';
import { detectMediaAudio, MAX_AUDIO_PROBE_BYTES } from '../detectMediaAudio';

const clip = (size = 4) => new File([new Uint8Array(size)], 'clip.mp4', { type: 'video/mp4' });

describe('detectMediaAudio', () => {
  it('reports sound when the file decodes to audio samples', async () => {
    expect(await detectMediaAudio(clip(), async () => ({ numberOfChannels: 2, length: 48_000 }))).toBe(true);
    expect(await detectMediaAudio(clip(), async () => ({ numberOfChannels: 1, length: 0 }))).toBe(false);
  });

  it('treats a decode failure as no sound', async () => {
    expect(await detectMediaAudio(clip(), async () => { throw new Error('no audio track'); })).toBe(false);
  });

  it('skips empty and very large files without decoding', async () => {
    const decode = vi.fn(async () => ({ numberOfChannels: 2, length: 1 }));
    expect(await detectMediaAudio(clip(0), decode)).toBe(false);
    const huge = clip();
    Object.defineProperty(huge, 'size', { value: MAX_AUDIO_PROBE_BYTES + 1 });
    expect(await detectMediaAudio(huge, decode)).toBe(false);
    expect(decode).not.toHaveBeenCalled();
  });

  it('checks the size before reading a lazy snapshot file', async () => {
    const lazy = { size: MAX_AUDIO_PROBE_BYTES + 1, name: 'huge.mp4', type: 'video/mp4', arrayBuffer: vi.fn() } as unknown as File;
    expect(await detectMediaAudio(lazy, vi.fn())).toBe(false);
    expect(lazy.arrayBuffer).not.toHaveBeenCalled();
  });
});
