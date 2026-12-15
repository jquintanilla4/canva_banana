import type { HappyWanSettings } from './services/happyWanConfig';
import type { Seedream55Background, Seedream55OutputFormat } from './services/seedream55Config';
import type { GptImage26Quality, GptImage26Background, GptImage26ReasoningEffort, GptImage26OutputFormat } from './services/gptImage26Config';
import type { GrokImageAspectRatio, GrokImageResolution, GrokImageQuality, GrokImageOutputFormat } from './services/grokImageConfig';

export enum Tool {
  SELECTION = 'SELECTION',
  PAN = 'PAN',
  ANNOTATE = 'ANNOTATE',
  BRUSH = 'BRUSH',
  FREE_SELECTION = 'FREE_SELECTION',
  NOTE = 'NOTE',
  ERASE = 'ERASE',
  VIDEO_PROMPT_AREA = 'VIDEO_PROMPT_AREA',
  BOUNDING_BOXES = 'BOUNDING_BOXES',
}

export type AppMode = 'CANVAS' | 'ANNOTATE';

export interface Point {
  x: number;
  y: number;
}


export interface Path {
  points: Point[];
  color: string;
  size: number;
  tool: Tool;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export type CanvasImageSource = 'generated' | 'imported' | 'snapshot' | 'derived';
export type ApiProviderId = 'google' | 'fal';
export type GenerationProviderId = ApiProviderId | 'volcengine' | 'jimeng' | 'tokenhub' | 'qianwen';

export interface CanvasImageMetadata {
  source: CanvasImageSource;
  prompt?: string;
  modelLabel?: string;
  upscaleFactor?: number;
  noiseScale?: number;
  creativity?: number;
  generation?: GenerationInputs;
  volcengineLastFrameTaskId?: string;
  videoFrame?: { sourceVideoId: string; time: number };
  transcript?: CanvasTranscript;
}

export interface CanvasTranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface CanvasTranscript {
  text: string;
  language?: string;
  segments: CanvasTranscriptSegment[];
  modelId: string;
  createdAt: number;
}

export type CanvasMediaType = 'image' | 'video' | 'audio';

export type FalImageSizePreset =
  | 'square_hd'
  | 'square'
  | 'portrait_4_3'
  | 'portrait_16_9'
  | 'landscape_4_3'
  | 'landscape_16_9'
  | '1024x1024'
  | '1536x1024'
  | '1024x1536'
  | '1280x720'
  | '2048x2048'
  | '2048x1152'
  | '1152x2048'
  | '2560x1440'
  | '1440x2560'
  | '4096x4096'
  | '4096x2304'
  | '2304x4096'
  | '2688x1152'
  | '2016x864'
  | '1344x576'
  | 'auto'
  | 'auto_1K'
  | 'auto_1.5K'
  | 'auto_2K'
  | 'auto_3K'
  | 'auto_4K';

export type FalImageSizeOption = 'default' | FalImageSizePreset;

export type FalAspectRatioPreset =
  | '4:1' | '1:4' | '8:1' | '1:8'
  | '21:9'
  | '1:1'
  | '4:3'
  | '3:2'
  | '2:3'
  | '2:1' // Grok aspect ratio.
  | '2.35:1'
  | '20:9' // Grok aspect ratio.
  | '19.5:9' // Grok aspect ratio.
  | '5:4'
  | '4:5'
  | '3:4'
  | '16:9'
  | '9:16'
  | '9:19.5' // Grok aspect ratio.
  | '9:20' // Grok aspect ratio.
  | '1:2' // Grok aspect ratio.
  | '2560x1440'
  | '1440x2560';

export type FalAspectRatioOption = 'default' | FalAspectRatioPreset;

export type NanoBananaThinkingLevel = 'minimal' | 'medium' | 'high';
export type NanoBanana3Mode = 'create' | 'upsample' | 'segment' | 'layers' | 'perception' | 'svg';
export type NanoBanana3Resolution = '1K' | '2K' | '4K' | '8K';
export type NanoBanana3UpsampleResolution = '2K' | '4K' | '8K';
export type NanoBanana3AspectRatio =
  | 'auto'
  | '21:9'
  | '16:9'
  | '3:2'
  | '4:3'
  | '5:4'
  | '1:1'
  | '4:5'
  | '3:4'
  | '2:3'
  | '9:16'
  | '4:1'
  | '1:4'
  | '8:1'
  | '1:8';
export type NanoBanana3Background = 'auto' | 'transparent' | 'opaque';
export type NanoBanana3OutputFormat = 'png' | 'jpeg' | 'webp';
export type NanoBanana3AnnotationMode = 'mask' | 'reference';
export type NanoBanana3SegmentPlacement = 'original' | 'centered';
export type NanoBanana3PerceptionTask = 'instance_segmentation' | 'metric_depth' | 'surface_normals';
export type NanoBanana3LayerCount = 3 | 4 | 5 | 6;

export interface NanoBanana3Settings {
  promptLayout?: 'inline';
  mode: NanoBanana3Mode;
  aspectRatio: NanoBanana3AspectRatio;
  resolution: NanoBanana3Resolution;
  thinkingLevel: NanoBananaThinkingLevel;
  background: NanoBanana3Background;
  outputFormat: NanoBanana3OutputFormat;
  webSearch: boolean;
  imageSearch: boolean;
  annotationMode: NanoBanana3AnnotationMode;
  systemPrompt: string;
  videoUrl: string;
  segmentPlacement: NanoBanana3SegmentPlacement;
  segmentObjects: string;
  numLayers: NanoBanana3LayerCount;
  layerDescriptions: string;
  perceptionTask: NanoBanana3PerceptionTask;
  perceptionTarget: string;
}

export type FalResolutionOption = '1K' | '2K' | '4K';
export type GptImage25Variant = 'flare' | 'sunburst';
export type GptImage25Background = 'auto' | 'transparent' | 'opaque';
export type GptImage25Quality = 'auto' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type Ideogram46Quality = 'very_low' | 'low' | 'medium' | 'high';
export type Ideogram46EditPrecision = 'regular' | 'high';
export type Ideogram46Background = 'auto' | 'transparent' | 'opaque';
export type Ideogram46AnnotationMode = 'mask' | 'reference';
export type Ideogram46ContextWindow = 'none' | 'auto' | 'box';
export interface Ideogram46ContextWindowBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}
export type Flux2MaxImageSizeOption = Extract<FalImageSizePreset, 'landscape_4_3' | 'landscape_16_9' | 'portrait_4_3' | 'portrait_16_9' | 'square' | 'square_hd'>;
export type Flux3ImageAspectRatio = 'auto' | '21:9' | '2:1' | '16:9' | '3:2' | '7:5' | '4:3' | '5:4' | '1:1' | '4:5' | '3:4' | '5:7' | '2:3' | '9:16' | '1:2';
export type Flux3ImageResolution = '1k' | '2k' | '4k';

