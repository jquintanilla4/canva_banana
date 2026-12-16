import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBackupSessionBinary } from '../../services/backupService';
import { materializeSnapshotBinary } from '../../services/snapshotService';
import { Tool, type CanvasNote } from '../../types';
import { useCanvasHistory } from '../useCanvasHistory';
import type { UseFalSettingsResult } from '../useFalSettings';
import type { SelectionStateResult } from '../useSelectionState';
import { useSnapshotIO, type SnapshotCloseOptions, type SnapshotCloseOutcome } from '../useSnapshotIO';

vi.mock('../../services/backupService', () => ({
  SAFETY_BACKUP_LIMIT: 5,
  pruneSafetyBackups: vi.fn(async () => {}),
  pruneBackupSessions: vi.fn(async () => {}),
  saveBackupSessionBinary: vi.fn(async () => {}),
}));

const note: CanvasNote = { id: 'note', text: 'Work' };

const settersFor = <T,>(values: object) => new Proxy(values, {
  get: (target, key) => key in target ? Reflect.get(target, key) : String(key).startsWith('set') || String(key).startsWith('handle') ? () => {} : undefined,
}) as T;

const renderCanvas = () => {
  const setSelectedImageIds = vi.fn();
  const setError = vi.fn();
  const noteLabelCounterRef = { current: 7 };
  const rendered = renderHook(() => {
    const history = useCanvasHistory();
    const io = useSnapshotIO({
      ui: settersFor({ appMode: 'CANVAS', tool: Tool.PAN, brushSize: 20, eraserSize: 20, brushColor: '#ff0000', prompt: history.prompt, setPrompt: history.setPrompt, setError, apiProvider: 'fal' }),
      fal: settersFor<UseFalSettingsResult>({ flux3KeyframeTimings: [] }),
      selection: settersFor<SelectionStateResult>({ selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], seedanceReferenceOrderIds: [], elementImageIds: [], videoLastFrameImageId: null, setSelectedImageIds }),
      noteLabelCounterRef,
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
  const { result } = rendered;
  const addNote = () => act(() => { result.current.history.setState(state => ({ ...state, notes: [note] })); result.current.history.setPrompt('A prompt'); });
  const exportFile = async () => { await act(async () => { await result.current.io.exportSnapshot(); }); };
  const close = async (options?: SnapshotCloseOptions) => {
    let outcome: SnapshotCloseOutcome | undefined;
    await act(async () => { outcome = await result.current.io.closeSnapshot(options); });
    return outcome;
  };
  return { result, addNote, exportFile, close, setError, setSelectedImageIds, noteLabelCounterRef };
};

const createFile = () => {
  const writes: string[] = [];
  const handle = {
    name: 'scene.bcsnap',
    createWritable: vi.fn(async () => {
      let text = '';
      return {
        write: async (data: Uint8Array | string | Blob) => { text += typeof data === 'string' ? data : new TextDecoder().decode(data instanceof Blob ? await data.arrayBuffer() : data); },
        close: async () => { writes.push(text); },
        abort: async () => {},
      };
    }),
  };
  return { handle, writes };
};

let file: ReturnType<typeof createFile>;

beforeEach(() => {
  file = createFile();
  Object.assign(window, { showSaveFilePicker: vi.fn(async () => file.handle) });
});

afterEach(() => {
  Reflect.deleteProperty(window, 'showSaveFilePicker');
  vi.clearAllMocks();
});

describe('closing a snapshot', () => {
  it('empties the canvas, forgets undo and lets go of the file', async () => {
    const { result, addNote, exportFile, close, setSelectedImageIds, noteLabelCounterRef } = renderCanvas();
    addNote();
    await exportFile();
    expect(result.current.io.activeSnapshotFileName).toBe('scene.bcsnap');

    expect(await close()).toEqual({ status: 'closed', fileName: 'scene.bcsnap' });
    expect(result.current.io.activeSnapshotFileName).toBeNull();
    expect(result.current.io.hasSnapshotFileTarget()).toBe(false);
    expect(result.current.history.displayedNotes).toEqual([]);
    expect(result.current.history.prompt).toBe('');
    expect(setSelectedImageIds).toHaveBeenLastCalledWith([]);
    expect(noteLabelCounterRef.current).toBe(1);
    act(() => { result.current.history.undo(); });
    expect(result.current.history.displayedNotes).toEqual([]);
  });

  it('finishes a save that was already queued with the old canvas, and never saves the empty one to the file', async () => {
    const { result, addNote, exportFile, close } = renderCanvas();
    addNote();
    await exportFile();
    act(() => { result.current.io.autosaveSnapshot(); });
    await close();
    await act(async () => { result.current.io.autosaveSnapshot(); });
    expect(await result.current.io.saveSnapshotNow()).toEqual({ status: 'no_target' });
    await vi.waitFor(() => expect(file.writes).toHaveLength(3));
    file.writes.forEach(text => expect(text).toContain('Work'));
  });

  const editNote = (result: ReturnType<typeof renderCanvas>['result'], text: string) => act(() => {
    result.current.history.setState(state => ({ ...state, notes: [{ ...note, text }] }));
  });

  it('saves the latest edits to the file, including ones made while the guard was working', async () => {
    const { addNote, exportFile, result } = renderCanvas();
    addNote();
    await exportFile();
    let agree: () => void = () => {};
    let closing: Promise<unknown> = Promise.resolve();
    act(() => { closing = result.current.io.closeSnapshot({ beforeActivate: () => new Promise<void>(resolve => { agree = resolve; }) }); });
    editNote(result, 'Last edit');
    await act(async () => { agree(); expect(await closing).toMatchObject({ status: 'closed' }); });
    await vi.waitFor(() => expect(file.writes).toHaveLength(2));
    expect(file.writes[1]).toContain('Last edit');
    expect(file.writes[1]).toContain('"noteLabelCounter":7');
    expect(file.writes[1]).toContain('A prompt');
  });

  it.each([
    ['everything was deleted', []],
    ['an item was deleted', [{ ...note, id: 'other' }]],
  ])('leaves the file alone when %s', async (_name, notes) => {
    const { addNote, exportFile, close, result } = renderCanvas();
    addNote();
    await exportFile();
    act(() => { result.current.history.setState(state => ({ ...state, notes })); });
    expect(await close()).toMatchObject({ status: 'closed' });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(file.writes).toHaveLength(1);
    expect(file.writes[0]).toContain('Work');
  });

  it('leaves the file alone when closing is cancelled', async () => {
    const { addNote, exportFile, close, result } = renderCanvas();
    addNote();
    await exportFile();
    editNote(result, 'Last edit');
    expect(await close({ beforeActivate: async () => false })).toEqual({ status: 'cancelled' });
    expect(file.writes).toHaveLength(1);
  });

  it('closes at once when the file is slow, and opens a file only after that save ends', async () => {
    const { addNote, exportFile, result } = renderCanvas();
    addNote();
    await exportFile();
    let release: () => void = () => {};
    const write = file.handle.createWritable.getMockImplementation()!;
    file.handle.createWritable.mockImplementationOnce(async () => { await new Promise<void>(resolve => { release = resolve; }); return write(); });
    const showOpenFilePicker = vi.fn(async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); });
    Object.assign(window, { showOpenFilePicker });
    let agree: () => void = () => {};
    let closing: Promise<unknown> = Promise.resolve();
    act(() => { closing = result.current.io.closeSnapshot({ beforeActivate: () => new Promise<void>(resolve => { agree = resolve; }) }); });
    let opening: Promise<unknown> = Promise.resolve();
    await act(async () => { opening = result.current.io.importSnapshotWithPicker(() => {}); });
    await act(async () => { agree(); expect(await closing).toMatchObject({ status: 'closed' }); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledTimes(2));
    expect(showOpenFilePicker).not.toHaveBeenCalled();
    await act(async () => { release(); await opening; });
    expect(showOpenFilePicker).toHaveBeenCalledOnce();
    expect(file.writes).toHaveLength(2);
    Reflect.deleteProperty(window, 'showOpenFilePicker');
  });

  it('closes and says so when the file cannot be written', async () => {
    const { addNote, exportFile, close, setError } = renderCanvas();
    addNote();
    await exportFile();
    file.handle.createWritable.mockRejectedValue(new Error('read-only'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await close()).toMatchObject({ status: 'closed' });
    await vi.waitFor(() => expect(setError).toHaveBeenLastCalledWith({ key: 'snapshot.closeSaveFailed', values: { name: 'scene.bcsnap' } }));
    log.mockRestore();
  });

  it('changes nothing when the guard refuses', async () => {
    const { result, addNote, exportFile, close } = renderCanvas();
    addNote();
    await exportFile();
    expect(await close({ beforeActivate: async () => false })).toEqual({ status: 'cancelled' });
    await expect(result.current.io.closeSnapshot({ beforeActivate: async () => { throw new Error('refused'); } })).rejects.toThrow('refused');
    expect(result.current.history.displayedNotes).toEqual([note]);
    expect(result.current.io.hasSnapshotFileTarget()).toBe(true);
  });

  it('has nothing to close on an untitled empty canvas', async () => {
    const { close } = renderCanvas();
    const beforeActivate = vi.fn();
    expect(await close({ beforeActivate })).toEqual({ status: 'nothing_open' });
    expect(beforeActivate).not.toHaveBeenCalled();
  });

  it('waits for an export instead of pulling the canvas from under it', async () => {
    const { result, addNote, close } = renderCanvas();
    addNote();
    let choose: (handle: unknown) => void = () => {};
    Object.assign(window, { showSaveFilePicker: () => new Promise(resolve => { choose = resolve; }) });
    let exporting: Promise<unknown> = Promise.resolve();
    act(() => { exporting = result.current.io.exportSnapshot(); });
    expect(await close()).toEqual({ status: 'exporting' });
    await act(async () => { choose(file.handle); await exporting; });
    expect(file.writes[0]).toContain('Work');
    expect(await close()).toMatchObject({ status: 'closed' });
  });

  it('gives way to a file that is opened during the safety copy', async () => {
    const { result, addNote, close } = renderCanvas();
    addNote();
    let bytes = new Blob();
    vi.mocked(saveBackupSessionBinary).mockImplementationOnce(async (_record, binary) => { bytes = await materializeSnapshotBinary(binary); });
    await act(async () => { await result.current.io.saveSafetyBackup(); });
    const outcome = await close({
      beforeActivate: async () => { await result.current.io.importSnapshotFromFile(new File([bytes], 'other.bcsnap'), { throwOnError: true }); },
    });
    expect(outcome).toEqual({ status: 'superseded' });
    expect(result.current.io.activeSnapshotFileName).toBe('other.bcsnap');
    expect(result.current.history.displayedNotes).toMatchObject([{ text: 'Work' }]);
  });
});
