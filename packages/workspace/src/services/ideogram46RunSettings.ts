import type {
  GenerationFalOptions,
  Ideogram46AnnotationMode,
  Ideogram46Background,
  Ideogram46ContextWindow,
  Ideogram46ContextWindowBox,
  Ideogram46EditPrecision,
  Ideogram46Quality,
  ImageDimensions,
} from '../types';
import { englishMessage } from '../localization/uiMessage';
import { resolveImageRunOutputCount, type ImageRunKind, type ImageRunSettings, type ImageRunSettingsValidation } from './imageRunSettings';
import {
  IDEOGRAM_46_DEFAULTS,
  IDEOGRAM_46_EDIT_MODEL_ID,
  IDEOGRAM_46_IMAGE_SIZE_OPTIONS,
  IDEOGRAM_46_MAX_OUTPUT_IMAGES,
  IDEOGRAM_46_MODEL_ID,
  getIdeogram46QualityOptions,
  isIdeogram46AnnotationMode,
  isIdeogram46Background,
  isIdeogram46ContextWindow,
  isIdeogram46EditPrecision,
  isIdeogram46Over2kSize,
  isIdeogram46Quality,
  normalizeIdeogram46ContextWindowBox,
  normalizeIdeogram46Quality,
  validateIdeogram46ContextWindowBox,
  type Ideogram46ImageSize,
} from './ideogram46Config';

interface Ideogram46RunSettingsBase<Kind extends ImageRunKind> extends ImageRunSettings<Kind> {
  readonly imageSizeSelection: Ideogram46ImageSize;
  readonly quality: Ideogram46Quality;
  readonly background: Ideogram46Background;
  readonly enablePromptExpansion: boolean;
  readonly editPrecision: Ideogram46EditPrecision;
  readonly annotationMode: Ideogram46AnnotationMode;
  readonly contextWindow: Ideogram46ContextWindow;
  readonly contextWindowBox?: Ideogram46ContextWindowBox;
  readonly qualityOptions: Readonly<ReturnType<typeof getIdeogram46QualityOptions>>;
  readonly seed?: number;
}

export interface Ideogram46TextRunSettings extends Ideogram46RunSettingsBase<'text_to_image'> {
  readonly endpoint: typeof IDEOGRAM_46_MODEL_ID;
  readonly preserveSourceSize: false;
  readonly hasMask: false;
}

export interface Ideogram46EditRunSettings extends Ideogram46RunSettingsBase<'image_edit'> {
  readonly endpoint: typeof IDEOGRAM_46_EDIT_MODEL_ID;
  readonly preserveSourceSize: boolean;
  readonly hasMask: boolean;
}

type Ideogram46SettingsByKind = {
  text_to_image: Ideogram46TextRunSettings;
  image_edit: Ideogram46EditRunSettings;
};

export type Ideogram46RunSettings<Kind extends ImageRunKind = ImageRunKind> = Ideogram46SettingsByKind[Kind];

export interface Ideogram46RunSettingsInput<Kind extends ImageRunKind = ImageRunKind> {
  kind: Kind;
  quality?: unknown;
  editPrecision?: unknown;
  background?: unknown;
  enablePromptExpansion?: unknown;
  annotationMode?: unknown;
  contextWindow?: unknown;
  contextWindowBox?: unknown;
  hasMask?: boolean;
  sourceDimensions?: ImageDimensions;
  imageSizeSelection?: unknown;
  numImages?: unknown;
  seed?: unknown;
}

