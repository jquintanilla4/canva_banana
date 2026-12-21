import type { HappyWanSettings } from '../happyWanConfig';
import type { Seedream55RunSettings } from '../seedream55RunSettings';
import type { Seedream55Background, Seedream55OutputFormat } from '../seedream55Config';
import type { Flux3ImageRunSettings } from '../flux3ImageRunSettings';
import type { GptImage26RunSettings } from '../gptImage26RunSettings';
import type { GptImage26Quality, GptImage26Background, GptImage26ReasoningEffort, GptImage26OutputFormat } from '../gptImage26Config';
import type { Krea3RunSettings } from '../krea3RunSettings';
import type { Krea3Variant, Krea3ReasoningLevel } from '../krea3Config';
import type {
  CanvasRect,
  GenerationFalOptions,
  NanoBananaThinkingLevel,
  FalJobPhase,
  Tool,
  Path,
  ImageDimensions,
  GptImage25Variant,
  GptImage25Background,
  GptImage25Quality,
  Ideogram46Quality,
  Ideogram46EditPrecision,
  Ideogram46Background,
  Ideogram46AnnotationMode,
  Ideogram46ContextWindow,
  Ideogram46ContextWindowBox,
  FalImageSizeOption,
  FalAspectRatioOption,
  FalResolutionOption,
  FalVideoDuration,
  Flux3ImageAspectRatio,
  Flux3ImageResolution,
  FluxImageBoundingBox,
  Flux3AspectRatio,
  Flux3Duration,
  Flux3Resolution,
  Flux3Variant,
  KlingV4Variant,
  KlingV4Resolution,
  KlingV4AspectRatio,
  KlingV4Duration,
  KlingV45Resolution,
  KlingV45AspectRatio,
  KlingV45Duration,
  MuseVideo2Variant,
  MuseVideo2Resolution,
  MuseVideo2AspectRatio,
  MuseVideo2Duration,
  Seedance25Resolution,
} from '../../types'; // Shared app types.
import type {
  GrokImagineVideoAspectRatioSelectionValue,
  GrokImagineVideoDurationSelectionValue,
  GrokImagineVideoResolutionSelectionValue,
  KlingO3DurationSelectionValue,
  KlingV3CfgScaleSelectionValue,
  KlingV3DurationSelectionValue,
  KlingV3ShotDurationSelectionValue,
  LipsyncSyncMode,
  MiniMaxH3AspectRatioSelectionValue,
  MiniMaxH3DurationSelectionValue,
  MiniMaxH3Variant,
  RecraftRgbColor,
  RecraftV4ProImageSizeSelectionValue,
  Wan27VideoAudioSettingSelectionValue,
  Wan27VideoAspectRatioSelectionValue,
  Wan27VideoDurationSelectionValue,
  Wan27VideoResolutionSelectionValue,
  Wan27VideoVariant,
} from '../modelConfig'; // Model-specific option types.
import type { Ideogram46EditRunSettings, Ideogram46TextRunSettings } from '../ideogram46RunSettings';
import type { NanoBananaRunSettings } from '../nanoBananaRunSettings';
import type { GptImage25RunSettings } from '../gptImage25RunSettings';
import type { RecraftRunSettings } from '../recraftRunSettings';
import type { GrokImageRunSettings } from '../grokImageRunSettings';

export type FalQueueStatus = 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'CANCELED'; // Fal queue status enum.
export type FalQueueLogs = Array<{ message?: string }> | Record<string, unknown> | string | undefined; // Fal log payload shapes.

export type FalVideoResult = { videoUrl: string; requestId?: string; draftId?: string; draftExpiresAt?: number };

export interface FalQueueUpdate {
  requestId?: string; // Server-generated request id.
  status: FalQueueStatus; // Queue status string.
  position?: number; // Queue position when available.
  eta?: number; // Estimated seconds until completion.
  logs?: FalQueueLogs; // Raw log payloads from Fal.
  [key: string]: unknown; // Allow extra provider fields.
} // Normalized Fal queue update event.

export interface FalPhaseUpdate {
  phase: FalJobPhase; // Current phase in the Fal flow.
  message?: string; // Short detail suitable for queue rows.
  progress?: number;
  requestId?: string; // Fal request id when available.
  durationMs?: number; // Completed phase duration in milliseconds.
}

export interface FalPhaseOptions {
  modelLabel?: string;
  abortSignal?: AbortSignal; // Retain the originating workspace during asynchronous uploads and polling.
  jobId?: string; // UI queue job id for debug correlation.
  onPhaseUpdate?: (update: FalPhaseUpdate) => void; // Hook for phase changes.
}

