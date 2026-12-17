import { describe, expect, it } from 'vitest';
import { normalizeSnapshotImageMetadata } from '../snapshotService';

const buildMetadata = (falOptions: Record<string, unknown>) => normalizeSnapshotImageMetadata({
  source: 'generated',
  generation: {
    kind: 'video',
    prompt: 'Replay these settings',
    provider: 'fal',
    modelId: 'fal-ai/bytedance/seedance/v1.5/pro/image-to-video',
    modelMode: 'video',
    falOptions,
  },
}); // Only falOptions vary between these cases.

describe('snapshotService replay options', () => {
  it.each([
    ['bytedance/seedream/v5/pro/text-to-image', 6],
    ['fal-ai/bytedance/seedream/v5/lite/edit', 5],
  ] as const)('preserves the saved output count for %s', (modelId, numImages) => {
    const metadata = normalizeSnapshotImageMetadata({
      source: 'generated',
      generation: { kind: modelId.endsWith('/edit') ? 'image_edit' : 'text_to_image', provider: 'fal', prompt: 'Saved', modelId, falOptions: { numImages } },
    });
    expect(metadata?.generation?.falOptions?.numImages).toBe(numImages);
  });

  it('preserves the saved Infinitalk video and input IDs without restoring obsolete controls', () => {
    const generation = {
      kind: 'video', provider: 'fal', prompt: 'Talking portrait', modelId: 'fal-ai/infinitalk/video-to-video',
      sourceVideoId: 'video-1', sourceAudioId: 'audio-1', url: 'https://example.com/result.mp4',
    } as const;
    const falOptions: Record<string, unknown> = { infinitalkResolution: '720p', infinitalkSeed: '42', infinitalkDuration: '10s', infinitalkAcceleration: 'regular' };
    const metadata = normalizeSnapshotImageMetadata({ source: 'generated', generation: { ...generation, falOptions } });
    expect(metadata?.generation).toMatchObject(generation);
    expect(metadata?.generation?.falOptions).toBeUndefined();
  });

  it('keeps Seedance 1.5 and Kling Control settings across a reopen', () => {
    const metadata = buildMetadata({
      seedance15AspectRatio: '9:16',
      seedance15Resolution: '1080p',
      seedance15Duration: '10',
      seedance15CameraFixed: true,
      seedance15Audio: true,
      klingV3ControlKeepSound: false,
      klingV3ControlOrientation: 'image',
    });

    expect(metadata?.generation?.falOptions).toEqual(expect.objectContaining({
      seedance15AspectRatio: '9:16',
      seedance15Resolution: '1080p',
      seedance15Duration: '10',
      seedance15CameraFixed: true,
      seedance15Audio: true,
      klingV3ControlKeepSound: false,
      klingV3ControlOrientation: 'image',
    })); // Dropping these silently replaced saved settings with model defaults on rerun and metadata transfer.
  });

  it('drops invalid values for the same controls', () => {
    const metadata = buildMetadata({
      seedance15Resolution: '4K',
      seedance15Duration: '99',
      seedance15Audio: 'yes',
      klingV3ControlOrientation: 'sideways',
      klingV3ControlKeepSound: 'true',
    });

    expect(metadata?.generation?.falOptions?.seedance15Resolution).toBeUndefined();
    expect(metadata?.generation?.falOptions?.seedance15Duration).toBeUndefined();
    expect(metadata?.generation?.falOptions?.seedance15Audio).toBeUndefined();
    expect(metadata?.generation?.falOptions?.klingV3ControlOrientation).toBeUndefined();
    expect(metadata?.generation?.falOptions?.klingV3ControlKeepSound).toBeUndefined();
  });
});