export const resolveIdeogram46RunSettings = <Kind extends ImageRunKind>(
  input: Ideogram46RunSettingsInput<Kind>,
  validation: ImageRunSettingsValidation = 'strict',
): Ideogram46RunSettings<Kind> => {
  const editPrecision = isIdeogram46EditPrecision(input.editPrecision)
    ? input.editPrecision
    : IDEOGRAM_46_DEFAULTS.ideogram46EditPrecision;
  const annotationMode = isIdeogram46AnnotationMode(input.annotationMode)
    ? input.annotationMode
    : IDEOGRAM_46_DEFAULTS.ideogram46AnnotationMode;
  const requestedContextWindow = isIdeogram46ContextWindow(input.contextWindow)
    ? input.contextWindow
    : IDEOGRAM_46_DEFAULTS.ideogram46ContextWindow;
  const requestedBackground = isIdeogram46Background(input.background)
    ? input.background
    : IDEOGRAM_46_DEFAULTS.ideogram46Background;
  const enablePromptExpansion = typeof input.enablePromptExpansion === 'boolean'
    ? input.enablePromptExpansion
    : IDEOGRAM_46_DEFAULTS.ideogram46PromptExpansion;
  const selectedSize = input.imageSizeSelection === 'default' || input.imageSizeSelection === undefined
    ? 'auto'
    : input.imageSizeSelection;
  const sizeOption = IDEOGRAM_46_IMAGE_SIZE_OPTIONS.find(option => option.value === selectedSize);
  if (!sizeOption && validation === 'strict') {
    throw new Error(englishMessage('model.status.ideogramInvalidSize'));
  }
  const normalizedSize: Ideogram46ImageSize = sizeOption?.value ?? IDEOGRAM_46_DEFAULTS.imageSizeSelection;
  const isEditing = input.kind === 'image_edit';
  const hasMask = isEditing && Boolean(input.hasMask);
  const preserveSourceSize = isEditing && (editPrecision === 'high' || hasMask);
  const effectiveImageSize: Ideogram46ImageSize = preserveSourceSize ? 'auto' : normalizedSize;
  const isOver2kSize = !preserveSourceSize && isIdeogram46Over2kSize(effectiveImageSize);
  if (validation === 'strict' && isOver2kSize && input.quality === 'very_low') {
    throw new Error(englishMessage('model.status.ideogramVeryLowSizeLimit'));
  }
  const quality = normalizeIdeogram46Quality(
    isIdeogram46Quality(input.quality) ? input.quality : IDEOGRAM_46_DEFAULTS.ideogram46Quality,
    isOver2kSize,
  );
  const effectiveBackground: Ideogram46Background = isEditing && editPrecision === 'high'
    ? 'auto'
    : requestedBackground;
  const effectiveContextWindow: Ideogram46ContextWindow = isEditing && editPrecision === 'high'
    ? requestedContextWindow
    : 'none';
  if (validation === 'strict' && effectiveContextWindow === 'auto' && !hasMask) {
    throw new Error(englishMessage('model.status.ideogramAutoContextRequiresMask'));
  }
  let normalizedBox = effectiveContextWindow === 'box'
    ? normalizeIdeogram46ContextWindowBox(input.contextWindowBox)
    : undefined;
  if (effectiveContextWindow === 'box') {
    const boxCheck = validateIdeogram46ContextWindowBox(normalizedBox, input.sourceDimensions);
    if (boxCheck.valid === false) {
      if (validation === 'strict') {
        throw new Error(englishMessage(boxCheck.reasonKey));
      }
    } else {
      normalizedBox = boxCheck.box;
    }
  }
  const numImages = resolveImageRunOutputCount(input.numImages, IDEOGRAM_46_MAX_OUTPUT_IMAGES, validation);
  const seed = typeof input.seed === 'number' && Number.isFinite(input.seed) ? Math.floor(input.seed) : undefined;
  const common = {
    imageSizeSelection: effectiveImageSize,
    quality,
    background: effectiveBackground,
    enablePromptExpansion,
    editPrecision,
    annotationMode,
    contextWindow: effectiveContextWindow,
    ...(effectiveContextWindow === 'box' && normalizedBox ? { contextWindowBox: normalizedBox } : {}),
    qualityOptions: getIdeogram46QualityOptions(isOver2kSize),
    ...(numImages !== undefined ? { numImages } : {}),
    ...(seed !== undefined ? { seed } : {}),
  };

  const settingsByKind: Ideogram46SettingsByKind = {
    text_to_image: {
      ...common,
      kind: 'text_to_image',
      endpoint: IDEOGRAM_46_MODEL_ID,
      preserveSourceSize: false,
      hasMask: false,
    },
    image_edit: {
      ...common,
      kind: 'image_edit',
      endpoint: IDEOGRAM_46_EDIT_MODEL_ID,
      preserveSourceSize,
      hasMask,
    },
  };
  return settingsByKind[input.kind];
};

export const serializeIdeogram46GenerationOptions = (
  settings: Ideogram46RunSettings,
): GenerationFalOptions => ({
  ideogram46Quality: settings.quality,
  ideogram46EditPrecision: settings.editPrecision,
  ideogram46Background: settings.background,
  ideogram46PromptExpansion: settings.enablePromptExpansion,
  ideogram46AnnotationMode: settings.annotationMode,
  ideogram46ContextWindow: settings.contextWindow,
  ...(settings.contextWindowBox ? { ideogram46ContextWindowBox: settings.contextWindowBox } : {}),
  imageSizeSelection: settings.imageSizeSelection,
  ...(settings.numImages !== undefined ? { numImages: settings.numImages } : {}),
});
