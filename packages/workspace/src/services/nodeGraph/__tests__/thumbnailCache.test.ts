import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createThumbnailCache, type DrawThumbnail, type ThumbnailSource } from '../thumbnailCache';

const picture = (name: string, ready = true): ThumbnailSource => {
  const element = document.createElement('img');
  Object.defineProperties(element, {
    complete: { value: ready, configurable: true }, naturalWidth: { value: ready ? 100 : 0, configurable: true }, naturalHeight: { value: 80 },
  });
  return { element, file: new File([], name) };
};

const settle = () => new Promise(resolve => { setTimeout(resolve, 0); });
const runNow = (job: () => void) => job();

describe('thumbnail cache', () => {
  let urlCount = 0;
  const revoke = vi.fn();
  beforeEach(() => {
    urlCount = 0;
    revoke.mockReset();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => { urlCount += 1; return `blob:${urlCount}`; }, revokeObjectURL: revoke }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('draws a picture once and tells everyone watching', async () => {
    const draw = vi.fn<DrawThumbnail>(async () => new Blob());
    const cache = createThumbnailCache({ draw, schedule: runNow });
    const source = picture('a');
    const listeners = [vi.fn(), vi.fn()];
    listeners.forEach(listener => cache.watch(source, listener));
    expect(cache.read(source)).toBeUndefined();
    await settle();
    expect(draw).toHaveBeenCalledOnce();
    expect(cache.read(source)).toBe('blob:1');
    listeners.forEach(listener => expect(listener).toHaveBeenCalledOnce());
  });

  it('draws at most two at a time and skips pictures nobody needs any more', async () => {
    const finish: ((blob: Blob | null) => void)[] = [];
    const draw = vi.fn<DrawThumbnail>(() => new Promise(resolve => { finish.push(resolve); }));
    const cache = createThumbnailCache({ draw, schedule: runNow });
    const sources = ['a', 'b', 'c', 'd'].map(name => picture(name));
    const stops = sources.map(source => cache.watch(source, vi.fn()));
    expect(draw).toHaveBeenCalledTimes(2);
    stops[2]();
    finish[0](new Blob());
    await settle();
    expect(draw).toHaveBeenCalledTimes(3);
    expect(draw).toHaveBeenLastCalledWith(sources[3].element);
  });

  it('frees the oldest pictures over the limit, but never one on screen', async () => {
    const cache = createThumbnailCache({ limit: 1, draw: async () => new Blob(), schedule: runNow });
    const [first, second, third] = ['a', 'b', 'c'].map(name => picture(name));
    const stopFirst = cache.watch(first, vi.fn());
    cache.watch(second, vi.fn());
    await settle();
    expect(revoke).not.toHaveBeenCalled();
    stopFirst();
    expect(revoke).toHaveBeenCalledWith('blob:1');
    expect(cache.read(first)).toBeUndefined();
    expect(cache.read(second)).toBe('blob:2');
    cache.watch(third, vi.fn());
    cache.watch(first, vi.fn());
    await settle();
    expect(cache.read(first)).toBeDefined();
  });

  it('frees every picture when the node view closes, and draws again when it opens', async () => {
    const draw = vi.fn<DrawThumbnail>(async () => new Blob());
    const cache = createThumbnailCache({ draw, schedule: runNow });
    const [first, second] = ['a', 'b'].map(name => picture(name));
    cache.watch(first, vi.fn())();
    const stopFirst = cache.watch(first, vi.fn());
    const stopSecond = cache.watch(second, vi.fn());
    await settle();
    stopFirst();
    expect(revoke).not.toHaveBeenCalled();
    cache.release();
    expect(revoke.mock.calls).toEqual([['blob:1']]);
    stopSecond();
    expect(revoke.mock.calls).toEqual([['blob:1'], ['blob:2']]);
    expect([cache.read(first), cache.read(second)]).toEqual([undefined, undefined]);
    cache.watch(first, vi.fn());
    await settle();
    expect(cache.read(first)).toBe('blob:3');
  });

  it('tries a failed picture again the next time a node shows it', async () => {
    const draw = vi.fn<DrawThumbnail>(async () => null);
    const cache = createThumbnailCache({ draw, schedule: runNow });
    const source = picture('a');
    const stop = cache.watch(source, vi.fn());
    await settle();
    expect(cache.read(source)).toBeUndefined();
    stop();
    draw.mockResolvedValue(new Blob());
    cache.watch(source, vi.fn());
    await settle();
    expect(cache.read(source)).toBe('blob:1');
  });

  it('waits for a picture that is still loading', async () => {
    const draw = vi.fn<DrawThumbnail>(async () => new Blob());
    const cache = createThumbnailCache({ draw, schedule: runNow });
    const source = picture('slow', false);
    cache.watch(source, vi.fn());
    expect(draw).not.toHaveBeenCalled();
    source.element.dispatchEvent(new Event('load'));
    await settle();
    expect(draw).toHaveBeenCalledOnce();
  });
});