export interface FluxImageBoundingBox {
  label: string;
  description: string;
  box: { xMin: number; yMin: number; xMax: number; yMax: number };
}

export type FalVideoDuration = '5' | '6' | '10';

export type GenerationKind = 'layerize' | 'text_to_image' | 'image_edit' | 'upscale' | 'video';
export type KlingV4Variant = 'generate' | 'edit';
export type KlingV4Resolution = '720p' | '1080p';
export type KlingV4AspectRatio = 'auto' | '16:9' | '9:16' | '1:1' | '21:9';
export type KlingV4Duration = 'source' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25' | '26' | '27' | '28' | '29' | '30';
export type Flux3Variant = 'smart' | 'first-last-frame' | 'keyframes' | 'extend';
export type Flux3AspectRatio = 'auto' | '21:9' | '2:1' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
export type Flux3Resolution = '720p' | '1080p';
export type Flux3Duration = 'auto' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20';
export interface Flux3KeyframeTiming {
  imageId: string;
  timestampSeconds: number;
}
export type Seedance2Variant = 'smart' | 'reference' | 'edit' | 'extend'; // Edit/Extend are Volcengine-only; FAL and Jimeng pickers hide them.
export type Seedance25Variant = 'smart' | 'reference';
export type Seedance25AspectRatio = '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
export type Seedance25Resolution = '480p' | '720p' | '1080p' | '4k';
export type Seedance25Duration = 'auto' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25' | '26' | '27' | '28' | '29' | '30';
export type MiniMaxH3Variant = 'standard' | 'reference';
export type JimengSeedance2ModelVersion = 'seedance2.0fast' | 'seedance2.0' | 'seedance2.0_vip' | 'seedance2.0fast_vip' | 'seedance2.0mini';
export type Seedance2VolcengineModel = 'standard' | 'fast' | 'mini' | 'seedance25' | 'seedance25Flash' | 'tokenhub20' | 'tokenhub25';
export type Seedance2VolcengineDuration = Seedance25Duration; // 2.0 sub-models clamp to 4-15s; Seedance 2.5 adds Auto and 16-30s.
export type Seedance2OutputFormat = 'mp4' | 'mov'; // Seedance 2.5 output container selection.
export type Wan27VideoVariant = 'smart' | 'reference' | 'edit';
export type RecraftRgbColor = { r: number; g: number; b: number };

