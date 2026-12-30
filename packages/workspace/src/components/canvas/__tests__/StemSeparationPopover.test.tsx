import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SeparateStemsActionResult } from '../../../hooks/useCanvasItemActions';
import { LocaleProvider } from '../../../localization/LocaleProvider';
import { applyBlindTestMode } from '../../../services/blindTestService';
import { item } from '../../../services/nodeGraph/__tests__/fixtures';
import {
  SAM_AUDIO_SEPARATE_MODEL_ID,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
} from '../../../services/stemSeparationConfig';
import type { CanvasImage } from '../../../types';
import { CANVAS_INTERACTION_BOUNDARY_ATTRIBUTE } from '../../../utils/canvasInteractionBoundary';
import { StemSeparationPopover } from '../StemSeparationPopover';

const audioItem = (duration = 30): CanvasImage => ({
  ...item('track-1', { mediaType: 'audio', metadata: { source: 'imported' } }),
  audioDuration: duration,
  file: new File(['audio'], 'track.mp3', { type: 'audio/mpeg' }),
});

describe('StemSeparationPopover', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('switches models, enforces SAM Audio prompt requirement, and submits updated settings', async () => {
    let resolveRun!: (result: SeparateStemsActionResult) => void;
    const onRun = vi.fn(() => new Promise<SeparateStemsActionResult>(resolve => { resolveRun = resolve; }));
    const onClose = vi.fn();

    render(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(30)}
          isRunning={false}
          onRun={onRun}
          onClose={onClose}
        />
      </LocaleProvider>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Separate stems' });
    expect(dialog.getAttribute(CANVAS_INTERACTION_BOUNDARY_ATTRIBUTE)).toBe('true');

    const modelSelect = screen.getByLabelText<HTMLSelectElement>('Model');
    expect(modelSelect.value).toBe(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Separate' }).disabled).toBe(false);

    fireEvent.change(modelSelect, { target: { value: SAM_AUDIO_SEPARATE_MODEL_ID } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Separate' }).disabled).toBe(true);
    expect(screen.getByText('Write a prompt first')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Separation instructions'), { target: { value: 'lead vocals' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Separate' }).disabled).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: 'Predict spans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Separate' }));

    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onRun).toHaveBeenCalledWith(expect.objectContaining({
      modelId: SAM_AUDIO_SEPARATE_MODEL_ID,
      prompt: 'lead vocals',
      predictSpans: true,
    }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('progressbar', { name: 'Separate stems' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run in background' })).toBeTruthy();

    await act(async () => {
      resolveRun({ ok: true });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('displays live progress while running and shows inline errors when separation fails', async () => {
    const onRun = vi.fn(async (): Promise<SeparateStemsActionResult> => ({ ok: false, error: 'Seed Audio 1.5 failed.' }));
    const onClose = vi.fn();
    const { rerender } = render(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(30)}
          isRunning={true}
          progress={{ jobId: 'job-1', phase: 'processing', message: 'Separating audio stems...', progress: 60 }}
          onRun={onRun}
          onClose={onClose}
        />
      </LocaleProvider>,
    );

    const progressBar = screen.getByRole('progressbar', { name: 'Separate stems' });
    expect(progressBar.getAttribute('aria-valuenow')).toBe('60');
    expect(screen.getByText('Separating audio stems...')).toBeTruthy();
    expect(screen.getByText('60%')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Run in background' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(30)}
          isRunning={false}
          scrub={text => text.replace(/Seed Audio 1\.5/g, 'Swift Falcon')}
          onRun={onRun}
          onClose={onClose}
        />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Separate' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Swift Falcon failed.'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('blocks Seed Audio 1.5 when duration is under 2 seconds and dismisses on Escape or backdrop click', () => {
    const onClose = vi.fn();

    render(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(1.2)}
          isRunning={false}
          onRun={vi.fn()}
          onClose={onClose}
        />
      </LocaleProvider>,
    );

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Separate' }).disabled).toBe(true);
    expect(screen.getByText(/from 2 to 360 seconds/)).toBeTruthy();

    const dialog = screen.getByRole('dialog', { name: 'Separate stems' });
    fireEvent.keyDown(dialog, { key: 'Escape', isComposing: true });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('hides real model names when blind test mode is active', () => {
    const mapping = new Map([
      [SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, 'Swift Falcon'],
      [SAM_AUDIO_SEPARATE_MODEL_ID, 'Quiet Otter'],
    ]);

    render(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(20)}
          isRunning={false}
          mapModels={options => applyBlindTestMode(options, mapping, true)}
          onRun={vi.fn()}
          onClose={vi.fn()}
        />
      </LocaleProvider>,
    );

    const options = Array.from(screen.getByLabelText<HTMLSelectElement>('Model').options).map(option => option.text);
    expect(options).toEqual(['Swift Falcon', 'Quiet Otter']);
  });

  it('closes immediately when onRun does not return a promise', () => {
    const onRun = vi.fn();
    const onClose = vi.fn();

    render(
      <LocaleProvider standalone={true} hasDesktopBridge={false}>
        <StemSeparationPopover
          item={audioItem(20)}
          isRunning={false}
          onRun={onRun}
          onClose={onClose}
        />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Separate' }));
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
