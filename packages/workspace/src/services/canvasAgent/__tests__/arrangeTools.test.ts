import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage, FalQueueJob } from '../../../types';
import { arrangeItemsTool, redoLastChangeTool, undoLastChangeTool } from '../tools/arrangeTools';
import { clearFailedJobsTool, deleteItemsTool } from '../tools/tidyTools';
import { AgentToolError } from '../tools/defineTool';

const linked = (id: string, x: number, primaryImageId?: string) => fakeCanvasItem(id, {
  x, y: 0, width: 100, height: 100,
  ...(primaryImageId ? { metadata: { source: 'generated', generation: { primaryImageId } } } : {}),
} as Partial<CanvasImage>);

const errorCode = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AgentToolError ? error.code : 'other';
  }
  return 'none';
};

const setup = () => {
  const fake = createFakeAgentHost({ items: [linked('root', 900), linked('other', 0), linked('edit', 400, 'root')] });
  return { ...fake, ...createToolContext(fake.host) };
};

describe('arrange_items', () => {
  it('groups by source as one undoable edit', async () => {
    const { context, state } = setup();
    const outcome = await arrangeItemsTool.run({ by: 'source' }, context);

    expect(outcome.result).toMatchObject({ moved: 3, groups: [{ key: 'root', count: 2 }, { key: 'ungrouped', count: 1 }] });
    expect(outcome.card).toEqual({ kind: 'canvasEdit', action: 'arrange', itemCount: 3, editId: 'edit-1' });
    expect(state.items.map(item => [item.id, item.x])).toEqual([['root', 0], ['other', 0], ['edit', 132]]);

    await undoLastChangeTool.run({}, context);
    expect(state.items.map(item => [item.id, item.x])).toEqual([['root', 900], ['other', 0], ['edit', 400]]);
  });

  it('says when the canvas it arranged is not on screen', async () => {
    const { context, state } = setup();
    expect((await arrangeItemsTool.run({ by: 'source' }, context)).result).not.toHaveProperty('canvasVisible');
    state.workspaceView = { ...state.workspaceView, mode: 'nodes', activePane: 'nodes', visiblePanes: ['nodes'] };
    expect((await arrangeItemsTool.run({ by: 'recency' }, context)).result).toMatchObject({ canvasVisible: false });
  });

  it('refuses to undo after an unrelated change, and when there is nothing to undo', async () => {
    const { context, state, editCanvas } = setup();
    expect(await errorCode(undoLastChangeTool.run({}, context))).toBe('nothing_to_undo');

    await arrangeItemsTool.run({ by: 'recency' }, context);
    editCanvas(state.items.map(item => ({ ...item, y: item.y + 5 })));
    expect(await errorCode(undoLastChangeTool.run({}, context))).toBe('canvas_changed');
  });

  it('arranges only the selection when no ids are given, and rejects unknown ids', async () => {
    const { context, state, host } = setup();
    host.select(['root', 'edit']);
    const outcome = await arrangeItemsTool.run({ by: 'recency', columns: 1 }, context);
    expect(outcome.result).toMatchObject({ groups: [{ key: 'recency', count: 2 }] });
    expect(state.items.find(item => item.id === 'other')?.x).toBe(0);
    expect(await errorCode(arrangeItemsTool.run({ by: 'recency', ids: ['ghost'] }, context))).toBe('unknown_item');
  });

  it('arranges everything when only one item is selected', async () => {
    const { context, host } = setup();
    host.select(['root']);
    const outcome = await arrangeItemsTool.run({ by: 'recency' }, context);
    expect(outcome.result).toMatchObject({ groups: [{ key: 'recency', count: 3 }] });
  });
});

describe('delete_items', () => {
  it('asks first and records an undoable deletion', async () => {
    const { context, state, approvals } = setup();
    const outcome = await deleteItemsTool.run({ ids: ['other', 'other', 'edit'] }, context);

    expect(approvals).toEqual([{ tool: 'delete_items', toolClass: 'destructive', inputIds: ['other', 'edit'], details: [] }]);
    expect(outcome.result).toEqual({ deleted: 2 });
    expect(state.items.map(item => item.id)).toEqual(['root']);
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'delete', itemCount: 2 });
  });

  it('keeps everything when the user declines', async () => {
    const fake = createFakeAgentHost({ items: [linked('a', 0)] });
    const outcome = await deleteItemsTool.run({ ids: ['a'] }, createToolContext(fake.host, 'denied').context);
    expect(outcome.denied).toBe(true);
    expect(fake.state.items).toHaveLength(1);
  });
});

