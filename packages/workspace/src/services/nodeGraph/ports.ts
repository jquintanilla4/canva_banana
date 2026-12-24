import type { CanvasMediaType, VideoModelInputProfile } from '../../types';
import { getFlux3ModePolicy } from '../../utils/flux3';
import { SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT } from '../../utils/seedance25References';
import {
  SEEDANCE_REFERENCE_TOTAL_FILE_LIMIT,
  getSeedance2VolcengineExtendReferenceLimits,
  getSeedance2VolcengineReferenceLimits,
} from '../../utils/seedanceReferences';
import type { GenerationTransferOptions } from '../../utils/generationTransferSettings';
import { isKlingV4VideoModel } from '../klingV4Config';
import { isMuseVideo2Model } from '../museVideo2Config';
import {
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  isRecraftV4ProModel,
  isSeedance2VideoModel,
  isVolcengineSeedance2VideoModel,
} from '../modelConfig';
import { getModelReferenceCapabilities } from '../modelReferenceCapabilities';
import { isNanoBanana3Model, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import { getVideoModelInputProfile } from '../videoModelInputProfiles';
import { isUpscalerModel } from './recipeOptions';
import type { GraphNode, MediaToolKind, NodeInputPortId, NodePortType, NodeRecipe, ProducingNode } from './types';

export type NodePortTypeLimits = Partial<Record<NodePortType, number>>;

export type NodePortSpec = {
  id: NodeInputPortId;
  accepts: readonly NodePortType[];
  max: number;
  maxByType?: NodePortTypeLimits;
  required: boolean;
  labelKey: `nodes.port.${NodeInputPortId}`;
};

const MEDIA_TYPES: readonly CanvasMediaType[] = ['image', 'video', 'audio'];
const AI_TEXT_PICTURE_LIMIT = 4;
const AUTO_DOWNLOAD_WIRE_LIMIT = 16;

const singlePort = (id: NodeInputPortId, accepts: NodePortType, required = false): NodePortSpec => ({
  id, accepts: [accepts], max: 1, required, labelKey: `nodes.port.${id}`,
});

const mediaPort = (id: NodeInputPortId, limits: NodePortTypeLimits, total = Number.POSITIVE_INFINITY): NodePortSpec[] => {
  const accepts = MEDIA_TYPES.filter(type => (limits[type] ?? 0) > 0);
  const sum = accepts.reduce((count, type) => count + (limits[type] ?? 0), 0);
  return accepts.length === 0 ? [] : [{
    id,
    accepts,
    max: Math.min(sum, total),
    maxByType: Object.fromEntries(accepts.map(type => [type, limits[type]])),
    required: false,
    labelKey: `nodes.port.${id}`,
  }];
};

const PROMPT_PORT = singlePort('prompt', 'text');

const requireFirstMediaPort = (ports: readonly NodePortSpec[]): NodePortSpec[] => (
  ports.map((port, index) => (index === 0 ? { ...port, required: true } : port))
);

const hasRole = (profile: VideoModelInputProfile, role: 'primary' | 'tail' | 'reference' | 'element'): boolean => (
  [profile.defaultImageRole, profile.shiftImageRole, profile.altImageRole].includes(role)
);

const getReferenceTotalLimit = (modelId: string, options: GenerationTransferOptions): number | undefined => {
  if (modelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID || modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) return SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT;
  if (modelId === MINIMAX_H3_VIDEO_MODEL_ID) return SEEDANCE_REFERENCE_TOTAL_FILE_LIMIT;
  if (!isSeedance2VideoModel(modelId)) return undefined;
  if (!isVolcengineSeedance2VideoModel(modelId)) return getSeedance2VolcengineReferenceLimits().total;
  const model = options.seedance2VolcengineModel ?? 'standard';
  return options.seedance2Variant === 'extend'
    ? getSeedance2VolcengineExtendReferenceLimits(model).total
    : getSeedance2VolcengineReferenceLimits(model).total;
};

const getFlux3VideoPorts = (options: GenerationTransferOptions): NodePortSpec[] => {
  const policy = getFlux3ModePolicy(options.flux3Variant);
  switch (policy.inputKind) {
    case 'first-last-images': return [singlePort('start', 'image', true), singlePort('end', 'image', true)];
    case 'keyframe-images': return requireFirstMediaPort(mediaPort('references', { image: policy.maxImages }));
    case 'source-video': return [singlePort('sourceVideo', 'video', true)];
    default: return [singlePort('start', 'image')];
  }
};

const getKlingV4Ports = (options: GenerationTransferOptions, profile: VideoModelInputProfile): NodePortSpec[] => (
  options.klingV4Variant === 'edit'
    ? [singlePort('sourceVideo', 'video', true), ...mediaPort('references', { image: profile.maxImages })]
    : [
      singlePort('start', 'image'),
      singlePort('end', 'image'),
      ...mediaPort('references', { image: profile.maxImages, video: profile.maxVideos }),
    ]
);

const getMuseVideo2Ports = (options: GenerationTransferOptions, profile: VideoModelInputProfile): NodePortSpec[] => (
  options.museVideo2Variant === 'continue'
    ? [singlePort('sourceVideo', 'video', true), ...mediaPort('references', { image: profile.maxImages, audio: profile.maxAudios })]
    : [
      singlePort('start', 'image'),
      ...mediaPort('references', { image: profile.maxImages, video: profile.maxVideos, audio: profile.maxAudios }),
    ]
);

const getProfilePorts = (
  modelId: string,
  options: GenerationTransferOptions,
  profile: VideoModelInputProfile,
): NodePortSpec[] => {
  const usesVideoReferences = profile.defaultVideoRole === 'reference' || Boolean(profile.videoReferencesAfterSource);
  const ports: NodePortSpec[] = [
    ...(hasRole(profile, 'primary') ? [singlePort('start', 'image')] : []),
    ...(hasRole(profile, 'tail') ? [singlePort('end', 'image')] : []),
    ...(profile.defaultVideoRole === 'sourceVideo' ? [singlePort('sourceVideo', 'video')] : []),
    ...(profile.defaultAudioRole === 'sourceAudio' ? [singlePort('sourceAudio', 'audio')] : []),
    ...mediaPort('references', {
      image: hasRole(profile, 'reference') ? profile.maxImages : 0,
      video: usesVideoReferences ? profile.maxVideos : 0,
      audio: profile.defaultAudioRole === 'reference' ? profile.maxAudios : 0,
    }, getReferenceTotalLimit(modelId, options)),
    ...mediaPort('elements', { image: hasRole(profile, 'element') ? profile.maxElements : 0 }),
  ];
  if (profile.supportsTextOnly || isVolcengineSeedance2VideoModel(modelId) && options.seedance2Variant === 'smart') return ports;
  const takesPairedSources = ports.some(port => port.id === 'sourceVideo');
  return takesPairedSources
    ? ports.map(port => (port.id === 'start' || port.id === 'sourceVideo' || port.id === 'sourceAudio' ? { ...port, required: true } : port))
    : requireFirstMediaPort(ports);
};

const getVideoMediaPorts = ({ modelId, options }: NodeRecipe): NodePortSpec[] => {
  if (modelId === WAN_VISION_ENHANCER_MODEL_ID) return [singlePort('sourceVideo', 'video', true)];
  if (modelId === FLUX_3_VIDEO_MODEL_ID) return getFlux3VideoPorts(options);
  if (modelId === GROK_IMAGINE_VIDEO_MODEL_ID) return [singlePort('start', 'image'), singlePort('sourceVideo', 'video')];
  const profile = getVideoModelInputProfile(modelId, options.seedance2Variant ?? 'reference', options);
  return isKlingV4VideoModel(modelId)
    ? getKlingV4Ports(options, profile)
    : isMuseVideo2Model(modelId)
      ? getMuseVideo2Ports(options, profile)
      : getProfilePorts(modelId, options, profile);
};

const getNanoBanana3Ports = ({ options }: NodeRecipe, references: readonly NodePortSpec[]): NodePortSpec[] => {
  switch (resolveNanoBanana3Settings(options.nanoBanana3).mode) {
    case 'create': return [PROMPT_PORT, singlePort('source', 'image'), ...references, singlePort('sourceVideo', 'video')];
    case 'svg': return [PROMPT_PORT, singlePort('source', 'image'), ...references];
    case 'upsample': return [singlePort('source', 'image', true), ...references];
    default: return [PROMPT_PORT, singlePort('source', 'image', true)];
  }
};

const getImagePorts = (recipe: NodeRecipe): NodePortSpec[] => {
  if (recipe.provider === 'google') return [PROMPT_PORT, singlePort('source', 'image')];
  if (isRecraftV4ProModel(recipe.modelId)) return [PROMPT_PORT];
  if (isUpscalerModel(recipe.modelId)) return [singlePort('source', 'image', true)];
  const { availableReferenceSlots } = getModelReferenceCapabilities(recipe.modelId, recipe.extras?.editTool);
  const references = mediaPort('references', { image: availableReferenceSlots });
  return isNanoBanana3Model(recipe.modelId)
    ? getNanoBanana3Ports(recipe, references)
    : [PROMPT_PORT, singlePort('source', 'image'), ...references];
};

export const getRecipePorts = (recipe: NodeRecipe): NodePortSpec[] => (
  recipe.modelMode === 'video' ? [PROMPT_PORT, ...getVideoMediaPorts(recipe)] : getImagePorts(recipe)
);

const getImageToolPorts = ({ recipe }: Extract<ProducingNode, { kind: 'imageTool' }>): NodePortSpec[] => {
  const batchReferences = recipe && isNanoBanana3Model(recipe.modelId)
    ? getRecipePorts(recipe).filter(port => port.id === 'references' && resolveNanoBanana3Settings(recipe.options.nanoBanana3).mode === 'upsample')
    : [];
  return [singlePort('source', 'image', true), ...batchReferences];
};

const MEDIA_PORT: NodePortSpec = { id: 'media', accepts: ['video', 'audio'], max: 1, required: true, labelKey: 'nodes.port.media' };

const getMediaToolPort = (tool: MediaToolKind): NodePortSpec => {
  if (tool === 'trim') return MEDIA_PORT;
  return tool === 'captureFrame' || tool === 'extractAudio' ? singlePort('sourceVideo', 'video', true) : singlePort('source', 'image', true);
};

export const getNodePorts = (node: GraphNode): NodePortSpec[] => {
  switch (node.kind) {
    case 'generate': return getRecipePorts(node.recipe);
    case 'imageTool': return getImageToolPorts(node);
    case 'mediaTool': return [getMediaToolPort(node.settings.tool)];
    case 'separateStems': return [MEDIA_PORT, PROMPT_PORT];
    case 'transcribe': return [MEDIA_PORT];
    case 'aiText': return [singlePort('text', 'text'), ...mediaPort('pictures', { image: AI_TEXT_PICTURE_LIMIT })];
    case 'autoDownload': return mediaPort('files', {
      image: AUTO_DOWNLOAD_WIRE_LIMIT, video: AUTO_DOWNLOAD_WIRE_LIMIT, audio: AUTO_DOWNLOAD_WIRE_LIMIT,
    }, AUTO_DOWNLOAD_WIRE_LIMIT);
    default: return [];
  }
};
