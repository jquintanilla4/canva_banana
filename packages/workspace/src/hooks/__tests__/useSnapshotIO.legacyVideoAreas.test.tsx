import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Tool } from '../../types';
import type { UiMessage } from '../../localization/uiMessage';
import { pruneOriginalBackups, pruneSafetyBackups, saveBackupSessionBinary, saveBackupSessionSource } from '../../services/backupService';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';
import { buildSnapshotBinaryFromState, materializeSnapshotBinary, restoreSnapshotFromFile, type SnapshotMetaState } from '../../services/snapshotService';
import { useCanvasHistory } from '../useCanvasHistory';
import type { SelectionStateResult } from '../useSelectionState';
import type { UseFalSettingsResult } from '../useFalSettings';
import { useSnapshotIO } from '../useSnapshotIO';

vi.mock('../../services/backupService', () => ({
  SAFETY_BACKUP_LIMIT: 5,
  ORIGINAL_BACKUP_LIMIT: 5,
  pruneOriginalBackups: vi.fn(async () => {}),
  pruneSafetyBackups: vi.fn(async () => {}),
  pruneBackupSessions: vi.fn(async () => {}),
  saveBackupSessionBinary: vi.fn(async () => {}),
  saveBackupSessionSource: vi.fn(async () => {}),
}));

const OPTIONS = { brushSize: 10, eraserSize: 10, brushColor: '#000000' };

const settersFor = <T,>(values: object) => new Proxy(values, {
  get: (target, key) => (key in target ? Reflect.get(target, key) : String(key).startsWith('set') || String(key).startsWith('handle') ? () => {} : undefined),
}) as T;

const buildFile = async (withAreas = true) => {
  const binary = await buildSnapshotBinaryFromState({ images: [], notes: [{ id: 'note', text: 'Kept' }], paths: [], nodeGraph: EMPTY_NODE_GRAPH, meta: {} as SnapshotMetaState });
  const state = {
    ...binary.manifest.state,
    ...(withAreas ? { videoPromptAreas: [{ id: 'area', label: 'Area', orderedMediaIds: [] }, { id: 'empty' }], videoPromptBars: [{ id: 'bar', assignedAreaId: 'area', prompt: 'A fox' }] } : {}),
  };
  return new File([await materializeSnapshotBinary({ ...binary, manifest: { ...binary.manifest, state } })], 'old.bcsnap');
};

const createHandle = (name: string, log: string[]) => {
  const written: BlobPart[][] = [];
  const createWritable = vi.fn(async () => {
    const parts: BlobPart[] = [];
    return { write: async (part: BlobPart) => { parts.push(part); }, close: async () => { written.push(parts); log.push(`write ${name}`); }, abort: async () => {} };
  });
  return { handle: { name, createWritable } as unknown as FileSystemFileHandle, createWritable, read: () => new File(written.at(-1) ?? [], name) };
};

const renderProject = () => renderHook(() => {
  const history = useCanvasHistory();
  const [error, setError] = useState<UiMessage | null>(null);
  const [toast, setToastMessage] = useState<UiMessage | null>(null);
  const io = useSnapshotIO({
    ui: settersFor({ appMode: 'CANVAS', tool: Tool.PAN, ...OPTIONS, prompt: history.prompt, setPrompt: history.setPrompt, apiProvider: 'fal', setError, setToastMessage }),
    fal: settersFor<UseFalSettingsResult>({}),
    selection: settersFor<SelectionStateResult>({ selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], seedanceReferenceOrderIds: [], elementImageIds: [], videoLastFrameImageId: null }),
    noteLabelCounterRef: { current: 1 },
    displayedImages: history.displayedImages,
    displayedNotes: history.displayedNotes,
    displayedPaths: history.displayedPaths,
    nodeGraph: history.nodeGraph,
    resetHistory: history.resetHistory,
    providerAvailability: { google: true, fal: true },
    availableProviders: ['google', 'fal'],
    autosaveEnabled: true,
  });
  return { history, io, error, toast };
});

