import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaClipError } from '../../services/videoTrimExport';
import { createDefaultStemSettings, SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, type StemSeparationModelId } from '../../services/stemSeparationConfig';
import { beginWorkspaceSession } from '../../services/workspaceSession';
import type { CanvasImage, FalQueueJob } from '../../types';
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

  it('tracks stem separation progress in both FalQueueJob state and stemProgressByItemId', async () => {
    const endSession = beginWorkspaceSession();
    try {
      const source: CanvasImage = {
        ...makeAudio('clip-1', 'clip.mp4'),
        mediaType: 'video',
        file: new File(['video'], 'clip.mp4', { type: 'video/mp4' }),
      };
      const loadedStem = makeAudio('stem-1', 'clip-vocals.mp3');
      mocks.loadCanvasAudio.mockResolvedValue(loadedStem);

      let jobs: FalQueueJob[] = [];
      const setFalJobs = vi.fn((updater: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
        jobs = typeof updater === 'function' ? updater(jobs) : updater;
      });
      const setState = vi.fn();
      const observer = { onJobQueued: vi.fn(), onPlaced: vi.fn(), onError: vi.fn() };

      let resolveRun!: () => void;
      let emitPhase: ((update: { phase: 'uploading' | 'submitting' | 'queued' | 'processing' | 'downloading'; message?: string; progress?: number; requestId?: string }) => void) | undefined;
      let emitQueue: ((update: { status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED'; requestId?: string; logs?: Array<{ message?: string }> }) => void) | undefined;
      const separateStems = vi.fn(async (_file, options) => {
        emitPhase = options.onPhaseUpdate;
        emitQueue = options.onQueueUpdate;
        await new Promise<void>(resolve => { resolveRun = resolve; });
        return {
          modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID as StemSeparationModelId,
          modelLabel: 'Seed Audio 1.5',
          requestId: 'req-live',
          stems: [{ file: loadedStem.file, label: 'Vocals', type: 'vocals', url: 'https://v3b.fal.media/v.mp3' }],
        };
      });

      const { result } = renderHook(() => useStemSeparation({
        getCanvasDocument: () => ({ version: 1, images: [source] }),
        setState,
        setFalJobs,
        separateStems,
      }));

      let pending!: Promise<unknown>;
      act(() => {
        pending = result.current.separateItemStems('clip-1', {
          settings: createDefaultStemSettings(),
          observer,
        });
      });

      expect(observer.onJobQueued).toHaveBeenCalledTimes(1);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
        status: 'IN_QUEUE',
        phase: 'uploading',
        phaseMessage: 'Extracting audio from video...',
        progress: 5,
      });
      expect(result.current.stemProgressByItemId.get('clip-1')).toMatchObject({
        phase: 'uploading',
        message: 'Extracting audio from video...',
        progress: 5,
      });

      act(() => {
        emitPhase?.({ phase: 'uploading', message: 'Uploading stem separation audio...', progress: 25 });
      });
      expect(jobs[0]).toMatchObject({ phase: 'uploading', phaseMessage: 'Uploading stem separation audio...', progress: 25 });

      act(() => {
        emitQueue?.({ status: 'IN_PROGRESS', requestId: 'req-live', logs: [{ message: 'Splitting tracks' }] });
      });
      expect(jobs[0]).toMatchObject({
        status: 'IN_PROGRESS',
        phase: 'processing',
        phaseMessage: 'Separating audio stems...',
        requestId: 'req-live',
        progress: 60,
        logs: ['Splitting tracks'],
      });
      expect(result.current.stemProgressByItemId.get('clip-1')).toMatchObject({
        phase: 'processing',
        message: 'Separating audio stems...',
        progress: 60,
        requestId: 'req-live',
      });

      act(() => {
        emitQueue?.({ status: 'COMPLETED', requestId: 'req-live' });
      });
      expect(jobs[0]).toMatchObject({
        status: 'IN_PROGRESS',
        phase: 'processing',
        phaseMessage: 'Separating audio stems...',
        progress: 60,
      });
      expect(result.current.stemProgressByItemId.get('clip-1')).toMatchObject({
        phase: 'processing',
        message: 'Separating audio stems...',
        progress: 60,
      });

      await act(async () => {
        resolveRun();
        await pending;
      });

      expect(jobs[0]).toMatchObject({
        status: 'COMPLETED',
        phase: 'completed',
        phaseMessage: 'Added 1 audio stem',
        progress: 100,
        requestId: 'req-live',
      });
      expect(result.current.stemProgressByItemId.has('clip-1')).toBe(false);
    } finally {
      endSession();
    }
  });

  it('marks the queue job failed when stem separation errors', async () => {
    const endSession = beginWorkspaceSession();
    try {
      const source = makeAudio('song-err', 'song.mp3');
      let jobs: FalQueueJob[] = [];
      const setFalJobs = vi.fn((updater: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
        jobs = typeof updater === 'function' ? updater(jobs) : updater;
      });
      const separateStems = vi.fn()
        .mockRejectedValueOnce(new Error('Quota exceeded'))
        .mockRejectedValueOnce(new MediaClipError('no_audio', 'This file has no audio.'));

      const { result } = renderHook(() => useStemSeparation({
        getCanvasDocument: () => ({ version: 1, images: [source] }),
        setState: vi.fn(),
        setFalJobs,
        separateStems,
      }));

      await expect(act(async () => result.current.separateItemStems('song-err', {
        settings: createDefaultStemSettings(),
      }))).rejects.toThrow('Quota exceeded');

      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        status: 'FAILED',
        phase: 'failed',
        phaseMessage: 'Stem separation failed',
        error: 'Quota exceeded',
      });

      await expect(act(async () => result.current.separateItemStems('song-err', {
        settings: createDefaultStemSettings(),
      }))).rejects.toThrow('This file has no audio.');

      expect(jobs[1]).toMatchObject({
        status: 'FAILED',
        phase: 'failed',
        phaseMessage: 'Stem separation failed',
        error: 'This video has no audio.',
      });
      expect(result.current.stemProgressByItemId.has('song-err')).toBe(false);
    } finally {
      endSession();
    }
  });

  it('keeps tracking an earlier concurrent run after a newer run on the same item finishes', async () => {
    const endSession = beginWorkspaceSession();
    try {
      const source = makeAudio('song-overlap', 'song.mp3');
      const loadedStem = makeAudio('stem-overlap', 'stem.mp3');
      mocks.loadCanvasAudio.mockResolvedValue(loadedStem);

      const runs: Array<{
        emitPhase?: (update: { phase: 'processing' | 'downloading'; message: string; progress: number }) => void;
        resolve: () => void;
      }> = [];
      const separateStems = vi.fn(async (_file, options) => {
        let resolve!: () => void;
        const gate = new Promise<void>(res => { resolve = res; });
        runs.push({ emitPhase: options.onPhaseUpdate as never, resolve });
        await gate;
        return {
          modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID as StemSeparationModelId,
          modelLabel: 'Seed Audio 1.5',
          stems: [{ file: loadedStem.file, label: 'Vocals', type: 'vocals', url: 'https://v3b.fal.media/v.mp3' }],
        };
      });

      const { result } = renderHook(() => useStemSeparation({
        getCanvasDocument: () => ({ version: 1, images: [source] }),
        setState: vi.fn(),
        separateStems,
      }));

      let first!: Promise<unknown>;
      let second!: Promise<unknown>;
      act(() => {
        first = result.current.separateItemStems('song-overlap', { settings: createDefaultStemSettings() });
        second = result.current.separateItemStems('song-overlap', { settings: createDefaultStemSettings() });
      });

      act(() => {
        runs[0].emitPhase?.({ phase: 'processing', message: 'Separating audio stems...', progress: 60 });
      });
      await act(async () => {
        runs[1].resolve();
        await second;
      });

      expect(result.current.stemProgressByItemId.get('song-overlap')).toMatchObject({
        phase: 'processing',
        message: 'Separating audio stems...',
        progress: 60,
      });

      act(() => {
        runs[0].emitPhase?.({ phase: 'downloading', message: 'Downloading audio stem...', progress: 80 });
      });
      expect(result.current.stemProgressByItemId.get('song-overlap')).toMatchObject({
        phase: 'downloading',
        message: 'Downloading audio stem...',
        progress: 80,
      });

      await act(async () => {
        runs[0].resolve();
        await first;
      });
      expect(result.current.stemProgressByItemId.has('song-overlap')).toBe(false);
    } finally {
      endSession();
    }
  });
});
