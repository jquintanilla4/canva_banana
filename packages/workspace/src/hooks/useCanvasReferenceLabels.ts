import { useMemo } from 'react';
import { useKlingReferenceHelpers, type KlingReferenceHelpersInput } from './useKlingReferenceHelpers';
import type { ModelUiSelectionFlags } from '../services/modelCapabilities';
import { hasImageOrVideoPromptMentions } from '../utils/seedancePromptMentions';

type UseCanvasReferenceLabelsArgs = {
  capabilitySelection: ModelUiSelectionFlags;
  klingSuggestionsEnabled: boolean;
  isKlingO3VideoModel: boolean;
  prompt: string;
  effectiveSeedanceReferenceImageIds: string[];
  effectiveSeedanceReferenceVideoIds: string[];
  effectiveSeedanceReferenceAudioIds: string[];
  referenceImageIds: string[];
  referenceVideoIds: string[];
  referenceAudioIds: string[];
  elementImageIds: string[];
  primaryImageId: string | null;
  primarySelectionMediaType: 'image' | 'video' | 'audio' | null;
  sourceVideoId: string | null;
  videoLastFrameImageId: string | null;
  flux3CanvasLabels: Record<string, string>;
};

export const getReferenceLabelRules = (
  selection: ModelUiSelectionFlags, { suggestionsEnabled, labelElements }: { suggestionsEnabled: boolean; labelElements: boolean },
): Omit<KlingReferenceHelpersInput, 'referenceImageIds'> => {
  const usesSourceVideo = selection.happyWanAction === 'edit' || selection.happyWanAction === 'extend';
  return {
    labelReferences: suggestionsEnabled || selection.wan27ReferenceMode,
    includePrimaryImageAsReference: !selection.klingO3ReferenceMode && !selection.multimodalReferenceMode && !selection.wan27ReferenceMode,
    labelElements,
    isEditMode: usesSourceVideo || selection.klingO3VideoInputMode || selection.klingV4EditMode || selection.museVideo2ContinueMode,
    sourceVideoLabel: usesSourceVideo || selection.klingV4EditMode || selection.museVideo2ContinueMode ? '@Video1' : 'Video',
    videoReferenceOffset: usesSourceVideo ? 1 : 0,
    includeTailFrame: selection.flux3FflfMode || selection.klingV45Mode,
    useUnderscoreFrameLabels: selection.klingV45Mode,
  };
};

export function useCanvasReferenceLabels({
  capabilitySelection,
  klingSuggestionsEnabled,
  isKlingO3VideoModel,
  prompt,
  effectiveSeedanceReferenceImageIds,
  effectiveSeedanceReferenceVideoIds,
  effectiveSeedanceReferenceAudioIds,
  referenceImageIds,
  referenceVideoIds,
  referenceAudioIds,
  elementImageIds,
  primaryImageId,
  primarySelectionMediaType,
  sourceVideoId,
  videoLastFrameImageId,
  flux3CanvasLabels,
}: UseCanvasReferenceLabelsArgs) {
  const isMultimodalReferenceMode = capabilitySelection.multimodalReferenceMode;
  const usesMergedReferences = isMultimodalReferenceMode || capabilitySelection.museVideo2ContinueMode;
  const hasKlingV4ReferenceInputs = capabilitySelection.klingV4GenerateMode && (
    referenceImageIds.length > 0 || referenceVideoIds.length > 0
    || effectiveSeedanceReferenceImageIds.length > 1 || effectiveSeedanceReferenceVideoIds.length > 0
    || hasImageOrVideoPromptMentions(prompt)
  ); // A lone still is a first frame until references or prompt mentions select reference generation.
  const {
    referenceOrderLabels: klingReferenceOrderLabels,
    elementOrderLabels: klingElementOrderLabels,
  } = useKlingReferenceHelpers({
    ...getReferenceLabelRules(capabilitySelection, { suggestionsEnabled: klingSuggestionsEnabled, labelElements: isKlingO3VideoModel }),
    primaryImageId,
    primaryImageMediaType: primarySelectionMediaType,
    referenceImageIds: usesMergedReferences ? effectiveSeedanceReferenceImageIds : referenceImageIds,
    referenceVideoIds: usesMergedReferences ? effectiveSeedanceReferenceVideoIds : referenceVideoIds,
    referenceAudioIds: usesMergedReferences ? effectiveSeedanceReferenceAudioIds : referenceAudioIds,
    elementImageIds,
    sourceVideoId,
    tailImageId: videoLastFrameImageId,
  });

  const canvasElementImageIds = useMemo(() => Array.from(new Set(elementImageIds)), [elementImageIds]);
  const seedance2ReferenceAssetCount = effectiveSeedanceReferenceImageIds.length + effectiveSeedanceReferenceVideoIds.length + effectiveSeedanceReferenceAudioIds.length; // Seedance reference mode treats selected media as effective refs too.
  const canvasReferenceOrderLabels = useMemo(() => ({
    ...(klingReferenceOrderLabels ?? {}),
    ...flux3CanvasLabels,
  }), [flux3CanvasLabels, klingReferenceOrderLabels]);
  const canvasElementOrderLabels = useMemo(() => ({ ...(klingElementOrderLabels ?? {}) }), [klingElementOrderLabels]);
  const canvasReferenceImageIds = useMemo(() => (
    Array.from(new Set(usesMergedReferences ? effectiveSeedanceReferenceImageIds : referenceImageIds))
  ), [effectiveSeedanceReferenceImageIds, referenceImageIds, usesMergedReferences]);
  const canvasReferenceVideoIds = useMemo(() => (
    Array.from(new Set(usesMergedReferences ? effectiveSeedanceReferenceVideoIds : referenceVideoIds))
  ), [effectiveSeedanceReferenceVideoIds, referenceVideoIds, usesMergedReferences]);
  const canvasReferenceAudioIds = useMemo(() => (
    Array.from(new Set(usesMergedReferences ? effectiveSeedanceReferenceAudioIds : referenceAudioIds))
  ), [effectiveSeedanceReferenceAudioIds, referenceAudioIds, usesMergedReferences]);

  return {
    klingReferenceOrderLabels,
    klingElementOrderLabels,
    hasKlingV4ReferenceInputs,
    seedance2ReferenceAssetCount,
    canvasElementImageIds,
    canvasReferenceOrderLabels,
    canvasElementOrderLabels,
    canvasReferenceImageIds,
    canvasReferenceVideoIds,
    canvasReferenceAudioIds,
  };
}
