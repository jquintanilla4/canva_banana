import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBackupSessionBinary } from '../../services/backupService';
import { materializeSnapshotBinary } from '../../services/snapshotService';
import { Tool, type CanvasNote } from '../../types';
import { useSaveSnapshot } from '../useSaveSnapshot';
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

const renderCanvas = (autosaveEnabled = true) => {
  const setSelectedImageIds = vi.fn();
  const setError = vi.fn();
  const setToastMessage = vi.fn();
  const noteLabelCounterRef = { current: 7 };
  const nodeViewPlace = { save: vi.fn(() => ({ x: 100, y: 0, width: 900, height: 500, zoom: 1 })), restore: vi.fn() };
  const rendered = renderHook(() => {
    const history = useCanvasHistory();
    const io = useSnapshotIO({
      ui: settersFor({ appMode: 'CANVAS', tool: Tool.PAN, brushSize: 20, eraserSize: 20, brushColor: '#ff0000', prompt: history.prompt, setPrompt: history.setPrompt, setError, setToastMessage, apiProvider: 'fal' }),
      fal: settersFor<UseFalSettingsResult>({ flux3KeyframeTimings: [] }),
      selection: settersFor<SelectionStateResult>({ selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], seedanceReferenceOrderIds: [], elementImageIds: [], videoLastFrameImageId: null, setSelectedImageIds }),
      noteLabelCounterRef, nodeViewPlace,
      displayedImages: history.displayedImages,
      displayedNotes: history.displayedNotes,
      displayedPaths: history.displayedPaths,
      nodeGraph: history.nodeGraph,
      resetHistory: history.resetHistory,
      providerAvailability: { google: true, fal: true },
      availableProviders: ['google', 'fal'],
      autosaveEnabled,
    });
    const manual = useSaveSnapshot({
      ...io, isBlocked: false, documentVersion: history.getCanvasDocument().version, closeFileMenu: vi.fn(), flushEditors: vi.fn(),
    });
    return { history, io, manual };
  });
  const { result } = rendered;
  const addNote = () => act(() => { result.current.history.setState(state => ({ ...state, notes: [note] })); result.current.history.setPrompt('A prompt'); });
  const exportFile = async () => { await act(async () => { await result.current.io.exportSnapshot(); }); };
  const close = async (options?: SnapshotCloseOptions) => {
    let outcome: SnapshotCloseOutcome | undefined;
    await act(async () => { outcome = await result.current.io.closeSnapshot(options); });
    return outcome;
  };
  return { result, nodeViewPlace, addNote, exportFile, close, setError, setToastMessage, setSelectedImageIds, noteLabelCounterRef };
};

const createFile = (name = 'scene.bcsnap') => {
  const writes: string[] = [];
  const bytes: Blob[] = [];
  const handle = {
    kind: 'file',
    name,
    getFile: vi.fn(async () => new File([bytes.at(-1)!], name)),
    createWritable: vi.fn(async () => {
      let text = '';
      const parts: BlobPart[] = [];
      return {
        write: async (data: Uint8Array<ArrayBuffer> | string | Blob) => { parts.push(data); text += typeof data === 'string' ? data : new TextDecoder().decode(data instanceof Blob ? await data.arrayBuffer() : data); },
        close: async () => { writes.push(text); bytes.push(new Blob(parts)); },
        abort: async () => {},
      };
    }),
  };
  return { handle, writes, bytes };
};

let file: ReturnType<typeof createFile>;
const savePicker = vi.fn(async () => file.handle);

beforeEach(() => {
  file = createFile();
  Object.assign(window, { showSaveFilePicker: savePicker });
});

