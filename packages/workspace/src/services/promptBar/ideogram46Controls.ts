import type { PromptBarControl, PromptBarRegionControl, PromptBarSelectControl } from '../../components/promptBarControls';
import { englishMessage } from '../../localization/uiMessage';
import type {
  Ideogram46AnnotationMode,
  Ideogram46Background,
  Ideogram46ContextWindow,
  Ideogram46ContextWindowBox,
  Ideogram46EditPrecision,
  Ideogram46Quality,
  ImageDimensions,
} from '../../types';
import {
  IDEOGRAM_46_ANNOTATION_MODE_OPTIONS,
  IDEOGRAM_46_BACKGROUND_OPTIONS,
  IDEOGRAM_46_CONTEXT_WINDOW_OPTIONS,
  IDEOGRAM_46_EDIT_PRECISION_OPTIONS,
  IDEOGRAM_46_IMAGE_SIZE_OPTIONS,
  IDEOGRAM_46_PROMPT_EXPANSION_OPTIONS,
  formatIdeogram46ContextWindowBox,
  parseIdeogram46ContextWindowBox,
  validateIdeogram46ContextWindowBox,
} from '../ideogram46Config';
import { resolveIdeogram46RunSettings } from '../ideogram46RunSettings';

export interface Ideogram46ControlsInput {
  isEditing: boolean;
  isLoading: boolean;
  hasMask?: boolean;
  sourceDimensions?: ImageDimensions;
  quality?: Ideogram46Quality;
  editPrecision?: Ideogram46EditPrecision;
  background?: Ideogram46Background;
  promptExpansion?: boolean;
  annotationMode?: Ideogram46AnnotationMode;
  contextWindow?: Ideogram46ContextWindow;
  contextWindowBox?: Ideogram46ContextWindowBox;
  imageSizeSelection?: string;
  onSizeChange: (value: string) => void;
  onQualityChange: (value: string, preserveSourceSize?: boolean) => void;
  onEditPrecisionChange: (value: string) => void;
  onBackgroundChange: (value: string) => void;
  onPromptExpansionChange: (value: string) => void;
  onAnnotationModeChange: (value: string) => void;
  onContextWindowChange: (value: string) => void;
  onContextWindowBoxChange: (box: Ideogram46ContextWindowBox) => void;
  onContextWindowBoxReset?: () => void;
}