export interface FalGeneratedImageMetadata {
  url: string; // Provider image URL or data URI.
  contentType?: string; // Returned MIME type when available.
  fileName?: string; // Provider file name when available.
  fileSize?: number; // File size in bytes when available.
  width?: number; // Natural output width in pixels.
  height?: number; // Natural output height in pixels.
} // Provider image metadata.

export interface FalImageGenerationResult {
  imageBase64: string; // Primary image payload.
  imagesBase64: string[]; // All image payloads.
  imageDataUrls?: string[]; // Inline image URLs preserving MIME type.
  imagesMetadata?: FalGeneratedImageMetadata[]; // Provider dimensions and file details.
  text: string; // Optional provider description or revised prompt.
  requestId?: string; // Fal request id when available.
} // Shared Fal image result.

export interface GenerateImageEditParams {
  prompt: string;
  image: HTMLImageElement;
  tool: Tool;
  paths: Path[];
  imageDimensions: ImageDimensions;
  referenceImages?: HTMLImageElement[];
} // Inputs for image edit workflows.

export interface GenerateImageEditOptions extends FalPhaseOptions, Pick<GenerationFalOptions,
  'grokImageAspectRatio' | 'grokImageResolution' | 'grokImageQuality' | 'grokImageOutputFormat' | 'grokImagePassthrough' | 'grokImageEnableSafetyChecker'> {
  onQueueUpdate?: (update: FalQueueUpdate) => void; // Hook for queue updates.
  onPhaseUpdate?: (update: FalPhaseUpdate) => void; // Hook for phase updates.
  jobId?: string; // UI queue job id for debug correlation.
  modelId?: string;
  imageSize?: FalImageSizeOption;
  aspectRatio?: FalAspectRatioOption;
  numImages?: number;
  resolution?: FalResolutionOption;
  flux3ImageAspectRatio?: Flux3ImageAspectRatio;
  flux3ImageResolution?: Flux3ImageResolution;
  fluxImageBoundingBoxes?: readonly FluxImageBoundingBox[];
  flux2MaxImageSize?: string; // Legacy callers retain their aspect ratio when migrated.
  nanoBananaRunSettings?: NanoBananaRunSettings<'image_edit'>;
  nanoBananaWebSearch?: boolean;
  nanoBananaThinkingLevel?: NanoBananaThinkingLevel;
  gptImage26Quality?: GptImage26Quality;
  gptImage26Background?: GptImage26Background;
  gptImage26ReasoningEffort?: GptImage26ReasoningEffort;
  gptImage26OutputFormat?: GptImage26OutputFormat;
  gptImage26FrameCount?: number;
  gptImage26FrameDurationMs?: number;
  gptImage25Quality?: GptImage25Quality;
  gptImage25Background?: GptImage25Background;
  gptImage25Variant?: GptImage25Variant;
  seedream55RunSettings?: Seedream55RunSettings<'image_edit'>;
  seedream55Background?: Seedream55Background;
  seedream55OutputFormat?: Seedream55OutputFormat;
  gptImage26RunSettings?: GptImage26RunSettings<'image_edit'>;
  gptImage25RunSettings?: GptImage25RunSettings<'image_edit'>;
  krea3Variant?: Krea3Variant;
  krea3ReasoningLevel?: Krea3ReasoningLevel;
  krea3RunSettings?: Krea3RunSettings<'image_edit'>;
  grokImageRunSettings?: GrokImageRunSettings<'image_edit'>;
  flux3ImageRunSettings?: Flux3ImageRunSettings<'image_edit'>;
  seed?: number;
  ideogram46Quality?: Ideogram46Quality;
  ideogram46EditPrecision?: Ideogram46EditPrecision;
  ideogram46Background?: Ideogram46Background;
  ideogram46PromptExpansion?: boolean;
  ideogram46AnnotationMode?: Ideogram46AnnotationMode;
  ideogram46ContextWindow?: Ideogram46ContextWindow;
  ideogram46ContextWindowBox?: Ideogram46ContextWindowBox;
  ideogram46RunSettings?: Ideogram46EditRunSettings;
} // Optional controls for image edits.

