import { englishMessage, type UiMessage } from '../localization/uiMessage';
import type { CanvasVideoPromptBar } from '../types';

export const HAPPY_WAN_VIDEO_MODEL_ID = 'alibaba/happy-wan';
export const QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID = 'qianwen/happy-wan';

export const HAPPY_WAN_ENDPOINTS = {
  text: 'alibaba/happy-wan/text-to-video',
  frames: 'alibaba/happy-wan/image-to-video',
  references: 'alibaba/happy-wan/reference-to-video',
  edit: 'alibaba/happy-wan/edit-video',
  extend: 'alibaba/happy-wan/extend-video',
} as const;

export const isHappyWanVideoModel = (id: string | undefined): boolean =>
  id === HAPPY_WAN_VIDEO_MODEL_ID || id === QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID
  || Object.values(HAPPY_WAN_ENDPOINTS).some(endpoint => endpoint === id);

export const getHappyWanProvider = (modelId: string | undefined): 'fal' | 'qianwen' =>
  modelId === QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID ? 'qianwen' : 'fal';

export const migrateSavedHappyWanModelId = (
  modelId: string | undefined,
  rawSettings: unknown,
  provider?: string,
): string | undefined => modelId === HAPPY_WAN_VIDEO_MODEL_ID
  && (provider === 'qianwen' || Boolean(rawSettings && typeof rawSettings === 'object'
    && 'provider' in rawSettings && rawSettings.provider === 'qianwen'))
  ? QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID : modelId;

export const HAPPY_WAN_RESOLUTIONS = ['480p', '720p', '1080p'] as const;
export const HAPPY_WAN_ASPECT_RATIOS = ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const;
export const HAPPY_WAN_MIN_DURATION = 2;
export const HAPPY_WAN_MAX_DURATION = 45;

export interface HappyWanSettings {
  action: 'generate' | 'edit' | 'extend';
  resolution: typeof HAPPY_WAN_RESOLUTIONS[number];
  aspectRatio: typeof HAPPY_WAN_ASPECT_RATIOS[number];
  duration: number | null;
  audio: boolean;
}

export type HappyWanPromptContext = { prompt: string; modelId: string; sourceVideoId: string | null };

export const HAPPY_WAN_OUTPUT_OPTIONS = {
  generate: { aspectRatio: 'output', duration: 'output' },
  edit: { aspectRatio: 'source', duration: 'source' },
  extend: { aspectRatio: 'source', duration: 'extension' },
} satisfies Record<HappyWanSettings['action'], {
  aspectRatio: 'output' | 'source';
  duration: 'output' | 'source' | 'extension';
}>;

export const resolveHappyWanSettings = (
  raw: unknown,
  modelId?: string,
  inferredAction: HappyWanSettings['action'] = 'generate',
): HappyWanSettings => {
  const settings = raw && typeof raw === 'object' ? raw : {};
  const action = 'action' in settings ? settings.action : undefined;
  const resolution = 'resolution' in settings ? settings.resolution : undefined;
  const aspectRatio = 'aspectRatio' in settings ? settings.aspectRatio : undefined;
  const duration = 'duration' in settings ? settings.duration : undefined;
  return {
    action: action === 'edit' || action === 'extend' || action === 'generate' ? action
      : modelId === HAPPY_WAN_ENDPOINTS.edit ? 'edit'
        : modelId === HAPPY_WAN_ENDPOINTS.extend ? 'extend' : inferredAction,
    resolution: HAPPY_WAN_RESOLUTIONS.find(value => value === resolution) ?? '1080p',
    aspectRatio: HAPPY_WAN_ASPECT_RATIOS.find(value => value === aspectRatio) ?? 'adaptive',
    duration: duration === null ? null : typeof duration === 'number' && Number.isInteger(duration)
      && duration >= HAPPY_WAN_MIN_DURATION && duration <= HAPPY_WAN_MAX_DURATION ? duration : 5,
    audio: 'audio' in settings && typeof settings.audio === 'boolean' ? settings.audio : true,
  };
};

const HAPPY_WAN_REFERENCE_LIMITS = {
  generate: { images: 50, videos: 10, audios: 10 },
  edit: { images: 50, videos: 9, audios: 10 },
  extend: { images: 0, videos: 9, audios: 0 },
} satisfies Record<HappyWanSettings['action'], { images: number; videos: number; audios: number }>;

export const getHappyWanReferenceLimits = (action: HappyWanSettings['action']) => HAPPY_WAN_REFERENCE_LIMITS[action];

