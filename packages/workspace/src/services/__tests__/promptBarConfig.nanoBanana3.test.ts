import { describe, expect, it, vi } from 'vitest';
import { Tool } from '../../types';
import { NANO_BANANA_3_DEFAULTS, NANO_BANANA_3_MODEL_ID, type NanoBanana3Settings } from '../nanoBanana3Config';
import { buildNanoBanana3Controls } from '../promptBar/nanoBanana3Controls';
import { buildPromptBarModelControls, type PromptBarControlsInput } from '../promptBarConfig';
import { useGenerationGuards, type GenerationGuardsArgs } from '../../hooks/useGenerationGuards';
import { UPSCALE_MODEL_HIGHLIGHT_COLOR } from '../modelConfig';
import { getModelUiCapabilities } from '../modelCapabilities';

const source = (naturalWidth = 1024, naturalHeight = 1024) => ({
  width: 256, height: 256, naturalWidth, naturalHeight,
});

const baseGuardArgs = (overrides: Partial<GenerationGuardsArgs> = {}): GenerationGuardsArgs => ({
  apiProvider: 'fal',
  appMode: 'CANVAS',
  tool: Tool.SELECTION,
  prompt: '',
  isKlingO3EditMode: false,
  hasSourceVideo: false,
  hasSourceAudio: false,
  isVideoMode: false,
  isUpscaleModel: false,
  isNanoBananaModel: false,
  isGrokModel: false,
  isGrokImagineVideoModel: false,
  isKlingVideoModel: false,
  isKlingO3VideoModel: false,
  isKlingV3ControlVideoModel: false,
  isVeo31VideoModel: false,
  isSeedance2VideoModel: false,
  seedance2Variant: 'smart',
  seedance2ReferenceAssetCount: 0,
  veo31Variant: 'i2v-fflf',
  falModelId: NANO_BANANA_3_MODEL_ID,
  falNumImages: 1,
  activePrimaryImage: null,
  primarySelectionMediaType: null,
  hasSelectedStillImage: false,
  selectedMediaCount: 0,
  selectedStillImageCount: 0,
  nanoBanana3: NANO_BANANA_3_DEFAULTS,
  ...overrides,
});

