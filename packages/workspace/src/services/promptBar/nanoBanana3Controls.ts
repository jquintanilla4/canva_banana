import type {
  PromptBarControl,
  PromptBarControlOption,
  PromptBarPopoverField,
  PromptBarSelectControl,
  PromptBarSettingsPopoverControl,
} from '../../components/promptBarControls';
import { englishMessage, renderUiMessage } from '../../localization/uiMessage';
import {
  getNanoBanana3EffectiveOutputFormat,
  isNanoBanana3AnnotationMode,
  isNanoBanana3AspectRatio,
  isNanoBanana3Background,
  isNanoBanana3LayerCount,
  isNanoBanana3Mode,
  isNanoBanana3OutputFormat,
  isNanoBanana3PerceptionTask,
  isNanoBanana3Resolution,
  isNanoBanana3SegmentPlacement,
  isNanoBanana3ThinkingLevel,
  isNanoBanana3VideoRoute,
  NANO_BANANA_3_ANNOTATION_MODE_OPTIONS,
  NANO_BANANA_3_ASPECT_RATIO_OPTIONS,
  NANO_BANANA_3_BACKGROUND_OPTIONS,
  NANO_BANANA_3_MAX_SEGMENT_OBJECTS,
  NANO_BANANA_3_MODE_OPTIONS,
  NANO_BANANA_3_NUM_LAYERS_OPTIONS,
  NANO_BANANA_3_OUTPUT_FORMAT_OPTIONS,
  NANO_BANANA_3_PERCEPTION_TASK_OPTIONS,
  NANO_BANANA_3_RESOLUTION_OPTIONS,
  NANO_BANANA_3_SEGMENT_PLACEMENT_OPTIONS,
  NANO_BANANA_3_THINKING_LEVEL_OPTIONS,
  NANO_BANANA_3_UPSAMPLE_RESOLUTION_OPTIONS,
  normalizeNanoBanana3ResolutionForMode,
  parseNanoBanana3List,
  resolveNanoBanana3Settings,
  transitionNanoBanana3Mode,
  validateNanoBanana3LayerDescriptions,
  validateNanoBanana3SegmentObjects,
  validateNanoBanana3VideoUrl,
  type NanoBanana3Settings,
} from '../nanoBanana3Config';

export interface NanoBanana3ControlsInput {
  settings: NanoBanana3Settings;
  isEditing: boolean;
  hasCanvasVideo: boolean;
  isLoading: boolean;
  onSettingsChange: (next: NanoBanana3Settings) => void;
}

const TOGGLE_OPTIONS: ReadonlyArray<PromptBarControlOption> = [
  { value: 'true', label: 'ON' },
  { value: 'false', label: 'OFF' },
];

const parseAllowedOption = (options: ReadonlyArray<PromptBarControlOption>) => (value: string) => (
  options.find(option => option.value === value && !option.disabled)?.value ?? null
);

