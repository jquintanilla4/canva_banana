import type { ApiProviderId, CanvasImage, CanvasMediaType } from '../types';
import type { useFalSettings } from '../hooks/useFalSettings';
import type { useSelectionState } from '../hooks/useSelectionState';
import { getModelUiCapabilities } from './modelCapabilities';
import { CRYSTAL_UPSCALER_MODEL_ID, getFalModelLabel, isRecraftV4ProModel, SEEDVR_UPSCALER_MODEL_ID } from './modelConfig';
import { getSeedance2VolcengineModelCapabilities } from './volcengineModels';

export type CanvasPromptMode = 'image' | 'video';
type CanvasMediaRole = 'selected' | 'primary' | 'reference' | 'tail' | 'element' | 'source';

type CanvasPromptTarget = {
  modelId: string;
  modelLabel: string;
  provider: string;
  mode: string;
  capabilities: string[];
  promptHint: string;
};

export type CanvasPromptContext = {
  prompt: string;
  mode: CanvasPromptMode;
  targets: { image: CanvasPromptTarget; video?: CanvasPromptTarget };
  media: { id: string; mediaType: CanvasMediaType; prompt: string; roles: CanvasMediaRole[] }[];
  mediaCount: number;
};

export type CanvasPromptSnapshot = { context: CanvasPromptContext; documentVersion: number; originalPrompt: string };
export type CanvasPromptDraft = { mode: CanvasPromptMode; text: string };
export type CanvasPromptProposal = { kind: 'prompt'; drafts: CanvasPromptDraft[] };
export type CanvasPromptAgent = {
  capture: () => CanvasPromptSnapshot;
  apply: (snapshot: CanvasPromptSnapshot, draft: CanvasPromptDraft) => 'applied' | 'mode' | 'changed';
};

type FalSettings = Pick<ReturnType<typeof useFalSettings>,
  'falImageModelId' | 'falVideoModelId' | 'isVideoMode' | 'klingVariant' | 'klingO3Variant' | 'klingV4Variant'
  | 'veo31Variant' | 'wan27VideoVariant' | 'miniMaxH3Variant' | 'flux3Variant' | 'seedance2Variant'
  | 'seedance25Variant' | 'seedance2VolcengineModel'>;

type AgentSelection = Pick<ReturnType<typeof useSelectionState>,
  'selectedImageIds' | 'primaryImageId' | 'referenceImageIds' | 'referenceVideoIds' | 'referenceAudioIds'
  | 'videoLastFrameImageId' | 'elementImageIds' | 'sourceVideoId' | 'sourceAudioId'>;

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';

export const parseCanvasPromptProposal = (value: unknown): CanvasPromptProposal | null => {
  if (!isRecord(value) || value.kind !== 'prompt' || !Array.isArray(value.drafts)
    || value.drafts.length < 1 || value.drafts.length > 2) return null;
  const drafts: CanvasPromptDraft[] = [];
  for (const candidate of value.drafts) {
    if (!isRecord(candidate) || (candidate.mode !== 'image' && candidate.mode !== 'video')
      || typeof candidate.text !== 'string' || !candidate.text.trim() || candidate.text.length > 12_000
      || drafts.some(draft => draft.mode === candidate.mode)) return null;
    drafts.push({ mode: candidate.mode, text: candidate.text.trim() });
  }
  return { kind: 'prompt', drafts };
};