export interface GenerateImageOptions extends FalPhaseOptions, Pick<GenerationFalOptions,
  'grokImageAspectRatio' | 'grokImageResolution' | 'grokImageQuality' | 'grokImageOutputFormat' | 'grokImagePassthrough' | 'grokImageEnableSafetyChecker'> {
  onQueueUpdate?: (update: FalQueueUpdate) => void;
  onPhaseUpdate?: (update: FalPhaseUpdate) => void; // Hook for phase updates.
  jobId?: string; // UI queue job id for debug correlation.
  modelId?: string;
  aspectRatio?: FalAspectRatioOption;
  numImages?: number;
  imageSize?: FalImageSizeOption;
  seed?: number;
  resolution?: FalResolutionOption;
  referenceImages?: HTMLImageElement[];
  nanoBananaRunSettings?: NanoBananaRunSettings<'text_to_image'>;
  nanoBananaWebSearch?: boolean;
  nanoBananaThinkingLevel?: NanoBananaThinkingLevel;
  gptImage26Quality?: GptImage26Quality;
  gptImage26Background?: GptImage26Background;
  gptImage26ReasoningEffort?: GptImage26ReasoningEffort;
  gptImage26OutputFormat?: GptImage26OutputFormat;
  gptImage26FrameCount?: number;
  gptImage26FrameDurationMs?: number;
  gptImage25Quality?: GptImage25Quality;
  gptImage25Background?: GptImage25Background;
  gptImage25Variant?: GptImage25Variant;
  seedream55RunSettings?: Seedream55RunSettings<'text_to_image'>;
  seedream55Background?: Seedream55Background;
  seedream55OutputFormat?: Seedream55OutputFormat;
  gptImage26RunSettings?: GptImage26RunSettings<'text_to_image'>;
  gptImage25RunSettings?: GptImage25RunSettings<'text_to_image'>;
  krea3Variant?: Krea3Variant;
  krea3ReasoningLevel?: Krea3ReasoningLevel;
  krea3RunSettings?: Krea3RunSettings<'text_to_image'>;
  grokImageRunSettings?: GrokImageRunSettings<'text_to_image'>;
  flux3ImageRunSettings?: Flux3ImageRunSettings<'text_to_image'>;
  recraftRunSettings?: RecraftRunSettings;
  ideogram46Quality?: Ideogram46Quality;
  ideogram46EditPrecision?: Ideogram46EditPrecision;
  ideogram46Background?: Ideogram46Background;
  ideogram46PromptExpansion?: boolean;
  ideogram46AnnotationMode?: Ideogram46AnnotationMode;
  ideogram46ContextWindow?: Ideogram46ContextWindow;
  ideogram46ContextWindowBox?: Ideogram46ContextWindowBox;
  ideogram46RunSettings?: Ideogram46TextRunSettings;
  flux2MaxImageSize?: string;
  flux3ImageAspectRatio?: Flux3ImageAspectRatio;
  flux3ImageResolution?: Flux3ImageResolution;
  fluxImageBoundingBoxes?: readonly FluxImageBoundingBox[];
  recraftImageSize?: RecraftV4ProImageSizeSelectionValue;
  recraftBackgroundColor?: RecraftRgbColor;
  recraftColors?: RecraftRgbColor[];
} // Optional controls for text-to-image.

export interface UpscaleImageOptions extends FalPhaseOptions {
  onQueueUpdate?: (update: FalQueueUpdate) => void;
  onPhaseUpdate?: (update: FalPhaseUpdate) => void;
  jobId?: string;
} // Optional controls for upscaling.

