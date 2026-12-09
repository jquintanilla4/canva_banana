import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage, type Translate } from '../../../../localization/index.mjs';
import type { PromptBarControl } from '../../components/promptBarControls';
import { describeSettingsForDisplay, useCanvasAgentHost, type CanvasAgentHostInput } from '../useCanvasAgentHost';
import type { AppState } from '../useCanvasHistory';

const englishT: Translate = (key, values) => formatMessage('en', key, values);

const control = (overrides: Partial<Extract<PromptBarControl, { options: unknown }>> = {}): PromptBarControl => ({
  id: 'aspect-ratio-select',
  ariaLabel: 'Select aspect ratio',
  options: [{ value: 'default', label: 'Auto (default)' }, { value: '16:9', label: '16:9' }],
  value: '16:9',
  onChange: () => {},
  disabled: false,
  ...overrides,
});

const hostInput = (overrides: Partial<CanvasAgentHostInput> = {}) => ({
  getCanvasDocument: () => ({ version: 1, images: [] }),
  prompt: '',
  setPrompt: () => {},
  apiProvider: 'fal',
  fal: {},
  selection: { replaceCanvasSelection: vi.fn(), selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [], primaryImageId: null, videoLastFrameImageId: null, sourceVideoId: null, sourceAudioId: null },
  falJobs: [],
  selectedModelId: 'model',
  modelControls: [control()],
  getModelOptions: () => [],
  onModeChange: () => {},
  generationReady: true,
  submitPromptBar: async () => {},
  deleteItems: () => {},
  ensureSelectionTool: vi.fn(),
  batchCapabilities: { batches: false, pickCsv: false },
  t: englishT,
  locale: 'en',
  ...overrides,
}) as unknown as CanvasAgentHostInput;

describe('useCanvasAgentHost', () => {
  it('switches to the selection tool only when it selects something', () => {
    const input = hostInput();
    const { result } = renderHook(() => useCanvasAgentHost(input));

    result.current.select([]);
    expect(input.ensureSelectionTool).not.toHaveBeenCalled();
    result.current.select(['a', 'b']);
    expect(input.ensureSelectionTool).toHaveBeenCalledTimes(1);
    expect(input.selection.replaceCanvasSelection).toHaveBeenLastCalledWith(['a', 'b']);
  });

  it('shows the HappyWan action first in the approval details', () => {
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ happyWanAction: 'extend' })));
    expect(result.current.getSettingsDisplay()).toEqual([
      { key: 'Action', value: 'Extend video' },
      { key: 'Select aspect ratio', value: '16:9' },
    ]);
    expect(result.current.getSnapshot().generation).toEqual({ ready: true, happyWanAction: 'extend' });
  });

  it('opens the debug log through the app with the requested view', () => {
    const openDebugLog = vi.fn();
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ openDebugLog })));
    result.current.openDebugLog({ search: 'kling', mediaOnly: true });
    expect(openDebugLog).toHaveBeenCalledWith({ search: 'kling', mediaOnly: true });
  });

  it('describes enabled settings with the labels the prompt bar shows', () => {
    const display = describeSettingsForDisplay([
      control(),
      control({ id: 'hidden', disabled: true }),
      control({ id: 'res', ariaLabel: 'Select resolution', options: [{ value: '1k', label: '1K', labelKey: 'agent.media.image' }], value: '1k' }),
    ], englishT, 'en');

    expect(display).toEqual([
      { key: 'Select aspect ratio', value: '16:9' },
      { key: 'Select resolution', value: 'Image' },
    ]);
  });

  it('records a canvas edit only when the state changed, and guards undo by that state', async () => {
    const document = { version: 1, images: [] as never[], state: { images: [], videoPromptAreas: [] } as unknown as AppState };
    const undoCanvas = vi.fn();
    const input = hostInput({
      getCanvasDocument: () => document,
      mutateCanvas: update => { document.state = update(document.state); },
      undoCanvas,
    });
    const { result } = renderHook(() => useCanvasAgentHost(input));

    const editId = await result.current.applyCanvasEdit({ kind: 'move', positions: new Map([['a', { x: 1, y: 2 }]]) });
    expect(editId).not.toBeNull();
    expect(result.current.getLastEditId()).toBe(editId);
    expect(result.current.canUndoEdit(editId ?? '')).toBe(true);

    document.state = { ...document.state };
    expect(result.current.undoEdit(editId ?? '')).toBe(false);
    expect(undoCanvas).not.toHaveBeenCalled();

    const ignored = hostInput({ getCanvasDocument: () => document, mutateCanvas: () => {} });
    const { result: unchanged } = renderHook(() => useCanvasAgentHost(ignored));
    expect(await unchanged.current.applyCanvasEdit({ kind: 'move', positions: new Map() })).toBeNull();
  });
});
