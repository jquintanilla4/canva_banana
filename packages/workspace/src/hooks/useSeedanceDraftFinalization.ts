import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { CanvasImage, FalQueueJob, GenerationPlacedPayload } from '../types';
import type { AppState } from './useCanvasHistory';
import type { GenerationRunObserver } from './useGeneration';
import {
  getVideoDraft,
  isSeedanceTaskId,
  SeedanceDraftSubmissionRejected,
  SeedanceDraftTaskUnavailable,
  SeedanceRemoteJobFailed,
  type SeedanceDraft,
  type SeedanceFinalization,
  type SeedanceFinalResolution,
} from '../services/seedanceDraft/draft';
import {
  getSavedDraftFinalization,
  hasSeedanceFinalVideo,
  saveDraftFinalization,
  wasDraftFinalizationUnavailable,
  withDraftFinalizationLock,
  type SeedanceDraftJournalUpdate,
} from '../services/seedanceDraft/journal';
import { getSeedanceDraftFinalizer } from '../services/seedanceDraft/finalizers';
import { renderVolcengineDraft } from '../services/volcengineService';
import { getNaturalSize, getVideoFileExtension, isVideoFileType, loadVolcengineVideoFromBlob, revokeVideoObjectUrl } from '../services/mediaService';
import { downloadVolcengineLastFrame, hasVolcengineLastFrame } from '../services/volcengineMedia';
import { getWorkspaceSignal, workspaceFetch } from '../services/workspaceSession';
import { findNonOverlappingPlacement, getImageBounds } from '../utils/canvasGeometry';
import { englishMessage, renderUiMessage, type UiMessage } from '../localization/uiMessage';

export type LastFrameOutcome =
  | { status: 'placed'; frameId: string }
  | { status: 'nothing_to_retry' | 'already_running' | 'canvas_changed' }
  | { status: 'failed'; message: string };

type Options = {
  getCanvasDocument: () => { version: number; images: CanvasImage[] };
  setState: Dispatch<SetStateAction<AppState>>;
  updateImagesMetadata: (update: (metadata: CanvasImage['metadata']) => CanvasImage['metadata']) => void;
  setFalJobs: Dispatch<SetStateAction<FalQueueJob[]>>;
  setError: (error: UiMessage | null) => void;
  onGenerationPlaced?: (result: GenerationPlacedPayload) => void;
};

const updateDraftTask = (
  metadata: CanvasImage['metadata'],
  draft: SeedanceDraft,
  resolution: SeedanceFinalResolution,
  task: SeedanceFinalization,
): CanvasImage['metadata'] => {
  const generation = metadata?.generation;
  const current = generation?.seedanceDraft;
  if (!metadata || !current || current.provider !== draft.provider || current.requestId !== draft.requestId) return metadata;
  const finalizations = { ...current.finalizations, [resolution]: task };
  return { ...metadata, generation: { ...generation, seedanceDraft: { ...current, finalizations } } };
};

const placeBeside = (images: CanvasImage[], item: Omit<CanvasImage, 'x' | 'y'>, anchor: CanvasImage): CanvasImage => {
  const { maxX, minY } = getImageBounds(anchor);
  return { ...item, ...findNonOverlappingPlacement(images, item.width, item.height, maxX + 20, minY) };
};

