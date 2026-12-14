import { describe, expect, it, vi } from 'vitest';
import { Tool } from '../../types';
import { NANO_BANANA_3_DEFAULTS, NANO_BANANA_3_MODEL_ID, type NanoBanana3Settings } from '../nanoBanana3Config';
import { buildNanoBanana3Controls } from '../promptBar/nanoBanana3Controls';
import { useGenerationGuards, type GenerationGuardsArgs } from '../../hooks/useGenerationGuards';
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
      'fal-nano-banana-3-aspect-ratio-select',
      'fal-nano-banana-3-resolution-select',
      'fal-nano-banana-3-thinking-level-select',
      'fal-nano-banana-3-background-select',
      'fal-nano-banana-3-annotation-mode-select',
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
    expect(upsampleControls[1]).toMatchObject({ value: '2K' });

    const segmentControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'segment' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(segmentControls.map(control => control.id)).toContain('fal-nano-banana-3-segment-placement-select');
    expect(segmentControls.map(control => control.id)).toContain('fal-nano-banana-3-advanced-settings');

    const layersControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'layers', layerDescriptions: 'bg\nfg1\nfg2' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(layersControls.find(control => control.id === 'fal-nano-banana-3-num-layers-select')).toMatchObject({ disabled: true });

    const perceptionDepthControls = buildNanoBanana3Controls({
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'perception', perceptionTask: 'metric_depth' },
      isEditing: true,
      hasCanvasVideo: false,
      isLoading: false,
      onSettingsChange,
    });
    expect(perceptionDepthControls.map(control => control.id)).not.toContain('fal-nano-banana-3-advanced-settings');
  });

  it('provides tailored ghost-text hints and validation across every NanoBanana 3 mode', () => {
    const createEmpty = useGenerationGuards(baseGuardArgs());
    expect(createEmpty.promptPlaceholderText).toContain('Upsample, Segment, Layers, SVG Layers, or Perception');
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
    expect(layersReady.promptPlaceholderText).toContain('3–6 layer descriptions');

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
    expect(controls.map(item => item.id)).toEqual(['mode-select', 'aspect-ratio-select', 'resolution-select',
      'thinking-level-select', 'advanced-settings'].map(name => 'fal-nano-banana-3-' + name));
    expect(controls.at(-1)).toMatchObject({ fields: [{ id: 'fal-nano-banana-3-system-prompt' }] });
    const useSvgGuards = (prompt: string, overrides: Partial<GenerationGuardsArgs> = {}) =>
      useGenerationGuards(baseGuardArgs({ nanoBanana3: settings, prompt, ...overrides }));
    expect(useSvgGuards('  hi ').submitDisabled).toBe(true);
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
