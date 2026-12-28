import { renderUiMessage, type UiMessage } from '../localization/uiMessage';
import { useLocale } from '../localization/LocaleProvider';
import { getActiveVolcengineSettings, getVolcengineAssetCounts, isArkIdentifier } from '../services/volcengineSettings';
import { downloadVolcengineLastFrame, hasVolcengineLastFrame } from '../services/volcengineMedia';
import { getSeedance2VolcengineModelCapabilities } from '../services/volcengineModels';
import { exportCanvasImage } from '../services/imageOperations';
import { isSvgImage } from '../services/svgMedia';
import { isGifImage } from '../services/gifMedia';
import { confirmRasterCopies } from '../services/stillImagePolicy';
import { getSeedream55ModelProvider, isSeedream55LayerizeGeneration, SEEDREAM_55_ENDPOINTS, SEEDREAM_55_VOLCENGINE_MODEL_ID, SEEDREAM_55_JIMENG_CANVAS_MODEL_ID, SEEDREAM_55_JIMENG_CANVAS_PROVIDER_MODEL, SEEDREAM_55_JIMENG_CANVAS_ASPECT_RATIOS } from '../services/seedream55Config';
import { applyJimengCanvasProgress, JimengCanvasCancelled, readJimengCanvasImage, runJimengCanvasGeneration, type RequestJimengCanvasApproval } from '../services/jimengCanvasGeneration';
import { keepsJimengCanvasQueueRow, rememberJimengCanvasJob } from '../services/jimengCanvasRecovery';
import { getJimengCanvasVideoModel, getSavedJimengCanvasVideoModel, JIMENG_CANVAS_VIDEO_CATALOG_PENDING, type ResolveJimengCanvasVideoModel } from '../services/jimengCanvasVideoModels';
import { buildAnnotationCanvas, canvasToBlob } from '../services/fal/media';
import { resolveSeedream55LayerizeOperation } from '../services/seedream55LayerizeOperation';
import { generateVolcengineSeedream55Image } from '../services/seedream55VolcengineService';
import { resolveSeedream55RunSettings, serializeSeedream55GenerationOptions, type Seedream55RunSettings } from '../services/seedream55RunSettings';
import { isGptImage26Model } from '../services/gptImage26Config';
import { resolveGptImage26RunSettings, serializeGptImage26GenerationOptions, type GptImage26RunSettings } from '../services/gptImage26RunSettings';
import { getWorkspaceSignal, workspaceFetch } from '../services/workspaceSession';
import { isKrea3Model } from '../services/krea3Config';
import { resolveKrea3RunSettings, serializeKrea3GenerationOptions, type Krea3RunSettings } from '../services/krea3RunSettings';
import { isRetiredImageModelId } from '../services/fal/models';
import { resolveFlux3ImageRunSettings, serializeFlux3ImageGenerationOptions, type Flux3ImageRunSettings } from '../services/flux3ImageRunSettings';
import { resolveNanoBananaRunSettings, serializeNanoBananaGenerationOptions, type NanoBananaRunSettings } from '../services/nanoBananaRunSettings';
import { isNanoBanana3Model } from '../services/nanoBanana3Config';
import { resolveNanoBanana3Operation } from '../services/nanoBanana3Operation';
import { getGenerationTransferOptionDefaults } from '../utils/generationTransferSettings';
import { toPicturePaths } from '../utils/annotationPaths';
import { getGoogleImageAspectRatio } from '../services/nanoBananaAspectRatioPolicy';
import { IDEOGRAM_46_LEGACY_MODEL_IDS, isIdeogram46Model } from '../services/ideogram46Config';
import { resolveIdeogram46RunSettings, serializeIdeogram46GenerationOptions, type Ideogram46RunSettings } from '../services/ideogram46RunSettings';
import { hasIdeogram46MaskPaths } from '../services/fal/ideogram46';
import { getModelReferenceCapabilities } from '../services/modelReferenceCapabilities';
import { HappyWanInputError } from '../services/fal/happyWan';
import {
  getHappyWanAction,
  getHappyWanInputConflict,
  getHappyWanProvider,
  migrateSavedHappyWanModelId,
  getHappyWanReferenceLimits,
  isHappyWanVideoModel,
  resolveHappyWanSettings,
  usesHappyWanReferences,
  type HappyWanSettings,
} from '../services/happyWanConfig';
import {
  fetchQianwenHappyWanVideo,
  generateQianwenHappyWan,
  QianwenHappyWanError,
  type QianwenHappyWanMedia,
} from '../services/qianwenHappyWan';
import { KLING_V4_REFERENCE_IMAGE_LIMIT, KLING_V4_REFERENCE_VIDEO_LIMIT, isKlingV4Variant, isKlingV4VideoModel } from '../services/klingV4Config';
import { resolveKlingV4RunSettings, serializeKlingV4GenerationOptions } from '../services/klingV4RunSettings';
import { getKlingV45ImageDimensionsErrorCode, isKlingV45PromptWithinLimit, isKlingV45VideoModel } from '../services/klingV45Config';
import { resolveKlingV45RunSettings, serializeKlingV45GenerationOptions } from '../services/klingV45RunSettings';
import {
  MUSE_VIDEO_2_MAX_COMBINED_INPUT_VIDEO_SECONDS,
  MUSE_VIDEO_2_MIN_INPUT_VIDEO_SECONDS,
  MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
  MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
  MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
  getMuseVideo2PromptMaxLength,
  hasMuseVideo2PromptMentions,
  isMuseVideo2Model,
  isMuseVideo2Variant,
  resolveMuseVideo2Endpoint,
} from '../services/museVideo2Config';
import { resolveMuseVideo2RunSettings, serializeMuseVideo2GenerationOptions } from '../services/museVideo2RunSettings';
import { resolveGptImage25RunSettings, serializeGptImage25GenerationOptions, type GptImage25RunSettings } from '../services/gptImage25RunSettings';
import { TokenHubImageRequestError } from '../services/tokenHubImageService';
import { isTokenHubImageModel, resolveTokenHubImageOperation, type TokenHubImageOperation } from '../services/tokenHubImageOperation';
import { isTokenHubNanoBananaModel } from '../services/tokenHubNanoBananaConfig';
import { resolveRecraftRunSettings, serializeRecraftGenerationOptions, type RecraftRunSettings } from '../services/recraftRunSettings';
import { resolveGrokImageRunSettings, serializeGrokImageGenerationOptions, type GrokImageRunSettings } from '../services/grokImageRunSettings';
import { useCallback, useMemo, useRef } from 'react';
import type { Dispatch, SetStateAction, SyntheticEvent } from 'react';
import {
  CRYSTAL_UPSCALER_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID, // Grok Imagine model id.
  GROK_IMAGINE_VIDEO_EDIT_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_O3_VIDEO_EDIT_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  isSeedance2VideoModel as isSeedance2ModelId,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE2_MODEL_VERSION_OPTIONS,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID,
  SCAIL_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  VEO_31_EXTEND_VIDEO_MODEL_ID,
  VEO_31_FFLF_VIDEO_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  WAN_27_EDIT_VIDEO_MODEL_ID,
  WAN_27_REFERENCE_TO_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  getFalModelLabel,
  getFalNumImageMaxForModel,
  getKlingActualModelId,
  getKlingO3VideoEndpoint,
  getWanAnimateVideoEndpoint,
  getMaxReferenceImages,
  isGenerationProvider,
  isGrokImagineVideoAspectRatioSelectionValue,
  isGrokImagineVideoDurationSelectionValue,
  isGrokImagineVideoResolutionSelectionValue,
  isGptImage25Model,
  isKlingO3AspectRatioSelectionValue,
  isKlingO3DurationSelectionValue,
  isKlingO3VideoModelId,
  isKlingV3CfgScaleSelectionValue,
  isKlingV3DurationSelectionValue,
  isKlingV3ShotDurationSelectionValue,
  isLipsyncSyncMode,
  isLegacySora2ProVideoModelId,
  isNanoBananaEditModelId,
  isRemovedHailuoModelId,
  isRemovedOneToAllAnimateModelId,
  isRetiredVideoModelId,
  isRecraftV4ProModel,
  isSeedance2AspectRatioSelectionValue,
  isSeedance2DurationSelectionValue,
  isSeedance2OutputFormatSelectionValue,
  isSeedance2VolcengineDurationSelectionValue,
  isJimengSeedance2ModelVersion,
  isSeedance2ResolutionSelectionValue,
  isSeedance2Variant,
  isSeedance2VolcengineModel,
  getProviderSafeSeedance2Variant,
  getVolcengineSafeSeedance2Settings,
  isSeedance25AspectRatioSelectionValue,
  isSeedance25DurationSelectionValue,
  isSeedance25ResolutionSelectionValue,
  isSeedance25Variant,
  isSeedance15AspectRatioSelectionValue,
  isSeedance15DurationSelectionValue,
  isSeedance15ResolutionSelectionValue,
  isWan27VideoAspectRatioSelectionValue,
  isWan27VideoDurationSelectionValue,
  isWan27VideoResolutionSelectionValue,
  isWan27VideoVariant,
  isMiniMaxH3AspectRatioSelectionValue,
  isMiniMaxH3DurationSelectionValue,
  isMiniMaxH3Variant,
  isFlux3AspectRatio,
  isFlux3Duration,
  isFlux3Resolution,
  isFlux3Variant,
  normalizeJimengSeedance25AspectRatio,
  normalizeJimengSeedance25Duration,
  normalizeJimengSeedance25Resolution,
  isFalImageModelId,
  isFalModelMode,
  isFalVideoModelId,
  normalizeKlingO3Variant as normalizeLegacyKlingO3Variant,
  normalizeFalModelId,
  type FalAspectRatioSelectionValue,
  type FalImageModelId,
  type FalImageSizeSelectionValue,
  type FalModelId,
  type FalModelMode,
  type FalResolutionSelectionValue,
  type FalVideoModelId,
  type KlingO3Variant,
  type KlingO3DurationSelectionValue,
  type KlingV3CfgScaleSelectionValue,
  type KlingV3DurationSelectionValue,
  type KlingV3ShotDurationSelectionValue,
  type KlingVariant,
  type WanAnimateQualitySelectionValue,
  type WanAnimateResolutionSelectionValue,
  type WanAnimateShiftSelectionValue,
  type WanAnimateStepsSelectionValue,
  type WanAnimateVariant,
  type WanCreativity,
  type Wan27VideoAudioSettingSelectionValue,
  type Wan27VideoAspectRatioSelectionValue,
  type Wan27VideoDurationSelectionValue,
  type Wan27VideoResolutionSelectionValue,
  type Wan27VideoVariant,
  type MiniMaxH3AspectRatioSelectionValue,
  type MiniMaxH3DurationSelectionValue,
  type MiniMaxH3Variant,
  type Seedance2DurationSelectionValue,
  type Seedance2VolcengineDurationSelectionValue,
  type WanTargetResolution,
} from '../services/modelConfig';
import type { UseFalSettingsResult } from './useFalSettings';
import type { SelectionStateResult } from './useSelectionState';
import { generateImageEdit as generateGoogleImageEdit, generateImage as generateGoogleImage } from '../services/geminiService';
import {
  generateImageEdit as generateFalImageEdit,
  generateImage as generateFalImage,
  generateImageToVideo as generateFalImageToVideo,
  upscaleCrystalImage as upscaleFalCrystalImage,
  upscaleSeedvrImage as upscaleFalSeedvrImage,
  uploadVideoToFal,
  getFalErrorPhase,
  getFalErrorRequestId,
  type FalImageGenerationResult,
  type FalPhaseUpdate,
  type FalQueueUpdate,
} from '../services/falService';
import { addDebugLog } from '../services/debugLog';
import { buildFalDisplayError, FAL_PROVIDER_DOWN_MESSAGE } from '../services/falConstants';
import type {
  ApiProviderId,
  AppMode,
  CanvasImage,
  CanvasNote,
  CanvasRect,
  FluxImageBoundingBox,
  GenerationFalOptions,
  GenerationInputs,
  GenerationKind,
  GenerationPlacedPayload,
  GenerationProviderId,
  Path,
  Point,
  FalVideoDuration,
  FalQueueJob,
  Seedance2Variant,
} from '../types';
import { Tool } from '../types';
import { findNonOverlappingPlacement, getImageBounds, isOverlapping, placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import { getNaturalSize, getVideoFileExtension, isVideoFileType, isVideoPlaybackUnavailable, loadMediaFromBlob, loadVolcengineVideoFromBlob, prepareGeneratedImage, rasterizeImages, revokeVideoObjectUrl } from '../services/mediaService';
import { registerImageElementSourceFile } from '../services/imageSourceRegistry';
import { ensureRealSnapshotFile } from '../services/snapshotService';
import { applyFalPhaseUpdateToJob, applyFalQueueUpdateToJob } from '../services/falQueueUtils';
import { isFalDirectUploadImageMimeType } from '../services/fal/imageSourceFile';
import { getFalUploadCache, seedFalUploadedUrl } from '../services/fal/uploadCache';
import { convertAudioBlobToWav } from '../services/audioService';
import { generateSeedanceVideo, TokenHubSeedanceJobUnavailable, type VolcengineQueueUpdate } from '../services/volcengineService';
import { extractHeygenClipIntent } from '../services/moonshotIntentService';
import { buildSeedance2RequestKey } from '../utils/seedanceRequestKey';
import {
  buildEffectiveSeedanceReferenceIds,
  getSeedance2VolcengineReferenceLimits,
  SEEDANCE25_EDIT_VIDEO_MIN_DURATION_SECONDS,
  SEEDANCE_REFERENCE_AUDIO_LIMIT,
  SEEDANCE_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS,
  SEEDANCE_REFERENCE_IMAGE_LIMIT,
  SEEDANCE_REFERENCE_MEDIA_MAX_DURATION_SECONDS,
  SEEDANCE_REFERENCE_MEDIA_MIN_DURATION_SECONDS,
  SEEDANCE_REFERENCE_TOTAL_FILE_LIMIT,
  SEEDANCE_REFERENCE_VIDEO_LIMIT,
  SEEDANCE_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS,
} from '../utils/seedanceReferences';
import {
  SEEDANCE25_REFERENCE_AUDIO_LIMIT,
  SEEDANCE25_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS,
  JIMENG_SEEDANCE25_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS,
  JIMENG_SEEDANCE25_REFERENCE_MEDIA_MAX_DURATION_SECONDS,
  JIMENG_SEEDANCE25_REFERENCE_MEDIA_MIN_DURATION_SECONDS,
  JIMENG_SEEDANCE25_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS,
  SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  SEEDANCE25_REFERENCE_IMAGE_MAX_BYTES,
  SEEDANCE25_REFERENCE_MEDIA_MAX_DURATION_SECONDS,
  SEEDANCE25_REFERENCE_MEDIA_MIN_DURATION_SECONDS,
  SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS,
  getSeedance25AudioReferenceFileError,
  getSeedance25VideoReferenceFileError,
} from '../utils/seedance25References';
import { getCanvasMediaDurationSeconds, resolveCanvasMediaDurationSeconds, resolveOptionalCanvasMediaDurationSeconds } from '../utils/canvasMediaDuration';
import { readIsoBmffVideoFrameRate } from '../utils/isoBmffVideoFrameRate';
import { createSeedanceDraft } from '../services/seedanceDraft/draft';
import {
  getSeedanceReferencePromptMentionError,
  normalizeSeedanceReferencePromptMentions,
} from '../utils/seedancePromptMentions';
import {
  buildFlux3RunPlan,
  FLUX3_EXTEND_MAX_SECONDS,
  getFlux3ExtendVideoFileError,
  getFlux3ModePolicy,
} from '../utils/flux3';
import type { AppState } from './useCanvasHistory';

type UseGenerationArgs = {
  appMode: AppMode;
  tool: Tool;
  prompt: string;
  promptPrefix?: string;
  happyWanAction?: HappyWanSettings['action'];
  fluxImageBoundingBoxes?: readonly FluxImageBoundingBox[];
  apiProvider: ApiProviderId;
  tokenHubSeedanceEnabled?: boolean;
  fal: UseFalSettingsResult;
  selection: SelectionStateResult;
  images: CanvasImage[];
  paths: Path[];
  videoNegativePrompt: string;
  setError: (message: UiMessage | null, modelId?: string) => void;
  setIsLoading: (value: boolean) => void;
  setFalJobs: Dispatch<SetStateAction<FalQueueJob[]>>;
  setState: (updater: (prevState: AppState) => AppState) => void;
  getCanvasDocument?: () => { version: number; images?: readonly CanvasImage[] };
  setToastMessage: (message: UiMessage | null) => void;
  setTool: (tool: Tool) => void;
  onGenerationComplete?: () => void;
  onGenerationPlaced?: (payload: GenerationPlacedPayload) => void;
  resolveJimengCanvasVideoModel?: ResolveJimengCanvasVideoModel;
  requestJimengCanvasApproval?: RequestJimengCanvasApproval;
  jimengCanvasDocumentName?: string;
};

export type GenerationRunObserver = {
  onJobQueued?: (jobId: string) => void;
  onPlaced?: (payload: GenerationPlacedPayload) => void;
  onError?: (message: UiMessage) => void;
};

export type HandleGenerateOptions = {
  runObserver?: GenerationRunObserver;
  keepsResultAfterDocumentChange?: boolean;
  fluxImageLayoutFrame?: CanvasRect;
  retryJobId?: string; // Existing queue row to replace during retry.
  resumeSeedanceJobId?: string;
  resumeQianwenTaskId?: string;
  resumeJimengCanvasJobId?: string;
  jimengCanvasAttemptId?: string;
  originalJimengCanvasDocumentName?: string | null;
};

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const LEGACY_KLING_O1_EDIT_MODEL_ID = 'fal-ai/kling-video/o1/video-to-video/edit'; // Removed Kling O1 edit endpoint.
const LEGACY_KLING_O1_REF_V2V_MODEL_ID = 'fal-ai/kling-video/o1/video-to-video/reference'; // Removed Kling O1 ref-v2v endpoint.

const isImageCanvasMedia = (img: CanvasImage | null | undefined): img is CanvasImage & { element: HTMLImageElement } =>
  !!img && img.mediaType === 'image';

type ReplayableImageEditTool = Tool.SELECTION | Tool.FREE_SELECTION | Tool.ANNOTATE;

const isReplayableImageEditTool = (value: unknown): value is ReplayableImageEditTool =>
  value === Tool.SELECTION || value === Tool.FREE_SELECTION || value === Tool.ANNOTATE; // Retry stores API-level edit tools only.

const getDefaultImageEditTool = (editAppMode: AppMode, value: Tool): Tool =>
  editAppMode === 'ANNOTATE'
    ? Tool.ANNOTATE
    : value === Tool.BOUNDING_BOXES ? Tool.SELECTION : value;

const clonePathsForRetry = (sourcePaths: Path[]): Path[] =>
  sourcePaths.map(path => ({ ...path, points: path.points.map(point => ({ ...point })) })); // Detach saved paths from live canvas edits.

const resolveSelectedStillImageId = (
  primaryImageId: string | null,
  selectedImageIds: string[],
  images: CanvasImage[],
): string | null => {
  if (primaryImageId) {
    const primaryImage = images.find(img => img.id === primaryImageId);
    if (primaryImage?.mediaType === 'image') {
      return primaryImageId;
    }
  }

  for (const imageId of selectedImageIds) {
    const candidate = images.find(img => img.id === imageId);
    if (candidate?.mediaType === 'image') {
      return imageId;
    }
  }

  return primaryImageId;
};

const mergeQueueLogMessages = (existing: string[], incoming?: string[]): string[] => {
  if (!incoming || incoming.length === 0) {
    return existing;
  }
  const next = [...existing];
  incoming.forEach(message => {
    const normalized = message.trim();
    if (!normalized || next.includes(normalized)) {
      return;
    }
    next.push(normalized);
  });
  return next; // Keep queue logs de-duped across polls.
};

const fetchGeneratedVideoBlob = async (
  videoUrl: string, videoLabel: string, signal?: AbortSignal, qianwenTaskId?: string,
): Promise<Blob> => {
  signal?.throwIfAborted();
  const response = await (qianwenTaskId ? fetchQianwenHappyWanVideo(qianwenTaskId, signal) : workspaceFetch(videoUrl, { signal }));
  if (!response.ok) {
    throw new Error(`${videoLabel} download failed (HTTP ${response.status}).`); // Surface backend proxy failures instead of handing HTML to the video loader.
  }
  const videoBlob = await response.blob();
  if (qianwenTaskId && ['application/octet-stream', 'binary/octet-stream'].includes(videoBlob.type)) {
    return videoBlob.slice(0, videoBlob.size, 'video/mp4');
  }
  if (videoBlob.type && !isVideoFileType(videoBlob.type)) {
    throw new Error(`${videoLabel} did not return a video file (${videoBlob.type}).`); // Catch provider error documents before the canvas loader tries to decode them.
  }
  return videoBlob;
};

type GeneratedMediaDebugContext = {
  source: string;
  modelLabel: string;
  jobId?: string;
  requestId?: string;
};

const logGeneratedVideoDownloaded = (
  context: GeneratedMediaDebugContext,
  videoBlob: Blob,
) => {
  addDebugLog({
    direction: 'inbound',
    source: context.source,
    title: context.modelLabel,
    message: 'Generated video downloaded for canvas.',
    data: {
      ...(context.jobId ? { jobId: context.jobId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
      byteSize: videoBlob.size,
      mimeType: videoBlob.type || 'video/mp4',
    },
  });
}; // Record the successful transfer after noisy provider polling has finished.

const logGeneratedMediaAppended = (
  context: GeneratedMediaDebugContext,
  mediaType: 'image' | 'video',
  mediaIds: string[],
) => {
  addDebugLog({
    direction: 'info',
    source: context.source,
    title: context.modelLabel,
    message: 'Generated media appended to canvas state.',
    data: {
      ...(context.jobId ? { jobId: context.jobId } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
      mediaType,
      mediaIds,
      mediaCount: mediaIds.length,
    },
  });
}; // Correlate provider completion with the exact canvas item IDs.

const applyVolcengineQueueUpdateToJob = (
  job: FalQueueJob,
  update: VolcengineQueueUpdate,
): FalQueueJob => ({
  ...job,
  providerJobId: 'providerJobId' in update ? update.providerJobId : job.providerJobId,
  status: update.status,
  requestId: update.requestId || job.requestId,
  logs: mergeQueueLogMessages(job.logs, update.logs),
  outputUrl: update.outputUrl || job.outputUrl,
  error: update.status === 'FAILED' ? update.error || job.error : job.error,
  updatedAt: Date.now(),
});

const buildSeedance2ModelLabel = (baseLabel: string, variant: Seedance2Variant): string =>
  `${baseLabel} ${variant === 'reference' ? 'Reference' : variant === 'edit' ? 'Edit' : variant === 'extend' ? 'Extend' : 'Smart'}`; // Surface the active variant in the queue.

const buildJimengSeedance2ModelLabel = (baseLabel: string, variant: Seedance2Variant, modelVersion: string): string => {
  const channelLabel = JIMENG_SEEDANCE2_MODEL_VERSION_OPTIONS.find(option => option.value === modelVersion)?.label ?? modelVersion;
  return `${buildSeedance2ModelLabel(baseLabel, variant)} ${channelLabel}`;
}; // Surface the active Jimeng CLI channel in the queue.

const buildStillImageFile = async (
  image: CanvasImage & { element: HTMLImageElement },
  fileNameBase: string,
): Promise<File> => {
  if (isSvgImage(image) || isGifImage(image)) return exportCanvasImage(image, { format: 'image/png', geometry: 'current' });
  if ((image.rotation ?? 0) === 0) {
    return ensureRealSnapshotFile(image.file);
  }
  const rasterized = await rasterizeImages([image]);
  return new File([rasterized.file], `${fileNameBase}.png`, { type: rasterized.file.type || 'image/png' }); // Rotated frames need a baked file.
};

const SEEDANCE_REPEAT_CONFIRM_INTERVAL = 5; // Ask before every sixth identical Seedance run.
const JIMENG_DEFAULT_SEEDANCE2_MODEL_VERSION = 'seedance2.0fast';
const JIMENG_AUDIO_ONLY_REFERENCE_HINT = 'Seedance 2 (Jimeng Canvas) needs an image or video reference too. Add one, then generate again.';

export const useGeneration = (args: UseGenerationArgs) => {
  const { t } = useLocale();
  const {
    appMode,
    tool,
    prompt,
    promptPrefix,
    happyWanAction,
    fluxImageBoundingBoxes,
    apiProvider,
    tokenHubSeedanceEnabled,
    fal,
    selection,
    images,
    paths,
    videoNegativePrompt,
    setError: reportError,
    setIsLoading,
    setFalJobs,
    setState,
    setToastMessage,
    getCanvasDocument,
    setTool,
    onGenerationComplete,
    onGenerationPlaced,
    resolveJimengCanvasVideoModel,
    requestJimengCanvasApproval,
    jimengCanvasDocumentName,
  } = args;

  const workspaceSignal = getWorkspaceSignal();

  const seedanceRepeatStreakRef = useRef<{ requestKey: string | null; count: number }>({ requestKey: null, count: 0 });

  const confirmRepeatedSeedanceRequest = useCallback((requestKey: string): boolean => {
    const currentStreak = seedanceRepeatStreakRef.current;
    const nextCount = currentStreak.requestKey === requestKey ? currentStreak.count + 1 : 1;
    const shouldConfirm = nextCount > 1 && (nextCount - 1) % SEEDANCE_REPEAT_CONFIRM_INTERVAL === 0;
    if (shouldConfirm) {
      const confirmed = window.confirm(`You've submitted this same Seedance request ${nextCount - 1} times in a row. Generate it again?`);
      if (!confirmed) {
        return false;
      }
    }
    seedanceRepeatStreakRef.current = { requestKey, count: nextCount };
    return true; // Repeated random-seed runs stay allowed unless the user cancels the checkpoint.
  }, []);

  const {
    falModelMode,
    falImageModelId,
    falVideoModelId,
    falImageSizeSelection,
    falAspectRatioSelection,
    falResolutionSelection,
    falNumImages,
    falScaleFactor,
    falNoiseScale,
    falCreativity,
    falVideoDuration,
    klingVariant,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
    klingV3MultiPrompt,
    klingV3Shot1Duration,
    klingV3Shot2Duration,
    happyWan,
    klingV4Variant,
    klingV4Resolution,
    klingV4AspectRatio,
    klingV4Duration,
    klingV45Resolution,
    klingV45AspectRatio,
    klingV45Duration,
    museVideo2Variant,
    museVideo2Resolution,
    museVideo2AspectRatio,
    museVideo2Duration,
    klingO3Variant,
    klingO3Duration,
    klingO3GenerateAudio,
    klingO3KeepAudio,
    klingV3ControlKeepSound,
    klingV3ControlOrientation,
    wanTargetResolution,
    wanCreativity,
    wanAnimateVariant,
    wanAnimateSteps,
    wanAnimateResolution,
    wanAnimateShift,
    wanAnimateQuality,
    wanAnimateUseTurbo,
    lipsyncSyncMode,
    heygenEnableCaption,
    heygenEnableDynamicDuration,
    heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement,
    grokImagineVideoDuration,
    grokImagineVideoResolution,
    grokImagineVideoAspectRatio,
    veo31Variant,
    veo31Duration,
    veo31Resolution,
    veo31AspectRatio,
    veo31GenerateAudio,
    wan27VideoResolution,
    wan27VideoDuration,
    wan27VideoAspectRatio,
    wan27VideoPromptExpansion,
    wan27VideoVariant,
    wan27VideoAudioSetting,
    miniMaxH3Variant,
    miniMaxH3AspectRatio,
    miniMaxH3Duration,
    flux3Variant,
    flux3AspectRatio,
    flux3Resolution,
    flux3Duration,
    flux3GenerateAudio,
    flux3KeyframeTimings,
    isMiniMaxH3VideoModel,
    isWan27VideoModel,
    seedance15AspectRatio,
    seedance15Resolution,
    seedance15Duration,
    seedance15CameraFixed,
    seedance15Audio,
    seedance2Variant,
    seedance2JimengModelVersion,
    seedance2VolcengineModel,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat,
    seedanceArkSettings,
    seedance25Variant,
    seedance25AspectRatio,
    seedance25Resolution,
    seedance25Duration,
    seedance25GenerateAudio,
    seedance25Draft,
    isSeedance15VideoModel,
    flux3ImageAspectRatio,
    flux3ImageResolution,
    recraftImageSize,
    recraftBackgroundColor,
    recraftColors,
    nanoBananaWebSearch,
    nanoBananaThinkingLevel,
    nanoBanana3,
    seedream55Background, seedream55OutputFormat,
    gptImage26Quality, gptImage26Background, gptImage26ReasoningEffort, gptImage26OutputFormat, gptImage26FrameDurationMs, gptImage26FrameCount,
    gptImage25Quality,
    ideogram46Quality,
    ideogram46EditPrecision,
    ideogram46Background,
    ideogram46PromptExpansion,
    ideogram46AnnotationMode,
    ideogram46ContextWindow,
    ideogram46ContextWindowBox,
    gptImage25Background,
    gptImage25Variant,
    tokenHubGptImage25Quality,
    tokenHubGptImage25Background,
    tokenHubGptImage25Variant,
    tokenHubNanoBananaWebSearch,
    tokenHubNanoBananaThinkingLevel,
    krea3Variant, krea3ReasoningLevel,
    grokImageAspectRatio, grokImageResolution, grokImageQuality, grokImageOutputFormat,
    grokImagePassthrough, grokImageEnableSafetyChecker,
    setFalImageSizeSelection,
    setFalAspectRatioSelection,
  } = fal;

  const {
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    seedanceReferenceOrderIds,
    elementImageIds,
    videoLastFrameImageId,
    sourceVideoId,
    sourceAudioId,
    selectedImageIds,
    primaryImageId,
    activePrimaryImage,
  } = selection;

  // Centralized generation orchestrator for both providers (Fal/Gemini) across text-to-image, edits, upscales, and video.
  const handleGenerate = useCallback(async (generationOverrideOrEvent?: GenerationInputs | SyntheticEvent, options: HandleGenerateOptions = {}) => {
    if (workspaceSignal?.aborted) return;
    const runObserver = options.runObserver;
    const queuedJobIds = new Set<string>();
    const notifyQueued = (jobId: string) => {
      if (queuedJobIds.has(jobId)) return;
      queuedJobIds.add(jobId);
      runObserver?.onJobQueued?.(jobId);
    };
    const notifyPlaced = (payload: GenerationPlacedPayload) => {
      onGenerationPlaced?.(payload);
      runObserver?.onPlaced?.(payload);
    };
    const setError: typeof reportError = (...args) => {
      if (args[0] !== null) runObserver?.onError?.(args[0]);
      reportError(...args);
    };
    const originatingDocumentVersion = getCanvasDocument?.().version;
    const isOriginatingDocumentOpen = () => getCanvasDocument?.().version === originatingDocumentVersion;
    const acceptsImageResult = options.keepsResultAfterDocumentChange ? () => true : isOriginatingDocumentOpen;
    const savedCanvasName = options.originalJimengCanvasDocumentName;
    const canvasJobDocumentName = savedCanvasName === undefined ? jimengCanvasDocumentName : savedCanvasName ?? undefined;
    const approveJimengCanvas: RequestJimengCanvasApproval = async job => {
      if (!requestJimengCanvasApproval || !isOriginatingDocumentOpen()) return 'cancel';
      const decision = await requestJimengCanvasApproval(job);
      return isOriginatingDocumentOpen() ? decision : 'cancel';
    };
    const awaitActive = async <T,>(operation: () => Promise<T>): Promise<T> => {
      workspaceSignal?.throwIfAborted();
      const result = await operation();
      if (workspaceSignal?.aborted && result instanceof HTMLVideoElement) {
        result.pause();
        revokeVideoObjectUrl(result); // A detached result never reaches canvas history cleanup.
      }
      workspaceSignal?.throwIfAborted();
      return result;
    }; // Stop old runs after asynchronous preparation before they can use another session's credentials.
    const generationOverride = generationOverrideOrEvent && 'kind' in generationOverrideOrEvent
      ? generationOverrideOrEvent
      : undefined;
    const retryJobId = options.retryJobId;
    const editAppModeForRun: AppMode = generationOverride?.editAppMode === 'CANVAS' || generationOverride?.editAppMode === 'ANNOTATE'
      ? generationOverride.editAppMode
      : appMode; // Saved retry data should keep the original edit mode.
    const editToolForRun = isReplayableImageEditTool(generationOverride?.editTool)
      ? generationOverride.editTool
      : getDefaultImageEditTool(editAppModeForRun, tool); // Saved retry data should keep the original edit intent.
    const appendQueueJob = (jobs: FalQueueJob[], newJob: FalQueueJob): FalQueueJob[] => [
      ...jobs.filter(keepsJimengCanvasQueueRow),
      ...jobs.filter(job => !keepsJimengCanvasQueueRow(job)).slice(-9),
      newJob,
    ];
    const queueJob = (newJob: FalQueueJob) => {
      notifyQueued(newJob.id);
      setFalJobs(prev => {
        if (retryJobId && prev.some(job => job.id === retryJobId)) {
          return prev.map(job => job.id === retryJobId ? newJob : job);
        }
        return appendQueueJob(prev, newJob);
      });
    }; // Replace failed rows during retry, append for normal submissions.
    const startImageJob = (inputs: GenerationInputs & { modelId: string; modelLabel: string }, description: string, canvasJob?: Pick<FalQueueJob, 'providerJobId' | 'jimengCanvasAttemptId'>) => {
      const id = retryJobId ?? crypto.randomUUID();
      const now = Date.now();
      queueJob({
        id, prompt: description, modelId: inputs.modelId, modelLabel: inputs.modelLabel, provider: inputs.provider, retryInputs: inputs,
        ...canvasJob,
        ...(canvasJob ? { jimengCanvasDocumentName: canvasJobDocumentName } : {}),
        status: 'IN_QUEUE', phase: 'submitting', phaseMessage: 'Preparing request...', logs: [],
        phaseStartedAt: now, createdAt: now, updatedAt: now,
      });
      addDebugLog({
        direction: 'outbound', source: inputs.provider, title: inputs.modelLabel, message: 'Submitting request',
        data: { jobId: id, kind: inputs.kind === 'text_to_image' ? 'text-to-image' : inputs.kind === 'image_edit' ? 'edit' : inputs.kind },
      });
      const update = (apply: (job: FalQueueJob) => FalQueueJob) => setFalJobs(jobs =>
        jobs.map(job => job.id === id ? apply(job) : job));
      return {
        id, modelId: inputs.modelId,
        update,
        onPhaseUpdate: (phase: FalPhaseUpdate) => update(job => applyFalPhaseUpdateToJob(job, phase)),
        onQueueUpdate: (queue: FalQueueUpdate) => update(job => applyFalQueueUpdateToJob(job, queue)),
        complete: (requestId: string | undefined, phaseMessage: string, description?: string) => update(job => job.status === 'FAILED' ? job : {
          ...job, status: 'COMPLETED', phase: 'completed', phaseMessage, requestId: requestId || job.requestId,
          description, updatedAt: Date.now(),
        }),
      };
    };
    const reportImageFailure = (
      error: unknown, usingFal: boolean, imageJob: ReturnType<typeof startImageJob> | undefined,
      isCurrent = acceptsImageResult,
    ) => {
      if (workspaceSignal?.aborted || !isCurrent()) return;
      const message = error instanceof Error ? error.message : 'An unknown error occurred.';
      const errorPhase = getFalErrorPhase(error);
      const errorRequestId = getFalErrorRequestId(error);
      const displayMessage = usingFal ? buildFalDisplayError(message, undefined, {
        phase: errorPhase, hasRequestId: Boolean(errorRequestId),
      }) ?? message ?? FAL_PROVIDER_DOWN_MESSAGE : message;
      const tokenHubRequestId = error instanceof TokenHubImageRequestError ? error.requestId : undefined;
      imageJob?.update(job => ({
        ...job, status: 'FAILED', phase: 'failed',
        phaseMessage: errorPhase === 'uploading' ? 'Upload failed' : 'Generation failed',
        requestId: tokenHubRequestId ?? job.requestId ?? errorRequestId, error: displayMessage, updatedAt: Date.now(),
      }));
      if (getSeedream55ModelProvider(imageJob?.modelId)) setError(displayMessage, imageJob?.modelId);
      else setError(displayMessage);
    };
    const removeStaleImageJob = (job: ReturnType<typeof startImageJob> | undefined, isCurrent = acceptsImageResult) => {
      if (job && !workspaceSignal?.aborted && !isCurrent()) {
        setFalJobs(jobs => jobs.flatMap(row => row.id !== job.id ? [row] : keepsJimengCanvasQueueRow(row)
          ? [{ ...row, status: 'FAILED', phase: 'failed', phaseMessage: 'Open the target canvas and choose Resume here.' }]
          : []));
      }
    };
    const commitImagePlacement = ({ images: preparedImages, context, placeOn, isCurrent = acceptsImageResult }: {
      images: CanvasImage[];
      context: GeneratedMediaDebugContext;
      placeOn: (canvasImages: readonly CanvasImage[]) => CanvasImage[];
      isCurrent?: () => boolean;
    }) => {
      if (!isCurrent()) return false;
      if (preparedImages.length === 0) return true;
      setState(prev => isCurrent() ? { ...prev, images: [...prev.images, ...placeOn(prev.images)] } : prev);
      const mediaIds = preparedImages.map(image => image.id);
      const modelId = preparedImages[0].metadata?.generation?.modelId;
      logGeneratedMediaAppended(context, 'image', mediaIds);
      notifyPlaced({
        mediaIds, mediaType: 'image', modelLabel: context.modelLabel,
        ...(context.source !== 'google' && getSeedream55ModelProvider(modelId) ? { modelId } : {}),
      });
      return true;
    };
    const overrideKind = generationOverride?.kind;
    const overridePrompt = typeof generationOverride?.prompt === 'string' ? generationOverride.prompt : undefined;
    const basePrompt = overridePrompt ?? prompt;
    const trimmedUserPrompt = overridePrompt !== undefined ? basePrompt.trim() : prompt.trim();
    const normalizedPrefix = promptPrefix && promptPrefix.trim().length > 0 ? promptPrefix : '';
    const shouldApplyPromptPrefix = overridePrompt === undefined && normalizedPrefix.length > 0 && trimmedUserPrompt.length > 0;
    const promptForRun = shouldApplyPromptPrefix ? `${normalizedPrefix}${basePrompt}` : basePrompt;
    const trimmedPrompt = promptForRun.trim();
    const requestedProviderForRun = isGenerationProvider(generationOverride?.provider) ? generationOverride.provider : apiProvider;
    const apiProviderForRun: ApiProviderId = requestedProviderForRun === 'google' ? 'google' : 'fal';
    const rawOverrideModelId = migrateSavedHappyWanModelId(
      generationOverride?.modelId, generationOverride?.falOptions?.happyWan, generationOverride?.provider,
    );
    const isLegacySora2ProRun = isLegacySora2ProVideoModelId(rawOverrideModelId); // Migrated Sora reruns always use Kling Standard.
    const isUnsupportedRemovedHailuoRun = isRemovedHailuoModelId(rawOverrideModelId); // Saved Hailuo requests must not fall back to another paid model.
    const isUnsupportedRemovedOneToAllRun = isRemovedOneToAllAnimateModelId(rawOverrideModelId); // Retired 1-to-All reruns must not fall back to another paid model.
    const overrideModelId = normalizeFalModelId(rawOverrideModelId); // Accept legacy saved model ids.
    const isSavedTokenHubImage = isTokenHubImageModel(overrideModelId);
    if (generationOverride?.provider === 'tokenhub' && !isSavedTokenHubImage) {
      setError({ key: 'generation.tokenhubModel' });
      return;
    }
    if (requestedProviderForRun === 'qianwen' && !isHappyWanVideoModel(rawOverrideModelId)) {
      setError({ key: 'model.happyWan.qianwenModel' });
      return;
    }
    const falModelModeForRun = requestedProviderForRun === 'qianwen' ? 'video'
      : isSavedTokenHubImage || isNanoBanana3Model(overrideModelId) ? 'image'
      : isFalModelMode(generationOverride?.modelMode) ? generationOverride.modelMode
      : isFalVideoModelId(overrideModelId) ? 'video'
      : isFalImageModelId(overrideModelId) ? 'image' : falModelMode;
    const falImageModelIdForRun = isFalImageModelId(overrideModelId) ? overrideModelId : falImageModelId;
    const isJimengOverrideModelId = overrideModelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID
      || overrideModelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID
      || overrideModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID;
    const providerForcedVideoModelId = falModelModeForRun === 'video' && requestedProviderForRun !== 'google'
      ? requestedProviderForRun === 'jimeng'
        ? isJimengOverrideModelId ? null : JIMENG_SEEDANCE_2_VIDEO_MODEL_ID
        : requestedProviderForRun === 'volcengine' ? SEEDANCE_2_VIDEO_MODEL_ID : null
      : null; // Saved local-backend reruns may carry provider metadata without a model id.
    const falVideoModelIdForRun = providerForcedVideoModelId ?? (isFalVideoModelId(overrideModelId) ? overrideModelId : falVideoModelId);
    const isVideoRun = generationOverride
      ? generationOverride.kind === 'video' || generationOverride.modelMode === 'video'
      : falModelMode === 'video';
    if (apiProviderForRun === 'fal' && isRetiredImageModelId(rawOverrideModelId ?? (!isVideoRun ? falImageModelIdForRun : undefined))) {
      setError({ key: 'generation.imageModelRetired' });
      return; // Reject saved image ids before a missing selector can fall back to another paid model.
    }
    if (isVideoRun && isRetiredVideoModelId(rawOverrideModelId ?? falVideoModelIdForRun)) {
      setError({ key: 'generation.videoModelRetired' });
      return; // Check explicit saved ids before substitution, or the resolved model for provider-only reruns.
    }
    const falModelIdForRun: FalModelId = falModelModeForRun === 'video' ? falVideoModelIdForRun : falImageModelIdForRun;
    if (isUnsupportedRemovedHailuoRun) {
      setError('Hailuo 2.3 is no longer available and cannot be regenerated. Select a supported video model and create a new generation instead.');
      return;
    }
    if (isUnsupportedRemovedOneToAllRun) {
      setError('1-to-All Animate is no longer available and cannot be regenerated. Select a supported video model and create a new generation instead.');
      return;
    }
    if (rawOverrideModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID) {
      setError('Jimeng Multi-frame is retired. Select a supported video model to start a new generation.');
      return;
    }
    const runsNamedModel = falModelIdForRun === overrideModelId
      || (providerForcedVideoModelId !== null && isSeedance2ModelId(overrideModelId));
    if (requestedProviderForRun !== 'google' && rawOverrideModelId && !runsNamedModel) {
      setError({ key: 'generation.modelMismatch' });
      return;
    }
    if (generationOverride && isSeedream55LayerizeGeneration(generationOverride)) {
      let job: ReturnType<typeof startImageJob> | undefined;
      try {
        const operation = resolveSeedream55LayerizeOperation({ request: generationOverride, modelId: falModelIdForRun, images });
        if (!confirmRasterCopies([operation.source], 'Layerize image')) return;
        const { generation } = operation;
        const runningJob = startImageJob(generation, generation.prompt || 'Layerize image');
        job = runningJob;
        setError(null);
        const result = await awaitActive(() => operation.execute({
          jobId: runningJob.id, abortSignal: workspaceSignal,
          onPhaseUpdate: runningJob.onPhaseUpdate,
          onQueueUpdate: update => runningJob.onQueueUpdate(update.status === 'COMPLETED' ? { ...update, status: 'IN_PROGRESS' } : update),
        }));
        if (!commitImagePlacement({
          images: result.images, placeOn: result.placeOn,
          context: { source: generation.provider, modelLabel: generation.modelLabel, jobId: runningJob.id, requestId: result.requestId },
        })) return;
        runningJob.complete(result.requestId, 'Layers ready');
        onGenerationComplete?.();
      } catch (error) {
        reportImageFailure(error, generationOverride.provider === 'fal', job);
      } finally {
        removeStaleImageJob(job);
      }
      return;
    }
    if (apiProviderForRun === 'fal' && !isVideoRun && isNanoBanana3Model(falModelIdForRun)) {
      let job: ReturnType<typeof startImageJob> | undefined;
      try {
        const operation = resolveNanoBanana3Operation({
          request: generationOverride,
          rawOverrideModelId,
          prompt: trimmedPrompt,
          userPrompt: trimmedUserPrompt,
          settings: nanoBanana3,
          numImages: falNumImages,
          images,
          primaryImageId,
          selectedImageIds,
          referenceImageIds,
          sourceVideoId,
          paths,
          editAppMode: editAppModeForRun,
          editTool: editToolForRun,
          renderMessage: message => renderUiMessage(message, t),
        });
        if (operation.rasterInputsToConfirm.length > 0 && !confirmRasterCopies([...operation.rasterInputsToConfirm], operation.confirmLabel)) return;
        const { generation } = operation;
        const runningJob = startImageJob(generation, operation.jobPromptDescription);
        job = runningJob;
        setError(null);
        const result = await awaitActive(() => operation.execute({
          jobId: runningJob.id,
          abortSignal: workspaceSignal,
          onPhaseUpdate: runningJob.onPhaseUpdate,
          onQueueUpdate: update => runningJob.onQueueUpdate(update.status === 'COMPLETED' ? { ...update, status: 'IN_PROGRESS' } : update),
        }));
        if (!commitImagePlacement({
          images: result.images,
          placeOn: result.placeOn,
          context: { source: generation.provider, modelLabel: generation.modelLabel, jobId: runningJob.id, requestId: result.requestId },
        })) return;
        runningJob.complete(result.requestId, operation.phaseCompleteMessage, result.description);
        onGenerationComplete?.();
      } catch (error) {
        reportImageFailure(error, Boolean(job), job);
      } finally {
        removeStaleImageJob(job);
      }
      return;
    }
    const tokenHubModelForRun = isTokenHubImageModel(falModelIdForRun) ? falModelIdForRun : undefined;
    const falOptionsOverride = generationOverride && (isNanoBananaEditModelId(falModelIdForRun) || isIdeogram46Model(falModelIdForRun) || isGptImage25Model(falModelIdForRun) || tokenHubModelForRun || isGptImage26Model(falModelIdForRun) || getSeedream55ModelProvider(falModelIdForRun))
      ? { ...getGenerationTransferOptionDefaults(falModelIdForRun, generationOverride.falOptions ?? {}), ...generationOverride.falOptions }
      : generationOverride?.falOptions ?? {};
    const rawFalImageSizeSelection = falOptionsOverride.imageSizeSelection ?? falImageSizeSelection;
    const rawFalAspectRatioSelection = falOptionsOverride.aspectRatioSelection ?? falAspectRatioSelection;
    const falImageSizeSelectionForRun = rawFalImageSizeSelection === 'placeholder' ? 'default' : rawFalImageSizeSelection;
    const falAspectRatioSelectionForRun = rawFalAspectRatioSelection === 'placeholder' ? 'default' : rawFalAspectRatioSelection;
    const falResolutionSelectionForRun = falOptionsOverride.resolutionSelection ?? falResolutionSelection;
    const falNumImagesForRun = falOptionsOverride.numImages ?? falNumImages;
    const falScaleFactorForRun = falOptionsOverride.scaleFactor ?? falScaleFactor;
    const falNoiseScaleForRun = falOptionsOverride.noiseScale ?? falNoiseScale;
    const falCreativityForRun = falOptionsOverride.creativity ?? falCreativity;
    const falVideoDurationForRun = falOptionsOverride.videoDuration ?? falVideoDuration;
    const klingVariantForRun: KlingVariant = isLegacySora2ProRun ? 'standard' : falOptionsOverride.klingVariant ?? klingVariant;
    const legacyKlingOptions = falOptionsOverride as {
      klingO1Variant?: unknown;
      klingO1KeepAudio?: unknown;
    }; // Read old saved Kling O1 options.
    const isUnsupportedLegacyKlingO1RefV2VRerun = rawOverrideModelId === LEGACY_KLING_O1_REF_V2V_MODEL_ID
      || legacyKlingOptions.klingO1Variant === 'refV2V'; // Removed model cannot be safely mapped to O3.
    const klingV3DurationForRun: KlingV3DurationSelectionValue = isKlingV3DurationSelectionValue(falOptionsOverride.klingV3Duration)
      ? falOptionsOverride.klingV3Duration
      : klingV3Duration;
    const klingV3GenerateAudioForRun = falOptionsOverride.klingV3GenerateAudio ?? klingV3GenerateAudio;
    const klingV3CfgScaleForRun: KlingV3CfgScaleSelectionValue = isKlingV3CfgScaleSelectionValue(falOptionsOverride.klingV3CfgScale)
      ? falOptionsOverride.klingV3CfgScale
      : klingV3CfgScale;
    const klingV3MultiPromptEnabledForRun = falOptionsOverride.klingV3MultiPromptEnabled ?? klingV3MultiPromptEnabled;
    const klingV3MultiPromptForRun = typeof falOptionsOverride.klingV3MultiPrompt === 'string'
      ? falOptionsOverride.klingV3MultiPrompt
      : klingV3MultiPrompt;
    const klingV3Shot1DurationForRun: KlingV3ShotDurationSelectionValue = isKlingV3ShotDurationSelectionValue(falOptionsOverride.klingV3Shot1Duration)
      ? falOptionsOverride.klingV3Shot1Duration
      : klingV3Shot1Duration;
    const klingV3Shot2DurationForRun: KlingV3ShotDurationSelectionValue = isKlingV3ShotDurationSelectionValue(falOptionsOverride.klingV3Shot2Duration)
      ? falOptionsOverride.klingV3Shot2Duration
      : klingV3Shot2Duration;
    const rawKlingModelImpliesEdit = rawOverrideModelId === KLING_O3_VIDEO_EDIT_MODEL_ID
      || rawOverrideModelId === LEGACY_KLING_O1_EDIT_MODEL_ID; // Endpoint-only reruns still need edit mode.
    const klingO3VariantForRun: KlingO3Variant = typeof falOptionsOverride.klingO3Variant === 'string'
      ? normalizeLegacyKlingO3Variant(falOptionsOverride.klingO3Variant)
      : rawKlingModelImpliesEdit
        ? 'edit'
        : normalizeLegacyKlingO3Variant(legacyKlingOptions.klingO1Variant ?? klingO3Variant);
    const klingO3DurationForRun: KlingO3DurationSelectionValue = isKlingO3DurationSelectionValue(falOptionsOverride.klingO3Duration)
      ? falOptionsOverride.klingO3Duration
      : klingO3Duration;
    const klingO3GenerateAudioForRun = typeof falOptionsOverride.klingO3GenerateAudio === 'boolean'
      ? falOptionsOverride.klingO3GenerateAudio
      : klingO3GenerateAudio;
    const videoNegativePromptForRun = falOptionsOverride.negativePrompt ?? videoNegativePrompt;
    const legacyWanOptions = falOptionsOverride as {
      wan26Resolution?: unknown;
      wan26Duration?: unknown;
      wan26PromptExpansion?: unknown;
    }; // Read old saved Wan 2.6 options.
    const wan27VideoResolutionForRun: Wan27VideoResolutionSelectionValue = isWan27VideoResolutionSelectionValue(falOptionsOverride.wan27VideoResolution)
      ? falOptionsOverride.wan27VideoResolution
      : isWan27VideoResolutionSelectionValue(legacyWanOptions.wan26Resolution)
        ? legacyWanOptions.wan26Resolution
        : wan27VideoResolution;
    const wan27VideoDurationForRun: Wan27VideoDurationSelectionValue = isWan27VideoDurationSelectionValue(falOptionsOverride.wan27VideoDuration)
      ? falOptionsOverride.wan27VideoDuration
      : isWan27VideoDurationSelectionValue(legacyWanOptions.wan26Duration)
        ? legacyWanOptions.wan26Duration
        : wan27VideoDuration;
    const wan27VideoAspectRatioForRun: Wan27VideoAspectRatioSelectionValue = isWan27VideoAspectRatioSelectionValue(falOptionsOverride.wan27VideoAspectRatio)
      ? falOptionsOverride.wan27VideoAspectRatio
      : wan27VideoAspectRatio;
    const wan27VideoPromptExpansionForRun = typeof falOptionsOverride.wan27VideoPromptExpansion === 'boolean'
      ? falOptionsOverride.wan27VideoPromptExpansion
      : typeof legacyWanOptions.wan26PromptExpansion === 'boolean'
        ? legacyWanOptions.wan26PromptExpansion
        : wan27VideoPromptExpansion;
    const rawWan27ModelVariant: Wan27VideoVariant | null = rawOverrideModelId === WAN_27_EDIT_VIDEO_MODEL_ID
      ? 'edit'
      : rawOverrideModelId === WAN_27_REFERENCE_TO_VIDEO_MODEL_ID
        ? 'reference'
        : null; // Endpoint-only reruns still need the matching Wan 2.7 mode.
    const wan27VideoVariantForRun: Wan27VideoVariant = isWan27VideoVariant(falOptionsOverride.wan27VideoVariant)
      ? falOptionsOverride.wan27VideoVariant
      : rawWan27ModelVariant ?? (generationOverride ? 'smart' : wan27VideoVariant);
    const wan27VideoAudioSettingOverride = falOptionsOverride.wan27VideoAudioSetting; // Saved reruns can explicitly choose either audio mode.
    const wan27VideoAudioSettingForRun: Wan27VideoAudioSettingSelectionValue = wan27VideoAudioSettingOverride === 'auto' || wan27VideoAudioSettingOverride === 'origin'
      ? wan27VideoAudioSettingOverride
      : wan27VideoAudioSetting;
    const hasMiniMaxH3GenerationOverride = Boolean(generationOverride) && falVideoModelIdForRun === MINIMAX_H3_VIDEO_MODEL_ID;
    const miniMaxH3VariantDefault: MiniMaxH3Variant = hasMiniMaxH3GenerationOverride ? 'reference' : miniMaxH3Variant;
    const miniMaxH3VariantForRun: MiniMaxH3Variant = isMiniMaxH3Variant(falOptionsOverride.miniMaxH3Variant)
      ? falOptionsOverride.miniMaxH3Variant
      : miniMaxH3VariantDefault;
    const miniMaxH3AspectRatioDefault: MiniMaxH3AspectRatioSelectionValue = hasMiniMaxH3GenerationOverride
      ? miniMaxH3VariantForRun === 'reference' ? 'adaptive' : '16:9'
      : miniMaxH3AspectRatio; // Override defaults follow the selected H3 mode.
    const miniMaxH3AspectRatioForRun: MiniMaxH3AspectRatioSelectionValue = isMiniMaxH3AspectRatioSelectionValue(falOptionsOverride.miniMaxH3AspectRatio)
      ? falOptionsOverride.miniMaxH3AspectRatio
      : miniMaxH3AspectRatioDefault;
    const miniMaxH3DurationForRun: MiniMaxH3DurationSelectionValue = isMiniMaxH3DurationSelectionValue(falOptionsOverride.miniMaxH3Duration)
      ? falOptionsOverride.miniMaxH3Duration
      : hasMiniMaxH3GenerationOverride ? '5' : miniMaxH3Duration;
    const isHappyWanForRun = apiProviderForRun === 'fal' && falModelModeForRun === 'video' && isHappyWanVideoModel(falVideoModelIdForRun);
    const happyWanForRun = generationOverride
      ? resolveHappyWanSettings(
        falOptionsOverride.happyWan, rawOverrideModelId,
        getHappyWanAction(trimmedUserPrompt, Boolean(generationOverride.sourceVideoId)),
      )
      : { ...resolveHappyWanSettings(happyWan), action: happyWanAction ?? getHappyWanAction(trimmedUserPrompt, Boolean(sourceVideoId)) };
    const usingQianwenHappyWan = isHappyWanForRun && getHappyWanProvider(falVideoModelIdForRun) === 'qianwen';
    const resumeQianwenTaskId = usingQianwenHappyWan ? options.resumeQianwenTaskId : undefined;
    const happyWanUsesSourceForRun = isHappyWanForRun && happyWanForRun.action !== 'generate';
    const klingV4SettingsInput = generationOverride ? falOptionsOverride : { klingV4Variant, klingV4Resolution, klingV4AspectRatio, klingV4Duration };
    const klingV4SettingsForRun = resolveKlingV4RunSettings({
      modelId: isKlingV4Variant(klingV4SettingsInput.klingV4Variant) ? undefined : rawOverrideModelId,
      variant: klingV4SettingsInput.klingV4Variant,
      resolution: klingV4SettingsInput.klingV4Resolution,
      aspectRatio: klingV4SettingsInput.klingV4AspectRatio,
      duration: klingV4SettingsInput.klingV4Duration ?? 'source', // Generate clamps this sentinel to 5s; Edit keeps the source duration.
    }); // Overrides use model defaults, never settings from the live global bar.
    const klingV4VariantForRun = klingV4SettingsForRun.variant;
    const isKlingV4VideoModelForRun = apiProviderForRun === 'fal' && falModelModeForRun === 'video' && isKlingV4VideoModel(falVideoModelIdForRun);
    const isKlingV4GenerateModeForRun = isKlingV4VideoModelForRun && klingV4VariantForRun === 'generate';
    const isKlingV4EditModeForRun = isKlingV4VideoModelForRun && klingV4VariantForRun === 'edit';
    const klingV45SettingsInput = generationOverride ? falOptionsOverride : { klingV45Resolution, klingV45AspectRatio, klingV45Duration };
    const klingV45SettingsForRun = resolveKlingV45RunSettings({
      resolution: klingV45SettingsInput.klingV45Resolution,
      aspectRatio: klingV45SettingsInput.klingV45AspectRatio,
      duration: klingV45SettingsInput.klingV45Duration,
    });
    const isKlingV45VideoModelForRun = apiProviderForRun === 'fal' && falModelModeForRun === 'video' && isKlingV45VideoModel(falVideoModelIdForRun);
    const museVideo2SettingsInput = generationOverride
      ? falOptionsOverride
      : { museVideo2Variant, museVideo2Resolution, museVideo2AspectRatio, museVideo2Duration };
    const museVideo2SettingsForRun = resolveMuseVideo2RunSettings({
      modelId: isMuseVideo2Variant(museVideo2SettingsInput.museVideo2Variant) ? undefined : rawOverrideModelId,
      variant: museVideo2SettingsInput.museVideo2Variant,
      resolution: museVideo2SettingsInput.museVideo2Resolution,
      aspectRatio: museVideo2SettingsInput.museVideo2AspectRatio,
      duration: museVideo2SettingsInput.museVideo2Duration,
    });
    const isMuseVideo2ModelForRun = apiProviderForRun === 'fal' && falModelModeForRun === 'video' && isMuseVideo2Model(falVideoModelIdForRun);
    const isMuseVideo2GenerateModeForRun = isMuseVideo2ModelForRun && museVideo2SettingsForRun.variant === 'generate';
    const isMuseVideo2ContinueModeForRun = isMuseVideo2ModelForRun && museVideo2SettingsForRun.variant === 'continue';
    const wanTargetResolutionForRun = falOptionsOverride.wanTargetResolution ?? wanTargetResolution;
    const wanCreativityForRun = falOptionsOverride.wanCreativity ?? wanCreativity;
    const wanAnimateVariantForRun = falOptionsOverride.wanAnimateVariant ?? wanAnimateVariant;
    const wanAnimateStepsForRun = falOptionsOverride.wanAnimateSteps ?? wanAnimateSteps;
    const wanAnimateResolutionForRun = falOptionsOverride.wanAnimateResolution ?? wanAnimateResolution;
    const wanAnimateShiftForRun = falOptionsOverride.wanAnimateShift ?? wanAnimateShift;
    const wanAnimateQualityForRun = falOptionsOverride.wanAnimateQuality ?? wanAnimateQuality;
    const wanAnimateUseTurboForRun = falOptionsOverride.wanAnimateUseTurbo ?? wanAnimateUseTurbo;
    const lipsyncSyncModeForRun = isLipsyncSyncMode(falOptionsOverride.lipsyncSyncMode)
      ? falOptionsOverride.lipsyncSyncMode
      : lipsyncSyncMode; // Reruns can override current UI.
    const heygenEnableCaptionForRun = falOptionsOverride.heygenEnableCaption ?? heygenEnableCaption;
    const heygenEnableDynamicDurationForRun = falOptionsOverride.heygenEnableDynamicDuration ?? heygenEnableDynamicDuration;
    const heygenDisableMusicTrackForRun = falOptionsOverride.heygenDisableMusicTrack ?? heygenDisableMusicTrack;
    const heygenEnableSpeechEnhancementForRun = falOptionsOverride.heygenEnableSpeechEnhancement ?? heygenEnableSpeechEnhancement;
    const heygenTimingResolvedOverride = falOptionsOverride.heygenTimingResolved === true;
    const heygenStartTimeOverride = typeof falOptionsOverride.heygenStartTime === 'number' && Number.isFinite(falOptionsOverride.heygenStartTime)
      ? Math.max(0, falOptionsOverride.heygenStartTime)
      : undefined;
    const heygenEndTimeOverride = typeof falOptionsOverride.heygenEndTime === 'number' && Number.isFinite(falOptionsOverride.heygenEndTime)
      ? Math.max(0, falOptionsOverride.heygenEndTime)
      : undefined;
    const grokImagineVideoDurationForRun = isGrokImagineVideoDurationSelectionValue(falOptionsOverride.grokImagineVideoDuration)
      ? falOptionsOverride.grokImagineVideoDuration
      : grokImagineVideoDuration;
    const grokImagineVideoResolutionForRun = isGrokImagineVideoResolutionSelectionValue(falOptionsOverride.grokImagineVideoResolution)
      ? falOptionsOverride.grokImagineVideoResolution
      : grokImagineVideoResolution;
    const grokImagineVideoAspectRatioForRun = isGrokImagineVideoAspectRatioSelectionValue(falOptionsOverride.grokImagineVideoAspectRatio)
      ? falOptionsOverride.grokImagineVideoAspectRatio
      : grokImagineVideoAspectRatio;
    const veo31VariantForRun = falOptionsOverride.veo31Variant ?? veo31Variant;
    const veo31DurationForRun = falOptionsOverride.veo31Duration ?? veo31Duration;
    const veo31ResolutionForRun = falOptionsOverride.veo31Resolution ?? veo31Resolution;
    const veo31AspectRatioForRun = falOptionsOverride.veo31AspectRatio ?? veo31AspectRatio;
    const veo31GenerateAudioForRun = falOptionsOverride.veo31GenerateAudio ?? veo31GenerateAudio;
    const flux3VariantForRun = isFlux3Variant(falOptionsOverride.flux3Variant) ? falOptionsOverride.flux3Variant : flux3Variant;
    const flux3ModePolicyForRun = getFlux3ModePolicy(flux3VariantForRun);
    const flux3AspectRatioForRun = isFlux3AspectRatio(falOptionsOverride.flux3AspectRatio) ? falOptionsOverride.flux3AspectRatio : flux3AspectRatio;
    const flux3ResolutionForRun = isFlux3Resolution(falOptionsOverride.flux3Resolution) ? falOptionsOverride.flux3Resolution : flux3Resolution;
    const flux3DurationForRun = isFlux3Duration(falOptionsOverride.flux3Duration) ? falOptionsOverride.flux3Duration : flux3Duration;
    const flux3GenerateAudioForRun = typeof falOptionsOverride.flux3GenerateAudio === 'boolean' ? falOptionsOverride.flux3GenerateAudio : flux3GenerateAudio;
    const flux3KeyframeTimingsForRun = Array.isArray(falOptionsOverride.flux3KeyframeTimings) ? falOptionsOverride.flux3KeyframeTimings : flux3KeyframeTimings;
    const seedance15AspectRatioForRun = isSeedance15AspectRatioSelectionValue(falOptionsOverride.seedance15AspectRatio)
      ? falOptionsOverride.seedance15AspectRatio
      : seedance15AspectRatio;
    const seedance15ResolutionForRun = isSeedance15ResolutionSelectionValue(falOptionsOverride.seedance15Resolution)
      ? falOptionsOverride.seedance15Resolution
      : seedance15Resolution;
    const seedance15DurationForRun = isSeedance15DurationSelectionValue(falOptionsOverride.seedance15Duration)
      ? falOptionsOverride.seedance15Duration
      : seedance15Duration;
    const seedance15CameraFixedForRun = typeof falOptionsOverride.seedance15CameraFixed === 'boolean'
      ? falOptionsOverride.seedance15CameraFixed
      : seedance15CameraFixed;
    const seedance15AudioForRun = typeof falOptionsOverride.seedance15Audio === 'boolean'
      ? falOptionsOverride.seedance15Audio
      : seedance15Audio;
    const klingV3ControlKeepSoundForRun = falOptionsOverride.klingV3ControlKeepSound ?? klingV3ControlKeepSound;
    const klingV3ControlOrientationForRun = falOptionsOverride.klingV3ControlOrientation === 'image'
      || falOptionsOverride.klingV3ControlOrientation === 'video'
      ? falOptionsOverride.klingV3ControlOrientation
      : klingV3ControlOrientation;
    const volcengineOptionsOverride = generationOverride?.volcengineOptions ?? {};
    const jimengOptionsOverride = generationOverride?.jimengOptions ?? {};
    const seedanceOptionsOverride = { ...falOptionsOverride, ...volcengineOptionsOverride, ...jimengOptionsOverride };
    const rawSeedance2VariantForRun = isSeedance2Variant(seedanceOptionsOverride.seedance2Variant)
      ? seedanceOptionsOverride.seedance2Variant
      : seedance2Variant;
    const seedance2VariantForRun = getProviderSafeSeedance2Variant(falVideoModelIdForRun, rawSeedance2VariantForRun); // Submission is the final guard against stale cross-provider metadata.
    const seedance2JimengModelVersionForRun = isJimengSeedance2ModelVersion(seedanceOptionsOverride.seedance2JimengModelVersion)
      ? seedanceOptionsOverride.seedance2JimengModelVersion
      : generationOverride?.provider === 'jimeng' || generationOverride?.jimengOptions
        ? JIMENG_DEFAULT_SEEDANCE2_MODEL_VERSION
      : seedance2JimengModelVersion;
    const seedance2VolcengineModelForRun = isSeedance2VolcengineModel(seedanceOptionsOverride.seedance2VolcengineModel)
      ? seedanceOptionsOverride.seedance2VolcengineModel
      : generationOverride?.provider === 'volcengine' || generationOverride?.volcengineOptions
        ? 'standard'
        : seedance2VolcengineModel; // Legacy Volcengine generations predate sub-model selection and used Standard.
    const seedance2AspectRatioForRun = isSeedance2AspectRatioSelectionValue(seedanceOptionsOverride.seedance2AspectRatio)
      ? seedanceOptionsOverride.seedance2AspectRatio
      : seedance2AspectRatio;
    const seedance2ResolutionForRun = isSeedance2ResolutionSelectionValue(seedanceOptionsOverride.seedance2Resolution)
      ? seedanceOptionsOverride.seedance2Resolution
      : seedance2Resolution;
    const seedance2DurationWideForRun: Seedance2VolcengineDurationSelectionValue = isSeedance2VolcengineDurationSelectionValue(seedanceOptionsOverride.seedance2Duration)
      ? seedanceOptionsOverride.seedance2Duration
      : seedance2Duration; // Saved Seedance 2.5 runs may carry Auto or up to 30 seconds.
    const seedance2DurationForRun: Seedance2DurationSelectionValue = isSeedance2DurationSelectionValue(seedance2DurationWideForRun)
      ? seedance2DurationWideForRun
      : '5'; // Every 2.0 model stays within its 4-15 second envelope.
    const seedance2GenerateAudioForRun = typeof seedanceOptionsOverride.seedance2GenerateAudio === 'boolean'
      ? seedanceOptionsOverride.seedance2GenerateAudio
      : seedance2GenerateAudio;
    const seedance2CameraFixedForRun = typeof seedanceOptionsOverride.seedance2CameraFixed === 'boolean'
      ? seedanceOptionsOverride.seedance2CameraFixed
      : seedance2CameraFixed;
    const seedance2OutputFormatForRun = isSeedance2OutputFormatSelectionValue(seedanceOptionsOverride.seedance2OutputFormat)
      ? seedanceOptionsOverride.seedance2OutputFormat
      : seedance2OutputFormat; // Only Volcengine Seedance 2.5 sends the container choice.
    const seedance25VariantForRun = isSeedance25Variant(seedanceOptionsOverride.seedance25Variant)
      ? seedanceOptionsOverride.seedance25Variant
      : seedance25Variant;
    const seedance25AspectRatioForRun = isSeedance25AspectRatioSelectionValue(seedanceOptionsOverride.seedance25AspectRatio)
      ? seedanceOptionsOverride.seedance25AspectRatio
      : seedance25AspectRatio;
    const seedance25ResolutionForRun = isSeedance25ResolutionSelectionValue(seedanceOptionsOverride.seedance25Resolution)
      ? seedanceOptionsOverride.seedance25Resolution
      : seedance25Resolution;
    const seedance25DurationForRun = isSeedance25DurationSelectionValue(seedanceOptionsOverride.seedance25Duration)
      ? seedanceOptionsOverride.seedance25Duration
      : seedance25Duration;
    const seedance25GenerateAudioForRun = typeof seedanceOptionsOverride.seedance25GenerateAudio === 'boolean'
      ? seedanceOptionsOverride.seedance25GenerateAudio
      : seedance25GenerateAudio;
    const seedance25DraftForRun = falVideoModelIdForRun === FAL_SEEDANCE_25_VIDEO_MODEL_ID && (generationOverride
      ? falOptionsOverride.seedance25Draft === true
      : seedance25Draft);
    const shouldMergeSeedanceReferenceIdsForRun = apiProviderForRun === 'fal'
      && falModelModeForRun === 'video'
      && (
        ((falVideoModelIdForRun === SEEDANCE_2_VIDEO_MODEL_ID || falVideoModelIdForRun === FAL_SEEDANCE_2_VIDEO_MODEL_ID || falVideoModelIdForRun === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID) && seedance2VariantForRun !== 'smart')
        || ((falVideoModelIdForRun === FAL_SEEDANCE_25_VIDEO_MODEL_ID || falVideoModelIdForRun === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) && seedance25VariantForRun === 'reference')
        || (falVideoModelIdForRun === MINIMAX_H3_VIDEO_MODEL_ID && miniMaxH3VariantForRun === 'reference')
        || (falVideoModelIdForRun === FLUX_3_VIDEO_MODEL_ID && flux3ModePolicyForRun.inputKind === 'keyframe-images')
        || isKlingV4GenerateModeForRun
        || isMuseVideo2GenerateModeForRun
        || isMuseVideo2ContinueModeForRun
      )
      && !generationOverride; // Multimodal reference models merge selected media into ordered labels.
    const basePrimaryImageIdForRun = generationOverride ? generationOverride.primaryImageId ?? null : primaryImageId;
    const shouldPreferSelectedStillImage = apiProviderForRun === 'fal'
      && falModelModeForRun === 'video'
      && !generationOverride
      && (
        falVideoModelIdForRun === WAN_ANIMATE_MODEL_ID
        || falVideoModelIdForRun === KLING_V3_CONTROL_VIDEO_MODEL_ID
        || falVideoModelIdForRun === SCAIL_VIDEO_MODEL_ID
      );
    const primaryImageIdForRun = shouldPreferSelectedStillImage
      ? resolveSelectedStillImageId(basePrimaryImageIdForRun, selectedImageIds, images)
      : basePrimaryImageIdForRun;
    const primaryImageForRun = primaryImageIdForRun
      ? images.find(img => img.id === primaryImageIdForRun) || null
      : null;
    const activePrimary = isImageCanvasMedia(primaryImageForRun) ? primaryImageForRun : null;
    const savedEditPaths = Array.isArray(generationOverride?.editPaths) ? generationOverride.editPaths : undefined;
    const canvasEditPaths = savedEditPaths ?? paths;
    const usesPicturePaths = Boolean(savedEditPaths) && generationOverride?.editPathSpace === 'picture';
    const editPathsForRun = usesPicturePaths || !activePrimary ? clonePathsForRetry(canvasEditPaths) : toPicturePaths(canvasEditPaths, activePrimary);
    const baseReferenceImageIdsForRun = generationOverride ? generationOverride.referenceImageIds ?? [] : referenceImageIds;
    const baseReferenceVideoIdsForRun = generationOverride ? generationOverride.referenceVideoIds ?? [] : referenceVideoIds;
    const baseReferenceAudioIdsForRun = generationOverride ? generationOverride.referenceAudioIds ?? [] : referenceAudioIds;
    const happyWanHasReferencesForRun = isHappyWanForRun && !happyWanUsesSourceForRun && usesHappyWanReferences(
      generationOverride ? 0 : selectedImageIds.length, Boolean(activePrimary),
      baseReferenceImageIdsForRun.length + baseReferenceVideoIdsForRun.length + baseReferenceAudioIdsForRun.length,
    );
    const normalizedKlingV4Prompt = normalizeSeedanceReferencePromptMentions(trimmedPrompt);
    const hasKlingV4ReferenceMentions = /(?<![A-Za-z0-9_@])@(Image|Video)\d+(?![A-Za-z0-9_])/.test(normalizedKlingV4Prompt);
    const isKlingV4ReferenceModeForRun = isKlingV4GenerateModeForRun && (
      baseReferenceImageIdsForRun.length > 0 || baseReferenceVideoIdsForRun.length > 0 || hasKlingV4ReferenceMentions
      || (!generationOverride && (selectedImageIds.length > 1 || selectedImageIds.some(id => images.find(image => image.id === id)?.mediaType === 'video')))
    ); // A lone still stays a first frame unless references or prompt labels require the reference endpoint.
    const shouldMergeSavedKlingV4Primary = Boolean(generationOverride) && isKlingV4ReferenceModeForRun
      && baseReferenceImageIdsForRun.length + baseReferenceVideoIdsForRun.length === 0 && Boolean(primaryImageIdForRun);
    const normalizedMuseVideo2Prompt = normalizeSeedanceReferencePromptMentions(trimmedPrompt);
    const hasMuseVideo2ReferenceMentions = hasMuseVideo2PromptMentions(normalizedMuseVideo2Prompt);
    const isMuseVideo2ReferenceModeForRun = isMuseVideo2GenerateModeForRun && (
      baseReferenceImageIdsForRun.length > 0
      || baseReferenceVideoIdsForRun.length > 0
      || baseReferenceAudioIdsForRun.length > 0
      || hasMuseVideo2ReferenceMentions
      || (!generationOverride && (
        selectedImageIds.length > 1
        || selectedImageIds.some(id => {
          const mediaType = images.find(image => image.id === id)?.mediaType;
          return mediaType === 'video' || mediaType === 'audio';
        })
      ))
    );
    const shouldMergeSavedMuseVideo2Primary = Boolean(generationOverride) && isMuseVideo2ReferenceModeForRun
      && baseReferenceImageIdsForRun.length + baseReferenceVideoIdsForRun.length + baseReferenceAudioIdsForRun.length === 0
      && Boolean(primaryImageIdForRun);
    const {
      referenceImageIds: mergedReferenceImageIdsForRun,
      referenceVideoIds: mergedReferenceVideoIdsForRun,
      referenceAudioIds: mergedReferenceAudioIdsForRun,
    } = buildEffectiveSeedanceReferenceIds({
      enabled: shouldMergeSeedanceReferenceIdsForRun || shouldMergeSavedKlingV4Primary || shouldMergeSavedMuseVideo2Primary
        || (!generationOverride && (happyWanHasReferencesForRun || happyWanUsesSourceForRun)),
      images,
      selectedImageIds: shouldMergeSavedKlingV4Primary || shouldMergeSavedMuseVideo2Primary ? [primaryImageIdForRun!] : happyWanUsesSourceForRun ? [] : selectedImageIds,
      referenceImageIds: baseReferenceImageIdsForRun,
      referenceVideoIds: baseReferenceVideoIdsForRun,
      referenceAudioIds: baseReferenceAudioIdsForRun,
      orderedReferenceIds: generationOverride ? [] : seedanceReferenceOrderIds,
    });
    const referenceImageIdsForRun = isKlingV45VideoModelForRun
      || (isKlingV4GenerateModeForRun && !isKlingV4ReferenceModeForRun)
      || (isMuseVideo2GenerateModeForRun && !isMuseVideo2ReferenceModeForRun) ? []
      : isHappyWanForRun && generationOverride && happyWanHasReferencesForRun && activePrimary
        ? [activePrimary.id, ...mergedReferenceImageIdsForRun.filter(id => id !== activePrimary.id)]
        : mergedReferenceImageIdsForRun;
    const elementImageIdsForRun = isKlingV4VideoModelForRun || isKlingV45VideoModelForRun || isMuseVideo2ModelForRun ? [] : generationOverride ? generationOverride.elementImageIds ?? [] : elementImageIds;
    const videoLastFrameImageIdForRun = isKlingV4EditModeForRun || isMuseVideo2ModelForRun ? null : generationOverride ? generationOverride.videoLastFrameImageId ?? null : videoLastFrameImageId;
    const sourceVideoIdForRun = isKlingV4GenerateModeForRun || isMuseVideo2GenerateModeForRun || (isHappyWanForRun && !happyWanUsesSourceForRun) ? null
      : (generationOverride ? generationOverride.sourceVideoId : sourceVideoId)
        ?? ((isKlingV4EditModeForRun && !generationOverride || isMuseVideo2ContinueModeForRun && !generationOverride || happyWanUsesSourceForRun) && primaryImageForRun?.mediaType === 'video'
          ? primaryImageForRun.id : null);
    const referenceVideoIdsForRun = (isKlingV4GenerateModeForRun && !isKlingV4ReferenceModeForRun)
      || (isMuseVideo2GenerateModeForRun && !isMuseVideo2ReferenceModeForRun) ? []
      : happyWanUsesSourceForRun || isMuseVideo2ContinueModeForRun ? mergedReferenceVideoIdsForRun.filter(id => id !== sourceVideoIdForRun)
        : mergedReferenceVideoIdsForRun;
    const referenceAudioIdsForRun = isMuseVideo2GenerateModeForRun && !isMuseVideo2ReferenceModeForRun
      ? []
      : mergedReferenceAudioIdsForRun;
    const sourceAudioIdForRun = generationOverride ? generationOverride.sourceAudioId ?? null : sourceAudioId;
    const flux3RunPlan = buildFlux3RunPlan({
      prompt: trimmedPrompt,
      variant: flux3VariantForRun,
      duration: flux3DurationForRun,
      primaryImageId: activePrimary?.id,
      lastFrameImageId: videoLastFrameImageIdForRun,
      referenceImageIds: referenceImageIdsForRun,
      sourceVideoId: sourceVideoIdForRun,
      selectedMediaIds: generationOverride ? undefined : selectedImageIds,
      keyframeTimings: flux3KeyframeTimingsForRun,
    });
    const klingO3KeepAudioForRun = typeof generationOverride?.falOptions?.klingO3KeepAudio === 'boolean'
      ? generationOverride.falOptions.klingO3KeepAudio
      : typeof legacyKlingOptions.klingO1KeepAudio === 'boolean'
        ? legacyKlingOptions.klingO1KeepAudio
        : klingO3KeepAudio;
    const usingTokenHub = apiProviderForRun !== 'google' && tokenHubModelForRun !== undefined;
    const usingVolcengineImage = apiProviderForRun !== 'google' && falModelModeForRun === 'image' && falModelIdForRun === SEEDREAM_55_VOLCENGINE_MODEL_ID;
    const usingJimengCanvasImage = apiProviderForRun !== 'google' && falModelModeForRun === 'image' && falModelIdForRun === SEEDREAM_55_JIMENG_CANVAS_MODEL_ID;
    const generationProviderForRun: GenerationProviderId = apiProviderForRun === 'google'
      ? 'google'
      : usingTokenHub
        ? 'tokenhub'
        : usingJimengCanvasImage || (falModelModeForRun === 'video' && (falVideoModelIdForRun === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID || falVideoModelIdForRun === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID || falVideoModelIdForRun === JIMENG_MULTIFRAME_VIDEO_MODEL_ID))
          ? 'jimeng'
          : usingVolcengineImage || (falModelModeForRun === 'video' && falVideoModelIdForRun === SEEDANCE_2_VIDEO_MODEL_ID)
            ? 'volcengine'
            : usingQianwenHappyWan ? 'qianwen' : 'fal';

    const usingFal = generationProviderForRun === 'fal';
    const usingVolcengine = generationProviderForRun === 'volcengine';
    const usingJimeng = generationProviderForRun === 'jimeng';
    const usesGlobalLoadingLock = generationProviderForRun === 'google';
    const isVideoMode = generationProviderForRun !== 'google' && falModelModeForRun === 'video';
    const isSeedream55ModelForRun = (usingFal || usingVolcengineImage || usingJimengCanvasImage) && !isVideoMode && Boolean(getSeedream55ModelProvider(falModelIdForRun));
    const isNanoBananaModel = !isVideoMode && isNanoBananaEditModelId(falModelIdForRun);
    const isGptImage26ModelForRun = !isVideoMode && isGptImage26Model(falModelIdForRun);
    const isGptImage25ModelForRun = !isVideoMode && isGptImage25Model(falModelIdForRun);
    const isIdeogram46ModelForRun = !isVideoMode && isIdeogram46Model(falModelIdForRun);
    const isKrea3ModelForRun = !isVideoMode && isKrea3Model(falModelIdForRun);
    const isGrokImagineModel = !isVideoMode && falModelIdForRun === GROK_IMAGINE_IMAGE_MODEL_ID; // Grok text-to-image.
    const isFlux3ImageModelForRun = !isVideoMode && falModelIdForRun === FLUX_3_TEXT_TO_IMAGE_MODEL_ID;
    const isRecraftV4ProModelForRun = usingFal && !isVideoMode && isRecraftV4ProModel(falModelIdForRun);
    const isCrystalUpscaleModel = !isVideoMode && falModelIdForRun === CRYSTAL_UPSCALER_MODEL_ID;
    const isSeedvrUpscaleModel = !isVideoMode && falModelIdForRun === 'fal-ai/seedvr/upscale/image';
    const isUpscaleModel = isCrystalUpscaleModel || isSeedvrUpscaleModel;
    const isKlingVideoModel = isVideoMode && falVideoModelIdForRun === KLING_VIDEO_MODEL_ID;
    const isKlingV3VideoModel = isVideoMode && falVideoModelIdForRun === KLING_V3_VIDEO_MODEL_ID;
    const isKlingO3VideoModel = isVideoMode && isKlingO3VideoModelId(falVideoModelIdForRun);
    const isKlingO3EditMode = isKlingO3VideoModel && klingO3VariantForRun === 'edit';
    const isKlingO3ReferenceMode = isKlingO3VideoModel && klingO3VariantForRun === 'reference';
    const isKlingO3VideoInputMode = isKlingO3EditMode;
    const isKlingV3ControlVideoModel = isVideoMode && falVideoModelIdForRun === KLING_V3_CONTROL_VIDEO_MODEL_ID;
    const isWanVisionEnhancerVideoModel = isVideoMode && falVideoModelIdForRun === WAN_VISION_ENHANCER_MODEL_ID;
    const isWanAnimateVideoModel = isVideoMode && falVideoModelIdForRun === WAN_ANIMATE_MODEL_ID;
    const isScailVideoModel = isVideoMode && falVideoModelIdForRun === SCAIL_VIDEO_MODEL_ID;
    const isLipsyncVideoModel = isVideoMode && falVideoModelIdForRun === SYNC_LIPSYNC_MODEL_ID;
    const isHeygenV3LipsyncVideoModel = isVideoMode && falVideoModelIdForRun === HEYGEN_V3_LIPSYNC_MODEL_ID;
    const isGrokImagineVideoModel = isVideoMode && falVideoModelIdForRun === GROK_IMAGINE_VIDEO_MODEL_ID;
    const isGrokImagineVideoEditMode = isGrokImagineVideoModel && primaryImageForRun?.mediaType === 'video';
    const isVeo31VideoModelForRun = isVideoMode && falVideoModelIdForRun === VEO_31_IMAGE_TO_VIDEO_MODEL_ID;
    const isWan27VideoModelForRun = isVideoMode && falVideoModelIdForRun === WAN_27_VIDEO_MODEL_ID;
    const isWan27ReferenceModeForRun = isWan27VideoModelForRun && wan27VideoVariantForRun === 'reference';
    const isWan27EditModeForRun = isWan27VideoModelForRun && wan27VideoVariantForRun === 'edit';
    const isFlux3VideoModelForRun = isVideoMode && falVideoModelIdForRun === FLUX_3_VIDEO_MODEL_ID;
    const isFlux3KeyframesModeForRun = isFlux3VideoModelForRun && flux3ModePolicyForRun.inputKind === 'keyframe-images';
    const isFlux3FflfModeForRun = isFlux3VideoModelForRun && flux3ModePolicyForRun.inputKind === 'first-last-images';
    const isFlux3ExtendModeForRun = isFlux3VideoModelForRun && flux3ModePolicyForRun.inputKind === 'source-video';
    const hasFlux3SmartUnsupportedSelectionForRun = isFlux3VideoModelForRun
      && flux3ModePolicyForRun.inputKind === 'optional-start-image'
      && (generationOverride
        ? primaryImageIdForRun !== null && !activePrimary
        : selectedImageIds.length > 1
          || selectedImageIds.some(selectedId => !isImageCanvasMedia(images.find(image => image.id === selectedId))));
    const isWanVideoInputMode = isWanVisionEnhancerVideoModel || isWanAnimateVideoModel;
    const isVeo31ExtendMode = isVeo31VideoModelForRun && veo31VariantForRun === 'extend';
    const isFalVideoInputMode = isWanVideoInputMode
      || isLipsyncVideoModel
      || isHeygenV3LipsyncVideoModel
      || isKlingV3ControlVideoModel
      || isVeo31ExtendMode
      || isScailVideoModel
      || isWan27EditModeForRun
      || isFlux3ExtendModeForRun
      || isKlingV4EditModeForRun
      || isMuseVideo2ContinueModeForRun
      || happyWanUsesSourceForRun;
    const actualKlingModelId = isKlingVideoModel ? getKlingActualModelId(klingVariantForRun) : null;
    const actualKlingO3ModelId = isKlingO3VideoModel ? getKlingO3VideoEndpoint(klingO3VariantForRun) : null;
    const actualKlingV3ControlModelId = isKlingV3ControlVideoModel ? KLING_V3_CONTROL_VIDEO_MODEL_ID : null;
    const actualWanAnimateModelId = isWanAnimateVideoModel ? getWanAnimateVideoEndpoint(wanAnimateVariantForRun) : null;
    const isVeo31TailCapable = isVeo31VideoModelForRun && veo31VariantForRun === 'i2v-fflf';
    const isFalSeedance2VideoModelForRun = isVideoMode && falVideoModelIdForRun === FAL_SEEDANCE_2_VIDEO_MODEL_ID;
    const isFalSeedance25VideoModelForRun = isVideoMode && falVideoModelIdForRun === FAL_SEEDANCE_25_VIDEO_MODEL_ID;
    const isMiniMaxH3VideoModelForRun = isVideoMode && falVideoModelIdForRun === MINIMAX_H3_VIDEO_MODEL_ID;
    const isJimengSeedance2VideoModelForRun = isVideoMode && falVideoModelIdForRun === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID;
    const isJimengSeedance25VideoModelForRun = isVideoMode && falVideoModelIdForRun === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID;
    const isJimengMultiframeVideoModelForRun = isVideoMode && falVideoModelIdForRun === JIMENG_MULTIFRAME_VIDEO_MODEL_ID;
    const isAnySeedance2VideoModelForRun = isVideoMode && (falVideoModelIdForRun === SEEDANCE_2_VIDEO_MODEL_ID || isFalSeedance2VideoModelForRun || isJimengSeedance2VideoModelForRun);
    const isSeedance2ReferenceModeForRun = isAnySeedance2VideoModelForRun && seedance2VariantForRun === 'reference';
    const isSeedance25ReferenceModeForRun = (isFalSeedance25VideoModelForRun || isJimengSeedance25VideoModelForRun) && seedance25VariantForRun === 'reference';
    const isMiniMaxH3ReferenceModeForRun = isMiniMaxH3VideoModelForRun && miniMaxH3VariantForRun === 'reference';
    const isMultimodalReferenceModeForRun = isSeedance2ReferenceModeForRun || isSeedance25ReferenceModeForRun || isMiniMaxH3ReferenceModeForRun || isFlux3KeyframesModeForRun || isKlingV4ReferenceModeForRun || isMuseVideo2ReferenceModeForRun;
    const omitVideoPrimaryImage = isWan27ReferenceModeForRun || isMultimodalReferenceModeForRun
      || isKlingV4EditModeForRun || isMuseVideo2ContinueModeForRun || happyWanHasReferencesForRun || happyWanUsesSourceForRun;
    const shouldPersistReferenceInputsForRun = (!isMiniMaxH3VideoModelForRun || isMiniMaxH3ReferenceModeForRun) && !isKlingV45VideoModelForRun;
    const wan27AudioIdForRun = isWan27VideoModelForRun && !isWan27ReferenceModeForRun && !isWan27EditModeForRun ? sourceAudioIdForRun : null; // Wan 2.7 Smart supports optional audio.
    const videoDurationForRun: FalVideoDuration | undefined = isKlingVideoModel
      ? (falVideoDurationForRun === '10' ? '10' : '5')
      : undefined;
    const normalizedVideoNegativePrompt =
      (isKlingVideoModel || isKlingV3VideoModel || isWanVisionEnhancerVideoModel || isVeo31VideoModelForRun || isWan27VideoModelForRun)
        ? videoNegativePromptForRun.trim()
        : '';
    const hasVideoNegativePrompt = normalizedVideoNegativePrompt.length > 0;
    const requestedImageKind = (overrideKind ? overrideKind === 'text_to_image' : !activePrimary || isRecraftV4ProModelForRun)
      ? 'text_to_image' : 'image_edit';
    let nanoBananaSettingsForRun: NanoBananaRunSettings | undefined;
    let ideogram46SettingsForRun: Ideogram46RunSettings | undefined;
    let gptImage26SettingsForRun: GptImage26RunSettings | undefined;
    let seedream55SettingsForRun: Seedream55RunSettings | undefined;
    let gptImage25SettingsForRun: GptImage25RunSettings | undefined;
    let tokenHubOperation: TokenHubImageOperation | undefined;
    let krea3SettingsForRun: Krea3RunSettings | undefined;
    let grokImageSettingsForRun: GrokImageRunSettings | undefined;
    const flux3ImageSettingsForRun: Flux3ImageRunSettings | undefined = usingFal && isFlux3ImageModelForRun
      ? resolveFlux3ImageRunSettings({
        kind: requestedImageKind,
        ...(generationOverride ? falOptionsOverride : { flux3ImageAspectRatio, flux3ImageResolution, fluxImageBoundingBoxes }),
      }) : undefined;
    const retryPlacement = retryJobId ? generationOverride?.fluxImageRetryPlacement : undefined;
    const layoutFrame = options.fluxImageLayoutFrame;
    const layoutAnchor = layoutFrame ? { x: layoutFrame.x + layoutFrame.width + 20, y: layoutFrame.y } : undefined;
    const retryAnchor = retryPlacement?.documentVersion === originatingDocumentVersion ? retryPlacement?.anchor : undefined;
    const fluxImagePlacementAnchor = flux3ImageSettingsForRun?.boundingBoxes.length
      ? layoutAnchor ?? retryAnchor
      : undefined;
    let recraftSettingsForRun: RecraftRunSettings | undefined;
    if (isSeedream55ModelForRun || (usingFal && (isKrea3ModelForRun || isNanoBananaModel || isIdeogram46ModelForRun || isGptImage25ModelForRun || isGptImage26ModelForRun || isGrokImagineModel || isRecraftV4ProModelForRun))) {
      try {
        const commonRunInput = {
          kind: requestedImageKind,
          imageSizeSelection: generationOverride ? falOptionsOverride.imageSizeSelection : falImageSizeSelectionForRun,
          numImages: generationOverride ? falOptionsOverride.numImages : falNumImagesForRun,
        } as const;
        const validation = generationOverride ? 'restore' : 'strict';
        if (isNanoBananaModel) {
          nanoBananaSettingsForRun = resolveNanoBananaRunSettings({
            ...commonRunInput, modelId: falModelIdForRun,
            aspectRatioSelection: generationOverride ? falOptionsOverride.aspectRatioSelection : falAspectRatioSelectionForRun,
            resolution: generationOverride ? falOptionsOverride.resolutionSelection : falResolutionSelectionForRun,
            webSearch: generationOverride ? falOptionsOverride.nanoBananaWebSearch : nanoBananaWebSearch,
            thinkingLevel: generationOverride ? falOptionsOverride.nanoBananaThinkingLevel : nanoBananaThinkingLevel,
          }, validation);
        } else if (isIdeogram46ModelForRun) {
          const isLegacyIdeogram45Run = typeof rawOverrideModelId === 'string'
            && (IDEOGRAM_46_LEGACY_MODEL_IDS as readonly string[]).includes(rawOverrideModelId);
          const ideogramAnnotationModeForRun = (generationOverride
            ? (generationOverride.falOptions?.ideogram46AnnotationMode ?? (isLegacyIdeogram45Run ? 'reference' : falOptionsOverride.ideogram46AnnotationMode))
            : ideogram46AnnotationMode) ?? 'mask';
          const ideogramHasMaskForRun = requestedImageKind === 'image_edit'
            && hasIdeogram46MaskPaths(editToolForRun, editPathsForRun, ideogramAnnotationModeForRun);
          const ideogramSourceDimensions = activePrimary
            ? {
                width: activePrimary.naturalWidth || activePrimary.width,
                height: activePrimary.naturalHeight || activePrimary.height,
              }
            : undefined;
          ideogram46SettingsForRun = resolveIdeogram46RunSettings({
            ...commonRunInput,
            quality: generationOverride
              ? (generationOverride.falOptions?.ideogram46Quality ?? generationOverride.falOptions?.ideogram45Quality ?? falOptionsOverride.ideogram46Quality)
              : ideogram46Quality,
            editPrecision: generationOverride
              ? (generationOverride.falOptions?.ideogram46EditPrecision ?? generationOverride.falOptions?.ideogram45EditPrecision ?? falOptionsOverride.ideogram46EditPrecision)
              : ideogram46EditPrecision,
            background: generationOverride ? falOptionsOverride.ideogram46Background : ideogram46Background,
            enablePromptExpansion: generationOverride ? falOptionsOverride.ideogram46PromptExpansion : ideogram46PromptExpansion,
            annotationMode: ideogramAnnotationModeForRun,
            contextWindow: generationOverride ? falOptionsOverride.ideogram46ContextWindow : ideogram46ContextWindow,
            contextWindowBox: generationOverride ? falOptionsOverride.ideogram46ContextWindowBox : ideogram46ContextWindowBox,
            hasMask: ideogramHasMaskForRun,
            sourceDimensions: ideogramSourceDimensions,
          }, validation);
        } else if (isSeedream55ModelForRun) {
          seedream55SettingsForRun = resolveSeedream55RunSettings(requestedImageKind, generationOverride ? falOptionsOverride : {
            imageSizeSelection: falImageSizeSelectionForRun,
            numImages: falNumImagesForRun,
            seedream55Background,
            seedream55OutputFormat,
          }, validation, falModelIdForRun);
        } else if (isGptImage26ModelForRun) {
          const selectedFormat = generationOverride ? falOptionsOverride.gptImage26OutputFormat : gptImage26OutputFormat;
          gptImage26SettingsForRun = resolveGptImage26RunSettings({
            ...commonRunInput,
            quality: generationOverride ? falOptionsOverride.gptImage26Quality : gptImage26Quality,
            background: generationOverride ? falOptionsOverride.gptImage26Background : gptImage26Background,
            reasoningEffort: generationOverride ? falOptionsOverride.gptImage26ReasoningEffort : gptImage26ReasoningEffort,
            frameCount: generationOverride ? falOptionsOverride.gptImage26FrameCount : gptImage26FrameCount,
            frameDurationMs: generationOverride ? falOptionsOverride.gptImage26FrameDurationMs : gptImage26FrameDurationMs,
            outputFormat: requestedImageKind === 'image_edit' && selectedFormat === 'svg' ? 'png' : selectedFormat,
            numImages: requestedImageKind === 'text_to_image' && selectedFormat === 'svg' ? 1 : commonRunInput.numImages,
          }, validation);
        } else if (isGptImage25ModelForRun) {
          gptImage25SettingsForRun = resolveGptImage25RunSettings({
            ...commonRunInput,
            modelId: generationOverride?.modelId,
            variant: generationOverride ? generationOverride.falOptions?.gptImage25Variant : gptImage25Variant,
            quality: generationOverride ? falOptionsOverride.gptImage25Quality : gptImage25Quality,
            background: generationOverride ? falOptionsOverride.gptImage25Background : gptImage25Background,
          }, validation);
        } else if (isKrea3ModelForRun) {
          krea3SettingsForRun = resolveKrea3RunSettings({
            ...commonRunInput,
            variant: generationOverride ? falOptionsOverride.krea3Variant : krea3Variant,
            reasoningLevel: generationOverride ? falOptionsOverride.krea3ReasoningLevel : krea3ReasoningLevel,
          }, validation);
        } else if (isGrokImagineModel) {
          grokImageSettingsForRun = resolveGrokImageRunSettings({
            ...commonRunInput,
            aspectRatio: generationOverride ? falOptionsOverride.grokImageAspectRatio ?? falOptionsOverride.aspectRatioSelection : grokImageAspectRatio,
            resolution: generationOverride ? falOptionsOverride.grokImageResolution : grokImageResolution,
            quality: generationOverride ? falOptionsOverride.grokImageQuality : grokImageQuality,
            outputFormat: generationOverride ? falOptionsOverride.grokImageOutputFormat : grokImageOutputFormat,
            imagePassthrough: generationOverride ? falOptionsOverride.grokImagePassthrough : grokImagePassthrough,
            enableSafetyChecker: generationOverride ? falOptionsOverride.grokImageEnableSafetyChecker : grokImageEnableSafetyChecker,
          }, validation);
        } else {
          recraftSettingsForRun = resolveRecraftRunSettings({
            imageSize: generationOverride ? falOptionsOverride.recraftImageSize : recraftImageSize,
            backgroundColor: generationOverride ? falOptionsOverride.recraftBackgroundColor : recraftBackgroundColor,
            colors: generationOverride ? falOptionsOverride.recraftColors : recraftColors,
          }, validation);
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : { key: 'generation.imageOptions' });
        return;
      }
    }
    if (usingTokenHub) {
      try {
        tokenHubOperation = resolveTokenHubImageOperation({
          modelId: tokenHubModelForRun,
          kind: requestedImageKind,
          validation: generationOverride ? 'restore' : 'strict',
          options: generationOverride ? falOptionsOverride : {
            numImages: falNumImagesForRun,
            aspectRatioSelection: falAspectRatioSelectionForRun,
            resolutionSelection: falResolutionSelectionForRun,
            imageSizeSelection: falImageSizeSelectionForRun,
            tokenHubNanoBananaWebSearch,
            tokenHubNanoBananaThinkingLevel,
            tokenHubGptImage25Variant,
            tokenHubGptImage25Quality,
            tokenHubGptImage25Background,
          },
        });
      } catch (error) {
        setError(error instanceof Error ? error.message : { key: 'generation.imageOptions' });
        return;
      }
    }
    const isTextToImage = (tokenHubOperation?.kind ?? requestedImageKind) === 'text_to_image';
    const isWanPromptOptional = usingFal && isVideoMode && (isWanVisionEnhancerVideoModel || isWanAnimateVideoModel || (isWan27VideoModelForRun && !isWan27ReferenceModeForRun && !isWan27EditModeForRun && Boolean(activePrimary)));
    const isKlingV3ControlPromptOptional = usingFal && isVideoMode && isKlingV3ControlVideoModel;
    const isKlingV45PromptOptional = usingFal && isVideoMode && isKlingV45VideoModelForRun && (Boolean(activePrimary) || Boolean(videoLastFrameImageIdForRun));
    const requiresAudioInput = isLipsyncVideoModel || isHeygenV3LipsyncVideoModel;
    const requiresPrompt = !(usingFal && (isUpscaleModel || isWanPromptOptional || isKlingV3ControlPromptOptional || isKlingV45PromptOptional || requiresAudioInput))
      && !(usingJimeng && isMultimodalReferenceModeForRun);
    const requiresVideoSourceImage = usingFal && isVideoMode && !isHappyWanForRun && !isKlingV4VideoModelForRun && !isKlingV45VideoModelForRun && !isMuseVideo2ModelForRun && !isKlingV3VideoModel && !isMiniMaxH3VideoModelForRun && !isFlux3VideoModelForRun && !isAnySeedance2VideoModelForRun && !isFalSeedance25VideoModelForRun && !isWan27VideoModelForRun && !isKlingO3VideoInputMode && !isFalVideoInputMode
      && !(isGrokImagineVideoModel && isGrokImagineVideoEditMode);
    const generationKind: GenerationKind = overrideKind
      ?? (isVideoMode
        ? 'video'
        : isTextToImage
          ? 'text_to_image'
          : isUpscaleModel
            ? 'upscale'
            : 'image_edit');

    if (isUnsupportedLegacyKlingO1RefV2VRerun) {
      setError({ key: 'generation.videoModelRetired' });
      return;
    }

    if (isJimengMultiframeVideoModelForRun) {
      setError('Jimeng Multi-frame is retired. Select a supported video model to start a new generation.');
      return;
    }

    if (requiresPrompt && !trimmedUserPrompt) {
      setError(isVideoMode
        ? 'Please describe the video you want to create.'
        : isTextToImage
          ? 'Please describe the image you want to create.'
          : 'Please write a prompt to describe your edit.');
      return;
    }

    if (usingFal && isKlingV3VideoModel && klingV3MultiPromptEnabledForRun && !klingV3MultiPromptForRun.trim()) {
      setError({ key: 'generation.klingSecondPrompt' });
      return;
    }

    if (usingFal && isVideoMode && isWan27ReferenceModeForRun && referenceImageIdsForRun.length + referenceVideoIdsForRun.length === 0) {
      setError({ key: 'generation.wanReference' });
      return;
    }

    if (requiresVideoSourceImage && !activePrimary) {
      setError({ key: 'generation.pickFirstFrame' });
      return;
    }

    const happyWanReferenceVideos = isHappyWanForRun ? referenceVideoIdsForRun.map(id => images.find(image => image.id === id))
      .filter(video => video?.mediaType === 'video') : [];
    const happyWanReferenceAudios = isHappyWanForRun ? referenceAudioIdsForRun.map(id => images.find(image => image.id === id))
      .filter(audio => audio?.mediaType === 'audio') : [];
    if (isHappyWanForRun && !resumeQianwenTaskId) {
      if (generationOverride?.primaryImageId && !happyWanUsesSourceForRun && !activePrimary) {
        setError({ key: 'generation.pickFirstFrame' });
        return;
      }
      const happyWanSource = happyWanUsesSourceForRun
        ? images.find(image => image.id === sourceVideoIdForRun && image.mediaType === 'video') : undefined;
      const limits = getHappyWanReferenceLimits(happyWanForRun.action);
      const counts = { images: referenceImageIdsForRun.length, videos: referenceVideoIdsForRun.length, audios: referenceAudioIdsForRun.length };
      const conflict = getHappyWanInputConflict(happyWanForRun.action, {
        hasSource: Boolean(happyWanSource),
        hasEndFrame: Boolean(videoLastFrameImageIdForRun),
        imageCount: counts.images, videoCount: counts.videos, audioCount: counts.audios,
      });
      if (conflict) {
        setError({ key: conflict });
        return;
      }
      if (counts.images > limits.images || counts.videos > limits.videos || counts.audios > limits.audios) {
        setError({ key: 'model.status.refsLimit', values: { model: 'HappyWan', ...limits } });
        return;
      }
      if (happyWanReferenceVideos.length !== counts.videos || happyWanReferenceAudios.length !== counts.audios
        || referenceImageIdsForRun.some(id => !isImageCanvasMedia(images.find(image => image.id === id)))) {
        setError({ key: 'model.happyWan.missingReference' });
        return;
      }
      const inputClips = usingQianwenHappyWan && happyWanSource ? [happyWanSource, ...happyWanReferenceVideos] : happyWanReferenceVideos;
      const inputDuration = inputClips.reduce((seconds, clip) => seconds + (getCanvasMediaDurationSeconds(clip) ?? 0), 0);
      if (inputDuration > 45) {
        setError({ key: 'model.happyWan.referenceVideoDuration' });
        return;
      }
      if (trimmedPrompt.length > 25000) {
        setError({ key: 'model.happyWan.promptLength', values: { max: 25000 } });
        return;
      }
      if (getSeedanceReferencePromptMentionError(trimmedPrompt, {
        imageCount: counts.images,
        videoCount: counts.videos + Number(happyWanUsesSourceForRun),
        audioCount: counts.audios,
      }, 'HappyWan')) {
        setError({ key: 'model.happyWan.invalidMention' });
        return;
      }
    }

    if (isKlingV45VideoModelForRun) {
      if ((primaryImageIdForRun && !activePrimary)
        || (!generationOverride && selectedImageIds.some(id => !isImageCanvasMedia(images.find(image => image.id === id))))) {
        setError({ key: 'generation.klingV45StillOnly' });
        return;
      }
      if (trimmedUserPrompt && !isKlingV45PromptWithinLimit(trimmedUserPrompt)) {
        setError({ key: 'generation.klingV45PromptLimit' });
        return;
      }
      if (activePrimary) {
        const startFrameError = getKlingV45ImageDimensionsErrorCode(activePrimary.naturalWidth || activePrimary.width, activePrimary.naturalHeight || activePrimary.height);
        if (startFrameError) {
          setError({ key: startFrameError === 'min_size' ? 'generation.klingV45StartMinSize' : 'generation.klingV45StartAspectRatio' });
          return;
        }
      }
      if (videoLastFrameImageIdForRun) {
        const endFrame = images.find(image => image.id === videoLastFrameImageIdForRun);
        if (!isImageCanvasMedia(endFrame)) {
          setError({ key: 'generation.klingV45StillOnly' });
          return;
        }
        const endFrameError = getKlingV45ImageDimensionsErrorCode(endFrame.naturalWidth || endFrame.width, endFrame.naturalHeight || endFrame.height);
        if (endFrameError) {
          setError({ key: endFrameError === 'min_size' ? 'generation.klingV45EndMinSize' : 'generation.klingV45EndAspectRatio' });
          return;
        }
      }
    }

    if (isKlingV4VideoModelForRun) {
      const hasUnsupportedAudio = baseReferenceAudioIdsForRun.length > 0 || referenceAudioIdsForRun.length > 0 || sourceAudioIdForRun
        || primaryImageForRun?.mediaType === 'audio'
        || (!generationOverride && selectedImageIds.some(id => images.find(image => image.id === id)?.mediaType === 'audio'))
        || /(?<![A-Za-z0-9_@])@Audio\d+(?![A-Za-z0-9_])/.test(normalizedKlingV4Prompt);
      if (hasUnsupportedAudio) {
        setError({ key: 'generation.klingNoAudio' });
        return;
      }
      if (referenceImageIdsForRun.length > KLING_V4_REFERENCE_IMAGE_LIMIT || referenceVideoIdsForRun.length > KLING_V4_REFERENCE_VIDEO_LIMIT) {
        setError(`Kling 4 supports up to ${KLING_V4_REFERENCE_IMAGE_LIMIT} image references and ${KLING_V4_REFERENCE_VIDEO_LIMIT} video references.`);
        return;
      }
      if (baseReferenceImageIdsForRun.some(id => !isImageCanvasMedia(images.find(image => image.id === id)))
        || referenceImageIdsForRun.some(id => !isImageCanvasMedia(images.find(image => image.id === id)))
        || baseReferenceVideoIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'video')
        || referenceVideoIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'video')) {
        setError({ key: 'generation.klingMissingRefs' });
        return;
      }
      if (isKlingV4EditModeForRun) {
        if (!sourceVideoIdForRun || !images.some(image => image.id === sourceVideoIdForRun && image.mediaType === 'video')) {
          setError({ key: 'generation.klingSourceRequired' });
          return;
        }
        if (referenceVideoIdsForRun.length > 0) {
          setError({ key: 'generation.klingOnlyImage' });
          return;
        }
      } else if (videoLastFrameImageIdForRun && isKlingV4ReferenceModeForRun) {
        setError({ key: 'generation.klingEndConflict' });
        return;
      } else if (videoLastFrameImageIdForRun && !activePrimary) {
        setError({ key: 'generation.klingFirstFrame' });
        return;
      } else if (!isKlingV4ReferenceModeForRun && primaryImageIdForRun && !activePrimary) {
        setError({ key: 'generation.klingMissingFirstFrame' });
        return;
      }
      const promptMentionError = getSeedanceReferencePromptMentionError(normalizedKlingV4Prompt, {
        imageCount: referenceImageIdsForRun.length,
        videoCount: isKlingV4EditModeForRun ? 1 : referenceVideoIdsForRun.length,
        audioCount: 0,
      }, 'Kling 4');
      if (promptMentionError) {
        setError(promptMentionError);
        return;
      }
    }

    if (isMuseVideo2ModelForRun) {
      if (
        referenceImageIdsForRun.length > MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT
        || referenceVideoIdsForRun.length > MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT
        || referenceAudioIdsForRun.length > MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT
      ) {
        setError({
          key: 'model.status.refsLimit',
          values: {
            model: 'Muse Video 2',
            images: MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
            videos: MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
            audios: MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
          },
        });
        return;
      }
      if (
        baseReferenceImageIdsForRun.some(id => !isImageCanvasMedia(images.find(image => image.id === id)))
        || referenceImageIdsForRun.some(id => !isImageCanvasMedia(images.find(image => image.id === id)))
        || baseReferenceVideoIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'video')
        || referenceVideoIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'video')
        || baseReferenceAudioIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'audio')
        || referenceAudioIdsForRun.some(id => images.find(image => image.id === id)?.mediaType !== 'audio')
      ) {
        setError({ key: 'model.museVideo2.missingReference' });
        return;
      }
      if (isMuseVideo2ContinueModeForRun) {
        const continueSource = sourceVideoIdForRun
          ? images.find(image => image.id === sourceVideoIdForRun && image.mediaType === 'video')
          : undefined;
        if (!continueSource) {
          setError({ key: 'model.museVideo2.sourceRequired' });
          return;
        }
        if (referenceVideoIdsForRun.length > 0) {
          setError({ key: 'model.museVideo2.continueNoVideoRef' });
          return;
        }
        const sourceDuration = getCanvasMediaDurationSeconds(continueSource);
        if (sourceDuration !== null && sourceDuration < MUSE_VIDEO_2_MIN_INPUT_VIDEO_SECONDS) {
          setError({ key: 'model.museVideo2.videoMinDuration' });
          return;
        }
      } else {
        if (!isMuseVideo2ReferenceModeForRun && primaryImageIdForRun && !activePrimary) {
          setError({ key: 'model.museVideo2.missingStartImage' });
          return;
        }
        const museVideoItems = referenceVideoIdsForRun
          .map(id => images.find(image => image.id === id))
          .filter((item): item is CanvasImage => Boolean(item && item.mediaType === 'video'));
        const durations = museVideoItems.map(getCanvasMediaDurationSeconds);
        if (durations.some(duration => duration !== null && duration < MUSE_VIDEO_2_MIN_INPUT_VIDEO_SECONDS)) {
          setError({ key: 'model.museVideo2.videoMinDuration' });
          return;
        }
        const combinedDuration = durations.reduce<number>((sum, duration) => sum + (duration ?? 0), 0);
        if (combinedDuration > MUSE_VIDEO_2_MAX_COMBINED_INPUT_VIDEO_SECONDS) {
          setError({ key: 'model.museVideo2.videoCombinedDuration' });
          return;
        }
      }
      const museEndpoint = resolveMuseVideo2Endpoint({
        variant: museVideo2SettingsForRun.variant,
        hasStartImage: Boolean(!isMuseVideo2ReferenceModeForRun && !isMuseVideo2ContinueModeForRun && activePrimary),
        referenceImageCount: referenceImageIdsForRun.length,
        referenceVideoCount: referenceVideoIdsForRun.length,
        referenceAudioCount: referenceAudioIdsForRun.length,
        hasPromptMentions: hasMuseVideo2ReferenceMentions,
      });
      const promptMaxLength = getMuseVideo2PromptMaxLength(museEndpoint);
      if (normalizedMuseVideo2Prompt.length > promptMaxLength) {
        setError({ key: 'model.museVideo2.promptLength', values: { max: promptMaxLength } });
        return;
      }
      const promptMentionError = getSeedanceReferencePromptMentionError(normalizedMuseVideo2Prompt, {
        imageCount: referenceImageIdsForRun.length,
        videoCount: isMuseVideo2ContinueModeForRun ? 1 : referenceVideoIdsForRun.length,
        audioCount: referenceAudioIdsForRun.length,
      }, 'Muse Video 2');
      if (promptMentionError) {
        setError(promptMentionError);
        return;
      }
    }

    if (usingFal && isVideoMode && isWanAnimateVideoModel && !activePrimary) {
      setError({ key: 'generation.replaceCharacter' });
      return;
    }

    if (usingFal && isVideoMode && isKlingV3ControlVideoModel && !activePrimary) {
      setError({ key: 'generation.motionCharacter' });
      return;
    }
    if (usingFal && isVideoMode && isScailVideoModel && !activePrimary) {
      setError({ key: 'generation.scailStill' });
      return;
    }

    if (usingFal && isVideoMode && requiresAudioInput) {
      if (!sourceVideoIdForRun) {
        setError({ key: 'model.status.lipsyncVideo' });
        return;
      }
      if (!sourceAudioIdForRun) {
        setError({ key: 'model.status.lipsyncAudio' });
        return;
      }
    }
    if (usingFal && isFlux3VideoModelForRun) {
      if (hasFlux3SmartUnsupportedSelectionForRun) {
        setError(generationOverride
          ? 'Flux 3 Smart could not find its starting image on the canvas.'
          : 'Flux 3 Smart supports at most one selected still image. Clear extra images, videos, or audio.');
        return;
      }
      if (flux3RunPlan.error) {
        setError(flux3RunPlan.error);
        return;
      }
      if (isFlux3ExtendModeForRun) {
        const source = sourceVideoIdForRun ? images.find(image => image.id === sourceVideoIdForRun && image.mediaType === 'video') : null;
        if (!source) {
          setError({ key: 'generation.fluxSource' });
          return;
        }
        const sourceFileError = getFlux3ExtendVideoFileError(source.file);
        if (sourceFileError) {
          setError(sourceFileError);
          return;
        }
        const sourceDuration = await resolveOptionalCanvasMediaDurationSeconds(source);
        if (workspaceSignal?.aborted) return;
        if (sourceDuration !== null && sourceDuration >= FLUX3_EXTEND_MAX_SECONDS) {
          setError({ key: 'generation.fluxLength' });
          return;
        }
      }
    }
    if (isVideoMode) {
      const videoQueueProvider = usingQianwenHappyWan ? 'qianwen' : 'fal';
      const baseModelLabel = getFalModelLabel(falModelIdForRun);
      const klingO3VariantLabel = klingO3VariantForRun === 'edit' ? 'Edit' : 'Reference';
      const veo31VariantLabel = veo31VariantForRun === 'extend' ? 'Extend' : 'i2v/FFLF';
      const jobModelLabel = isMuseVideo2ModelForRun
        ? `${baseModelLabel} ${isMuseVideo2ContinueModeForRun ? 'Continue' : 'Generate'}`
        : isKlingV4VideoModelForRun
        ? `${baseModelLabel} ${isKlingV4EditModeForRun ? 'Edit' : 'Generate'}`
        : isKlingVideoModel
          ? `${baseModelLabel} ${klingVariantForRun === 'pro' ? 'Pro' : 'Standard'}`
        : isKlingV3VideoModel
          ? `${baseModelLabel}${klingV3MultiPromptEnabledForRun ? ' Multi' : ' Smart'}`
          : isKlingO3VideoModel
            ? `${baseModelLabel} ${klingO3VariantLabel}`
            : isKlingV3ControlVideoModel
              ? baseModelLabel
              : isVeo31VideoModelForRun
                ? `${baseModelLabel} ${veo31VariantLabel}`
                : isWanAnimateVideoModel
                  ? `${baseModelLabel} ${wanAnimateVariantForRun === 'replace' ? 'Keep BG' : 'Replace BG'}`
                  : isWan27VideoModelForRun
                    ? `${baseModelLabel} ${wan27VideoVariantForRun === 'reference' ? 'Reference' : wan27VideoVariantForRun === 'edit' ? 'Edit' : 'Smart'}`
                  : isFalSeedance2VideoModelForRun || isJimengSeedance2VideoModelForRun
                    ? buildSeedance2ModelLabel(baseModelLabel, seedance2VariantForRun)
                  : isFalSeedance25VideoModelForRun || isJimengSeedance25VideoModelForRun
                    ? buildSeedance2ModelLabel(baseModelLabel, seedance25VariantForRun)
                  : isMiniMaxH3VideoModelForRun
                    ? `${baseModelLabel} ${miniMaxH3VariantForRun === 'reference' ? 'Reference' : 'Standard'}`
                  : isFlux3VideoModelForRun
                    ? `${baseModelLabel} ${flux3RunPlan.policy.label}`
                    : baseModelLabel;
      if (usingVolcengine || usingJimeng) {
        const queueJobId = retryJobId ?? crypto.randomUUID();
        const localBackendProvider: Extract<GenerationProviderId, 'volcengine' | 'jimeng'> = usingJimeng ? 'jimeng' : 'volcengine';
        const isJimeng25 = usingJimeng && isJimengSeedance25VideoModelForRun;
        const volcengineModel = getSeedance2VolcengineModelCapabilities(seedance2VolcengineModelForRun);
        const resumeJobId = usingJimeng ? options.resumeJimengCanvasJobId
          : volcengineModel.provider === 'tokenhub' ? options.resumeSeedanceJobId : undefined;
        const canvasRequestId = options.jimengCanvasAttemptId ?? (usingJimeng ? crypto.randomUUID() : queueJobId);
        const isVolcengineSeedance25 = usingVolcengine && volcengineModel.family === '2.5';
        const supportsOutputFormat = usingVolcengine && volcengineModel.supportsOutputFormat;
        if (usingVolcengine && volcengineModel.provider === 'tokenhub' && !tokenHubSeedanceEnabled) {
          setError({ key: 'generation.tokenhubUnavailable' });
          return;
        }
        const safeVolcengineSettings = getVolcengineSafeSeedance2Settings(seedance2VolcengineModelForRun, {
          seedance2Variant: seedance2VariantForRun,
          seedance2AspectRatio: seedance2AspectRatioForRun,
          seedance2Resolution: seedance2ResolutionForRun,
          seedance2Duration: seedance2DurationWideForRun,
          seedance2CameraFixed: seedance2CameraFixedForRun,
        }, Boolean(activePrimary));
        const seedance2VolcengineDurationForRun = safeVolcengineSettings.seedance2Duration;
        const jimengSeedance25AspectRatioForRun = normalizeJimengSeedance25AspectRatio(seedance25AspectRatioForRun); // Persist provider-valid values for retries and snapshots.
        const jimengSeedance25DurationForRun = normalizeJimengSeedance25Duration(seedance25DurationForRun);
        const localVariant = isJimeng25 ? seedance25VariantForRun : usingJimeng ? seedance2VariantForRun : safeVolcengineSettings.seedance2Variant;
        const localAspectRatio = isJimeng25 ? jimengSeedance25AspectRatioForRun : usingJimeng ? seedance2AspectRatioForRun : safeVolcengineSettings.seedance2AspectRatio;
        const arkSettings = usingVolcengine
          ? getActiveVolcengineSettings(seedance2VolcengineModelForRun, localVariant, generationOverride
            ? volcengineOptionsOverride.seedanceArkSettings
            : seedanceArkSettings)
          : {};
        const hasArkSettings = Object.keys(arkSettings).length > 0;
        const arkResolution = arkSettings.draft ? '480p' : safeVolcengineSettings.seedance2Resolution;
        const localResolution = isJimeng25 ? normalizeJimengSeedance25Resolution(seedance25ResolutionForRun) : usingJimeng ? seedance2ResolutionForRun : arkResolution;
        const localDuration = isJimeng25 ? jimengSeedance25DurationForRun : seedance2DurationForRun;
        const localModelVersion = isJimeng25 ? 'seedance2.5' : seedance2JimengModelVersionForRun;
        const savedJimengCanvasModel = getSavedJimengCanvasVideoModel(generationOverride);
        if (usingJimeng && generationOverride?.jimengOptions?.canvasModel !== undefined && !savedJimengCanvasModel) {
          setError({ key: 'generation.jimengModelInvalid' });
          return;
        }
        const jimengCanvasModel = usingJimeng
          ? savedJimengCanvasModel ?? (resolveJimengCanvasVideoModel
            ? resolveJimengCanvasVideoModel(localModelVersion)
            : getJimengCanvasVideoModel(localModelVersion, undefined))
          : undefined;
        if (jimengCanvasModel === null) {
          setError(JIMENG_CANVAS_VIDEO_CATALOG_PENDING);
          return;
        }
        const jobModelLabel = usingJimeng
          ? isJimeng25
            ? buildSeedance2ModelLabel(baseModelLabel, seedance25VariantForRun)
            : buildJimengSeedance2ModelLabel(baseModelLabel, seedance2VariantForRun, seedance2JimengModelVersionForRun)
          : buildSeedance2ModelLabel(volcengineModel.provider === 'tokenhub' ? volcengineModel.label : `${volcengineModel.label} (VE)`, seedance2VariantForRun);
        if (usingJimeng && !jimengCanvasModel) {
          setError(`${jobModelLabel} is unavailable in Jimeng Canvas. Open Jimeng Canvas Setup to check model availability.`);
          return;
        }
        const primarySelection = primaryImageIdForRun ? images.find(img => img.id === primaryImageIdForRun) ?? null : null;
        const isSeedance2ReferenceMode = localVariant === 'reference';
        const isSeedance2EditMode = !usingJimeng && localVariant === 'edit';
        const isSeedance2ExtendMode = !usingJimeng && localVariant === 'extend';
        const isSeedance2MultimodalMode = isSeedance2ReferenceMode || isSeedance2EditMode || isSeedance2ExtendMode; // Edit/Extend submit through the reference media path.
        const localReferenceImageIds = isSeedance2MultimodalMode ? referenceImageIdsForRun : [];
        const localReferenceVideoIds = isSeedance2MultimodalMode ? referenceVideoIdsForRun : [];
        const localReferenceAudioIds = isSeedance2MultimodalMode ? referenceAudioIdsForRun : [];
        const usesSmartPrimaryImage = localVariant === 'smart' && Boolean(activePrimary);
        const usesJimengReferencePrimaryImage = usingJimeng
          && localVariant === 'reference'
          && Boolean(activePrimary)
          && !localReferenceImageIds.includes(activePrimary.id);
        const arkAssetCounts = getVolcengineAssetCounts(arkSettings.assets);
        const localReferenceImageCount = localReferenceImageIds.length + Number(usesJimengReferencePrimaryImage) + arkAssetCounts.image;
        const localReferenceVideoCount = localReferenceVideoIds.length + arkAssetCounts.video;
        const localReferenceAudioCount = localReferenceAudioIds.length + arkAssetCounts.audio;
        const referenceAssetCount = localReferenceImageCount + localReferenceVideoCount + localReferenceAudioCount;
        const submittedPrimaryImageId = usesSmartPrimaryImage || usesJimengReferencePrimaryImage ? primaryImageIdForRun : null;
        const submittedLastFrameImageId = localVariant === 'smart' ? videoLastFrameImageIdForRun : null;
        const seedancePromptForRun = isSeedance2MultimodalMode
          ? normalizeSeedanceReferencePromptMentions(trimmedPrompt)
          : trimmedPrompt;

        if (usingJimeng && localAspectRatio === 'adaptive') {
          setError({ key: 'generation.adaptiveUnsupported' });
          return;
        }
        if (usingJimeng && !isJimeng25 && localResolution === '480p') {
          setError({ key: 'generation.jimengResolution' });
          return;
        }
        if (usingJimeng && !isJimeng25 && (localResolution === '1080p' || localResolution === '4k') && seedance2JimengModelVersionForRun !== 'seedance2.0_vip') {
          setError(`Seedance 2 (Jimeng Canvas) ${localResolution} requires the VIP channel.`);
          return;
        }
        const seedance25RequiresAdaptiveRatio = isSeedance2EditMode || isSeedance2ExtendMode || (localVariant === 'smart' && Boolean(activePrimary));
        if (isVolcengineSeedance25 && seedance25RequiresAdaptiveRatio && localAspectRatio !== 'adaptive') {
          setError({ key: 'generation.seedanceAdaptiveRequired' });
          return;
        }
        if (isVolcengineSeedance25 && localVariant === 'edit' && seedance2VolcengineDurationForRun !== 'auto') {
          setError({ key: 'generation.seedanceAutoDuration' });
          return;
        }
        if (!resumeJobId && usingJimeng && generationOverride?.primaryImageId && !activePrimary) {
          setError({ key: 'generation.jimengRestoreImage' });
          return;
        }
        if (!resumeJobId && !isSeedance2MultimodalMode && primarySelection && primarySelection.mediaType !== 'image') {
          setError({ key: 'generation.seedanceStill' });
          return;
        }
        if (!resumeJobId && !isSeedance2MultimodalMode && videoLastFrameImageIdForRun && !activePrimary) {
          setError({ key: 'generation.seedanceFirstFrame' });
          return;
        }
        if (!resumeJobId && isSeedance2ReferenceMode && referenceAssetCount === 0) {
          setError({ key: 'generation.seedanceReference' });
          return;
        }
        if (!resumeJobId && (isSeedance2EditMode || isSeedance2ExtendMode) && localReferenceVideoCount === 0) {
          setError(`Seedance 2 ${isSeedance2EditMode ? 'Edit' : 'Extend'} requires at least one video clip.`);
          return;
        }
        if (isSeedance2ExtendMode && (localReferenceAudioIds.length > 0 || (!isVolcengineSeedance25 && localReferenceImageIds.length > 0))) {
          setError(isVolcengineSeedance25 ? 'Seedance 2.5 Extend accepts video clips and reference images.' : 'Seedance 2 Extend accepts video clips only.');
          return;
        }
        if (!resumeJobId && usingVolcengine && !isVolcengineSeedance25 && localReferenceAudioCount > 0 && localReferenceImageCount + localReferenceVideoCount === 0) {
          setError({ key: 'generation.audioWithMedia' });
          return;
        }
        if (!resumeJobId && usingJimeng && !isJimeng25 && isSeedance2ReferenceMode && localReferenceAudioIds.length > 0 && localReferenceImageCount + localReferenceVideoIds.length === 0) {
          setToastMessage(JIMENG_AUDIO_ONLY_REFERENCE_HINT);
          setTimeout(() => setToastMessage(null), 4000);
          return;
        }
        if (!resumeJobId && isSeedance2MultimodalMode) {
          const promptMentionError = getSeedanceReferencePromptMentionError(seedancePromptForRun, {
            imageCount: localReferenceImageCount,
            videoCount: localReferenceVideoCount,
            audioCount: localReferenceAudioCount,
          });
          if (promptMentionError) {
            setError(promptMentionError);
            return;
          }
        }
        const volcengineReferenceLimits = getSeedance2VolcengineReferenceLimits(usingVolcengine ? seedance2VolcengineModelForRun : undefined);
        const seedance25FamilyLabel = isJimeng25 || isVolcengineSeedance25 ? 'Seedance 2.5' : 'Seedance 2';
        const localReferenceImageLimit = isJimeng25 ? SEEDANCE25_REFERENCE_IMAGE_LIMIT : volcengineReferenceLimits.images;
        const localReferenceVideoLimit = isJimeng25 ? SEEDANCE25_REFERENCE_VIDEO_LIMIT : volcengineReferenceLimits.videos;
        const localReferenceAudioLimit = isJimeng25 ? SEEDANCE25_REFERENCE_AUDIO_LIMIT : volcengineReferenceLimits.audios;
        if (
          localReferenceImageCount > localReferenceImageLimit
          || localReferenceVideoCount > localReferenceVideoLimit
          || localReferenceAudioCount > localReferenceAudioLimit
        ) {
          setError(`${seedance25FamilyLabel} Reference supports up to ${localReferenceImageLimit} images, ${localReferenceVideoLimit} videos, and ${localReferenceAudioLimit} audio clips.`);
          return;
        }
        const localReferenceTotalLimit = isJimeng25 ? SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT : volcengineReferenceLimits.total;
        if (referenceAssetCount > localReferenceTotalLimit) {
          setError(`${seedance25FamilyLabel} Reference supports up to ${localReferenceTotalLimit} total inputs.`);
          return;
        }
        const localSeedance2GenerateAudioForRun = usingJimeng ? false : seedance2GenerateAudioForRun; // Jimeng hides and ignores audio generation.
        const localSeedance2CameraFixedForRun = false;
        const localProviderOptionsForRun: Pick<GenerationInputs, 'jimengOptions' | 'volcengineOptions'> = usingJimeng ? { jimengOptions: isJimeng25 ? {
          seedance25Variant: seedance25VariantForRun,
          seedance25AspectRatio: jimengSeedance25AspectRatioForRun,
          seedance25Resolution: normalizeJimengSeedance25Resolution(seedance25ResolutionForRun),
          seedance25Duration: jimengSeedance25DurationForRun,
          seedance25GenerateAudio: false,
          ...(jimengCanvasModel ? { canvasModel: jimengCanvasModel } : {}),
        } : {
          seedance2Variant: seedance2VariantForRun,
          seedance2JimengModelVersion: seedance2JimengModelVersionForRun,
          seedance2AspectRatio: seedance2AspectRatioForRun,
          seedance2Resolution: seedance2ResolutionForRun,
          seedance2Duration: seedance2DurationForRun,
          seedance2GenerateAudio: localSeedance2GenerateAudioForRun,
          seedance2CameraFixed: localSeedance2CameraFixedForRun,
          ...(jimengCanvasModel ? { canvasModel: jimengCanvasModel } : {}),
        } } : { volcengineOptions: {
          seedance2Variant: safeVolcengineSettings.seedance2Variant,
          seedance2VolcengineModel: seedance2VolcengineModelForRun,
          seedance2AspectRatio: safeVolcengineSettings.seedance2AspectRatio,
          seedance2Resolution: safeVolcengineSettings.seedance2Resolution,
          ...(hasArkSettings ? { seedanceArkSettings: arkSettings } : {}),
          seedance2Duration: seedance2VolcengineDurationForRun,
          seedance2GenerateAudio: seedance2GenerateAudioForRun,
          seedance2CameraFixed: safeVolcengineSettings.seedance2CameraFixed,
          ...(supportsOutputFormat ? { seedance2OutputFormat: seedance2OutputFormatForRun } : {}),
        } }; // One source of truth shared by queue-retry inputs and saved-video metadata.
        const tailFrame = submittedLastFrameImageId
          ? images.find(img => img.id === submittedLastFrameImageId) ?? null
          : null;
        const localSeedanceRetryInputs: GenerationInputs = resumeJobId && generationOverride ? generationOverride : {
          kind: 'video',
          prompt: seedancePromptForRun,
          provider: localBackendProvider,
          modelId: falModelIdForRun,
          modelLabel: jobModelLabel,
          modelMode: falModelModeForRun,
          ...(submittedPrimaryImageId ? { primaryImageId: submittedPrimaryImageId } : {}),
          ...(localReferenceImageIds.length ? { referenceImageIds: localReferenceImageIds } : {}),
          ...(localReferenceVideoIds.length ? { referenceVideoIds: localReferenceVideoIds } : {}),
          ...(localReferenceAudioIds.length ? { referenceAudioIds: localReferenceAudioIds } : {}),
          ...(submittedPrimaryImageId && activePrimary?.metadata?.generation?.originalSourceImageId
            ? { originalSourceImageId: activePrimary.metadata.generation.originalSourceImageId }
            : submittedPrimaryImageId ? { originalSourceImageId: submittedPrimaryImageId } : {}),
          ...(tailFrame && submittedLastFrameImageId ? { videoLastFrameImageId: submittedLastFrameImageId } : {}),
          ...localProviderOptionsForRun,
        }; // Queue retry uses the same request metadata as saved videos.

        if (!resumeJobId && tailFrame && !isImageCanvasMedia(tailFrame)) {
          setError({ key: 'generation.pickLastFrame' });
          return;
        }

        const referenceImageCanvasItems = localReferenceImageIds
          .map(id => images.find(img => img.id === id))
          .filter(isImageCanvasMedia);
        if (!resumeJobId && referenceImageCanvasItems.length !== localReferenceImageIds.length) {
          setError({ key: 'generation.seedanceImageRef' });
          return;
        }

        const referenceVideoCanvasItems = localReferenceVideoIds
          .map(id => images.find(img => img.id === id))
          .filter((img): img is CanvasImage => Boolean(img && img.mediaType === 'video'));
        if (!resumeJobId && referenceVideoCanvasItems.length !== localReferenceVideoIds.length) {
          setError({ key: 'generation.seedanceVideoRef' });
          return;
        }
        const localReferenceMinDuration = isJimeng25 ? JIMENG_SEEDANCE25_REFERENCE_MEDIA_MIN_DURATION_SECONDS : volcengineReferenceLimits.clipMinDurationSeconds;
        const localReferenceVideoMinDuration = isVolcengineSeedance25 && isSeedance2EditMode
          ? SEEDANCE25_EDIT_VIDEO_MIN_DURATION_SECONDS
          : localReferenceMinDuration; // Edit has a stricter source-video floor than ordinary 2.5 references.
        const localReferenceMaxDuration = isJimeng25 ? JIMENG_SEEDANCE25_REFERENCE_MEDIA_MAX_DURATION_SECONDS : volcengineReferenceLimits.clipMaxDurationSeconds;
        const localReferenceVideoTotalDuration = isJimeng25 ? JIMENG_SEEDANCE25_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS : volcengineReferenceLimits.videoTotalDurationSeconds;
        const localReferenceAudioTotalDuration = isJimeng25 ? JIMENG_SEEDANCE25_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS : volcengineReferenceLimits.audioTotalDurationSeconds;
        const localReferenceDurationTolerance = usingJimeng ? 0.05 : 0; // Match the backend's allowance for media-probe rounding.
        const canProbeInBackend = (item: CanvasImage) => usingVolcengine && item.metadata?.generation?.provider === 'volcengine';
        const referenceVideoDurations = resumeJobId ? [] : await Promise.all(referenceVideoCanvasItems.map(item => {
          if (!canProbeInBackend(item)) return resolveCanvasMediaDurationSeconds(item);
          if (item.element instanceof HTMLVideoElement && isVideoPlaybackUnavailable(item.element)) return getCanvasMediaDurationSeconds(item);
          return resolveOptionalCanvasMediaDurationSeconds(item);
        }));
        if (workspaceSignal?.aborted) return;
        if (referenceVideoDurations.some((durationSeconds, index) => durationSeconds === null
          ? !canProbeInBackend(referenceVideoCanvasItems[index])
          : durationSeconds < localReferenceVideoMinDuration - localReferenceDurationTolerance || durationSeconds > localReferenceMaxDuration + localReferenceDurationTolerance)) {
          setError(`${seedance25FamilyLabel} reference videos must each be between ${localReferenceVideoMinDuration} and ${localReferenceMaxDuration} seconds.`);
          return;
        }
        const totalReferenceVideoDurationSeconds = referenceVideoDurations.reduce((totalDurationSeconds, durationSeconds) => totalDurationSeconds + (durationSeconds ?? 0), 0);
        if (totalReferenceVideoDurationSeconds > localReferenceVideoTotalDuration + localReferenceDurationTolerance) {
          setError(`${seedance25FamilyLabel} reference videos must total ${localReferenceVideoTotalDuration} seconds or less.`);
          return;
        }

        const referenceAudioCanvasItems = localReferenceAudioIds
          .map(id => images.find(img => img.id === id))
          .filter((img): img is CanvasImage => Boolean(img && img.mediaType === 'audio'));
        if (!resumeJobId && referenceAudioCanvasItems.length !== localReferenceAudioIds.length) {
          setError({ key: 'generation.seedanceAudioRef' });
          return;
        }
        const referenceAudioDurations = resumeJobId ? [] : referenceAudioCanvasItems.map(getCanvasMediaDurationSeconds);
        if (referenceAudioDurations.some(durationSeconds => durationSeconds === null || durationSeconds < localReferenceMinDuration - localReferenceDurationTolerance || durationSeconds > localReferenceMaxDuration + localReferenceDurationTolerance)) {
          setError(`${seedance25FamilyLabel} reference audio clips must each be between ${localReferenceMinDuration} and ${localReferenceMaxDuration} seconds.`);
          return;
        }
        const totalReferenceAudioDurationSeconds = referenceAudioDurations.reduce((totalDurationSeconds, durationSeconds) => totalDurationSeconds + (durationSeconds ?? 0), 0);
        if (totalReferenceAudioDurationSeconds > localReferenceAudioTotalDuration + localReferenceDurationTolerance) {
          setError(`${seedance25FamilyLabel} reference audio clips must total ${localReferenceAudioTotalDuration} seconds or less.`);
          return;
        }

        const firstFrameImage = submittedPrimaryImageId ? activePrimary : null;
        const tailFrameImage = tailFrame && isImageCanvasMedia(tailFrame) ? tailFrame : null;
        const usedStillImages = [
          ...(firstFrameImage ? [firstFrameImage] : []),
          ...(tailFrameImage ? [tailFrameImage] : []),
          ...referenceImageCanvasItems,
        ];
        if (!resumeJobId && !confirmRasterCopies(usedStillImages, 'Generate video')) return;

        const seedanceRequestKey = buildSeedance2RequestKey({
          provider: generationProviderForRun,
          modelId: falModelIdForRun,
          prompt: seedancePromptForRun,
          variant: localVariant,
          jimengModelVersion: usingJimeng ? localModelVersion : seedance2VolcengineModelForRun,
          aspectRatio: localAspectRatio,
          resolution: localResolution,
          duration: usingJimeng ? localDuration : seedance2VolcengineDurationForRun,
          generateAudio: localSeedance2GenerateAudioForRun,
          cameraFixed: localSeedance2CameraFixedForRun,
          outputFormat: supportsOutputFormat ? seedance2OutputFormatForRun : undefined,
          ...(hasArkSettings ? { arkSettings } : {}),
          primaryImageId: submittedPrimaryImageId,
          videoLastFrameImageId: submittedLastFrameImageId,
          referenceImageIds: localReferenceImageIds,
          referenceVideoIds: localReferenceVideoIds,
          referenceAudioIds: localReferenceAudioIds,
          images,
        });

        if (!resumeJobId && !options.jimengCanvasAttemptId && !confirmRepeatedSeedanceRequest(seedanceRequestKey)) {
          return;
        }

        let jobQueued = false;
        const enqueueLocalSeedanceJob = () => {
          if (jobQueued) {
            return;
          }
          const newJob: FalQueueJob = {
            id: queueJobId,
            prompt: seedancePromptForRun,
            modelId: falModelIdForRun,
            modelLabel: jobModelLabel,
            provider: localBackendProvider,
            ...(resumeJobId ? { providerJobId: resumeJobId } : {}),
            ...(usingJimeng && !resumeJobId ? { jimengCanvasAttemptId: canvasRequestId } : {}),
            ...(usingJimeng ? { jimengCanvasDocumentName: canvasJobDocumentName } : {}),
            retryInputs: localSeedanceRetryInputs,
            status: 'IN_QUEUE',
            logs: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          queueJob(newJob);
          addDebugLog({
            direction: 'outbound',
            source: localBackendProvider,
            title: jobModelLabel,
            message: 'Preparing request',
            data: { jobId: queueJobId, kind: 'video', variant: localVariant },
          });
          jobQueued = true;
        };

        try {
          const firstFrameImageFile = !resumeJobId && firstFrameImage
            ? await awaitActive(async () => buildStillImageFile(firstFrameImage, `seedance2-first-frame-${Date.now()}`))
            : undefined;
          const lastFrameImageFile = !resumeJobId && tailFrameImage && localVariant === 'smart'
            ? await awaitActive(async () => buildStillImageFile(tailFrameImage, `seedance2-last-frame-${Date.now()}`))
            : undefined;

          const referenceImageFiles = resumeJobId ? [] : await awaitActive(async () => Promise.all(
            referenceImageCanvasItems.map((img, index) => buildStillImageFile(img, `seedance2-reference-image-${index + 1}-${Date.now()}`)),
          ));
          const referenceVideoFiles = resumeJobId ? [] : await awaitActive(async () => Promise.all(referenceVideoCanvasItems.map(async (img, index) => {
            const realFile = await awaitActive(async () => ensureRealSnapshotFile(img.file));
            return new File([realFile], img.file.name || `seedance2-reference-video-${index + 1}.mp4`, { type: img.file.type || 'video/mp4' });
          })));
          const referenceAudioFiles = resumeJobId ? [] : await awaitActive(async () => Promise.all(referenceAudioCanvasItems.map(async (img, index) => {
            const realFile = await awaitActive(async () => ensureRealSnapshotFile(img.file));
            if (realFile.type === 'audio/webm') {
              const wavBlob = await awaitActive(async () => convertAudioBlobToWav(realFile));
              return new File([wavBlob], `seedance2-reference-audio-${index + 1}.wav`, { type: 'audio/wav' });
            }
            return new File([realFile], img.file.name || `seedance2-reference-audio-${index + 1}`, { type: img.file.type || 'audio/mpeg' });
          })));
          if (isVolcengineSeedance25) {
            if (referenceImageFiles.some(file => file.size > SEEDANCE25_REFERENCE_IMAGE_MAX_BYTES)) {
              setError({ key: 'generation.seedanceImageSize' });
              return;
            }
            const referenceVideoFileErrors = await awaitActive(async () => Promise.all(referenceVideoFiles.map(async (file, index) => {
              const item = referenceVideoCanvasItems[index];
              const hasReliableDimensions = Boolean(item && Number.isFinite(item.naturalWidth) && Number.isFinite(item.naturalHeight) && item.naturalWidth > 0 && item.naturalHeight > 0);
              return getSeedance25VideoReferenceFileError(
                file,
                hasReliableDimensions ? item?.naturalWidth : undefined,
                hasReliableDimensions ? item?.naturalHeight : undefined,
                await awaitActive(async () => readIsoBmffVideoFrameRate(file)),
              );
            })));
            const referenceFileError = referenceVideoFileErrors.find(Boolean)
              ?? referenceAudioFiles.map(getSeedance25AudioReferenceFileError).find(Boolean);
            if (referenceFileError) {
              setError(referenceFileError);
              return;
            }
          }
          enqueueLocalSeedanceJob();
          setError(null);

          const jimengPrimaryImageFile = localVariant === 'reference' && activePrimary && localReferenceImageIds.includes(activePrimary.id)
            ? undefined
            : firstFrameImageFile; // Avoid sending the same Jimeng reference image twice.

          const videoResult = jimengCanvasModel
            ? await awaitActive(async () => {
              if (!requestJimengCanvasApproval) throw new Error('Open Jimeng Canvas Setup to enable quote approval.');
              const mode = localVariant === 'reference' ? 'm2v' : jimengPrimaryImageFile ? 'first_last_frame' : 't2v';
              const files = mode === 'm2v'
                ? [jimengPrimaryImageFile, ...referenceImageFiles, ...referenceVideoFiles, ...referenceAudioFiles].filter((file): file is File => Boolean(file))
                : [jimengPrimaryImageFile, lastFrameImageFile].filter((file): file is File => Boolean(file));
              const result = await runJimengCanvasGeneration({
                ...(options.resumeJimengCanvasJobId ? { resumeJobId: options.resumeJimengCanvasJobId } : {
                  spec: {
                    requestId: canvasRequestId, mediaType: 'video', mode, model: jimengCanvasModel,
                    prompt: seedancePromptForRun, ratio: localAspectRatio, duration: Number(localDuration), resolution: localResolution, count: 1,
                  },
                  files,
                }),
                signal: workspaceSignal,
                requestApproval: approveJimengCanvas,
                onUpdate: update => {
                  setFalJobs(prev => prev.map(job => job.id === queueJobId ? applyJimengCanvasProgress(job, update) : job));
                  rememberJimengCanvasJob(update, localSeedanceRetryInputs, canvasJobDocumentName);
                },
              });
              const [video] = result.results;
              if (!video) throw new Error('Jimeng Canvas did not return a video.');
              return { videoUrl: undefined, providerJobId: result.id, requestId: result.id, canvasVideo: video };
            })
            : await awaitActive(async () => generateSeedanceVideo(seedancePromptForRun, {
              modelId: volcengineModel.id,
              ...(resumeJobId ? { resumeJobId } : {}),
              variant: safeVolcengineSettings.seedance2Variant,
              aspectRatio: safeVolcengineSettings.seedance2AspectRatio,
              duration: seedance2VolcengineDurationForRun,
              resolution: arkResolution,
              ...(hasArkSettings ? { settings: arkSettings } : {}),
              generateAudio: localSeedance2GenerateAudioForRun,
              cameraFixed: safeVolcengineSettings.seedance2CameraFixed,
              ...(supportsOutputFormat ? { outputFormat: seedance2OutputFormatForRun } : {}),
              ...(firstFrameImageFile ? { primaryImageFile: firstFrameImageFile } : {}),
              ...(lastFrameImageFile ? { lastFrameImageFile } : {}),
              ...(referenceImageFiles.length ? { referenceImageFiles } : {}),
              ...(referenceVideoFiles.length ? { referenceVideoFiles } : {}),
              ...(referenceAudioFiles.length ? { referenceAudioFiles } : {}),
              onQueueUpdate: (update: VolcengineQueueUpdate) => {
                setFalJobs(prev => prev.map(job => (
                  job.id === queueJobId ? applyVolcengineQueueUpdateToJob(job, update) : job
                )));
              },
            }));

          const canvasVideo = 'canvasVideo' in videoResult ? videoResult.canvasVideo : undefined;
          const completeVideoJob = () => setFalJobs(prev => prev.map(job => (
            job.id === queueJobId
              ? {
                ...job,
                ...('providerJobId' in videoResult ? { providerJobId: videoResult.providerJobId } : {}),
                status: 'COMPLETED',
                requestId: videoResult.requestId || job.requestId,
                description: 'Video ready',
                ...(jimengCanvasModel ? { phase: 'completed', phaseMessage: 'Video ready' } : {}),
                outputUrl: videoResult.videoUrl,
                updatedAt: Date.now(),
              }
              : job
          )));
          if (!canvasVideo) completeVideoJob();

          const lastFrameTaskId = arkSettings.returnLastFrame && !canvasVideo && isArkIdentifier(videoResult.requestId) ? videoResult.requestId : undefined;
          const lastFrameMetadata = lastFrameTaskId ? { volcengineLastFrameTaskId: lastFrameTaskId } : {};

          try {
            if (canvasVideo && !isOriginatingDocumentOpen()) throw new Error('Open the target canvas and choose Resume here.');
            if (canvasVideo && (getCanvasDocument?.().images ?? images).some(image => image.id === canvasVideo.id)) {
              completeVideoJob();
              return;
            }
            const videoBlob = canvasVideo?.blob ?? await awaitActive(async () => {
              if (!videoResult.videoUrl) throw new Error('The generated video is unavailable.');
              return fetchGeneratedVideoBlob(videoResult.videoUrl, 'Seedance 2 result', workspaceSignal);
            });
            const debugContext: GeneratedMediaDebugContext = {
              source: localBackendProvider,
              modelLabel: jobModelLabel,
              jobId: queueJobId,
              requestId: videoResult.requestId,
            };
            logGeneratedVideoDownloaded(debugContext, videoBlob);
            const hasVideoFileType = videoBlob.type.trim().toLowerCase().startsWith('video/');
            const extension = hasVideoFileType
              ? getVideoFileExtension(videoBlob.type)
              : supportsOutputFormat ? seedance2OutputFormatForRun : 'mp4';
            const fileType = hasVideoFileType
              ? videoBlob.type
              : extension === 'mov' ? 'video/quicktime' : 'video/mp4';
            const videoFileName = `generated_seedance2_video.${extension}`;
            const videoElement = await awaitActive(async () => usingVolcengine
              ? (await loadVolcengineVideoFromBlob(videoBlob)).element
              : loadMediaFromBlob(videoBlob, 'video'));
            if (!(videoElement instanceof HTMLVideoElement)) throw new Error('Expected a video element.');
            let isPlaying = !isVideoPlaybackUnavailable(videoElement);
            if (isPlaying) {
              videoElement.pause();
              videoElement.currentTime = 0;
              videoElement.loop = true;
              videoElement.muted = true;
              videoElement.playsInline = true;
              try {
                const playPromise = videoElement.play();
                if (playPromise) await awaitActive(async () => playPromise);
              } catch {
                videoElement.pause();
                if (workspaceSignal?.aborted) { revokeVideoObjectUrl(videoElement); return; }
                isPlaying = false;
              }
            }

            const { naturalWidth, naturalHeight } = getNaturalSize(videoElement);
            const displayWidth = naturalWidth || 1;
            const displayHeight = naturalHeight || 1;
            const anchorForPlacement = activePrimary
              ?? referenceImageCanvasItems[0]
              ?? referenceVideoCanvasItems[0]
              ?? referenceAudioCanvasItems[0]
              ?? images[images.length - 1]
              ?? null;
            const placement = anchorForPlacement
              ? (() => {
                const anchorBounds = getImageBounds(anchorForPlacement);
                return findNonOverlappingPlacement(images, displayWidth, displayHeight, anchorBounds.maxX + 20, anchorBounds.minY);
              })()
              : { x: 100, y: 100 };
            const audioTrackInfo = (videoElement as unknown as { audioTracks?: { length?: number } }).audioTracks;
            const audioTrackCount = typeof audioTrackInfo?.length === 'number' ? audioTrackInfo.length : 0;
            const webkitAudioDecodedByteCount = (videoElement as unknown as { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount;
            const hasDetectedAudio = Boolean(
              (videoElement as unknown as { mozHasAudio?: boolean }).mozHasAudio ||
              audioTrackCount > 0 ||
              (typeof webkitAudioDecodedByteCount === 'number' && webkitAudioDecodedByteCount > 0)
            );
            const hasAudio = hasDetectedAudio || localSeedance2GenerateAudioForRun;

            const newVideo: CanvasImage = {
              id: canvasVideo?.id ?? crypto.randomUUID(),
              element: videoElement,
              mediaType: 'video',
              x: placement.x,
              y: placement.y,
              width: displayWidth,
              height: displayHeight,
              rotation: 0,
              naturalWidth,
              naturalHeight,
              file: new File([videoBlob], videoFileName, { type: fileType }),
              isPlaying,
              hasAudio,
              metadata: {
                source: 'generated',
                modelLabel: jobModelLabel,
                prompt: seedancePromptForRun,
                ...lastFrameMetadata,
                generation: {
                  ...localSeedanceRetryInputs,
                  url: videoResult.videoUrl,
                  ...('draft' in videoResult && videoResult.draft ? { seedanceDraft: videoResult.draft } : {}),
                },
              },
            };

            if (canvasVideo && !isOriginatingDocumentOpen()) {
              videoElement.pause();
              revokeVideoObjectUrl(videoElement);
              throw new Error('Open the target canvas and choose Resume here.');
            }
            setState(prev => {
              if (jimengCanvasModel && (!isOriginatingDocumentOpen() || prev.images.some(image => image.id === newVideo.id))) return prev;
              const placement = findNonOverlappingPlacement(prev.images, displayWidth, displayHeight, newVideo.x, newVideo.y);
              return { ...prev, images: [...prev.images, { ...newVideo, ...placement }] };
            });
            logGeneratedMediaAppended(debugContext, 'video', [newVideo.id]);
            notifyPlaced({ mediaIds: [newVideo.id], mediaType: 'video', modelLabel: jobModelLabel });
            if (canvasVideo) completeVideoJob();
            if (arkSettings.returnLastFrame && 'lastFrameUrl' in videoResult && videoResult.lastFrameUrl) {
              try {
                const frame = await downloadVolcengineLastFrame(videoResult.lastFrameUrl, workspaceSignal);
                if (getCanvasDocument?.().version === originatingDocumentVersion) setState(prev => {
                  const video = prev.images.find(image => image.id === newVideo.id);
                  if (!video || getCanvasDocument?.().version !== originatingDocumentVersion || (lastFrameTaskId && hasVolcengineLastFrame(prev.images, lastFrameTaskId))) return prev;
                  const { maxX, minY } = getImageBounds(video);
                  const position = findNonOverlappingPlacement(prev.images, frame.width, frame.height, maxX + 20, minY);
                  return { ...prev, images: [...prev.images, { ...frame, ...position, metadata: { source: 'generated', ...frame.metadata, ...lastFrameMetadata } }] };
                });
              } catch (error) {
                if (!workspaceSignal?.aborted && getCanvasDocument?.().version === originatingDocumentVersion) {
                  setToastMessage(error instanceof Error ? error.message : { key: 'generation.cannotSaveFrame' });
                }
              }
            }
            onGenerationComplete?.();
          } catch (loadErr) {
            if (workspaceSignal?.aborted) return;
            if (jimengCanvasModel) throw loadErr;
            console.error('Failed to load generated Seedance 2 video into canvas', loadErr);
            setToastMessage({ key: 'generation.videoReady' });
            setTimeout(() => setToastMessage(null), 2000);
          }
        } catch (err) {
          if (workspaceSignal?.aborted) return;
          if (err instanceof JimengCanvasCancelled) {
            setFalJobs(prev => prev.filter(job => job.id !== queueJobId));
            return;
          }
          const message = err instanceof Error ? err.message : 'An unknown error occurred.';
          if (jobQueued) {
            setFalJobs(prev => prev.map(job => (
              job.id === queueJobId
                ? {
                  ...job,
                  status: 'FAILED',
                  error: message,
                  ...(jimengCanvasModel ? { phase: 'failed', phaseMessage: 'Generation failed' } : {}),
                  ...(err instanceof TokenHubSeedanceJobUnavailable ? { providerJobId: undefined } : {}),
                  updatedAt: Date.now(),
                }
                : job
            )));
          }
          if (!jimengCanvasModel || isOriginatingDocumentOpen()) setError(message);
        }

        return;
      }

      const falJobId = retryJobId ?? crypto.randomUUID();

      let videoPromptForRequest = isMuseVideo2ModelForRun
        ? normalizedMuseVideo2Prompt
        : isKlingV4VideoModelForRun ? normalizedKlingV4Prompt : trimmedPrompt;
      // Start from the retry overrides; refined below by HeyGen clip-intent extraction so retry
      // inputs and saved metadata always reflect the timing the request actually used.
      let heygenStartTimeForRequest = heygenStartTimeOverride;
      let heygenEndTimeForRequest = heygenEndTimeOverride;
      let heygenTimingResolvedForRequest = heygenTimingResolvedOverride
        || heygenStartTimeOverride !== undefined
        || heygenEndTimeOverride !== undefined; // Legacy retries with saved bounds are already finalized.
      const falSeedance2ResolutionForRun = seedance2ResolutionForRun === '4k'
        ? '1080p'
        : seedance2ResolutionForRun; // Normalize once so request keys, retries, metadata, and provider args agree.
      // Single source of truth for the per-model video options replayed on retry and saved in
      // generation metadata. Keep in sync with the request args passed to generateFalImageToVideo.
      const buildVideoFalOptionsForRun = (): GenerationFalOptions => ({
        ...(videoDurationForRun ? { videoDuration: videoDurationForRun } : {}),
        ...(isKlingVideoModel ? { klingVariant: klingVariantForRun } : {}),
        ...(isHappyWanForRun ? { happyWan: happyWanForRun } : {}),
        ...(isKlingV4VideoModelForRun ? serializeKlingV4GenerationOptions(klingV4SettingsForRun) : {}),
        ...(isKlingV45VideoModelForRun ? serializeKlingV45GenerationOptions(klingV45SettingsForRun) : {}),
        ...(isMuseVideo2ModelForRun ? serializeMuseVideo2GenerationOptions(museVideo2SettingsForRun) : {}),
        ...(isKlingV3VideoModel ? {
          klingV3Duration: klingV3DurationForRun,
          klingV3GenerateAudio: klingV3GenerateAudioForRun,
          klingV3CfgScale: klingV3CfgScaleForRun,
          klingV3MultiPromptEnabled: klingV3MultiPromptEnabledForRun,
          klingV3MultiPrompt: klingV3MultiPromptForRun,
          klingV3Shot1Duration: klingV3Shot1DurationForRun,
          klingV3Shot2Duration: klingV3Shot2DurationForRun,
        } : {}),
        ...(isKlingO3VideoModel ? {
          klingO3Variant: klingO3VariantForRun,
          klingO3Duration: klingO3DurationForRun,
          klingO3GenerateAudio: klingO3GenerateAudioForRun,
        } : {}),
        ...(isKlingO3EditMode ? { klingO3KeepAudio: klingO3KeepAudioForRun } : {}),
        ...(isKlingO3ReferenceMode ? {
          aspectRatioSelection: isKlingO3AspectRatioSelectionValue(falAspectRatioSelectionForRun) ? falAspectRatioSelectionForRun : '16:9',
        } : {}),
        ...(hasVideoNegativePrompt ? { negativePrompt: normalizedVideoNegativePrompt } : {}),
        ...(isWanVisionEnhancerVideoModel ? {
          wanTargetResolution: wanTargetResolutionForRun,
          wanCreativity: wanCreativityForRun,
        } : {}),
        ...(isWanAnimateVideoModel ? {
          wanAnimateVariant: wanAnimateVariantForRun,
          wanAnimateSteps: wanAnimateStepsForRun,
          wanAnimateResolution: wanAnimateResolutionForRun,
          wanAnimateShift: wanAnimateShiftForRun,
          wanAnimateQuality: wanAnimateQualityForRun,
          wanAnimateUseTurbo: wanAnimateUseTurboForRun,
        } : {}),
        ...(isLipsyncVideoModel ? { lipsyncSyncMode: lipsyncSyncModeForRun } : {}),
        ...(isHeygenV3LipsyncVideoModel ? {
          heygenEnableCaption: heygenEnableCaptionForRun,
          heygenEnableDynamicDuration: heygenEnableDynamicDurationForRun,
          heygenDisableMusicTrack: heygenDisableMusicTrackForRun,
          heygenEnableSpeechEnhancement: heygenEnableSpeechEnhancementForRun,
          heygenTimingResolved: heygenTimingResolvedForRequest,
          ...(heygenStartTimeForRequest !== undefined ? { heygenStartTime: heygenStartTimeForRequest } : {}),
          ...(heygenEndTimeForRequest !== undefined ? { heygenEndTime: heygenEndTimeForRequest } : {}),
        } : {}),
        ...(isGrokImagineVideoModel ? {
          grokImagineVideoDuration: grokImagineVideoDurationForRun,
          grokImagineVideoResolution: grokImagineVideoResolutionForRun,
          grokImagineVideoAspectRatio: grokImagineVideoAspectRatioForRun,
        } : {}),
        ...(isVeo31VideoModelForRun ? {
          veo31Variant: veo31VariantForRun,
          veo31Duration: veo31DurationForRun,
          veo31Resolution: veo31ResolutionForRun,
          veo31AspectRatio: veo31AspectRatioForRun,
          veo31GenerateAudio: veo31GenerateAudioForRun,
        } : {}),
        ...(isWan27VideoModelForRun ? {
          wan27VideoResolution: wan27VideoResolutionForRun,
          wan27VideoDuration: wan27VideoDurationForRun,
          wan27VideoAspectRatio: wan27VideoAspectRatioForRun,
          wan27VideoVariant: wan27VideoVariantForRun,
          ...(isWan27EditModeForRun ? { wan27VideoAudioSetting: wan27VideoAudioSettingForRun } : {}),
          ...(!isWan27ReferenceModeForRun && !isWan27EditModeForRun ? { wan27VideoPromptExpansion: wan27VideoPromptExpansionForRun } : {}),
        } : {}),
        ...(isMiniMaxH3VideoModelForRun ? {
          miniMaxH3Variant: miniMaxH3VariantForRun,
          miniMaxH3AspectRatio: miniMaxH3AspectRatioForRun,
          miniMaxH3Duration: miniMaxH3DurationForRun,
        } : {}),
        ...(isFlux3VideoModelForRun ? {
          flux3Variant: flux3VariantForRun,
          flux3AspectRatio: flux3AspectRatioForRun,
          flux3Resolution: flux3ResolutionForRun,
          flux3Duration: flux3DurationForRun,
          flux3GenerateAudio: flux3GenerateAudioForRun,
          flux3KeyframeTimings: flux3RunPlan.keyframeTimings,
        } : {}),
        ...(isSeedance15VideoModel ? {
          seedance15AspectRatio: seedance15AspectRatioForRun,
          seedance15Resolution: seedance15ResolutionForRun,
          seedance15Duration: seedance15DurationForRun,
          seedance15CameraFixed: seedance15CameraFixedForRun,
          seedance15Audio: seedance15AudioForRun,
        } : {}),
        ...(isFalSeedance2VideoModelForRun ? {
          seedance2Variant: seedance2VariantForRun,
          seedance2AspectRatio: seedance2AspectRatioForRun,
          seedance2Resolution: falSeedance2ResolutionForRun,
          seedance2Duration: seedance2DurationForRun,
          seedance2GenerateAudio: seedance2GenerateAudioForRun,
        } : {}),
        ...(isFalSeedance25VideoModelForRun ? {
          seedance25Variant: seedance25VariantForRun,
          seedance25AspectRatio: seedance25AspectRatioForRun,
          seedance25Resolution: seedance25ResolutionForRun,
          seedance25Duration: seedance25DurationForRun,
          seedance25GenerateAudio: seedance25GenerateAudioForRun,
          ...(seedance25DraftForRun ? { seedance25Draft: true } : {}),
        } : {}),
        ...(isKlingV3ControlVideoModel ? {
          klingV3ControlKeepSound: klingV3ControlKeepSoundForRun,
          klingV3ControlOrientation: klingV3ControlOrientationForRun,
        } : {}),
      });
      const buildFalVideoRetryInputs = (promptForRetry = videoPromptForRequest): GenerationInputs => ({
        kind: 'video',
        prompt: promptForRetry,
        provider: videoQueueProvider,
        modelId: falModelIdForRun,
        modelLabel: jobModelLabel,
        modelMode: falModelModeForRun,
        primaryImageId: omitVideoPrimaryImage ? undefined : primaryImageIdForRun ?? undefined,
        ...(shouldPersistReferenceInputsForRun && referenceImageIdsForRun.length ? { referenceImageIds: referenceImageIdsForRun } : {}),
        ...(shouldPersistReferenceInputsForRun && referenceVideoIdsForRun.length ? { referenceVideoIds: referenceVideoIdsForRun } : {}),
        ...(shouldPersistReferenceInputsForRun && referenceAudioIdsForRun.length ? { referenceAudioIds: referenceAudioIdsForRun } : {}),
        ...(elementImageIdsForRun.length ? { elementImageIds: elementImageIdsForRun } : {}),
        ...(!(isKlingV4VideoModelForRun && (isKlingV4ReferenceModeForRun || isKlingV4EditModeForRun)) && !(isMuseVideo2ModelForRun && (isMuseVideo2ReferenceModeForRun || isMuseVideo2ContinueModeForRun)) && !happyWanHasReferencesForRun && !happyWanUsesSourceForRun && activePrimary?.metadata?.generation?.originalSourceImageId
          ? { originalSourceImageId: activePrimary.metadata.generation.originalSourceImageId }
          : primaryImageIdForRun && !omitVideoPrimaryImage ? { originalSourceImageId: primaryImageIdForRun } : {}),
        ...(!isKlingV4VideoModelForRun && !isMuseVideo2ModelForRun || videoLastFrameImageIdForRun ? { videoLastFrameImageId: videoLastFrameImageIdForRun } : {}),
        ...((isKlingO3VideoInputMode || isFalVideoInputMode) && sourceVideoIdForRun ? { sourceVideoId: sourceVideoIdForRun } : {}),
        ...(sourceAudioIdForRun || wan27AudioIdForRun ? { sourceAudioId: sourceAudioIdForRun ?? wan27AudioIdForRun ?? undefined } : {}),
        falOptions: buildVideoFalOptionsForRun(),
      }); // Retry mirrors the saved video generation metadata.
      let jobQueued = false;
      const refreshQueuedFalVideoRetryInputs = () => {
        if (!jobQueued) {
          return;
        }
        const retryInputs = buildFalVideoRetryInputs();
        setFalJobs(prev => prev.map(job => (
          job.id === falJobId
            ? { ...job, prompt: videoPromptForRequest, retryInputs, updatedAt: Date.now() }
            : job
        )));
      }; // Persist refinements made after upload progress creates the queue row.
      let videoRunSettled = false;
      const videoUploadCacheScope = getFalUploadCache().getScopeGeneration();
      const handleFalPhaseUpdate = (update: FalPhaseUpdate) => {
        if (videoRunSettled || workspaceSignal?.aborted) {
          return;
        }
        notifyQueued(falJobId);
        const wasJobQueued = jobQueued;
        if (!jobQueued) {
          jobQueued = true;
        }
        setFalJobs(prev => {
          const hasJob = prev.some(job => job.id === falJobId);
          if (!hasJob) {
            if (wasJobQueued) {
              return prev;
            }
            const newJob: FalQueueJob = applyFalPhaseUpdateToJob({
              id: falJobId,
              prompt: videoPromptForRequest,
              modelId: falModelIdForRun,
              modelLabel: jobModelLabel,
              provider: videoQueueProvider,
              retryInputs: buildFalVideoRetryInputs(),
              status: 'IN_QUEUE',
              logs: [],
              phaseStartedAt: Date.now(),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            }, update);
            return appendQueueJob(prev, newJob);
          }
          return prev.map(job => (
            job.id === falJobId
              ? applyFalPhaseUpdateToJob(
                retryJobId && !wasJobQueued && job.status === 'FAILED'
                  ? {
                    id: falJobId,
                    prompt: videoPromptForRequest,
                    modelId: falModelIdForRun,
                    modelLabel: jobModelLabel,
                    provider: videoQueueProvider,
                    retryInputs: buildFalVideoRetryInputs(),
                    status: 'IN_QUEUE',
                    logs: [],
                    phaseStartedAt: Date.now(),
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  }
                  : job,
                update,
              )
              : job
          ));
        });
      }; // Reflect service phase changes in the queue row.
      const enqueueJob = () => {
        if (jobQueued) {
          return;
        }
        // Spin up a Fal queue job so the UI can show progress even while the video generates server-side.
        const newJob: FalQueueJob = {
          id: falJobId,
          prompt: videoPromptForRequest,
          modelId: falModelIdForRun,
          modelLabel: jobModelLabel,
          provider: videoQueueProvider,
          ...(resumeQianwenTaskId ? { providerJobId: resumeQianwenTaskId } : {}),
          retryInputs: buildFalVideoRetryInputs(),
          status: 'IN_QUEUE',
          phase: 'submitting',
          phaseMessage: 'Preparing request...',
          logs: [],
          phaseStartedAt: Date.now(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        queueJob(newJob);
        addDebugLog({
          direction: 'outbound',
          source: videoQueueProvider,
          title: jobModelLabel,
          message: 'Submitting request',
          data: { jobId: falJobId, kind: 'video' },
        });
        jobQueued = true;
      };
      const failQueuedJob = (message: string) => {
        if (!jobQueued) {
          return;
        }
        setFalJobs(prev => prev.map(job => (
          job.id === falJobId
            ? {
              ...job,
              status: 'FAILED',
              phase: 'failed',
              phaseMessage: 'Request not submitted',
              error: message,
              updatedAt: Date.now(),
            }
            : job
        )));
      }; // Close provisional upload rows when validation stops submission.

      try {
        // In Kling O3 reference mode, ensure a still image is selected before generation.
        const primarySelection = primaryImageIdForRun ? images.find(img => img.id === primaryImageIdForRun) : null;
        if (isKlingO3ReferenceMode && primarySelection?.mediaType === 'video') {
          setError('Kling O3 Reference requires a still image. Capture a frame from the video and select that snapshot instead.');
          return;
        }
        if (isWanAnimateVideoModel && primarySelection?.mediaType === 'video') {
          setError('Wan Animate Replace requires a still image. Capture a frame or upload an image.');
          return;
        }
        if (isScailVideoModel && primarySelection?.mediaType === 'video') {
          setError('Scail requires a still image. Capture a frame or upload an image.');
          return;
        }
        if (isWan27VideoModelForRun && !isWan27ReferenceModeForRun && !isWan27EditModeForRun && primarySelection?.mediaType === 'video') {
          setError('Wan 2.7 uses a still image as the first frame. Select an image or clear the selection.');
          return;
        }
        if (isWan27VideoModelForRun && !isWan27ReferenceModeForRun && !isWan27EditModeForRun && videoLastFrameImageIdForRun && !activePrimary) {
          setError('Wan 2.7 first/last-frame mode requires a starting still image.');
          return;
        }
        if (isKlingV3VideoModel && primarySelection?.mediaType === 'video') {
          setError('Kling 3.0 Pro uses a still image as the first frame. Select an image or clear the selection.');
          return;
        }
        if (isKlingV3VideoModel && videoLastFrameImageIdForRun && !activePrimary) {
          setError('Kling 3.0 Pro first/last-frame mode requires a starting still image.');
          return;
        }

        let seedanceReferenceImageCanvasItems: Array<CanvasImage & { element: HTMLImageElement }> = [];
        let seedanceReferenceVideoCanvasItems: CanvasImage[] = [];
        let seedanceReferenceAudioCanvasItems: CanvasImage[] = [];
        let wan27ReferenceVideoCanvasItems: CanvasImage[] = [];

        if (isWan27ReferenceModeForRun) {
          const referenceAssetCount = referenceImageIdsForRun.length + referenceVideoIdsForRun.length;
          if (referenceAssetCount === 0) {
            setError({ key: 'generation.wanReference' });
            return;
          }
          if (referenceAudioIdsForRun.length > 0) {
            setError('Wan 2.7 Reference supports image and video references only.');
            return;
          }
          wan27ReferenceVideoCanvasItems = referenceVideoIdsForRun
            .map(id => images.find(img => img.id === id))
            .filter((img): img is CanvasImage => Boolean(img && img.mediaType === 'video'));
          if (wan27ReferenceVideoCanvasItems.length !== referenceVideoIdsForRun.length) {
            setError('Wan 2.7 video references must be videos on the canvas.');
            return;
          }
        }

        if (isFalSeedance2VideoModelForRun || isFalSeedance25VideoModelForRun || isMiniMaxH3VideoModelForRun) {
          const multimodalModelLabel = isMiniMaxH3VideoModelForRun ? 'MiniMax H3' : isFalSeedance25VideoModelForRun ? 'Seedance 2.5' : 'Seedance 2';
          const referenceImageLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_IMAGE_LIMIT : SEEDANCE_REFERENCE_IMAGE_LIMIT;
          const referenceVideoLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_VIDEO_LIMIT : SEEDANCE_REFERENCE_VIDEO_LIMIT;
          const referenceAudioLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_AUDIO_LIMIT : SEEDANCE_REFERENCE_AUDIO_LIMIT;
          const referenceTotalLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT : SEEDANCE_REFERENCE_TOTAL_FILE_LIMIT;
          const referenceMinDuration = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_MEDIA_MIN_DURATION_SECONDS : SEEDANCE_REFERENCE_MEDIA_MIN_DURATION_SECONDS;
          const referenceMaxDuration = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_MEDIA_MAX_DURATION_SECONDS : SEEDANCE_REFERENCE_MEDIA_MAX_DURATION_SECONDS;
          const referenceVideoTotalDurationLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS : SEEDANCE_REFERENCE_VIDEO_TOTAL_DURATION_LIMIT_SECONDS;
          const referenceAudioTotalDurationLimit = isFalSeedance25VideoModelForRun ? SEEDANCE25_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS : SEEDANCE_REFERENCE_AUDIO_TOTAL_DURATION_LIMIT_SECONDS;
          const referenceAssetCount = referenceImageIdsForRun.length + referenceVideoIdsForRun.length + referenceAudioIdsForRun.length;
          const seedancePromptForRun = isMultimodalReferenceModeForRun
            ? normalizeSeedanceReferencePromptMentions(trimmedPrompt)
            : trimmedPrompt;
          videoPromptForRequest = seedancePromptForRun;

          if (!isMultimodalReferenceModeForRun && primarySelection && primarySelection.mediaType !== 'image') {
            setError(`${multimodalModelLabel} ${isMiniMaxH3VideoModelForRun ? 'Standard' : 'Smart'} uses a still image as the first frame. Select an image or clear the selection.`);
            return;
          }
          if (!isMultimodalReferenceModeForRun && videoLastFrameImageIdForRun && !activePrimary) {
            setError(`${multimodalModelLabel} first/last-frame mode requires a starting still image.`);
            return;
          }
          if (isMultimodalReferenceModeForRun && referenceAssetCount === 0) {
            setError(`${multimodalModelLabel} Reference requires at least one tagged reference asset.`);
            return;
          }
          if (isMultimodalReferenceModeForRun) {
            const promptMentionError = getSeedanceReferencePromptMentionError(seedancePromptForRun, {
              imageCount: referenceImageIdsForRun.length,
              videoCount: referenceVideoIdsForRun.length,
              audioCount: referenceAudioIdsForRun.length,
            }, multimodalModelLabel);
            if (promptMentionError) {
              setError(promptMentionError);
              return;
            }
          }
          if (isMultimodalReferenceModeForRun) {
            if (
              referenceImageIdsForRun.length > referenceImageLimit
              || referenceVideoIdsForRun.length > referenceVideoLimit
              || referenceAudioIdsForRun.length > referenceAudioLimit
            ) {
              setError(`${multimodalModelLabel} Reference supports up to ${referenceImageLimit} images, ${referenceVideoLimit} videos, and ${referenceAudioLimit} audio clips.`);
              return;
            }
            if (referenceAssetCount > referenceTotalLimit) {
              setError(`${multimodalModelLabel} Reference supports up to ${referenceTotalLimit} total reference files.`);
              return;
            }
            if (referenceAudioIdsForRun.length > 0 && referenceImageIdsForRun.length + referenceVideoIdsForRun.length === 0) {
              setError(`${multimodalModelLabel} audio references require at least one image or video reference.`);
              return;
            }

            seedanceReferenceImageCanvasItems = referenceImageIdsForRun
              .map(id => images.find(img => img.id === id))
              .filter(isImageCanvasMedia);
            if (seedanceReferenceImageCanvasItems.length !== referenceImageIdsForRun.length) {
              setError(`${multimodalModelLabel} image references must be still images.`);
              return;
            }

            seedanceReferenceVideoCanvasItems = referenceVideoIdsForRun
              .map(id => images.find(img => img.id === id))
              .filter((img): img is CanvasImage => Boolean(img && img.mediaType === 'video'));
            if (seedanceReferenceVideoCanvasItems.length !== referenceVideoIdsForRun.length) {
              setError(`${multimodalModelLabel} video references must be videos on the canvas.`);
              return;
            }
            if (isFalSeedance25VideoModelForRun) {
              const referenceVideoFileErrors = await awaitActive(async () => Promise.all(seedanceReferenceVideoCanvasItems.map(async item => {
                const hasReliableDimensions = Number.isFinite(item.naturalWidth)
                  && Number.isFinite(item.naturalHeight)
                  && item.naturalWidth > 0
                  && item.naturalHeight > 0;
                return getSeedance25VideoReferenceFileError(
                  item.file,
                  hasReliableDimensions ? item.naturalWidth : undefined,
                  hasReliableDimensions ? item.naturalHeight : undefined,
                  await awaitActive(async () => readIsoBmffVideoFrameRate(item.file)),
                );
              }))); // File metadata is available without materializing snapshot-backed video bytes.
              const referenceVideoFileError = referenceVideoFileErrors.find(Boolean);
              if (referenceVideoFileError) {
                setError(referenceVideoFileError);
                return;
              }
            }
            const referenceVideoDurations = await awaitActive(async () => Promise.all(seedanceReferenceVideoCanvasItems.map(resolveCanvasMediaDurationSeconds))); // Fal validates persisted or on-demand durations.
            if (referenceVideoDurations.some(durationSeconds => durationSeconds === null || durationSeconds < referenceMinDuration || durationSeconds > referenceMaxDuration)) {
              setError(`${multimodalModelLabel} reference videos must each be between ${referenceMinDuration} and ${referenceMaxDuration} seconds.`);
              return;
            }
            const totalReferenceVideoDurationSeconds = referenceVideoDurations.reduce((totalDurationSeconds, durationSeconds) => totalDurationSeconds + (durationSeconds ?? 0), 0);
            if (totalReferenceVideoDurationSeconds > referenceVideoTotalDurationLimit) {
              setError(`${multimodalModelLabel} reference videos must total ${referenceVideoTotalDurationLimit} seconds or less.`);
              return;
            }

            seedanceReferenceAudioCanvasItems = referenceAudioIdsForRun
              .map(id => images.find(img => img.id === id))
              .filter((img): img is CanvasImage => Boolean(img && img.mediaType === 'audio'));
            if (seedanceReferenceAudioCanvasItems.length !== referenceAudioIdsForRun.length) {
              setError(`${multimodalModelLabel} audio references must be audio clips on the canvas.`);
              return;
            }
            const referenceAudioDurations = seedanceReferenceAudioCanvasItems.map(getCanvasMediaDurationSeconds); // Fal Seedance validates these per-model audio duration limits remotely too.
            if (referenceAudioDurations.some(durationSeconds => durationSeconds === null || durationSeconds < referenceMinDuration || durationSeconds > referenceMaxDuration)) {
              setError(`${multimodalModelLabel} reference audio clips must each be between ${referenceMinDuration} and ${referenceMaxDuration} seconds.`);
              return;
            }
            const totalReferenceAudioDurationSeconds = referenceAudioDurations.reduce((totalDurationSeconds, durationSeconds) => totalDurationSeconds + (durationSeconds ?? 0), 0);
            if (totalReferenceAudioDurationSeconds > referenceAudioTotalDurationLimit) {
              setError(`${multimodalModelLabel} reference audio clips must total ${referenceAudioTotalDurationLimit} seconds or less.`);
              return;
            }
          }
        }

        const videoSourceImage = happyWanHasReferencesForRun ? null : ((isFalSeedance2VideoModelForRun || isFalSeedance25VideoModelForRun || isMiniMaxH3VideoModelForRun || isFlux3KeyframesModeForRun || isKlingV4VideoModelForRun || isMuseVideo2ModelForRun) && (!activePrimary || isMultimodalReferenceModeForRun)) || isWan27ReferenceModeForRun
          ? null
          : (isWanAnimateVideoModel || isKlingV3ControlVideoModel || isScailVideoModel)
            ? activePrimary?.element as HTMLImageElement
            : (isKlingO3VideoInputMode || isFalVideoInputMode || isGrokImagineVideoEditMode) ? null : (activePrimary?.element as HTMLImageElement | undefined) ?? null;
        const referenceImageCanvasItemsForRun = isSeedance2ReferenceModeForRun || isSeedance25ReferenceModeForRun || isMiniMaxH3ReferenceModeForRun ? seedanceReferenceImageCanvasItems
          : (isHappyWanForRun || isMultimodalReferenceModeForRun || isKlingV4EditModeForRun || isMuseVideo2ContinueModeForRun || isKlingO3VideoModel || isWan27ReferenceModeForRun || isWan27EditModeForRun) ? referenceImageIdsForRun
          .map(id => images.find(img => img.id === id))
          .filter(isImageCanvasMedia) : [];
        const referenceImagesForRun = referenceImageCanvasItemsForRun.map(image => {
          registerImageElementSourceFile(image.element, image.file);
          return image.element;
        });
        const elementImageCanvasItemsForRun = isKlingO3VideoModel ? elementImageIdsForRun
          .map(id => images.find(img => img.id === id))
          .filter(isImageCanvasMedia) : [];
        const elementImagesForRun = elementImageCanvasItemsForRun.map(image => {
          registerImageElementSourceFile(image.element, image.file);
          return image.element;
        });
        if (videoSourceImage && activePrimary?.mediaType === 'image') {
          registerImageElementSourceFile(activePrimary.element, activePrimary.file);
        }
        if (isFlux3KeyframesModeForRun && referenceImagesForRun.length !== referenceImageIdsForRun.length) {
          const message = 'Flux 3 Keyframes supports still images only.';
          failQueuedJob(message);
          setError(message);
          return;
        }
        if (isKlingO3VideoModel) {
          if (referenceImagesForRun.length !== referenceImageIdsForRun.length) {
            const message = 'Reference images must be still images.';
            failQueuedJob(message);
            setError(message);
            return;
          }
          if (elementImagesForRun.length !== elementImageIdsForRun.length) {
            const message = 'Element images must be still images.';
            failQueuedJob(message);
            setError(message);
            return;
          }
          const maxSupportImages = getMaxReferenceImages(falModelIdForRun);
          const totalImageCount = referenceImagesForRun.length + elementImagesForRun.length;
          if (totalImageCount > maxSupportImages) {
            const message = `Kling O3 Video ${isKlingO3EditMode ? 'Edit' : 'Reference'} supports up to 4 images total (references + elements).`;
            failQueuedJob(message);
            setError(message);
            return;
          }
        }
        if (isWan27ReferenceModeForRun && referenceImagesForRun.length !== referenceImageIdsForRun.length) {
          const message = 'Wan 2.7 image references must be still images.';
          failQueuedJob(message);
          setError(message);
          return;
        }
        if (isWan27EditModeForRun) {
          if (referenceImagesForRun.length !== referenceImageIdsForRun.length) {
            const message = 'Wan 2.7 Edit reference must be a still image.';
            failQueuedJob(message);
            setError(message);
            return;
          }
          if (referenceImagesForRun.length > 1) {
            const message = 'Wan 2.7 Edit supports one reference image.';
            failQueuedJob(message);
            setError(message);
            return;
          }
          if (referenceVideoIdsForRun.length > 0 || referenceAudioIdsForRun.length > 0) {
            const message = 'Wan 2.7 Edit supports one still reference image.';
            failQueuedJob(message);
            setError(message);
            return;
          }
        }
        let videoTailImage: (CanvasImage & { element: HTMLImageElement }) | null = null;
        const supportsTailFrame = (isHappyWanForRun && !happyWanUsesSourceForRun) || (isKlingV4GenerateModeForRun && !isKlingV4ReferenceModeForRun) || isKlingV45VideoModelForRun || (isKlingVideoModel && klingVariantForRun === 'pro') || isKlingV3VideoModel || isKlingO3ReferenceMode || isVeo31TailCapable || isFlux3FflfModeForRun || (isWan27VideoModelForRun && !isWan27ReferenceModeForRun && !isWan27EditModeForRun) || isSeedance15VideoModel || (isFalSeedance2VideoModelForRun && seedance2VariantForRun === 'smart') || (isFalSeedance25VideoModelForRun && seedance25VariantForRun === 'smart') || (isMiniMaxH3VideoModelForRun && miniMaxH3VariantForRun === 'standard'); // Allow end-frame input for tail-capable variants.
        if (!resumeQianwenTaskId && supportsTailFrame && videoLastFrameImageIdForRun) {
          const tailFrame = images.find(img => img.id === videoLastFrameImageIdForRun);
          if (!isImageCanvasMedia(tailFrame)) {
            const message = 'Select a still image on the canvas to use as the ending frame.';
            failQueuedJob(message);
            setError(message);
            return;
          }
          videoTailImage = tailFrame;
        }
        const videoTailImageElement = videoTailImage?.element ?? null;
        if (videoTailImage) {
          registerImageElementSourceFile(videoTailImage.element, videoTailImage.file);
        }
        if (!resumeQianwenTaskId && !confirmRasterCopies([
          ...(videoSourceImage && activePrimary ? [activePrimary] : []),
          ...referenceImageCanvasItemsForRun, ...elementImageCanvasItemsForRun,
          ...(videoTailImage ? [videoTailImage] : []),
        ], 'Generate video')) return;

        if (isFalSeedance2VideoModelForRun) {
          const seedanceRequestKey = buildSeedance2RequestKey({
            provider: generationProviderForRun,
            modelId: falModelIdForRun,
            prompt: videoPromptForRequest,
            variant: seedance2VariantForRun,
            aspectRatio: seedance2AspectRatioForRun,
            resolution: falSeedance2ResolutionForRun,
            duration: seedance2DurationForRun,
            generateAudio: seedance2GenerateAudioForRun,
            cameraFixed: false,
            primaryImageId: primaryImageIdForRun,
            videoLastFrameImageId: videoLastFrameImageIdForRun,
            referenceImageIds: referenceImageIdsForRun,
            referenceVideoIds: referenceVideoIdsForRun,
            referenceAudioIds: referenceAudioIdsForRun,
            images,
          });

          if (!confirmRepeatedSeedanceRequest(seedanceRequestKey)) {
            return;
          }
        }
        if (isFalSeedance25VideoModelForRun) {
          const seedanceRequestKey = buildSeedance2RequestKey({
            provider: generationProviderForRun,
            modelId: falModelIdForRun,
            prompt: videoPromptForRequest,
            variant: seedance25VariantForRun,
            aspectRatio: seedance25AspectRatioForRun,
            resolution: seedance25DraftForRun ? 'draft-480p' : seedance25ResolutionForRun,
            duration: seedance25DurationForRun,
            generateAudio: seedance25GenerateAudioForRun,
            cameraFixed: false,
            primaryImageId: primaryImageIdForRun,
            videoLastFrameImageId: videoLastFrameImageIdForRun,
            referenceImageIds: referenceImageIdsForRun,
            referenceVideoIds: referenceVideoIdsForRun,
            referenceAudioIds: referenceAudioIdsForRun,
            images,
          });
          if (!confirmRepeatedSeedanceRequest(seedanceRequestKey)) {
            return;
          }
        }

        // For video-input modes (Kling O3 edit, Grok edit-video, Wan modes), get source video URL; other modes use a still first frame.
        let sourceVideo: CanvasImage | null = null;
        let sourceVideoUrlForRequest: string | undefined;
        if (isKlingO3VideoInputMode || isFalVideoInputMode || isGrokImagineVideoEditMode) {
          sourceVideo = isGrokImagineVideoEditMode
            ? (primarySelection?.mediaType === 'video' ? primarySelection : null)
            : sourceVideoIdForRun
              ? images.find(img => img.id === sourceVideoIdForRun && img.mediaType === 'video')
              : null;
          if (!sourceVideo && !resumeQianwenTaskId) {
            throw new Error(isWanVisionEnhancerVideoModel
              ? 'Select a video on the canvas to enhance.'
              : isWanAnimateVideoModel
                ? 'Select a video on the canvas to replace a character.'
                : isScailVideoModel
                  ? 'Select a video on the canvas to drive Scail.'
                  : isKlingV3ControlVideoModel
                    ? 'Select a motion driver video on the canvas.'
                    : requiresAudioInput
                      ? t('model.status.lipsyncVideo')
                      : 'Select a video on the canvas to edit.');
          }
          if (sourceVideo && isWanVisionEnhancerVideoModel) {
            const durationSeconds = await awaitActive(async () => resolveOptionalCanvasMediaDurationSeconds(sourceVideo));
            if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 16) {
              setToastMessage({ key: 'generation.videoLimit' });
              setTimeout(() => setToastMessage(null), 10000);
            }
          }
          // Get video URL from generation metadata, or upload if it's an imported video
          const sourceGeneration = sourceVideo?.metadata?.generation;
          if (!usingQianwenHappyWan && sourceVideo && sourceGeneration?.provider !== 'qianwen'
            && (!isHappyWanForRun || sourceGeneration?.provider === 'fal')) {
            sourceVideoUrlForRequest = sourceGeneration?.url;
          }
          if (!usingQianwenHappyWan && sourceVideo && !sourceVideoUrlForRequest) {
            // Video was imported, need to upload it to FAL storage
            if (!sourceVideo.file) {
              throw new Error('The selected video does not have a file to upload.');
            }
            setToastMessage({ key: 'generation.uploadVideo' });
            sourceVideoUrlForRequest = await awaitActive(async () => uploadVideoToFal(await awaitActive(async () => ensureRealSnapshotFile(sourceVideo.file)), {
              jobId: falJobId,
              onPhaseUpdate: handleFalPhaseUpdate,
              abortSignal: workspaceSignal,
              label: 'source video',
            }));
            setToastMessage(null);
          }
        } else if (!activePrimary && !isHappyWanForRun && !isKlingV4VideoModelForRun && !isKlingV45VideoModelForRun && !isMuseVideo2ModelForRun && !isKlingV3VideoModel && !isWan27VideoModelForRun && !isMiniMaxH3VideoModelForRun && !isFlux3VideoModelForRun && !(isFalSeedance2VideoModelForRun && (seedance2VariantForRun === 'smart' || isSeedance2ReferenceModeForRun)) && !isFalSeedance25VideoModelForRun) {
          throw new Error('Unable to find the starting frame for this video.');
        }

        // Upload the source audio when the active video model needs or supports it.
        let sourceAudioUrlForRequest: string | undefined;
        const sourceAudioIdForUpload = requiresAudioInput ? sourceAudioIdForRun : wan27AudioIdForRun;
        if (sourceAudioIdForUpload) {
          const sourceAudio = images.find(img => img.id === sourceAudioIdForUpload && img.mediaType === 'audio');
          if (!sourceAudio) {
            throw new Error(isWan27VideoModelForRun
              ? 'Select an audio clip on the canvas for Wan 2.7.'
              : t('model.status.lipsyncAudio'));
          }
          if (!sourceAudio.file) {
            throw new Error('The selected audio does not have a file to upload.');
          }
          setToastMessage({ key: 'generation.prepareAudio' });
          const realSourceAudioFile = await awaitActive(async () => ensureRealSnapshotFile(sourceAudio.file));
          const audioFileForUpload = realSourceAudioFile.type === 'audio/webm'
            ? new File([await awaitActive(async () => convertAudioBlobToWav(realSourceAudioFile))], `fal-audio-${Date.now()}.wav`, { type: 'audio/wav' })
            : realSourceAudioFile;
          setToastMessage({ key: 'generation.uploadAudio' });
          sourceAudioUrlForRequest = await awaitActive(async () => uploadVideoToFal(audioFileForUpload, {
            jobId: falJobId,
            onPhaseUpdate: handleFalPhaseUpdate,
            label: 'source audio',
          }));
          setToastMessage(null);
        }

        if (isHeygenV3LipsyncVideoModel && trimmedUserPrompt && !heygenTimingResolvedForRequest) {
          const videoDurationSeconds = sourceVideo ? await awaitActive(async () => resolveOptionalCanvasMediaDurationSeconds(sourceVideo)) : null;
          setToastMessage({ key: 'generation.readHeygenTiming' });
          try {
            const clipIntent = await awaitActive(async () => extractHeygenClipIntent(trimmedUserPrompt, {
              videoDurationSeconds: typeof videoDurationSeconds === 'number' && Number.isFinite(videoDurationSeconds)
                ? videoDurationSeconds
                : undefined,
            }));
            heygenStartTimeForRequest = clipIntent.startTime;
            heygenEndTimeForRequest = clipIntent.endTime;
            heygenTimingResolvedForRequest = true;
            refreshQueuedFalVideoRetryInputs();
          } finally {
            setToastMessage(null);
          }
        }

        const klingV4ReferenceVideoFilesForRun = isKlingV4ReferenceModeForRun
          ? referenceVideoIdsForRun.map(id => images.find(image => image.id === id)!.file)
          : [];
        const museVideo2ReferenceVideoFilesForRun = isMuseVideo2ReferenceModeForRun
          ? referenceVideoIdsForRun.map(id => images.find(image => image.id === id)!.file)
          : [];
        const museVideo2ReferenceAudioFilesForRun = isMuseVideo2ReferenceModeForRun || isMuseVideo2ContinueModeForRun
          ? referenceAudioIdsForRun.map(id => images.find(image => image.id === id)!.file)
          : [];
        const seedanceReferenceVideoFilesForRun = isMultimodalReferenceModeForRun
          ? isFalSeedance25VideoModelForRun
            ? seedanceReferenceVideoCanvasItems.map(img => img.file) // Fal materializes these lazily inside its bounded upload pool.
            : await awaitActive(async () => Promise.all(seedanceReferenceVideoCanvasItems.map(async (img, index) => {
              const realFile = await awaitActive(async () => ensureRealSnapshotFile(img.file));
              return new File([realFile], img.file.name || `seedance2-fal-reference-video-${index + 1}.mp4`, { type: img.file.type || 'video/mp4' });
            })))
          : [];
        const wan27ReferenceVideoFilesForRun = isWan27ReferenceModeForRun
          ? await awaitActive(async () => Promise.all(wan27ReferenceVideoCanvasItems.map(async (img, index) => {
            const realFile = await awaitActive(async () => ensureRealSnapshotFile(img.file));
            return new File([realFile], img.file.name || `wan27-reference-video-${index + 1}.mp4`, { type: img.file.type || 'video/mp4' });
          })))
          : [];
        const seedanceReferenceAudioFilesForRun = isMultimodalReferenceModeForRun
          ? isFalSeedance25VideoModelForRun
            ? seedanceReferenceAudioCanvasItems.map(img => img.file) // Fal prepares these lazily inside the bounded Seedance 2.5 upload pool.
            : await awaitActive(async () => Promise.all(seedanceReferenceAudioCanvasItems.map(async (img, index) => {
              const realFile = await awaitActive(async () => ensureRealSnapshotFile(img.file));
              if (realFile.type === 'audio/webm') {
                const wavBlob = await awaitActive(async () => convertAudioBlobToWav(realFile));
                return new File([wavBlob], `seedance2-fal-reference-audio-${index + 1}.wav`, { type: 'audio/wav' });
              }
              return new File([realFile], img.file.name || `seedance2-fal-reference-audio-${index + 1}`, { type: img.file.type || 'audio/mpeg' });
            })))
          : [];
        const videoLastFrameIdForMetadata = videoTailImageElement || resumeQianwenTaskId ? videoLastFrameImageIdForRun : null;
        const sourceAudioIdForMetadata = requiresAudioInput && sourceAudioIdForRun ? sourceAudioIdForRun : wan27AudioIdForRun; // Persist optional Wan audio too.

        setError(null);
        enqueueJob();

        const actualVeo31ModelId = isVeo31VideoModelForRun
          ? veo31VariantForRun === 'extend'
            ? VEO_31_EXTEND_VIDEO_MODEL_ID
            : videoTailImageElement
              ? VEO_31_FFLF_VIDEO_MODEL_ID
              : VEO_31_IMAGE_TO_VIDEO_MODEL_ID
          : null;
        const actualGrokImagineVideoModelId = isGrokImagineVideoModel
          ? (isGrokImagineVideoEditMode ? GROK_IMAGINE_VIDEO_EDIT_MODEL_ID : GROK_IMAGINE_VIDEO_MODEL_ID)
          : null;
        const videoModelIdForRequest = actualKlingModelId
          ?? actualKlingO3ModelId
          ?? actualKlingV3ControlModelId
          ?? actualWanAnimateModelId
          ?? actualVeo31ModelId
          ?? actualGrokImagineVideoModelId
          ?? falVideoModelIdForRun;
        const durationForRequest = isKlingVideoModel ? videoDurationForRun : undefined;
        const negativePromptForRequest =
          (isKlingVideoModel || isKlingV3VideoModel || isWanVisionEnhancerVideoModel || isVeo31VideoModelForRun || isWan27VideoModelForRun) && hasVideoNegativePrompt
            ? normalizedVideoNegativePrompt
            : undefined;
        const keepOriginalSoundForRequest = isKlingV3ControlVideoModel ? klingV3ControlKeepSoundForRun : undefined;
        const characterOrientationForRequest = isKlingV3ControlVideoModel ? klingV3ControlOrientationForRun : undefined;
        const falVideoSubmittedAt = Date.now();
        const getQianwenMedia = () => {
          const media: QianwenHappyWanMedia[] = [];
          const source = sourceVideo;
          if (source) media.push({ type: 'reference_video', getFile: () => ensureRealSnapshotFile(source.file) });
          if (videoSourceImage && isImageCanvasMedia(activePrimary)) {
            media.push({ type: 'first_frame', getFile: () => buildStillImageFile(activePrimary, 'happywan-first-frame') });
          }
          if (videoTailImage) {
            const tailFrame = videoTailImage;
            media.push({ type: 'last_frame', getFile: () => buildStillImageFile(tailFrame, 'happywan-last-frame') });
          }
          for (const reference of referenceImageCanvasItemsForRun) {
            media.push({ type: 'reference_image', getFile: () => buildStillImageFile(reference, 'happywan-reference') });
          }
          for (const video of happyWanReferenceVideos) {
            media.push({ type: 'reference_video', getFile: () => ensureRealSnapshotFile(video.file) });
          }
          for (const audio of happyWanReferenceAudios) {
            media.push({ type: 'reference_audio', getFile: () => ensureRealSnapshotFile(audio.file) });
          }
          return media;
        };
        const qianwenResult = usingQianwenHappyWan ? await awaitActive(() => generateQianwenHappyWan({
          ...(resumeQianwenTaskId ? { resumeTaskId: resumeQianwenTaskId } : {
            prompt: videoPromptForRequest, settings: happyWanForRun, media: getQianwenMedia(),
          }),
          signal: workspaceSignal,
          onPhase: phase => handleFalPhaseUpdate({ phase, message: t(phase === 'uploading' ? 'queue.uploading' : 'queue.submitting') }),
          onTask: ({ taskId, requestId, status }) => setFalJobs(jobs => jobs.map(job => {
            if (job.id !== falJobId) return job;
            const isQueued = status === 'PENDING';
            const phase = isQueued ? 'queued' : 'processing';
            return {
              ...applyFalPhaseUpdateToJob(job, { phase, requestId, message: t(isQueued ? 'queue.queued' : 'queue.processing') }),
              status: isQueued ? 'IN_QUEUE' : 'IN_PROGRESS',
              providerJobId: taskId,
            };
          })),
        })) : undefined;
        const videoResult = qianwenResult ?? await awaitActive(async () => generateFalImageToVideo(videoPromptForRequest, videoSourceImage, {
          modelLabel: jobModelLabel,
          jobId: falJobId,
          onPhaseUpdate: handleFalPhaseUpdate,
          abortSignal: workspaceSignal,
          modelId: videoModelIdForRequest,
          duration: durationForRequest,
          negativePrompt: negativePromptForRequest,
          ...(isHappyWanForRun ? {
            happyWan: happyWanForRun,
            referenceImages: referenceImagesForRun,
            referenceVideos: happyWanReferenceVideos.map(video => video.file),
            referenceAudios: happyWanReferenceAudios.map(audio => audio.file),
            sourceVideoUrl: sourceVideoUrlForRequest,
          } : {}),
          ...(isKlingV4VideoModelForRun ? {
            klingV4Variant: klingV4SettingsForRun.variant,
            klingV4Resolution: klingV4SettingsForRun.resolution,
            klingV4AspectRatio: klingV4SettingsForRun.aspectRatio,
            klingV4Duration: klingV4SettingsForRun.duration,
            ...(isKlingV4ReferenceModeForRun || isKlingV4EditModeForRun ? { referenceImages: referenceImagesForRun } : {}),
            ...(isKlingV4ReferenceModeForRun ? { referenceVideos: klingV4ReferenceVideoFilesForRun } : {}),
            ...(isKlingV4EditModeForRun ? { sourceVideoUrl: sourceVideoUrlForRequest } : {}),
          } : {}),
          ...(isKlingV45VideoModelForRun ? {
            klingV45Resolution: klingV45SettingsForRun.resolution,
            klingV45AspectRatio: klingV45SettingsForRun.aspectRatio,
            klingV45Duration: klingV45SettingsForRun.duration,
          } : {}),
          ...(isMuseVideo2ModelForRun ? {
            museVideo2Variant: museVideo2SettingsForRun.variant,
            museVideo2Resolution: museVideo2SettingsForRun.resolution,
            museVideo2AspectRatio: museVideo2SettingsForRun.aspectRatio,
            museVideo2Duration: museVideo2SettingsForRun.duration,
            ...(isMuseVideo2ReferenceModeForRun || isMuseVideo2ContinueModeForRun ? {
              referenceImages: referenceImagesForRun,
              referenceAudios: museVideo2ReferenceAudioFilesForRun,
            } : {}),
            ...(isMuseVideo2ReferenceModeForRun ? { referenceVideos: museVideo2ReferenceVideoFilesForRun } : {}),
            ...(isMuseVideo2ContinueModeForRun ? { sourceVideoUrl: sourceVideoUrlForRequest } : {}),
          } : {}),
          ...(isScailVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
          } : {}),
          ...(isVeo31ExtendMode ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
          } : {}),
          ...(videoTailImageElement ? { tailImage: videoTailImageElement } : {}),
          ...(isKlingV3ControlVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
            keepOriginalSound: keepOriginalSoundForRequest,
            characterOrientation: characterOrientationForRequest,
          } : {}),
          ...(isWanVisionEnhancerVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
            targetResolution: wanTargetResolutionForRun,
            creativity: wanCreativityForRun,
          } : {}),
          ...(isWanAnimateVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
            numInferenceSteps: Number(wanAnimateStepsForRun),
            resolution: wanAnimateResolutionForRun,
            shift: Number(wanAnimateShiftForRun),
            videoQuality: wanAnimateQualityForRun,
            useTurbo: wanAnimateUseTurboForRun,
          } : {}),
          ...(isKlingO3VideoModel ? {
            referenceImages: referenceImagesForRun,
            elementImages: elementImagesForRun,
            klingO3Variant: klingO3VariantForRun,
            klingO3Duration: klingO3DurationForRun,
            klingO3GenerateAudio: klingO3GenerateAudioForRun,
            ...(isKlingO3VideoInputMode ? {
              sourceVideoUrl: sourceVideoUrlForRequest,
              klingO3KeepAudio: klingO3KeepAudioForRun,
            } : {
              aspectRatio: isKlingO3AspectRatioSelectionValue(falAspectRatioSelectionForRun) ? falAspectRatioSelectionForRun : '16:9',
            }),
          } : {}),
          ...(isKlingV3VideoModel ? {
            klingV3Duration: klingV3DurationForRun,
            klingV3GenerateAudio: klingV3GenerateAudioForRun,
            klingV3CfgScale: klingV3CfgScaleForRun,
            klingV3MultiPromptEnabled: klingV3MultiPromptEnabledForRun,
            klingV3MultiPrompt: klingV3MultiPromptForRun,
            klingV3Shot1Duration: klingV3Shot1DurationForRun,
            klingV3Shot2Duration: klingV3Shot2DurationForRun,
          } : {}),
          ...(isLipsyncVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
            sourceAudioUrl: sourceAudioUrlForRequest,
            lipsyncSyncMode: lipsyncSyncModeForRun,
          } : {}),
          ...(isHeygenV3LipsyncVideoModel ? {
            sourceVideoUrl: sourceVideoUrlForRequest,
            sourceAudioUrl: sourceAudioUrlForRequest,
            heygenEnableCaption: heygenEnableCaptionForRun,
            heygenEnableDynamicDuration: heygenEnableDynamicDurationForRun,
            heygenDisableMusicTrack: heygenDisableMusicTrackForRun,
            heygenEnableSpeechEnhancement: heygenEnableSpeechEnhancementForRun,
            ...(heygenStartTimeForRequest !== undefined ? { heygenStartTime: heygenStartTimeForRequest } : {}),
            ...(heygenEndTimeForRequest !== undefined ? { heygenEndTime: heygenEndTimeForRequest } : {}),
          } : {}),
          ...(isGrokImagineVideoModel ? {
            grokImagineVideoDuration: grokImagineVideoDurationForRun,
            grokImagineVideoResolution: grokImagineVideoResolutionForRun,
            grokImagineVideoAspectRatio: grokImagineVideoAspectRatioForRun,
            ...(isGrokImagineVideoEditMode ? { sourceVideoUrl: sourceVideoUrlForRequest } : {}),
          } : {}),
          ...(isVeo31VideoModelForRun ? {
            veo31Duration: veo31DurationForRun,
            veo31Resolution: veo31ResolutionForRun,
            veo31AspectRatio: veo31AspectRatioForRun,
            veo31GenerateAudio: veo31GenerateAudioForRun,
          } : {}),
          ...(isWan27VideoModelForRun ? {
            wan27VideoResolution: wan27VideoResolutionForRun,
            wan27VideoDuration: wan27VideoDurationForRun,
            wan27VideoAspectRatio: wan27VideoAspectRatioForRun,
            wan27VideoPromptExpansion: wan27VideoPromptExpansionForRun,
            wan27VideoVariant: wan27VideoVariantForRun,
            wan27VideoAudioSetting: wan27VideoAudioSettingForRun,
            ...(isWan27EditModeForRun ? {
              sourceVideoUrl: sourceVideoUrlForRequest,
              referenceImages: referenceImagesForRun,
            } : {}),
            ...(isWan27ReferenceModeForRun ? {
              referenceImages: referenceImagesForRun,
              referenceVideos: wan27ReferenceVideoFilesForRun,
            } : {}),
            ...(wan27AudioIdForRun && sourceAudioUrlForRequest ? { sourceAudioUrl: sourceAudioUrlForRequest } : {}),
          } : {}),
          ...(isMiniMaxH3VideoModelForRun ? {
            miniMaxH3Variant: miniMaxH3VariantForRun,
            miniMaxH3AspectRatio: miniMaxH3AspectRatioForRun,
            miniMaxH3Duration: miniMaxH3DurationForRun,
            ...(isMiniMaxH3ReferenceModeForRun ? {
              referenceImages: referenceImagesForRun,
              referenceVideos: seedanceReferenceVideoFilesForRun,
              referenceAudios: seedanceReferenceAudioFilesForRun,
            } : {}),
          } : {}),
          ...(isFlux3VideoModelForRun ? {
            flux3Variant: flux3VariantForRun,
            flux3AspectRatio: flux3AspectRatioForRun,
            flux3Resolution: flux3ResolutionForRun,
            flux3Duration: flux3DurationForRun,
            flux3GenerateAudio: flux3GenerateAudioForRun,
            ...(isFlux3KeyframesModeForRun ? {
              referenceImages: referenceImagesForRun,
              flux3KeyframeTimestampsSeconds: flux3RunPlan.keyframeTimings.map(timing => timing.timestampSeconds),
            } : {}),
            ...(isFlux3ExtendModeForRun ? { sourceVideoUrl: sourceVideoUrlForRequest } : {}),
          } : {}),
          ...(isSeedance15VideoModel ? {
            seedance15AspectRatio: seedance15AspectRatioForRun,
            seedance15Resolution: seedance15ResolutionForRun,
            seedance15Duration: seedance15DurationForRun,
            seedance15CameraFixed: seedance15CameraFixedForRun,
            seedance15Audio: seedance15AudioForRun,
            ...(videoTailImageElement ? { tailImage: videoTailImageElement } : {}),
          } : {}),
          ...(isFalSeedance2VideoModelForRun ? {
            seedance2Variant: seedance2VariantForRun === 'reference' ? 'reference' : 'smart', // FAL only supports Smart/Reference; Volcengine-only Edit/Extend never route here.
            seedance2AspectRatio: seedance2AspectRatioForRun,
            seedance2Resolution: falSeedance2ResolutionForRun,
            seedance2Duration: seedance2DurationForRun,
            seedance2GenerateAudio: seedance2GenerateAudioForRun,
            ...(isSeedance2ReferenceModeForRun ? {
              referenceImages: referenceImagesForRun,
              referenceVideos: seedanceReferenceVideoFilesForRun,
              referenceAudios: seedanceReferenceAudioFilesForRun,
            } : {}),
          } : {}),
          ...(isFalSeedance25VideoModelForRun ? {
            seedance25Variant: seedance25VariantForRun,
            seedance25AspectRatio: seedance25AspectRatioForRun,
            seedance25Resolution: seedance25ResolutionForRun,
            seedance25Duration: seedance25DurationForRun,
            seedance25GenerateAudio: seedance25GenerateAudioForRun,
            seedance25Draft: seedance25DraftForRun,
            ...(isSeedance25ReferenceModeForRun ? {
              referenceImages: referenceImagesForRun,
              referenceVideos: seedanceReferenceVideoFilesForRun,
              referenceAudios: seedanceReferenceAudioFilesForRun,
            } : {}),
          } : {}),
          onQueueUpdate: (update: FalQueueUpdate) => {
            setFalJobs(prev => prev.map(job => {
              if (job.id !== falJobId) {
                return job;
              }
              return applyFalQueueUpdateToJob(job, update);
            }));
          },
        }));

        if (qianwenResult) {
          addDebugLog({
            direction: 'inbound',
            source: 'qianwen',
            title: t('model.option.happyWanQianwen'),
            data: { jobId: falJobId, taskId: qianwenResult.taskId, requestId: qianwenResult.requestId },
            generationResult: {
              endpointId: videoModelIdForRequest,
              modelLabel: jobModelLabel,
              requestId: qianwenResult.requestId,
              files: [{ kind: 'video', url: qianwenResult.videoUrl }],
            },
          });
        }

        setFalJobs(prev => prev.map(job => {
          if (job.id !== falJobId) {
            return job;
          }
          if (job.status === 'FAILED') {
            return job;
          }
          return {
            ...job,
            status: 'IN_PROGRESS',
            phase: 'downloading',
            phaseMessage: 'Downloading generated video...',
            requestId: videoResult.requestId || job.requestId,
            outputUrl: videoResult.videoUrl,
            updatedAt: Date.now(),
          };
        }));

        try {
          handleFalPhaseUpdate({
            phase: 'downloading',
            message: 'Downloading generated video...',
            requestId: videoResult.requestId,
          });
          const videoBlob = await awaitActive(async () => fetchGeneratedVideoBlob(
            videoResult.videoUrl, `${jobModelLabel} result`, workspaceSignal, qianwenResult?.taskId,
          ));
          const debugContext: GeneratedMediaDebugContext = {
            source: videoQueueProvider,
            modelLabel: jobModelLabel,
            jobId: falJobId,
            requestId: videoResult.requestId,
          };
          logGeneratedVideoDownloaded(debugContext, videoBlob);
          const fileType = videoBlob.type || 'video/mp4';
          const extension = getVideoFileExtension(fileType);
          const videoFileName = `generated_video.${extension}`;
          const videoElement = await awaitActive(async () => loadMediaFromBlob(videoBlob, 'video')) as HTMLVideoElement;
          videoElement.pause();
          videoElement.currentTime = 0;
          videoElement.loop = true;
          videoElement.muted = true;
          videoElement.playsInline = true;
          let isPlaying = true;
          try {
            const playPromise = videoElement.play();
            if (playPromise && typeof playPromise.then === 'function') {
              await awaitActive(async () => playPromise);
            }
          } catch {
            videoElement.pause();
            if (workspaceSignal?.aborted) { revokeVideoObjectUrl(videoElement); return; }
            isPlaying = false;
          }

          const { naturalWidth, naturalHeight } = getNaturalSize(videoElement);
          const displayWidth = naturalWidth || 1;
          const displayHeight = naturalHeight || 1;
          const anchorForPlacement = activePrimary
            ?? primarySelection
            ?? sourceVideo
            ?? seedanceReferenceImageCanvasItems[0]
            ?? seedanceReferenceVideoCanvasItems[0]
            ?? seedanceReferenceAudioCanvasItems[0]
            ?? images[images.length - 1]
            ?? null;
          const placement = anchorForPlacement
            ? (() => {
              const anchorBounds = getImageBounds(anchorForPlacement);
              const placementX = anchorBounds.maxX + 20;
              const placementY = anchorBounds.minY;
              return findNonOverlappingPlacement(images, displayWidth, displayHeight, placementX, placementY);
            })()
            : { x: 100, y: 100 };
          const audioTrackInfo = (videoElement as unknown as { audioTracks?: { length?: number } }).audioTracks;
          const audioTrackCount = typeof audioTrackInfo?.length === 'number' ? audioTrackInfo.length : 0;
          const webkitAudioDecodedByteCount = (videoElement as unknown as { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount;
          const hasDetectedAudio = Boolean(
            (videoElement as unknown as { mozHasAudio?: boolean }).mozHasAudio ||
            audioTrackCount > 0 ||
            (typeof webkitAudioDecodedByteCount === 'number' && webkitAudioDecodedByteCount > 0)
          );
          const hasAudio = hasDetectedAudio
            || (isWan27VideoModelForRun && Boolean(sourceAudioUrlForRequest))
            || (isVeo31VideoModelForRun && veo31GenerateAudioForRun)
            || (isKlingV3VideoModel && klingV3GenerateAudioForRun)
            || (isFalSeedance2VideoModelForRun && seedance2GenerateAudioForRun)
            || (isFalSeedance25VideoModelForRun && seedance25GenerateAudioForRun)
            || isMiniMaxH3VideoModelForRun
            || isKlingV4VideoModelForRun
            || isKlingV45VideoModelForRun
            || isMuseVideo2ModelForRun
            || (isHappyWanForRun && happyWanForRun.audio)
            || (isFlux3VideoModelForRun && flux3GenerateAudioForRun); // Saved audio settings cover browsers without track introspection.

          const videoFile = new File([videoBlob], videoFileName, { type: fileType });
          if (videoQueueProvider === 'fal') {
            seedFalUploadedUrl(videoFile, videoResult.videoUrl, {
              size: videoFile.size,
              expectedScopeGeneration: videoUploadCacheScope,
            });
          }

          const newVideo: CanvasImage = {
            id: crypto.randomUUID(),
            element: videoElement,
            mediaType: 'video',
            x: placement.x,
            y: placement.y,
            width: displayWidth,
            height: displayHeight,
            rotation: 0,
            naturalWidth,
            naturalHeight,
            file: videoFile,
            isPlaying,
            hasAudio,
            metadata: {
              source: 'generated',
              modelLabel: jobModelLabel,
              prompt: videoPromptForRequest,
              generation: {
                kind: 'video',
                prompt: videoPromptForRequest,
                provider: videoQueueProvider,
                modelId: falModelIdForRun,
                modelLabel: jobModelLabel,
                modelMode: falModelModeForRun,
                url: videoResult.videoUrl,
                primaryImageId: omitVideoPrimaryImage ? undefined : primaryImageIdForRun ?? undefined,
                ...(shouldPersistReferenceInputsForRun && referenceImageIdsForRun.length ? { referenceImageIds: referenceImageIdsForRun } : {}),
                ...(shouldPersistReferenceInputsForRun && referenceVideoIdsForRun.length ? { referenceVideoIds: referenceVideoIdsForRun } : {}),
                ...(shouldPersistReferenceInputsForRun && referenceAudioIdsForRun.length ? { referenceAudioIds: referenceAudioIdsForRun } : {}),
                ...(elementImageIdsForRun.length ? { elementImageIds: elementImageIdsForRun } : {}),
                ...(!(isKlingV4VideoModelForRun && (isKlingV4ReferenceModeForRun || isKlingV4EditModeForRun)) && !(isMuseVideo2ModelForRun && (isMuseVideo2ReferenceModeForRun || isMuseVideo2ContinueModeForRun)) && !happyWanHasReferencesForRun && !happyWanUsesSourceForRun && activePrimary?.metadata?.generation?.originalSourceImageId
                  ? { originalSourceImageId: activePrimary.metadata.generation.originalSourceImageId }
                  : primaryImageIdForRun && !omitVideoPrimaryImage ? { originalSourceImageId: primaryImageIdForRun } : {}),
                ...(videoLastFrameIdForMetadata ? { videoLastFrameImageId: videoLastFrameIdForMetadata } : {}),
                ...((isKlingO3VideoInputMode || isFalVideoInputMode) && sourceVideoIdForRun ? { sourceVideoId: sourceVideoIdForRun } : {}),
                ...(sourceAudioIdForMetadata ? { sourceAudioId: sourceAudioIdForMetadata } : {}),
                falOptions: buildVideoFalOptionsForRun(),
                ...(((isFalSeedance25VideoModelForRun && seedance25DraftForRun) || (isKlingV45VideoModelForRun && klingV45SettingsForRun.resolution === '480p'))
                  && 'draftId' in videoResult && videoResult.draftId
                  ? { seedanceDraft: createSeedanceDraft('fal', videoResult.draftId, falVideoSubmittedAt, videoResult.draftExpiresAt) }
                  : {}),
              },
            },
          };

          if (qianwenResult && !isOriginatingDocumentOpen()) {
            videoElement.pause();
            revokeVideoObjectUrl(videoElement);
            throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenCanvasChanged' }, videoResult.requestId);
          }
          setState(prev => ({
            ...prev,
            images: [...prev.images, { ...newVideo, ...findNonOverlappingPlacement(prev.images, displayWidth, displayHeight, newVideo.x, newVideo.y) }],
          }));
          logGeneratedMediaAppended(debugContext, 'video', [newVideo.id]);
          setFalJobs(prev => prev.map(job => {
            if (job.id !== falJobId) {
              return job;
            }
            if (job.status === 'FAILED') {
              return job;
            }
            return {
              ...job,
              status: 'COMPLETED',
              phase: 'completed',
              phaseMessage: 'Video ready',
              description: 'Video ready',
              updatedAt: Date.now(),
            };
          }));
          notifyPlaced({ mediaIds: [newVideo.id], mediaType: 'video', modelLabel: jobModelLabel });
          videoRunSettled = true;
          onGenerationComplete?.();
        } catch (loadErr) {
          videoRunSettled = true;
          if (workspaceSignal?.aborted) return;
          if (loadErr instanceof QianwenHappyWanError) throw loadErr;
          if (usingQianwenHappyWan) {
            throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenDownloadFailed' }, videoResult.requestId);
          }
          console.error('Failed to load generated video into canvas', loadErr);
          setFalJobs(prev => prev.map(job => {
            if (job.id !== falJobId) {
              return job;
            }
            if (job.status === 'FAILED') {
              return job;
            }
            return {
              ...job,
              status: 'COMPLETED',
              phase: 'completed',
              phaseMessage: 'Video ready',
              description: 'Video ready',
              updatedAt: Date.now(),
            };
          }));
          setToastMessage({ key: 'generation.falVideoReady' });
          setTimeout(() => setToastMessage(null), 2000);
        }
      } catch (err) {
        videoRunSettled = true;
        if (workspaceSignal?.aborted) return;
        const message = err instanceof Error ? err.message : 'An unknown error occurred.';
        const errorPhase = getFalErrorPhase(err);
        const errorRequestId = getFalErrorRequestId(err);
        const qianwenError = err instanceof QianwenHappyWanError ? err : undefined;
        const userFacingMessage = err instanceof HappyWanInputError ? err.uiMessage : usingQianwenHappyWan
          ? qianwenError?.uiMessage ?? { key: 'model.happyWan.qianwenRequestFailed' as const, values: { detail: message } }
          : buildFalDisplayError(message, undefined, {
          phase: errorPhase,
          hasRequestId: Boolean(errorRequestId),
        }) ?? message ?? FAL_PROVIDER_DOWN_MESSAGE;

        if (jobQueued) {
          setFalJobs(prev => prev.map(job => {
            if (job.id !== falJobId) {
              return job;
            }
            return {
              ...job,
              status: 'FAILED',
              phase: 'failed',
              phaseMessage: usingQianwenHappyWan ? t('queue.failed') : errorPhase === 'uploading' ? 'Upload failed' : 'Generation failed',
              ...(qianwenError?.requestId ? { requestId: qianwenError.requestId } : {}),
              ...(qianwenError?.retry === 'resubmit' ? { providerJobId: undefined } : {}),
              ...(qianwenError?.retry === 'unconfirmed' ? { retryInputs: undefined } : {}),
              error: renderUiMessage(userFacingMessage, t),
              updatedAt: Date.now(),
            };
          }));
        }

        setError(userFacingMessage);
      }

      return;
    }

    if (usingFal && isUpscaleModel && isTextToImage) {
      setError({ key: 'generation.upscaleImage' });
      return;
    }

    const tracksImageJob = usingFal || usingTokenHub || usingVolcengineImage || usingJimengCanvasImage;
    const generationModelLabel = tracksImageJob ? getFalModelLabel(falModelIdForRun) : 'Google Gemini';
    const shouldValidateFalOptions = (usingFal || usingTokenHub)
      && (isNanoBananaModel || isGrokImagineModel || isGptImage25ModelForRun || usingTokenHub || isGptImage26ModelForRun || isIdeogram46ModelForRun || isSeedream55ModelForRun);
    const falNumImageMaxForRun = getFalNumImageMaxForModel(falModelIdForRun);
    const resolvedImageSettings = krea3SettingsForRun ?? nanoBananaSettingsForRun ?? ideogram46SettingsForRun ?? gptImage25SettingsForRun ?? tokenHubOperation ?? gptImage26SettingsForRun ?? grokImageSettingsForRun
      ?? seedream55SettingsForRun ?? flux3ImageSettingsForRun;
    const numImagesForValidation = generationOverride && resolvedImageSettings
      ? (resolvedImageSettings.numImages ?? 1)
      : falNumImagesForRun;
    const isNumImagesInvalid =
      !Number.isFinite(numImagesForValidation) ||
      numImagesForValidation < 1 ||
      numImagesForValidation > falNumImageMaxForRun;
    const normalizedFalNumImages = resolvedImageSettings?.numImages
      ?? Math.min(falNumImageMaxForRun, Math.max(1, Math.floor(Number.isFinite(falNumImagesForRun) ? falNumImagesForRun : 1)));
    const googleAspectRatio = isNanoBananaModel
      ? getGoogleImageAspectRatio(falAspectRatioSelectionForRun)
      : undefined;

    const resumeJimengImageJobId = usingJimengCanvasImage ? options.resumeJimengCanvasJobId : undefined;
    if (!isTextToImage && !resumeJimengImageJobId) {
      if (!primaryImageIdForRun || !activePrimary) {
        setError({ key: 'generation.editImage' });
        return;
      }

      if (!isUpscaleModel) {
        if (editAppModeForRun === 'CANVAS' && editToolForRun !== Tool.SELECTION && editToolForRun !== Tool.FREE_SELECTION) {
          setError({ key: 'generation.useSelect' });
          return;
        }

      }
    }

    if (shouldValidateFalOptions && isNumImagesInvalid) {
      setError(`Number of images must be between 1 and ${falNumImageMaxForRun}.`);
      return;
    }

    const supportsEditReferenceImages = usingTokenHub || isKrea3ModelForRun || isNanoBananaModel || isGptImage25ModelForRun || isGptImage26ModelForRun || isSeedream55ModelForRun || isIdeogram46ModelForRun || isFlux3ImageModelForRun || isGrokImagineModel;
    const referenceCanvasImages = !resumeJimengImageJobId && tracksImageJob && !isTextToImage && !isUpscaleModel && supportsEditReferenceImages
      ? referenceImageIdsForRun.filter(id => id !== primaryImageIdForRun)
        .map(id => images.find(image => image.id === id)).filter(isImageCanvasMedia)
        .slice(0, getModelReferenceCapabilities(falModelIdForRun, editToolForRun).availableReferenceSlots)
      : [];
    const rasterInputsToConfirm = !isTextToImage && activePrimary ? [activePrimary, ...referenceCanvasImages] : [];
    if (!resumeJimengImageJobId && rasterInputsToConfirm.length > 0 && !confirmRasterCopies(rasterInputsToConfirm, isUpscaleModel ? 'Upscale image' : 'Edit image')) return;

    const jobModelLabel = getFalModelLabel(falModelIdForRun);
    const upscaleDetails = usingFal && isUpscaleModel
      ? [
        `${falScaleFactorForRun}x`,
        ...(isSeedvrUpscaleModel ? [`noise ${falNoiseScaleForRun.toFixed(1)}`] : []),
        ...(isCrystalUpscaleModel ? [`creativity ${falCreativityForRun.toFixed(1)}`] : []),
      ].join(', ')
      : '';
    const jobPromptDescription = usingFal && isUpscaleModel
      ? `${jobModelLabel} (${upscaleDetails})`
      : trimmedPrompt;
    const selectedImageRatio = generationOverride ? falOptionsOverride.aspectRatioSelection : falAspectRatioSelectionForRun;
    const jimengImageRatio = SEEDREAM_55_JIMENG_CANVAS_ASPECT_RATIOS.find(ratio => ratio === selectedImageRatio);
    const imageFalOptionsForRun: GenerationFalOptions = seedream55SettingsForRun
      ? { ...serializeSeedream55GenerationOptions(seedream55SettingsForRun), ...(usingJimengCanvasImage && jimengImageRatio ? { aspectRatioSelection: jimengImageRatio } : {}) }
      : {
        ...(falAspectRatioSelectionForRun ? { aspectRatioSelection: falAspectRatioSelectionForRun } : {}),
        ...(falImageSizeSelectionForRun ? { imageSizeSelection: falImageSizeSelectionForRun } : {}),
        ...(falResolutionSelectionForRun ? { resolutionSelection: falResolutionSelectionForRun } : {}),
        ...(flux3ImageSettingsForRun ? serializeFlux3ImageGenerationOptions(flux3ImageSettingsForRun) : {}),
        ...(nanoBananaSettingsForRun ? serializeNanoBananaGenerationOptions(nanoBananaSettingsForRun) : {}),
        ...(gptImage26SettingsForRun ? serializeGptImage26GenerationOptions(gptImage26SettingsForRun) : {}),
        ...(gptImage25SettingsForRun ? serializeGptImage25GenerationOptions(gptImage25SettingsForRun) : {}),
        ...tokenHubOperation?.savedOptions,
        ...(krea3SettingsForRun ? serializeKrea3GenerationOptions(krea3SettingsForRun) : {}),
        ...(grokImageSettingsForRun ? serializeGrokImageGenerationOptions(grokImageSettingsForRun) : {}),
        ...(recraftSettingsForRun ? serializeRecraftGenerationOptions(recraftSettingsForRun) : {}),
        ...(ideogram46SettingsForRun ? serializeIdeogram46GenerationOptions(ideogram46SettingsForRun) : {}),
        ...(generationKind === 'upscale' ? { scaleFactor: falScaleFactorForRun } : {}),
        ...(isSeedvrUpscaleModel ? { noiseScale: falNoiseScaleForRun } : {}),
        ...(isCrystalUpscaleModel ? { creativity: falCreativityForRun } : {}),
        ...(normalizedFalNumImages ? { numImages: normalizedFalNumImages } : {}),
      };
    const imageRetryReferenceIds = usingJimengCanvasImage && !resumeJimengImageJobId
      ? referenceCanvasImages.map(image => image.id) : referenceImageIdsForRun;
    const imageRetryInputs = {
      kind: generationKind,
      prompt: trimmedPrompt,
      provider: generationProviderForRun,
      modelId: falModelIdForRun,
      modelLabel: generationModelLabel,
      modelMode: falModelModeForRun,
      ...(primaryImageIdForRun ? { primaryImageId: primaryImageIdForRun } : {}),
      ...(imageRetryReferenceIds.length ? { referenceImageIds: imageRetryReferenceIds } : {}),
      ...(videoLastFrameImageIdForRun ? { videoLastFrameImageId: videoLastFrameImageIdForRun } : {}),
      ...(primaryImageIdForRun ? { originalSourceImageId: primaryImageIdForRun } : {}),
      ...(fluxImagePlacementAnchor ? { fluxImageRetryPlacement: { anchor: fluxImagePlacementAnchor, documentVersion: originatingDocumentVersion } } : {}),
      ...(generationKind === 'image_edit' && isReplayableImageEditTool(editToolForRun) ? {
        editAppMode: editAppModeForRun,
        editTool: editToolForRun,
        editPaths: clonePathsForRetry(editPathsForRun),
        editPathSpace: 'picture' as const,
      } : {}),
      falOptions: imageFalOptionsForRun,
    } satisfies GenerationInputs;
    const canvasRequestId = usingJimengCanvasImage ? options.jimengCanvasAttemptId ?? crypto.randomUUID() : undefined;
    const canvasImageJob = usingJimengCanvasImage ? (resumeJimengImageJobId
      ? { providerJobId: resumeJimengImageJobId }
      : { jimengCanvasAttemptId: canvasRequestId }) : undefined;
    const imageJob = tracksImageJob ? startImageJob(imageRetryInputs, jobPromptDescription, canvasImageJob) : undefined;
    const isCurrentImageRun = usingJimengCanvasImage ? isOriginatingDocumentOpen : usingVolcengineImage ? acceptsImageResult : () => true;
    const falJobId = imageJob?.id;
    const imageUploadCacheScope = getFalUploadCache().getScopeGeneration();
    const handleFalPhaseUpdate = imageJob?.onPhaseUpdate;
    const handleImageQueueUpdate = imageJob?.onQueueUpdate;
    if (!imageJob && usesGlobalLoadingLock) setIsLoading(true);

    setError(null);

    if (rawFalImageSizeSelection === 'placeholder' && !falOptionsOverride.imageSizeSelection) {
      setFalImageSizeSelection('default');
    }
    if (rawFalAspectRatioSelection === 'placeholder' && !falOptionsOverride.aspectRatioSelection) {
      setFalAspectRatioSelection(isGrokImagineModel ? '1:1' : 'default'); // Grok uses 1:1 default.
    }

    let referenceIdsUsed: string[] = [];
    let jimengCanvasImageIds: string[] = [];

    try {
      let generationResult: FalImageGenerationResult;

      const editSource = isTextToImage || resumeJimengImageJobId ? null : activePrimary;
      if (editSource) {
        registerImageElementSourceFile(editSource.element, editSource.file);
      }
      const editParams = editSource ? {
        prompt: trimmedPrompt,
        image: editSource.element,
        tool: editToolForRun,
        paths: editPathsForRun,
        imageDimensions: {
          width: editSource.naturalWidth || editSource.width,
          height: editSource.naturalHeight || editSource.height,
        },
      } : undefined;

      let editReferenceImages: HTMLImageElement[] | undefined;
      if (referenceCanvasImages.length > 0 && !usingJimengCanvasImage) {
        editReferenceImages = await awaitActive(() => Promise.all(referenceCanvasImages.map(async img => {
          if ((img.rotation ?? 0) === 0) {
            registerImageElementSourceFile(img.element, img.file);
            return img.element;
          }
          const rasterized = await awaitActive(() => rasterizeImages([img]));
          return rasterized.element;
        })));
      }
      referenceIdsUsed = resumeJimengImageJobId ? referenceImageIdsForRun : referenceCanvasImages.map(img => img.id);

      if (tokenHubOperation) {
        if (!falJobId) {
          throw new Error('Unable to create TokenHub job identifier.');
        }
        const transport = { abortSignal: workspaceSignal, onPhaseUpdate: handleFalPhaseUpdate };
        if (tokenHubOperation.kind === 'text_to_image') {
          generationResult = await awaitActive(() => tokenHubOperation.execute(trimmedPrompt, transport));
        } else {
          if (!editParams) throw new Error('Please select an image to edit.');
          generationResult = await awaitActive(() => tokenHubOperation.execute({
            ...editParams,
            referenceImages: editReferenceImages,
          }, transport));
        }
      } else if (canvasRequestId && seedream55SettingsForRun) {
        if (!imageJob || !requestJimengCanvasApproval) throw new Error('Open Jimeng Canvas Setup to enable quote approval.');
        const files: File[] = [];
        if (isImageCanvasMedia(editSource)) {
          files.push(await awaitActive(() => buildStillImageFile(editSource, 'seedream-source')));
          if (editParams?.tool === Tool.ANNOTATE) {
            const annotation = buildAnnotationCanvas(editParams.image, editParams.paths, editParams.imageDimensions);
            files.push(new File([await awaitActive(() => canvasToBlob(annotation))], 'seedream-annotations.png', { type: 'image/png' }));
          }
          for (const [index, reference] of referenceCanvasImages.entries()) {
            files.push(await awaitActive(() => buildStillImageFile(reference, `seedream-reference-${index + 1}`)));
          }
        }
        const response = await awaitActive(() => runJimengCanvasGeneration({
          ...(resumeJimengImageJobId ? { resumeJobId: resumeJimengImageJobId } : {
            spec: {
              requestId: canvasRequestId, mediaType: 'image', mode: isTextToImage ? 't2i' : 'i2i',
              model: SEEDREAM_55_JIMENG_CANVAS_PROVIDER_MODEL, prompt: trimmedPrompt, ratio: jimengImageRatio,
              resolution: seedream55SettingsForRun.imageSizeSelection === 'auto_1.5K' ? '1.5K' : '2K', count: seedream55SettingsForRun.numImages,
            },
            files,
          }),
          signal: workspaceSignal,
          requestApproval: approveJimengCanvas,
          onUpdate: update => {
            imageJob.update(job => applyJimengCanvasProgress(job, update));
            rememberJimengCanvasJob(update, imageRetryInputs, canvasJobDocumentName);
          },
        }));
        jimengCanvasImageIds = response.results.map(asset => asset.id);
        const imageDataUrls = await awaitActive(() => Promise.all(response.results.map(asset => readJimengCanvasImage(asset.blob, workspaceSignal))));
        generationResult = { imageBase64: '', imagesBase64: [], imageDataUrls, text: '', requestId: response.id };
      } else if (usingVolcengineImage && seedream55SettingsForRun) {
        const settings = seedream55SettingsForRun;
        generationResult = await awaitActive(() => generateVolcengineSeedream55Image(editParams
          ? { operation: 'image_edit', edit: { ...editParams, referenceImages: editReferenceImages } }
          : { operation: 'text_to_image', prompt: trimmedPrompt }, settings, {
          abortSignal: workspaceSignal, onPhaseUpdate: handleFalPhaseUpdate,
        }));
      } else if (usingFal) {
        if (!falJobId) {
          throw new Error('Unable to create Fal job identifier.');
        }

        if (!editParams) {
          const fluxTextSettings = flux3ImageSettingsForRun?.kind === 'text_to_image' ? flux3ImageSettingsForRun : undefined;
          const textToImageModelId = fluxTextSettings?.endpoint ?? krea3SettingsForRun?.endpoint ?? nanoBananaSettingsForRun?.endpoint ?? gptImage25SettingsForRun?.endpoint ?? gptImage26SettingsForRun?.endpoint ?? (seedream55SettingsForRun && SEEDREAM_55_ENDPOINTS.text_to_image) ?? grokImageSettingsForRun?.endpoint ?? recraftSettingsForRun?.endpoint ?? (ideogram46SettingsForRun?.kind === 'text_to_image'
            ? ideogram46SettingsForRun.endpoint
            : isGrokImagineModel
              ? GROK_IMAGINE_IMAGE_MODEL_ID
              : isRecraftV4ProModelForRun
                ? RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID
                : NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID);

          generationResult = await awaitActive(() => generateFalImage(trimmedPrompt, {
            modelLabel: generationModelLabel,
            jobId: falJobId,
            onPhaseUpdate: handleFalPhaseUpdate,
            onQueueUpdate: handleImageQueueUpdate,
            modelId: textToImageModelId,
            aspectRatio: isNanoBananaModel ? falAspectRatioSelectionForRun : 'default',
            ...(isNanoBananaModel ? { resolution: falResolutionSelectionForRun } : {}),
            ...(nanoBananaSettingsForRun?.kind === 'text_to_image' ? { nanoBananaRunSettings: nanoBananaSettingsForRun } : {}),
            ...(gptImage26SettingsForRun?.kind === 'text_to_image' ? { gptImage26RunSettings: gptImage26SettingsForRun } : {}),
            ...(seedream55SettingsForRun?.kind === 'text_to_image' ? { seedream55RunSettings: seedream55SettingsForRun } : {}),
            ...(gptImage25SettingsForRun?.kind === 'text_to_image' ? { gptImage25RunSettings: gptImage25SettingsForRun } : {}),
            ...(krea3SettingsForRun?.kind === 'text_to_image' ? { krea3RunSettings: krea3SettingsForRun } : {}),
            ...(grokImageSettingsForRun?.kind === 'text_to_image' ? { grokImageRunSettings: grokImageSettingsForRun } : {}),
            ...(recraftSettingsForRun ? { recraftRunSettings: recraftSettingsForRun } : {}),
            ...(ideogram46SettingsForRun?.kind === 'text_to_image' ? { ideogram46RunSettings: ideogram46SettingsForRun } : {}),
            ...(fluxTextSettings ? { flux3ImageRunSettings: fluxTextSettings } : {}),
            ...(!resolvedImageSettings ? { numImages: normalizedFalNumImages } : {}),
          }));
        } else if (isUpscaleModel) {
          generationResult = isSeedvrUpscaleModel
            ? await awaitActive(() => upscaleFalSeedvrImage(
              editParams.image,
              falScaleFactorForRun,
              falNoiseScaleForRun,
              { modelLabel: generationModelLabel, jobId: falJobId, onPhaseUpdate: handleFalPhaseUpdate, onQueueUpdate: handleImageQueueUpdate },
            ))
            : await awaitActive(() => upscaleFalCrystalImage(
              editParams.image,
              falScaleFactorForRun,
              falCreativityForRun,
              { modelLabel: generationModelLabel, jobId: falJobId, onPhaseUpdate: handleFalPhaseUpdate, onQueueUpdate: handleImageQueueUpdate },
            ));
        } else {
          generationResult = await awaitActive(() => generateFalImageEdit({
            ...editParams,
            referenceImages: editReferenceImages,
          }, {
            modelLabel: generationModelLabel,
            jobId: falJobId,
            onPhaseUpdate: handleFalPhaseUpdate,
            modelId: falModelIdForRun,
            ...(falAspectRatioSelectionForRun ? { aspectRatio: falAspectRatioSelectionForRun } : {}),
            ...(!resolvedImageSettings && falImageSizeSelectionForRun ? { imageSize: falImageSizeSelectionForRun } : {}),
            ...(falResolutionSelectionForRun ? { resolution: falResolutionSelectionForRun } : {}),
            ...(nanoBananaSettingsForRun?.kind === 'image_edit' ? { nanoBananaRunSettings: nanoBananaSettingsForRun } : {}),
            ...(gptImage26SettingsForRun?.kind === 'image_edit' ? { gptImage26RunSettings: gptImage26SettingsForRun } : {}),
            ...(seedream55SettingsForRun?.kind === 'image_edit' ? { seedream55RunSettings: seedream55SettingsForRun } : {}),
            ...(gptImage25SettingsForRun?.kind === 'image_edit' ? { gptImage25RunSettings: gptImage25SettingsForRun } : {}),
            ...(krea3SettingsForRun?.kind === 'image_edit' ? { krea3RunSettings: krea3SettingsForRun } : {}),
            ...(grokImageSettingsForRun?.kind === 'image_edit' ? { grokImageRunSettings: grokImageSettingsForRun } : {}),
            ...(ideogram46SettingsForRun?.kind === 'image_edit' ? { ideogram46RunSettings: ideogram46SettingsForRun } : {}),
            ...(flux3ImageSettingsForRun?.kind === 'image_edit' ? { flux3ImageRunSettings: flux3ImageSettingsForRun } : {}),
            ...(!resolvedImageSettings ? { numImages: normalizedFalNumImages } : {}),
            onQueueUpdate: handleImageQueueUpdate,
          }));
        }
      } else if (generationProviderForRun === 'google') {
        generationResult = editParams
          ? await awaitActive(() => generateGoogleImageEdit({
            ...editParams,
            mimeType: editSource?.file.type,
          }))
          : await awaitActive(() => generateGoogleImage(trimmedPrompt, { aspectRatio: googleAspectRatio }));
      } else {
        throw new Error('Unable to resolve the image generation provider.');
      }

      if (!generationResult) {
        throw new Error('No generation result received.');
      }

      const generatedImages = generationResult.imagesBase64?.length ? generationResult.imagesBase64 : [generationResult.imageBase64];
      const generatedImageSources = generationResult.imageDataUrls?.length
        ? generationResult.imageDataUrls
        : generatedImages.map(base64 => `${PNG_DATA_URL_PREFIX}${base64}`);
      const preservesTokenHubJpeg = tokenHubOperation !== undefined && isTokenHubNanoBananaModel(falModelIdForRun);
      const requestedTokenHubCount = preservesTokenHubJpeg ? tokenHubOperation.numImages : 0;
      const missingTokenHubImages = Math.max(0, requestedTokenHubCount - generatedImageSources.length);

      if (!isCurrentImageRun()) return;

      const outputImageFormatPolicy = grokImageSettingsForRun || gptImage26SettingsForRun || seedream55SettingsForRun || preservesTokenHubJpeg ? 'preserve-original' : 'png';
      const prepareGeneratedImages = async () => {
        const newImages: CanvasImage[] = [];
        for (const [index, dataUrl] of generatedImageSources.entries()) {
          const { image: img, file } = await awaitActive(() => prepareGeneratedImage(dataUrl, outputImageFormatPolicy));
          const generatedImageUrl = generationProviderForRun === 'fal'
            ? generationResult.imagesMetadata?.[index]?.url
            : undefined;
          const preservedRemoteBytes = outputImageFormatPolicy === 'preserve-original'
            || /^data:image\/png(?:;[^,]*)?;base64,/i.test(dataUrl);
          if (generatedImageUrl && preservedRemoteBytes && isFalDirectUploadImageMimeType(file.type)) {
            const remoteSize = generationResult.imagesMetadata?.[index]?.fileSize;
            seedFalUploadedUrl(file, generatedImageUrl, {
              element: img,
              size: typeof remoteSize === 'number' && remoteSize > 0 ? remoteSize : file.size,
              representation: 'original',
              expectedScopeGeneration: imageUploadCacheScope,
            });
          }

          const { naturalWidth, naturalHeight } = getNaturalSize(img);
          const displayWidth = naturalWidth || 512;
          const displayHeight = naturalHeight || 512;
          const newCanvasImage: CanvasImage = {
            id: jimengCanvasImageIds[index] ?? crypto.randomUUID(),
            element: img,
            mediaType: 'image',
            x: 0,
            y: 0,
            width: displayWidth,
            height: displayHeight,
            rotation: 0,
            naturalWidth,
            naturalHeight,
            file: file,
            isPlaying: false,
            hasAudio: false,
            metadata: {
              source: 'generated',
              prompt: trimmedPrompt,
              modelLabel: generationModelLabel,
              ...(isUpscaleModel ? { upscaleFactor: falScaleFactorForRun } : {}),
              ...(isSeedvrUpscaleModel ? { noiseScale: falNoiseScaleForRun } : {}),
              ...(isCrystalUpscaleModel ? { creativity: falCreativityForRun } : {}),
              generation: {
                kind: generationKind,
                prompt: trimmedPrompt,
                provider: generationProviderForRun,
                modelId: falModelIdForRun,
                modelLabel: generationModelLabel,
                modelMode: falModelModeForRun,
                primaryImageId: primaryImageIdForRun ?? undefined,
                referenceImageIds: referenceIdsUsed.length > 0 ? referenceIdsUsed : undefined,
                ...(generationKind === 'image_edit' && isReplayableImageEditTool(editToolForRun) ? {
                  editAppMode: editAppModeForRun,
                  editTool: editToolForRun,
                  editPaths: clonePathsForRetry(editPathsForRun),
                  editPathSpace: 'picture' as const,
                } : {}),
                ...(videoLastFrameImageIdForRun ? { videoLastFrameImageId: videoLastFrameImageIdForRun } : {}),
                ...(primaryImageIdForRun ? { originalSourceImageId: primaryImageIdForRun } : {}),
                falOptions: {
                  ...imageFalOptionsForRun,
                  // Saved metadata keeps video-model options too so legacy snapshot restores retain them.
                  ...(generationKind === 'video' ? { videoDuration: videoDurationForRun } : {}),
                  ...(isKlingVideoModel ? { klingVariant: klingVariantForRun } : {}),
                  ...(hasVideoNegativePrompt ? { negativePrompt: normalizedVideoNegativePrompt } : {}),
                  ...(isWanVisionEnhancerVideoModel ? {
                    wanTargetResolution: wanTargetResolutionForRun,
                    wanCreativity: wanCreativityForRun,
                  } : {}),
                  ...(isWanAnimateVideoModel ? {
                    wanAnimateVariant: wanAnimateVariantForRun,
                    wanAnimateSteps: wanAnimateStepsForRun,
                    wanAnimateResolution: wanAnimateResolutionForRun,
                    wanAnimateShift: wanAnimateShiftForRun,
                    wanAnimateQuality: wanAnimateQualityForRun,
                    wanAnimateUseTurbo: wanAnimateUseTurboForRun,
                  } : {}),
                },
              },
            },
          };

          newImages.push(newCanvasImage);
        }
        return newImages;
      };

      const preparedImages = await awaitActive(prepareGeneratedImages);
      if (!commitImagePlacement({
        images: preparedImages, isCurrent: isCurrentImageRun,
        placeOn: canvasImages => placeImagesAfterCanvasTail(
          canvasImages,
          usingJimengCanvasImage
            ? preparedImages.filter(image => !canvasImages.some(existing => existing.id === image.id))
            : preparedImages,
          isOriginatingDocumentOpen() ? fluxImagePlacementAnchor : undefined,
        ),
        context: { source: generationProviderForRun, modelLabel: generationModelLabel, jobId: falJobId, requestId: generationResult.requestId },
      })) return;
      if (imageJob && missingTokenHubImages > 0) {
        const message = `Generated ${generatedImageSources.length} of ${requestedTokenHubCount} images. Retry to generate the remaining images.`;
        imageJob.update(job => ({
          ...job,
          status: 'FAILED',
          phase: 'failed',
          phaseMessage: 'Some images could not be generated',
          error: message,
          requestId: generationResult.requestId || job.requestId,
          retryInputs: { ...imageRetryInputs, falOptions: { ...imageFalOptionsForRun, numImages: missingTokenHubImages } },
          updatedAt: Date.now(),
        }));
        setError(message);
      } else {
        imageJob?.complete(generationResult.requestId, 'Image ready', generationResult.text);
      }
      // Let autosave know a generation completed successfully.
      onGenerationComplete?.();
    } catch (err) {
      if (err instanceof JimengCanvasCancelled && imageJob) setFalJobs(prev => prev.filter(job => job.id !== imageJob.id));
      else reportImageFailure(err, usingFal, imageJob, isCurrentImageRun);
    } finally {
      removeStaleImageJob(imageJob, isCurrentImageRun);
      if (usesGlobalLoadingLock) {
        setIsLoading(false);
      }
    }
  }, [
    workspaceSignal,
    t,
    resolveJimengCanvasVideoModel,
    requestJimengCanvasApproval,
    jimengCanvasDocumentName,
    getCanvasDocument,
    appMode,
    tool,
    prompt,
    promptPrefix,
    apiProvider,
    happyWanAction,
    falModelMode,
    falImageModelId,
    falVideoModelId,
    falImageSizeSelection,
    falAspectRatioSelection,
    falResolutionSelection,
    flux3ImageAspectRatio,
    flux3ImageResolution,
    fluxImageBoundingBoxes,
    falNumImages,
    falScaleFactor,
    falNoiseScale,
    falCreativity,
    falVideoDuration,
    klingVariant,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
    klingV3MultiPrompt,
    klingV3Shot1Duration,
    klingV3Shot2Duration,
    happyWan,
    klingV4Variant,
    klingV4Resolution,
    klingV4AspectRatio,
    klingV4Duration,
    klingV45Resolution,
    klingV45AspectRatio,
    klingV45Duration,
    museVideo2Variant,
    museVideo2Resolution,
    museVideo2AspectRatio,
    museVideo2Duration,
    klingO3Variant,
    klingO3Duration,
    klingO3GenerateAudio,
    klingO3KeepAudio,
    klingV3ControlKeepSound,
    klingV3ControlOrientation,
    videoNegativePrompt,
    wanTargetResolution,
    wanCreativity,
    lipsyncSyncMode,
    heygenEnableCaption,
    heygenEnableDynamicDuration,
    heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement,
    veo31Variant,
    veo31Duration,
    veo31Resolution,
    veo31AspectRatio,
    veo31GenerateAudio,
    wan27VideoResolution,
    wan27VideoDuration,
    wan27VideoAspectRatio,
    wan27VideoPromptExpansion,
    wan27VideoVariant,
    wan27VideoAudioSetting,
    isWan27VideoModel,
    miniMaxH3Variant,
    miniMaxH3AspectRatio,
    miniMaxH3Duration,
    isMiniMaxH3VideoModel,
    flux3Variant,
    flux3AspectRatio,
    flux3Resolution,
    flux3Duration,
    flux3GenerateAudio,
    flux3KeyframeTimings,
    seedance15AspectRatio,
    seedance15Resolution,
    seedance15Duration,
    seedance15CameraFixed,
    seedance15Audio,
    seedance2Variant,
    seedance2JimengModelVersion,
    seedance2VolcengineModel,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat,
    seedanceArkSettings,
    tokenHubSeedanceEnabled,
    seedance25Variant,
    seedance25AspectRatio,
    seedance25Resolution,
    seedance25Duration,
    seedance25GenerateAudio,
    seedance25Draft,
    isSeedance15VideoModel,
    recraftImageSize,
    recraftBackgroundColor,
    recraftColors,
    nanoBananaWebSearch,
    nanoBananaThinkingLevel,
    nanoBanana3,
    seedream55Background, seedream55OutputFormat,
    gptImage26Quality, gptImage26Background, gptImage26ReasoningEffort, gptImage26OutputFormat, gptImage26FrameDurationMs, gptImage26FrameCount,
    gptImage25Quality,
    ideogram46Quality,
    ideogram46EditPrecision,
    ideogram46Background,
    ideogram46PromptExpansion,
    ideogram46AnnotationMode,
    ideogram46ContextWindow,
    ideogram46ContextWindowBox,
    gptImage25Background,
    gptImage25Variant,
    tokenHubGptImage25Quality,
    tokenHubGptImage25Background,
    tokenHubGptImage25Variant,
    tokenHubNanoBananaWebSearch,
    tokenHubNanoBananaThinkingLevel,
    krea3Variant, krea3ReasoningLevel,
    grokImageAspectRatio, grokImageResolution, grokImageQuality, grokImageOutputFormat,
    grokImagePassthrough, grokImageEnableSafetyChecker,
    images,
    paths,
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    seedanceReferenceOrderIds,
    elementImageIds,
    videoLastFrameImageId,
    selectedImageIds,
    primaryImageId,
    activePrimaryImage,
    sourceVideoId,
    sourceAudioId,
    reportError,
    confirmRepeatedSeedanceRequest,
    setIsLoading,
    setFalJobs,
    setState,
    setToastMessage,
    onGenerationComplete,
    onGenerationPlaced,
    setFalImageSizeSelection,
    setFalAspectRatioSelection,
  ]);

  return {
    handleGenerate,
  };
};