const buildAdvancedFields = (
  settings: NanoBanana3Settings,
  isVideoRoute: boolean,
  hasCanvasVideo: boolean,
  patch: (partial: Partial<NanoBanana3Settings>) => void,
): { fields: PromptBarPopoverField[]; onReset: () => void } => {
  const systemPrompt: PromptBarPopoverField = {
    kind: 'textarea',
    id: 'fal-nano-banana-3-system-prompt',
    label: { key: 'model.label.nb3SystemPrompt' },
    hint: { key: 'model.hint.nb3SystemPrompt' },
    placeholder: { key: 'model.hint.nb3SystemPromptPlaceholder' },
    value: settings.systemPrompt,
    defaultValue: '',
    rows: 2,
    accepts: 'optional system instruction text, or empty string to clear',
    parse: value => value.trim(),
    onChange: value => patch({ systemPrompt: value }),
  };
  if (settings.mode === 'svg') {
    return { fields: [systemPrompt], onReset: () => patch({ systemPrompt: '' }) };
  }
  if (settings.mode === 'create') {
    const transparentLocksPng = !isVideoRoute && settings.background === 'transparent';
    const formatOptions: ReadonlyArray<PromptBarControlOption> = NANO_BANANA_3_OUTPUT_FORMAT_OPTIONS.map(option => ({
      ...option,
      ...(transparentLocksPng && option.value !== 'png' ? { disabled: true } : {}),
    }));
    const videoUrlCheck = hasCanvasVideo
      ? { valid: true as const, url: '' }
      : validateNanoBanana3VideoUrl(settings.videoUrl);
    const fields: PromptBarPopoverField[] = [
      {
        kind: 'segmented',
        id: 'fal-nano-banana-3-output-format',
        label: { key: 'model.label.format' },
        ...(transparentLocksPng ? { hint: { key: 'model.hint.nb3TransparentRequiresPng' as const } } : {}),
        value: getNanoBanana3EffectiveOutputFormat(settings, isVideoRoute),
        defaultValue: 'png',
        options: formatOptions,
        disabled: transparentLocksPng,
        parse: parseAllowedOption(formatOptions),
        onChange: value => {
          if (isNanoBanana3OutputFormat(value)) patch({ outputFormat: value });
        },
      },
      {
        kind: 'toggle',
        id: 'fal-nano-banana-3-web-search',
        label: { key: 'model.label.webSearch' },
        hint: { key: 'model.hint.nb3WebSearch' },
        value: settings.webSearch ? 'true' : 'false',
        defaultValue: 'false',
        options: TOGGLE_OPTIONS,
        parse: parseAllowedOption(TOGGLE_OPTIONS),
        onChange: value => patch({ webSearch: value === 'true' }),
      },
      ...(!isVideoRoute ? [{
        kind: 'toggle' as const,
        id: 'fal-nano-banana-3-image-search',
        label: { key: 'model.label.nb3ImageSearch' as const },
        hint: { key: 'model.hint.nb3ImageSearch' as const },
        value: settings.imageSearch ? 'true' : 'false',
        defaultValue: 'false',
        options: TOGGLE_OPTIONS,
        parse: parseAllowedOption(TOGGLE_OPTIONS),
        onChange: (value: string) => patch({ imageSearch: value === 'true' }),
      }] : []),
      systemPrompt,
      {
        kind: 'text',
        id: 'fal-nano-banana-3-video-url',
        label: { key: 'model.label.nb3VideoUrl' },
        hint: { key: hasCanvasVideo ? 'model.hint.nb3VideoUrlCanvasActive' : 'model.hint.nb3VideoUrl' },
        placeholder: { key: 'model.hint.nb3VideoUrlPlaceholder' },
        value: settings.videoUrl,
        defaultValue: '',
        disabled: hasCanvasVideo,
        inputType: 'url',
        accepts: 'a valid http:// or https:// video or YouTube URL, or empty string to clear',
        ...(videoUrlCheck.valid === false ? { error: { key: videoUrlCheck.reasonKey } } : {}),
        parse: value => {
          const check = validateNanoBanana3VideoUrl(value);
          return check.valid ? check.url : null;
        },
        onChange: value => patch({ videoUrl: value }),
      },
    ];
    return {
      fields,
      onReset: () => patch({ outputFormat: 'png', webSearch: false, imageSearch: false, systemPrompt: '', videoUrl: '' }),
    };
  }

  if (settings.mode === 'segment') {
    const check = validateNanoBanana3SegmentObjects(settings.segmentObjects);
    return {
      fields: [{
        kind: 'textarea',
        id: 'fal-nano-banana-3-segment-objects',
        label: { key: 'model.label.nb3SegmentObjects' },
        hint: { key: 'model.hint.nb3SegmentObjects' },
        placeholder: { key: 'model.hint.nb3SegmentObjectsPlaceholder' },
        value: settings.segmentObjects,
        defaultValue: '',
        rows: 4,
        accepts: `up to ${NANO_BANANA_3_MAX_SEGMENT_OBJECTS} object descriptions separated by commas or newlines, or empty string to clear`,
        ...(check.valid === false ? { error: { key: check.reasonKey, values: { max: NANO_BANANA_3_MAX_SEGMENT_OBJECTS } } } : {}),
        parse: value => {
          const parsed = validateNanoBanana3SegmentObjects(value);
          return parsed.valid ? value.trim() : null;
        },
        onChange: value => patch({ segmentObjects: value }),
      }],
      onReset: () => patch({ segmentObjects: '' }),
    };
  }

  if (settings.mode === 'layers') {
    const check = validateNanoBanana3LayerDescriptions(settings.layerDescriptions);
    return {
      fields: [{
        kind: 'textarea',
        id: 'fal-nano-banana-3-layer-descriptions',
        label: { key: 'model.label.nb3LayerDescriptions' },
        hint: { key: 'model.hint.nb3LayerDescriptions' },
        placeholder: { key: 'model.hint.nb3LayerDescriptionsPlaceholder' },
        value: settings.layerDescriptions,
        defaultValue: '',
        rows: 4,
        accepts: '3 to 6 ordered layer descriptions separated by newlines or commas (starting with Layer 0 background), or empty string to clear',
        ...(check.valid === false ? { error: { key: check.reasonKey } } : {}),
        parse: value => {
          const parsed = validateNanoBanana3LayerDescriptions(value);
          return parsed.valid ? value.trim() : null;
        },
        onChange: value => patch({ layerDescriptions: value }),
      }],
      onReset: () => patch({ layerDescriptions: '' }),
    };
  }

  if (settings.mode === 'perception' && settings.perceptionTask === 'instance_segmentation') {
    return {
      fields: [{
        kind: 'text',
        id: 'fal-nano-banana-3-perception-target',
        label: { key: 'model.label.nb3PerceptionTarget' },
        hint: { key: 'model.hint.nb3PerceptionTarget' },
        placeholder: { key: 'model.hint.nb3PerceptionTargetPlaceholder' },
        value: settings.perceptionTarget,
        defaultValue: '',
        accepts: 'object category for instance segmentation (such as car or person), or empty string to clear',
        parse: value => value.trim(),
        onChange: value => patch({ perceptionTarget: value }),
      }],
      onReset: () => patch({ perceptionTarget: '' }),
    };
  }

  return { fields: [], onReset: () => undefined };
};

