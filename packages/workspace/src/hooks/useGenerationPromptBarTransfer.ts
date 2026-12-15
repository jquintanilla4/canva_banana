import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  isFalVideoModelId,
  isVideoNegativePromptModelId,
  normalizeFalModelId,
  type FalVideoModelId,
} from '../services/modelConfig';
import type { ApiProviderId, CanvasImage, FluxImageBoundingBox, GenerationInputs } from '../types';
import { getFlux3ImageSelectorModelId, normalizeFluxImageBoundingBoxes } from '../services/flux3ImageConfig';
import { cloneCameraSelection, EMPTY_CAMERA_SELECTION, type CameraSettingsSelection } from '../utils/cameraSettings';
import { getGenerationTransferBlockReason, resolveGenerationInputSelection } from '../utils/generationPromptBarTransfer';
import type { SelectionStateResult } from './useSelectionState';
import { useLocale } from '../localization/LocaleProvider';
import type { Translate } from '../../../localization/index.mjs';
import { isHappyWanVideoModel, resolveHappyWanSettings, type HappyWanPromptContext } from '../services/happyWanConfig';
import { resolveGenerationTransferModelId, restoreNanoBanana3Prompt } from '../utils/generationTransferSettings';

type TransferSelectionSetters = Pick<
  SelectionStateResult,
  | 'setSelectedImageIds'
  | 'setReferenceImageIds'
  | 'setReferenceVideoIds'
  | 'setReferenceAudioIds'
  | 'setSeedanceReferenceOrderIds'
  | 'setElementImageIds'
  | 'setVideoLastFrameImageId'
  | 'setSourceVideoId'
  | 'setSourceAudioId'
>; // Transfer restores every persisted canvas input role together.

interface UseGenerationPromptBarTransferArgs {
  displayedImages: CanvasImage[];
  providerAvailability: Readonly<Record<ApiProviderId, boolean>>;
  applyGenerationSettings: (generation: GenerationInputs) => boolean;
  selection: TransferSelectionSetters;
  setApiProvider: Dispatch<SetStateAction<ApiProviderId>>;
  setPrompt: Dispatch<SetStateAction<string>>;
  transferFluxImageLayout?: (regions: readonly FluxImageBoundingBox[], prompt: string) => void;
  setCameraSettings: Dispatch<SetStateAction<CameraSettingsSelection>>;
  setActiveEmbeddedPromptBarId: Dispatch<SetStateAction<string | null>>;
  setSelectedVideoPromptAreaId: Dispatch<SetStateAction<string | null>>;
  setVideoNegativePromptForModel: (modelId: FalVideoModelId, value: string) => void;
  setToastMessage: Dispatch<SetStateAction<string | null>>;
  resetEditContext: () => void;
  happyWanContext?: HappyWanPromptContext;
}

interface UseGenerationPromptBarTransferResult {
  handleMetadataToPromptBar: (imageId: string) => boolean;
  promptFocusRequestToken: number;
  restoredHappyWanAction?: 'extend';
  setRestoredHappyWan: (context?: HappyWanPromptContext) => void;
}

const buildTransferToastMessage = (
  missingInputCount: number,
  hasSavedEditStrokes: boolean,
  skippedNegativePrompt: boolean,
  t: Translate,
): string => {
  const warnings: string[] = [];
  if (missingInputCount > 0) warnings.push(t('transfer.inputsMissing', { count: missingInputCount }));
  if (hasSavedEditStrokes) warnings.push(t('transfer.strokesMissing'));
  if (skippedNegativePrompt) warnings.push(t('transfer.negativeMissing'));
  return warnings.length > 0
    ? t('transfer.partial', { warnings: warnings.join(' ') })
    : t('transfer.complete'); // One toaster summarizes every partial restore.
};

