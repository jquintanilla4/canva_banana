import type { UiMessage } from '../localization/uiMessage';
import { Tool, type AppMode, type CanvasImage, type GenerationInputs, type GenerationKind, type Path } from '../types';
import { toPicturePaths } from '../utils/annotationPaths';
import { findNonOverlappingPlacement, getImageBounds, placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import { hasAnnotationPaths } from './fal/media';
import { hasNanoBanana3MaskPaths, type RunNanoBanana3Options } from './fal/nanoBanana3';
import { runNanoBanana3 } from './falService';
import { getNaturalSize, prepareGeneratedImage, rasterizeImages } from './mediaService';
import { getFalModelLabel } from './modelConfig';
import {
  getNanoBanana3StillInputs,
  isNanoBanana3VideoRoute,
  NANO_BANANA_3_ENDPOINTS,
  validateNanoBanana3Upsample,
  validateNanoBanana3Svg,
  NANO_BANANA_3_MAX_INPUT_IMAGES,
  NANO_BANANA_3_MODEL_ID,
  resolveNanoBanana3Settings,
  type NanoBanana3Settings,
} from './nanoBanana3Config';
import {
  resolveNanoBanana3RunSettings,
  serializeNanoBanana3GenerationOptions,
  type NanoBanana3RunSettings,
} from './nanoBanana3RunSettings';
import { ensureRealSnapshotFile } from './snapshotService';

type StillCanvasImage = CanvasImage & { element: HTMLImageElement };
type ReplayableImageEditTool = Tool.SELECTION | Tool.FREE_SELECTION | Tool.ANNOTATE;

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const SVG_DATA_URL_PREFIX = 'data:image/svg+xml;base64,';

const isStillCanvasImage = (image: CanvasImage | null | undefined): image is StillCanvasImage =>
  Boolean(image) && image?.mediaType === 'image' && image.element instanceof HTMLImageElement;

const isReplayableImageEditTool = (value: unknown): value is ReplayableImageEditTool =>
  value === Tool.SELECTION || value === Tool.FREE_SELECTION || value === Tool.ANNOTATE;

const clonePaths = (sourcePaths: readonly Path[]): Path[] =>
  sourcePaths.map(path => ({ ...path, points: path.points.map(point => ({ ...point })) }));

const rasterizeIfRotated = async (
  image: StillCanvasImage,
  abortSignal?: AbortSignal,
): Promise<HTMLImageElement> => {
  if ((image.rotation ?? 0) === 0) return image.element;
  abortSignal?.throwIfAborted();
  const rasterized = await rasterizeImages([image]);
  abortSignal?.throwIfAborted();
  return rasterized.element;
};

const getGenerationKindForRoute = (route: NanoBanana3RunSettings['route']): GenerationKind => {
  switch (route) {
    case 'text':
      return 'text_to_image';
    case 'upsample':
      return 'upscale';
    case 'layerDecomposition':
      return 'layerize';
    default:
      return 'image_edit';
  }
};

const buildJobPromptDescription = (
  prompt: string,
  modelLabel: string,
  runSettings: NanoBanana3RunSettings,
): string => {
  if (prompt) return prompt;
  switch (runSettings.route) {
    case 'upsample':
      return `${modelLabel} (${runSettings.resolution})`;
    case 'layerDecomposition':
      return `${modelLabel} (${runSettings.layerDescriptions.length || runSettings.numLayers} layers)`;
    case 'densePerception':
      return `${modelLabel} (${runSettings.task})`;
    case 'segment':
      return runSettings.objects.join(', ') || `${modelLabel} (segment)`;
    default:
      return modelLabel;
  }
};

export interface ResolveNanoBanana3OperationArgs {
  request?: GenerationInputs;
  rawOverrideModelId?: string;
  prompt: string;
  userPrompt: string;
  settings: NanoBanana3Settings;
  numImages: number;
  images: readonly CanvasImage[];
  primaryImageId: string | null;
  selectedImageIds: readonly string[];
  referenceImageIds: readonly string[];
  sourceVideoId: string | null;
  paths: readonly Path[];
  editAppMode: AppMode;
  editTool: Tool;
  renderMessage: (message: UiMessage) => string;
}

export interface NanoBanana3Operation {
  readonly runSettings: NanoBanana3RunSettings;
  readonly generation: GenerationInputs & { modelId: typeof NANO_BANANA_3_MODEL_ID; modelLabel: string };
  readonly jobPromptDescription: string;
  readonly rasterInputsToConfirm: readonly CanvasImage[];
  readonly confirmLabel: string;
  readonly phaseCompleteMessage: string;
  execute(options: RunNanoBanana3Options): Promise<{
    requestId?: string;
    description?: string;
    images: CanvasImage[];
    placeOn(canvasImages: readonly CanvasImage[]): CanvasImage[];
  }>;
}

export const resolveNanoBanana3Operation = (
  args: ResolveNanoBanana3OperationArgs,
): NanoBanana3Operation => {
  const {
    request,
    rawOverrideModelId,
    images,
    selectedImageIds,
    editAppMode,
    editTool,
    renderMessage,
  } = args;

  const trimmedPrompt = args.prompt.trim();
  const trimmedUserPrompt = args.userPrompt.trim();
  const validation = request ? 'restore' : 'strict';
  const endpointModelId = rawOverrideModelId ?? request?.modelId;
  const resolvedSettings = request
    ? resolveNanoBanana3Settings(request.falOptions?.nanoBanana3, endpointModelId)
    : resolveNanoBanana3Settings(args.settings);

  const primaryImageIdForRun = request ? request.primaryImageId ?? null : args.primaryImageId;
  const referenceImageIdsForRun = request ? request.referenceImageIds ?? [] : args.referenceImageIds;
  const primaryImageCandidate = primaryImageIdForRun
    ? images.find(img => img.id === primaryImageIdForRun) ?? null
    : null;
  const activePrimary = isStillCanvasImage(primaryImageCandidate) ? primaryImageCandidate : null;

  const savedEditPaths = Array.isArray(request?.editPaths) ? request.editPaths : undefined;
  const canvasEditPaths = savedEditPaths ?? args.paths;
  const usesPicturePaths = Boolean(savedEditPaths) && request?.editPathSpace === 'picture';
  const editPaths = usesPicturePaths || !activePrimary
    ? clonePaths(canvasEditPaths)
    : toPicturePaths(canvasEditPaths, activePrimary);

  let sourceVideo: CanvasImage | null = null;
  if (resolvedSettings.mode === 'create') {
    if (request?.sourceVideoId) {
      const savedVideo = images.find(img => img.id === request.sourceVideoId && img.mediaType === 'video') ?? null;
      if (!savedVideo) {
        throw new Error(renderMessage({ key: 'model.status.nb3MissingSourceVideo' }));
      }
      sourceVideo = savedVideo;
    } else if (!request) {
      const candidateVideoId = args.sourceVideoId
        ?? selectedImageIds.find(id => images.some(img => img.id === id && img.mediaType === 'video'))
        ?? null;
      sourceVideo = candidateVideoId
        ? images.find(img => img.id === candidateVideoId && img.mediaType === 'video') ?? null
        : null;
    }
  }

  const isVideoRoute = isNanoBanana3VideoRoute(resolvedSettings, Boolean(sourceVideo));
  if (request && endpointModelId === NANO_BANANA_3_ENDPOINTS.videoToImage && !isVideoRoute) {
    throw new Error(renderMessage({ key: 'model.status.nb3MissingSourceVideo' }));
  }
  const requestExpectedPrimaryImage = Boolean(request) && !isVideoRoute && (
    Boolean(request?.primaryImageId)
    || endpointModelId === NANO_BANANA_3_ENDPOINTS.edit
    || (request?.kind === 'image_edit' && resolvedSettings.mode !== 'svg')
    || request?.kind === 'layerize'
  );
  if (requestExpectedPrimaryImage && !activePrimary) {
    throw new Error(renderMessage({
      key: resolvedSettings.mode === 'layers' || resolvedSettings.mode === 'segment' || resolvedSettings.mode === 'perception'
        ? 'model.status.nb3SingleImageRequired'
        : 'generation.editImage',
    }));
  }

  const isSvg = resolvedSettings.mode === 'svg';
  const inputIds = request
    ? [primaryImageIdForRun, ...referenceImageIdsForRun]
    : [...selectedImageIds, ...args.referenceImageIds];
  let batchImages: StillCanvasImage[] = [];
  let referenceCanvasImages: StillCanvasImage[] = [];

  if (resolvedSettings.mode === 'upsample' || isSvg) {
    batchImages = getNanoBanana3StillInputs(inputIds, images).filter(isStillCanvasImage);
    if (isSvg && batchImages.length !== new Set(inputIds.filter(Boolean)).size) {
      throw new Error(renderMessage({ key: 'model.status.nb3SvgStillsOnly' }));
    }
    const error = isSvg
      ? validateNanoBanana3Svg(trimmedPrompt, resolvedSettings.systemPrompt, batchImages.length)
      : validateNanoBanana3Upsample(resolvedSettings.resolution, batchImages);
    if (error) throw new Error(renderMessage(error));
  } else if (resolvedSettings.mode === 'create') {
    if (isVideoRoute) {
      referenceCanvasImages = getNanoBanana3StillInputs(inputIds, images).filter(isStillCanvasImage);
      if (referenceCanvasImages.length > NANO_BANANA_3_MAX_INPUT_IMAGES) {
        throw new Error(renderMessage({
          key: 'model.status.nb3ImageInputLimit',
          values: { max: NANO_BANANA_3_MAX_INPUT_IMAGES },
        }));
      }
    } else if (activePrimary) {
      referenceCanvasImages = getNanoBanana3StillInputs(inputIds, images)
        .filter(isStillCanvasImage)
        .filter(image => image.id !== activePrimary.id);
    }
  } else {
    if (!activePrimary) {
      throw new Error(renderMessage({ key: 'model.status.nb3SingleImageRequired' }));
    }
    if (!request && (selectedImageIds.length > 1 || args.referenceImageIds.length > 0)) {
      throw new Error(renderMessage({ key: 'model.status.nb3SingleImageOnly' }));
    }
  }

  const hasMask = resolvedSettings.mode === 'create'
    && !isVideoRoute
    && Boolean(activePrimary)
    && hasNanoBanana3MaskPaths(editTool, editPaths, resolvedSettings.annotationMode);
  const hasMarkedImage = resolvedSettings.mode === 'segment'
    && Boolean(activePrimary)
    && hasAnnotationPaths(editTool, editPaths);

  const runSettings = resolveNanoBanana3RunSettings({
    settings: resolvedSettings,
    endpointModelId,
    prompt: trimmedPrompt,
    hasSourceImage: Boolean(activePrimary) || batchImages.length > 0,
    imageCount: batchImages.length,
    hasSourceVideo: Boolean(sourceVideo),
    hasMask,
    hasMarkedImage,
    numImages: request ? request.falOptions?.numImages ?? 1 : args.numImages,
  }, validation);

  if (runSettings.route === 'edit') {
    const usesAnnotationRef = !hasMask && hasAnnotationPaths(editTool, editPaths);
    const totalInputs = 1 + (usesAnnotationRef ? 1 : 0) + referenceCanvasImages.length;
    if (totalInputs > NANO_BANANA_3_MAX_INPUT_IMAGES) {
      throw new Error(renderMessage({
        key: 'model.status.nb3ImageInputLimit',
        values: { max: NANO_BANANA_3_MAX_INPUT_IMAGES },
      }));
    }
  }

  const requiresPrimarySource = runSettings.route === 'edit'
    || runSettings.route === 'segment'
    || runSettings.route === 'layerDecomposition'
    || runSettings.route === 'densePerception';
  if (requiresPrimarySource && !activePrimary) {
    throw new Error(renderMessage({ key: 'generation.editImage' }));
  }
  if (runSettings.route === 'edit' && editAppMode === 'CANVAS' && editTool !== Tool.SELECTION && editTool !== Tool.FREE_SELECTION) {
    throw new Error(renderMessage({ key: 'generation.useSelect' }));
  }

  const promptOptional = runSettings.route === 'upsample'
    || runSettings.route === 'layerDecomposition'
    || runSettings.route === 'densePerception'
    || (runSettings.route === 'segment' && (runSettings.objects.length > 0 || runSettings.hasMarkedImage));
  if (!promptOptional && !trimmedUserPrompt) {
    throw new Error(renderMessage({
      key: runSettings.route === 'text' || runSettings.route === 'videoToImage'
        ? 'model.status.needImagePrompt'
        : 'model.status.needEditPrompt',
    }));
  }

  const effectivePrompt = runSettings.route === 'upsample' ? '' : trimmedPrompt;
  const modelLabel = getFalModelLabel(NANO_BANANA_3_MODEL_ID);
  const kind = isSvg && !batchImages.length ? 'text_to_image' : getGenerationKindForRoute(runSettings.route);
  const falOptions = serializeNanoBanana3GenerationOptions(runSettings);

  const usesBatch = runSettings.route === 'upsample' || isSvg;
  const retryPrimaryImageId = usesBatch
    ? batchImages[0]?.id
    : runSettings.route === 'videoToImage' || runSettings.route === 'text'
      ? undefined
      : activePrimary?.id;
  const retryReferenceImageIds = usesBatch
    ? batchImages.slice(1).map(img => img.id)
    : runSettings.route === 'videoToImage' || runSettings.route === 'edit'
      ? referenceCanvasImages.map(img => img.id)
      : [];

  const generation = {
    kind,
    prompt: effectivePrompt,
    provider: 'fal',
    modelId: NANO_BANANA_3_MODEL_ID,
    modelLabel,
    modelMode: 'image',
    ...(retryPrimaryImageId ? { primaryImageId: retryPrimaryImageId, originalSourceImageId: retryPrimaryImageId } : {}),
    ...(retryReferenceImageIds.length > 0 ? { referenceImageIds: retryReferenceImageIds } : {}),
    ...(sourceVideo ? { sourceVideoId: sourceVideo.id } : {}),
    ...(kind === 'image_edit' && !isVideoRoute && !isSvg && isReplayableImageEditTool(editTool) ? {
      editAppMode,
      editTool,
      editPaths: clonePaths(editPaths),
      editPathSpace: 'picture' as const,
    } : {}),
    falOptions,
  } satisfies NanoBanana3Operation['generation'];

  const rasterInputsToConfirm: StillCanvasImage[] = usesBatch
    ? batchImages
    : runSettings.route === 'videoToImage'
      ? referenceCanvasImages
      : runSettings.route === 'text'
        ? []
        : activePrimary
          ? [activePrimary, ...referenceCanvasImages]
          : [];

  const confirmLabel = runSettings.route === 'upsample'
    ? 'Upscale image'
    : runSettings.route === 'layerDecomposition'
      ? 'Layerize image'
      : 'Edit image';

  const phaseCompleteMessage = runSettings.route === 'layerDecomposition' ? 'Layers ready' : 'Image ready';

  return {
    runSettings,
    generation,
    jobPromptDescription: buildJobPromptDescription(effectivePrompt, modelLabel, runSettings),
    rasterInputsToConfirm,
    confirmLabel,
    phaseCompleteMessage,
    async execute(options) {
      const { abortSignal } = options;
      abortSignal?.throwIfAborted();

      const inputs = usesBatch ? batchImages : referenceCanvasImages;
      const rasterInputs = inputs.length
        ? await Promise.all(inputs.map(img => rasterizeIfRotated(img, abortSignal)))
        : undefined;
      const sourceVideoFile = runSettings.route === 'videoToImage' && sourceVideo
        ? await ensureRealSnapshotFile(sourceVideo.file)
        : undefined;
      abortSignal?.throwIfAborted();

      const editSource = runSettings.route === 'text' || runSettings.route === 'videoToImage' || usesBatch
        ? undefined
        : activePrimary ?? undefined;

      const result = await runNanoBanana3({
        prompt: effectivePrompt,
        settings: runSettings,
        primaryImage: editSource?.element,
        imageDimensions: editSource ? {
          width: editSource.naturalWidth || editSource.width,
          height: editSource.naturalHeight || editSource.height,
        } : undefined,
        tool: editTool,
        paths: editPaths,
        referenceImages: runSettings.route === 'upsample' ? undefined : rasterInputs,
        upsampleImages: runSettings.route === 'upsample' ? rasterInputs : undefined,
        sourceVideoFile,
      }, {
        ...options,
        modelLabel,
      });

      abortSignal?.throwIfAborted();
      const generatedBase64 = result.imagesBase64?.length ? result.imagesBase64 : [result.imageBase64];
      const generatedSources = result.imageDataUrls?.length
        ? result.imageDataUrls
        : generatedBase64.map(base64 => `${isSvg ? SVG_DATA_URL_PREFIX : PNG_DATA_URL_PREFIX}${base64}`);

      const preparedImages: CanvasImage[] = [];
      for (const dataUrl of generatedSources) {
        abortSignal?.throwIfAborted();
        const { image: element, file } = await prepareGeneratedImage(dataUrl, 'preserve-original');
        const { naturalWidth, naturalHeight } = getNaturalSize(element);
        preparedImages.push({
          id: crypto.randomUUID(),
          element,
          mediaType: 'image',
          x: 0,
          y: 0,
          width: naturalWidth || 512,
          height: naturalHeight || 512,
          rotation: 0,
          naturalWidth,
          naturalHeight,
          file,
          isPlaying: false,
          hasAudio: false,
          metadata: {
            source: 'generated',
            prompt: effectivePrompt,
            modelLabel,
            generation,
          },
        });
      }

      const placeOn = runSettings.route === 'layerDecomposition' && activePrimary
        ? (canvasImages: readonly CanvasImage[]) => {
            const anchor = getImageBounds(canvasImages.find(item => item.id === activePrimary.id) ?? activePrimary);
            const maxWidth = Math.max(...preparedImages.map(layer => layer.width), 1);
            const maxHeight = Math.max(...preparedImages.map(layer => layer.height), 1);
            const origin = findNonOverlappingPlacement(canvasImages, maxWidth, maxHeight, anchor.maxX + 20, anchor.minY);
            return preparedImages.map(layer => ({ ...layer, x: origin.x, y: origin.y }));
          }
        : (canvasImages: readonly CanvasImage[]) => placeImagesAfterCanvasTail(canvasImages, preparedImages);

      return {
        requestId: result.requestId,
        description: result.text || undefined,
        images: preparedImages,
        placeOn,
      };
    },
  };
};