afterEach(() => {
  Reflect.deleteProperty(window, 'showSaveFilePicker');
  Reflect.deleteProperty(window, 'showOpenFilePicker');
  Reflect.deleteProperty(window, 'canvaBananaDesktop');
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

  const pickToOpen = (handle: unknown) => {
    const picker = vi.fn(async () => [handle]);
    Object.assign(window, { showOpenFilePicker: picker });
    return picker;
  };

  const pauseNextWrite = (failure?: Error) => {
    let release: () => void = () => {};
    const write = file.handle.createWritable.getMockImplementation()!;
    file.handle.createWritable.mockImplementationOnce(async () => {
      await new Promise<void>(resolve => { release = resolve; });
      if (failure) throw failure;
      return write();
    });
    return () => release();
  };

  const closeWithSlowSave = async (failure?: Error) => {
    const canvas = renderCanvas();
    canvas.addNote();
    await canvas.exportFile();
    editNote(canvas.result, 'Last edit');
    const finishSave = pauseNextWrite(failure);
    expect(await canvas.close()).toMatchObject({ status: 'closed' });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledTimes(2));
    return { ...canvas, finishSave };
  };

  it.each([true, false])('waits for a manual save before reopening with autosave off (close first: %s)', async closeFirst => {
    const { result, addNote, exportFile, close } = renderCanvas(false);
    addNote();
    await exportFile();
    editNote(result, 'Last edit');
    const finish = pauseNextWrite();
    act(() => { void result.current.manual.handleSaveSnapshot(); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledTimes(2));
    if (closeFirst) {
      expect(await close()).toMatchObject({ status: 'closed' });
      expect(result.current.manual.saveProgress).toBeNull();
    }
    pickToOpen(file.handle);
    let opening!: Promise<unknown>;
    await act(async () => { opening = result.current.io.importSnapshotWithPicker(() => {}); });
    expect(file.handle.getFile).not.toHaveBeenCalled();
    await act(async () => { finish(); await opening; });
    expect(result.current.history.displayedNotes).toMatchObject([{ text: 'Last edit' }]);
    expect(file.writes).toHaveLength(2);
  });

  it('gives recovery guidance when desktop cannot start the first write', async () => {
    window.canvaBananaDesktop = { fileMenu: { beginSaveSnapshot: vi.fn().mockRejectedValue(new Error('EACCES')) } };
    const { result, addNote, setError } = renderCanvas(false);
    addNote();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await act(() => result.current.manual.handleSaveSnapshot());
    expect(setError).toHaveBeenLastCalledWith({ key: 'snapshot.saveFailedWithoutName' });
  });

  it('reports an aborted export write but stays silent when the user cancels the picker', async () => {
    const { result, addNote, setError, exportFile } = renderCanvas(false);
    addNote();
    const error = new DOMException('Write aborted', 'AbortError');
    savePicker.mockRejectedValueOnce(error);
    await exportFile();
    expect(setError).not.toHaveBeenCalled();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    file.handle.createWritable.mockRejectedValueOnce(error);
    await act(async () => { expect(await result.current.io.exportSnapshot()).toMatchObject({ status: 'failed' }); });
    expect(setError).toHaveBeenLastCalledWith(error.message);
  });

  it.each([new Error('ENOSPC'), new DOMException('Write aborted', 'AbortError')])('reports a first-save write failure with the chosen file name (%s)', async error => {
    const { result, addNote, setError } = renderCanvas(false);
    addNote();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    file.handle.createWritable.mockRejectedValueOnce(error);
    await act(() => result.current.manual.handleSaveSnapshot());
    expect(setError).toHaveBeenLastCalledWith({ key: 'snapshot.saveFailed', values: { name: file.handle.name } });
    expect(result.current.io.hasSnapshotFileTarget()).toBe(false);
  });

  it('writes an export to the same file after the older manual save', async () => {
    const { result, addNote, exportFile } = renderCanvas(false);
    addNote();
    await exportFile();
    const finish = pauseNextWrite();
    act(() => { void result.current.manual.handleSaveSnapshot(); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledTimes(2));
    editNote(result, 'Newer export');
    let exporting!: Promise<void>;
    await act(async () => { exporting = result.current.manual.handleExportSnapshot(); });
    expect(savePicker).toHaveBeenCalledTimes(2);
    expect(file.handle.createWritable).toHaveBeenCalledTimes(2);
    await act(async () => { finish(); await exporting; });
    expect(file.writes[2]).toContain('Newer export');
  });

  it('keeps saves in order when a picker is cancelled between them', async () => {
    const { result, addNote, exportFile } = renderCanvas(false);
    addNote();
    await exportFile();
    const finish = pauseNextWrite();
    act(() => { void result.current.manual.handleSaveSnapshot(); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledTimes(2));
    savePicker.mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await exportFile();
    editNote(result, 'After cancellation');
    let second!: Promise<void>;
    await act(async () => { second = result.current.manual.handleSaveSnapshot(); });
    expect(file.handle.createWritable).toHaveBeenCalledTimes(2);
    await act(async () => { finish(); await second; });
    expect(file.writes[2]).toContain('After cancellation');
  });

  it('sends an assistant save during export to the newly chosen file', async () => {
    const { result, addNote, exportFile } = renderCanvas(false);
    addNote();
    await exportFile();
    const original = file;
    file = createFile('new.bcsnap');
    const finish = pauseNextWrite();
    act(() => { void result.current.manual.handleExportSnapshot(); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledOnce());
    editNote(result, 'Assistant edit');
    await act(async () => {
      const saving = result.current.manual.saveNow();
      finish();
      expect(await saving).toMatchObject({ status: 'saved' });
    });
    expect(original.writes).toHaveLength(1);
    expect(file.writes[1]).toContain('Assistant edit');
  });

  it('saves the next edit to the newly chosen file without reopening the picker', async () => {
    const { result, addNote } = renderCanvas(false);
    addNote();
    const finish = pauseNextWrite();
    act(() => { void result.current.manual.handleSaveSnapshot(); });
    await vi.waitFor(() => expect(file.handle.createWritable).toHaveBeenCalledOnce());
    editNote(result, 'Second save');
    await act(async () => {
      const second = result.current.manual.handleSaveSnapshot();
      finish();
      await second;
    });
    expect(savePicker).toHaveBeenCalledOnce();
    expect(file.writes[1]).toContain('Second save');
  });

  it('captures a changed node viewport when the content is otherwise unchanged', async () => {
    const { result, addNote, exportFile, nodeViewPlace } = renderCanvas(false);
    addNote();
    await exportFile();
    const first = result.current.io.saveSnapshotNow();
    nodeViewPlace.save.mockReturnValue({ x: 200, y: 0, width: 900, height: 500, zoom: 1 });
    await Promise.all([first, result.current.io.saveSnapshotNow()]);
    expect(file.writes[1]).toContain('"nodeView":{"x":100');
    expect(file.writes[2]).toContain('"nodeView":{"x":200');
  });

  it('closes at once when the file is slow, and reopens that file with the edits once they are saved', async () => {
    const { result, finishSave, setToastMessage } = await closeWithSlowSave();
    pickToOpen(file.handle);
    let opening: Promise<unknown> = Promise.resolve();
    await act(async () => {
      opening = result.current.io.importSnapshotWithPicker(() => {});
      await new Promise(resolve => setTimeout(resolve, 450));
    });
    expect(file.handle.getFile).not.toHaveBeenCalled();
    expect(setToastMessage).toHaveBeenLastCalledWith({ key: 'snapshot.finishingSave', values: { name: 'scene.bcsnap' } });
    await act(async () => { finishSave(); expect(await opening).toEqual({ status: 'imported', fileName: 'scene.bcsnap' }); });
    expect(result.current.history.displayedNotes).toMatchObject([{ text: 'Last edit' }]);
  });

  it('opens another file without waiting for that save', async () => {
    const { result, finishSave } = await closeWithSlowSave();
    const other = createFile('other.bcsnap');
    other.bytes.push(file.bytes[0]);
    pickToOpen(other.handle);
    await act(async () => { expect(await result.current.io.importSnapshotWithPicker(() => {})).toMatchObject({ status: 'imported' }); });
    expect(result.current.io.activeSnapshotFileName).toBe('other.bcsnap');
    await act(async () => { finishSave(); });
    await vi.waitFor(() => expect(file.writes).toHaveLength(2));
  });

  it('lets a later open win over one that waits for the canvas to close', async () => {
    const { result, addNote, exportFile } = renderCanvas();
    addNote();
    await exportFile();
    let agree: () => void = () => {};
    let closing: Promise<unknown> = Promise.resolve();
    act(() => { closing = result.current.io.closeSnapshot({ beforeActivate: () => new Promise<void>(resolve => { agree = resolve; }) }); });
    pickToOpen(file.handle);
    let waiting: Promise<unknown> = Promise.resolve();
    await act(async () => { waiting = result.current.io.importSnapshotWithPicker(() => {}); });
    const other = createFile('other.bcsnap');
    other.bytes.push(file.bytes[0]);
    pickToOpen(other.handle);
    let later: Promise<unknown> = Promise.resolve();
    await act(async () => { later = result.current.io.importSnapshotWithPicker(() => {}); agree(); await closing; });
    await act(async () => { expect(await waiting).toEqual({ status: 'failed' }); expect(await later).toMatchObject({ status: 'imported' }); });
    expect(result.current.io.activeSnapshotFileName).toBe('other.bcsnap');
  });

  it('takes the saving message away when another file is opened instead', async () => {
    const { result, finishSave, setToastMessage } = await closeWithSlowSave();
    pickToOpen(file.handle);
    let waiting: Promise<unknown> = Promise.resolve();
    await act(async () => {
      waiting = result.current.io.importSnapshotWithPicker(() => {});
      await new Promise(resolve => setTimeout(resolve, 450));
    });
    const notice = setToastMessage.mock.lastCall?.[0];
    expect(notice).toMatchObject({ key: 'snapshot.finishingSave' });
    const other = createFile('other.bcsnap');
    other.bytes.push(file.bytes[0]);
    pickToOpen(other.handle);
    setToastMessage.mockClear();
    await act(async () => { await result.current.io.importSnapshotWithPicker(() => {}); });
    const clear = setToastMessage.mock.calls[0][0];
    expect(clear(notice)).toBeNull();
    await act(async () => { finishSave(); expect(await waiting).toEqual({ status: 'failed' }); });
    expect(result.current.io.activeSnapshotFileName).toBe('other.bcsnap');
  });

  it('does not open the old version when that save fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, finishSave, setError } = await closeWithSlowSave(new Error('disk full'));
    pickToOpen(file.handle);
    let opening: Promise<unknown> = Promise.resolve();
    await act(async () => { opening = result.current.io.importSnapshotWithPicker(() => {}); });
    await act(async () => { finishSave(); expect(await opening).toEqual({ status: 'failed' }); });
    expect(file.handle.getFile).not.toHaveBeenCalled();
    expect(setError).toHaveBeenLastCalledWith({ key: 'snapshot.closeSaveFailed', values: { name: 'scene.bcsnap' } });
    log.mockRestore();
  });

  it('reads the file again on the desktop after the save ends', async () => {
    const disk = { bytes: new Uint8Array(), pending: new Uint8Array() };
    let finishWrite: () => void = () => {};
    let isSlow = false;
    const opened = new Map<string, Uint8Array>();
    const openSource = () => {
      const sourceId = `source-${opened.size}`;
      opened.set(sourceId, disk.bytes);
      return { canceled: false as const, sourceId, fileName: 'scene.bcsnap', size: disk.bytes.byteLength, type: 'application/octet-stream', autosaveId: 'target' };
    };
    const startWrite = async () => { disk.pending = new Uint8Array(); return { canceled: false as const, writeId: 'write', fileName: 'scene.bcsnap', autosaveId: 'target' }; };
    const fileMenu = {
      openSnapshotFile: vi.fn(async () => openSource()),
      reopenSnapshotFile: vi.fn(async () => openSource()),
      beginSaveSnapshot: startWrite,
      beginAutosaveSnapshot: startWrite,
      writeSnapshotChunk: async ({ data }: { data: ArrayBuffer }) => {
        disk.pending = new Uint8Array([...disk.pending, ...new Uint8Array(data)]);
        return { written: data.byteLength };
      },
      finishSnapshotWrite: async () => {
        if (isSlow) await new Promise<void>(resolve => { finishWrite = resolve; });
        disk.bytes = disk.pending;
        return { saved: true };
      },
      abortSnapshotWrite: async () => ({ aborted: true }),
      readSnapshotRange: async ({ sourceId, offset, length }: { sourceId: string; offset: number; length: number }) => opened.get(sourceId)!.slice(offset, offset + length).buffer,
      retainSnapshotRead: async () => ({ retained: true }),
      closeSnapshotRead: vi.fn(async () => ({ closed: true })),
    };
    window.canvaBananaDesktop = { fileMenu };
    const { result, addNote, exportFile, close } = renderCanvas();
    addNote();
    await exportFile();
    editNote(result, 'Last edit');
    isSlow = true;
    await close();
    let opening: Promise<unknown> = Promise.resolve();
    await act(async () => { opening = result.current.io.importSnapshotWithPicker(() => {}); });
    await vi.waitFor(() => expect(fileMenu.closeSnapshotRead).toHaveBeenCalledWith({ sourceId: 'source-0' }));
    expect(fileMenu.reopenSnapshotFile).not.toHaveBeenCalled();
    await act(async () => { finishWrite(); expect(await opening).toMatchObject({ status: 'imported' }); });
    expect(fileMenu.reopenSnapshotFile).toHaveBeenCalledWith({ autosaveId: 'target' });
    expect(result.current.history.displayedNotes).toMatchObject([{ text: 'Last edit' }]);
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
    expect(result.current.io.exportSnapshot({ allowPicker: false })).toBe(exporting);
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
