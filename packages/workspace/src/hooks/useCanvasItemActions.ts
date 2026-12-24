import { useCallback, useMemo } from 'react';
import type { UiMessage } from '../localization/uiMessage';
import type { ModelOptionMapper } from '../services/nodeGraph/nodePresentation';
import type { SeedanceFinalResolution } from '../services/seedanceDraft/draft';
import type { StemSeparationSettings } from '../services/stemSeparationConfig';
import type { CanvasImage } from '../types';
import { setImagesFavorite } from '../utils/favorites';
import type { CommitOverrides } from './useCanvasHistory';
import type { StemSeparationProgress } from './useStemSeparation';

export type SeparateStemsActionResult = { ok: true } | { ok: false; error: UiMessage };

type CanvasItemHandlers = {
  onImageOrderChange: (id: string, direction: 'up' | 'down') => void;
  onEditSvg?: (image: CanvasImage) => void;
  onStartCrop: (imageId: string) => void;
  onStartTransform: (imageId: string) => void;
  onImagePromptCopy: (imageId: string) => void;
  onMetadataToPromptBar: (imageId: string) => void;
  getMetadataTransferBlockReason?: (imageId: string) => string | null;
  onImageDuplicate: (imageId: string) => void;
  onOpenInNodes?: (imageId: string) => void;
  onRerunGeneration: (imageId: string) => void;
  onRenderSeedanceDraft?: (imageId: string, resolution: SeedanceFinalResolution, recoveryId?: string) => void;
  onClearUnconfirmedSeedanceRender?: (imageId: string, resolution: SeedanceFinalResolution) => void;
  onRetryVolcengineLastFrame?: (imageId: string) => void;
  downloadingLastFrames?: ReadonlySet<string>;
  transcribingIds?: ReadonlySet<string>;
  onTranscribeItem?: (imageId: string) => void;
  separatingStemIds?: ReadonlySet<string>;
  stemProgressByItemId?: ReadonlyMap<string, StemSeparationProgress>;
  onSeparateStems?: (imageId: string, settings: StemSeparationSettings) => void | Promise<SeparateStemsActionResult>;
  mapStemModels?: ModelOptionMapper;
};

export type CanvasItemActions = CanvasItemHandlers & {
  onToggleFavorite: (imageId: string) => void;
  onSetFavorites: (imageIds: readonly string[], isFavorite: boolean) => void;
};

type CanvasItemActionsArgs = CanvasItemHandlers & {
  images: CanvasImage[];
  setLiveImages: (images: CanvasImage[] | null) => void;
  commit: (overrides?: CommitOverrides) => void;
};

export function useCanvasItemActions({
  images, setLiveImages, commit,
  onImageOrderChange, onEditSvg, onStartCrop, onStartTransform, onImagePromptCopy, onMetadataToPromptBar, getMetadataTransferBlockReason,
  onImageDuplicate, onOpenInNodes, onRerunGeneration, onRenderSeedanceDraft, onClearUnconfirmedSeedanceRender, onRetryVolcengineLastFrame,
  downloadingLastFrames, transcribingIds, onTranscribeItem, separatingStemIds, stemProgressByItemId, onSeparateStems, mapStemModels,
}: CanvasItemActionsArgs): CanvasItemActions {
  const onSetFavorites = useCallback((imageIds: readonly string[], isFavorite: boolean) => {
    const updatedImages = setImagesFavorite(images, new Set(imageIds), isFavorite);
    setLiveImages(updatedImages);
    commit({ images: updatedImages });
  }, [commit, images, setLiveImages]);
  const onToggleFavorite = useCallback((imageId: string) => {
    onSetFavorites([imageId], images.find(image => image.id === imageId)?.isFavorite !== true);
  }, [images, onSetFavorites]);

  return useMemo(() => ({
    onImageOrderChange, onEditSvg, onStartCrop, onStartTransform, onImagePromptCopy, onMetadataToPromptBar, getMetadataTransferBlockReason,
    onImageDuplicate, onToggleFavorite, onSetFavorites, onOpenInNodes, onRerunGeneration, onRenderSeedanceDraft, onClearUnconfirmedSeedanceRender,
    onRetryVolcengineLastFrame, downloadingLastFrames, transcribingIds, onTranscribeItem, separatingStemIds, stemProgressByItemId, onSeparateStems, mapStemModels,
  }), [
    downloadingLastFrames, getMetadataTransferBlockReason, mapStemModels, onClearUnconfirmedSeedanceRender, onEditSvg, onImageDuplicate, onImageOrderChange,
    onImagePromptCopy, onMetadataToPromptBar, onOpenInNodes, onRenderSeedanceDraft, onRerunGeneration, onRetryVolcengineLastFrame,
    onSeparateStems, onSetFavorites, onStartCrop, onStartTransform, onToggleFavorite, onTranscribeItem, separatingStemIds, stemProgressByItemId, transcribingIds,
  ]);
}