export type GenerationFalOptions = Partial<{
  happyWan: HappyWanSettings;
  seedream55Background: Seedream55Background;
  seedream55OutputFormat: Seedream55OutputFormat;
  imageSizeSelection: FalImageSizeOption;
  aspectRatioSelection: FalAspectRatioOption;
  resolutionSelection: FalResolutionOption;
  krea3Variant: import('./services/krea3Config').Krea3Variant;
  krea3ReasoningLevel: import('./services/krea3Config').Krea3ReasoningLevel;
  nanoBananaWebSearch: boolean;
  nanoBananaThinkingLevel: NanoBananaThinkingLevel;
  nanoBanana3: NanoBanana3Settings;
  flux2MaxImageSize: Flux2MaxImageSizeOption; // Legacy Flux 2 Max size, migrated to a Flux 3 aspect ratio.
  flux3ImageAspectRatio: Flux3ImageAspectRatio;
  flux3ImageResolution: Flux3ImageResolution;
  fluxImageBoundingBoxes: readonly FluxImageBoundingBox[];
  gptImage26Quality: GptImage26Quality;
  gptImage26Background: GptImage26Background;
  gptImage26ReasoningEffort: GptImage26ReasoningEffort;
  gptImage26OutputFormat: GptImage26OutputFormat;
  gptImage26FrameCount: number;
  gptImage26FrameDurationMs: number;
  gptImage25Variant: GptImage25Variant;
  gptImage25Background: GptImage25Background;
  gptImage25Quality: GptImage25Quality;
  tokenHubGptImage25Variant: import('./services/tokenHubGptImage25Config').TokenHubGptImage25Variant;
  tokenHubGptImage25Background: import('./services/tokenHubGptImage25Config').TokenHubGptImage25Background;
  tokenHubGptImage25Quality: import('./services/tokenHubGptImage25Config').TokenHubGptImage25Quality;
  tokenHubNanoBananaWebSearch: boolean;
  tokenHubNanoBananaThinkingLevel: NanoBananaThinkingLevel;
  grokImageAspectRatio: GrokImageAspectRatio;
  grokImageResolution: GrokImageResolution;
  grokImageQuality: GrokImageQuality;
  grokImageOutputFormat: GrokImageOutputFormat;
  grokImagePassthrough: boolean;
  grokImageEnableSafetyChecker: boolean;
  ideogram45Quality: Ideogram46Quality;
  ideogram45EditPrecision: Ideogram46EditPrecision;
  ideogram46Quality: Ideogram46Quality;
  ideogram46EditPrecision: Ideogram46EditPrecision;
  ideogram46Background: Ideogram46Background;
  ideogram46PromptExpansion: boolean;
  ideogram46AnnotationMode: Ideogram46AnnotationMode;
  ideogram46ContextWindow: Ideogram46ContextWindow;
  ideogram46ContextWindowBox: Ideogram46ContextWindowBox;
  numImages: number;
  scaleFactor: number;
  noiseScale: number;
  creativity: number;
  videoDuration: FalVideoDuration;
  klingVariant: 'standard' | 'pro';
  klingO3Variant: 'reference' | 'edit';
  klingO3Duration: '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingO3GenerateAudio: boolean;
  klingO3KeepAudio: boolean;
  klingO1Variant: 'refI2V' | 'edit' | 'fflf' | 'refV2V';
  klingO1KeepAudio: boolean;
  klingV3Duration: '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingV3GenerateAudio: boolean;
  klingV3CfgScale: '0' | '0.25' | '0.5' | '0.75' | '1';
  klingV3MultiPromptEnabled: boolean;
  klingV3MultiPrompt: string;
  klingV3Shot1Duration: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingV3Shot2Duration: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingV4Variant: KlingV4Variant;
  klingV4Resolution: KlingV4Resolution;
  klingV4AspectRatio: KlingV4AspectRatio;
  klingV4Duration: KlingV4Duration;
  negativePrompt: string;
  wanTargetResolution: '720p' | '1080p';
  wanCreativity: 0 | 1 | 2 | 3 | 4;
  wanAnimateVariant: 'replace' | 'move';
  wanAnimateSteps: '10' | '20' | '30' | '40';
  wanAnimateResolution: '480p' | '580p' | '720p';
  wanAnimateShift: '5.0' | '6.0' | '7.0' | '8.0' | '9.0' | '10.0';
  wanAnimateQuality: 'high' | 'maximum';
  wanAnimateUseTurbo: boolean;
  lipsyncSyncMode: 'cut_off' | 'loop' | 'bounce' | 'silence' | 'remap'; // Sync v3 duration behavior.
  heygenEnableCaption: boolean;
  heygenEnableDynamicDuration: boolean;
  heygenDisableMusicTrack: boolean;
  heygenEnableSpeechEnhancement: boolean;
  heygenTimingResolved: boolean; // True once prompt timing intent has been finalized.
  heygenStartTime: number;
  heygenEndTime: number;
  klingV3ControlKeepSound: boolean;
  klingV3ControlOrientation: 'video' | 'image';
  grokImagineVideoDuration: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  grokImagineVideoResolution: '480p' | '720p';
  grokImagineVideoAspectRatio: 'auto' | '16:9' | '4:3' | '3:2' | '1:1' | '2:3' | '3:4' | '9:16';
  veo31Variant: 'i2v-fflf' | 'extend';
  veo31Duration: '4s' | '6s' | '8s' | '7s';
  veo31Resolution: '720p' | '1080p' | '4k';
  veo31AspectRatio: 'auto' | '16:9' | '9:16';
  veo31GenerateAudio: boolean;
  wan27VideoResolution: '720p' | '1080p';
  wan27VideoDuration: '0' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  wan27VideoAspectRatio: 'source' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4';
  wan27VideoPromptExpansion: boolean;
  wan27VideoVariant: Wan27VideoVariant;
  wan27VideoAudioSetting: 'auto' | 'origin';
  miniMaxH3Variant: MiniMaxH3Variant;
  miniMaxH3AspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
  miniMaxH3Duration: '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  flux3Variant: Flux3Variant;
  flux3AspectRatio: Flux3AspectRatio;
  flux3Resolution: Flux3Resolution;
  flux3Duration: Flux3Duration;
  flux3GenerateAudio: boolean;
  flux3KeyframeTimings: Flux3KeyframeTiming[];
  seedance15AspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16';
  seedance15Resolution: '480p' | '720p' | '1080p';
  seedance15Duration: '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12';
  seedance15CameraFixed: boolean;
  seedance15Audio: boolean;
  seedance2Variant: Seedance2Variant;
  seedance2AspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
  seedance2Resolution: '480p' | '720p' | '1080p' | '4k';
  seedance2Duration: Seedance2VolcengineDuration;
  seedance2GenerateAudio: boolean;
  seedance2JimengModelVersion: JimengSeedance2ModelVersion;
  seedance2VolcengineModel: Seedance2VolcengineModel; // Volcengine-only picker value; embedded bars mirror it into falOptions.
  seedance2OutputFormat: Seedance2OutputFormat; // Volcengine Seedance 2.5 only; ignored by 2.0 sub-models.
  seedanceArkSettings: import('./services/volcengineSettings').VolcengineSettings;
  seedance25Variant: Seedance25Variant;
  seedance25AspectRatio: Seedance25AspectRatio;
  seedance25Resolution: Seedance25Resolution;
  seedance25Duration: Seedance25Duration;
  seedance25GenerateAudio: boolean;
  seedance25Draft: boolean;
  multiframeDuration: '2' | '3' | '4' | '5' | '6' | '7' | '8';
  multiframeResolution: '720p' | '1080p';
  recraftImageSize: 'square_hd' | 'square' | 'portrait_4_3' | 'portrait_16_9' | 'landscape_4_3' | 'landscape_16_9';
  recraftBackgroundColor: RecraftRgbColor;
  recraftColors: RecraftRgbColor[];
}>;

