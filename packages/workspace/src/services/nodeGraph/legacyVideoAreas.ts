import type { CanvasImage, CanvasMediaType, VideoInputRole, VideoModelInputProfile } from '../../types';
import { getFlux3ModePolicy, parseFlux3KeyframeTimings, resolveFlux3Settings } from '../../utils/flux3';
import {
  HAPPY_WAN_ENDPOINTS,
  getHappyWanReferenceLimits,
  isHappyWanVideoModel,
  migrateSavedHappyWanModelId,
  resolveHappyWanSettings,
} from '../happyWanConfig';
import { KLING_V4_DEFAULTS, isKlingV4AspectRatio, isKlingV4Duration, isKlingV4Resolution, isKlingV4Variant, isKlingV4VideoModel } from '../klingV4Config';
import { KLING_V45_DEFAULTS, isKlingV45AspectRatio, isKlingV45Duration, isKlingV45Resolution, isKlingV45VideoModel } from '../klingV45Config';
import {
  MUSE_VIDEO_2_DEFAULTS,
  isMuseVideo2AspectRatio,
  isMuseVideo2Duration,
  isMuseVideo2Model,
  isMuseVideo2Resolution,
  isMuseVideo2Variant,
} from '../museVideo2Config';
import {
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  isFalVideoModelId,
  isFlux3AspectRatio,
  isFlux3Duration,
  isFlux3Resolution,
  isFlux3Variant,
  isGrokImagineVideoAspectRatioSelectionValue,
  isGrokImagineVideoDurationSelectionValue,
  isGrokImagineVideoResolutionSelectionValue,
  isJimengMultiframeVideoModel,
  isJimengSeedance2ModelVersion,
  isKlingV3CfgScaleSelectionValue,
  isKlingV3DurationSelectionValue,
  isKlingV3ShotDurationSelectionValue,
  isRemovedHailuoModelId,
  isRemovedOneToAllAnimateModelId,
  isSeedance2AspectRatioSelectionValue,
  isSeedance2DurationSelectionValue,
  isSeedance2OutputFormatSelectionValue,
  isSeedance2ResolutionSelectionValue,
  isSeedance2Variant,
  isSeedance2VolcengineDurationSelectionValue,
  isSeedance2VolcengineModel,
  normalizeFalModelId,
} from '../modelConfig';
import { getVideoModelInputProfile, getVideoModelProvider } from '../videoModelInputProfiles';
import { getSeedance2VolcengineModelCapabilities } from '../volcengineModels';
import { normalizeVolcengineSettings } from '../volcengineSettings';
import { mediaNodeId } from './nodeIds';
import { getRecipePorts } from './ports';
import type { GenerateNode, GraphEdge, NodeGraphState, NodeInputPortId, NodeRecipe } from './types';
import { isRecord } from '../../utils/isRecord';

type JsonRecord = Record<string, unknown>;
type RecipeOptions = NodeRecipe['options'];
type MediaItem = Pick<CanvasImage, 'id' | 'mediaType'>;

type LegacyArea = { id: string; title: string; promptBarId?: string; mediaIds: string[]; roles: ReadonlyMap<string, VideoInputRole> };
type LegacyBar = { id: string; areaId?: string; recipe: NodeRecipe };

type Membership = {
  primary?: string;
  tail?: string;
  sourceVideo?: string;
  sourceAudio?: string;
  images: string[];
  videos: string[];
  audios: string[];
  elements: string[];
};

type PortItems = readonly [NodeInputPortId, readonly string[]];

type LegacyVideoAreas = { areas: unknown; bars: unknown; footer: unknown };
type VideoAreaMigration = { graph: NodeGraphState; migratedCount: number };

const ROLES: Record<VideoInputRole, true> = { primary: true, reference: true, element: true, tail: true, sourceVideo: true, sourceAudio: true };