export const buildNanoBanana3Controls = ({
  settings: rawSettings,
  isEditing,
  hasCanvasVideo,
  isLoading,
  onSettingsChange,
}: NanoBanana3ControlsInput): ReadonlyArray<PromptBarControl> => {
  const settings = resolveNanoBanana3Settings(rawSettings);
  const patch = (partial: Partial<NanoBanana3Settings>) => onSettingsChange({ ...settings, ...partial });
  const isVideoRoute = isNanoBanana3VideoRoute(settings, hasCanvasVideo);

  const controls: PromptBarControl[] = [
    {
      id: 'fal-nano-banana-3-mode-select',
      prefixLabel: { key: 'model.label.nb3Mode' },
      ariaLabel: { key: 'model.access.nb3Mode' },
      options: NANO_BANANA_3_MODE_OPTIONS,
      value: settings.mode,
      onChange: value => {
        if (isNanoBanana3Mode(value)) onSettingsChange(transitionNanoBanana3Mode(settings, value));
      },
      disabled: isLoading,
    } satisfies PromptBarSelectControl,
  ];

  if (settings.mode === 'upsample') {
    controls.push(
      {
        id: 'fal-nano-banana-3-resolution-select',
        ariaLabel: { key: 'model.access.nb3Resolution' },
        options: NANO_BANANA_3_UPSAMPLE_RESOLUTION_OPTIONS,
        value: normalizeNanoBanana3ResolutionForMode('upsample', settings.resolution),
        onChange: value => {
          if (isNanoBanana3Resolution(value)) patch({ resolution: value });
        },
        disabled: isLoading,
        tooltip: { key: 'model.hint.nb3UpsampleResolution' },
      } satisfies PromptBarSelectControl,
      {
        id: 'fal-nano-banana-3-output-format-select',
        prefixLabel: { key: 'model.label.format' },
        ariaLabel: { key: 'model.access.nb3OutputFormat' },
        options: NANO_BANANA_3_OUTPUT_FORMAT_OPTIONS,
        value: settings.outputFormat,
        onChange: value => {
          if (isNanoBanana3OutputFormat(value)) patch({ outputFormat: value });
        },
        disabled: isLoading,
      } satisfies PromptBarSelectControl,
    );
    return controls;
  }

  if (settings.mode === 'segment') {
    controls.push({
      id: 'fal-nano-banana-3-segment-placement-select',
      prefixLabel: { key: 'model.label.nb3Placement' },
      ariaLabel: { key: 'model.access.nb3Placement' },
      options: NANO_BANANA_3_SEGMENT_PLACEMENT_OPTIONS,
      value: settings.segmentPlacement,
      onChange: value => {
        if (isNanoBanana3SegmentPlacement(value)) patch({ segmentPlacement: value });
      },
      disabled: isLoading,
    } satisfies PromptBarSelectControl);
  }

  if (settings.mode === 'layers') {
    const hasCustomLayers = parseNanoBanana3List(settings.layerDescriptions).length > 0;
    controls.push({
      id: 'fal-nano-banana-3-num-layers-select',
      prefixLabel: { key: 'model.label.nb3Layers' },
      ariaLabel: { key: 'model.access.nb3Layers' },
      options: NANO_BANANA_3_NUM_LAYERS_OPTIONS,
      value: String(settings.numLayers),
      onChange: value => {
        const parsed = Number(value);
        if (isNanoBanana3LayerCount(parsed)) patch({ numLayers: parsed });
      },
      disabled: isLoading || hasCustomLayers,
      ...(hasCustomLayers ? { tooltip: { key: 'model.hint.nb3LayersOverridden' as const } } : {}),
    } satisfies PromptBarSelectControl);
  }

  if (settings.mode === 'perception') {
    controls.push({
      id: 'fal-nano-banana-3-perception-task-select',
      prefixLabel: { key: 'model.label.nb3Task' },
      ariaLabel: { key: 'model.access.nb3Task' },
      options: NANO_BANANA_3_PERCEPTION_TASK_OPTIONS,
      value: settings.perceptionTask,
      onChange: value => {
        if (isNanoBanana3PerceptionTask(value)) patch({ perceptionTask: value });
      },
      disabled: isLoading,
    } satisfies PromptBarSelectControl);
  }

  controls.push(
    {
      id: 'fal-nano-banana-3-aspect-ratio-select',
      ariaLabel: { key: 'model.access.nb3AspectRatio' },
      options: NANO_BANANA_3_ASPECT_RATIO_OPTIONS,
      value: settings.aspectRatio,
      onChange: value => {
        if (isNanoBanana3AspectRatio(value)) patch({ aspectRatio: value });
      },
      disabled: isLoading,
    } satisfies PromptBarSelectControl,
    {
      id: 'fal-nano-banana-3-resolution-select',
      ariaLabel: { key: 'model.access.nb3Resolution' },
      options: NANO_BANANA_3_RESOLUTION_OPTIONS,
      value: settings.resolution,
      onChange: value => {
        if (isNanoBanana3Resolution(value)) patch({ resolution: value });
      },
      disabled: isLoading,
      ...(settings.mode === 'create' && settings.resolution === '8K' ? { tooltip: { key: 'model.hint.nb3Resolution8k' as const } } : {}),
    } satisfies PromptBarSelectControl,
    {
      id: 'fal-nano-banana-3-thinking-level-select',
      prefixLabel: { key: 'model.label.thinking' },
      ariaLabel: { key: 'model.access.nb3ThinkingLevel' },
      options: NANO_BANANA_3_THINKING_LEVEL_OPTIONS,
      value: settings.thinkingLevel,
      onChange: value => {
        if (isNanoBanana3ThinkingLevel(value)) patch({ thinkingLevel: value });
      },
      disabled: isLoading,
    } satisfies PromptBarSelectControl,
  );

  if (settings.mode === 'create' && !isVideoRoute) {
    controls.push({
      id: 'fal-nano-banana-3-background-select',
      prefixLabel: { key: 'model.label.background' },
      ariaLabel: { key: 'model.access.nb3Background' },
      options: NANO_BANANA_3_BACKGROUND_OPTIONS,
      value: settings.background,
      onChange: value => {
        if (isNanoBanana3Background(value)) patch({ background: value });
      },
      disabled: isLoading,
      ...(settings.background === 'transparent' ? { tooltip: { key: 'model.hint.nb3TransparentRequiresPng' as const } } : {}),
    } satisfies PromptBarSelectControl);
  }

  if (settings.mode === 'create' && isEditing && !isVideoRoute) {
    controls.push({
      id: 'fal-nano-banana-3-annotation-mode-select',
      prefixLabel: { key: 'model.label.ideogramBrush' },
      ariaLabel: { key: 'model.access.nb3AnnotationMode' },
      options: NANO_BANANA_3_ANNOTATION_MODE_OPTIONS,
      value: settings.annotationMode,
      onChange: value => {
        if (isNanoBanana3AnnotationMode(value)) patch({ annotationMode: value });
      },
      disabled: isLoading,
      tooltip: { key: 'model.hint.nb3AnnotationMode' },
    } satisfies PromptBarSelectControl);
  }

  const { fields, onReset } = buildAdvancedFields(settings, isVideoRoute, hasCanvasVideo, patch);
  if (fields.length > 0) {
    const firstError = fields.find(field => field.error)?.error;
    controls.push({
      kind: 'settings-popover',
      id: 'fal-nano-banana-3-advanced-settings',
      label: { key: 'model.label.nb3Advanced' },
      ariaLabel: { key: 'model.access.nb3Advanced' },
      fields,
      onReset,
      disabled: isLoading,
      ...(firstError ? { errorMessage: renderUiMessage(firstError, englishMessage) } : {}),
    } satisfies PromptBarSettingsPopoverControl);
  }

  return controls;
};
