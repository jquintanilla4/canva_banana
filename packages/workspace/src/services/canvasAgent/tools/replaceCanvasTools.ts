import { StringEnum } from '@earendil-works/pi-ai';
import { obj, opt, str } from '@earendil-works/pi-schema';
import type { ApprovalSummary } from '../transcriptTypes';
import type { AgentBackupSummary, AgentReplaceRequest, AgentSafetyCopyOutcome, CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle } from './editTools';

const MAX_REASON_CHARS = 200;

type ReplaceAction = 'restore_backup' | 'open_file' | 'close';

const findBackup = async (host: CanvasAgentHost, backupId: string | undefined): Promise<AgentBackupSummary> => {
  if (!backupId) throw new AgentToolError('missing_backup', 'restore_backup needs backupId. Call snapshot_file with action list_backups to get ids.');
  const backup = (await host.listBackups()).find(entry => entry.id === backupId);
  if (!backup) throw new AgentToolError('unknown_backup', 'That backup is not in Backups. Call snapshot_file with action list_backups to get current ids.');
  return backup;
};

const assertNoFileOpening = (host: CanvasAgentHost) => {
  if (host.isFileOperationBusy()) throw new AgentToolError('file_busy', 'A canvas file is still opening. Try again when it finishes.');
};

const CHANGED_WHILE_LOADING = 'The canvas changed while the replacement was loading, so nothing was replaced. Ask again if the user still wants it.';

const SAFETY_COPY_RESULTS: Record<AgentSafetyCopyOutcome, { safetyCopy: string; message: string }> = {
  saved: { safetyCopy: 'saved_to_backups', message: 'The previous canvas is in Backups as a safety copy. Undo history starts fresh.' },
  skipped_empty: { safetyCopy: 'not_needed_empty_canvas', message: 'The previous canvas was empty, so no safety copy was needed. Undo history starts fresh.' },
  skipped_unchanged: { safetyCopy: 'not_needed_unchanged_canvas', message: 'The previous canvas had not changed since it was opened or last copied to Backups, so no new safety copy was needed. Undo history starts fresh.' },
};

const REPLACE_DENIED = 'The user kept the current canvas. Do not ask again unless they do.';
const OPEN_DENIED = 'The user chose not to open a file. Do not ask again unless they do.';

const NODES_RUNNING = 'A node run started after the user was asked, so nothing was replaced. Wait for it to finish, or call this again and the app will tell the user about it.';

const COPY_FLAGS = { safety: { safetyCopy: true }, original: { originalCopy: true } } as const;

const describeReplacement = (backup: AgentBackupSummary | null, nodesRunning: boolean): ApprovalSummary => ({
  tool: 'replace_canvas',
  toolClass: 'destructive',
  inputIds: [],
  details: [],
  replaceCanvas: {
    ...(backup ? { source: 'backup', fileName: backup.fileName, savedAt: backup.updatedAt, ...(backup.kind ? COPY_FLAGS[backup.kind] : {}) } : { source: 'file' }),
    ...(nodesRunning ? { nodesRunning } : {}),
  },
});

const describeClosing = (fileName: string | null, nodesRunning: boolean): ApprovalSummary => ({
  tool: 'close_canvas',
  toolClass: 'destructive',
  inputIds: [],
  details: [],
  replaceCanvas: { source: 'empty', ...(fileName ? { fileName } : {}), ...(nodesRunning ? { nodesRunning } : {}) },
});

const FILE_PICKER_CLICK: ApprovalSummary = { tool: 'open_canvas_file', toolClass: 'destructive', inputIds: [], details: [] };

const chooseQuestion = (host: CanvasAgentHost, { source }: AgentReplaceRequest, backup: AgentBackupSummary | null, startedEmpty: boolean, nodesRunning: boolean): ApprovalSummary | null => {
  if (source === 'empty') return startedEmpty && !nodesRunning ? null : describeClosing(host.getFileState().fileName, nodesRunning);
  if (!startedEmpty || nodesRunning) return describeReplacement(backup, nodesRunning);
  return !backup && host.canvasFilePickerNeedsClick() ? FILE_PICKER_CLICK : null;
};

const toRequest = (action: ReplaceAction, backup: AgentBackupSummary | null): AgentReplaceRequest => {
  if (action === 'close') return { source: 'empty' };
  return backup ? { source: 'backup', backupId: backup.id } : { source: 'file' };
};

const NOTHING_OPEN = { closed: false, nothingOpen: true, message: 'No canvas file is open and the canvas is already empty.' };

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, MAX_REASON_CHARS);