describe('clear_failed_jobs', () => {
  const job = (id: string, status: FalQueueJob['status']) => ({ id, status, prompt: '', modelId: 'm', modelLabel: 'M', provider: 'fal', logs: [], createdAt: 0, updatedAt: 0 }) as FalQueueJob;

  it('dismisses only failed jobs after the user confirms', async () => {
    const fake = createFakeAgentHost({ jobs: [job('a', 'FAILED'), job('b', 'IN_PROGRESS'), job('c', 'FAILED')] });
    const { context, approvals } = createToolContext(fake.host);

    expect((await clearFailedJobsTool.run({ jobIds: ['a', 'b'] }, context)).result).toEqual({ dismissed: 1, notFailedOrMissing: ['b'], undoable: false });
    expect((await clearFailedJobsTool.run({}, context)).result).toEqual({ dismissed: 1, undoable: false });
    expect(fake.state.dismissedJobs).toEqual(['a', 'c']);
    expect(approvals.map(summary => [summary.tool, summary.toolClass, summary.outputCount])).toEqual([
      ['clear_failed_jobs', 'destructive', 1], ['clear_failed_jobs', 'destructive', 1],
    ]);
    expect((await clearFailedJobsTool.run({}, context)).result).toEqual({ dismissed: 0 });
    expect(approvals).toHaveLength(2);
  });

  it('leaves recoverable Jimeng jobs out of failed job cleanup', async () => {
    const restored = { ...job('restored', 'FAILED'), provider: 'jimeng' as const, providerJobId: 'restored' };
    const fake = createFakeAgentHost({ jobs: [job('failed', 'FAILED'), restored] });
    const { context, approvals } = createToolContext(fake.host);
    await clearFailedJobsTool.run({}, context);
    expect(approvals[0].outputCount).toBe(1);
    expect(fake.state.dismissedJobs).toEqual(['failed']);
  });

  it('requires separate approval for a recovery and reports whether dismissal succeeded', async () => {
    const restored = { ...job('restored', 'COMPLETED'), provider: 'jimeng' as const, providerJobId: 'saved' };
    const fake = createFakeAgentHost({ jobs: [restored] });
    const args = { dismissRecoveryId: restored.id };
    const denied = createToolContext(fake.host, 'denied');
    expect((await clearFailedJobsTool.run(args, denied.context)).denied).toBe(true);
    expect(denied.approvals[0].tool).toBe('dismiss_recovery');
    expect(fake.state.dismissedJobs).toEqual([]);
    const offline = createToolContext({ ...fake.host, dismissJob: async () => false });
    expect((await clearFailedJobsTool.run(args, offline.context)).result).toMatchObject({ dismissed: 0 });
    expect((await clearFailedJobsTool.run(args, createToolContext(fake.host).context)).result).toMatchObject({ dismissed: 1 });
    expect(fake.state.dismissedJobs).toEqual(['restored']);
  });

  it('keeps the jobs when the user declines', async () => {
    const fake = createFakeAgentHost({ jobs: [job('a', 'FAILED')] });
    const { context } = createToolContext(fake.host, 'denied');
    expect((await clearFailedJobsTool.run({}, context)).denied).toBe(true);
    expect(fake.state.dismissedJobs).toEqual([]);
  });
});

describe('redo_last_change', () => {
  const positions = (items: readonly CanvasImage[]) => items.map(item => [item.id, item.x]);

  it('redoes what undo_last_change reverted, and undo works again after', async () => {
    const { context, state } = setup();
    await arrangeItemsTool.run({ by: 'source' }, context);
    const arranged = positions(state.items);
    await undoLastChangeTool.run({}, context);
    expect(await redoLastChangeTool.run({}, context)).toEqual({ result: { redone: true } });
    expect(positions(state.items)).toEqual(arranged);
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('nothing_to_redo');
    await undoLastChangeTool.run({}, context);
    expect(positions(state.items)).toEqual([['root', 900], ['other', 0], ['edit', 400]]);
  });

  it('has nothing to redo without an assistant undo or after the user undid from the card', async () => {
    const { context, host } = setup();
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('nothing_to_redo');
    await arrangeItemsTool.run({ by: 'source' }, context);
    host.undoEdit('edit-1');
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('nothing_to_redo');
  });

  it('refuses when the canvas changed after the undo', async () => {
    const { context, state, editCanvas } = setup();
    await arrangeItemsTool.run({ by: 'source' }, context);
    await undoLastChangeTool.run({}, context);
    editCanvas([...state.items, linked('new', 50)]);
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('canvas_changed');
  });

  it('reports when a user change at the same moment absorbed the undo or redo', async () => {
    const { context, state } = setup();
    await arrangeItemsTool.run({ by: 'source' }, context);
    state.historyMoveLands = false;
    expect(await errorCode(undoLastChangeTool.run({}, context))).toBe('canvas_changed');
    state.historyMoveLands = true;
    await arrangeItemsTool.run({ by: 'source' }, context);
    await undoLastChangeTool.run({}, context);
    state.historyMoveLands = false;
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('canvas_changed');
  });

  it('forgets the undo when the chat changes', async () => {
    const { context, host } = setup();
    await arrangeItemsTool.run({ by: 'source' }, context);
    await undoLastChangeTool.run({}, context);
    host.forgetRedo();
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('nothing_to_redo');
  });

  it('forgets the undo once the assistant makes another edit', async () => {
    const { context } = setup();
    await arrangeItemsTool.run({ by: 'source' }, context);
    await undoLastChangeTool.run({}, context);
    await arrangeItemsTool.run({ by: 'recency' }, context);
    expect(await errorCode(redoLastChangeTool.run({}, context))).toBe('nothing_to_redo');
  });
});
