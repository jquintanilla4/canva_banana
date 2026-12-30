import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import type { GenerationFalOptions, GenerationInputs } from '../../types';
import { MUSE_VIDEO_2_DEFAULTS, MUSE_VIDEO_2_MODEL_ID } from '../museVideo2Config';
import {
  buildSnapshotBinaryFromState,
  normalizeSnapshotImageMetadata,
  restoreSnapshotFromFile,
  snapshotBinaryToBlob,
  type SnapshotMetaState,
} from '../snapshotService';
import { EMPTY_NODE_GRAPH } from '../nodeGraph/types';

const generation: GenerationInputs = {
  kind: 'video',
  provider: 'fal',
  modelId: MUSE_VIDEO_2_MODEL_ID,
  modelMode: 'video',
  prompt: 'A red apple rolls across a wooden table',
};

describe('Muse Video 2 snapshot settings', () => {
  it.each([
    { ...MUSE_VIDEO_2_DEFAULTS, museVideo2Variant: 'generate', museVideo2AspectRatio: '16:9', museVideo2Duration: '12' },
    { ...MUSE_VIDEO_2_DEFAULTS, museVideo2Variant: 'continue', museVideo2AspectRatio: 'auto', museVideo2Duration: '30' },
  ] satisfies GenerationFalOptions[])('roundtrips $museVideo2Variant $museVideo2Duration through binary snapshot and settings restore', async falOptions => {
    const NativeURL = URL;
    vi.stubGlobal('URL', class extends NativeURL {
      static createObjectURL = () => 'blob:muse-video-2-test';
      static revokeObjectURL = () => undefined;
    });
    vi.stubGlobal('Image', class {
      onload?: () => void;
      naturalWidth = 1024;
      naturalHeight = 1024;
      set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    });
    try {
      const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
      act(() => result.current.applyGenerationSettings(generation));
      const savedGeneration: GenerationInputs = { ...generation, falOptions };
      const binary = await buildSnapshotBinaryFromState({
        images: [{
          id: 'image-1',
          element: document.createElement('img'),
          mediaType: 'image',
          x: 0,
          y: 0,
          width: 1024,
          height: 1024,
          rotation: 0,
          naturalWidth: 1024,
          naturalHeight: 1024,
          file: new File(['image'], 'image.png', { type: 'image/png' }),
          metadata: { source: 'generated', generation: savedGeneration },
        }],
        notes: [],
        paths: [],
        nodeGraph: EMPTY_NODE_GRAPH,
        meta: falOptions as SnapshotMetaState,
      });
      const restored = await restoreSnapshotFromFile(
        new File([snapshotBinaryToBlob(binary)], 'muse2.bcsnap'),
        { brushSize: 20, eraserSize: 20, brushColor: '#000000' },
      );
      expect(restored.images[0].metadata?.generation).toMatchObject(savedGeneration);
      expect(restored.meta).toMatchObject(falOptions);
      act(() => result.current.applyGenerationSettings(restored.images[0].metadata!.generation!));
      expect(result.current).toMatchObject(falOptions);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('drops invalid fields from generation and footer metadata', async () => {
    const falOptions = {
      museVideo2Variant: 'edit',
      museVideo2Resolution: '1080p',
      museVideo2AspectRatio: '2:1',
      museVideo2Duration: '31',
    };
    const normalized = normalizeSnapshotImageMetadata({ source: 'generated', generation: { ...generation, falOptions } } as never);
    expect(normalized?.generation?.falOptions).toBeUndefined();
    const json = JSON.stringify({
      version: 1,
      createdAt: new Date(0).toISOString(),
      state: { images: [], notes: [], paths: [], meta: falOptions },
    });
    const file = new File([json], 'invalid.json', { type: 'application/json' });
    if (typeof file.text !== 'function') Object.defineProperty(file, 'text', { value: () => Promise.resolve(json) });
    const restored = await restoreSnapshotFromFile(file, { brushSize: 20, eraserSize: 20, brushColor: '#000000' });
    for (const key of Object.keys(falOptions)) expect((restored.meta as Record<string, unknown>)[key]).toBeUndefined();
  });
});
