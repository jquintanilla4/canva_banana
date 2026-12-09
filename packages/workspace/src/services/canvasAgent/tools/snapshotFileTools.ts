import { Type } from 'typebox';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';

const MAX_BACKUPS_LISTED = 10;
const MAX_FILE_NAME_CHARS = 120;

type FileAction = 'status' | 'save' | 'export' | 'set_autosave' | 'list_backups';

const AUTOSAVE_NOTE = 'Autosave writes the canvas after each finished generation. It does not save other edits until the next generation, so use save after edits the user wants kept.';

const describeStatus = (host: CanvasAgentHost) => {
  const state = host.getFileState();
  return {
    fileName: state.fileName,
    savesToFile: state.savesToFile,
    autosave: state.autosave,
    note: state.fileName
      ? `${AUTOSAVE_NOTE}${state.savesToFile ? '' : ' This canvas was downloaded, so saves go to Backups only; export again for a fresh file.'}`
      : 'This canvas is not saved to a file yet. Use export to save it.',
  };
};

const saveNow = async (host: CanvasAgentHost) => {
  const outcome = await host.saveSnapshotNow();
  if (outcome === 'no_target') throw new AgentToolError('no_file', 'This canvas is not saved to a file yet. Use export first.');
  if (outcome === 'failed') throw new AgentToolError('save_failed', 'The save did not finish. The app shows the reason.');
  const { fileName, savesToFile } = host.getFileState();
  return { saved: true, fileName, savedTo: savesToFile ? 'file_and_backups' : 'backups_only' };
};

const exportCanvas = async (host: CanvasAgentHost) => {
  const outcome = await host.exportSnapshot();
  if (outcome.status === 'cancelled') return { exported: false, cancelled: true, message: 'The user closed the save dialog.' };
  if (outcome.status === 'failed') throw new AgentToolError('export_failed', outcome.message ?? 'The export did not finish.');
  return {
    exported: true,
    fileName: outcome.fileName,
    via: outcome.via,
    savesToFile: outcome.savesToFile,
    ...(outcome.via === 'download' ? { message: 'The browser downloaded the file. Later saves go to Backups only.' } : {}),
  };
};

const setAutosave = (host: CanvasAgentHost, enabled: boolean | undefined) => {
  if (enabled === undefined) throw new AgentToolError('missing_enabled', 'set_autosave needs enabled: true or false.');
  const before = host.getFileState().autosave;
  if (before !== enabled) host.setAutosave(enabled);
  return { autosave: enabled, changed: before !== enabled };
};

const listBackups = async (host: CanvasAgentHost) => {
  const backups = await host.listBackups();
  return {
    total: backups.length,
    backups: backups.slice(0, MAX_BACKUPS_LISTED).map(backup => ({
      id: backup.id,
      fileName: backup.fileName.slice(0, MAX_FILE_NAME_CHARS),
      savedAt: new Date(backup.updatedAt).toISOString(),
      sizeBytes: backup.size,
    })),
  };
};

export const snapshotFileTool = defineTool({
  name: 'snapshot_file',
  toolClass: 'free',
  description: `Save and back up the canvas file. "status" shows the open file name, whether saves reach that file, and whether autosave is on. "save" saves the canvas now to its file and to Backups. "export" saves the canvas as a new .bcsnap file: the desktop app shows a save dialog to the user, the browser downloads the file. "set_autosave" turns autosave on or off. "list_backups" lists the ${MAX_BACKUPS_LISTED} newest backups, newest first. ${AUTOSAVE_NOTE}`,
  parameters: Type.Object({
    action: Type.Union([Type.Literal('status'), Type.Literal('save'), Type.Literal('export'), Type.Literal('set_autosave'), Type.Literal('list_backups')]),
    enabled: Type.Optional(Type.Boolean()),
  }),
  run: async ({ action, enabled }, { host }) => {
    const handlers: Record<FileAction, () => unknown> = {
      status: () => describeStatus(host),
      save: () => saveNow(host),
      export: () => exportCanvas(host),
      set_autosave: () => setAutosave(host, enabled),
      list_backups: () => listBackups(host),
    };
    return { result: await handlers[action]() };
  },
});

export const snapshotFileTools = [snapshotFileTool];
