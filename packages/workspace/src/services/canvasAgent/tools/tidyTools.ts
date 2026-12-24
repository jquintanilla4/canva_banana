import { arr, obj, opt, str } from '@earendil-works/pi-schema';
import { findUnknownIds } from '../canvasItems';
import { getJimengCanvasRecoveryId, keepsJimengCanvasQueueRow } from '../../jimengCanvasRecovery';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';

const MAX_DELETE_IDS = 100;

export const deleteItemsTool = defineTool({
  name: 'delete_items',
  toolClass: 'destructive',
  description: 'Delete items from the canvas. The user always confirms first, even with auto-approve on. The deletion can be undone in one step.',
  parameters: obj({
    ids: arr(str({ maxLength: 128 }), { minItems: 1, maxItems: MAX_DELETE_IDS }),
  }),
  run: async ({ ids }, { host, signal, requestApproval }) => {
    const unique = [...new Set(ids)];
    const unknownIds = findUnknownIds(host.getSnapshot().items, unique);
    if (unknownIds.length > 0) throw new AgentToolError('unknown_item', 'Some ids are not on the canvas. Call list_items to get current ids.', { unknownIds });
    const decision = await requestApproval({ tool: 'delete_items', toolClass: 'destructive', inputIds: unique, details: [] });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') {
      return { result: { denied: true, message: 'The user kept these items. Do not ask again unless they do.' }, denied: true };
    }
    const stillThere = new Set(host.getSnapshot().items.map(item => item.id));
    const present = unique.filter(id => stillThere.has(id));
    if (present.length === 0) return { result: { deleted: 0, message: 'Those items were already gone.' } };
    const editId = await host.applyCanvasEdit({ kind: 'delete', ids: present });
    return {
      result: { deleted: present.length, ...(present.length < unique.length ? { alreadyGone: unique.length - present.length } : {}) },
      ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'delete' as const, itemCount: present.length, editId } } : {}),
    };
  },
});

const failedJobIds = (host: CanvasAgentHost) => host.getSnapshot().jobs
  .filter(job => job.status === 'FAILED' && !keepsJimengCanvasQueueRow(job))
  .map(job => job.id);

export const clearFailedJobsTool = defineTool({
  name: 'clear_failed_jobs',
  toolClass: 'destructive',
  description: 'Dismiss failed jobs and their retry inputs, keeping recoverable Jimeng jobs. Pass jobIds to limit the selection. Only when explicitly asked to discard a specific recovery, pass dismissRecoveryId alone with its queue ID. The user always confirms first.',
  parameters: obj({
    jobIds: opt(arr(str({ maxLength: 128 }), { maxItems: 100 })),
    dismissRecoveryId: opt(str({ minLength: 1, maxLength: 128 })),
  }),
  run: async ({ jobIds, dismissRecoveryId }, { host, signal, requestApproval }) => {
    if (dismissRecoveryId) {
      const job = host.getJob(dismissRecoveryId);
      const recoveryId = job && getJimengCanvasRecoveryId(job);
      if (!job || !recoveryId || !['FAILED', 'COMPLETED'].includes(job.status) || jobIds) {
        throw new AgentToolError('invalid_job', 'Select one inactive recovery from list_jobs and pass only dismissRecoveryId.');
      }
      const decision = await requestApproval({
        tool: 'dismiss_recovery', toolClass: 'destructive', inputIds: [], prompt: job.prompt,
        details: [{ key: 'ID', value: job.id }],
      });
      if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
      if (decision !== 'approved') return { result: { denied: true }, denied: true };
      const current = host.getJob(job.id);
      if (!current || current.status !== job.status || getJimengCanvasRecoveryId(current) !== recoveryId) {
        throw new AgentToolError('job_changed', 'The job changed during approval. Check list_jobs again.');
      }
      const dismissed = await host.dismissJob(job.id);
      return { result: { jobId: job.id, dismissed: dismissed ? 1 : 0, ...(!dismissed && { message: 'Recovery kept. Check the queue for the error.' }) } };
    }
    const failed = failedJobIds(host);
    const targets = jobIds ? failed.filter(id => jobIds.includes(id)) : failed;
    const skipped = jobIds ? jobIds.filter(id => !targets.includes(id)) : [];
    const skippedPart = skipped.length ? { notFailedOrMissing: skipped } : {};
    if (targets.length === 0) return { result: { dismissed: 0, ...skippedPart } };
    const decision = await requestApproval({ tool: 'clear_failed_jobs', toolClass: 'destructive', inputIds: [], outputCount: targets.length, details: [] });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { result: { denied: true, message: 'The user kept the failed jobs.' }, denied: true };
    const stillFailed = new Set(failedJobIds(host));
    const dismissed = targets.filter(id => stillFailed.has(id));
    await Promise.all(dismissed.map(id => host.dismissJob(id)));
    return { result: { dismissed: dismissed.length, ...skippedPart, undoable: false } };
  },
});

export const tidyTools = [deleteItemsTool, clearFailedJobsTool];
