import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, videoNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { createTemplate, serializeTemplateFile, type WorkflowTemplate } from '../../../services/nodeGraph/templates';
import { deriveGraphView } from '../../../services/nodeGraph/deriveGraph';
import { EMPTY_NODE_GRAPH } from '../../../services/nodeGraph/types';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const KEY = 'node-templates-v1';
const scene = graphOf({
  nodes: [{ id: 'words', kind: 'text', text: 'A fox at dawn' }, generateNode('still'), videoNode('film')],
  edges: [wire('a', { nodeId: 'words' }, 'still', 'prompt'), wire('b', { nodeId: 'still' }, 'film', 'start')],
  positions: { words: { x: 0, y: 0 }, still: { x: 450, y: 0 }, film: { x: 900, y: 0 } },
  groups: [{ id: 'shot', title: 'Opening shot', color: 'video', nodeIds: ['words', 'still', 'film'] }],
});

const saveBefore = (name = 'Opening', graph = scene): WorkflowTemplate => {
  const view = deriveGraphView([], graph);
  const result = createTemplate(view, view.nodes.map(({ id }) => id), { id: `saved-${name}`, name, createdAt: 5 });
  if (result.ok === false) throw new Error(result.reason);
  window.localStorage.setItem(KEY, JSON.stringify({ version: 1, templates: [result.template] }));
  return result.template;
};
const readSaved = () => (JSON.parse(window.localStorage.getItem(KEY) ?? '{"templates":[]}') as { templates: WorkflowTemplate[] }).templates;

const open = async (options: HarnessOptions = {}) => {
  const workspace = openNodeWorkspace(options);
  await act(async () => { workspace.current().changeMode('nodes'); });
  const bar = screen.getByRole('toolbar', { name: 'Add to the workflow' });
  const openMenu = async () => {
    fireEvent.click(within(bar).getByRole('button', { name: 'My workflows' }));
    return screen.findByRole('dialog', { name: 'My workflows' });
  };
  return { ...workspace, openMenu };
};
const nameField = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Workflow name' });

describe('My workflows', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('saves a group with a name', async () => {
    await open({ nodeGraph: scene });
    fireEvent.click(await screen.findByRole('button', { name: 'Group options' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Save as workflow' }));
    const field = await nameField();
    expect(field.value).toBe('Workflow 1');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '  Fox   opening ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Add Fox opening to the project' })).toBeTruthy();
    expect(readSaved()).toMatchObject([{ name: 'Fox opening', groups: [{ title: 'Opening shot' }], nodes: [{ kind: 'text' }, { kind: 'generate' }, { kind: 'generate' }] }]);
  });

  it('adds a workflow to an empty project in one undo step and runs nothing', async () => {
    saveBefore();
    const workspace = await open({});
    fireEvent.click(await screen.findByRole('button', { name: 'Start from a workflow' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add Opening to the project' }));
    await waitFor(() => expect(workspace.graph().nodes).toHaveLength(3));
    expect(workspace.graph().groups).toHaveLength(1);
    expect(workspace.current().graph.selectedNodeIds).toHaveLength(3);
    expect(screen.queryByRole('dialog', { name: 'My workflows' })).toBeNull();
    expect(workspace.handlers.handleGenerate).not.toHaveBeenCalled();
    act(() => workspace.history().undo());
    expect(workspace.graph().nodes).toHaveLength(0);
  });

  it('renames, and asks before deleting', async () => {
    saveBefore();
    const { openMenu } = await open({});
    await openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Rename Opening' }));
    fireEvent.change(await nameField(), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Type a name first.');
    fireEvent.change(await nameField(), { target: { value: 'Closing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Closing' }));
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain('Delete "Closing"?');
    expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(question, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(readSaved()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Closing' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(readSaved()).toEqual([]));
    expect(await screen.findByText(/No saved workflows yet/)).toBeTruthy();
  });

  it('imports a file, and refuses a damaged one with a clear message', async () => {
    const template = saveBefore();
    window.localStorage.clear();
    const { openMenu } = await open({});
    await openMenu();
    const input = screen.getByTestId('workflow-file-input');
    fireEvent.change(input, { target: { files: [new File(['{"nodes": 3}'], 'bad.json')] } });
    expect((await screen.findByRole('alert')).textContent).toBe('This is not a workflow file, or it is damaged. Nothing was added.');
    expect(readSaved()).toEqual([]);
    fireEvent.change(input, { target: { files: [new File([serializeTemplateFile(template)], 'good.json')] } });
    expect(await screen.findByRole('button', { name: 'Add Opening to the project' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('exports a file that holds no item ids', async () => {
    saveBefore();
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:file'; }), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { openMenu } = await open({});
    await openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Export Opening' }));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('Opening.json');
    expect(JSON.parse(await blobs[0].text())).toMatchObject({ kind: 'canva-banana-workflow', version: 1, workflow: { name: 'Opening' } });
  });

  it('says when a workflow uses a model that is gone, and still adds it', async () => {
    const retired = graphOf({ nodes: [generateNode('still', { recipe: { ...generateNode('x').recipe, modelId: 'old/retired-model' } })] });
    saveBefore('Old', retired);
    const workspace = await open({});
    await workspace.openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Add Old to the project' }));
    await waitFor(() => expect(workspace.graph().nodes).toHaveLength(1));
    expect(screen.getAllByText(/Nodes with a model that is no longer available: 1/).length).toBeGreaterThan(0);
  });

  it('saves the selected nodes from the menu, with canvas media as slots', async () => {
    const workspace = await open({ images: [item('photo', { addedAt: 1 })], nodeGraph: EMPTY_NODE_GRAPH });
    act(() => workspace.current().graph.selectNodes(workspace.current().graph.nodes.map(({ id }) => id)));
    await workspace.openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Save selected nodes' }));
    fireEvent.submit((await nameField()).form ?? document.body);
    await waitFor(() => expect(readSaved()).toMatchObject([{ name: 'Workflow 1', nodes: [{ kind: 'media', itemId: null, accepts: 'image' }] }]));
  });

  it('is reachable from the add menu and adds nothing in a locked project', async () => {
    saveBefore();
    const workspace = await open({ locked: false });
    act(() => workspace.current().nodeViewProps.viewApiRef.current?.openAddMenu());
    fireEvent.click(await screen.findByRole('menuitem', { name: 'My workflows' }));
    expect(await screen.findByRole('dialog', { name: 'My workflows' })).toBeTruthy();
    workspace.update({ locked: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Add Opening to the project' }));
    expect(workspace.graph().nodes).toHaveLength(0);
  });

  it('says once that a damaged list was set aside', async () => {
    const load = vi.fn().mockResolvedValueOnce({ templates: [], revision: 0, setAside: 'node-templates.damaged-1.json' }).mockResolvedValue({ templates: [], revision: 0 });
    vi.stubGlobal('canvaBananaDesktop', { nodeTemplates: { load, save: vi.fn() } });
    const workspace = await open({});
    const note = /set aside as node-templates\.damaged-1\.json/;
    const menu = await workspace.openMenu();
    expect(within(menu).getByRole('status').textContent).toMatch(note);
    expect(within(menu).getByRole('button', { name: 'Import' })).toHaveProperty('disabled', false);
    fireEvent.keyDown(menu, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'My workflows' })).toBeNull());
    expect((await workspace.openMenu()).textContent).not.toMatch(note);
  });
});
