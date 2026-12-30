import type { ComponentProps } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Toolbar } from '../Toolbar';
import { Tool } from '../../types';
import { cloneCameraSelection, EMPTY_CAMERA_SELECTION } from '../../utils/cameraSettings';

const buildToolbarProps = (overrides: Partial<ComponentProps<typeof Toolbar>> = {}): ComponentProps<typeof Toolbar> => ({
  activeTool: Tool.SELECTION,
  onToolChange: vi.fn(),
  appMode: 'CANVAS',
  onModeChange: vi.fn(),
  brushSize: 20,
  eraserSize: 20,
  onBrushSizeChange: vi.fn(),
  onEraserSizeChange: vi.fn(),
  brushColor: '#ff0000',
  onBrushColorChange: vi.fn(),
  onClear: vi.fn(),
  hasClearablePaths: false,
  onUploadClick: vi.fn(),
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  canUndo: false,
  canRedo: false,
  onDownload: vi.fn(),
  selectedMediaCount: 0,
  downloadProgress: null,
  isObjectSelected: false,
  onDelete: vi.fn(),
  onRemoveBackground: vi.fn(),
  isBackgroundRemovalDisabled: true,
  isBackgroundRemovalLoading: false,
  onResize: vi.fn(),
  isResizeDisabled: true,
  isAnnotateModeDisabled: false,
  isRecording: false,
  onRecordToggle: vi.fn(),
  cameraSettings: cloneCameraSelection(EMPTY_CAMERA_SELECTION),
  onCameraSettingsChange: vi.fn(),
  cameraSettingsEnabled: false,
  ...overrides,
});

describe('Toolbar bounding boxes button', () => {
  it('names the model to switch to, except in a blind test', () => {
    const { container, rerender } = render(<Toolbar {...buildToolbarProps()} />);
    expect(container.innerHTML).toContain('FLUX');

    rerender(<Toolbar {...buildToolbarProps({ areModelNamesHidden: true })} />);
    expect(container.innerHTML).not.toContain('FLUX');
    expect(container.innerHTML).toContain('This model does not support bounding boxes');
  });
});

describe('Toolbar media download action', () => {
  it('enables and pluralizes downloads for single and multi-selection', () => {
    const { container, rerender } = render(<Toolbar {...buildToolbarProps({ selectedMediaCount: 1 })} />);
    const toolbar = within(container);

    expect((toolbar.getByRole('button', { name: 'Download Selected Item' }) as HTMLButtonElement).disabled).toBe(false);

    rerender(<Toolbar {...buildToolbarProps({ selectedMediaCount: 3 })} />);
    expect((toolbar.getByRole('button', { name: 'Download 3 Selected Items as ZIP' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows progress and blocks repeat clicks while an archive is being created', () => {
    const onDownload = vi.fn();
    const { container } = render(<Toolbar {...buildToolbarProps({
      selectedMediaCount: 1,
      onDownload,
      downloadProgress: { phase: 'archiving', completedItems: 2, totalItems: 3 },
    })} />);

    const button = within(container).getByRole('button', { name: 'Download 3 Selected Items as ZIP • 2/3' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.querySelector('.animate-spin')).not.toBeNull();
    expect(within(container).getByRole('status').textContent).toBe('Archiving selected media, 2 of 3');
    fireEvent.click(button);
    expect(onDownload).not.toHaveBeenCalled();
  });
});
