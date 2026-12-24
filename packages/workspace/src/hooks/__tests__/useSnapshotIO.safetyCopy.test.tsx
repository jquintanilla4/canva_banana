import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Tool, type CanvasNote } from '../../types';
import { materializeSnapshotBinary } from '../../services/snapshotService';
import { listBackupSessions, saveBackupSessionBinary } from '../../services/backupService';
import { useCanvasHistory } from '../useCanvasHistory';
import { useSnapshotIO } from '../useSnapshotIO';
import type { SelectionStateResult } from '../useSelectionState';
import type { UseFalSettingsResult } from '../useFalSettings';

vi.mock('../../services/backupService', () => ({
  SAFETY_BACKUP_LIMIT: 5,
  listBackupSessions: vi.fn(async () => vi.mocked(saveBackupSessionBinary).mock.calls.map(([session]) => session)),
  pruneSafetyBackups: vi.fn(async () => {}),
  pruneBackupSessions: vi.fn(async () => {}),
  saveBackupSessionBinary: vi.fn(async () => {}),
}));

afterEach(() => { vi.clearAllMocks(); });

const note: CanvasNote = { id: 'note', text: 'Loaded' };

const settersFor = <T,>(values: object) => new Proxy(values, {
  get: (target, key) => key in target ? Reflect.get(target, key) : String(key).startsWith('set') || String(key).startsWith('handle') ? () => {} : undefined,
}) as T;

const renderCanvas = () => renderHook(() => {
  const history = useCanvasHistory();
  const io = useSnapshotIO({
    ui: settersFor({ appMode: 'CANVAS', tool: Tool.PAN, brushSize: 20, eraserSize: 20, brushColor: '#ff0000', prompt: history.prompt, setPrompt: history.setPrompt, fluxImageLayout: history.fluxImageLayout, apiProvider: 'fal' }),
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
    autosaveEnabled: false,
  });
  return { history, io };
});

it.each(['deleted', 'overwritten'])('makes a safety copy after the restored backup is %s', async change => {
  const { result } = renderCanvas();
  act(() => { result.current.history.setState(state => ({ ...state, notes: [note] })); });
  let bytes = new Blob();
  vi.mocked(saveBackupSessionBinary).mockImplementationOnce(async (_, binary) => { bytes = await materializeSnapshotBinary(binary); });
  await act(() => result.current.io.saveSafetyBackup());
  const backup = vi.mocked(saveBackupSessionBinary).mock.calls[0][0];
  await act(() => result.current.io.importSnapshotFromFile(new File([bytes], 'scene.bcsnap'), { backup, throwOnError: true }));
  expect(await act(() => result.current.io.saveSafetyBackup())).toBe('skipped_unchanged');
  vi.mocked(listBackupSessions).mockResolvedValueOnce(change === 'deleted' ? [] : [{ ...backup, revision: 'other' }]);
  expect(await act(() => result.current.io.saveSafetyBackup())).toBe('saved');
});

it('copies only work that is not already stored, including a note still being typed and the prompt', async () => {
  const { result } = renderCanvas();
  const copy = async () => {
    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.io.saveSafetyBackup(); });
    return outcome;
  };
  act(() => { result.current.history.setState(state => ({ ...state, notes: [note] })); });
  let bytes = new Blob();
  vi.mocked(saveBackupSessionBinary).mockImplementationOnce(async (_record, binary) => { bytes = await materializeSnapshotBinary(binary); });
  expect(await copy()).toBe('saved');
  expect(await copy()).toBe('skipped_unchanged');

  const load = (hostManagedPersistence = false) => act(async () => {
    await result.current.io.importSnapshotFromFile(new File([bytes], 'scene.bcsnap'), { throwOnError: true, hostManagedPersistence });
  });
  await load();
  expect(result.current.history.displayedNotes).toMatchObject([{ text: 'Loaded' }]);
  expect(await copy()).toBe('skipped_unchanged');

  act(() => { result.current.history.setLiveNotes([{ ...note, text: 'Still typing' }]); });
  expect(await copy()).toBe('saved');

  await load();
  act(() => { result.current.history.setPrompt('A long new prompt'); });
  expect(await copy()).toBe('saved');

  await load(true);
  expect(await copy()).toBe('saved');
});