const HAPPY_WAN_EXTENSION_PROMPTS = [
  /^(?:(?:please|can you|could you)\s+)*(?:continue|extend|lengthen|prolong)\s+(?:(?:the|this|that|existing|original|source|current|selected|my)\s+)*(?:@?video\s*1\b|video\b|clip\b|shot\b|scene\b|footage\b)/iu,
  /^(?:please\s+)?keep (?:the |this )?(?:video|clip|shot|scene) going\b/iu,
  /^(?:请\s*)?(?:延长|延長|延續|延续)|^(?:(?:把|将|將|请|請)\s*)?(?:这段|這段|当前|當前|原)?(?:视频|影片|视频1|影片1|@video\s*1)\s*(?:延长|延長|续写|續寫|延续|延續)/iu,
  /^(?:(?:この|元の)\s*)?(?:動画|映像|クリップ|ショット|シーン|@video\s*1)\s*(?:の続き|を(?:延長|続け))|^延長して/iu,
  /^(?:(?:이|원본|현재)\s+)?(?:동영상|영상|클립|장면|@video\s*1)[를을의]?\s*(?:연장|이어서|계속|이어|다음)|^연장해/iu,
];

const HAPPY_WAN_CONTINUATION_PROMPTS = [
  /^(?:(?:please|can you|could you)\s+)*(?:continue|extend|lengthen|prolong)\s+(?:from|where|it)\b/iu,
  /^(?:please\s+)?(?:add\s+\d+\s+(?:more\s+)?seconds?\b|pick up where\b)/iu,
  /^(?:请\s*)?(?:续写|续接|续拍|接着拍|继续拍|繼續拍|继续生成|繼續生成)/u,
  /^続き(?:を|の)/u,
  /^이어서/u,
];

export const getHappyWanAction = (prompt: string, hasSourceVideo: boolean, restoredAction?: HappyWanSettings['action']): HappyWanSettings['action'] => {
  const text = prompt.trimStart();
  if (HAPPY_WAN_EXTENSION_PROMPTS.some(pattern => pattern.test(text))
    || (hasSourceVideo && HAPPY_WAN_CONTINUATION_PROMPTS.some(pattern => pattern.test(text)))) return 'extend';
  if (/^(?:please\s+)?edit\s+(?:this video|the source (?:video|clip)|@video\s*1)\b/iu.test(text)) return 'edit';
  return hasSourceVideo ? restoredAction === 'extend' ? 'extend' : 'edit' : 'generate';
};

export const resolveEmbeddedHappyWanSettings = (bar: CanvasVideoPromptBar, hasSource: boolean): HappyWanSettings => {
  const settings = resolveHappyWanSettings(bar.falOptions?.happyWan, bar.modelId);
  return { ...settings, action: getHappyWanAction(bar.prompt, hasSource, settings.action) };
};

export const HAPPY_WAN_SUBMIT_LABELS = {
  generate: 'prompt.generate',
  edit: 'model.happyWan.editVideo',
  extend: 'model.happyWan.extendVideo',
} as const;

export const HAPPY_WAN_PLACEHOLDERS = {
  generate: 'prompt.happyWanGenerate',
  edit: 'prompt.happyWanEdit',
  extend: 'prompt.happyWanEdit',
} as const;

export const usesHappyWanReferences = (
  selectedCount: number,
  hasStillPrimary: boolean,
  taggedCount: number,
): boolean => taggedCount > 0 || selectedCount > 1 || (selectedCount === 1 && !hasStillPrimary);


export const getHappyWanRoute = (action: HappyWanSettings['action'], hasFrames: boolean, hasReferences: boolean): keyof typeof HAPPY_WAN_ENDPOINTS => {
  if (action !== 'generate') return action;
  if (hasReferences) return 'references';
  return hasFrames ? 'frames' : 'text';
};

export const getHappyWanInputConflict = (action: HappyWanSettings['action'], input: {
  hasSource: boolean;
  hasEndFrame: boolean;
  imageCount: number;
  videoCount: number;
  audioCount: number;
}) => {
  if (action !== 'generate' && !input.hasSource) return 'model.happyWan.sourceRequired';
  if (input.hasEndFrame && action !== 'generate') return 'model.happyWan.sourceFrameConflict';
  if (input.hasEndFrame && (input.imageCount || input.videoCount || input.audioCount)) return 'model.happyWan.framesConflict';
  if (action === 'extend' && (input.imageCount || input.audioCount)) return 'model.happyWan.extendVideoOnly';
  return null;
};

export class HappyWanInputError extends Error {
  constructor(readonly uiMessage: Extract<UiMessage, { key: string }>) {
    super(englishMessage(uiMessage.key, uiMessage.values));
    this.name = 'HappyWanInputError';
  }
}
