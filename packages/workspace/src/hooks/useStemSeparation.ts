import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import english from '../../../localization/en.json';
import { loadCanvasAudio } from '../services/canvasMediaItems';
import { getFalApiErrorMessage, getFalErrorPhase, getFalErrorRequestId } from '../services/fal/errors';
import { separateAudioStemsWithFal, type SeparateStemsFalOptions, type SeparateStemsFalResult } from '../services/fal/stemSeparation';
import { applyFalPhaseUpdateToJob, applyFalQueueUpdateToJob } from '../services/falQueueUtils';
import { discardToolResult } from '../services/mediaToolOperations';
import { getStemSeparationModelLabel, type StemSeparationSettings } from '../services/stemSeparationConfig';
import { MediaClipError } from '../services/videoTrimExport';
import { getWorkspaceSignal } from '../services/workspaceSession';
import type { CanvasAudioStem, CanvasImage, FalJobPhase, FalQueueJob } from '../types';
import { findNonOverlappingPlacement, getImageBounds, placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import type { AppState } from './useCanvasHistory';
import type { GenerationRunObserver } from './useGeneration';
import { getMediaDurationSeconds } from './useItemTranscription';

type CanvasDocument = { version: number; images: readonly CanvasImage[] };

export type StemPlacementInfo = {
  id: string;
  label: string;
  type?: string;
  description?: string;
  durationSeconds?: number;
};

export type StemSeparationProgress = {
  jobId: string;
  phase: FalJobPhase;
  message: string;
  progress: number;
  requestId?: string;
};

export type SeparateStemsItemOptions = {
  settings: StemSeparationSettings;
  prompt?: string;
  signal?: AbortSignal;
  observer?: Pick<GenerationRunObserver, 'onJobQueued' | 'onPlaced' | 'onError'>;
};

export type SeparateStemsItemResult = {
  modelId: StemSeparationSettings['modelId'];
  modelLabel: string;
  requestId?: string;
  stems: StemPlacementInfo[];
};

export type SeparateItemStems = (id: string, options: SeparateStemsItemOptions) => Promise<SeparateStemsItemResult>;

type UseStemSeparationInput = {
  getCanvasDocument: () => CanvasDocument;
  setState: (updater: (state: AppState) => AppState) => void;
  setFalJobs?: Dispatch<SetStateAction<FalQueueJob[]>>;
  separateStems?: (file: File, options: SeparateStemsFalOptions) => Promise<SeparateStemsFalResult>;
};

const STEM_STACK_GAP = 12;
const SOURCE_ANCHOR_GAP = 24;

export const isStemSeparableItem = (item: CanvasImage | undefined): item is CanvasImage & { mediaType: 'audio' | 'video' } => (
  item?.mediaType === 'audio' || item?.mediaType === 'video'
);

const placeStemsOnCanvas = (existing: readonly CanvasImage[], sourceId: string, stems: readonly CanvasImage[]): CanvasImage[] => {
  if (stems.length === 0) return [];
  const source = existing.find(item => item.id === sourceId);
  if (!source) return placeImagesAfterCanvasTail(existing, stems);
  const width = Math.max(...stems.map(item => item.width));
  const totalHeight = stems.reduce((sum, item) => sum + item.height, 0) + STEM_STACK_GAP * (stems.length - 1);
  const anchor = getImageBounds(source);
  const origin = findNonOverlappingPlacement(existing, width, totalHeight, anchor.maxX + SOURCE_ANCHOR_GAP, anchor.minY);
  let y = origin.y;
  return stems.map(stem => {
    const placed = { ...stem, x: origin.x, y };
    y += stem.height + STEM_STACK_GAP;
    return placed;
  });
};

export const describeStemError = (error: unknown): string | { key: 'nodes.tool.noAudio' | 'nodes.tool.encoderFailed' | 'nodes.stems.failed' } => {
  if (error instanceof MediaClipError) {
    if (error.code === 'no_audio') return { key: 'nodes.tool.noAudio' };
    if (error.code === 'encoder_failed') return { key: 'nodes.tool.encoderFailed' };
  }
  return getFalApiErrorMessage(error) || { key: 'nodes.stems.failed' };
};

export const useStemSeparation = ({
  getCanvasDocument,
  setState,
  setFalJobs,
  separateStems = separateAudioStemsWithFal,
}: UseStemSeparationInput) => {
  const countsRef = useRef(new Map<string, number>());
  const progressByItemRef = useRef(new Map<string, Map<string, StemSeparationProgress>>());
  const [separatingIds, setSeparatingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [stemProgressByItemId, setStemProgressByItemId] = useState<ReadonlyMap<string, StemSeparationProgress>>(() => new Map());

  const syncItemProgress = useCallback((id: string) => {
    const jobs = progressByItemRef.current.get(id);
    const latest = jobs && jobs.size > 0 ? Array.from(jobs.values()).at(-1) : undefined;
    setStemProgressByItemId(prev => {
      const next = new Map(prev);
      if (latest) next.set(id, latest);
      else next.delete(id);
      return next;
    });
  }, []);

  const updateCount = useCallback((id: string, delta: number) => {
    const next = (countsRef.current.get(id) ?? 0) + delta;
    if (next <= 0) countsRef.current.delete(id);
    else countsRef.current.set(id, next);
    setSeparatingIds(new Set(countsRef.current.keys()));
  }, []);

  const setItemProgress = useCallback((id: string, next: StemSeparationProgress) => {
    let jobs = progressByItemRef.current.get(id);
    if (!jobs) {
      jobs = new Map();
      progressByItemRef.current.set(id, jobs);
    }
    jobs.set(next.jobId, next);
    syncItemProgress(id);
  }, [syncItemProgress]);

  const removeItemProgress = useCallback((id: string, jobId: string) => {
    const jobs = progressByItemRef.current.get(id);
    if (!jobs) return;
    jobs.delete(jobId);
    if (jobs.size === 0) progressByItemRef.current.delete(id);
    syncItemProgress(id);
  }, [syncItemProgress]);

  const separateItemStems = useCallback<SeparateItemStems>(async (id, options) => {
    const { images, version: originatingVersion } = getCanvasDocument();
    const source = images.find(item => item.id === id);
    if (!isStemSeparableItem(source)) {
      const error = new Error('Only audio and video items can be separated into stems.');
      options.observer?.onError?.(error.message);
      throw error;
    }
    const { settings, signal, observer } = options;
    const effectivePrompt = (options.prompt ?? settings.prompt).trim();
    const signals = [signal, getWorkspaceSignal()].filter((candidate): candidate is AbortSignal => candidate !== undefined);
    const combinedSignal = signals.length > 0 ? AbortSignal.any(signals) : new AbortController().signal;
    if (combinedSignal.aborted) throw combinedSignal.reason;

    const jobId = crypto.randomUUID();
    const modelLabel = getStemSeparationModelLabel(settings.modelId);
    const initialMessage = source.mediaType === 'video' ? 'Extracting audio from video...' : 'Preparing audio...';
    const now = Date.now();
    const initialJob: FalQueueJob = {
      id: jobId,
      prompt: effectivePrompt || source.file.name,
      modelId: settings.modelId,
      modelLabel,
      provider: 'fal',
      status: 'IN_QUEUE',
      phase: 'uploading',
      phaseMessage: initialMessage,
      progress: 5,
      logs: [],
      phaseStartedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const updateJob = (apply: (job: FalQueueJob) => FalQueueJob) => {
      if (!setFalJobs) return;
      setFalJobs(prev => prev.map(job => (job.id === jobId ? apply(job) : job)));
    };
    const removeJob = () => {
      if (!setFalJobs) return;
      setFalJobs(prev => prev.filter(job => job.id !== jobId));
    };

    updateCount(id, 1);
    setItemProgress(id, {
      jobId,
      phase: 'uploading',
      message: initialMessage,
      progress: 5,
    });
    setFalJobs?.(prev => [...prev, initialJob]);
    observer?.onJobQueued?.(jobId);

    const loaded: CanvasImage[] = [];
    try {
      const result = await separateStems(source.file, {
        mediaType: source.mediaType,
        settings,
        prompt: effectivePrompt,
        durationSeconds: getMediaDurationSeconds(source),
        abortSignal: combinedSignal,
        jobId,
        modelLabel,
        onPhaseUpdate: update => {
          if (combinedSignal.aborted) return;
          updateJob(job => applyFalPhaseUpdateToJob(job, update));
          const current = progressByItemRef.current.get(id)?.get(jobId);
          if (current) {
            setItemProgress(id, {
              jobId,
              phase: update.phase,
              message: update.message ?? current.message,
              progress: update.progress ?? current.progress,
              requestId: update.requestId ?? current.requestId,
            });
          }
        },
        onQueueUpdate: queueUpdate => {
          if (combinedSignal.aborted) return;
          const activeQueueUpdate = queueUpdate.status === 'COMPLETED'
            ? { ...queueUpdate, status: 'IN_PROGRESS' as const }
            : queueUpdate;
          updateJob(job => {
            const next = applyFalQueueUpdateToJob(job, activeQueueUpdate);
            return next.phase === 'processing'
              ? { ...next, phaseMessage: 'Separating audio stems...' }
              : next;
          });
          const current = progressByItemRef.current.get(id)?.get(jobId);
          if (current) {
            const nextPhase: FalJobPhase = activeQueueUpdate.status === 'IN_PROGRESS' ? 'processing' : 'queued';
            setItemProgress(id, {
              jobId,
              phase: nextPhase,
              message: nextPhase === 'processing' ? 'Separating audio stems...' : 'Waiting in Fal queue...',
              progress: nextPhase === 'processing' ? Math.max(current.progress, 60) : Math.max(current.progress, 45),
              requestId: activeQueueUpdate.requestId || current.requestId,
            });
          }
        },
      });
      combinedSignal.throwIfAborted();

      updateJob(job => applyFalPhaseUpdateToJob(job, {
        phase: 'downloading',
        message: 'Adding stems to canvas...',
        progress: 96,
        requestId: result.requestId,
      }));
      if (progressByItemRef.current.get(id)?.has(jobId)) {
        setItemProgress(id, {
          jobId,
          phase: 'downloading',
          message: 'Adding stems to canvas...',
          progress: 96,
          requestId: result.requestId,
        });
      }

      for (const stem of result.stems) {
        combinedSignal.throwIfAborted();
        const audioItem = await loadCanvasAudio(stem.file, combinedSignal);
        const audioStem: CanvasAudioStem = {
          label: stem.label,
          ...(stem.type ? { type: stem.type } : {}),
          ...(stem.description ? { description: stem.description } : {}),
        };
        loaded.push({
          ...audioItem,
          id: crypto.randomUUID(),
          metadata: {
            source: 'derived',
            revision: crypto.randomUUID(),
            modelLabel: result.modelLabel,
            ...(effectivePrompt ? { prompt: effectivePrompt } : {}),
            audioStem,
          },
        });
      }

      combinedSignal.throwIfAborted();
      if (getCanvasDocument().version !== originatingVersion) {
        loaded.forEach(discardToolResult);
        removeJob();
        return {
          modelId: result.modelId,
          modelLabel: result.modelLabel,
          requestId: result.requestId,
          stems: [],
        };
      }
      let placed: CanvasImage[] = [];
      setState(prev => {
        placed = placeStemsOnCanvas(prev.images, source.id, loaded);
        return { ...prev, images: [...prev.images, ...placed] };
      });
      const finalItems = placed.length > 0 ? placed : loaded;
      const doneMessage = finalItems.length === 1
        ? 'Added 1 audio stem'
        : `Added ${finalItems.length} audio stems`;
      updateJob(job => ({
        ...job,
        status: 'COMPLETED',
        phase: 'completed',
        phaseMessage: doneMessage,
        progress: 100,
        requestId: result.requestId || job.requestId,
        updatedAt: Date.now(),
      }));
      observer?.onPlaced?.({ mediaIds: finalItems.map(item => item.id), mediaType: 'audio' });
      return {
        modelId: result.modelId,
        modelLabel: result.modelLabel,
        requestId: result.requestId,
        stems: finalItems.map(item => ({
          id: item.id,
          label: item.metadata?.audioStem?.label ?? item.file.name,
          type: item.metadata?.audioStem?.type,
          description: item.metadata?.audioStem?.description,
          durationSeconds: getMediaDurationSeconds(item),
        })),
      };
    } catch (error) {
      loaded.forEach(discardToolResult);
      if (combinedSignal.aborted) {
        removeJob();
      } else {
        const described = describeStemError(error);
        const errorPhase = getFalErrorPhase(error);
        const errorRequestId = getFalErrorRequestId(error);
        const errorText = typeof described === 'string'
          ? described
          : english[described.key];
        updateJob(job => ({
          ...job,
          status: 'FAILED',
          phase: 'failed',
          phaseMessage: errorPhase === 'uploading' ? 'Upload failed' : 'Stem separation failed',
          requestId: job.requestId ?? errorRequestId,
          error: errorText,
          updatedAt: Date.now(),
        }));
        observer?.onError?.(described);
      }
      throw error;
    } finally {
      removeItemProgress(id, jobId);
      updateCount(id, -1);
    }
  }, [getCanvasDocument, removeItemProgress, separateStems, setFalJobs, setItemProgress, setState, updateCount]);

  return { separateItemStems, separatingIds, stemProgressByItemId };
};