describe('NanoBanana 3 prompt bar controls, capabilities, and ghost-text hints', () => {
  it('exposes mode-specific inline controls and Advanced popover', () => {
    const onSettingsChange = vi.fn();
    const createControls = buildNanoBanana3Controls({
      settings: NANO_BANANA_3_DEFAULTS,
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(createControls.map(control => control.id)).toEqual([
      'fal-nano-banana-3-mode-select',
      'fal-nano-banana-3-svg-select',
      'fal-nano-banana-3-aspect-ratio-select',
      'fal-nano-banana-3-resolution-select',
      'fal-nano-banana-3-thinking-level-select',
      'fal-nano-banana-3-background-select',
      'fal-nano-banana-3-annotation-mode-select',
      'fal-nano-banana-3-output-format',
      'fal-nano-banana-3-advanced-settings',
    ]);

    const upsampleControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '1K' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(upsampleControls.map(control => control.id)).toEqual([
      'fal-nano-banana-3-mode-select',
      'fal-nano-banana-3-resolution-select',
      'fal-nano-banana-3-output-format-select',
    ]);
    expect(upsampleControls[0]).toMatchObject({
      value: 'upsample',
      options: expect.arrayContaining([
        expect.objectContaining({ value: 'upsample', label: 'Upscale', highlightColor: UPSCALE_MODEL_HIGHLIGHT_COLOR }),
      ]),
    });
    expect(upsampleControls[1]).toMatchObject({ value: '2K' });

    const segmentControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'segment' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(segmentControls.map(control => control.id)).toContain('fal-nano-banana-3-segment-placement-select');
    expect(segmentControls.map(control => control.id)).not.toContain('fal-nano-banana-3-advanced-settings');

    const layersControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'layers' },
      prompt: 'bg\nfg1\nfg2',
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(layersControls[0]).toMatchObject({
      value: 'layers',
      options: expect.arrayContaining([
        expect.objectContaining({ value: 'layers', label: 'Layerize', labelKey: 'model.option.nb3ModeLayers' }),
      ]),
    });
    expect(layersControls.map(control => control.id)).not.toContain('fal-nano-banana-3-advanced-settings');
    expect(layersControls.find(control => control.id === 'fal-nano-banana-3-num-layers-select')).toMatchObject({ disabled: true, value: '3' });

    const perceptionDepthControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'perception', perceptionTask: 'metric_depth' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(perceptionDepthControls.map(control => control.id)).not.toContain('fal-nano-banana-3-advanced-settings');
  });

  it.each([
    { editing: false, video: false, background: 'auto', locked: false },
    { editing: true, video: false, background: 'transparent', locked: true },
    { editing: false, video: true, background: 'transparent', locked: false },
  ] as const)('places format and count before Advanced for %o', ({ editing, video, background, locked }) => {
    const onChange = vi.fn();
    const input: Partial<PromptBarControlsInput> = {
      apiProvider: 'fal', falModelId: NANO_BANANA_3_MODEL_ID, falModelMode: 'image', isVideoMode: false, isLoading: false,
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, outputFormat: 'jpeg', background },
      nanoBanana3IsEditing: editing, nanoBanana3HasCanvasVideo: video, falNumImages: 2, onNanoBanana3Change: onChange,
    };
    const controls = buildPromptBarModelControls(input as PromptBarControlsInput) ?? [];
    const [format, count, advanced] = controls.slice(-3);
    expect(format).toMatchObject({ id: 'fal-nano-banana-3-output-format', value: locked ? 'png' : 'jpeg', disabled: locked });
    expect(count).toMatchObject({ id: 'fal-num-images-select', value: '2' });
    expect(advanced.id).toBe('fal-nano-banana-3-advanced-settings');
    if (!('options' in format)) throw new Error('Missing output format picker');
    format.onChange('webp');
    if (locked) expect(onChange).not.toHaveBeenCalled();
    else expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ outputFormat: 'webp' }));
  });

  it.each(['segment', 'layers'] as const)('explains and checks one entry per line for %s', mode => {
    const nanoBanana3 = { ...NANO_BANANA_3_DEFAULTS, mode };
    const selected = { activePrimaryImage: { id: 'img-1' }, selectedMediaCount: 1, selectedStillImageCount: 1 };
    const useListGuards = (prompt: string) => useGenerationGuards(baseGuardArgs({ ...selected, nanoBanana3, prompt }));
    expect(useGenerationGuards(baseGuardArgs({ nanoBanana3 })).promptPlaceholderText).toContain('one per line');
    expect(useListGuards('').promptPlaceholderText).toContain('one per line');
    expect(useListGuards('a, b, c').submitDisabled).toBe(false);
    expect(useListGuards('a\nb').submitDisabled).toBe(mode === 'layers');
    expect(useListGuards('a\n\n b\n c').submitDisabled).toBe(false);
    const limit = mode === 'layers' ? 6 : 10;
    expect(useListGuards(Array(limit).fill('object').join('\n')).submitDisabled).toBe(false);
    expect(useListGuards(Array(limit + 1).fill('object').join('\n')).submitDisabled).toBe(true);
  });

  it('keeps instance segmentation in the prompt bar', () => {
    const settings = { ...NANO_BANANA_3_DEFAULTS, mode: 'perception', perceptionTask: 'instance_segmentation' } as const;
    const controls = buildNanoBanana3Controls({
      settings, isEditing: true, hasCanvasVideo: false, isLoading: false, onSettingsChange: vi.fn(),
    });
    expect(controls.map(control => control.id)).not.toContain('fal-nano-banana-3-advanced-settings');
    const guard = useGenerationGuards(baseGuardArgs({
      nanoBanana3: settings, activePrimaryImage: { id: 'img-1' }, selectedMediaCount: 1, selectedStillImageCount: 1,
    }));
    expect(guard.promptPlaceholderText).toContain('first line');
  });

  it('switches SVG output within Create / Edit without losing image settings', () => {
    const original: NanoBanana3Settings = { ...NANO_BANANA_3_DEFAULTS, outputFormat: 'jpeg', systemPrompt: 'Warm tones', resolution: '2K' };
    let settings = original;
    const controls = (isLoading = false) => buildNanoBanana3Controls({
      settings, isEditing: true, hasCanvasVideo: false, isLoading, onSettingsChange: next => { settings = next; },
    });
    const select = (name: string) => {
      const control = controls().find(item => item.id === `fal-nano-banana-3-${name}-select`);
      if (!control || !('options' in control)) throw new Error(`Missing ${name} picker`);
      return control;
    };
    expect(select('mode').options.map(option => option.value)).toEqual(['create', 'layers', 'perception', 'segment', 'upsample']);
    expect(select('svg').value).toBe('off');
    select('svg').onChange('on');
    expect(settings).toEqual({ ...original, mode: 'svg' });
    expect(controls().some(control => control.id.includes('output-format'))).toBe(false);
    expect(select('mode').value).toBe('create');
    expect(select('svg').value).toBe('on');
    expect(controls(true)[1]).toMatchObject({ disabled: true });
    select('mode').onChange('create');
    expect(settings.mode).toBe('svg');
    select('svg').onChange('off');
    expect(settings).toEqual(original);
    expect(select('background').value).toBe(original.background);
    select('mode').onChange('layers');
    expect(controls().some(control => control.id === 'fal-nano-banana-3-svg-select')).toBe(false);
    expect(select('num-layers').value).toBe(String(original.numLayers));
  });

  it('provides tailored ghost-text hints and validation across every NanoBanana 3 mode', () => {
    const createEmpty = useGenerationGuards(baseGuardArgs());
    expect(createEmpty.promptPlaceholderText).toContain('Turn on SVG for editable vector layers. Switch Mode for Layerize, Perception, Segment, or Upscale');
    expect(createEmpty.submitDisabled).toBe(true);

    const editMask = useGenerationGuards(baseGuardArgs({
      activePrimaryImage: { id: 'img-1' },
      primarySelectionMediaType: 'image',
      hasSelectedStillImage: true,
      selectedMediaCount: 1,
      selectedStillImageCount: 1,
      appMode: 'ANNOTATE',
      tool: Tool.ANNOTATE,
      prompt: 'Add snow',
    }));
    expect(editMask.promptPlaceholderText).toContain('Paint the area to edit');
    expect(editMask.submitDisabled).toBe(false);

    const videoRoute = useGenerationGuards(baseGuardArgs({
      hasSourceVideo: true,
      primarySelectionMediaType: 'video',
      selectedMediaCount: 1,
      prompt: 'Poster frame',
    }));
    expect(videoRoute.promptPlaceholderText).toContain('from this video');
    expect(videoRoute.submitDisabled).toBe(false);

    const upsampleReady = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '4K' },
      activePrimaryImage: { id: 'img-1' },
      selectedMediaCount: 3,
      selectedStillImageCount: 3,
      nanoBanana3StillInputs: [source(), source(), source()],
    }));
    expect(upsampleReady.disablePromptInput).toBe(true);
    expect(upsampleReady.submitDisabled).toBe(false);
    expect(upsampleReady.promptPlaceholderText).toContain('Ready to upscale 3 image(s) to 4K');

    const segmentMarked = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'segment' },
      activePrimaryImage: { id: 'img-1' },
      selectedMediaCount: 1,
      selectedStillImageCount: 1,
      nanoBanana3HasStrokes: true,
    }));
    expect(segmentMarked.submitDisabled).toBe(false);
    expect(segmentMarked.promptPlaceholderText).toContain('marked area');

    const layersReady = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'layers' },
      activePrimaryImage: { id: 'img-1' },
      selectedMediaCount: 1,
      selectedStillImageCount: 1,
    }));
    expect(layersReady.submitDisabled).toBe(false);
    expect(layersReady.promptPlaceholderText).toContain('3–6 layers, one per line, background first');

    const layersTooMany = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'layers' },
      activePrimaryImage: { id: 'img-1' },
      selectedMediaCount: 2,
      selectedStillImageCount: 2,
    }));
    expect(layersTooMany.submitDisabled).toBe(true);
    expect(layersTooMany.submitDisabledReason).toContain('single still image');

    const perceptionReady = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'perception', perceptionTask: 'surface_normals' } as NanoBanana3Settings,
      activePrimaryImage: { id: 'img-1' },
      selectedMediaCount: 1,
      selectedStillImageCount: 1,
    }));
    expect(perceptionReady.submitDisabled).toBe(false);
    expect(perceptionReady.promptPlaceholderText).toContain('steering notes');

    const editTooMany = useGenerationGuards(baseGuardArgs({
      activePrimaryImage: { id: 'img-1' },
      primarySelectionMediaType: 'image',
      hasSelectedStillImage: true,
      selectedMediaCount: 15,
      selectedStillImageCount: 15,
      nanoBanana3StillInputs: Array.from({ length: 15 }, () => source()),
      prompt: 'Blend all of them',
    }));
    expect(editTooMany.submitDisabled).toBe(true);
    expect(editTooMany.submitDisabledReason).toContain('14');

    const canvasVideoWithStaleInvalidUrl = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, videoUrl: 'ftp://stale-invalid' },
      hasSourceVideo: true,
      primarySelectionMediaType: 'video',
      selectedMediaCount: 1,
      tool: Tool.PAN,
      prompt: 'Key art from clip',
    }));
    expect(canvasVideoWithStaleInvalidUrl.submitDisabled).toBe(false);

    const upsampleWithPanTool = useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '4K' },
      activePrimaryImage: { id: 'img-1' },
      primarySelectionMediaType: 'image',
      selectedMediaCount: 1,
      selectedStillImageCount: 1,
      nanoBanana3StillInputs: [source()],
      tool: Tool.PAN,
    }));
    expect(upsampleWithPanTool.submitDisabled).toBe(false);
  });

  it.each(['upsample', 'segment', 'layers', 'svg', 'perception'] as const)(
    'shows only the placeholder for an empty %s prompt bar and keeps the assistant informed',
    mode => {
      const guards = useGenerationGuards(baseGuardArgs({ nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode } }));
      expect(guards.promptPlaceholderText).toMatch(/^(Select|Describe)/);
      expect(guards.submitDisabled).toBe(true);
      expect(guards.submitDisabledReason).toBeNull();
      expect(guards.generationBlockedReason).toBeTruthy();
    },
  );

  it('keeps Segment guidance visible when the placeholder is covered by text', () => {
    const nanoBanana3 = { ...NANO_BANANA_3_DEFAULTS, mode: 'segment' } as const;
    const typed = useGenerationGuards(baseGuardArgs({ nanoBanana3, prompt: 'cat' }));
    expect(typed.submitDisabledReason).toContain('Select a still image');
    const selected = useGenerationGuards(baseGuardArgs({
      nanoBanana3, activePrimaryImage: { id: 'img-1' }, selectedMediaCount: 1, selectedStillImageCount: 1,
    }));
    expect(selected.submitDisabled).toBe(true);
    expect(selected.promptPlaceholderText).toContain('Describe what to cut out');
    expect(selected.submitDisabledReason).toBeNull();
    expect(selected.generationBlockedReason).toContain('Describe the object');
  });

  it('validates 8K against every original source size, including wide inputs', () => {
    const useUpsampleGuards = (...inputs: ReturnType<typeof source>[]) => useGenerationGuards(baseGuardArgs({
      nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '8K' },
      nanoBanana3StillInputs: inputs,
      selectedMediaCount: inputs.length,
      selectedStillImageCount: inputs.length,
    }));
    expect(useUpsampleGuards(source(2048, 2048), source(1920, 1080))).toMatchObject({
      submitDisabled: true, submitDisabledReason: expect.stringContaining('2K first'),
      promptPlaceholderText: expect.stringContaining('2K or 4K'),
    });
    expect(useUpsampleGuards(source(256, 256)).submitDisabled).toBe(true);
    expect(useUpsampleGuards(source(2048, 2048), source(2720, 1530), source(512, 4096)).submitDisabled).toBe(false);
  });

  it('offers only supported SVG settings and validates prompts and references', () => {
    const settings: NanoBanana3Settings = { ...NANO_BANANA_3_DEFAULTS, mode: 'svg', videoUrl: 'invalid' };
    const controls = buildNanoBanana3Controls({
      settings, isEditing: true, hasCanvasVideo: false, isLoading: false, onSettingsChange: vi.fn(),
    });
    expect(controls.map(item => item.id)).toEqual(['mode-select', 'svg-select', 'aspect-ratio-select', 'resolution-select',
      'thinking-level-select', 'advanced-settings'].map(name => 'fal-nano-banana-3-' + name));
    expect(controls.at(-1)).toMatchObject({ fields: [{ id: 'fal-nano-banana-3-system-prompt' }] });
    const useSvgGuards = (prompt: string, overrides: Partial<GenerationGuardsArgs> = {}) =>
      useGenerationGuards(baseGuardArgs({ nanoBanana3: settings, prompt, ...overrides }));
    expect(useSvgGuards('  hi ')).toMatchObject({ submitDisabled: true, submitDisabledReason: expect.stringContaining('50,000') });
    expect(useSvgGuards('', { nanoBanana3: { ...settings, systemPrompt: 'a'.repeat(50001) } }).submitDisabledReason).toContain('50,000');
    expect(useSvgGuards('A poster')).toMatchObject({ submitDisabled: false, promptPlaceholderText: expect.stringContaining('SVG') });
    expect(useSvgGuards('A poster', { selectedMediaCount: 1, selectedStillImageCount: 0 }).submitDisabled).toBe(true);
    expect(useSvgGuards('A poster', { selectedMediaCount: 15, selectedStillImageCount: 15 }).submitDisabled).toBe(true);
    expect(useSvgGuards('A poster', { selectedMediaCount: 14, selectedStillImageCount: 14 }).submitDisabled).toBe(false);
  });

  it('enables annotate only for create and segment modes and camera settings only for create mode', () => {
    expect(getModelUiCapabilities(NANO_BANANA_3_MODEL_ID, { nanoBanana3Mode: 'create' })).toMatchObject({
      supportsAnnotate: true,
      supportsCameraSettings: true,
    });
    expect(getModelUiCapabilities(NANO_BANANA_3_MODEL_ID, { nanoBanana3Mode: 'segment' })).toMatchObject({
      supportsAnnotate: true,
      supportsCameraSettings: false,
    });
    expect(getModelUiCapabilities(NANO_BANANA_3_MODEL_ID, { nanoBanana3Mode: 'upsample' })).toMatchObject({
      supportsAnnotate: false,
      supportsCameraSettings: false,
    });
    expect(getModelUiCapabilities(NANO_BANANA_3_MODEL_ID, { nanoBanana3Mode: 'layers' })).toMatchObject({
      supportsAnnotate: false,
      supportsCameraSettings: false,
    });
    expect(getModelUiCapabilities(NANO_BANANA_3_MODEL_ID, { nanoBanana3Mode: 'perception' })).toMatchObject({
      supportsAnnotate: false,
      supportsCameraSettings: false,
    });
  });
});
