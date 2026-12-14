import {
  Tool,
  type FalImageSizeOption,
  type Ideogram46ContextWindowBox,
  type Ideogram46EditPrecision,
  type Ideogram46Quality,
  type ImageDimensions,
  type Path,
} from '../../types';
import { englishMessage } from '../../localization/uiMessage';
import { validateIdeogram46ContextWindowBox } from '../ideogram46Config';
import type { ImageRunKind } from '../imageRunSettings';
import {
  resolveIdeogram46RunSettings,
  type Ideogram46EditRunSettings,
  type Ideogram46RunSettings,
  type Ideogram46TextRunSettings,
} from '../ideogram46RunSettings';
import { drawStrokes } from './media';
import type { GenerateImageEditOptions, GenerateImageOptions } from './types';

interface Ideogram46RequestBase {
  prompt: string;
  image_size: { width: number; height: number } | string;
  quality: Ideogram46Quality;
  background?: 'transparent' | 'opaque';
  num_images?: number;
  seed?: number;
  sync_mode: false;
}

export interface Ideogram46TextRequest extends Ideogram46RequestBase {
  enable_prompt_expansion: boolean;
}

export interface Ideogram46EditRequest extends Ideogram46RequestBase {
  image_url: string;
  reference_image_urls?: string[];
  mask_url?: string;
  edit_precision: Ideogram46EditPrecision;
  context_window?: 'none' | 'auto';
  context_window_box?: {
    x_min: number;
    y_min: number;
    x_max: number;
    y_max: number;
  };
}

const serializeIdeogram46ImageSize = (
  imageSize: FalImageSizeOption,
): Ideogram46RequestBase['image_size'] => {
  if (imageSize === 'auto') return 'auto';
  const explicitSize = imageSize.match(/^(\d+)x(\d+)$/);
  return explicitSize ? { width: Number(explicitSize[1]), height: Number(explicitSize[2]) } : imageSize;
};

type Ideogram46TextOptions = Pick<
  GenerateImageOptions,
  | 'imageSize'
  | 'numImages'
  | 'seed'
  | 'ideogram46Quality'
  | 'ideogram46EditPrecision'
  | 'ideogram46Background'
  | 'ideogram46PromptExpansion'
  | 'ideogram46AnnotationMode'
  | 'ideogram46ContextWindow'
  | 'ideogram46ContextWindowBox'
  | 'ideogram46RunSettings'
>;

type Ideogram46EditOptions = Pick<
  GenerateImageEditOptions,
  | 'imageSize'
  | 'numImages'
  | 'seed'
  | 'ideogram46Quality'
  | 'ideogram46EditPrecision'
  | 'ideogram46Background'
  | 'ideogram46PromptExpansion'
  | 'ideogram46AnnotationMode'
  | 'ideogram46ContextWindow'
  | 'ideogram46ContextWindowBox'
  | 'ideogram46RunSettings'
>;

type Ideogram46RequestOptions<Kind extends ImageRunKind> =
  Kind extends 'text_to_image' ? Ideogram46TextOptions : Ideogram46EditOptions;

export const resolveIdeogram46SettingsForRequest = <Kind extends ImageRunKind>(
  kind: Kind,
  options: Ideogram46RequestOptions<Kind>,
  context?: { hasMask?: boolean; sourceDimensions?: ImageDimensions },
): Ideogram46RunSettings<Kind> => {
  const preResolved = options.ideogram46RunSettings;
  if (preResolved) {
    if (preResolved.kind !== kind) {
      throw new Error('Ideogram 4.6 settings do not match the requested operation.');
    }
    if (preResolved.kind === 'image_edit' && preResolved.editPrecision === 'high') {
      const effectiveHasMask = context?.hasMask ?? preResolved.hasMask;
      if (preResolved.contextWindow === 'auto' && !effectiveHasMask) {
        throw new Error(englishMessage('model.status.ideogramAutoContextRequiresMask'));
      }
      if (preResolved.contextWindow === 'box') {
        const boxCheck = validateIdeogram46ContextWindowBox(preResolved.contextWindowBox, context?.sourceDimensions);
        if (boxCheck.valid === false) {
          throw new Error(englishMessage(boxCheck.reasonKey));
        }
      }
    }
    return preResolved as Ideogram46RunSettings<Kind>;
  }
  return resolveIdeogram46RunSettings({
    kind,
    quality: options.ideogram46Quality,
    editPrecision: options.ideogram46EditPrecision,
    background: options.ideogram46Background,
    enablePromptExpansion: options.ideogram46PromptExpansion,
    annotationMode: options.ideogram46AnnotationMode,
    contextWindow: options.ideogram46ContextWindow,
    contextWindowBox: options.ideogram46ContextWindowBox,
    hasMask: context?.hasMask,
    sourceDimensions: context?.sourceDimensions,
    imageSizeSelection: options.imageSize,
    numImages: options.numImages,
    seed: options.seed,
  });
};

