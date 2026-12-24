import { StringEnum } from '@earendil-works/pi-ai';
import { formatMessage, normalizeLocale } from '../../../../../localization/index.mjs';
import { formatBytes } from '../../../utils/formatBytes';
import { backupBytes } from '../../backupSelection';
import { arr, bool, int, obj, opt, str } from '@earendil-works/pi-schema';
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

const assertNoFileOpening = (host: CanvasAgentHost) => {
  if (host.isFileOperationBusy()) throw new AgentToolError('file_busy', 'A canvas file is still opening. Try again when it finishes.');
};

const saveNow = async (host: CanvasAgentHost) => {
  assertNoFileOpening(host);
  const outcome = await host.saveSnapshotNow();
  if (outcome.status !== 'saved') {
    throw outcome.status === 'no_target'
      ? new AgentToolError('no_file', 'This canvas is not saved to a file yet. Use export first.')
      : new AgentToolError('save_failed', 'The save did not finish. The app shows the reason.');
  }
  return {
    saved: true,
    fileName: host.getFileState().fileName,
    savedTo: outcome.savedTo,
    ...(outcome.savedTo === 'file_only' ? { message: 'The file was saved, but its copy in Backups could not be stored.' } : {}),
  };
};

const exportCanvas = async (host: CanvasAgentHost) => {
  assertNoFileOpening(host);
  const outcome = await host.exportSnapshot();
  if (outcome.status === 'cancelled') return { exported: false, cancelled: true, message: 'The user closed the save dialog.' };
  if (outcome.status === 'failed') throw new AgentToolError('export_failed', outcome.message ?? 'The export did not finish.');
  return {
    exported: true,
    fileName: outcome.fileName,
    via: outcome.via,
    savesToFile: outcome.savesToFile,
    ...(outcome.via === 'download' ? {
      message: outcome.savesToFile
        ? 'The browser downloaded a copy. Saves still go to the open file.'
        : 'The browser downloaded the file. Later saves go to Backups only.',
    } : {}),
  };
};

const setAutosave = (host: CanvasAgentHost, enabled: boolean | undefined) => {
  if (enabled === undefined) throw new AgentToolError('missing_enabled', 'set_autosave needs enabled: true or false.');
  const before = host.getFileState().autosave;
  if (before !== enabled) host.setAutosave(enabled);
  return { autosave: enabled, changed: before !== enabled };
};

const listBackups = async (host: CanvasAgentHost, offset = 0) => {
  const backups = await host.listBackups();
  return {
    total: backups.length,
    ...(offset + MAX_BACKUPS_LISTED < backups.length ? { nextOffset: offset + MAX_BACKUPS_LISTED } : {}),
    backups: backups.slice(offset, offset + MAX_BACKUPS_LISTED).map(backup => ({
      id: backup.id,
      fileName: backup.fileName.slice(0, MAX_FILE_NAME_CHARS),
      savedAt: new Date(backup.updatedAt).toISOString(),
      sizeBytes: backup.size,
      ...(backup.kind === 'safety' ? { safetyCopy: true } : {}),
      ...(backup.kind === 'original' ? { originalCopy: true } : {}),
    })),
  };
};

export const snapshotFileTool = defineTool({
  name: 'snapshot_file',
  toolClass: 'free',
  description: `Save and back up the canvas file. "status" shows the open file name, whether saves reach that file, and whether autosave is on. "save" saves the canvas now to its file and to Backups. "export" saves the canvas as a new .bcsnap file: the desktop app shows a save dialog to the user, the browser downloads the file. "set_autosave" turns autosave on or off. "list_backups" lists the ${MAX_BACKUPS_LISTED} backups per page, newest first. Pass nextOffset as offset for the next page; safetyCopy marks a copy saved automatically before the canvas was replaced, and originalCopy an older project file as it was before its first save in this version. ${AUTOSAVE_NOTE}`,
  parameters: obj({
    action: StringEnum(['status', 'save', 'export', 'set_autosave', 'list_backups'] as const),
    enabled: opt(bool()),
    offset: opt(int({ minimum: 0 })),
  }),
  run: async ({ action, enabled, offset }, { host }) => {
    const handlers: Record<FileAction, () => unknown> = {
      status: () => describeStatus(host),
      save: () => saveNow(host),
      export: () => exportCanvas(host),
      set_autosave: () => setAutosave(host, enabled),
      list_backups: () => listBackups(host, offset),
    };
    return { result: await handlers[action]() };
  },
});