export const createCanvasPromptSnapshot = ({ prompt, document, provider, fal, selection }: {
  prompt: string;
  document: { version: number; images: readonly CanvasImage[] };
  provider: ApiProviderId;
  fal: FalSettings;
  selection: AgentSelection;
}): CanvasPromptSnapshot => {
  const roleGroups: [CanvasMediaRole, readonly (string | null)[]][] = [
    ['primary', [selection.primaryImageId]],
    ['tail', [selection.videoLastFrameImageId]],
    ['source', [selection.sourceVideoId, selection.sourceAudioId]],
    ['reference', [...selection.referenceImageIds, ...selection.referenceVideoIds, ...selection.referenceAudioIds]],
    ['element', selection.elementImageIds],
    ['selected', selection.selectedImageIds],
  ];
  const items = new Map(document.images.map(image => [image.id, image]));
  const roles = new Map<string, CanvasMediaRole[]>();
  for (const [role, ids] of roleGroups) {
    for (const id of new Set(ids)) {
      if (!id || !items.has(id)) continue;
      const entry = roles.get(id);
      if (entry) entry.push(role);
      else roles.set(id, [role]);
    }
  }
  const media = Array.from(roles).slice(0, 32).flatMap(([id, itemRoles]) => {
    const item = items.get(id);
    return item ? [{
      id, mediaType: item.mediaType, roles: itemRoles,
      prompt: (item.metadata?.generation?.prompt ?? item.metadata?.prompt ?? '').slice(0, 1000),
    }] : [];
  });
  const hasPrimaryImage = media.some(item => item.mediaType === 'image' && item.roles.includes('primary'));
  const image = getModelUiCapabilities(fal.falImageModelId);
  const upscale = provider === 'fal' && (fal.falImageModelId === CRYSTAL_UPSCALER_MODEL_ID || fal.falImageModelId === SEEDVR_UPSCALER_MODEL_ID);
  const takesImage = hasPrimaryImage && (provider === 'google' || !isRecraftV4ProModel(fal.falImageModelId));
  const imageModelId = provider === 'google' ? 'gemini-2.5-flash-image' : fal.falImageModelId;
  const imageTarget: CanvasPromptTarget = {
    modelId: imageModelId,
    modelLabel: provider === 'google' ? 'Google Gemini' : getFalModelLabel(fal.falImageModelId),
    provider: provider === 'google' ? provider : image.provider,
    mode: upscale ? 'upscale' : takesImage ? 'image-edit' : 'text-to-image',
    capabilities: provider === 'fal' && image.showNegativePrompt ? ['supportsNegativePrompt'] : [],
    promptHint: provider === 'fal' ? image.promptPlaceholder ?? '' : '',
  };
  const video = getModelUiCapabilities(fal.falVideoModelId, {
    ...fal,
    hasActivePrimaryImage: hasPrimaryImage,
    hasPrimarySelection: Boolean(selection.primaryImageId),
  });
  const usesSeedanceProviderModel = video.provider === 'volcengine' || video.provider === 'tokenhub';
  const videoFlags = video.selection;
  const hasTailFrame = media.some(item => item.mediaType === 'image' && item.roles.includes('tail'));
  const videoMode = () => {
    if (videoFlags.veo31ExtendMode) return 'video-extension';
    if (videoFlags.flux3KeyframesMode) return 'keyframes-to-video';
    if (videoFlags.flux3FflfMode || videoFlags.seedance15FflfMode || (video.supportsTailFrame && hasTailFrame)) return 'first-last-frame-to-video';
    if (videoFlags.klingV4EditMode || videoFlags.klingO3VideoInputMode || videoFlags.wan27EditMode) return 'video-edit';
    if (videoFlags.multimodalReferenceMode || videoFlags.wan27ReferenceMode || videoFlags.klingO3ReferenceMode) return 'reference-to-video';
    if (media.some(item => item.mediaType === 'video' && item.roles.includes('source'))) return 'video-input';
    return hasPrimaryImage ? 'image-to-video' : 'text-to-video';
  };
  const videoTarget: CanvasPromptTarget = {
    modelId: usesSeedanceProviderModel ? fal.seedance2VolcengineModel : fal.falVideoModelId,
    modelLabel: usesSeedanceProviderModel ? getSeedance2VolcengineModelCapabilities(fal.seedance2VolcengineModel).label : getFalModelLabel(fal.falVideoModelId),
    provider: video.provider,
    mode: videoMode(),
    capabilities: [
      ...Object.entries(video.selection).filter(([, enabled]) => enabled).map(([name]) => name),
      ...(video.supportsTailFrame ? ['supportsTailFrame'] : []),
      ...(video.showNegativePrompt ? ['supportsNegativePrompt'] : []),
    ],
    promptHint: video.promptPlaceholder ?? '',
  };
  return {
    documentVersion: document.version,
    originalPrompt: prompt,
    context: {
      prompt: prompt.slice(0, 12_000),
      mode: provider === 'fal' && fal.isVideoMode ? 'video' : 'image',
      targets: { image: imageTarget, ...(provider === 'fal' ? { video: videoTarget } : {}) },
      media,
      mediaCount: document.images.length,
    },
  };
};

export const checkCanvasPromptDraft = (
  captured: CanvasPromptSnapshot, current: CanvasPromptSnapshot, draft: CanvasPromptDraft,
): 'ready' | 'mode' | 'changed' => {
  if (captured.documentVersion !== current.documentVersion || captured.originalPrompt !== current.originalPrompt) return 'changed';
  if (current.context.mode !== draft.mode) return 'mode';
  const target = captured.context.targets[draft.mode];
  if (!target || JSON.stringify(target) !== JSON.stringify(current.context.targets[draft.mode])
    || JSON.stringify(captured.context.media) !== JSON.stringify(current.context.media)) return 'changed';
  return 'ready';
};
