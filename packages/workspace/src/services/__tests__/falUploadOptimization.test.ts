import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { formatMessage, type MessageKey } from '../../../../localization/index.mjs';
import { localizeModelStatus } from '../../localization/modelUiCopy';
import { applyFalPhaseUpdateToJob } from '../falQueueUtils';
import { registerImageElementSourceFile } from '../imageSourceRegistry';
import { beginWorkspaceSession } from '../workspaceSession';
import { inspectJpegExifOrientation, readJpegExifOrientation } from '../fal/imageSourceFile';
import { collectReferenceUploadUrls, mapUploadsWithConcurrency, uploadBlobToFal, uploadImageElementToFal } from '../fal/media';
import {
  getFalUploadCache,
  getImageElementCacheKey,
  resetFalUploadCacheForTests,
  seedFalUploadedUrl,
} from '../fal/uploadCache';
import {
  FalUploadScheduler,
  LARGE_UPLOAD_BYTES,
  getFalUploadScheduler,
  resetFalUploadSchedulerForTests,
} from '../fal/uploadScheduler';
import { uploadBlobWithFalTransfer } from '../fal/uploadTransfer';
import { putBlobWithXhr } from '../fal/uploadXhr';
import type { FalQueueJob } from '../../types';

vi.mock('@fal-ai/client', () => ({
  fal: { config: vi.fn(), subscribe: vi.fn(), storage: { upload: vi.fn() } },
}));

const createValidJpeg = (name = 'photo.jpg'): File => new File([
  new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]),
], name, { type: 'image/jpeg' });

const createValidPng = (name = 'photo.png'): File => new File([
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x44, 0x41, 0x54, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
  ]),
], name, { type: 'image/png' });

const createValidWebp = (name = 'photo.webp', animated = false): File => {
  const bytes = animated
    ? new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x1e, 0x00, 0x00, 0x00,
        0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58,
        0x0a, 0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00,
      ])
    : new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x12, 0x00, 0x00, 0x00,
        0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
        0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      ]);
  return new File([bytes], name, { type: 'image/webp' });
};

const createJpegWithExifOrientation = (orientation: number, extraApp2Bytes = 0): File => {
  const exifSegment = new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x49, 0x49,
    0x2a, 0x00,
    0x08, 0x00, 0x00, 0x00,
    0x01, 0x00,
    0x12, 0x01,
    0x03, 0x00,
    0x01, 0x00, 0x00, 0x00,
    orientation, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  const parts: BlobPart[] = [new Uint8Array([0xff, 0xd8])];
  if (extraApp2Bytes > 0) {
    let remaining = extraApp2Bytes;
    while (remaining > 0) {
      const payloadSize = Math.min(remaining, 60_000);
      const segment = new Uint8Array(4 + payloadSize);
      segment[0] = 0xff;
      segment[1] = 0xe2;
      const len = payloadSize + 2;
      segment[2] = (len >>> 8) & 0xff;
      segment[3] = len & 0xff;
      parts.push(segment);
      remaining -= payloadSize;
    }
  }
  parts.push(exifSegment, new Uint8Array([0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]));
  return new File(parts, `photo-${orientation}.jpg`, { type: 'image/jpeg' });
};

const createImageElement = (src = ''): HTMLImageElement => {
  const image = Object.assign(document.createElement('img'), { width: 640, height: 480 });
  if (src) image.src = src;
  return image;
};

const createMultipartBlob = (totalBytes: number, name = 'clip.mp4', type = 'video/mp4'): File => {
  const chunk = new Uint8Array(new ArrayBuffer(1024 * 1024));
  chunk.fill(42);
  const parts: BlobPart[] = [];
  let remaining = totalBytes;
  while (remaining > 0) {
    const next = Math.min(remaining, chunk.byteLength);
    parts.push(next === chunk.byteLength ? chunk : chunk.slice(0, next));
    remaining -= next;
  }
  return new File(parts, name, { type });
};