export const useSeedanceDraftFinalization = ({ getCanvasDocument, setState, updateImagesMetadata, setFalJobs, setError, onGenerationPlaced }: Options) => {
  const running = useRef(new Set<string>());
  const [downloadingLastFrames, setDownloadingLastFrames] = useState<ReadonlySet<string>>(new Set());

  const downloadLastFrame = useCallback(async (
    videoId: string,
    taskId: string,
    version: number,
    getFrameUrl: (signal?: AbortSignal) => string | Promise<string | undefined>,
  ): Promise<LastFrameOutcome> => {
    const key = `frame:${taskId}`;
    if (running.current.has(key)) return { status: 'already_running' };
    running.current.add(key);
    setDownloadingLastFrames(prev => new Set(prev).add(taskId));
    const signal = getWorkspaceSignal();
    const isOriginatingDocumentOpen = () => !signal?.aborted && getCanvasDocument().version === version;
    setError(null);

    try {
      const url = await getFrameUrl(signal);
      if (!isOriginatingDocumentOpen()) return { status: 'canvas_changed' };
      if (!url) throw new Error('Ark did not return a last frame for this video.');
      const frame = await downloadVolcengineLastFrame(url, signal);
      if (!isOriginatingDocumentOpen()) return { status: 'canvas_changed' };
      setState(prev => {
        const video = prev.images.find(image => image.id === videoId && image.metadata?.volcengineLastFrameTaskId === taskId);
        if (!video || hasVolcengineLastFrame(prev.images, taskId)) return prev;
        return { ...prev, images: [...prev.images, placeBeside(prev.images, {
          ...frame, metadata: { source: 'generated', ...frame.metadata, volcengineLastFrameTaskId: taskId },
        }, video)] };
      });
      return { status: 'placed', frameId: frame.id };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not download the last frame.';
      if (isOriginatingDocumentOpen()) setError(message);
      return { status: 'failed', message };
    } finally {
      running.current.delete(key);
      if (!signal?.aborted) setDownloadingLastFrames(prev => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  }, [getCanvasDocument, setError, setState]);

  const retryLastFrame = useCallback(async (videoId: string): Promise<LastFrameOutcome> => {
    const { version, images } = getCanvasDocument();
    const video = images.find(image => image.id === videoId);
    const taskId = video?.metadata?.volcengineLastFrameTaskId;
    if (video?.mediaType !== 'video' || !taskId || hasVolcengineLastFrame(images, taskId)) return { status: 'nothing_to_retry' };
    return downloadLastFrame(videoId, taskId, version, async signal => {
      const result = await renderVolcengineDraft({ kind: 'last_frame', requestId: taskId }, { abortSignal: signal });
      return result.lastFrameUrl;
    });
  }, [downloadLastFrame, getCanvasDocument]);

  const clearUnconfirmedRender = useCallback(async (imageId: string, resolution: SeedanceFinalResolution) => {
    const { version, images } = getCanvasDocument();
    const signal = getWorkspaceSignal();
    const isOriginatingDocumentOpen = () => !signal?.aborted && getCanvasDocument().version === version;
    const draft = getVideoDraft(images.find(image => image.id === imageId));
    if (!draft) return;
    const cleared = await withDraftFinalizationLock(draft, resolution, () => {
      if (!isOriginatingDocumentOpen() || getSavedDraftFinalization(draft, resolution)?.kind !== 'submitting') return;
      const rejected = { kind: 'rejected' } satisfies SeedanceFinalization;
      saveDraftFinalization(draft, resolution, rejected);
      updateImagesMetadata(metadata => updateDraftTask(metadata, draft, resolution, rejected));
      setError(null);
    });
    if (!cleared && isOriginatingDocumentOpen()) setError('Wait for the current request before clearing the pending render.');
  }, [getCanvasDocument, setError, updateImagesMetadata]);

  const renderDraft = useCallback(async (imageId: string, resolution: SeedanceFinalResolution, recoveryId?: string, runObserver?: GenerationRunObserver) => {
    const fail = (message: UiMessage) => {
      setError(message);
      runObserver?.onError?.(message);
    };
    const { version, images } = getCanvasDocument();
    const signal = getWorkspaceSignal();
    const isOriginatingDocumentOpen = () => !signal?.aborted && getCanvasDocument().version === version;
    const source = images.find(image => image.id === imageId);
    const generation = source?.metadata?.generation;
    const draft = getVideoDraft(source);
    if (!source || !generation || !draft) return;
    const finalizer = getSeedanceDraftFinalizer(draft.provider, generation.modelId);
    if (!finalizer.resolutions.includes(resolution)) return;

    const locked = await withDraftFinalizationLock(draft, resolution, async () => {
      if (!isOriginatingDocumentOpen()) return;
      const existing = getSavedDraftFinalization(draft, resolution);
      const currentImages = getCanvasDocument().images;
      if (!currentImages.some(image => image.id === imageId) || hasSeedanceFinalVideo(currentImages, draft.requestId, resolution)) return;
      if (!existing && Date.now() >= draft.expiresAt) {
        fail({ key: 'model.status.draftExpired' });
        return;
      }
      if (existing?.kind === 'submitting' ? !isSeedanceTaskId(recoveryId) : recoveryId !== undefined) return;
      if (recoveryId && wasDraftFinalizationUnavailable(draft, resolution, recoveryId)) {
        fail(`That ${finalizer.providerLabel} task is no longer available. Enter the task ID for the pending render.`);
        return;
      }
      const jobId = crypto.randomUUID();
      const modelLabel = finalizer.finalModelLabel(resolution);
      const outputFormat = finalizer.outputFormat(generation);
      const returnsLastFrame = finalizer.returnsLastFrame(generation);
      let requestId = existing && existing.kind !== 'submitting' ? existing.requestId : undefined;
      let remoteCompleted = false;
      const saveTask = (task: SeedanceFinalization, update?: SeedanceDraftJournalUpdate) => {
        saveDraftFinalization(draft, resolution, task, update);
        if (isOriginatingDocumentOpen()) updateImagesMetadata(metadata => updateDraftTask(metadata, draft, resolution, task));
      };
      setError(null);
      setFalJobs(prev => [...prev, {
        id: jobId, prompt: generation.prompt, modelId: generation.modelId ?? '', modelLabel,
        provider: draft.provider, status: 'IN_QUEUE', createdAt: Date.now(), updatedAt: Date.now(), logs: [],
      }]);
      runObserver?.onJobQueued?.(jobId);

      try {
        const result = await finalizer.render(recoveryId
          ? { kind: 'recover', draft, resolution, requestId: recoveryId }
          : requestId
          ? { kind: 'resume', requestId }
          : { kind: 'finalize', draft, resolution, generation }, {
          abortSignal: signal,
          onBeforeSubmit: () => {
            if (getSavedDraftFinalization(draft, resolution)) throw new Error('A finalization task already exists. Resume it from the draft.');
            saveTask({ kind: 'submitting' });
          },
          onQueueUpdate: update => {
            if (update.requestId && update.requestId !== requestId) {
              requestId = update.requestId;
              if (!recoveryId) saveTask({ kind: 'submitted', requestId });
            }
            if (signal?.aborted) return;
            setFalJobs(prev => prev.map(job => job.id === jobId ? {
              ...job, ...update, logs: update.logs ?? job.logs, updatedAt: Date.now(),
            } : job));
          },
        });
        remoteCompleted = true;
        requestId ??= result.requestId;
        if (!requestId) throw new Error(`${finalizer.providerLabel} did not return a finalization task ID.`);
        if (recoveryId) saveTask({ kind: 'submitting', restoredRequestId: requestId });
        else saveTask({ kind: 'completed', requestId }, existing?.kind === 'completed' ? 'restore' : 'submission');
        if (!isOriginatingDocumentOpen()) return;
        const response = await workspaceFetch(result.videoUrl, { signal });
        if (!response.ok) throw new Error(`Final video download failed (HTTP ${response.status}).`);
        const blob = await response.blob();
        if (!isOriginatingDocumentOpen()) return;
        if (blob.type && !isVideoFileType(blob.type)) throw new Error(`${finalizer.providerLabel} did not return a video file.`);
        const extension = blob.type ? getVideoFileExtension(blob.type) : outputFormat;
        const file = new File([blob], `${finalizer.fileNamePrefix}-${resolution}.${extension}`, { type: blob.type || (extension === 'mov' ? 'video/quicktime' : 'video/mp4') });
        const { element } = await loadVolcengineVideoFromBlob(file);
        if (!isOriginatingDocumentOpen() || hasSeedanceFinalVideo(getCanvasDocument().images, draft.requestId, resolution)) {
          revokeVideoObjectUrl(element);
          return;
        }
        const { naturalWidth, naturalHeight } = getNaturalSize(element);
        const final: Omit<CanvasImage, 'x' | 'y'> = {
          id: crypto.randomUUID(), element, mediaType: 'video', file, rotation: 0,
          width: naturalWidth, height: naturalHeight, naturalWidth, naturalHeight,
          hasAudio: finalizer.hasAudio(generation),
          metadata: {
            source: 'generated', modelLabel, prompt: generation.prompt,
            ...(returnsLastFrame ? { volcengineLastFrameTaskId: requestId } : {}),
            generation: {
              ...finalizer.withFinalOptions(generation, resolution),
              url: result.videoUrl, modelLabel, seedanceDraft: undefined,
              seedanceFinal: { draftId: draft.requestId, resolution },
            },
          },
        };
        setState(prev => ({
          ...prev,
          images: [...prev.images, placeBeside(prev.images, final, prev.images.find(image => image.id === source.id) ?? source)],
        }));
        const placedPayload: GenerationPlacedPayload = {
          mediaIds: [final.id],
          mediaType: 'video',
          modelLabel,
          ...(generation.modelId ? { modelId: generation.modelId } : {}),
        };
        onGenerationPlaced?.(placedPayload);
        runObserver?.onPlaced?.(placedPayload);
        const frameUrl = result.lastFrameUrl;
        if (existing?.kind !== 'completed' && isOriginatingDocumentOpen() && returnsLastFrame && frameUrl) {
          await downloadLastFrame(final.id, requestId, version, () => frameUrl);
        }
      } catch (error) {
        const unavailableTaskId = error instanceof SeedanceDraftTaskUnavailable ? requestId : undefined;
        const expiredRecovery = error instanceof SeedanceDraftTaskUnavailable && recoveryId !== undefined && error.confirmedRequestId === recoveryId;
        if (recoveryId && (expiredRecovery || error instanceof SeedanceRemoteJobFailed) && existing?.kind === 'submitting') {
          if (existing.restoredRequestId === recoveryId) saveTask({ kind: 'submitting' });
        } else if ((!requestId && error instanceof SeedanceDraftSubmissionRejected) || unavailableTaskId
          || (existing?.kind !== 'completed' && error instanceof SeedanceRemoteJobFailed)) {
          saveTask({ kind: 'rejected', requestId });
        }
        if (signal?.aborted) return;
        const uiMessage: UiMessage = unavailableTaskId && Date.now() < draft.expiresAt
          ? `${finalizer.providerLabel} no longer has this final video. You can render it again from the draft.`
          : expiredRecovery
            ? `That ${finalizer.providerLabel} task expired. Check ${finalizer.providerLabel} for another task before clearing the pending render.`
            : error instanceof Error ? error.message : { key: 'model.status.draftFailed' };
        const jobError = renderUiMessage(uiMessage, englishMessage);
        if (!remoteCompleted) setFalJobs(prev => prev.map(job => job.id === jobId ? {
          ...job, status: 'FAILED', error: jobError, updatedAt: Date.now(),
        } : job));
        runObserver?.onError?.(uiMessage);
        if (isOriginatingDocumentOpen()) setError(uiMessage);
      }
    });
    if (!locked && isOriginatingDocumentOpen()) fail('This draft render is already active.');
  }, [downloadLastFrame, getCanvasDocument, onGenerationPlaced, setError, setFalJobs, setState, updateImagesMetadata]);

  return { renderDraft, clearUnconfirmedRender, retryLastFrame, downloadingLastFrames };
};