const isText = (value: unknown): value is string => typeof value === 'string';
const isId = (value: unknown): value is string => isText(value) && value.length > 0;
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const isRole = (value: unknown): value is VideoInputRole => isText(value) && Object.hasOwn(ROLES, value);
const listRecords = (value: unknown): JsonRecord[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const pick = <Value>(value: unknown, isValid: (candidate: unknown) => candidate is Value): Value | undefined => (
  isValid(value) ? value : undefined
);

const readArea = (area: JsonRecord, index: number): LegacyArea => ({
  id: pick(area.id, isId) ?? '',
  title: pick(area.label, isId) ?? `Video prompt area ${String(index + 1).padStart(2, '0')}`,
  promptBarId: pick(area.promptBarId, isId),
  mediaIds: Array.isArray(area.orderedMediaIds) ? [...new Set(area.orderedMediaIds.filter(isId))] : [],
  roles: new Map(Object.entries(isRecord(area.mediaRoles) ? area.mediaRoles : {}).flatMap(([itemId, role]): [string, VideoInputRole][] => (
    isRole(role) ? [[itemId, role]] : []
  ))),
});

const readModelId = (savedModelId: string | undefined, falOptions: unknown): string => {
  const migrated = migrateSavedHappyWanModelId(savedModelId, isRecord(falOptions) ? falOptions.happyWan : undefined);
  const modelId = isHappyWanVideoModel(migrated) ? normalizeFalModelId(migrated) : migrated;
  return modelId && (isFalVideoModelId(modelId) || isRemovedHailuoModelId(modelId) || isRemovedOneToAllAnimateModelId(modelId) || isJimengMultiframeVideoModel(modelId))
    ? modelId : SEEDANCE_2_VIDEO_MODEL_ID;
};

const CHECKED_OPTIONS: readonly (readonly [keyof RecipeOptions, (value: unknown) => boolean])[] = [
  ['klingV4Variant', isKlingV4Variant],
  ['klingV4Resolution', isKlingV4Resolution],
  ['klingV4AspectRatio', isKlingV4AspectRatio],
  ['klingV4Duration', isKlingV4Duration],
  ['klingV45Resolution', isKlingV45Resolution],
  ['klingV45AspectRatio', isKlingV45AspectRatio],
  ['klingV45Duration', isKlingV45Duration],
  ['museVideo2Variant', isMuseVideo2Variant],
  ['museVideo2Resolution', isMuseVideo2Resolution],
  ['museVideo2AspectRatio', isMuseVideo2AspectRatio],
  ['museVideo2Duration', isMuseVideo2Duration],
  ['flux3Variant', isFlux3Variant],
  ['flux3AspectRatio', isFlux3AspectRatio],
  ['flux3Resolution', isFlux3Resolution],
  ['flux3Duration', isFlux3Duration],
  ['flux3GenerateAudio', isBoolean],
];

const readOptions = (value: unknown, savedModelId: string | undefined): RecipeOptions => {
  const saved = isRecord(value) ? value : {};
  const invalid = new Set<string>(CHECKED_OPTIONS.filter(([key, isValid]) => key in saved && !isValid(saved[key])).map(([key]) => key));
  const hasSavedAction = savedModelId === HAPPY_WAN_ENDPOINTS.edit || savedModelId === HAPPY_WAN_ENDPOINTS.extend;
  return {
    ...Object.fromEntries(Object.entries(saved).filter(([key]) => !invalid.has(key))),
    ...('happyWan' in saved || hasSavedAction ? { happyWan: resolveHappyWanSettings(saved.happyWan, savedModelId) } : {}),
    ...('flux3KeyframeTimings' in saved ? { flux3KeyframeTimings: parseFlux3KeyframeTimings(saved.flux3KeyframeTimings) } : {}),
    ...('seedanceArkSettings' in saved ? { seedanceArkSettings: normalizeVolcengineSettings(saved.seedanceArkSettings) } : {}),
  };
};

const readKling3Options = (bar: JsonRecord): RecipeOptions => ({
  klingV3MultiPrompt: pick(bar.klingV3MultiPrompt, isText) ?? '',
  klingV3Duration: pick(bar.klingV3Duration, isKlingV3DurationSelectionValue) ?? '5',
  klingV3GenerateAudio: pick(bar.klingV3GenerateAudio, isBoolean) ?? true,
  klingV3CfgScale: pick(bar.klingV3CfgScale, isKlingV3CfgScaleSelectionValue) ?? '0.5',
  klingV3MultiPromptEnabled: Boolean(bar.klingV3MultiPromptEnabled),
  klingV3Shot1Duration: pick(bar.klingV3Shot1Duration, isKlingV3ShotDurationSelectionValue) ?? '5',
  klingV3Shot2Duration: pick(bar.klingV3Shot2Duration, isKlingV3ShotDurationSelectionValue) ?? '5',
});

const readSeedance2Options = (bar: JsonRecord, modelId: string, saved: RecipeOptions): RecipeOptions => {
  const isJimeng = modelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID;
  const variant = pick(bar.seedance2Variant, isSeedance2Variant) ?? 'reference';
  const keepsVariant = modelId === SEEDANCE_2_VIDEO_MODEL_ID || variant === 'smart';
  const jimengVersion = pick(bar.seedance2JimengModelVersion, isJimengSeedance2ModelVersion) ?? pick(saved.seedance2JimengModelVersion, isJimengSeedance2ModelVersion);
  const volcengineModel = pick(bar.seedance2VolcengineModel, isSeedance2VolcengineModel) ?? 'standard';
  const aspectRatio = pick(bar.seedance2AspectRatio, isSeedance2AspectRatioSelectionValue) ?? '16:9';
  const resolution = pick(bar.seedance2Resolution, isSeedance2ResolutionSelectionValue) ?? '720p';
  const duration = pick(bar.seedance2Duration, isSeedance2VolcengineDurationSelectionValue) ?? '5';
  const keepsDuration = getSeedance2VolcengineModelCapabilities(volcengineModel).maxDurationSeconds === 30
    || isSeedance2DurationSelectionValue(duration)
    || (modelId === SEEDANCE_2_VIDEO_MODEL_ID && duration === 'auto');
  const keepsResolution = !isJimeng || jimengVersion === 'seedance2.0_vip' || (resolution !== '1080p' && resolution !== '4k');
  return {
    seedance2Variant: keepsVariant ? variant : 'reference',
    ...(jimengVersion ? { seedance2JimengModelVersion: jimengVersion } : {}),
    seedance2VolcengineModel: volcengineModel,
    seedance2AspectRatio: isJimeng && aspectRatio === 'adaptive' ? '16:9' : aspectRatio,
    seedance2Resolution: keepsResolution ? resolution : '720p',
    seedance2Duration: keepsDuration ? duration : '5',
    seedance2GenerateAudio: Boolean(bar.seedance2GenerateAudio),
    seedance2CameraFixed: Boolean(bar.seedance2CameraFixed),
    seedance2OutputFormat: pick(bar.seedance2OutputFormat, isSeedance2OutputFormatSelectionValue) ?? 'mp4',
    ...(bar.seedanceArkSettings ? { seedanceArkSettings: normalizeVolcengineSettings(bar.seedanceArkSettings) } : {}),
  };
};

const withoutUnset = (options: RecipeOptions): RecipeOptions => (
  Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined))
);

