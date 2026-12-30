import { useMemo } from 'react';
import type { CanvasMediaType } from '../types';

export type UseKlingPromptMentionsArgs = {
  isKlingO3VideoModel: boolean;
  isKlingO3EditMode: boolean;
  isKlingV4VideoModel?: boolean;
  isKlingV45VideoModel?: boolean;
  isMuseVideo2Model?: boolean;
  isMultimodalReferenceMode: boolean; // Seedance and H3 share one image/video/audio mention UX.
  isFlux3ImageModel?: boolean;
  referenceOrderLabels: Record<string, string> | null;
  elementOrderLabels: Record<string, string> | null;
  referenceImageIds: string[];
  hasSingleImageSelected: boolean;
  primarySelectionMediaType: CanvasMediaType | null;
};

type UseKlingPromptMentionsResult = {
  klingPromptMentions: string[];
  klingReferenceCount: number;
};

const NO_MENTIONS: UseKlingPromptMentionsResult = { klingPromptMentions: [], klingReferenceCount: 0 };

export const buildPromptMentions = ({
  isKlingO3VideoModel,
  isKlingO3EditMode,
  isKlingV4VideoModel = false,
  isKlingV45VideoModel = false,
  isMuseVideo2Model = false,
  isMultimodalReferenceMode,
  isFlux3ImageModel = false,
  referenceOrderLabels,
  elementOrderLabels,
  referenceImageIds,
  hasSingleImageSelected,
  primarySelectionMediaType,
}: UseKlingPromptMentionsArgs): UseKlingPromptMentionsResult => {
  if (!isKlingO3VideoModel && !isKlingV4VideoModel && !isKlingV45VideoModel && !isMuseVideo2Model && !isMultimodalReferenceMode && !isFlux3ImageModel) return NO_MENTIONS;
  const labels = [
    ...Object.values(referenceOrderLabels ?? {}),
    ...Object.values(elementOrderLabels ?? {}).map(label => (label.startsWith('@') ? label : `@${label}`)),
  ];
  const mentions = [...new Set(labels.filter(Boolean))];
  const mentionsSourceVideo = isKlingO3VideoModel && isKlingO3EditMode && hasSingleImageSelected && primarySelectionMediaType === 'video'
    && mentions.length === 0 && referenceImageIds.length === 0;
  const klingPromptMentions = mentionsSourceVideo ? ['Video'] : mentions;
  const hasPrimaryImage = hasSingleImageSelected && primarySelectionMediaType === 'image';
  return { klingPromptMentions, klingReferenceCount: klingPromptMentions.length || referenceImageIds.length || (hasPrimaryImage ? 1 : 0) };
};

export const useKlingPromptMentions = ({
  isKlingO3VideoModel,
  isKlingO3EditMode,
  isKlingV4VideoModel,
  isKlingV45VideoModel,
  isMuseVideo2Model,
  isMultimodalReferenceMode,
  isFlux3ImageModel,
  referenceOrderLabels,
  elementOrderLabels,
  referenceImageIds,
  hasSingleImageSelected,
  primarySelectionMediaType,
}: UseKlingPromptMentionsArgs): UseKlingPromptMentionsResult => useMemo(() => buildPromptMentions({
  isKlingO3VideoModel, isKlingO3EditMode, isKlingV4VideoModel, isKlingV45VideoModel, isMuseVideo2Model, isMultimodalReferenceMode, isFlux3ImageModel,
  referenceOrderLabels, elementOrderLabels, referenceImageIds, hasSingleImageSelected, primarySelectionMediaType,
}), [
  elementOrderLabels, hasSingleImageSelected, isFlux3ImageModel, isKlingO3EditMode, isKlingO3VideoModel, isKlingV4VideoModel, isKlingV45VideoModel, isMuseVideo2Model,
  isMultimodalReferenceMode, primarySelectionMediaType, referenceImageIds, referenceOrderLabels,
]);