const backupIdSchema = str({ minLength: 1, maxLength: 128 });

export const deleteBackupTool = defineTool({
  name: 'delete_backup',
  toolClass: 'destructive',
  description: 'Permanently delete saved backups. Pass backupId for one or backupIds for several in one confirmation. Get ids from snapshot_file list_backups, following nextOffset for older entries. If the selection is ambiguous, ask which copies. Always asks for approval with the count and estimated space freed. Project files and unselected backups stay.',
  parameters: obj({ backupId: opt(backupIdSchema), backupIds: opt(arr(backupIdSchema, { minItems: 1 })) }),
  run: async ({ backupId, backupIds }, { host, requestApproval, signal }) => {
    assertNoFileOpening(host);
    if (Boolean(backupId) === Boolean(backupIds?.length)) {
      throw new AgentToolError('invalid_selection', 'Provide either backupId or a list of backupIds.');
    }
    const ids = [...new Set(backupId ? [backupId] : backupIds)];
    const available = new Map((await host.listBackups()).map(backup => [backup.id, backup]));
    const backups = ids.map(id => {
      const backup = available.get(id);
      if (!backup) throw new AgentToolError('unknown_backup', 'A requested backup is unavailable. List backups again.', { backupId: id });
      return backup;
    });
    const locale = normalizeLocale(host.getChromeState().language);
    const multiple = backups.length > 1;
    const prompt = backups.map(backup => {
      const kind = backup.kind && formatMessage(locale, backup.kind === 'safety' ? 'backups.safetyCopy' : 'backups.originalCopy');
      return [backup.fileName, kind, multiple && new Date(backup.updatedAt).toLocaleString(locale), multiple && formatBytes(backup.size, locale)]
        .filter(Boolean).join(multiple ? ' · ' : '\n');
    }).join('\n');
    const decision = await requestApproval({
      tool: 'delete_backup', toolClass: 'destructive', alwaysAsk: true, inputIds: [],
      prompt, outputCount: backups.length,
      details: multiple ? [
        { key: formatMessage(locale, 'backups.estimatedSpace'), value: formatBytes(backupBytes(backups), locale) },
      ] : [
        { key: formatMessage(locale, 'common.updated'), value: new Date(backups[0].updatedAt).toLocaleString(locale) },
        { key: formatMessage(locale, 'common.size'), value: formatBytes(backups[0].size, locale) },
      ],
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { denied: true, result: { denied: true, backupIds: ids, message: 'No backups were deleted. Do not ask again unless requested.' } };
    assertNoFileOpening(host);
    const outcome = await host.deleteBackups(backups);
    if (!multiple) {
      if (outcome.failedIds.length) throw new AgentToolError('delete_failed', 'Deletion could not be confirmed. List backups again.');
      if (!outcome.deletedIds.length) throw new AgentToolError('backup_changed', 'The backup changed or disappeared before deletion. Nothing was deleted. List backups again.');
      return { result: { deleted: true, backupId: ids[0], fileName: backups[0].fileName, sizeBytes: backups[0].size } };
    }
    const deleted = backups.filter(backup => outcome.deletedIds.includes(backup.id));
    return { result: {
      ...outcome, deletedCount: deleted.length, requestedCount: backups.length, estimatedFreedBytes: backupBytes(deleted),
      ...(deleted.length !== backups.length ? { message: 'Changed or missing backups were skipped. Deletion of failed ids could not be confirmed. List backups again before retrying.' } : {}),
    } };
  },
});

export const snapshotFileTools = [snapshotFileTool, deleteBackupTool];
