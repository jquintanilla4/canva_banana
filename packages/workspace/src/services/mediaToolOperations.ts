import type { UiMessage } from '../localization/uiMessage';
import type { CanvasImage, CanvasImageMetadata } from '../types';
import { getItemClipElement, loadCanvasAudio, loadCanvasVideo, releaseClipElement } from './canvasMediaItems';
import { cropCanvasImage, resizeCanvasImage, rotateCanvasImage } from './imageOperations';
import { getClipDuration } from './mediaPosition';
import { getNaturalSize } from './mediaService';
import { getToolOutputSize, isTooLarge, MAX_PIXEL_SIZE, resolveCropPixels, resolveResizePixels, resolveTrimRange } from './nodeGraph/toolGeometry';
import type { MediaToolSettings, MediaToolSettingsOf } from './nodeGraph/types';
import { captureVideoFrame } from './videoFrame';
import { exportMediaClip, MediaClipError, type MediaClipProblem } from './videoTrimExport';

export class ToolRunError extends Error {
  readonly uiMessage: UiMessage;

  constructor(uiMessage: UiMessage, options?: ErrorOptions) {
    super(typeof uiMessage === 'string' ? uiMessage : uiMessage.key, options);
    this.name = 'ToolRunError';
    this.uiMessage = uiMessage;
  }
}

const CLIP_MESSAGES: Record<MediaClipProblem, UiMessage> = {
  no_audio: { key: 'nodes.tool.noAudio' },
  empty_range: { key: 'nodes.blocked.tool_range' },
  encoder_failed: { key: 'nodes.tool.encoderFailed' },
};

const toToolRunError = (error: unknown): ToolRunError => {
  if (error instanceof ToolRunError) return error;
  return new ToolRunError(error instanceof MediaClipError ? CLIP_MESSAGES[error.code] : { key: 'nodes.tool.failed' }, { cause: error });
};

export const discardToolResult = (item: CanvasImage): void => {
  const element = getItemClipElement(item);
  if (element) releaseClipElement(element);
};

const toUnturnedPixels = (source: CanvasImage): CanvasImage => {
  const { naturalWidth, naturalHeight } = getNaturalSize(source.element);
  return { ...source, width: naturalWidth, height: naturalHeight, rotation: 0 };
};

const editImage = (settings: MediaToolSettingsOf<'crop' | 'resize' | 'rotate'>, source: CanvasImage): Promise<CanvasImage> => {
  const image = toUnturnedPixels(source);
  const size = getToolOutputSize(settings, image);
  if (size && isTooLarge(size)) throw new ToolRunError({ key: 'nodes.blocked.tool_size', values: { limit: MAX_PIXEL_SIZE } });
  if (settings.tool === 'crop') return cropCanvasImage(image, resolveCropPixels(settings, image));
  if (settings.tool === 'rotate') return rotateCanvasImage(image, settings);
  const { width, height } = resolveResizePixels(settings, image);
  return resizeCanvasImage(image, width, height, { pixels: true });
};

const captureFrame = async ({ at, seconds }: MediaToolSettingsOf<'captureFrame'>, source: CanvasImage): Promise<CanvasImage> => (
  (await captureVideoFrame(source, at === 'time' ? seconds : at)).frame
);

const trimClip = async (settings: MediaToolSettingsOf<'trim'>, source: CanvasImage, signal: AbortSignal): Promise<CanvasImage> => {
  const range = resolveTrimRange(settings, getClipDuration(source));
  if ('problem' in range) throw new ToolRunError({ key: 'nodes.blocked.tool_range' });
  if (source.mediaType === 'audio') return loadCanvasAudio(await exportMediaClip({ source: source.file, ...range, output: 'audio', signal }), signal);
  const trimmed = await loadCanvasVideo(await exportMediaClip({ source: source.file, ...range, output: 'video', signal }), signal);
  return { ...trimmed, hasAudio: Boolean(trimmed.hasAudio || source.hasAudio) };
};

const extractAudio = async (source: CanvasImage, signal: AbortSignal): Promise<CanvasImage> => (
  loadCanvasAudio(await exportMediaClip({ source: source.file, output: 'audio', signal }), signal)
);

const makeResult = async (settings: MediaToolSettings, source: CanvasImage, signal: AbortSignal): Promise<CanvasImage> => {
  switch (settings.tool) {
    case 'captureFrame': return captureFrame(settings, source);
    case 'trim': return trimClip(settings, source, signal);
    case 'extractAudio': return extractAudio(source, signal);
    default: return editImage(settings, source);
  }
};

const getDrawnSize = (source: CanvasImage, made: CanvasImage): Pick<CanvasImage, 'width' | 'height'> => {
  if (made.mediaType !== 'image') return made.mediaType === source.mediaType ? source : made;
  const { naturalWidth, naturalHeight } = source.mediaType === 'video' ? source : getNaturalSize(source.element);
  return { width: made.naturalWidth * source.width / (naturalWidth || 1), height: made.naturalHeight * source.height / (naturalHeight || 1) };
};

const toMetadata = (source: CanvasImage, { mediaType, metadata }: CanvasImage): CanvasImageMetadata => {
  const videoFrame = source.mediaType === 'video' && mediaType === 'image' ? metadata?.videoFrame : undefined;
  return { source: 'derived', revision: crypto.randomUUID(), ...(videoFrame ? { videoFrame } : {}) };
};

export const toToolResult = (source: CanvasImage, made: CanvasImage): CanvasImage => {
  const { isFavorite: _isFavorite, addedAt: _addedAt, isCopy: _isCopy, ...item } = made;
  const { width, height } = getDrawnSize(source, made);
  const metadata = toMetadata(source, made);
  return { ...item, id: crypto.randomUUID(), x: source.x, y: source.y, width, height, rotation: 0, isPlaying: false, metadata };
};

export const runMediaTool = async (settings: MediaToolSettings, source: CanvasImage, signal: AbortSignal): Promise<CanvasImage> => {
  signal.throwIfAborted();
  try {
    const made = await makeResult(settings, source, signal);
    if (signal.aborted) discardToolResult(made);
    signal.throwIfAborted();
    return toToolResult(source, made);
  } catch (error) {
    signal.throwIfAborted();
    throw toToolRunError(error);
  }
};