export type GenerationVolcengineOptions = Partial<{
  seedance2Variant: Seedance2Variant;
  seedance2VolcengineModel: Seedance2VolcengineModel;
  seedance2AspectRatio: '21:9' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | 'adaptive';
  seedance2Resolution: '480p' | '720p' | '1080p' | '4k';
  seedance2Duration: Seedance2VolcengineDuration;
  seedance2GenerateAudio: boolean;
  seedance2CameraFixed: boolean;
  seedance2OutputFormat: Seedance2OutputFormat; // Seedance 2.5 only; omitted for 2.0 sub-models.
  seedanceArkSettings: import('./services/volcengineSettings').VolcengineSettings;
}>;

export type GenerationJimengOptions = GenerationVolcengineOptions & Partial<{
  canvasModel: string;
  seedance2JimengModelVersion: JimengSeedance2ModelVersion;
  seedance25Variant: Seedance25Variant;
  seedance25AspectRatio: Seedance25AspectRatio;
  seedance25Resolution: Seedance25Resolution;
  seedance25Duration: Seedance25Duration;
  seedance25GenerateAudio: boolean;
  multiframeDuration: '2' | '3' | '4' | '5' | '6' | '7' | '8';
  multiframeResolution: '720p' | '1080p';
  sessionId: number;
}>; // Jimeng adds the CLI model_version channel, Seedance 2.5, multi-frame, and session id options to the Seedance 2 controls.