export const serializeIdeogram46TextInput = (
  settings: Ideogram46TextRunSettings,
): Omit<Ideogram46TextRequest, 'prompt'> => ({
  image_size: serializeIdeogram46ImageSize(settings.imageSizeSelection),
  quality: settings.quality,
  ...(settings.background !== 'auto' ? { background: settings.background } : {}),
  enable_prompt_expansion: settings.enablePromptExpansion,
  sync_mode: false,
  ...(settings.numImages !== undefined ? { num_images: settings.numImages } : {}),
  ...(settings.seed !== undefined ? { seed: settings.seed } : {}),
});

export const serializeIdeogram46EditInput = (
  settings: Ideogram46EditRunSettings,
): Omit<Ideogram46EditRequest, 'prompt' | 'image_url' | 'reference_image_urls' | 'mask_url'> => ({
  image_size: serializeIdeogram46ImageSize(settings.imageSizeSelection),
  quality: settings.quality,
  edit_precision: settings.editPrecision,
  ...(settings.editPrecision === 'regular' && settings.background !== 'auto'
    ? { background: settings.background }
    : {}),
  ...(settings.editPrecision === 'high' && settings.contextWindow === 'auto'
    ? { context_window: 'auto' as const }
    : settings.editPrecision === 'high' && settings.contextWindow === 'box' && settings.contextWindowBox
      ? {
          context_window_box: {
            x_min: settings.contextWindowBox.xMin,
            y_min: settings.contextWindowBox.yMin,
            x_max: settings.contextWindowBox.xMax,
            y_max: settings.contextWindowBox.yMax,
          },
        }
      : {}),
  sync_mode: false,
  ...(settings.numImages !== undefined ? { num_images: settings.numImages } : {}),
  ...(settings.seed !== undefined ? { seed: settings.seed } : {}),
});

export const hasIdeogram46MaskPaths = (
  tool: Tool,
  paths: readonly Path[],
  annotationMode: Ideogram46EditRunSettings['annotationMode'],
): boolean => tool === Tool.ANNOTATE
  && annotationMode === 'mask'
  && paths.some(path => path.tool !== Tool.ERASE && path.points.length > 0);

export const buildIdeogram46MaskCanvas = (
  baseImage: HTMLImageElement,
  paths: readonly Path[],
  dimensions: ImageDimensions,
  contextWindowBox?: Ideogram46ContextWindowBox,
): HTMLCanvasElement => {
  const width = Math.max(1, Math.floor(baseImage.naturalWidth || baseImage.width || dimensions.width || 1));
  const height = Math.max(1, Math.floor(baseImage.naturalHeight || baseImage.height || dimensions.height || 1));
  const strokeCanvas = document.createElement('canvas');
  strokeCanvas.width = width;
  strokeCanvas.height = height;
  const strokeCtx = strokeCanvas.getContext('2d');
  if (!strokeCtx) {
    throw new Error('Unable to create mask canvas context');
  }
  const sourceWidth = dimensions.width || width;
  const sourceHeight = dimensions.height || height;
  const maskPaths = paths.map(path => (path.tool === Tool.ERASE ? path : { ...path, color: '#000000' }));
  strokeCtx.save();
  if (contextWindowBox) {
    strokeCtx.beginPath();
    strokeCtx.rect(
      contextWindowBox.xMin,
      contextWindowBox.yMin,
      contextWindowBox.xMax - contextWindowBox.xMin,
      contextWindowBox.yMax - contextWindowBox.yMin,
    );
    strokeCtx.clip();
  }
  strokeCtx.scale(width / sourceWidth, height / sourceHeight);
  drawStrokes(strokeCtx, maskPaths);
  strokeCtx.restore();

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) {
    throw new Error('Unable to create mask canvas context');
  }

  if (
    typeof strokeCtx.getImageData === 'function'
    && typeof maskCtx.createImageData === 'function'
    && typeof maskCtx.putImageData === 'function'
  ) {
    const strokeImageData = strokeCtx.getImageData(0, 0, width, height);
    const maskImageData = maskCtx.createImageData(width, height);
    const sourcePixels = strokeImageData.data;
    const targetPixels = maskImageData.data;
    let editedPixels = 0;
    let preservedPixels = 0;
    for (let index = 0; index < sourcePixels.length; index += 4) {
      const isEdited = sourcePixels[index + 3] > 0;
      const channel = isEdited ? 0 : 255;
      targetPixels[index] = channel;
      targetPixels[index + 1] = channel;
      targetPixels[index + 2] = channel;
      targetPixels[index + 3] = 255;
      if (isEdited) editedPixels += 1;
      else preservedPixels += 1;
    }
    if (editedPixels === 0) {
      throw new Error(englishMessage(
        contextWindowBox ? 'model.status.ideogramMaskOutsideBox' : 'model.status.ideogramMaskEmpty',
      ));
    }
    if (preservedPixels === 0) {
      throw new Error(englishMessage('model.status.ideogramMaskFull'));
    }
    maskCtx.putImageData(maskImageData, 0, 0);
    return maskCanvas;
  }

  maskCtx.fillStyle = '#ffffff';
  maskCtx.fillRect(0, 0, width, height);
  maskCtx.drawImage(strokeCanvas, 0, 0, width, height);
  return maskCanvas;
};
