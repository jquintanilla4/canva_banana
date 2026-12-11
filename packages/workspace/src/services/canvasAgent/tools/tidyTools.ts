import { Type } from '@earendil-works/pi-ai';
import { findUnknownIds } from '../canvasItems';
import { AgentToolError, defineTool } from './defineTool';

const MAX_DELETE_IDS = 100;

export const deleteItemsTool = defineTool({
  name: 'delete_items',
  toolClass: 'destructive',
  description: 'Delete items from the canvas. The user always confirms first, even with auto-approve on. The deletion can be undone in one step.',
  parameters: Type.Object({
    ids: Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_DELETE_IDS }),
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

export const clearFailedJobsTool = defineTool({
  name: 'clear_failed_jobs',
  toolClass: 'destructive',
  description: 'Dismiss failed jobs from the queue list, which also drops their retry inputs. Pass jobIds to dismiss only those; otherwise every failed job is dismissed. The user always confirms first. This cannot be undone, but it never touches the canvas.',
  parameters: Type.Object({
    jobIds: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { maxItems: 100 })),
  }),
  run: async ({ jobIds }, { host, signal, requestApproval }) => {
    const failed = host.getSnapshot().jobs.filter(job => job.status === 'FAILED').map(job => job.id);
    const targets = jobIds ? failed.filter(id => jobIds.includes(id)) : failed;
    const skipped = jobIds ? jobIds.filter(id => !targets.includes(id)) : [];
    const skippedPart = skipped.length ? { notFailedOrMissing: skipped } : {};
    if (targets.length === 0) return { result: { dismissed: 0, ...skippedPart } };
    const decision = await requestApproval({ tool: 'clear_failed_jobs', toolClass: 'destructive', inputIds: [], outputCount: targets.length, details: [] });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { result: { denied: true, message: 'The user kept the failed jobs.' }, denied: true };
    const stillFailed = new Set(host.getSnapshot().jobs.filter(job => job.status === 'FAILED').map(job => job.id));
    const dismissed = targets.filter(id => stillFailed.has(id));
    host.dismissJobs(dismissed);
    return { result: { dismissed: dismissed.length, ...skippedPart, undoable: false } };
  },
});

export const tidyTools = [deleteItemsTool, clearFailedJobsTool];