const readFooterOptions = (modelId: string, footer: JsonRecord): RecipeOptions => {
  if (modelId === GROK_IMAGINE_VIDEO_MODEL_ID) {
    return withoutUnset({
      grokImagineVideoDuration: pick(footer.grokImagineVideoDuration, isGrokImagineVideoDurationSelectionValue),
      grokImagineVideoResolution: pick(footer.grokImagineVideoResolution, isGrokImagineVideoResolutionSelectionValue),
      grokImagineVideoAspectRatio: pick(footer.grokImagineVideoAspectRatio, isGrokImagineVideoAspectRatioSelectionValue),
    });
  }
  return modelId === HEYGEN_V3_LIPSYNC_MODEL_ID ? withoutUnset({
    heygenEnableCaption: pick(footer.heygenEnableCaption, isBoolean),
    heygenEnableDynamicDuration: pick(footer.heygenEnableDynamicDuration, isBoolean),
    heygenDisableMusicTrack: pick(footer.heygenDisableMusicTrack, isBoolean),
    heygenEnableSpeechEnhancement: pick(footer.heygenEnableSpeechEnhancement, isBoolean),
  }) : {};
};

const getMissingOptions = (modelId: string, saved: RecipeOptions, footer: JsonRecord): RecipeOptions => {
  if (isKlingV45VideoModel(modelId)) {
    return { ...KLING_V45_DEFAULTS };
  }
  if (isMuseVideo2Model(modelId)) {
    return { ...MUSE_VIDEO_2_DEFAULTS };
  }
  if (isKlingV4VideoModel(modelId)) {
    return { ...KLING_V4_DEFAULTS, ...(saved.klingV4Variant === 'edit' ? { klingV4Duration: 'source' } : {}) };
  }
  if (modelId === MINIMAX_H3_VIDEO_MODEL_ID) return { miniMaxH3Variant: 'reference', miniMaxH3AspectRatio: 'adaptive', miniMaxH3Duration: '5' };
  if (modelId === FLUX_3_VIDEO_MODEL_ID) return resolveFlux3Settings(saved);
  if (modelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID) {
    return { seedance25Variant: 'reference', seedance25AspectRatio: 'adaptive', seedance25Resolution: '720p', seedance25Duration: 'auto', seedance25GenerateAudio: true };
  }
  if (modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) return { seedance25Variant: 'reference', seedance25AspectRatio: '16:9', seedance25Resolution: '720p', seedance25Duration: '5' };
  return readFooterOptions(modelId, footer);
};