export const replaceCanvasTool = defineTool({
  name: 'replace_canvas',
  toolClass: 'destructive',
  description: 'Replace the whole canvas with a saved backup ("restore_backup" with backupId from snapshot_file list_backups) or with a .bcsnap file the user picks ("open_file"), or close the open canvas file ("close"), which leaves an empty canvas with no file and does not quit the app. The app asks the user first, unless the canvas is empty. While a node runs it always asks: media it makes lands in the canvas that is then open, and text it is writing and steps that have not started are dropped. Before replacing, the current canvas is saved to Backups as a safety copy, unless it is empty or unchanged since it was opened or last copied; if that copy cannot be saved, nothing is replaced. Undo cannot bring the current canvas back, and undo history starts fresh.',
  parameters: obj({
    action: StringEnum(['restore_backup', 'open_file', 'close'] as const),
    backupId: opt(str({ maxLength: 128 })),
  }),
  run: async ({ action, backupId }, { host, signal, requestApproval }) => {
    assertCanvasIdle(host);
    assertNoFileOpening(host);
    const backup = action === 'restore_backup' ? await findBackup(host, backupId) : null;
    const request = toRequest(action, backup);
    if (request.source === 'empty' && host.isCanvasEmpty() && !host.getFileState().fileName) return { result: NOTHING_OPEN };
    const versionAtRequest = host.getSnapshot().documentVersion;
    const startedEmpty = host.isCanvasEmpty();
    const startedWithRuns = host.areNodesRunning();
    const question = chooseQuestion(host, request, backup, startedEmpty, startedWithRuns);
    const decision = question ? await requestApproval(question) : 'approved';
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') {
      return { result: { denied: true, message: startedEmpty && !startedWithRuns ? OPEN_DENIED : REPLACE_DENIED }, denied: true };
    }

    let safetyCopy: AgentSafetyCopyOutcome | null = null;
    let copiedState: unknown;
    const assertRunsWereMentioned = () => {
      if (!startedWithRuns && host.areNodesRunning()) throw new AgentToolError('nodes_running', NODES_RUNNING, safetyCopy === 'saved' ? { safetyCopy: 'saved_to_backups' } : {});
    };
    const assertUnchanged = () => {
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
      if (host.getCanvasStateToken() !== copiedState || host.getSnapshot().documentVersion !== versionAtRequest) {
        throw new AgentToolError('canvas_changed', CHANGED_WHILE_LOADING, safetyCopy === 'saved' ? { safetyCopy: 'saved_to_backups' } : {});
      }
      assertCanvasIdle(host);
      assertRunsWereMentioned();
    };
    const beforeReplace = async () => {
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
      assertCanvasIdle(host);
      if (startedEmpty && !host.isCanvasEmpty()) {
        throw new AgentToolError('canvas_changed', 'Something was added to the canvas while the file was being chosen, so nothing was replaced. Call this again if the user still wants it, and the app will ask them first.');
      }
      if (host.getSnapshot().documentVersion !== versionAtRequest) {
        throw new AgentToolError('canvas_changed', 'The canvas changed after the user was asked, so nothing was replaced. Ask again if they still want it.');
      }
      assertNoFileOpening(host);
      assertRunsWereMentioned();
      copiedState = host.getCanvasStateToken();
      try {
        safetyCopy = await host.saveSafetyBackup(backup ? [backup.id] : []);
      } catch (error) {
        throw new AgentToolError('safety_backup_failed', 'The safety copy of the current canvas could not be saved, so nothing was replaced.', { reason: reasonOf(error) });
      }
      assertUnchanged();
      assertNoFileOpening(host);
    };

    let outcome;
    try {
      outcome = await host.replaceCanvas(request, beforeReplace, assertUnchanged);
    } catch (error) {
      if (error instanceof AgentToolError) throw error;
      throw new AgentToolError('replace_failed', 'The canvas could not be replaced.', {
        reason: reasonOf(error),
        ...(safetyCopy === 'saved' ? { safetyCopy: 'saved_to_backups' } : {}),
      });
    }

    if (outcome.status === 'nothing_open') return { result: NOTHING_OPEN };
    if (outcome.status === 'exporting') throw new AgentToolError('file_busy', 'The canvas is still being exported, so it was not closed. Try again when the export finishes.');
    if (outcome.status === 'closed') {
      host.forgetRedo();
      return { result: { closed: true, closedFileName: outcome.fileName, appStillOpen: true, ...SAFETY_COPY_RESULTS[safetyCopy ?? 'skipped_empty'] } };
    }
    if (outcome.status === 'cancelled') return { result: { replaced: false, cancelled: true, message: 'The user closed the file picker. The canvas is unchanged.' } };
    if (outcome.status === 'needs_user_click') {
      return { result: { replaced: false, needsUserClick: true, message: 'The browser blocked the file picker. Ask the user to open the file from the File menu.' } };
    }
    if (outcome.status === 'unavailable') throw new AgentToolError('open_unavailable', 'Files cannot be opened from here. Ask the user to open the file from the File menu.');
    if (outcome.status === 'not_found') throw new AgentToolError('unknown_backup', 'That backup is gone. The canvas is unchanged.');

    host.forgetRedo();
    return {
      result: {
        replaced: true,
        fileName: outcome.fileName,
        ...SAFETY_COPY_RESULTS[safetyCopy ?? 'skipped_empty'],
      },
    };
  },
});

export const replaceCanvasTools = [replaceCanvasTool];