export const useGenerationPromptBarTransfer = ({
  displayedImages,
  providerAvailability,
  applyGenerationSettings,
  selection,
  setApiProvider,
  setPrompt,
  transferFluxImageLayout,
  setCameraSettings,
  setActiveEmbeddedPromptBarId,
  setSelectedVideoPromptAreaId,
  setVideoNegativePromptForModel,
  setToastMessage,
  resetEditContext,
  happyWanContext,
}: UseGenerationPromptBarTransferArgs): UseGenerationPromptBarTransferResult => {
  const { t } = useLocale();
  const [promptFocusRequestToken, setPromptFocusRequestToken] = useState(0);
  const [restoredHappyWan, setRestoredHappyWan] = useState<HappyWanPromptContext>();
  const restoredHappyWanAction = restoredHappyWan && happyWanContext?.prompt === restoredHappyWan.prompt
    && happyWanContext.modelId === restoredHappyWan.modelId && happyWanContext.sourceVideoId === restoredHappyWan.sourceVideoId
    ? 'extend' : undefined;
  useEffect(() => {
    if (restoredHappyWan && !restoredHappyWanAction) setRestoredHappyWan(undefined);
  }, [restoredHappyWan, restoredHappyWanAction]);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTransferToast = useCallback((message: string, durationMs: number) => {
    if (toastTimeoutRef.current !== null) {
      clearTimeout(toastTimeoutRef.current); // An earlier transfer must not cut this toast short.
    }
    setToastMessage(message);
    toastTimeoutRef.current = setTimeout(() => {
      toastTimeoutRef.current = null;
      setToastMessage(null);
    }, durationMs);
  }, [setToastMessage]);
  useEffect(() => () => {
    if (toastTimeoutRef.current !== null) {
      clearTimeout(toastTimeoutRef.current); // Never write toast state after unmount.
    }
  }, []);
  const {
    setSelectedImageIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setSeedanceReferenceOrderIds,
    setElementImageIds,
    setVideoLastFrameImageId,
    setSourceVideoId,
    setSourceAudioId,
  } = selection;

  const handleMetadataToPromptBar = useCallback((imageId: string): boolean => {
    const targetImage = displayedImages.find(image => image.id === imageId);
    const saved = targetImage?.metadata?.generation;
    if (!saved) {
      showTransferToast(t('transfer.noMetadata'), 2000);
      return false;
    }

    const generation = restoreNanoBanana3Prompt(saved);
    setCameraSettings(cloneCameraSelection(EMPTY_CAMERA_SELECTION)); // Saved prompts already include any camera prefix.
    setActiveEmbeddedPromptBarId(null);
    setPromptFocusRequestToken(token => token + 1);

    const requestedApiProvider: ApiProviderId = generation.provider === 'google' ? 'google' : 'fal';
    if (getGenerationTransferBlockReason(generation, providerAvailability) || !applyGenerationSettings(generation)) {
      setPrompt(generation.prompt);
      showTransferToast(t('transfer.unavailable'), 3500); // The toolbar already blocks this, so it only backstops a settings apply that fails late.
      return false;
    }

    const restoredSelection = resolveGenerationInputSelection(generation, displayedImages);
    const transferModelId = resolveGenerationTransferModelId(generation);
    setRestoredHappyWan(transferModelId && isHappyWanVideoModel(transferModelId) && restoredSelection.sourceVideoId
      && resolveHappyWanSettings(generation.falOptions?.happyWan, generation.modelId).action === 'extend'
      ? { prompt: generation.prompt, modelId: normalizeFalModelId(transferModelId), sourceVideoId: restoredSelection.sourceVideoId } : undefined);
    if (generation.kind === 'image_edit' || generation.kind === 'layerize') resetEditContext(); // Saved edits start from a clean neutral canvas context.
    setApiProvider(requestedApiProvider);
    setSelectedImageIds(restoredSelection.selectedImageIds);
    setReferenceImageIds(restoredSelection.referenceImageIds);
    setReferenceVideoIds(restoredSelection.referenceVideoIds);
    setReferenceAudioIds(restoredSelection.referenceAudioIds);
    setSeedanceReferenceOrderIds(restoredSelection.seedanceReferenceOrderIds);
    setElementImageIds(restoredSelection.elementImageIds);
    setVideoLastFrameImageId(restoredSelection.videoLastFrameImageId);
    setSourceVideoId(restoredSelection.sourceVideoId);
    setSourceAudioId(restoredSelection.sourceAudioId);
    setSelectedVideoPromptAreaId(null);

    const normalizedModelId = generation.provider === 'fal' ? normalizeFalModelId(generation.modelId) : undefined;
    if (transferFluxImageLayout && getFlux3ImageSelectorModelId(normalizedModelId)) {
      transferFluxImageLayout(normalizeFluxImageBoundingBoxes(generation.falOptions?.fluxImageBoundingBoxes), generation.prompt);
    } else {
      setPrompt(generation.prompt);
    }
    const savedNegativePrompt = generation.falOptions?.negativePrompt ?? '';
    const hasSavedNegativePrompt = savedNegativePrompt.trim().length > 0;
    let skippedNegativePrompt = false;
    if (normalizedModelId && isFalVideoModelId(normalizedModelId) && isVideoNegativePromptModelId(normalizedModelId)) {
      setVideoNegativePromptForModel(normalizedModelId, savedNegativePrompt); // Only models owning a bucket may overwrite it, never a shared fallback.
    } else {
      skippedNegativePrompt = hasSavedNegativePrompt; // Other settings and inputs still load when this field cannot.
    }

    showTransferToast(buildTransferToastMessage(
      restoredSelection.missingInputCount,
      Boolean(generation.editPaths?.length),
      skippedNegativePrompt,
      t,
    ), 3500);
    return true;
  }, [
    applyGenerationSettings,
    displayedImages,
    providerAvailability,
    resetEditContext,
    setActiveEmbeddedPromptBarId,
    setApiProvider,
    setCameraSettings,
    setElementImageIds,
    setPrompt,
    transferFluxImageLayout,
    setReferenceAudioIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setSeedanceReferenceOrderIds,
    setSelectedImageIds,
    setSelectedVideoPromptAreaId,
    setSourceAudioId,
    setSourceVideoId,
    showTransferToast,
    t,
    setVideoLastFrameImageId,
    setVideoNegativePromptForModel,
  ]);

  return { handleMetadataToPromptBar, promptFocusRequestToken, restoredHappyWanAction, setRestoredHappyWan };
};
