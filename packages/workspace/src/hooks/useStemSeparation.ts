import { useCallback, useRef, useState } from 'react';
import { loadCanvasAudio } from '../services/canvasMediaItems';
import { getFalApiErrorMessage } from '../services/fal/errors';
import { separateAudioStemsWithFal, type SeparateStemsFalOptions, type SeparateStemsFalResult } from '../services/fal/stemSeparation';
import { discardToolResult } from '../services/mediaToolOperations';
import type { StemSeparationSettings } from '../services/stemSeparationConfig';
import { MediaClipError } from '../services/videoTrimExport';
import { getWorkspaceSignal } from '../services/workspaceSession';
import type { CanvasAudioStem, CanvasImage } from '../types';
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

export type SeparateStemsItemOptions = {
  settings: StemSeparationSettings;
  prompt?: string;
  signal?: AbortSignal;
  observer?: Pick<GenerationRunObserver, 'onPlaced' | 'onError'>;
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
  separateStems = separateAudioStemsWithFal,
}: UseStemSeparationInput) => {
  const countsRef = useRef(new Map<string, number>());
  const [separatingIds, setSeparatingIds] = useState<ReadonlySet<string>>(() => new Set());

  const updateCount = useCallback((id: string, delta: number) => {
    const next = (countsRef.current.get(id) ?? 0) + delta;
    if (next <= 0) countsRef.current.delete(id);
    else countsRef.current.set(id, next);
    setSeparatingIds(new Set(countsRef.current.keys()));
  }, []);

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

    updateCount(id, 1);
    const loaded: CanvasImage[] = [];
    try {
      const result = await separateStems(source.file, {
        mediaType: source.mediaType,
        settings,
        prompt: effectivePrompt,
        durationSeconds: getMediaDurationSeconds(source),
        abortSignal: combinedSignal,
      });
      combinedSignal.throwIfAborted();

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
      if (!combinedSignal.aborted) observer?.onError?.(describeStemError(error));
      throw error;
    } finally {
      updateCount(id, -1);
    }
  }, [getCanvasDocument, separateStems, setState, updateCount]);

  return { separateItemStems, separatingIds };
};
