import { useMemo } from 'react';
import type { CanvasMediaType } from '../types';

export type KlingReferenceHelpersInput = {
  labelReferences: boolean;
  primaryImageId?: string | null;
  primaryImageMediaType?: CanvasMediaType | null;
  includePrimaryImageAsReference?: boolean; // Lets Seedance reference mode skip auto-labeling the primary pick.
  referenceImageIds: string[];
  referenceVideoIds?: string[]; // Optional video refs for Seedance multimodal prompts.
  referenceAudioIds?: string[]; // Optional audio refs for Seedance multimodal prompts.
  labelElements?: boolean;
  elementImageIds?: string[];
  isEditMode?: boolean;
  sourceVideoId?: string | null;
  sourceVideoLabel?: string;
  videoReferenceOffset?: number;
  includeTailFrame?: boolean;
  tailImageId?: string | null;
  useUnderscoreFrameLabels?: boolean;
};

type ReferenceLabels = Record<string, string>;

export const buildReferenceOrderLabels = ({
  labelReferences,
  primaryImageId,
  primaryImageMediaType = null,
  includePrimaryImageAsReference = true,
  referenceImageIds,
  referenceVideoIds = [],
  referenceAudioIds = [],
  isEditMode = false,
  sourceVideoId = null,
  sourceVideoLabel = 'Video',
  videoReferenceOffset = 0,
  includeTailFrame = false,
  tailImageId = null,
  useUnderscoreFrameLabels = false,
}: KlingReferenceHelpersInput): ReferenceLabels | null => {
  if (!labelReferences) return null;
  if (useUnderscoreFrameLabels) {
    const labels: ReferenceLabels = {};
    if (primaryImageMediaType === 'image' && primaryImageId) {
      labels[primaryImageId] = '@image_1';
    }
    if (tailImageId && tailImageId !== primaryImageId) {
      labels[tailImageId] = '@image_2';
    }
    return Object.keys(labels).length > 0 ? labels : null;
  }
  const isPrimaryLabelled = includePrimaryImageAsReference && !isEditMode && primaryImageMediaType === 'image';
  const imageIds = new Set([
    ...(isPrimaryLabelled && primaryImageId ? [primaryImageId] : []),
    ...(includeTailFrame && tailImageId ? [tailImageId] : []),
    ...referenceImageIds,
  ]);
  const labels: ReferenceLabels = Object.fromEntries([
    ...[...imageIds].map((id, index) => [id, `@Image${index + 1}`]),
    ...referenceVideoIds.map((id, index) => [id, `@Video${index + 1 + videoReferenceOffset}`]),
    ...referenceAudioIds.map((id, index) => [id, `@Audio${index + 1}`]),
    ...(isEditMode && sourceVideoId ? [[sourceVideoId, sourceVideoLabel]] : []),
  ]);
  return Object.keys(labels).length > 0 ? labels : null;
};

export const buildElementOrderLabels = ({ labelElements = false, elementImageIds = [] }: Pick<KlingReferenceHelpersInput, 'labelElements' | 'elementImageIds'>): ReferenceLabels | null => (
  labelElements && elementImageIds.length > 0 ? Object.fromEntries(elementImageIds.map((id, index) => [id, `@Element${index + 1}`])) : null
);

const NO_IDS: string[] = [];

export const useKlingReferenceHelpers = ({
  labelReferences,
  primaryImageId,
  primaryImageMediaType,
  includePrimaryImageAsReference,
  referenceImageIds,
  referenceVideoIds = NO_IDS,
  referenceAudioIds = NO_IDS,
  labelElements,
  elementImageIds = NO_IDS,
  isEditMode,
  sourceVideoId,
  sourceVideoLabel,
  videoReferenceOffset,
  includeTailFrame,
  tailImageId,
  useUnderscoreFrameLabels,
}: KlingReferenceHelpersInput) => {
  const referenceOrderLabels = useMemo(() => buildReferenceOrderLabels({
    labelReferences, primaryImageId, primaryImageMediaType, includePrimaryImageAsReference, referenceImageIds, referenceVideoIds, referenceAudioIds,
    isEditMode, sourceVideoId, sourceVideoLabel, videoReferenceOffset, includeTailFrame, tailImageId, useUnderscoreFrameLabels,
  }), [includePrimaryImageAsReference, includeTailFrame, isEditMode, labelReferences, primaryImageId, primaryImageMediaType, referenceAudioIds, referenceImageIds, referenceVideoIds, sourceVideoId, sourceVideoLabel, tailImageId, useUnderscoreFrameLabels, videoReferenceOffset]);
  const elementOrderLabels = useMemo(() => buildElementOrderLabels({ labelElements, elementImageIds }), [elementImageIds, labelElements]);
  return { referenceOrderLabels, elementOrderLabels };
};
