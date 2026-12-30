import type { CanvasImage } from '../../types';
import { createDesktopMediaWritable, readCanvasMedia } from '../canvasMediaArchiveIO';
import { downloadCanvasMedia } from '../canvasMediaDownloadService';
import type { SaveFolder } from '../nodeGraph/types';
import { getDesktopBridge } from '../runtimeConfig';
import { getSaveName } from './saveName';
import { canPickWebFolder, isMissingError, openWebFolder, pickWebFolder, writeWebFile } from './webFolders';

export type FolderProblem = 'missing' | 'unknown' | 'needs_permission';
export type FolderStatus = 'ready' | FolderProblem;
export type SaveOutcome = { status: 'saved'; fileName: string } | { status: FolderProblem | 'failed' };
export type FolderChoice = { status: 'chosen'; folder: SaveFolder } | { status: 'cancelled' | 'needs_user_click' | 'failed' };

const getBridge = () => (typeof window === 'undefined' ? undefined : getDesktopBridge()?.autoDownload);

export const canChooseSaveFolder = (): boolean => getBridge()?.chooseFolder !== undefined || (!getDesktopBridge() && canPickWebFolder());

export const chooseSaveFolder = async (): Promise<FolderChoice> => {
  try {
    return await (getBridge()?.chooseFolder?.() ?? pickWebFolder());
  } catch {
    return { status: 'failed' };
  }
};

export const checkSaveFolder = async ({ id }: SaveFolder, asksForPermission = false): Promise<FolderStatus> => {
  try {
    const bridge = getBridge();
    return (await (bridge?.checkFolder ? bridge.checkFolder({ folderId: id }) : openWebFolder(id, asksForPermission))).status;
  } catch {
    return 'unknown';
  }
};

const saveOnDesktop = async (item: CanvasImage, folderId: string): Promise<SaveOutcome> => {
  const beginWrite = getBridge()?.beginWrite;
  const fileMenu = getDesktopBridge()?.fileMenu;
  if (!beginWrite || !fileMenu?.finishMediaArchiveWrite || !fileMenu.abortMediaArchiveWrite) return { status: 'failed' };
  const { finishMediaArchiveWrite, abortMediaArchiveWrite } = fileMenu;
  const name = getSaveName(item);
  return readCanvasMedia(item, async open => {
    const readable = await open();
    const session = await beginWrite({ folderId, fileName: name });
    if (session.status !== 'ready') {
      await readable.cancel().catch(() => undefined);
      return session;
    }
    const { writeId } = session;
    try {
      await readable.pipeTo(createDesktopMediaWritable(writeId));
      const { fileName = name } = await finishMediaArchiveWrite({ writeId });
      return { status: 'saved', fileName };
    } catch (error) {
      await abortMediaArchiveWrite({ writeId }).catch(() => undefined);
      throw error;
    }
  });
};

const saveInBrowser = async (item: CanvasImage, folderId: string): Promise<SaveOutcome> => {
  const access = await openWebFolder(folderId);
  if (access.status !== 'ready') return { status: access.status };
  const fileName = await readCanvasMedia(item, async open => writeWebFile(access.handle, getSaveName(item), await open()));
  return { status: 'saved', fileName };
};

const saveToDownloads = async (item: CanvasImage): Promise<SaveOutcome> => {
  await downloadCanvasMedia(item);
  return { status: 'saved', fileName: getSaveName(item) };
};

export const saveItem = async (item: CanvasImage, folder: SaveFolder | undefined): Promise<SaveOutcome> => {
  try {
    if (!canChooseSaveFolder()) return await saveToDownloads(item);
    if (!folder) return { status: 'unknown' };
    return await (getBridge() ? saveOnDesktop(item, folder.id) : saveInBrowser(item, folder.id));
  } catch (error) {
    return { status: isMissingError(error) ? 'missing' : 'failed' };
  }
};
