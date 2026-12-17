import { useCallback, useRef, useState } from 'react';
import type { CanvasImage, CanvasTranscript } from '../types';
import { transcribeMediaWithFal, type TranscribeOptions } from '../services/fal/transcribe';
import { resolveTranscriptLanguage } from '../services/transcript';

type CanvasDocument = { version: number; images: readonly CanvasImage[] };

export type TranscribeItemOptions = { language?: string | null; signal?: AbortSignal };

export type TranscribeItemResult = { transcript: CanvasTranscript; charged: boolean; stored: boolean };

export type TranscribeItem = (id: string, options?: TranscribeItemOptions) => Promise<TranscribeItemResult>;

type UseItemTranscriptionInput = {
  getCanvasDocument: () => CanvasDocument;
  updateImagesMetadata: (update: (metadata: CanvasImage['metadata'], image: CanvasImage) => CanvasImage['metadata']) => void;
  transcribe?: (file: File, options: TranscribeOptions) => Promise<CanvasTranscript>;
};

export const isTranscribableItem = (item: CanvasImage | undefined): item is CanvasImage => item?.mediaType === 'video' || item?.mediaType === 'audio';

export const getMediaDurationSeconds = (item: CanvasImage): number | undefined => {
  const elementDuration = item.element instanceof HTMLMediaElement ? item.element.duration : undefined;
  const duration = item.audioDuration ?? item.videoDuration ?? elementDuration;
  return duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration : undefined;
};

type SharedJob = { result: Promise<TranscribeItemResult>; waiting: number; stop: () => void };

const waitForJob = (job: SharedJob, signal: AbortSignal | undefined): Promise<TranscribeItemResult> => {
  job.waiting += 1;
  if (!signal) return job.result;
  return new Promise((resolve, reject) => {
    const leave = () => {
      reject(signal.reason);
      job.waiting -= 1;
      if (job.waiting === 0) job.stop();
    };
    signal.addEventListener('abort', leave, { once: true });
    void job.result.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
  });
};

const removeFromSet = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const next = new Set(set);
  next.delete(id);
  return next;
};

export const useItemTranscription = ({ getCanvasDocument, updateImagesMetadata, transcribe = transcribeMediaWithFal }: UseItemTranscriptionInput) => {
  const running = useRef(new Map<string, SharedJob>());
  const [transcribingIds, setTranscribingIds] = useState<ReadonlySet<string>>(() => new Set());

  const transcribeItem = useCallback((id: string, options: TranscribeItemOptions = {}): Promise<TranscribeItemResult> => {
    const { images, version } = getCanvasDocument();
    const item = images.find(image => image.id === id);
    if (!isTranscribableItem(item)) return Promise.reject(new Error('Only video and audio items can be transcribed.'));
    if (item.metadata?.transcript) return Promise.resolve({ transcript: item.metadata.transcript, charged: false, stored: true });
    const { language: chosenLanguage, signal } = options;
    if (signal?.aborted) return Promise.reject(signal.reason);
    const inFlight = running.current.get(id);
    if (inFlight) return waitForJob(inFlight, signal);

    const controller = new AbortController();
    const language = resolveTranscriptLanguage(chosenLanguage, item.metadata?.generation?.prompt ?? item.metadata?.prompt);
    const result = transcribe(item.file, { language, durationSeconds: getMediaDurationSeconds(item), abortSignal: controller.signal })
      .then(transcript => {
        const current = getCanvasDocument();
        const stored = current.version === version && current.images.some(image => image.id === id && image.file === item.file);
        if (stored) {
          updateImagesMetadata((metadata, image) => (image.id === id && image.file === item.file
            ? { ...(metadata ?? { source: 'imported' }), transcript }
            : metadata));
        }
        return { transcript, charged: true, stored };
      })
      .finally(() => forget());
    const forget = () => {
      if (running.current.get(id) !== job) return;
      running.current.delete(id);
      setTranscribingIds(current => removeFromSet(current, id));
    };
    const job: SharedJob = {
      result,
      waiting: 0,
      stop: () => {
        forget();
        controller.abort();
      },
    };
    running.current.set(id, job);
    setTranscribingIds(current => new Set(current).add(id));
    return waitForJob(job, signal);
  }, [getCanvasDocument, transcribe, updateImagesMetadata]);

  return { transcribeItem, transcribingIds };
};
