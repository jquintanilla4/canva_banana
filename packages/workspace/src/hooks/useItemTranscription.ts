import { useCallback, useRef, useState } from 'react';
import type { CanvasImage, CanvasTranscript } from '../types';
import { transcribeMediaWithFal, type TranscribeOptions } from '../services/fal/transcribe';
import { resolveTranscriptLanguage } from '../services/transcript';

type CanvasDocument = { version: number; images: readonly CanvasImage[] };

export type TranscribeItemOptions = { language?: string | null };

export type TranscribeItemResult = { transcript: CanvasTranscript; charged: boolean; stored: boolean };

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

const removeFromSet = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const next = new Set(set);
  next.delete(id);
  return next;
};

export const useItemTranscription = ({ getCanvasDocument, updateImagesMetadata, transcribe = transcribeMediaWithFal }: UseItemTranscriptionInput) => {
  const running = useRef(new Map<string, Promise<TranscribeItemResult>>());
  const [transcribingIds, setTranscribingIds] = useState<ReadonlySet<string>>(() => new Set());

  const transcribeItem = useCallback((id: string, options: TranscribeItemOptions = {}): Promise<TranscribeItemResult> => {
    const { images, version } = getCanvasDocument();
    const item = images.find(image => image.id === id);
    if (!isTranscribableItem(item)) return Promise.reject(new Error('Only video and audio items can be transcribed.'));
    if (item.metadata?.transcript) return Promise.resolve({ transcript: item.metadata.transcript, charged: false, stored: true });
    const inFlight = running.current.get(id);
    if (inFlight) return inFlight;

    const language = resolveTranscriptLanguage(options.language, item.metadata?.generation?.prompt ?? item.metadata?.prompt);
    const job = transcribe(item.file, { language, durationSeconds: getMediaDurationSeconds(item) })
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
      .finally(() => {
        running.current.delete(id);
        setTranscribingIds(current => removeFromSet(current, id));
      });
    running.current.set(id, job);
    setTranscribingIds(current => new Set(current).add(id));
    return job;
  }, [getCanvasDocument, transcribe, updateImagesMetadata]);

  return { transcribeItem, transcribingIds };
};
