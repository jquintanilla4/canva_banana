import { describe, expect, it } from 'vitest';
import { normalizeSnapshotImageMetadata, restoreSnapshotFromFile } from '../snapshotService';

describe('snapshotService (Flux 3)', () => {
  it.each([
    undefined,
    null,
    [],
    { x: 0, y: 0 },
    { x: '1', y: 0, width: 10 },
    { x: 0, y: null, width: 10 },
    { x: 0, y: 0, width: 0 },
    { x: 0, y: 0, width: -1 },
    { x: Infinity, y: 0, width: 10 },
    { x: 0, y: Infinity, width: 10 },
    { x: 0, y: 0, width: Infinity },
  ])('clears a malformed or missing image layout anchor %j', async fluxImageLayoutAnchor => {
    const json = JSON.stringify({ version: 1, state: {
      images: [], notes: [], paths: [], meta: { fluxImageLayoutAnchor },
    } }, (_key, value) => value === Infinity ? 'nonfinite' : value).replaceAll('"nonfinite"', '1e400');
    const file = new File([json], 'layout.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => json });

    const restored = await restoreSnapshotFromFile(file, { brushSize: 10, eraserSize: 10, brushColor: '#000000' });

    expect(restored.meta?.fluxImageLayoutAnchor).toBeUndefined();
  });

  it('restores the pinned image layout canvas position and width', async () => {
    const anchor = { x: -120.5, y: 45, width: 960 };
    const json = JSON.stringify({ version: 1, state: {
      images: [], notes: [], paths: [], meta: { fluxImageLayoutAnchor: { ...anchor, height: 200 } },
    } });
    const file = new File([json], 'layout.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => json });

    const restored = await restoreSnapshotFromFile(file, { brushSize: 10, eraserSize: 10, brushColor: '#000000' });

    expect(restored.meta?.fluxImageLayoutAnchor).toEqual(anchor);
  });

  it('preserves valid Flux replay settings and timing-by-media-ID', () => {
    const metadata = normalizeSnapshotImageMetadata({
      source: 'generated',
      generation: {
        kind: 'video',
        prompt: '@Image1 becomes @Image2',
        provider: 'fal',
        modelId: 'blackforestlabs/flux-3',
        modelMode: 'video',
        referenceImageIds: ['image-1', 'image-2'],
        falOptions: {
          flux3Variant: 'keyframes',
          flux3AspectRatio: '2:1',
          flux3Resolution: '1080p',
          flux3Duration: '10',
          flux3GenerateAudio: false,
          flux3KeyframeTimings: [
            { imageId: 'image-1', timestampSeconds: 0 },
            { imageId: 'image-2', timestampSeconds: 10 },
          ],
        },
      },
    });

    expect(metadata?.generation?.falOptions).toEqual(expect.objectContaining({
      flux3Variant: 'keyframes',
      flux3AspectRatio: '2:1',
      flux3Resolution: '1080p',
      flux3Duration: '10',
      flux3GenerateAudio: false,
      flux3KeyframeTimings: [
        { imageId: 'image-1', timestampSeconds: 0 },
        { imageId: 'image-2', timestampSeconds: 10 },
      ],
    }));
  });

  it('drops malformed Flux replay values and timing rows', () => {
    const metadata = normalizeSnapshotImageMetadata({
      source: 'generated',
      generation: {
        kind: 'video',
        prompt: 'Invalid settings',
        provider: 'fal',
        modelId: 'blackforestlabs/flux-3',
        modelMode: 'video',
        falOptions: {
          flux3Variant: 'unknown',
          flux3AspectRatio: 'source',
          flux3Resolution: '4k',
          flux3Duration: '30',
          flux3GenerateAudio: 'yes',
          flux3KeyframeTimings: [{ imageId: '', timestampSeconds: -1 }],
        },
      },
    } as never);

    expect(metadata?.generation?.falOptions).toBeUndefined();
  });

  it('sanitizes malformed persisted timings at snapshot restore boundaries', async () => {
    const json = JSON.stringify({
      version: 1,
      createdAt: new Date(0).toISOString(),
      state: {
        images: [],
        notes: [],
        paths: [],
        meta: {
          flux3KeyframeTimings: [
            null,
            { imageId: 'meta-valid', timestampSeconds: 2 },
            { imageId: 'meta-valid', timestampSeconds: 3 },
            { imageId: 'meta-negative', timestampSeconds: -1 },
          ],
        },
        videoPromptBars: [{
          id: 'flux-bar',
          modelId: 'blackforestlabs/flux-3',
          falOptions: {
            flux3Variant: 'keyframes',
            flux3Duration: '10',
            flux3KeyframeTimings: [
              null,
              { imageId: 'bar-valid', timestampSeconds: 0 },
              { imageId: 'bar-valid', timestampSeconds: 5 },
              { imageId: '', timestampSeconds: 1 },
              { imageId: 'bar-invalid', timestampSeconds: '2' },
            ],
          },
        }],
      },
    });
    const file = new File([json], 'malformed-flux.json', { type: 'application/json' });
    if (typeof file.text !== 'function') {
      Object.defineProperty(file, 'text', { value: () => Promise.resolve(json) }); // jsdom File lacks text().
    }

    const restored = await restoreSnapshotFromFile(file, {
      brushSize: 10,
      eraserSize: 10,
      brushColor: '#000000',
    });

    expect(restored.meta?.flux3KeyframeTimings).toEqual([
      { imageId: 'meta-valid', timestampSeconds: 2 },
    ]);
    expect(restored.videoPromptBars[0]?.falOptions?.flux3KeyframeTimings).toEqual([
      { imageId: 'bar-valid', timestampSeconds: 0 },
    ]);
  });
});
