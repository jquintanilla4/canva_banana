import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import type { GenerationFalOptions, GenerationInputs } from '../../types';
import { KLING_V45_DEFAULTS, KLING_V45_VIDEO_MODEL_ID } from '../klingV45Config';
import { buildSnapshotBinaryFromState, normalizeSnapshotImageMetadata, restoreSnapshotFromFile, snapshotBinaryToBlob, type SnapshotMetaState } from '../snapshotService';
import { EMPTY_NODE_GRAPH } from '../nodeGraph/types';

const generation: GenerationInputs = {
  kind: 'video',
  provider: 'fal',
  modelId: KLING_V45_VIDEO_MODEL_ID,
  modelMode: 'video',
  prompt: 'A lighthouse keeper climbs a spiral staircase',
};

describe('Kling 4.5 Preview snapshot settings', () => {
  it.each([
    { ...KLING_V45_DEFAULTS, klingV45Resolution: '480p', klingV45Duration: 'auto', klingV45AspectRatio: 'auto' },
    { ...KLING_V45_DEFAULTS, klingV45Resolution: '1080p', klingV45Duration: '45', klingV45AspectRatio: '4:3' },
  ] satisfies GenerationFalOptions[])('roundtrips $klingV45Resolution $klingV45Duration through binary snapshot and settings restore', async falOptions => {
    const NativeURL = URL;
    vi.stubGlobal('URL', class extends NativeURL {
      static createObjectURL = () => 'blob:kling-v45-test';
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
      const savedGeneration: GenerationInputs = {
        ...generation,
        falOptions,
        ...(falOptions.klingV45Resolution === '480p'
          ? { seedanceDraft: { provider: 'fal', requestId: 'kling45-draft-1', expiresAt: 1800000000000 } }
          : {}),
      };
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
        new File([snapshotBinaryToBlob(binary)], 'kling45.bcsnap'),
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
    const falOptions = { klingV45Resolution: '720p', klingV45AspectRatio: 'source', klingV45Duration: '46' };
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