describe('Fal upload optimization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFalUploadCacheForTests();
    resetFalUploadSchedulerForTests();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type = 'image/png') => {
      callback(new Blob(['rasterized'], { type }));
    });
    vi.mocked(fal.storage.upload).mockImplementation(async blob => (
      blob instanceof File ? `https://v3b.fal.media/files/${blob.name}` : 'https://v3b.fal.media/files/canvas.png'
    ));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('original raster image passthrough', () => {
    it.each([
      ['image/jpeg', () => createValidJpeg('photo.jpeg')],
      ['image/png', () => createValidPng('photo.png')],
      ['image/webp', () => createValidWebp('photo.webp')],
    ])('uploads valid %s file directly without canvas PNG re-encoding', async (_mimeType, buildFile) => {
      const sourceFile = buildFile();
      const image = createImageElement();
      registerImageElementSourceFile(image, sourceFile);

      const url = await uploadImageElementToFal(image, { label: 'reference image 1' });

      expect(url).toBe(`https://v3b.fal.media/files/${sourceFile.name}`);
      expect(fal.storage.upload).toHaveBeenCalledTimes(1);
      expect(fal.storage.upload).toHaveBeenCalledWith(sourceFile);
      expect(HTMLCanvasElement.prototype.toBlob).not.toHaveBeenCalled();
    });

    it('detects EXIF orientation 6 even past a >64 KiB APP2 segment and rasterizes animated WebP', async () => {
      const upright = createJpegWithExifOrientation(1);
      expect(await readJpegExifOrientation(upright)).toBe(1);
      const uprightImg = createImageElement();
      registerImageElementSourceFile(uprightImg, upright);

      await uploadImageElementToFal(uprightImg);
      expect(fal.storage.upload).toHaveBeenLastCalledWith(upright);
      expect(HTMLCanvasElement.prototype.toBlob).not.toHaveBeenCalled();

      const extendedRotated = createJpegWithExifOrientation(6, 75_000);
      expect(await inspectJpegExifOrientation(extendedRotated)).toEqual({ kind: 'rotated', orientation: 6 });
      const rotatedImg = createImageElement();
      registerImageElementSourceFile(rotatedImg, extendedRotated);

      await uploadImageElementToFal(rotatedImg);
      expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.95);
      expect(vi.mocked(fal.storage.upload).mock.lastCall?.[0]?.type).toBe('image/jpeg');

      const animatedWebp = createValidWebp('anim.webp', true);
      const animImg = createImageElement();
      registerImageElementSourceFile(animImg, animatedWebp);
      await uploadImageElementToFal(animImg);
      expect(vi.mocked(fal.storage.upload).mock.lastCall?.[0]).not.toBe(animatedWebp);

      const postIdatExifPng = new File([
        new Uint8Array([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
          0x00, 0x00, 0x00, 0x00, 0x49, 0x44, 0x41, 0x54, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x00, 0x65, 0x58, 0x49, 0x66, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
        ]),
      ], 'post-idat-exif.png', { type: 'image/png' });
      const exifPngImg = createImageElement();
      registerImageElementSourceFile(exifPngImg, postIdatExifPng);
      await uploadImageElementToFal(exifPngImg);
      expect(vi.mocked(fal.storage.upload).mock.lastCall?.[0]).not.toBe(postIdatExifPng);

      const idatChunk = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x49, 0x44, 0x41, 0x54, 0x00, 0x00, 0x00, 0x00]);
      const multiIdatParts: BlobPart[] = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
      for (let i = 0; i < 250; i += 1) {
        multiIdatParts.push(idatChunk);
      }
      multiIdatParts.push(new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00]));
      const multiIdatPng = new File(multiIdatParts, 'multi-idat.png', { type: 'image/png' });
      const multiIdatImg = createImageElement();
      registerImageElementSourceFile(multiIdatImg, multiIdatPng);
      await uploadImageElementToFal(multiIdatImg);
      expect(fal.storage.upload).toHaveBeenLastCalledWith(multiIdatPng);
    });

    it.each(['image/svg+xml', 'image/gif'])('rasterizes %s originals via canvas', async mimeType => {
      const sourceFile = new File(['<svg/>'], 'graphic', { type: mimeType });
      const image = createImageElement();
      registerImageElementSourceFile(image, sourceFile);

      await uploadImageElementToFal(image);

      expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalled();
      expect(fal.storage.upload).not.toHaveBeenCalledWith(sourceFile);
    });

    it('falls back to bounded canvas encoding when original exceeds maxBytes', async () => {
      const oversized = createValidPng('huge.png');
      Object.defineProperty(oversized, 'size', { value: 35_000_000 });
      const boundedWebp = new Blob(['bounded'], { type: 'image/webp' });
      const largePng = new Blob(['png'], { type: 'image/png' });
      Object.defineProperty(largePng, 'size', { value: 35_000_000 });
      vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback, type) => (
        callback(type === 'image/webp' ? boundedWebp : largePng)
      ));
      const image = createImageElement();
      registerImageElementSourceFile(image, oversized);

      await uploadImageElementToFal(image, { maxBytes: 30_000_000 });

      expect(fal.storage.upload).toHaveBeenCalledWith(boundedWebp);
    });
  });

  describe('global adaptive upload scheduler', () => {
    it('serializes large uploads and prevents small uploads from starving them', async () => {
      const scheduler = new FalUploadScheduler();
      const events: string[] = [];

      const releaseLarge1 = await scheduler.acquire(LARGE_UPLOAD_BYTES);
      events.push('large-1-started');

      let smallWaited = false;
      const smallPromise = scheduler.acquire(100_000, { onWait: () => { smallWaited = true; } }).then(release => {
        events.push('small-started');
        return release;
      });
      const large2Promise = scheduler.acquire(LARGE_UPLOAD_BYTES + 1024).then(release => {
        events.push('large-2-started');
        return release;
      });

      await Promise.resolve();
      expect(smallWaited).toBe(true);
      expect(events).toEqual(['large-1-started']);

      releaseLarge1();
      const releaseSmall = await smallPromise;
      expect(events).toEqual(['large-1-started', 'small-started']);

      releaseSmall();
      const releaseLarge2 = await large2Promise;
      expect(events).toEqual(['large-1-started', 'small-started', 'large-2-started']);
      releaseLarge2();
    });

    it('throttles concurrency to 1 on slow throughput or transient failure and recovers after brisk uploads', () => {
      const scheduler = new FalUploadScheduler();
      expect(scheduler.getEffectiveConcurrency()).toBe(3);

      scheduler.recordSuccess(500 * 1024, 5000);
      expect(scheduler.getEffectiveConcurrency()).toBe(1);

      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      expect(scheduler.getEffectiveConcurrency()).toBe(2);

      scheduler.recordTransientFailure();
      expect(scheduler.getEffectiveConcurrency()).toBe(1);

      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      expect(scheduler.getEffectiveConcurrency()).toBe(2);

      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      scheduler.recordSuccess(5 * 1024 * 1024, 1000);
      expect(scheduler.getEffectiveConcurrency()).toBe(3);
    });

    it('releases the exclusive slot even when aborted during scheduler handoff', async () => {
      const scheduler = getFalUploadScheduler();
      const releaseFirst = await scheduler.acquire(LARGE_UPLOAD_BYTES);

      const largeFile = new File([new Uint8Array(16)], 'big.mp4', { type: 'video/mp4' });
      Object.defineProperty(largeFile, 'size', { value: LARGE_UPLOAD_BYTES });
      const controller = new AbortController();

      const pendingUpload = uploadBlobToFal(largeFile, { abortSignal: controller.signal, label: 'source video' });
      await Promise.resolve();
      releaseFirst();
      controller.abort();

      await expect(pendingUpload).rejects.toMatchObject({ name: 'AbortError' });

      const immediate = scheduler.tryAcquireSync(LARGE_UPLOAD_BYTES);
      expect(immediate).not.toBeNull();
      immediate?.();
    });
  });

  describe('session upload cache and deduplication', () => {
    it('does not collide on two 1 MiB files differing only in the middle', async () => {
      const bufA = new Uint8Array(new ArrayBuffer(1024 * 1024));
      const bufB = new Uint8Array(new ArrayBuffer(1024 * 1024));
      bufB[234_567] = 99;
      const fileA = new File([bufA], 'take.wav', { type: 'audio/wav', lastModified: 1000 });
      const fileB = new File([bufB], 'take.wav', { type: 'audio/wav', lastModified: 1000 });

      let uploadCount = 0;
      vi.mocked(fal.storage.upload).mockImplementation(async () => `https://v3b.fal.media/files/${++uploadCount}.wav`);

      const urlA = await uploadBlobToFal(fileA, { label: 'source audio' });
      const urlB = await uploadBlobToFal(fileB, { label: 'source audio' });

      expect(urlA).toBe('https://v3b.fal.media/files/1.wav');
      expect(urlB).toBe('https://v3b.fal.media/files/2.wav');
      expect(fal.storage.upload).toHaveBeenCalledTimes(2);
    });

    it('isolates original, EXIF-baked, and maxBytes-compressed representations in cache', async () => {
      let uploadCount = 0;
      vi.mocked(fal.storage.upload).mockImplementation(async () => `https://v3b.fal.media/files/${++uploadCount}`);

      const rotatedFile = createJpegWithExifOrientation(6);
      const rotatedImg = createImageElement();
      registerImageElementSourceFile(rotatedImg, rotatedFile);

      const rawUrl = await uploadBlobToFal(rotatedFile, { label: 'source image' });
      const normalUrl = await uploadImageElementToFal(rotatedImg, { label: 'source image' });
      expect(rawUrl).toBe('https://v3b.fal.media/files/1');
      expect(normalUrl).toBe('https://v3b.fal.media/files/2');

      const oversizedPng = createValidPng('oversize.png');
      Object.defineProperty(oversizedPng, 'size', { value: 35_000_000 });
      const boundedWebp = new Blob(['small-webp'], { type: 'image/webp' });
      const largePng = new Blob(['large-png'], { type: 'image/png' });
      Object.defineProperty(largePng, 'size', { value: 35_000_000 });
      vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((cb, type) => cb(type === 'image/webp' ? boundedWebp : largePng));

      const image = createImageElement();
      registerImageElementSourceFile(image, oversizedPng);

      let resolveUnrestricted!: (url: string) => void;
      vi.mocked(fal.storage.upload)
        .mockImplementationOnce(() => new Promise(resolve => { resolveUnrestricted = resolve; }))
        .mockResolvedValueOnce('https://v3b.fal.media/files/bounded.webp');

      const unrestrictedRun = uploadImageElementToFal(image);
      await vi.waitFor(() => expect(resolveUnrestricted).toBeTypeOf('function'));
      const cappedRun = uploadImageElementToFal(image, { maxBytes: 30_000_000 });

      resolveUnrestricted('https://v3b.fal.media/files/full-35mb.png');
      await expect(Promise.all([unrestrictedRun, cappedRun])).resolves.toEqual([
        'https://v3b.fal.media/files/full-35mb.png',
        'https://v3b.fal.media/files/bounded.webp',
      ]);
    });

    it('never retains base64 data URLs as strong cache keys', () => {
      const dataImg = createImageElement('data:image/png;base64,AAAA');
      expect(getImageElementCacheKey(dataImg)).toBeNull();
      const blobImg = createImageElement('blob:http://localhost/abc');
      expect(getImageElementCacheKey(blobImg)).toBe('img:blob:http://localhost/abc');
    });

    it('detaches cancelled in-flight uploads immediately so a fresh retry starts cleanly', async () => {
      vi.mocked(fal.storage.upload)
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockResolvedValueOnce('https://v3b.fal.media/files/fresh-retry.mp4');

      const file = new File(['clip'], 'retry.mp4', { type: 'video/mp4' });
      const firstController = new AbortController();
      const firstRun = uploadBlobToFal(file, { abortSignal: firstController.signal });
      await vi.waitFor(() => expect(fal.storage.upload).toHaveBeenCalledTimes(1));

      firstController.abort();
      await expect(firstRun).rejects.toMatchObject({ name: 'AbortError' });

      const secondRun = await uploadBlobToFal(file);
      expect(secondRun).toBe('https://v3b.fal.media/files/fresh-retry.mp4');
      expect(fal.storage.upload).toHaveBeenCalledTimes(2);
    });

    it('prevents stale completions from repopulating cache after scope clear', async () => {
      let resolveOld!: (url: string) => void;
      vi.mocked(fal.storage.upload).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));

      const file = new File(['clip'], 'stale.mp4', { type: 'video/mp4' });
      const pending = uploadBlobToFal(file);
      await vi.waitFor(() => expect(resolveOld).toBeTypeOf('function'));

      getFalUploadCache().clear();
      resolveOld('https://v3b.fal.media/files/old-scope.mp4');
      await pending;

      expect(getFalUploadCache().lookup([file], null)).toBeUndefined();

      const priorScope = getFalUploadCache().getScopeGeneration();
      getFalUploadCache().clear();
      seedFalUploadedUrl(file, 'https://v3b.fal.media/files/old-seed.mp4', {
        size: file.size,
        expectedScopeGeneration: priorScope,
      });
      expect(getFalUploadCache().lookup([file], null)).toBeUndefined();
    });

    it('deduplicates concurrent uploads of the same image across jobs and keeps upload alive if one waiter aborts', async () => {
      let resolveUpload!: (url: string) => void;
      vi.mocked(fal.storage.upload).mockImplementationOnce(() => new Promise(resolve => { resolveUpload = resolve; }));

      const sourceFile = createValidJpeg('shared.jpg');
      const image = createImageElement();
      registerImageElementSourceFile(image, sourceFile);

      const controllerA = new AbortController();
      const job1 = uploadImageElementToFal(image, { abortSignal: controllerA.signal, label: 'reference image 1' });
      const job2 = uploadImageElementToFal(image, { label: 'reference image 1' });

      await vi.waitFor(() => expect(fal.storage.upload).toHaveBeenCalledTimes(1));
      controllerA.abort();
      await expect(job1).rejects.toMatchObject({ name: 'AbortError' });

      resolveUpload('https://v3b.fal.media/files/shared.jpg');
      await expect(job2).resolves.toBe('https://v3b.fal.media/files/shared.jpg');

      const retryRun = await uploadImageElementToFal(image, { label: 'reference image 1' });
      expect(retryRun).toBe('https://v3b.fal.media/files/shared.jpg');
      expect(fal.storage.upload).toHaveBeenCalledTimes(1);
    });

    it('reuses seeded same-session Fal URLs, ignores untrusted hosts, clears on workspace close, and expires after TTL', async () => {
      let now = 1_000_000;
      resetFalUploadCacheForTests(() => now);

      const closeFirst = beginWorkspaceSession();
      try {
        const file = createValidPng('generated.png');
        const image = createImageElement();
        registerImageElementSourceFile(image, file);

        seedFalUploadedUrl(file, 'https://evil.example.com/fake.png', { element: image, size: file.size });
        expect(getFalUploadCache().lookup([image, file], null)).toBeUndefined();

        seedFalUploadedUrl(file, 'https://v3b.fal.media/files/generated.png', { element: image, size: file.size, ttlMs: 1000 });
        expect(await uploadImageElementToFal(image)).toBe('https://v3b.fal.media/files/generated.png');
        expect(fal.storage.upload).not.toHaveBeenCalled();

        now += 1500;
        expect(getFalUploadCache().lookup([image, file], null)).toBeUndefined();

        seedFalUploadedUrl(file, 'https://v3b.fal.media/files/fresh.png', { element: image, size: file.size });
        closeFirst();
        expect(getFalUploadCache().lookup([image, file], null)).toBeUndefined();
      } finally {
        closeFirst();
      }
    });
  });

  describe('resilient chunked transfer and retries', () => {
    it('retries single-shot upload on transient errors, fails fast on 413, and does not nest SDK ApiError initiation retries', async () => {
      const retries: number[] = [];
      const singleShotUploadImpl = vi.fn<(_blob: Blob) => Promise<string>>()
        .mockRejectedValueOnce(Object.assign(new Error('Request Timeout'), { status: 408 }))
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce('https://v3b.fal.media/files/recovered.jpg');

      const blob = new File(['image'], 'small.jpg', { type: 'image/jpeg' });
      const url = await uploadBlobWithFalTransfer(blob, {
        singleShotUploadImpl,
        delay: async () => {},
        onRetry: attempt => retries.push(attempt),
      });

      expect(url).toBe('https://v3b.fal.media/files/recovered.jpg');
      expect(singleShotUploadImpl).toHaveBeenCalledTimes(3);
      expect(retries).toEqual([2, 3]);

      const nonRetryable = vi.fn<(_blob: Blob) => Promise<string>>()
        .mockRejectedValueOnce(Object.assign(new Error('Payload Too Large'), { status: 413 }));
      await expect(uploadBlobWithFalTransfer(blob, {
        singleShotUploadImpl: nonRetryable,
        delay: async () => {},
      })).rejects.toThrow('Payload Too Large');
      expect(nonRetryable).toHaveBeenCalledTimes(1);
    });

    it('uploads >=10 MiB files in 5 MiB parts, retries only failed parts, and does not fall back on 413', async () => {
      const twelveMiB = createMultipartBlob(12 * 1024 * 1024, 'large-video.mp4', 'video/mp4');
      const fetchCalls: Array<{ url: string; method: string; body?: string }> = [];
      const partAttempts = new Map<string, number>();

      const fetchImpl: typeof fetch = vi.fn(async (input, init) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        fetchCalls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
        if (url.includes('/api/fal/proxy')) {
          return new Response(JSON.stringify({
            upload_url: 'https://upload.fal.media/multipart/session-1?sig=abc',
            file_url: 'https://v3b.fal.media/files/large-video.mp4',
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url.endsWith('/complete?sig=abc')) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      });

      const putBlobImpl = vi.fn(async (url: string, chunk: Blob, options: { onProgress?: (loaded: number, total: number) => void }) => {
        const count = (partAttempts.get(url) ?? 0) + 1;
        partAttempts.set(url, count);
        options.onProgress?.(Math.floor(chunk.size / 2), chunk.size);
        if (url.includes('/2?sig=abc') && count === 1) {
          return new Response('Request Timeout', { status: 408 });
        }
        options.onProgress?.(chunk.size, chunk.size);
        const partNumber = url.includes('/1?') ? '1' : url.includes('/2?') ? '2' : '3';
        return new Response(JSON.stringify({ etag: `"etag-${partNumber}"` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', etag: `"etag-${partNumber}"` },
        });
      });

      const url = await uploadBlobWithFalTransfer(twelveMiB, {
        fetchImpl,
        putBlobImpl,
        delay: async () => {},
      });

      expect(url).toBe('https://v3b.fal.media/files/large-video.mp4');
      expect(putBlobImpl).toHaveBeenCalledTimes(4);
      expect(partAttempts.get('https://upload.fal.media/multipart/session-1/1?sig=abc')).toBe(1);
      expect(partAttempts.get('https://upload.fal.media/multipart/session-1/2?sig=abc')).toBe(2);
      expect(partAttempts.get('https://upload.fal.media/multipart/session-1/3?sig=abc')).toBe(1);

      const initPayload = JSON.parse(fetchCalls[0]?.body ?? '{}');
      expect(initPayload.file_name).toBe('upload.mp4');

      const singleShotFallback = vi.fn(async () => 'https://v3b.fal.media/files/should-not-run');
      await expect(uploadBlobWithFalTransfer(twelveMiB, {
        fetchImpl: vi.fn(async () => new Response('Payload Too Large', { status: 413 })),
        singleShotUploadImpl: singleShotFallback,
        delay: async () => {},
      })).rejects.toThrow(/413/);
      expect(singleShotFallback).not.toHaveBeenCalled();

      const fallbackUrl = await uploadBlobWithFalTransfer(twelveMiB, {
        fetchImpl: vi.fn(async () => new Response('Not Found', { status: 404 })),
        singleShotUploadImpl: vi.fn(async () => 'https://v3b.fal.media/files/fallback.mp4'),
        delay: async () => {},
      });
      expect(fallbackUrl).toBe('https://v3b.fal.media/files/fallback.mp4');
    });

    it('isolates per-upload abort signals on concurrent same-name single-shot uploads and bounds network retries and stalled bodies', async () => {
      const file1 = new File(['aaa'], 'generated.png', { type: 'image/png' });
      const file2 = new File(['bbb'], 'generated.png', { type: 'image/png' });
      const controller1 = new AbortController();
      const controller2 = new AbortController();

      let resolveInit2!: (response: Response) => void;
      const fetchImpl: typeof fetch = vi.fn((_input, init) => new Promise<Response>((resolve, reject) => {
        const sig = init?.signal;
        if (sig?.aborted) {
          reject(sig.reason ?? new DOMException('Aborted', 'AbortError'));
          return;
        }
        sig?.addEventListener('abort', () => reject(sig.reason ?? new DOMException('Aborted', 'AbortError')), { once: true });
        if (vi.mocked(fetchImpl).mock.calls.length === 2) {
          resolveInit2 = resolve;
        }
      }));
      const putBlobImpl = vi.fn(async () => new Response('ok', { status: 200 }));

      const run1 = uploadBlobWithFalTransfer(file1, { signal: controller1.signal, fetchImpl, putBlobImpl, delay: async () => {} });
      const run2 = uploadBlobWithFalTransfer(file2, { signal: controller2.signal, fetchImpl, putBlobImpl, delay: async () => {} });

      await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
      controller1.abort();
      await expect(run1).rejects.toMatchObject({ name: 'AbortError' });

      resolveInit2(new Response(JSON.stringify({
        upload_url: 'https://upload.fal.media/single/2',
        file_url: 'https://v3b.fal.media/files/2.png',
      }), { status: 200 }));
      await expect(run2).resolves.toBe('https://v3b.fal.media/files/2.png');

      const failingFetch: typeof fetch = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
      await expect(uploadBlobWithFalTransfer(file1, { fetchImpl: failingFetch, delay: async () => {} })).rejects.toThrow('Failed to fetch');
      expect(failingFetch).toHaveBeenCalledTimes(4);

      const stalledBodyFetch: typeof fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => new Promise(() => {}),
        text: () => new Promise(() => {}),
      }) as unknown as Response);
      await expect(uploadBlobWithFalTransfer(file1, {
        fetchImpl: stalledBodyFetch,
        controlTimeoutMs: 25,
        singleShotMaxAttempts: 1,
        delay: async () => {},
      })).rejects.toThrow(/timed out/i);
    });

    it('cleans up abort listeners when XHR setup throws and handles stall timeouts', async () => {
      vi.useFakeTimers();
      try {
        const controller = new AbortController();
        const removeSpy = vi.spyOn(controller.signal, 'removeEventListener');

        class ThrowingXhr {
          open = vi.fn(() => { throw new Error('open failed'); });
          abort = vi.fn();
          upload = {};
        }
        vi.stubGlobal('XMLHttpRequest', ThrowingXhr);

        await expect(putBlobWithXhr('https://upload.fal.media/part/1', new Blob(['x']), { signal: controller.signal })).rejects.toThrow('open failed');
        expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));

        const instances: Array<{ abort: ReturnType<typeof vi.fn>; onabort: (() => void) | null }> = [];
        class StallingXhr {
          upload = { onprogress: null };
          onload = null;
          onabort: (() => void) | null = null;
          onerror = null;
          onreadystatechange = null;
          open = vi.fn();
          setRequestHeader = vi.fn();
          send = vi.fn();
          abort = vi.fn(() => { this.onabort?.(); });
          constructor() { instances.push(this); }
        }
        vi.stubGlobal('XMLHttpRequest', StallingXhr);

        const stalledPromise = putBlobWithXhr('https://upload.fal.media/part/2', new Blob(['data']), { stallTimeoutMs: 500 });
        const stalledExpectation = expect(stalledPromise).rejects.toThrow(/stalled/i);
        await vi.advanceTimersByTimeAsync(600);
        await stalledExpectation;
        expect(instances[0].abort).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('cancels queued sibling uploads before releasing the scheduler slot and never resurrects a failed job', async () => {
      const startedNames: string[] = [];
      vi.mocked(fal.storage.upload).mockImplementation(async blob => {
        startedNames.push(blob instanceof File ? blob.name : 'blob');
        await new Promise(resolve => setTimeout(resolve, 10));
        throw Object.assign(new Error('Payload Too Large'), { status: 413 });
      });

      const largeFiles = Array.from({ length: 5 }, (_, index) => {
        const file = new File([`clip-${index}`], `clip-${index}.mp4`, { type: 'video/mp4' });
        Object.defineProperty(file, 'size', { value: LARGE_UPLOAD_BYTES + index });
        return file;
      });

      await expect(mapUploadsWithConcurrency(largeFiles, {}, (file, index, signal) => (
        uploadBlobToFal(file, { abortSignal: signal, label: `reference video ${index + 1}` })
      ))).rejects.toThrow(/Payload Too Large/);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(startedNames).toEqual(['clip-0.mp4']);

      const failedJob: FalQueueJob = {
        id: 'job-1',
        prompt: 'test',
        modelId: 'fal-ai/happywan',
        modelLabel: 'HappyWan',
        provider: 'fal',
        status: 'FAILED',
        phase: 'failed',
        phaseMessage: 'Upload failed',
        error: 'Payload Too Large',
        logs: [],
        createdAt: 1,
        updatedAt: 1,
      };
      const afterLateUpload = applyFalPhaseUpdateToJob(failedJob, {
        phase: 'uploading',
        message: 'Uploading reference image 2...',
        progress: 50,
      });
      expect(afterLateUpload).toBe(failedJob);
      expect(afterLateUpload.status).toBe('FAILED');
    });
  });

  describe('queue progress reset and localization', () => {
    it('clears stale upload progress on waiting/submitting transitions', () => {
      const baseJob: FalQueueJob = {
        id: 'job-1',
        prompt: 'test',
        modelId: 'fal-ai/happywan',
        modelLabel: 'HappyWan',
        provider: 'fal',
        status: 'IN_QUEUE',
        phase: 'uploading',
        phaseMessage: 'Uploading source video...',
        progress: 99,
        logs: [],
        createdAt: 1,
        updatedAt: 1,
      };

      const waitingNextFile = applyFalPhaseUpdateToJob(baseJob, {
        phase: 'uploading',
        message: 'Waiting to upload source audio...',
        progress: null,
      });
      expect(waitingNextFile.progress).toBeUndefined();

      const submitting = applyFalPhaseUpdateToJob({ ...baseJob, progress: 95 }, {
        phase: 'submitting',
        message: 'Submitting to Fal...',
      });
      expect(submitting.phase).toBe('submitting');
      expect(submitting.progress).toBeUndefined();

      const completedJob: FalQueueJob = { ...baseJob, status: 'COMPLETED', phase: 'completed' };
      const downloading = applyFalPhaseUpdateToJob(completedJob, {
        phase: 'downloading',
        message: 'Downloading generated image...',
      });
      expect(downloading.phase).toBe('downloading');
      expect(downloading.status).toBe('IN_PROGRESS');
      const lateUploadOnCompleted = applyFalPhaseUpdateToJob(completedJob, {
        phase: 'uploading',
        message: 'Uploading source image...',
      });
      expect(lateUploadOnCompleted).toBe(completedJob);
    });

    it.each(['ja', 'ko-KR', 'zh-CN'] as const)('localizes both upload templates and dynamic media labels in %s', locale => {
      const t = (key: MessageKey, values?: Record<string, string | number>) => formatMessage(locale, key, values);
      const uploading = localizeModelStatus('Uploading reference image 1...', t);
      const uploadingPart = localizeModelStatus('Uploading source video (2/5)...', t);
      const waiting = localizeModelStatus('Waiting to upload reference video 2...', t);
      const retrying = localizeModelStatus('Retrying source audio upload (2/5)...', t);
      const startFrame = localizeModelStatus('Uploading Kling 4.5 Preview start frame...', t);
      const endFrame = localizeModelStatus('Waiting to upload Flux 3 last frame...', t);

      expect(uploading).not.toMatch(/reference image/i);
      expect(uploadingPart).not.toMatch(/source video/i);
      expect(waiting).not.toMatch(/reference video/i);
      expect(retrying).not.toMatch(/source audio/i);
      expect(startFrame).not.toMatch(/start frame|Kling/i);
      expect(endFrame).not.toMatch(/last frame|Flux/i);
      expect(uploadingPart).toContain('2');
      expect(uploadingPart).toContain('5');
    });
  });
});
