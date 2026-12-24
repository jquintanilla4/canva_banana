import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlindTestMapping } from '../../services/blindTestService';
import { workflowsTool } from '../../services/canvasAgent/tools/workflowTools';
import type { ApprovalSummary } from '../../services/canvasAgent/transcriptTypes';
import { generateNode, graphOf, item, videoNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { WorkflowTemplate } from '../../services/nodeGraph/templates';
import { forgetSetAsideTemplatesFile } from '../../services/nodeTemplateService';
import { openNodeAgent } from '../../test/nodeAgentHarness';

const KEY = 'node-templates-v1';
const scene = graphOf({
  nodes: [generateNode('still'), videoNode('film')],
  edges: [wire('b', { nodeId: 'still' }, 'film', 'start')],
  groups: [{ id: 'shot', title: 'Opening shot', color: 'video', nodeIds: ['still', 'film'] }],
});
type Workflow = { id: string; name: string; nodeCount: number; nodes: Record<string, number>; groups: string[] };

const readSaved = () => (JSON.parse(window.localStorage.getItem(KEY) ?? '{"templates":[]}') as { templates: WorkflowTemplate[] }).templates;
const saveScene = async (app: ReturnType<typeof openNodeAgent>, name?: string): Promise<Workflow> => {
  const { context } = app.tools();
  return ((await app.run(() => workflowsTool.run({ action: 'save', groupId: 'shot', ...(name ? { name } : {}) }, context))).result as { saved: Workflow }).saved;
};

beforeEach(() => { window.localStorage.clear(); });

describe('the assistant and My workflows', () => {
  it('saves a group, lists it and adds it to another project in one undo step, without running it', async () => {
    const first = openNodeAgent({ images: [item('photo')], nodeGraph: scene });
    expect(await saveScene(first)).toMatchObject({ name: 'Workflow 1', nodeCount: 2, nodes: { image: 1, video: 1 }, groups: ['Opening shot'] });
    first.unmount();

    const app = openNodeAgent({});
    const { context, approvals } = app.tools();
    const { workflows: [saved] } = (await app.run(() => workflowsTool.run({ action: 'list' }, context))).result as { workflows: Workflow[] };
    const outcome = await app.run(() => workflowsTool.run({ action: 'insert', workflowId: saved.id }, context));
    expect(outcome.result).toMatchObject({ inserted: 2, message: expect.stringContaining('Nothing was run') });
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'nodes', itemCount: 2 });
    expect(app.state().nodeGraph.groups).toHaveLength(1);
    expect(app.handleGenerate).not.toHaveBeenCalled();
    expect(approvals).toEqual([]);
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toEqual([]);
  });

  it('saves every node named by its own id or by one of its items', async () => {
    const app = openNodeAgent({ images: [item('photo'), item('made')], nodeGraph: graphOf({ ...scene, runs: { still: [{ runId: 'r', itemIds: ['made'], signature: 's', at: 1 }] } }) });
    const outcome = await app.run(() => workflowsTool.run({ action: 'save', nodeIds: ['made', 'photo', 'film', 'still'] }, app.tools().context));
    expect(outcome.result).toMatchObject({ saved: { nodeCount: 3, nodes: { emptySlot: 1, image: 1, video: 1 } } });
  });

  it('renames, and deletes only after the user agrees', async () => {
    const app = openNodeAgent({ nodeGraph: scene });
    const { id } = await saveScene(app, 'Opening');
    await app.run(() => workflowsTool.run({ action: 'rename', workflowId: id, name: 'Closing' }, app.tools().context));
    expect(readSaved()).toMatchObject([{ id, name: 'Closing' }]);

    const declined = await app.run(() => workflowsTool.run({ action: 'delete', workflowId: id }, app.tools('denied').context));
    expect(declined).toMatchObject({ denied: true });
    expect(readSaved()).toHaveLength(1);

    const asked: ApprovalSummary[] = [];
    await app.run(() => workflowsTool.run({ action: 'delete', workflowId: id }, app.tools(async summary => { asked.push(summary); return 'approved'; }).context));
    expect(asked).toMatchObject([{ tool: 'delete_workflow', toolClass: 'destructive', prompt: 'Closing' }]);
    expect(readSaved()).toEqual([]);
  });

  it('keeps a workflow that was renamed while the user was deciding', async () => {
    const app = openNodeAgent({ nodeGraph: scene });
    const { id } = await saveScene(app, 'Opening');
    const { context } = app.tools(async () => {
      await app.workspace().nodeViewProps.templates.rename(id, 'Important');
      return 'approved';
    });
    await expect(app.run(() => workflowsTool.run({ action: 'delete', workflowId: id }, context))).rejects.toMatchObject({ code: 'workflow_changed' });
    expect(readSaved()).toMatchObject([{ name: 'Important' }]);
  });

  it.each([
    [{ action: 'insert' as const }, 'missing_workflow_id', '"workflowId"'],
    [{ action: 'save' as const }, 'missing_node_ids', '"nodeIds"'],
    [{ action: 'rename' as const, workflowId: 'x' }, 'missing_name', '"name"'],
    [{ action: 'insert' as const, workflowId: 'gone' }, 'unknown_workflow', 'ids in saved'],
    [{ action: 'save' as const, nodeIds: ['gone'] }, 'unknown_node', 'node_graph list'],
  ])('says how to fix %o', async (parameters, code, hint) => {
    const app = openNodeAgent({ nodeGraph: scene });
    const { context } = app.tools();
    await expect(app.run(() => workflowsTool.run(parameters, context))).rejects.toMatchObject({ code, message: expect.stringContaining(hint) });
    expect(app.state().nodeGraph.nodes).toHaveLength(2);
  });

  it('shows no model name in a blind test, also when the user put one in the name', async () => {
    const blindTestMapping: BlindTestMapping = new Map();
    const app = openNodeAgent({ nodeGraph: scene, blindTestMapping });
    await saveScene(app, 'GPT Image 2.6 to Kling');
    const { result } = await app.run(() => workflowsTool.run({ action: 'list' }, app.tools().context));
    expect(JSON.stringify(result)).not.toMatch(/GPT|Kling|openai|flux/i);
    expect(readSaved()[0].name).toBe('GPT Image 2.6 to Kling');
  });

  it('reports a damaged list that was set aside', async () => {
    const load = vi.fn().mockResolvedValueOnce({ templates: [], revision: 0, setAside: 'node-templates.damaged-1.json' }).mockResolvedValue({ templates: [], revision: 0 });
    vi.stubGlobal('canvaBananaDesktop', { nodeTemplates: { load, save: vi.fn() } });
    const app = openNodeAgent({});
    const { result } = await app.run(() => workflowsTool.run({ action: 'list' }, app.tools().context));
    expect(result).toMatchObject({ total: 0, setAsideFile: 'node-templates.damaged-1.json', note: expect.stringContaining('Tell the user') });
    forgetSetAsideTemplatesFile();
    vi.unstubAllGlobals();
  });
});