export interface GenerateVideoOptions extends FalPhaseOptions {
  happyWan?: HappyWanSettings;
  onQueueUpdate?: (update: FalQueueUpdate) => void;
  onPhaseUpdate?: (update: FalPhaseUpdate) => void;
  jobId?: string;
  promptOptimizer?: boolean;
  modelId?: string;
  duration?: FalVideoDuration | KlingO3DurationSelectionValue;
  negativePrompt?: string;
  numInferenceSteps?: number;
  resolution?: '480p' | '580p' | '720p';
  seed?: number;
  shift?: number;
  videoQuality?: 'high' | 'maximum';
  useTurbo?: boolean;
  targetResolution?: '720p' | '1080p';
  creativity?: number;
  cfgScale?: number;
  tailImage?: HTMLImageElement;
  generateAudio?: boolean;
  referenceImages?: HTMLImageElement[];
  elementImages?: HTMLImageElement[];
  klingO3Variant?: string;
  klingO3Duration?: KlingO3DurationSelectionValue;
  klingO3GenerateAudio?: boolean;
  klingV3Duration?: KlingV3DurationSelectionValue;
  klingV3GenerateAudio?: boolean;
  klingV3CfgScale?: KlingV3CfgScaleSelectionValue;
  klingV3MultiPromptEnabled?: boolean;
  klingV3MultiPrompt?: string;
  klingV3Shot1Duration?: KlingV3ShotDurationSelectionValue;
  klingV3Shot2Duration?: KlingV3ShotDurationSelectionValue;
  klingV4Variant?: KlingV4Variant;
  klingV4Resolution?: KlingV4Resolution;
  klingV4AspectRatio?: KlingV4AspectRatio;
  klingV4Duration?: KlingV4Duration;
  klingV45Resolution?: KlingV45Resolution;
  klingV45AspectRatio?: KlingV45AspectRatio;
  klingV45Duration?: KlingV45Duration;
  museVideo2Variant?: MuseVideo2Variant;
  museVideo2Resolution?: MuseVideo2Resolution;
  museVideo2AspectRatio?: MuseVideo2AspectRatio;
  museVideo2Duration?: MuseVideo2Duration;
  sourceVideoUrl?: string;
  sourceAudioUrl?: string;
  keepAudio?: boolean;
  klingO3KeepAudio?: boolean;
  keepOriginalSound?: boolean;
  characterOrientation?: 'image' | 'video';
  aspectRatio?: FalAspectRatioOption;
  lipsyncSyncMode?: LipsyncSyncMode; // Sync v3 duration behavior.
  heygenEnableCaption?: boolean;
  heygenEnableDynamicDuration?: boolean;
  heygenDisableMusicTrack?: boolean;
  heygenEnableSpeechEnhancement?: boolean;
  heygenStartTime?: number;
  heygenEndTime?: number;
  grokImagineVideoDuration?: GrokImagineVideoDurationSelectionValue;
  grokImagineVideoResolution?: GrokImagineVideoResolutionSelectionValue;
  grokImagineVideoAspectRatio?: GrokImagineVideoAspectRatioSelectionValue;
  veo31Duration?: '4s' | '6s' | '8s' | '7s';
  veo31Resolution?: '720p' | '1080p' | '4k';
  veo31AspectRatio?: 'auto' | '16:9' | '9:16';
  veo31GenerateAudio?: boolean;
  wan27VideoResolution?: Wan27VideoResolutionSelectionValue;
  wan27VideoDuration?: Wan27VideoDurationSelectionValue;
  wan27VideoAspectRatio?: Wan27VideoAspectRatioSelectionValue;
  wan27VideoPromptExpansion?: boolean;
  wan27VideoVariant?: Wan27VideoVariant;
  wan27VideoAudioSetting?: Wan27VideoAudioSettingSelectionValue;
  miniMaxH3Variant?: MiniMaxH3Variant;
  miniMaxH3AspectRatio?: MiniMaxH3AspectRatioSelectionValue;
  miniMaxH3Duration?: MiniMaxH3DurationSelectionValue;
  flux3Variant?: Flux3Variant;
  flux3AspectRatio?: Flux3AspectRatio;
  flux3Resolution?: Flux3Resolution;
  flux3Duration?: Flux3Duration;
  flux3GenerateAudio?: boolean;
  flux3KeyframeTimestampsSeconds?: number[];
  seedance15AspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
  seedance15Resolution?: '480p' | '720p' | '1080p';
  seedance15Duration?: '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12';
  seedance15CameraFixed?: boolean;
  seedance15Audio?: boolean;
  seedance2Variant?: 'smart' | 'reference';
  seedance2AspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
  seedance2Resolution?: '480p' | '720p' | '1080p';
  seedance2Duration?: '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  seedance2GenerateAudio?: boolean;
  seedance25Variant?: 'smart' | 'reference';
  seedance25AspectRatio?: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
  seedance25Resolution?: Seedance25Resolution;
  seedance25Duration?: 'auto' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25' | '26' | '27' | '28' | '29' | '30';
  seedance25GenerateAudio?: boolean;
  seedance25Draft?: boolean;
  referenceVideos?: File[];
  referenceAudios?: File[];
} // Optional controls for the video generation models.

export interface RemoveBackgroundOptions extends FalPhaseOptions {
  onQueueUpdate?: (update: FalQueueUpdate) => void;
  onPhaseUpdate?: (update: FalPhaseUpdate) => void; // Hook for phase updates.
  jobId?: string; // UI queue job id for debug correlation.
} // Optional controls for background removal.

export interface FalLayerizeResult {
  requestId?: string;
  layers: Array<{ dataUrl: string; bounds: CanvasRect | null; name?: string }>;
}

export interface LayerizeSeedream55Options extends FalPhaseOptions {
  onQueueUpdate?: (update: FalQueueUpdate) => void;
}
