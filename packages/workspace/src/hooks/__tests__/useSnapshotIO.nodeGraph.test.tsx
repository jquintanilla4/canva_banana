import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tool } from '../../types';
import { materializeSnapshotBinary, restoreSnapshotFromFile, type SnapshotBinary } from '../../services/snapshotService';
import { saveBackupSessionBinary } from '../../services/backupService';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../../services/nodeGraph/types';
import type { SavedNodePlace } from '../../services/nodeGraph/nodeViewPlace';
import { generateNode, graphOf } from '../../services/nodeGraph/__tests__/fixtures';
import { useCanvasHistory } from '../useCanvasHistory';
import { useSnapshotIO } from '../useSnapshotIO';
import type { SelectionStateResult } from '../useSelectionState';
import type { UseFalSettingsResult } from '../useFalSettings';

vi.mock('../../services/backupService', () => ({
  SAFETY_BACKUP_LIMIT: 5,
  listBackupSessions: async () => vi.mocked(saveBackupSessionBinary).mock.calls.map(([session]) => session),
  pruneSafetyBackups: vi.fn(async () => {}),
  pruneBackupSessions: vi.fn(async () => {}),
  saveBackupSessionBinary: vi.fn(async () => {}),
}));

afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); });

const ignore = () => {};
const settersFor = <T,>(values: object) => new Proxy(values, {
  get: (target, key) => key in target ? Reflect.get(target, key) : String(key).startsWith('set') || String(key).startsWith('handle') ? ignore : undefined,
}) as T;

const fal = settersFor<UseFalSettingsResult>({ flux3KeyframeTimings: [] });
const selection = settersFor<SelectionStateResult>({ selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], seedanceReferenceOrderIds: [], elementImageIds: [], videoLastFrameImageId: null });
const noteLabelCounterRef = { current: 1 };
const nodeViewPlace = { save: vi.fn<() => SavedNodePlace | undefined>(), restore: vi.fn<(value: unknown) => void>() };

const renderCanvas = () => renderHook(() => {
  const history = useCanvasHistory();
  const io = useSnapshotIO({
    ui: settersFor({ appMode: 'CANVAS', tool: Tool.PAN, brushSize: 20, eraserSize: 20, brushColor: '#ff0000', prompt: history.prompt, setPrompt: history.setPrompt, apiProvider: 'fal' }),
    fal,
    selection,
    noteLabelCounterRef,
    nodeViewPlace,
    displayedImages: history.displayedImages,
    displayedNotes: history.displayedNotes,
    displayedPaths: history.displayedPaths,
    nodeGraph: history.nodeGraph,
    resetHistory: history.resetHistory,
    providerAvailability: { google: true, fal: true },
    availableProviders: ['google', 'fal'],
    autosaveEnabled: true,
  });
  return { history, io };
});

const drafted = (id: string) => graphOf({ nodes: [generateNode(id)] });
const fileOf = async (binary: SnapshotBinary) => new File([await materializeSnapshotBinary(binary)], 'scene.bcsnap');
const graphIn = async (binary: SnapshotBinary) => (
  await restoreSnapshotFromFile(await fileOf(binary), { brushSize: 1, eraserSize: 1, brushColor: '#000000' })
).nodeGraph;
const lastSavedGraph = () => graphIn(vi.mocked(saveBackupSessionBinary).mock.lastCall![1]);

