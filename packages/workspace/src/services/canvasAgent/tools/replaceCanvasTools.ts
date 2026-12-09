import { Type } from 'typebox';
import type { AgentBackupSummary, AgentReplaceRequest, CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle } from './editTools';

const MAX_REASON_CHARS = 200;

const findBackup = async (host: CanvasAgentHost, backupId: string | undefined): Promise<AgentBackupSummary> => {
  if (!backupId) throw new AgentToolError('missing_backup', 'restore_backup needs backupId. Call snapshot_file with action list_backups to get ids.');
  const backup = (await host.listBackups()).find(entry => entry.id === backupId);
  if (!backup) throw new AgentToolError('unknown_backup', 'That backup is not in Backups. Call snapshot_file with action list_backups to get current ids.');
  return backup;
};

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, MAX_REASON_CHARS);

export const replaceCanvasTool = defineTool({
  name: 'replace_canvas',
  toolClass: 'destructive',
  description: 'Replace the whole canvas with a saved backup ("restore_backup" with backupId from snapshot_file list_backups) or with a .bcsnap file the user picks ("open_file"). The user always confirms first. Before replacing, the current canvas is saved to Backups as a safety copy; if that copy cannot be saved, nothing is replaced. Undo cannot bring the current canvas back, and undo history starts fresh.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('restore_backup'), Type.Literal('open_file')]),
    backupId: Type.Optional(Type.String({ maxLength: 128 })),
  }),
  run: async ({ action, backupId }, { host, signal, requestApproval }) => {
    assertCanvasIdle(host);
    const backup = action === 'restore_backup' ? await findBackup(host, backupId) : null;
    const request: AgentReplaceRequest = backup ? { source: 'backup', backupId: backup.id } : { source: 'file' };
    const versionAtRequest = host.getSnapshot().documentVersion;
    const decision = await requestApproval({
      tool: 'replace_canvas',
      toolClass: 'destructive',
      inputIds: [],
      details: [],
      replaceCanvas: backup ? { source: 'backup', fileName: backup.fileName, savedAt: backup.updatedAt } : { source: 'file' },
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') {
      return { result: { denied: true, message: 'The user kept the current canvas. Do not ask again unless they do.' }, denied: true };
    }

    let safetyCopy: 'saved' | 'skipped_empty' | null = null;
    const beforeReplace = async () => {
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
      assertCanvasIdle(host);
      if (host.getSnapshot().documentVersion !== versionAtRequest) {
        throw new AgentToolError('canvas_changed', 'The canvas changed after the user was asked, so nothing was replaced. Ask again if they still want it.');
      }
      try {
        safetyCopy = await host.saveSafetyBackup(backup ? [backup.id] : []);
      } catch (error) {
        throw new AgentToolError('safety_backup_failed', 'The safety copy of the current canvas could not be saved, so nothing was replaced.', { reason: reasonOf(error) });
      }
    };

    let outcome;
    try {
      outcome = await host.replaceCanvas(request, beforeReplace);
    } catch (error) {
      if (error instanceof AgentToolError) throw error;
      throw new AgentToolError('replace_failed', 'The canvas could not be replaced.', {
        reason: reasonOf(error),
        ...(safetyCopy === 'saved' ? { safetyCopy: 'saved_to_backups' } : {}),
      });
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
        safetyCopy: safetyCopy === 'saved' ? 'saved_to_backups' : 'not_needed_empty_canvas',
        message: safetyCopy === 'saved'
          ? 'The previous canvas is in Backups as a safety copy. Undo history starts fresh.'
          : 'The previous canvas was empty, so no safety copy was needed. Undo history starts fresh.',
      },
    };
  },
});

export const replaceCanvasTools = [replaceCanvasTool];