export interface GenerationInputs {
  kind: GenerationKind;
  prompt: string;
  provider: GenerationProviderId;
  modelId?: string;
  modelLabel?: string;
  modelMode?: 'image' | 'video';
  primaryImageId?: string;
  originalSourceImageId?: string;
  fluxImageRetryPlacement?: { anchor: Point; documentVersion?: number };
  referenceImageIds?: string[];
  editAppMode?: AppMode; // App mode used when replaying an edit.
  editTool?: Tool.SELECTION | Tool.FREE_SELECTION | Tool.ANNOTATE; // Tool used to build the edit request.
  editPaths?: Path[]; // Saved edit strokes for retry.
  editPathSpace?: 'picture';
  referenceVideoIds?: string[];
  referenceAudioIds?: string[];
  elementImageIds?: string[];
  videoLastFrameImageId?: string | null;
  sourceVideoId?: string;
  sourceAudioId?: string;
  url?: string;
  falOptions?: GenerationFalOptions;
  volcengineOptions?: GenerationVolcengineOptions;
  seedanceDraft?: import('./services/seedanceDraft/draft').SeedanceDraft;
  seedanceFinal?: import('./services/seedanceDraft/draft').SeedanceFinal;
  jimengOptions?: GenerationJimengOptions;
}

export interface GenerationPlacedPayload {
  mediaIds: string[];
  mediaType: 'image' | 'video';
  modelLabel?: string;
  modelId?: string;
}

export type VideoPromptAreaMediaRole =
  | 'primary'
  | 'reference'
  | 'element'
  | 'tail'
  | 'sourceVideo'
  | 'sourceAudio';

export interface CanvasImage {
  id: string;
  element: HTMLImageElement | HTMLVideoElement;
  mediaType: CanvasMediaType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  naturalWidth: number;
  naturalHeight: number;
  // May be a lazy snapshot-backed pseudo-File (not a real Blob) after a desktop snapshot import;
  // pass through ensureRealSnapshotFile() from snapshotService before using it with Blob APIs.
  file: File;
  isPlaying?: boolean;
  isFavorite?: boolean;
  addedAt?: number;
  hasAudio?: boolean;
  videoDuration?: number; // Saved seconds keep lazy snapshot videos metadata-free on restore.
  metadata?: CanvasImageMetadata;
  // Audio-specific properties
  audioElement?: HTMLAudioElement;
  waveformImageData?: string;
  audioDuration?: number;
  currentPlaybackTime?: number;
}

