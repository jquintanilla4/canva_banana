import { describe, expect, it, vi } from 'vitest';
import { buildSeedance25PromptBarControls } from '../promptBarConfig';
import { isDraftModePromptBarControl } from '../../components/promptBarControls';

describe('promptBarConfig (Seedance 2.5)', () => {
  it('builds the five pickers in order with provider defaults', () => {
    const controls = buildSeedance25PromptBarControls({
      variant: 'reference',
      aspectRatio: 'adaptive',
      duration: 'auto',
      resolution: '720p',
      generateAudio: true,
      isLoading: false,
      onVariantChange: vi.fn(),
      onAspectRatioChange: vi.fn(),
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });

    expect(controls.map(control => control.id)).toEqual([
      'seedance25-variant-select',
      'seedance25-aspect-ratio-select',
      'seedance25-duration-select',
      'seedance25-resolution-select',
      'seedance25-audio-select',
    ]);
    expect(controls.map(control => 'value' in control ? control.value : undefined)).toEqual([
      'reference',
      'adaptive',
      'auto',
      '720p',
      'true',
    ]);
    expect(controls.map(control => control.id)).not.toContain('seedance25-camera-fixed-select');
  });

  it('adds a Draft toggle that locks the resolution to 480p', () => {
    const onDraftChange = vi.fn();
    const build = (draft: boolean) => buildSeedance25PromptBarControls({
      variant: 'smart',
      aspectRatio: 'adaptive',
      duration: 'auto',
      resolution: '720p',
      generateAudio: true,
      draft,
      showDraft: true,
      isLoading: false,
      onDraftChange,
      onVariantChange: vi.fn(),
      onAspectRatioChange: vi.fn(),
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });
    const regular = build(false);
    const drafting = build(true);
    const resolutionOf = (controls: ReturnType<typeof build>) => controls.find(control => control.id === 'seedance25-resolution-select');
    const draftOf = (controls: ReturnType<typeof build>) => controls.find(control => control.id === 'seedance25-draft-select');

    expect(regular.map(control => control.id)).toEqual([
      'seedance25-variant-select',
      'seedance25-aspect-ratio-select',
      'seedance25-duration-select',
      'seedance25-resolution-select',
      'seedance25-draft-select',
      'seedance25-audio-select',
    ]);
    expect(resolutionOf(regular)).toMatchObject({ value: '720p', disabled: false });
    expect(regular.some(isDraftModePromptBarControl)).toBe(false);
    expect(resolutionOf(drafting)).toMatchObject({ value: '480p', disabled: true });
    expect(draftOf(drafting)).toMatchObject({ value: 'true', draftModeActive: true });
    expect(drafting.some(isDraftModePromptBarControl)).toBe(true);

    const draftControl = draftOf(regular);
    if (draftControl && 'onChange' in draftControl) draftControl.onChange('true');
    expect(onDraftChange).toHaveBeenCalledWith(true);
  });

  it('hides the Draft toggle unless the provider supports drafts', () => {
    const controls = buildSeedance25PromptBarControls({
      variant: 'smart',
      aspectRatio: '16:9',
      duration: '5',
      resolution: '720p',
      generateAudio: false,
      draft: true,
      isLoading: false,
      onVariantChange: vi.fn(),
      onAspectRatioChange: vi.fn(),
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });

    expect(controls.map(control => control.id)).not.toContain('seedance25-draft-select');
    expect(controls.find(control => control.id === 'seedance25-resolution-select')).toMatchObject({ value: '720p', disabled: false });
  });

  it.each([
    { label: 'fal', showHighResolutions: true, resolution: '1080p', options: ['480p', '720p', '1080p', '4k'], shown: '1080p' },
    { label: 'Jimeng', showHighResolutions: false, resolution: '4k', options: ['480p', '720p'], shown: '720p' },
  ] as const)('offers the resolutions $label supports', ({ showHighResolutions, resolution, options, shown }) => {
    const controls = buildSeedance25PromptBarControls({
      variant: 'smart',
      aspectRatio: '16:9',
      duration: '5',
      resolution,
      generateAudio: false,
      showHighResolutions,
      isLoading: false,
      onVariantChange: vi.fn(),
      onAspectRatioChange: vi.fn(),
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });
    const control = controls.find(candidate => candidate.id === 'seedance25-resolution-select');

    expect(control && 'options' in control ? control.options.map(option => option.value) : []).toEqual(options);
    expect(control).toMatchObject({ value: shown });
  });

  it('offers every documented aspect ratio and Auto plus 4 through 30 seconds', () => {
    const controls = buildSeedance25PromptBarControls({
      variant: 'smart',
      aspectRatio: '16:9',
      duration: '30',
      resolution: '480p',
      generateAudio: false,
      isLoading: false,
      onVariantChange: vi.fn(),
      onAspectRatioChange: vi.fn(),
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });
    const aspectRatio = controls.find(control => control.id === 'seedance25-aspect-ratio-select');
    const duration = controls.find(control => control.id === 'seedance25-duration-select');
    const resolution = controls.find(control => control.id === 'seedance25-resolution-select');

    expect(aspectRatio && 'options' in aspectRatio ? aspectRatio.options.map(option => option.value) : []).toEqual([
      'adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16',
    ]);
    expect(duration && 'options' in duration ? duration.options.map(option => option.value) : []).toEqual([
      'auto', ...Array.from({ length: 27 }, (_, index) => `${index + 4}`),
    ]);
    expect(resolution && 'options' in resolution ? resolution.options.map(option => option.value) : []).toEqual(['480p', '720p', '1080p', '4k']);
  });

  it('locks aspect ratio to the source image for Smart image-to-video', () => {
    const onAspectRatioChange = vi.fn();
    const controls = buildSeedance25PromptBarControls({
      variant: 'smart',
      aspectRatio: '16:9',
      duration: 'auto',
      resolution: '720p',
      generateAudio: true,
      usesSourceAspectRatio: true,
      isLoading: false,
      onVariantChange: vi.fn(),
      onAspectRatioChange,
      onDurationChange: vi.fn(),
      onResolutionChange: vi.fn(),
      onGenerateAudioChange: vi.fn(),
    });
    const aspectRatio = controls.find(control => control.id === 'seedance25-aspect-ratio-select');

    expect(aspectRatio && 'value' in aspectRatio ? aspectRatio.value : undefined).toBe('source');
    expect(aspectRatio && 'options' in aspectRatio ? aspectRatio.options : []).toEqual([{ value: 'source', label: 'Source' }]);
    expect(aspectRatio?.disabled).toBe(true);
    if (aspectRatio && 'onChange' in aspectRatio) {
      aspectRatio.onChange('1:1');
    }
    expect(onAspectRatioChange).not.toHaveBeenCalled();
  });
});
