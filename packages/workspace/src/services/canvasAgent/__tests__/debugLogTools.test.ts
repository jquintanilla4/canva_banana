import { describe, expect, it } from 'vitest';
import type { DebugLogEntry } from '../../debugLog';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { clearDebugLogTool, getDebugLogEntryTool, openDebugLogTool, readDebugLogTool } from '../tools/debugLogTools';
import { canvasAgentToolSpecs } from '../tools';
import { AgentToolError } from '../tools/defineTool';

const entry = (id: string, timestamp: number, overrides: Partial<DebugLogEntry> = {}): DebugLogEntry => ({
  id, timestamp, direction: 'info', source: 'fal', title: `entry ${id}`, ...overrides,
});

const result = (id: string, timestamp: number, model: string) => entry(id, timestamp, {
  direction: 'inbound',
  title: `fal-ai/${model}`,
  message: 'Result received',
  generationResult: { endpointId: `fal-ai/${model}`, modelLabel: model, requestId: `req-${id}`, files: [{ kind: 'image', url: `https://media.example/${id}.png` }] },
  data: { requestId: `req-${id}` },
});

const log = [
  entry('submit', 1, { direction: 'outbound', message: 'Submitting request' }),
  result('flux', 2, 'Flux'),
  entry('fail', 3, { direction: 'error', source: 'qianwen', title: 'HappyWan', message: 'Quota exceeded' }),
  result('kling', 4, 'Kling'),
];

const setup = (debugLog: DebugLogEntry[] = log, decide: 'approved' | 'denied' = 'approved') => {
  const fake = createFakeAgentHost({ debugLog: [...debugLog] });
  return { ...fake, ...createToolContext(fake.host, decide) };
};

type ReadResult = { total: number; entriesInLog: number; sources: string[]; nextOffset: number | null; entries: Array<{ id: string; result?: { model: string; requestId?: string; files: unknown[] } }> };

const read = async (params: Parameters<typeof readDebugLogTool.run>[0], context = setup().context) => (await readDebugLogTool.run(params, context)).result as ReadResult;

describe('debug log tools', () => {
  it('registers every debug log tool with the agent', () => {
    const names = canvasAgentToolSpecs.map(spec => spec.name);
    expect(names).toEqual(expect.arrayContaining(['read_debug_log', 'get_debug_log_entry', 'open_debug_log', 'clear_debug_log']));
  });

  it('refuses to read the log while blind test hides model names', async () => {
    const { context, host } = setup();
    host.modelNamesHidden = () => true;
    await expect(async () => readDebugLogTool.run({}, context)).rejects.toMatchObject({ code: 'blind_test_on' });
    await expect(async () => getDebugLogEntryTool.run({ id: 'flux' }, context)).rejects.toMatchObject({ code: 'blind_test_on' });
  });

  it('lists entries newest first with sources and paging', async () => {
    const page = await read({ limit: 2 });
    expect(page.entries.map(item => item.id)).toEqual(['kling', 'fail']);
    expect(page).toMatchObject({ total: 4, entriesInLog: 4, nextOffset: 2, sources: ['fal', 'qianwen'] });
    expect((await read({ limit: 2, offset: 2 })).entries.map(item => item.id)).toEqual(['flux', 'submit']);
  });

  it('lists successful generations with their model, request id, and file links', async () => {
    const media = await read({ mediaOnly: true });
    expect(media.entries.map(item => item.id)).toEqual(['kling', 'flux']);
    expect(media.entries[0].result).toEqual({ model: 'Kling', endpoint: 'fal-ai/Kling', requestId: 'req-kling', files: [{ kind: 'image', url: 'https://media.example/kling.png' }] });
  });

  it('keeps a page within its size budget and points to the next entry', async () => {
    const bulky = Array.from({ length: 15 }, (_, index) => entry(`bulky-${index}`, index, { message: 'm'.repeat(300), title: 't'.repeat(200), data: { body: 'd'.repeat(400) } }));
    const page = await read({ limit: 15 }, setup(bulky).context);
    expect(page.entries.length).toBeLessThan(15);
    expect(page.nextOffset).toBe(page.entries.length);
    expect(JSON.stringify(page).length).toBeLessThan(10_000);
  });

  it('filters by search text, direction, and source', async () => {
    expect((await read({ search: 'QUOTA' })).entries.map(item => item.id)).toEqual(['fail']);
    expect((await read({ direction: 'error' })).entries.map(item => item.id)).toEqual(['fail']);
    expect((await read({ source: 'fal', mediaOnly: true, search: 'flux' })).entries.map(item => item.id)).toEqual(['flux']);
  });

  it('reads one entry in full and cuts off long data', async () => {
    const long = entry('long', 5, { data: { body: 'x'.repeat(20_000) } });
    const { context } = setup([...log, long]);
    expect((await getDebugLogEntryTool.run({ id: 'fail' }, context)).result).toEqual({ entry: log[2] });
    const cut = (await getDebugLogEntryTool.run({ id: 'long' }, context)).result as { entry: { data: string }; dataTruncated: boolean };
    expect(cut.dataTruncated).toBe(true);
    expect(cut.entry.data).toHaveLength(6_000);
    await expect(Promise.resolve().then(() => getDebugLogEntryTool.run({ id: 'missing' }, context))).rejects.toBeInstanceOf(AgentToolError);
  });

  it('opens the panel with the requested filter', async () => {
    const { context, state } = setup();
    const outcome = await openDebugLogTool.run({ search: ' kling ', mediaOnly: true }, context);
    expect(state.openedDebugLogViews).toEqual([{ search: 'kling', mediaOnly: true }]);
    expect(outcome.result).toEqual({ opened: true, visibleEntries: 1 });
  });

  it('asks before clearing and keeps the log when declined', async () => {
    const declined = setup(log, 'denied');
    expect((await clearDebugLogTool.run({}, declined.context)).denied).toBe(true);
    expect(declined.state.debugLog).toHaveLength(4);

    const approved = setup();
    expect((await clearDebugLogTool.run({}, approved.context)).result).toEqual({ cleared: 4, undoable: false });
    expect(approved.approvals).toEqual([{ tool: 'clear_debug_log', toolClass: 'destructive', inputIds: [], outputCount: 4, details: [] }]);
    expect(approved.state.debugLog).toEqual([]);
  });

  it('does not ask when the log is already empty', async () => {
    const empty = setup([]);
    expect((await clearDebugLogTool.run({}, empty.context)).result).toEqual({ cleared: 0 });
    expect(empty.approvals).toEqual([]);
  });
});
