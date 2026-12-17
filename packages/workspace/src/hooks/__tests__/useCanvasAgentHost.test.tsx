import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatMessage, type Translate } from '../../../../localization/index.mjs';
import type { PromptBarControl } from '../../components/promptBarControls';
import { describeSettingsForDisplay } from '../../services/canvasAgent/exposedSettings';
import { buildRunInputsSignature, useCanvasAgentHost, type AgentRunInputs, type CanvasAgentHostInput } from '../useCanvasAgentHost';
import { createIdentityTokens } from '../../services/canvasAgent/runInputsDigest';
import type { CanvasImage } from '../../types';
import { useCanvasHistory, type AppState } from '../useCanvasHistory';
import type { AgentNodes, CanvasAgentHost } from '../../services/canvasAgent/types';
import * as videoTrimExport from '../../services/videoTrimExport';
import * as canvasMediaDownload from '../../services/canvasMediaDownloadService';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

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
  fal: { setFlux3KeyframeTimings: vi.fn() },
  selection: { replaceCanvasSelection: vi.fn(), setSeedanceReferenceOrderIds: vi.fn(), selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [], primaryImageId: null, videoLastFrameImageId: null, sourceVideoId: null, sourceAudioId: null },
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
  runInputs: { promptPrefix: '', boundingBoxes: undefined, negativePrompt: '', secondShotPrompt: '', referenceOrder: [], edit: null },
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

  it('lists the inputs the prompt bar controls do not show before the settings', () => {
    const runInputs: AgentRunInputs = {
      promptPrefix: 'Shot on a 35mm lens. ', boundingBoxes: undefined, negativePrompt: 'blurry', secondShotPrompt: 'the kite lands',
      referenceOrder: [], edit: { appMode: 'ANNOTATE', strokes: { count: 3, hash: 'abc' } },
    };
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ runInputs })));
    expect(result.current.getSettingsDisplay()).toEqual([
      { key: 'Negative prompt', value: 'blurry' },
      { key: 'Second shot prompt', value: 'the kite lands' },
      { key: 'Annotation strokes', value: '3' },
      { key: 'Camera', value: 'Shot on a 35mm lens.' },
      { key: 'Select aspect ratio', value: '16:9' },
    ]);
  });

  it('fingerprints what generation reads and ignores what it does not', () => {
    const file = new File(['a'], 'a.png');
    const item = (overrides: Partial<CanvasImage> = {}) => ({ id: 'a', mediaType: 'image', x: 0, y: 0, rotation: 0, naturalWidth: 10, naturalHeight: 10, file, ...overrides }) as CanvasImage;
    const other = { id: 'b', mediaType: 'image', x: 0, y: 0, rotation: 0, naturalWidth: 10, naturalHeight: 10, file: new File(['b'], 'b.png') } as CanvasImage;
    const selection = { replaceCanvasSelection: vi.fn(), setSeedanceReferenceOrderIds: vi.fn(), selectedImageIds: ['a'], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [], primaryImageId: 'a', videoLastFrameImageId: null, sourceVideoId: null, sourceAudioId: null };
    const keyframes = (timestampSeconds: number) => ({ kind: 'keyframes', id: 'flux-keyframes', label: 'Keyframes', entries: [{ imageId: 'a', timestampSeconds }], disabled: false }) as unknown as PromptBarControl;
    const tokenOf = createIdentityTokens();
    const signature = (images: CanvasImage[], overrides: Partial<CanvasAgentHostInput> = {}, version = 1) => buildRunInputsSignature(
      hostInput({ selection, getCanvasDocument: () => ({ version, images, state: {} as AppState }), modelControls: [control(), keyframes(1)], ...overrides } as Partial<CanvasAgentHostInput>),
      tokenOf,
    );
    const base = signature([item(), other]);

    expect(signature([item({ x: 50, y: 80 }), { ...other }])).toBe(base);
    expect(signature([item(), { ...other, rotation: 90 }])).toBe(base);
    expect(signature([item({ rotation: 90 }), other])).not.toBe(base);
    expect(signature([item({ file: new File(['c'], 'a.png') }), other])).not.toBe(base);
    expect(signature([item(), other], {}, 2)).not.toBe(base);
    expect(signature([item(), other], { modelControls: [control(), keyframes(2)] })).not.toBe(base);
  });

  it('opens the debug log through the app with the requested view', () => {
    const openDebugLog = vi.fn();
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ openDebugLog })));
    result.current.openDebugLog({ search: 'kling', mediaOnly: true });
    expect(openDebugLog).toHaveBeenCalledWith({ search: 'kling', mediaOnly: true });
  });

  it('passes Sound Captions and transcription through to the app with a priced approval', async () => {
    const setSoundCaptions = vi.fn();
    const transcript = { text: 'hi', segments: [], modelId: 'fal-ai/wizper', createdAt: 1 };
    const transcribeItem = vi.fn(async () => ({ transcript, charged: true, stored: true }));
    const images = [{ id: 'clip', mediaType: 'video', videoDuration: 75 }];
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({
      soundCaptions: true, setSoundCaptions, transcribeItem,
      getCanvasDocument: () => ({ version: 1, images, state: {} }),
    } as unknown as Partial<CanvasAgentHostInput>)));
    expect(result.current.getSoundCaptionsEnabled()).toBe(true);
    result.current.setSoundCaptionsEnabled(false);
    expect(setSoundCaptions).toHaveBeenCalledWith(false);
    await expect(result.current.transcribeItem('clip', { language: 'ko' })).resolves.toEqual({ transcript, charged: true, stored: true });
    expect(transcribeItem).toHaveBeenCalledWith('clip', { language: 'ko' });
    expect(result.current.describeTranscription('clip', null)).toEqual([
      { key: 'Price', value: '$0.00111 per compute second' },
      { key: 'Clip length', value: '01:15' },
      { key: 'Language', value: 'Detect automatically' },
    ]);
    expect(result.current.describeTranscription('ghost', 'ja').map(row => row.key)).toEqual(['Price', 'Language']);
  });

  it('reads the view from the canvas API and passes view and negative prompt changes through', () => {
    const api = {
      getView: vi.fn(() => ({ scale: 2, pan: { x: -200, y: -100 }, width: 800, height: 600 })),
      zoomToItems: vi.fn(() => true),
      zoomToFit: vi.fn(() => true),
      zoomBy: vi.fn(),
      setScale: vi.fn(() => 1.5),
      keepCentered: vi.fn(), centerOn: vi.fn(), revealItem: vi.fn(), setMediaPlaying: vi.fn(async () => true),
      seekMedia: vi.fn(async () => 2), setSoundFocus: vi.fn(),
    };
    const setOption = vi.fn();
    const setNegative = vi.fn();
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({
      viewApiRef: { current: api },
      viewOptions: { values: { metadataOverlay: true, fileNames: false, trackpadMode: false, zoomBadge: true }, set: setOption },
      negativePrompt: { available: true, value: 'blurry', set: setNegative },
    })));
    expect(result.current.getView()).toEqual({ scale: 2, visible: { x: 100, y: 50, width: 400, height: 300 } });
    expect(result.current.setView({ kind: 'items', ids: ['a'] })).toBe(true);
    expect(api.zoomToItems).toHaveBeenCalledWith(['a']);
    result.current.setView({ kind: 'step', direction: 'out' });
    expect(api.zoomBy).toHaveBeenCalledWith('out');
    result.current.setView({ kind: 'scale', scale: 1.5 });
    expect(api.setScale).toHaveBeenCalledWith(1.5);
    result.current.setViewOption('trackpadMode', true);
    expect(setOption).toHaveBeenCalledWith('trackpadMode', true);
    expect(result.current.getViewOptions()).toMatchObject({ metadataOverlay: true });
    expect(result.current.getNegativePrompt()).toEqual({ available: true, value: 'blurry' });
    expect(result.current.setNegativePrompt('text')).toBe(true);
    expect(setNegative).toHaveBeenCalledWith('text');
  });

  it('reads and changes the node view through the workspace, and selects matching nodes', () => {
    const view = { mode: 'split', requestedMode: 'split', activePane: 'nodes', visiblePanes: ['canvas', 'nodes'], selectedNodeIds: ['n'], selectedNodeItemIds: ['a'], focusItemId: null, showSettings: true, map: 'open' } as const;
    const nodeView = { scale: 0.5, totalNodes: 1, nodes: [] };
    const workspace = { nodes: {} as AgentNodes, getView: () => ({ ...view, visiblePanes: [...view.visiblePanes], selectedNodeIds: ['n'], selectedNodeItemIds: ['a'] }), setView: vi.fn(() => 'ok' as const), getNodeView: () => nodeView, setNodeView: vi.fn(() => true), selectItems: vi.fn() };
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ workspace })));
    expect(result.current.getWorkspaceView()).toEqual(view);
    expect(result.current.getNodeView()).toBe(nodeView);
    expect(result.current.setWorkspaceView({ viewMode: 'nodes' })).toBe('ok');
    expect(workspace.setView).toHaveBeenCalledWith({ viewMode: 'nodes' });
    expect(result.current.setNodeView({ kind: 'fit' })).toBe(true);
    result.current.select(['a']);
    expect(workspace.selectItems).toHaveBeenCalledWith(['a']);
    const bare = renderHook(() => useCanvasAgentHost(hostInput()));
    expect(bare.result.current.getWorkspaceView()).toMatchObject({ mode: 'canvas', visiblePanes: ['canvas'] });
    expect(bare.result.current.getNodeView()).toBeNull();
  });

  it('plays, seeks and reads clips through the canvas, and retries a last frame', async () => {
    const api = { setMediaPlaying: vi.fn(async () => true), seekMedia: vi.fn(async () => 2) };
    const retryLastFrame = vi.fn(async () => ({ status: 'placed' as const, frameId: 'end' }));
    const audioElement = document.createElement('audio');
    audioElement.currentTime = 3;
    const sound = { id: 'sound', mediaType: 'audio', audioElement, audioDuration: 8, isPlaying: true } as unknown as CanvasImage;
    const getCanvasDocument = () => ({ version: 1, images: [sound], state: { images: [sound], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH } });
    const { result } = renderHook(() => useCanvasAgentHost(hostInput({ viewApiRef: { current: api as never }, retryLastFrame, getCanvasDocument } as never)));
    expect(result.current.getPlayback('sound')).toEqual({ playing: true, atSeconds: 3, durationSeconds: 8 });
    expect(result.current.getPlayback('ghost')).toBeNull();
    await expect(result.current.setPlaying('sound', false)).resolves.toBe(true);
    expect(api.setMediaPlaying).toHaveBeenCalledWith('sound', false);
    await expect(result.current.seekMedia('sound', 2)).resolves.toBe(2);
    expect(api.seekMedia).toHaveBeenCalledWith('sound', 2);
    await expect(result.current.retryLastFrame('sound')).resolves.toEqual({ status: 'placed', frameId: 'end' });
    expect(retryLastFrame).toHaveBeenCalledWith('sound');
    const bare = renderHook(() => useCanvasAgentHost(hostInput()));
    await expect(bare.result.current.setPlaying('sound', true)).resolves.toBe(false);
    await expect(bare.result.current.seekMedia('sound', 1)).resolves.toBeNull();
  });

  it('uses the current frame roles and shared trim and download services', async () => {
    const video = { id: 'clip', mediaType: 'video', file: new File(['v'], 'clip.mp4') } as CanvasImage;
    const frame = { id: 'frame', mediaType: 'image', file: new File(['f'], 'frame.png') } as CanvasImage;
    const assignVideoFrame = vi.fn(() => [frame.id]);
    const removeVideoFrame = vi.fn(() => true);
    const input = hostInput({ videoFrameRoles: ['start'], getCanvasDocument: () => ({
      version: 1, images: [video], state: { images: [video], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH },
    }) });
    input.selection.assignVideoFrame = assignVideoFrame;
    input.selection.removeVideoFrame = removeVideoFrame;
    const { result, rerender } = renderHook((value: CanvasAgentHostInput) => useCanvasAgentHost(value), { initialProps: input });
    expect(result.current.assignVideoFrame('end', frame, 'clip')).toBe(false);
    expect(assignVideoFrame).not.toHaveBeenCalled();
    rerender({ ...input, videoFrameRoles: ['end'] });
    expect(result.current.assignVideoFrame('end', frame, 'clip')).toBe(true);
    expect(assignVideoFrame).toHaveBeenCalledWith('end', frame, 'clip');
    expect(result.current.removeVideoFrame('end', frame.id)).toBe(true);
    expect(removeVideoFrame).toHaveBeenCalledWith('end', frame.id);

    const trimmed = new File(['trim'], 'clip-trimmed.mp4');
    const trim = vi.spyOn(videoTrimExport, 'exportTrimmedVideo').mockResolvedValue(trimmed);
    const download = vi.spyOn(canvasMediaDownload, 'downloadCanvasMedia').mockResolvedValue(undefined);
    const signal = new AbortController().signal;
    try {
      await expect(result.current.downloadVideoTrim('clip', 1, 4, signal)).resolves.toBe(trimmed.name);
      expect(trim).toHaveBeenCalledWith({ source: video.file, start: 1, end: 4, signal });
      expect(download).toHaveBeenCalledWith({ ...video, file: trimmed });
    } finally {
      trim.mockRestore();
      download.mockRestore();
    }
  });

  it('has no view or negative prompt when the app does not provide them', () => {
    const { result } = renderHook(() => useCanvasAgentHost(hostInput()));
    expect(result.current.getView()).toBeNull();
    expect(result.current.setView({ kind: 'fit' })).toBe(false);
    expect(result.current.setNegativePrompt('x')).toBe(false);
    const hidden = renderHook(() => useCanvasAgentHost(hostInput({ viewApiRef: { current: { getView: () => null } as never } })));
    expect(hidden.result.current.getView()).toBeNull();
  });

  describe('redo against the real canvas history', () => {
    const image = (id: string, x: number) => ({ id, x, y: 0, width: 10, height: 10, mediaType: 'image' }) as unknown as CanvasImage;
    const setupHistory = () => renderHook(() => {
      const history = useCanvasHistory({ images: [image('a', 0)], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH });
      const host = useCanvasAgentHost(hostInput({
        getCanvasDocument: history.getCanvasDocument,
        mutateCanvas: history.setState,
        undoCanvas: history.undo,
        redoCanvas: history.redo,
        getHistoryNeighbors: history.getHistoryNeighbors,
      }));
      return { history, host };
    });
    const moveA = async (result: { current: { host: CanvasAgentHost } }, x: number) => {
      let pending: Promise<string | null> = Promise.resolve(null);
      act(() => { pending = result.current.host.applyCanvasEdit({ kind: 'move', positions: new Map([['a', { x, y: 0 }]]) }); });
      const editId = await pending;
      if (!editId) throw new Error('The edit was not recorded.');
      return editId;
    };
    const xOfA = (result: { current: { history: ReturnType<typeof useCanvasHistory> } }) => result.current.history.getCanvasDocument().images[0].x;

    it('redoes an assistant undo', async () => {
      const { result } = setupHistory();
      const editId = await moveA(result, 50);
      act(() => { expect(result.current.host.undoEdit(editId, 'agent')).toBe(true); });
      expect(xOfA(result)).toBe(0);
      expect(result.current.host.historyMoveLanded()).toBe(true);
      act(() => { expect(result.current.host.redoEdit()).toBe('redone'); });
      expect(xOfA(result)).toBe(50);
      expect(result.current.host.historyMoveLanded()).toBe(true);
      expect(result.current.host.canUndoEdit(editId)).toBe(true);
    });

    it('never redoes a user undo', async () => {
      const { result } = setupHistory();
      const editId = await moveA(result, 50);
      act(() => { result.current.host.undoEdit(editId); });
      act(() => { expect(result.current.host.redoEdit()).toBe('nothing_to_redo'); });
      expect(xOfA(result)).toBe(0);
    });

    it('refuses after a user edit, a user undo or redo, or a new document', async () => {
      const cases: Array<(history: ReturnType<typeof useCanvasHistory>) => void> = [
        history => history.setState(state => ({ ...state, images: [...state.images, image('c', 9)] })),
        history => history.undo(),
        history => { history.undo(); history.redo(); history.redo(); history.setState(state => ({ ...state })); },
        history => history.resetHistory({ images: [image('a', 0)], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH }),
      ];
      for (const change of cases) {
        const { result, unmount } = setupHistory();
        act(() => result.current.history.setState(state => ({ ...state, images: [...state.images, image('b', 5)] })));
        const editId = await moveA(result, 50);
        act(() => { result.current.host.undoEdit(editId, 'agent'); });
        act(() => change(result.current.history));
        const before = result.current.history.getCanvasDocument().state;
        act(() => { expect(result.current.host.redoEdit()).toBe('canvas_changed'); });
        expect(result.current.history.getCanvasDocument().state).toBe(before);
        unmount();
      }
    });
  });

  it('commits assistant note and stroke edits as undoable history entries', async () => {
    const { result } = renderHook(() => {
      const history = useCanvasHistory({ images: [], paths: [{ points: [{ x: 0, y: 0 }], color: '#fff', size: 2, tool: 'annotate' }] as unknown as AppState['paths'], notes: [{ id: 'n1', text: 'old' }], nodeGraph: EMPTY_NODE_GRAPH });
      const host = useCanvasAgentHost(hostInput({
        getCanvasDocument: history.getCanvasDocument,
        mutateCanvas: history.setState,
        undoCanvas: history.undo,
        redoCanvas: history.redo,
        getHistoryNeighbors: history.getHistoryNeighbors,
        notes: { current: history.displayedNotes, commit: update => history.commit({ notes: update(history.displayedNotes) }), nextLabel: () => 1, show: vi.fn() },
      }));
      return { history, host };
    });
    let pending: Promise<string | null> = Promise.resolve(null);
    act(() => { pending = result.current.host.applyCanvasEdit({ kind: 'notes', update: notes => notes.map(note => ({ ...note, text: 'new' })) }); });
    const noteEdit = await pending;
    expect(result.current.host.getNotes()).toEqual([{ id: 'n1', text: 'new' }]);
    expect(result.current.host.getStrokeCount()).toBe(1);
    act(() => { pending = result.current.host.applyCanvasEdit({ kind: 'clearStrokes' }); });
    const strokeEdit = await pending;
    expect(result.current.host.getStrokeCount()).toBe(0);
    expect(noteEdit).not.toBeNull();
    act(() => { expect(result.current.host.undoEdit(strokeEdit as string, 'agent')).toBe(true); });
    expect(result.current.host.getStrokeCount()).toBe(1);
    act(() => { expect(result.current.host.undoEdit(noteEdit as string, 'agent')).toBe(true); });
    expect(result.current.host.getNotes()).toEqual([{ id: 'n1', text: 'old' }]);
  });

  it('shows the agent blind test codenames instead of model ids and names', () => {
    const mapping = new Map<string, string>();
    const input = hostInput({
      selectedModelId: 'fal-ai/flux',
      blindTestMapping: mapping,
      getModelOptions: () => [{ value: 'fal-ai/flux', label: 'Flux' }, { value: 'fal-ai/kling', label: 'Kling' }],
    });
    const { result } = renderHook(() => useCanvasAgentHost(input));
    const options = result.current.getModelOptions('image');
    expect(options.map(option => option.value)).toEqual([mapping.get('fal-ai/flux'), mapping.get('fal-ai/kling')]);
    expect(options.every(option => option.label === option.value && !/flux|kling/i.test(option.label))).toBe(true);
    expect(result.current.getSnapshot().selectedModelId).toBe(mapping.get('fal-ai/flux'));
    expect(result.current.describeModel('fal-ai/kling', 'Kling')).toBe(mapping.get('fal-ai/kling'));
    expect(result.current.modelNamesHidden()).toBe(true);
  });

  it('gives blind test settings neutral ids and choices that map back to the real ones', () => {
    const onChange = vi.fn();
    const input = hostInput({
      blindTestMapping: new Map(),
      modelControls: [
        control(),
        control({ id: 'jimeng-seedance2-version-select', ariaLabel: 'Select Jimeng Seedance 2 channel', value: 'seedance2.0fast', onChange,
          options: [{ value: 'seedance2.0fast', label: 'Standard Fast' }, { value: 'seedance2.0_vip', label: 'VIP' }] }),
      ],
    });
    const { result } = renderHook(() => useCanvasAgentHost(input));
    const settings = result.current.getSnapshot().settings;
    expect(settings[1]).toMatchObject({ id: 'setting-2', label: 'Select the model channel', value: 'choice-1' });
    expect(JSON.stringify(settings)).not.toMatch(/seedance|jimeng/i);
    expect(result.current.setControl('jimeng-seedance2-version-select', 'choice-2')).toBe(false);
    expect(result.current.setControl('setting-2', 'seedance2.0_vip')).toBe(false);
    expect(result.current.setControl('setting-2', 'choice-2')).toBe(true);
    expect(onChange).toHaveBeenCalledWith('seedance2.0_vip');
    expect(JSON.stringify(result.current.getSettingsDisplay())).not.toMatch(/seedance|jimeng/i);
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
    const document = { version: 1, images: [] as never[], state: { images: [], nodeGraph: EMPTY_NODE_GRAPH } as unknown as AppState };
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