export const buildIdeogram46Controls = (input: Ideogram46ControlsInput): ReadonlyArray<PromptBarControl> => {
  const settings = resolveIdeogram46RunSettings({
    kind: input.isEditing ? 'image_edit' : 'text_to_image',
    quality: input.quality,
    editPrecision: input.editPrecision,
    background: input.background,
    enablePromptExpansion: input.promptExpansion,
    annotationMode: input.annotationMode,
    contextWindow: input.contextWindow,
    contextWindowBox: input.contextWindowBox,
    hasMask: input.hasMask,
    sourceDimensions: input.sourceDimensions,
    imageSizeSelection: input.imageSizeSelection,
  }, 'restore');

  const sizeTooltip = settings.preserveSourceSize
    ? (settings.hasMask && settings.editPrecision === 'regular'
        ? { key: 'model.hint.ideogramMaskKeepSize' as const }
        : { key: 'model.hint.ideogramKeepSize' as const })
    : undefined;

  const isHighPrecisionEdit = input.isEditing && settings.editPrecision === 'high';

  const controls: PromptBarControl[] = [
    {
      id: 'fal-ideogram-46-size-select',
      prefixLabel: { key: 'model.label.size' },
      ariaLabel: { key: 'model.access.ideogramSize' },
      options: IDEOGRAM_46_IMAGE_SIZE_OPTIONS,
      value: settings.imageSizeSelection,
      onChange: input.onSizeChange,
      disabled: input.isLoading || settings.preserveSourceSize,
      ...(sizeTooltip ? { tooltip: sizeTooltip } : {}),
    } satisfies PromptBarSelectControl,
    {
      id: 'fal-ideogram-46-quality-select',
      prefixLabel: { key: 'model.label.quality' },
      ariaLabel: { key: 'model.access.ideogramQuality' },
      options: settings.qualityOptions,
      value: settings.quality,
      onChange: value => input.onQualityChange(value, settings.preserveSourceSize),
      disabled: input.isLoading,
    } satisfies PromptBarSelectControl,
    {
      id: 'fal-ideogram-46-background-select',
      prefixLabel: { key: 'model.label.background' },
      ariaLabel: { key: 'model.access.ideogramBackground' },
      options: IDEOGRAM_46_BACKGROUND_OPTIONS,
      value: settings.background,
      onChange: input.onBackgroundChange,
      disabled: input.isLoading || isHighPrecisionEdit,
      ...(isHighPrecisionEdit ? { tooltip: { key: 'model.hint.ideogramBackgroundRegularOnly' as const } } : {}),
    } satisfies PromptBarSelectControl,
  ];

  if (!input.isEditing) {
    controls.push({
      id: 'fal-ideogram-46-prompt-expansion-select',
      prefixLabel: { key: 'model.label.promptExpansion' },
      ariaLabel: { key: 'model.access.ideogramPromptExpansion' },
      options: IDEOGRAM_46_PROMPT_EXPANSION_OPTIONS,
      value: String(settings.enablePromptExpansion),
      onChange: input.onPromptExpansionChange,
      disabled: input.isLoading,
      tooltip: { key: 'model.hint.ideogramPromptExpansion' },
    } satisfies PromptBarSelectControl);
  }

  controls.push({
    id: 'fal-ideogram-46-edit-precision-select',
    prefixLabel: { key: 'model.label.precision' },
    ariaLabel: { key: 'model.access.ideogramEditPrecision' },
    options: IDEOGRAM_46_EDIT_PRECISION_OPTIONS,
    value: settings.editPrecision,
    onChange: input.onEditPrecisionChange,
    disabled: input.isLoading || !input.isEditing,
    tooltip: input.isEditing
      ? { key: 'model.hint.ideogramKeepPixels' }
      : { key: 'model.hint.ideogramSelect' },
  } satisfies PromptBarSelectControl);

  if (input.isEditing) {
    controls.push({
      id: 'fal-ideogram-46-annotation-mode-select',
      prefixLabel: { key: 'model.label.ideogramBrush' },
      ariaLabel: { key: 'model.access.ideogramAnnotationMode' },
      options: IDEOGRAM_46_ANNOTATION_MODE_OPTIONS,
      value: settings.annotationMode,
      onChange: input.onAnnotationModeChange,
      disabled: input.isLoading,
      tooltip: { key: 'model.hint.ideogramAnnotationMode' },
    } satisfies PromptBarSelectControl);
  }

  if (isHighPrecisionEdit) {
    const autoNeedsMask = settings.contextWindow === 'auto' && !settings.hasMask;
    controls.push({
      id: 'fal-ideogram-46-context-window-select',
      prefixLabel: { key: 'model.label.ideogramContextWindow' },
      ariaLabel: { key: 'model.access.ideogramContextWindow' },
      options: IDEOGRAM_46_CONTEXT_WINDOW_OPTIONS,
      value: settings.contextWindow,
      onChange: input.onContextWindowChange,
      disabled: input.isLoading,
      tooltip: { key: 'model.hint.ideogramContextWindow' },
      ...(autoNeedsMask ? { errorMessage: englishMessage('model.status.ideogramAutoContextRequiresMask') } : {}),
    } satisfies PromptBarSelectControl);

    if (settings.contextWindow === 'box') {
      const boxCheck = validateIdeogram46ContextWindowBox(settings.contextWindowBox, input.sourceDimensions);
      const validBox = boxCheck.valid ? boxCheck.box : undefined;
      const value = validBox ? formatIdeogram46ContextWindowBox(validBox) : '';
      const displayLabel = validBox
        ? {
            key: 'model.label.ideogramBoxDimensions' as const,
            values: { width: validBox.xMax - validBox.xMin, height: validBox.yMax - validBox.yMin },
          }
        : { key: 'model.label.ideogramBoxUnset' as const };
      const accepts = input.sourceDimensions
        ? `xMin, yMin, xMax, yMax in source pixels inside ${Math.floor(input.sourceDimensions.width)}x${Math.floor(input.sourceDimensions.height)} (min 256px per side, max 4194304px area, ratio within 1:6 to 6:1)`
        : 'xMin, yMin, xMax, yMax in source pixels (min 256px per side, max 4194304px area, ratio within 1:6 to 6:1)';

      controls.push({
        kind: 'region',
        id: 'fal-ideogram-46-context-window-box',
        prefixLabel: { key: 'model.label.ideogramContextBox' },
        ariaLabel: { key: 'model.access.ideogramContextBox' },
        value,
        displayLabel,
        accepts,
        parse: raw => {
          const parsed = parseIdeogram46ContextWindowBox(raw);
          if (!parsed) return null;
          const validated = validateIdeogram46ContextWindowBox(parsed, input.sourceDimensions);
          return validated.valid ? formatIdeogram46ContextWindowBox(validated.box) : null;
        },
        onChange: raw => {
          const parsed = parseIdeogram46ContextWindowBox(raw);
          if (!parsed) return;
          const validated = validateIdeogram46ContextWindowBox(parsed, input.sourceDimensions);
          if (validated.valid) input.onContextWindowBoxChange(validated.box);
        },
        ...(input.onContextWindowBoxReset ? { onReset: input.onContextWindowBoxReset, resetLabel: { key: 'model.label.reset' as const } } : {}),
        disabled: input.isLoading,
        tooltip: { key: 'model.hint.ideogramContextBox' },
        ...(boxCheck.valid === false ? { errorMessage: englishMessage(boxCheck.reasonKey) } : {}),
      } satisfies PromptBarRegionControl);
    }
  }

  return controls;
};