export interface CanvasNote {
  id: string;
  text: string;
  label?: number; // Sequential pin number — present iff anchored.
  anchor?: Point; // World coords of the pin tip — present iff anchored.
}

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FluxImageLayoutAnchor = Pick<CanvasRect, 'x' | 'y' | 'width'>;

export interface CanvasVideoPromptArea extends CanvasRect {
  id: string;
  sequence: number;
  label: string;
  borderColor?: string; // Hex border color for the prompt area shell.
  orderedMediaIds: string[]; // Preserves entry order even when some items are ignored.
  mediaRoles?: Record<string, VideoPromptAreaMediaRole>; // Optional per-media role chosen by modifier keys.
  promptBarId: string | null; // Each area can own at most one embedded prompt bar.
}

export interface CanvasVideoPromptBar extends CanvasRect {
  id: string;
  assignedAreaId: string | null; // Null means the bar is still a draggable draft.
  modelId?: string; // Missing means the legacy Volcengine Seedance 2 bar.
  prompt: string;
  negativePrompt: string;
  falOptions?: GenerationFalOptions; // Embedded bars store model-specific FAL controls here.
  klingV3MultiPrompt?: string;
  klingV3Duration?: '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingV3GenerateAudio?: boolean;
  klingV3CfgScale?: '0' | '0.25' | '0.5' | '0.75' | '1';
  klingV3MultiPromptEnabled?: boolean;
  klingV3Shot1Duration?: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  klingV3Shot2Duration?: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15';
  seedance2Variant: Seedance2Variant;
  seedance2JimengModelVersion?: JimengSeedance2ModelVersion;
  seedance2VolcengineModel: Seedance2VolcengineModel;
  seedance2AspectRatio: GenerationVolcengineOptions['seedance2AspectRatio'];
  seedance2Resolution: GenerationVolcengineOptions['seedance2Resolution'];
  seedance2Duration: GenerationVolcengineOptions['seedance2Duration'];
  seedance2GenerateAudio: boolean;
  seedance2CameraFixed: boolean;
  seedance2OutputFormat?: Seedance2OutputFormat; // Seedance 2.5 embedded bars keep their container choice.
  seedanceArkSettings?: import('./services/volcengineSettings').VolcengineSettings;
}

export interface VideoPromptAreaMembership {
  orderedMediaIds: string[];
  primaryImageId?: string;
  acceptedImageIds: string[];
  acceptedVideoIds: string[];
  acceptedAudioIds: string[];
  elementImageIds: string[];
  tailImageId?: string;
  sourceVideoId?: string;
  sourceAudioId?: string;
  ignoredMediaIds: string[];
  orderLabels: Record<string, string>;
}

export interface VideoModelCapabilityProfile {
  id: string;
  defaultImageRole: VideoPromptAreaMediaRole | null;
  defaultVideoRole: VideoPromptAreaMediaRole | null;
  videoReferencesAfterSource?: boolean;
  defaultAudioRole: VideoPromptAreaMediaRole | null;
  shiftImageRole: VideoPromptAreaMediaRole | null;
  altImageRole: VideoPromptAreaMediaRole | null;
  supportedMediaTypes: ReadonlyArray<CanvasMediaType>;
  maxImages: number;
  maxVideos: number;
  maxAudios: number;
  maxElements: number;
  supportsTextOnly?: boolean;
}

export type FalJobStatus = 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
export type FalJobPhase = 'uploading' | 'submitting' | 'queued' | 'processing' | 'downloading' | 'completed' | 'failed'; // UI phase label for Fal jobs.

export interface FalQueueJob {
  id: string;
  providerJobId?: string; // Backend/provider identity can differ from the local queue row ID.
  jimengCanvasAttemptId?: string;
  jimengCanvasDocumentName?: string;
  prompt: string;
  modelId: string;
  modelLabel: string;
  provider: GenerationProviderId;
  retryInputs?: GenerationInputs; // Original request inputs for queue retry.
  status: FalJobStatus;
  phase?: FalJobPhase; // Current user-visible Fal phase.
  phaseMessage?: string; // Short phase detail for the queue row.
  requestId?: string;
  logs: string[];
  phaseStartedAt?: number; // Timestamp when the current phase began.
  lastPhaseDurationMs?: number; // Duration of the previous phase in milliseconds.
  description?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
  outputUrl?: string;
}