describe('useSnapshotIO node graph', () => {
  it('writes the place of the node view with the project and hands it back on opening', async () => {
    const saved = { x: -340, y: 25, zoom: 0.8, width: 1200, height: 800 };
    nodeViewPlace.save.mockReturnValue(saved);
    const { result } = renderCanvas();
    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('one') })));
    await act(() => result.current.io.saveSafetyBackup());
    const file = await fileOf(vi.mocked(saveBackupSessionBinary).mock.lastCall![1]);
    const versionBefore = result.current.history.getCanvasDocument().version;
    nodeViewPlace.restore.mockImplementationOnce(() => { expect(result.current.history.getCanvasDocument().version).toBe(versionBefore + 1); });
    await act(() => result.current.io.importSnapshotFromFile(file));
    expect(nodeViewPlace.restore).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it('copies a project again when only a group was made, renamed or removed', async () => {
    const { result } = renderCanvas();
    const copyWith = async (nodeGraph: NodeGraphState) => {
      act(() => result.current.history.setState(state => ({ ...state, nodeGraph })));
      return [await act(() => result.current.io.saveSafetyBackup()), await lastSavedGraph()];
    };
    const plain = graphOf({ nodes: [generateNode('one'), { id: 'cut', kind: 'imageTool', tool: 'removeBackground' }] });
    const grouped = (title: string): NodeGraphState => ({ ...plain, groups: [{ id: 'g', title, color: 'image', nodeIds: ['one', 'cut'] }] });
    for (const nodeGraph of [plain, grouped('First'), grouped('Second'), plain]) expect(await copyWith(nodeGraph)).toEqual(['saved', nodeGraph]);
    act(() => result.current.history.undo());
    expect(result.current.history.nodeGraph).toEqual(grouped('Second'));
  });

  it('copies a project again after each new or picked draft of an AI text node, and undoes it', async () => {
    const { result } = renderCanvas();
    const written = (drafts: string[], pickedDraft: number) => graphOf({ nodes: [{ id: 'writer', kind: 'aiText', instruction: 'Write', llmModelId: 'llm', drafts, pickedDraft }] });
    for (const nodeGraph of [written([], 0), written(['one'], 0), written(['one', 'two'], 1), written(['one', 'two'], 0)]) {
      act(() => result.current.history.setState(state => ({ ...state, nodeGraph })));
      expect(await act(() => result.current.io.saveSafetyBackup())).toBe('saved');
      expect(await lastSavedGraph()).toEqual(nodeGraph);
    }
    act(() => result.current.history.undo());
    expect(result.current.history.nodeGraph).toEqual(written(['one', 'two'], 1));
  });

  it('copies a project that holds only a draft node, once, and again after each graph change', async () => {
    const { result } = renderCanvas();
    const copy = () => act(() => result.current.io.saveSafetyBackup());
    expect(await copy()).toBe('skipped_empty');
    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('one') })));
    expect(await copy()).toBe('saved');
    expect(await lastSavedGraph()).toEqual(drafted('one'));
    expect(await copy()).toBe('skipped_unchanged');
    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('typing') })));
    expect(await copy()).toBe('saved');
    expect(await lastSavedGraph()).toEqual(drafted('typing'));
  });

  it('exports, opens, backs up and autosaves the graph, and replaces it with the one in the next file', async () => {
    const { result } = renderCanvas();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('exported') })));
    await act(async () => { await result.current.io.exportSnapshot({ allowPicker: false }); });
    expect(await lastSavedGraph()).toEqual(drafted('exported'));
    const file = await fileOf(vi.mocked(saveBackupSessionBinary).mock.lastCall![1]);

    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('autosaved') })));
    await act(async () => { result.current.io.autosaveSnapshot(); await vi.waitFor(() => expect(saveBackupSessionBinary).toHaveBeenCalledTimes(2)); });
    expect(await lastSavedGraph()).toEqual(drafted('autosaved'));

    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('typing') })));
    await act(async () => { await result.current.io.importSnapshotFromFile(file, { throwOnError: true }); });
    expect(result.current.history.nodeGraph).toEqual(drafted('exported'));
    expect(result.current.history.canUndo).toBe(false);
    expect(await act(() => result.current.io.saveSafetyBackup())).toBe('skipped_unchanged');

    const older = new File([JSON.stringify({ version: 1, createdAt: '', state: { images: [], notes: [], paths: [] } })], 'older.json');
    await act(async () => { await result.current.io.importSnapshotFromFile(older, { throwOnError: true }); });
    expect(result.current.history.nodeGraph).toEqual(EMPTY_NODE_GRAPH);
  });

  it('writes the graph for a host', async () => {
    const { result } = renderCanvas();
    act(() => result.current.history.setState(state => ({ ...state, nodeGraph: drafted('typing') })));
    const parts: BlobPart[] = [];
    await result.current.io.writeSnapshot({ write: async data => { parts.push(data as BlobPart); } });
    const restored = await restoreSnapshotFromFile(new File(parts, 'host.bcsnap'), { brushSize: 1, eraserSize: 1, brushColor: '#000000' });
    expect(restored.nodeGraph).toEqual(drafted('typing'));
  });
});