const readBar = (bar: JsonRecord, footer: JsonRecord): LegacyBar => {
  const savedModelId = pick(bar.modelId, isText);
  const modelId = readModelId(savedModelId, bar.falOptions);
  const saved = readOptions(bar.falOptions, savedModelId);
  return {
    id: pick(bar.id, isId) ?? '',
    areaId: pick(bar.assignedAreaId, isId),
    recipe: {
      provider: getVideoModelProvider(modelId),
      modelId,
      modelMode: 'video',
      prompt: pick(bar.prompt, isText) ?? '',
      options: {
        ...getMissingOptions(modelId, saved, footer),
        ...saved,
        ...readSeedance2Options(bar, modelId, saved),
        ...readKling3Options(bar),
        negativePrompt: pick(bar.negativePrompt, isText) ?? '',
      },
    },
  };
};

const getDefaultRole = (mediaType: CanvasMediaType, profile: VideoModelInputProfile): VideoInputRole | null => ({
  image: profile.defaultImageRole, video: profile.defaultVideoRole, audio: profile.defaultAudioRole,
}[mediaType]);

const supportsRole = (role: VideoInputRole, mediaType: CanvasMediaType, profile: VideoModelInputProfile): boolean => {
  if (mediaType === 'image') return [profile.defaultImageRole, profile.shiftImageRole, profile.altImageRole].includes(role);
  if (mediaType === 'video') return role === profile.defaultVideoRole || (Boolean(profile.videoReferencesAfterSource) && role === 'reference');
  return role === profile.defaultAudioRole;
};

const assignRoles = (area: LegacyArea, items: readonly MediaItem[], profile: VideoModelInputProfile): Membership => {
  const members: Membership = { images: [], videos: [], audios: [], elements: [] };
  const addReference = { image: members.images, video: members.videos, audio: members.audios };
  const limits = { image: profile.maxImages, video: profile.maxVideos, audio: profile.maxAudios };
  items.filter(({ mediaType }) => profile.supportedMediaTypes.includes(mediaType)).forEach(({ id, mediaType }) => {
    const saved = area.roles.get(id);
    const wanted = saved && supportsRole(saved, mediaType, profile) ? saved : getDefaultRole(mediaType, profile);
    const role = wanted === 'sourceVideo' && members.sourceVideo && profile.videoReferencesAfterSource ? 'reference' : wanted;
    if (role === 'primary' && !members.primary) members.primary = id;
    else if ((role === 'tail' || (role === 'primary' && profile.shiftImageRole === 'tail')) && !members.tail) members.tail = id;
    else if (role === 'element' && members.elements.length < profile.maxElements) members.elements.push(id);
    else if (role === 'sourceVideo' && !members.sourceVideo) members.sourceVideo = id;
    else if (role === 'sourceAudio' && !members.sourceAudio) members.sourceAudio = id;
    else if (role === 'reference' && addReference[mediaType].length < limits[mediaType]) addReference[mediaType].push(id);
  });
  return isHappyWanVideoModel(profile.id) ? settleHappyWan(members, profile) : members;
};

const settleHappyWan = (members: Membership, { maxImages }: VideoModelInputProfile): Membership => {
  const videos = members.sourceVideo ? members.videos.slice(0, getHappyWanReferenceLimits('edit').videos) : members.videos;
  const { primary } = members;
  const turnsPrimaryIntoReference = primary !== undefined && Boolean(members.sourceVideo || members.images.length || members.videos.length || members.audios.length);
  return turnsPrimaryIntoReference
    ? { ...members, videos, primary: undefined, images: [primary, ...members.images].slice(0, maxImages) }
    : { ...members, videos };
};

const listIds = (...ids: (string | undefined)[]): string[] => ids.filter((id): id is string => id !== undefined);

const listPortItems = ({ modelId, options }: NodeRecipe, members: Membership): PortItems[] => {
  const { primary, tail, sourceVideo, sourceAudio, images, videos, audios, elements } = members;
  if (modelId === FLUX_3_VIDEO_MODEL_ID) {
    const { inputKind } = getFlux3ModePolicy(options.flux3Variant);
    if (inputKind === 'source-video') return [['sourceVideo', videos.slice(0, 1)]];
    if (inputKind === 'first-last-images') return [['start', images.slice(0, 1)], ['end', images.slice(1, 2)]];
    return inputKind === 'keyframe-images' ? [['references', images]] : [['start', listIds(primary)]];
  }
  return [
    ['start', listIds(primary)],
    ['end', listIds(tail)],
    ['sourceVideo', listIds(sourceVideo)],
    ['sourceAudio', listIds(sourceAudio)],
    ['references', [...images, ...videos, ...audios]],
    ['elements', elements],
  ];
};