const openProject = async (file: File, handle?: FileSystemFileHandle) => {
  const { result } = renderProject();
  await act(async () => { await result.current.io.importSnapshotFromFile(file, { throwOnError: true, ...(handle ? { autosaveTarget: handle } : {}) }); });
  const save = () => act(async () => { await result.current.io.saveSnapshotNow(); });
  return { result, save };
};

const exportTo = async ({ result }: Awaited<ReturnType<typeof openProject>>, handle: FileSystemFileHandle) => {
  vi.stubGlobal('showSaveFilePicker', async () => handle);
  await act(async () => { await result.current.io.exportSnapshot(); });
};

const log: string[] = [];

beforeEach(() => {
  log.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(saveBackupSessionSource).mockImplementation(async () => { log.push('keep original'); });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(saveBackupSessionSource).mockReset();
  [pruneOriginalBackups, pruneSafetyBackups, saveBackupSessionBinary].forEach(mock => vi.mocked(mock).mockClear());
});

it('says how many areas became nodes, offers the node view, and writes nothing by opening', async () => {
  const { handle, createWritable } = createHandle('old.bcsnap', log);
  const { result } = await openProject(await buildFile(), handle);
  expect(result.current.toast).toEqual({ key: 'snapshot.videoAreasAreNodes', values: { count: 2 }, action: 'openNodes' });
  expect(result.current.history.nodeGraph.nodes).toHaveLength(2);
  expect(result.current.history.canUndo).toBe(false);
  expect(createWritable).not.toHaveBeenCalled();
  expect(saveBackupSessionSource).not.toHaveBeenCalled();
  expect(saveBackupSessionBinary).not.toHaveBeenCalled();
});

it('keeps the original bytes as an original copy before the first save, and only once', async () => {
  const { handle, read } = createHandle('old.bcsnap', log);
  const file = await buildFile();
  const { save } = await openProject(file, handle);
  await save();
  await save();
  expect(log).toEqual(['keep original', 'write old.bcsnap', 'write old.bcsnap']);
  const [record, source] = vi.mocked(saveBackupSessionSource).mock.calls[0];
  expect(record).toMatchObject({ fileName: 'old.bcsnap', size: file.size, kind: 'original' });
  expect(source).toBe(file);
  expect(pruneOriginalBackups).toHaveBeenCalledWith(5, [record.id]);
  expect(pruneSafetyBackups).not.toHaveBeenCalled();
  const saved = await restoreSnapshotFromFile(read(), OPTIONS);
  expect(saved).toMatchObject({ migratedVideoAreaCount: 0, nodeGraph: { nodes: [{ id: 'video-area-0001-area' }, { id: 'video-area-0002-empty' }] } });
});

it('leaves the file alone and says so when the original cannot be kept, then tries again', async () => {
  const { handle, createWritable } = createHandle('old.bcsnap', log);
  vi.mocked(saveBackupSessionSource).mockRejectedValueOnce(new Error('Disk full'));
  const { result, save } = await openProject(await buildFile(), handle);
  await save();
  expect(createWritable).not.toHaveBeenCalled();
  expect(result.current.error).toEqual({ key: 'snapshot.originalNotKept' });
  await save();
  expect(log).toEqual(['keep original', 'write old.bcsnap']);
});

it.each([['OLD.bcsnap', ['keep original', 'write OLD.bcsnap']], ['copy.bcsnap', ['write copy.bcsnap']]])('keeps the original when it is exported over, and not for another name: %s', async (name, expected) => {
  const opened = await openProject(await buildFile());
  await exportTo(opened, createHandle(name, log).handle);
  expect(log).toEqual(expected);
});

it('keeps no copy of a file that was opened before a host took over', async () => {
  const { result } = await openProject(await buildFile());
  act(() => result.current.io.detachSnapshotTarget());
  await act(async () => { await result.current.io.writeSnapshot({ write: async () => {} }); });
  expect(saveBackupSessionSource).not.toHaveBeenCalled();
});

it('copies nothing for a file without areas', async () => {
  const { handle } = createHandle('old.bcsnap', log);
  const { result, save } = await openProject(await buildFile(false), handle);
  await save();
  expect(result.current.toast).toEqual({ key: 'snapshot.imported' });
  expect(log).toEqual(['write old.bcsnap']);
});
