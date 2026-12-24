import type { CanvasMediaType } from '../../types';
import { normalizeSeedanceReferencePromptMentions } from '../../utils/seedancePromptMentions';
import type { GenerationTransferOptions } from '../../utils/generationTransferSettings';
import { hasAnnotationPaths } from '../fal/media';
import { getHappyWanInputConflict, getHappyWanReferenceLimits, isHappyWanVideoModel } from '../happyWanConfig';
import { isKlingV4VideoModel } from '../klingV4Config';
import { isKlingV45VideoModel } from '../klingV45Config';
import { hasMuseVideo2PromptMentions, isMuseVideo2Model } from '../museVideo2Config';
import {
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  isVolcengineSeedance2VideoModel,
} from '../modelConfig';
import { isNanoBanana3Model, isNanoBanana3VideoRoute, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import { getSeedance2VolcengineModelCapabilities } from '../volcengineModels';
import { getActiveVolcengineSettings, getVolcengineAssetCounts } from '../volcengineSettings';
import type { NodePortSpec } from './ports';
import { isUpscalerModel, type RecipeInputIds } from './recipeOptions';
import type { DrawingKind, NodeInputPortId, NodeRecipe } from './types';

export type NodeRunFailure =
  | { code: 'unknown_node' | 'not_runnable' | 'prompt_required' | 'instruction_required' | 'loop' | 'bypassed' }
  | { code: 'text_too_long'; limit: number }
  | { code: 'tool_range' | 'already_transcribed' }
  | { code: 'stem_duration_range'; min: number; max: number }
  | { code: 'tool_size'; limit: number }
  | { code: 'unsupported_tool'; tool: string }
  | { code: 'settings'; message: string }
  | { code: 'retired_model' | 'unknown_model'; modelId: string }
  | { code: 'input_missing' | 'input_waiting' | 'input_empty' | 'input_bypassed' | 'input_required'; port: NodeInputPortId }
  | { code: 'input_conflict'; ports: readonly NodeInputPortId[] }
  | { code: 'too_many_inputs'; port: NodeInputPortId; limit: number; mediaType?: CanvasMediaType }
  | { code: 'video_required' | 'visual_required'; port: NodeInputPortId }
  | { code: 'drawing_mismatch'; port: NodeInputPortId; drawings: readonly DrawingKind[]; sourceId: string }
  | { code: 'drawing_without_source'; port: NodeInputPortId; drawings: readonly DrawingKind[] };

export type NodeRunInputIds = RecipeInputIds
  & Required<Pick<RecipeInputIds, 'referenceImageIds' | 'referenceVideoIds' | 'referenceAudioIds' | 'elementImageIds'>>;

type RunRuleInput = {
  recipe: NodeRecipe;
  options: GenerationTransferOptions;
  ports: readonly NodePortSpec[];
  prompt: string;
  ids: NodeRunInputIds;
  wiredPorts: ReadonlySet<NodeInputPortId>;
  splitsLayers?: boolean;
};

const PROMPT_OPTIONAL_VIDEO_MODELS: ReadonlySet<string> = new Set([
  WAN_VISION_ENHANCER_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
]);

const PROMPT_OPTIONAL_NANO_BANANA_3_MODES: ReadonlySet<string> = new Set(['upsample', 'layers', 'perception']);

const isPromptOptional = ({ recipe, options, wiredPorts, splitsLayers }: RunRuleInput): boolean => {
  if (splitsLayers) return true;
  const { modelId } = recipe;
  if (isUpscalerModel(modelId) || PROMPT_OPTIONAL_VIDEO_MODELS.has(modelId)) return true;
  if (isKlingV45VideoModel(modelId)) return wiredPorts.has('start') || wiredPorts.has('end');
  if (modelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID) return options.seedance2Variant === 'reference';
  if (modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) return options.seedance25Variant === 'reference';
  if (!isNanoBanana3Model(modelId)) return false;
  const { mode } = resolveNanoBanana3Settings(options.nanoBanana3);
  return PROMPT_OPTIONAL_NANO_BANANA_3_MODES.has(mode)
    || (mode === 'segment' && hasAnnotationPaths(recipe.extras?.editTool, recipe.extras?.editPaths ?? []));
};

const countReferences = ({ recipe, options, ids }: RunRuleInput): Record<CanvasMediaType, number> => {
  const assets = isVolcengineSeedance2VideoModel(recipe.modelId)
    ? getVolcengineAssetCounts(getActiveVolcengineSettings(
      options.seedance2VolcengineModel, options.seedance2Variant ?? 'reference', options.seedanceArkSettings,
    ).assets)
    : { image: 0, video: 0, audio: 0 };
  return {
    image: ids.referenceImageIds.length + assets.image,
    video: ids.referenceVideoIds.length + assets.video,
    audio: ids.referenceAudioIds.length + assets.audio,
  };
};

const conflict = (...ports: NodeInputPortId[]): NodeRunFailure => ({ code: 'input_conflict', ports });

const findRequiredInputFailure = (input: RunRuleInput): NodeRunFailure | null => {
  const counts = countReferences(input);
  const hasReferences = counts.image + counts.video + counts.audio > 0;
  const missing = input.ports.find(({ id, required }) => (
    required && !input.wiredPorts.has(id) && !(id === 'references' && hasReferences)
  ));
  return missing ? { code: 'input_required', port: missing.id } : null;
};

const findLimitFailure = (input: RunRuleInput): NodeRunFailure | null => {
  const counts = countReferences(input);
  const port = input.ports.find(({ id }) => id === 'references');
  if (!port) return null;
  const overType = port.accepts.find((type): type is CanvasMediaType => (
    type !== 'text' && counts[type] > (port.maxByType?.[type] ?? port.max)
  ));
  if (overType) return { code: 'too_many_inputs', port: 'references', limit: port.maxByType?.[overType] ?? port.max, mediaType: overType };
  return counts.image + counts.video + counts.audio > port.max
    ? { code: 'too_many_inputs', port: 'references', limit: port.max }
    : null;
};

const findImageFailure = ({ recipe, options, wiredPorts }: RunRuleInput): NodeRunFailure | null => {
  if (!wiredPorts.has('references') || wiredPorts.has('source')) return null;
  if (isNanoBanana3Model(recipe.modelId)) {
    const settings = resolveNanoBanana3Settings(options.nanoBanana3);
    if (settings.mode === 'svg' || isNanoBanana3VideoRoute(settings, wiredPorts.has('sourceVideo'))) return null;
  }
  return { code: 'input_required', port: 'source' };
};

type PortPair = readonly [NodeInputPortId, NodeInputPortId];

export const listConflictingPorts = ({ modelId, options }: Pick<NodeRecipe, 'modelId' | 'options'>): readonly PortPair[] => {
  if (modelId === GROK_IMAGINE_VIDEO_MODEL_ID) return [['start', 'sourceVideo']];
  if (isKlingV4VideoModel(modelId)) return options.klingV4Variant === 'edit' ? [] : [['start', 'references'], ['end', 'references']];
  if (isMuseVideo2Model(modelId)) return options.museVideo2Variant === 'continue' ? [] : [['start', 'references']];
  if (!isHappyWanVideoModel(modelId)) return [];
  return [
    ['start', 'references'], ['end', 'references'], ['start', 'sourceVideo'], ['end', 'sourceVideo'],
    ...(options.happyWan?.action === 'extend' ? [['references', 'sourceVideo'] as const] : []),
  ];
};

const findHappyWanFailure = ({ options, ids, wiredPorts }: RunRuleInput): NodeRunFailure | null => {
  const action = options.happyWan?.action ?? 'generate';
  const counts = { image: ids.referenceImageIds.length, video: ids.referenceVideoIds.length, audio: ids.referenceAudioIds.length };
  switch (getHappyWanInputConflict(action, {
    hasSource: wiredPorts.has('sourceVideo'),
    hasEndFrame: wiredPorts.has('end'),
    imageCount: counts.image,
    videoCount: counts.video,
    audioCount: counts.audio,
  })) {
    case 'model.happyWan.sourceRequired': return { code: 'input_required', port: 'sourceVideo' };
    case 'model.happyWan.sourceFrameConflict': return conflict('end', 'sourceVideo');
    case 'model.happyWan.framesConflict': return conflict('end', 'references');
    case 'model.happyWan.extendVideoOnly': return conflict('references', 'sourceVideo');
    default: break;
  }
  if (wiredPorts.has('start') && wiredPorts.has('sourceVideo')) return conflict('start', 'sourceVideo');
  if (wiredPorts.has('start') && wiredPorts.has('references')) return conflict('start', 'references');
  const limits = getHappyWanReferenceLimits(action);
  const limitByType = { image: limits.images, video: limits.videos, audio: limits.audios };
  const overType = (['image', 'video', 'audio'] as const).find(type => counts[type] > limitByType[type]);
  return overType ? { code: 'too_many_inputs', port: 'references', limit: limitByType[overType], mediaType: overType } : null;
};

const findKlingV4Failure = ({ options, prompt, wiredPorts }: RunRuleInput): NodeRunFailure | null => {
  if (options.klingV4Variant === 'edit') return null;
  if (wiredPorts.has('references')) {
    if (wiredPorts.has('start')) return conflict('start', 'references');
    return wiredPorts.has('end') ? conflict('end', 'references') : null;
  }
  const mentionsReferences = /(?<![A-Za-z0-9_@])@(?:Image|Video)\d+(?![A-Za-z0-9_])/.test(normalizeSeedanceReferencePromptMentions(prompt));
  return mentionsReferences && wiredPorts.has('start') ? conflict('prompt', 'start') : null;
};

const findMuseVideo2Failure = ({ options, prompt, wiredPorts }: RunRuleInput): NodeRunFailure | null => {
  if (options.museVideo2Variant === 'continue') return null;
  if (wiredPorts.has('references')) {
    return wiredPorts.has('start') ? conflict('start', 'references') : null;
  }
  return hasMuseVideo2PromptMentions(prompt) && wiredPorts.has('start') ? conflict('prompt', 'start') : null;
};

const findGrokVideoFailure = ({ wiredPorts }: RunRuleInput): NodeRunFailure | null => {
  if (wiredPorts.has('start') && wiredPorts.has('sourceVideo')) return conflict('start', 'sourceVideo');
  return wiredPorts.has('start') || wiredPorts.has('sourceVideo') ? null : { code: 'input_required', port: 'start' };
};

const findReferenceMediaFailure = (input: RunRuleInput): NodeRunFailure | null => {
  const { recipe, options, ports } = input;
  if (!ports.some(port => port.id === 'references' && port.accepts.includes('video'))) return null;
  const counts = countReferences(input);
  if (isVolcengineSeedance2VideoModel(recipe.modelId) && ['edit', 'extend'].includes(options.seedance2Variant ?? '') && counts.video === 0) {
    return { code: 'video_required', port: 'references' };
  }
  const acceptsAudioAlone = recipe.modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID
    || isHappyWanVideoModel(recipe.modelId)
    || (isVolcengineSeedance2VideoModel(recipe.modelId) && getSeedance2VolcengineModelCapabilities(options.seedance2VolcengineModel).family === '2.5');
  return counts.audio > 0 && counts.image + counts.video === 0 && !acceptsAudioAlone
    ? { code: 'visual_required', port: 'references' }
    : null;
};

const findVideoFailure = (input: RunRuleInput): NodeRunFailure | null => {
  const { recipe: { modelId }, wiredPorts } = input;
  if (isHappyWanVideoModel(modelId)) return findHappyWanFailure(input);
  if (modelId === GROK_IMAGINE_VIDEO_MODEL_ID) return findGrokVideoFailure(input);
  const modelFailure = isKlingV4VideoModel(modelId)
    ? findKlingV4Failure(input)
    : isMuseVideo2Model(modelId)
      ? findMuseVideo2Failure(input)
      : findReferenceMediaFailure(input);
  if (modelFailure) return modelFailure;
  if (isKlingV45VideoModel(modelId)) return null;
  return wiredPorts.has('end') && !wiredPorts.has('start') ? { code: 'input_required', port: 'start' } : null;
};

export const findRunFailure = (input: RunRuleInput): NodeRunFailure | null => (
  findRequiredInputFailure(input)
  ?? (input.recipe.modelMode === 'video' ? findVideoFailure(input) : findImageFailure(input))
  ?? findLimitFailure(input)
  ?? (!isPromptOptional(input) && !input.prompt.trim() ? { code: 'prompt_required' } : null)
);

export const getBlockedPort = (failure: NodeRunFailure): NodeInputPortId | undefined => {
  if ('port' in failure) return failure.port;
  if ('ports' in failure) return failure.ports[0];
  return failure.code === 'prompt_required' ? 'prompt' : undefined;
};
