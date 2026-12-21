import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaClipError } from '../../services/videoTrimExport';
import { createDefaultStemSettings, SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, type StemSeparationModelId } from '../../services/stemSeparationConfig';
import { beginWorkspaceSession } from '../../services/workspaceSession';
import type { CanvasImage } from '../../types';
import { describeStemError, useStemSeparation } from '../useStemSeparation';

const mocks = vi.hoisted(() => ({
  loadCanvasAudio: vi.fn(),
  discardToolResult: vi.fn(),
}));

vi.mock('../../services/canvasMediaItems', () => ({
  loadCanvasAudio: mocks.loadCanvasAudio,
}));

vi.mock('../../services/mediaToolOperations', () => ({
  discardToolResult: mocks.discardToolResult,
}));

const makeAudio = (id: string, name = `${id}.mp3`): CanvasImage => ({
  id,
  element: document.createElement('img'),
  mediaType: 'audio',
  x: 0,
  y: 0,
  width: 400,
  height: 80,
  rotation: 0,
  naturalWidth: 400,
  naturalHeight: 80,
  audioDuration: 20,
  file: new File(['audio'], name, { type: 'audio/mpeg' }),
});

describe('useStemSeparation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('discards loaded stems without mutating state when the document version changes mid-run', async () => {
    const endSession = beginWorkspaceSession();
    try {
      const source = makeAudio('song-1', 'song.mp3');
      const loadedStem = makeAudio('loaded-stem', 'song-vocals.mp3');
      let documentVersion = 1;
      const setState = vi.fn();
      const observer = { onPlaced: vi.fn(), onError: vi.fn() };
      const separateStems = vi.fn(async () => {
        documentVersion = 2;
        return {
          modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID as StemSeparationModelId,
          modelLabel: 'Seed Audio 1.5',
          requestId: 'req-1',
          stems: [{ file: loadedStem.file, label: 'Vocals', type: 'vocals', url: 'https://v3b.fal.media/v.mp3' }],
        };
      });
      mocks.loadCanvasAudio.mockResolvedValue(loadedStem);

      const { result } = renderHook(() => useStemSeparation({
        getCanvasDocument: () => ({ version: documentVersion, images: documentVersion === 1 ? [source] : [] }),
        setState,
        separateStems,
      }));

      const outcome = await act(async () => result.current.separateItemStems('song-1', {
        settings: createDefaultStemSettings(),
        observer,
      }));

      expect(setState).not.toHaveBeenCalled();
      expect(observer.onPlaced).not.toHaveBeenCalled();
      expect(mocks.discardToolResult).toHaveBeenCalledTimes(1);
      expect(outcome.stems).toEqual([]);
    } finally {
      endSession();
    }
  });

  it('passes an active workspace abort signal into loadCanvasAudio and cleans up on teardown', async () => {
    const endSession = beginWorkspaceSession();
    const source = makeAudio('song-1', 'song.mp3');
    const setState = vi.fn();
    const observer = { onPlaced: vi.fn(), onError: vi.fn() };
    const separateStems = vi.fn(async () => ({
      modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID as StemSeparationModelId,
      modelLabel: 'Seed Audio 1.5',
      stems: [{ file: new File(['v'], 'v.mp3', { type: 'audio/mpeg' }), label: 'Vocals', url: 'https://v3b.fal.media/v.mp3' }],
    }));
    mocks.loadCanvasAudio.mockImplementation((_file: File, signal?: AbortSignal) => new Promise((_resolve, reject) => {
      expect(signal).toBeDefined();
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      endSession();
    }));

    const { result } = renderHook(() => useStemSeparation({
      getCanvasDocument: () => ({ version: 1, images: [source] }),
      setState,
      separateStems,
    }));

    await expect(act(async () => result.current.separateItemStems('song-1', {
      settings: createDefaultStemSettings(),
      observer,
    }))).rejects.toMatchObject({ name: 'AbortError' });

    expect(setState).not.toHaveBeenCalled();
    expect(observer.onError).not.toHaveBeenCalled();
  });

  it('maps MediaClipError codes and empty errors to localized UI message keys', () => {
    expect(describeStemError(new MediaClipError('no_audio', 'This file has no audio.'))).toEqual({ key: 'nodes.tool.noAudio' });
    expect(describeStemError(new MediaClipError('encoder_failed', 'Encoder failed.'))).toEqual({ key: 'nodes.tool.encoderFailed' });
    expect(describeStemError(new Error(''))).toEqual({ key: 'nodes.stems.failed' });
  });
});