const UNUSED_PORTS: readonly NodeInputPortId[] = ['references', 'start', 'sourceVideo', 'sourceAudio', 'elements'];

const buildWires = (nodeId: string, recipe: NodeRecipe, area: LegacyArea, items: ReadonlyMap<string, MediaItem>): GraphEdge[] => {
  const members = area.mediaIds.flatMap(id => items.get(id) ?? []);
  const profile = getVideoModelInputProfile(recipe.modelId, recipe.options.seedance2Variant, recipe.options);
  const ports = new Map(getRecipePorts(recipe).map(port => [port.id, port]));
  const used = new Map(listPortItems(recipe, assignRoles(area, members, profile)).map(([port, ids]): [NodeInputPortId, MediaItem[]] => (
    [port, ids.flatMap(id => items.get(id) ?? [])]
  )));
  const isClosedTo = (portId: NodeInputPortId, { mediaType }: MediaItem): boolean => {
    const port = ports.get(portId);
    const current = used.get(portId) ?? [];
    return !port || !port.accepts.includes(mediaType) || current.length >= port.max
      || current.filter(item => item.mediaType === mediaType).length >= (port.maxByType?.[mediaType] ?? port.max);
  };
  const usedIds = new Set([...used.values()].flat().map(({ id }) => id));
  const wired = new Map([...used].map(([port, portItems]) => [port, [...portItems]]));
  members.filter(({ id }) => !usedIds.has(id)).forEach(item => {
    const port = UNUSED_PORTS.find(portId => isClosedTo(portId, item)) ?? 'pictures';
    wired.set(port, [...(wired.get(port) ?? []), item]);
  });
  return [...wired].flatMap(([port, portItems]) => portItems.map(({ id }, order): GraphEdge => ({
    id: `${nodeId}:${port}:${id}`, from: { nodeId: mediaNodeId(id), itemId: id }, to: { nodeId, port, order },
  })));
};

const pairAreasWithBars = (areas: readonly LegacyArea[], bars: readonly LegacyBar[]): { area?: LegacyArea; bar?: LegacyBar }[] => {
  const ownerOf = (bar: LegacyBar): LegacyArea | undefined => (
    areas.find(({ id }) => id !== '' && id === bar.areaId) ?? areas.find(({ promptBarId }) => promptBarId !== undefined && promptBarId === bar.id)
  );
  const owners = new Map(bars.map(bar => [bar, ownerOf(bar)]));
  const barsOf = (area: LegacyArea | undefined) => bars.filter(bar => owners.get(bar) === area);
  return [
    ...areas.flatMap((area): { area: LegacyArea; bar?: LegacyBar }[] => {
      const owned = barsOf(area);
      return owned.length > 0 ? owned.map(bar => ({ area, bar })) : [{ area }];
    }),
    ...barsOf(undefined).map(bar => ({ bar })),
  ];
};

const createNodeIds = (graph: NodeGraphState): ((index: number, savedId: string) => string) => {
  const taken = new Set(graph.nodes.map(({ id }) => id));
  return (index, savedId) => {
    const base = `video-area-${String(index + 1).padStart(4, '0')}${savedId ? `-${savedId}` : ''}`;
    let id = base;
    for (let copy = 2; taken.has(id); copy += 1) id = `${base}-${copy}`;
    taken.add(id);
    return id;
  };
};

export const migrateVideoAreas = (graph: NodeGraphState, images: readonly MediaItem[], legacy: LegacyVideoAreas): VideoAreaMigration => {
  const footer = isRecord(legacy.footer) ? legacy.footer : {};
  const pairs = pairAreasWithBars(listRecords(legacy.areas).map(readArea), listRecords(legacy.bars).map(bar => readBar(bar, footer)));
  if (pairs.length === 0) return { graph, migratedCount: 0 };
  const items = new Map(images.map(({ id, mediaType }) => [id, { id, mediaType }]));
  const createId = createNodeIds(graph);
  const migrated = pairs.map(({ area, bar }, index) => {
    const { recipe } = bar ?? readBar({}, footer);
    const id = createId(index, area?.id || bar?.id || '');
    const node: GenerateNode = { id, kind: 'generate', ...(area ? { title: area.title } : {}), recipe };
    return { node, edges: area ? buildWires(id, recipe, area, items) : [] };
  });
  return {
    graph: {
      ...graph,
      nodes: [...graph.nodes, ...migrated.map(({ node }) => node)],
      edges: [...graph.edges, ...migrated.flatMap(({ edges }) => edges)],
    },
    migratedCount: migrated.length,
  };
};
