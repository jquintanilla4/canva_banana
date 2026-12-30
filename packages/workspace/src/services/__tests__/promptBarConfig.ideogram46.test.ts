import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import { GPT_IMAGE_25_MODEL_ID, IDEOGRAM_46_MODEL_ID } from '../modelConfig';
import { buildPromptBarModelControls, type PromptBarControlsInput } from '../promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../promptBarSettingsView';
import { buildSnapshotBinaryFromState, normalizeSnapshotImageMetadata, restoreSnapshotFromFile, snapshotBinaryToBlob, type SnapshotMetaState } from '../snapshotService';
import { resolveGenerationTransferOptions } from '../../utils/generationTransferSettings';
import type { GenerationInputs } from '../../types';
import { getModelUiCapabilities } from '../modelCapabilities';
import { EMPTY_NODE_GRAPH } from '../nodeGraph/types';

describe('Ideogram 4.6 prompt bar and saved settings', () => {
  const input = {
    apiProvider: 'fal',
    falModelId: IDEOGRAM_46_MODEL_ID,
    falModelMode: 'image',
    isVideoMode: false,
    isLoading: false,
    usingFal: true,
    falNumImages: 1,
    falImageSizeSelection: 'auto',
  } as unknown as PromptBarControlsInput;

  const controlsFor = (overrides: Partial<PromptBarControlsInput> = {}) =>
    buildPromptBarModelControls({ ...input, ...overrides }) ?? [];

  const selectFor = (name: string, overrides: Partial<PromptBarControlsInput> = {}) => {
    const control = controlsFor(overrides).find(candidate => candidate.id === `fal-ideogram-46-${name}-select`);
    if (!control || !('options' in control)) throw new Error(`Missing Ideogram 4.6 select control: ${name}`);
    return control;
  };

  it('shows text-to-image and edit-specific controls according to mode and precision', () => {
    expect(selectFor('quality').value).toBe('medium');
    expect(selectFor('quality').options.map(option => option.value)).toEqual(['very_low', 'low', 'medium', 'high']);
    expect(selectFor('background')).toMatchObject({ value: 'auto', disabled: false });
    expect(selectFor('prompt-expansion')).toMatchObject({ value: 'true', disabled: false });
    expect(selectFor('edit-precision')).toMatchObject({ value: 'regular', disabled: true });
    expect(controlsFor().some(control => control.id === 'fal-ideogram-46-annotation-mode-select')).toBe(false);
    expect(controlsFor().some(control => control.id === 'fal-ideogram-46-context-window-select')).toBe(false);

    const edit: Partial<PromptBarControlsInput> = {
      ideogram46IsEditing: true,
      ideogram46SourceDimensions: { width: 1024, height: 1024 },
    };
    expect(controlsFor(edit).some(control => control.id === 'fal-ideogram-46-prompt-expansion-select')).toBe(false);
    expect(selectFor('edit-precision', edit).disabled).toBe(false);
    expect(selectFor('annotation-mode', edit)).toMatchObject({ value: 'mask', disabled: false });
    expect(selectFor('size', { ...edit, ideogram46HasMask: true, falImageSizeSelection: '2560x1440' }))
      .toMatchObject({ value: 'auto', disabled: true });

    const precise: Partial<PromptBarControlsInput> = {
      ...edit,
      ideogram46EditPrecision: 'high',
      ideogram46Background: 'transparent',
      ideogram46ContextWindow: 'box',
      ideogram46ContextWindowBox: { xMin: 100, yMin: 100, xMax: 612, yMax: 612 },
    };
    expect(selectFor('size', precise)).toMatchObject({ value: 'auto', disabled: true });
    expect(selectFor('background', precise)).toMatchObject({ value: 'auto', disabled: true });
    expect(selectFor('context-window', precise)).toMatchObject({ value: 'box', disabled: false });
    const boxControl = controlsFor(precise).find(control => control.id === 'fal-ideogram-46-context-window-box');
    expect(boxControl).toMatchObject({ kind: 'region', value: '100, 100, 612, 612' });
  });

  it('reconciles Very Low quality when switching to a 4K image size', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => {
      result.current.setFalImageModelId(IDEOGRAM_46_MODEL_ID);
      result.current.handleIdeogram46QualityChange('very_low');
    });
    expect(result.current.ideogram46Quality).toBe('very_low');
    act(() => result.current.handleFalImageSizeChange('4096x4096'));
    expect(result.current.ideogram46Quality).toBe('medium');
    expect(selectFor('quality', { ...result.current }).options.map(option => option.value)).toEqual(['low', 'medium', 'high']);
    act(() => result.current.handleIdeogram46QualityChange('very_low'));
    expect(result.current.ideogram46Quality).toBe('medium');
    act(() => result.current.handleFalImageSizeChange('2048x2048'));
    act(() => result.current.handleIdeogram46QualityChange('very_low'));
    expect(result.current.ideogram46Quality).toBe('very_low');
    act(() => {
      result.current.handleFalImageSizeChange('4096x4096');
      result.current.handleIdeogram46EditPrecisionChange('high');
    });
    act(() => result.current.handleIdeogram46QualityChange('very_low', true));
    expect(result.current.ideogram46Quality).toBe('very_low');
    act(() => result.current.handleIdeogram46QualityChange('very_low', false));
    expect(result.current.ideogram46Quality).toBe('medium');
  });

  it('disables controls while loading and hides them for other providers and models', () => {
    expect(controlsFor({ isLoading: true }).filter(control => control.id.startsWith('fal-ideogram-46-')).every(control => control.disabled)).toBe(true);
    for (const overrides of [{ falModelId: GPT_IMAGE_25_MODEL_ID }, { apiProvider: 'google' as const }, { isVideoMode: true }]) {
      expect(controlsFor(overrides).some(control => control.id.startsWith('fal-ideogram-46-'))).toBe(false);
    }
  });

  it('wires live controls, upgrades legacy 4.5 saved settings, and persists 4.6 settings across snapshots', async () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => result.current.setFalImageModelId(IDEOGRAM_46_MODEL_ID));
    const footer = buildFooterPromptBarControlsInput({
      apiProvider: 'fal',
      fal: result.current,
      flux3: { onFlux3DurationChange: vi.fn(), onFlux3KeyframeTimingChange: vi.fn() },
      hasFirstFrameImage: true,
      ideogram46HasMask: true,
      ideogram46SourceDimensions: { width: 1024, height: 1024 },
      isLoading: false,
      shouldValidateFalOptions: true,
      isNumImagesInvalid: false,
    });
    expect(footer.ideogram46IsEditing).toBe(true);
    act(() => {
      footer.onIdeogram46QualityChange?.('high');
      footer.onIdeogram46EditPrecisionChange?.('high');
      footer.onIdeogram46BackgroundChange?.('transparent');
      footer.onIdeogram46AnnotationModeChange?.('reference');
      footer.onIdeogram46ContextWindowChange?.('box');
      footer.onIdeogram46ContextWindowBoxChange?.({ xMin: 50, yMin: 50, xMax: 562, yMax: 562 });
    });
    expect(result.current).toMatchObject({
      ideogram46Quality: 'high',
      ideogram46EditPrecision: 'high',
      ideogram46Background: 'transparent',
      ideogram46AnnotationMode: 'reference',
      ideogram46ContextWindow: 'box',
      ideogram46ContextWindowBox: { xMin: 50, yMin: 50, xMax: 562, yMax: 562 },
    });

    const legacyGeneration: GenerationInputs = {
      kind: 'image_edit',
      prompt: 'Legacy sign edit',
      provider: 'fal',
      modelId: 'ideogram/v4.5',
      modelMode: 'image',
      falOptions: { ideogram45Quality: 'high', ideogram45EditPrecision: 'high', imageSizeSelection: 'auto', numImages: 4 },
    };
    const migratedOptions = resolveGenerationTransferOptions(legacyGeneration, IDEOGRAM_46_MODEL_ID);
    expect(migratedOptions).toMatchObject({
      ideogram46Quality: 'high',
      ideogram46EditPrecision: 'high',
      ideogram46AnnotationMode: 'reference',
      imageSizeSelection: 'auto',
      numImages: 4,
    });
    act(() => { expect(result.current.applyGenerationSettings(legacyGeneration)).toBe(true); });
    expect(result.current).toMatchObject({
      falImageModelId: IDEOGRAM_46_MODEL_ID,
      ideogram46Quality: 'high',
      ideogram46EditPrecision: 'high',
      ideogram46AnnotationMode: 'reference',
      ideogram46ContextWindowBox: undefined,
      falNumImages: 4,
    });
    expect(getModelUiCapabilities(IDEOGRAM_46_MODEL_ID)).toMatchObject({ maxReferenceImages: 4, supportsAnnotate: true });

    const NativeURL = URL;
    vi.stubGlobal('URL', class extends NativeURL {
      static createObjectURL = () => 'blob:ideogram46-test';
      static revokeObjectURL = () => undefined;
    });
    vi.stubGlobal('Image', class {
      onload?: () => void;
      naturalWidth = 1024;
      naturalHeight = 1024;
      set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    });
    try {
      const generation: GenerationInputs = {
        kind: 'image_edit',
        prompt: 'Localized sign edit',
        provider: 'fal',
        modelId: IDEOGRAM_46_MODEL_ID,
        modelMode: 'image',
        falOptions: {
          ideogram46Quality: 'high',
          ideogram46EditPrecision: 'high',
          ideogram46Background: 'auto',
          ideogram46PromptExpansion: false,
          ideogram46AnnotationMode: 'mask',
          ideogram46ContextWindow: 'box',
          ideogram46ContextWindowBox: { xMin: 64, yMin: 64, xMax: 576, yMax: 576 },
          imageSizeSelection: 'auto',
          numImages: 6,
        },
      };
      const text4kGeneration: GenerationInputs = {
        kind: 'text_to_image',
        prompt: '4K poster',
        provider: 'fal',
        modelId: IDEOGRAM_46_MODEL_ID,
        modelMode: 'image',
        falOptions: {
          ideogram46Quality: 'high',
          ideogram46Background: 'transparent',
          ideogram46PromptExpansion: false,
          imageSizeSelection: '4096x2304',
          numImages: 2,
        },
      };
      expect(normalizeSnapshotImageMetadata(JSON.parse(JSON.stringify({ source: 'generated', generation: text4kGeneration })))?.generation)
        .toMatchObject(text4kGeneration);
      const normalized = normalizeSnapshotImageMetadata(JSON.parse(JSON.stringify({ source: 'generated', generation })));
      expect(normalized?.generation).toMatchObject(generation);
      const binary = await buildSnapshotBinaryFromState({
        images: [{
          id: 'ideogram-image',
          element: document.createElement('img'),
          mediaType: 'image',
          x: 0,
          y: 0,
          width: 1024,
          height: 1024,
          rotation: 0,
          naturalWidth: 1024,
          naturalHeight: 1024,
          file: new File(['image'], 'image.png', { type: 'image/png' }),
          metadata: { source: 'generated', generation },
        }],
        notes: [],
        paths: [],
        nodeGraph: EMPTY_NODE_GRAPH,
        meta: {} as SnapshotMetaState,
      });
      const restored = await restoreSnapshotFromFile(
        new File([snapshotBinaryToBlob(binary)], 'ideogram46.bcsnap', { type: 'application/octet-stream' }),
        { brushSize: 20, eraserSize: 20, brushColor: '#000000' },
      );
      expect(restored.images[0]?.metadata?.generation).toMatchObject(generation);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
