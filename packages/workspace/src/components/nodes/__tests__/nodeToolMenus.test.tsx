import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeModels } from '../../../hooks/useNodeModels';
import { GPT_IMAGE_26_MODEL_ID } from '../../../services/modelConfig';
import { generateNode, graphOf, item, made, imageRecipe, toolNode } from '../../../services/nodeGraph/__tests__/fixtures';
import { deriveGraphView } from '../../../services/nodeGraph/deriveGraph';
import type { NodePortType } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasMediaType } from '../../../types';
import { NodeAddMenu, type AddFilter } from '../NodeAddMenu';

const MODELS = {
  hasGoogle: false,
  mapModels: options => options,
  createRecipe: (mode: string) => ({ provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: mode === 'video' ? 'video' : 'image', prompt: '', options: {} }),
  createToolRecipe: () => undefined,
} as unknown as NodeModels;

const listMenu = (filter?: AddFilter): string[] => {
  render(<NodeAddMenu anchor={{ x: 0, y: 0 }} filter={filter} models={MODELS} onAdd={vi.fn()} onOpenWorkflows={vi.fn()} onClose={vi.fn()} />);
  const names = within(screen.getByRole('menu', { name: 'Add node' })).getAllByRole('menuitem').map(({ textContent }) => textContent ?? '');
  cleanup();
  return names;
};

const TOOLS = ['Crop', 'Resize', 'Rotate and flip', 'Capture frame', 'Trim', 'Audio from video', 'Separate stems', 'Transcribe'];
const toolsFor = (filter: AddFilter) => listMenu(filter).filter(name => TOOLS.includes(name));

describe('finding the tool nodes', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    Element.prototype.scrollIntoView ??= () => undefined;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lists them in two sections', () => {
    render(<NodeAddMenu anchor={{ x: 0, y: 0 }} models={MODELS} onAdd={vi.fn()} onOpenWorkflows={vi.fn()} onClose={vi.fn()} />);
    const menu = screen.getByRole('menu', { name: 'Add node' });
    expect([...menu.querySelectorAll('p, button')].map(({ textContent }) => textContent)).toEqual([
      'Generate image', 'Generate video', 'Text', 'Write with AI', 'Add media',
      'Image tools', 'Upscale', 'Remove background', 'Split into layers', 'Crop', 'Resize', 'Rotate and flip',
      'Video and audio tools', 'Capture frame', 'Trim', 'Audio from video', 'Separate stems', 'Transcribe',
      'Auto download', 'My workflows',
    ]);
    expect(screen.getByRole('menuitem', { name: 'Trim' }).getAttribute('aria-description')).toBe('Video and audio tools');
  });

  it.each<[NodePortType, string[]]>([
    ['image', ['Crop', 'Resize', 'Rotate and flip']], ['video', ['Capture frame', 'Trim', 'Audio from video', 'Separate stems', 'Transcribe']], ['audio', ['Trim', 'Separate stems', 'Transcribe']], ['text', ['Separate stems']],
  ])('offers for a wire from %s only what takes it', (gives, expected) => {
    expect(toolsFor({ gives })).toEqual(expected);
  });

  it.each<[NodePortType, string[]]>([
    ['image', ['Crop', 'Resize', 'Rotate and flip', 'Capture frame']], ['video', ['Trim']], ['audio', ['Trim', 'Audio from video', 'Separate stems']], ['text', ['Transcribe']],
  ])('offers for an input that takes %s only what gives it', (takes, expected) => {
    expect(toolsFor({ takes: [takes] })).toEqual(expected);
  });

  it('has the same sections in the Tools menu and adds from there', async () => {
    const workspace = openNodeWorkspace();
    act(() => workspace.current().changeMode('nodes'));
    fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Tools' }));
    const menu = await screen.findByRole('menu', { name: 'Tools' });
    expect([...menu.querySelectorAll('p')].map(({ textContent }) => textContent)).toEqual(['Image tools', 'Video and audio tools']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rotate and flip' }));
    expect(workspace.graph().nodes).toEqual([expect.objectContaining({ kind: 'mediaTool', settings: toolNode('a', 'rotate').settings })]);
  });

  describe('from an item', () => {
    const openItem = async (flowId: string) => {
      const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(flowId)}"]`);
      if (!node) throw new Error(`No node ${flowId}`);
      fireEvent.click(within(node).getByRole('button', { name: 'More actions' }));
      return within(await screen.findByRole('menu', { name: 'More actions' }));
    };
    const listNodeTools = (menu: Awaited<ReturnType<typeof openItem>>) => (
      menu.getAllByRole('menuitem').filter(option => option.getAttribute('aria-description') === 'Add as node')
    );

    it.each<[CanvasMediaType, string[]]>([
      ['image', ['Crop', 'Resize', 'Rotate and flip']], ['video', ['Capture frame', 'Trim', 'Audio from video', 'Separate stems', 'Transcribe']], ['audio', ['Trim', 'Separate stems', 'Transcribe']],
    ])('offers the tools for %s under one heading, next to the actions that were there', async (mediaType, expected) => {
      const workspace = openNodeWorkspace({ images: [item('thing', { mediaType, addedAt: 1 })] });
      act(() => workspace.current().changeMode('nodes'));
      const menu = await openItem('media:thing');
      expect(menu.getByText('Add as node')).toBeTruthy();
      expect(listNodeTools(menu).map(({ textContent }) => textContent)).toEqual(expected);
      expect(menu.getByRole('menuitem', { name: 'Delete item' })).toBeTruthy();
      if (mediaType === 'image') expect(menu.getAllByRole('menuitem', { name: 'Resize' })).toHaveLength(2);
    });

    it('adds a wired node beside the item in one undo step', async () => {
      const workspace = openNodeWorkspace({ images: [item('thing', { addedAt: 1 })] });
      act(() => workspace.current().changeMode('nodes'));
      const source = workspace.current().graph.nodes[0];
      fireEvent.click(listNodeTools(await openItem('media:thing'))[0]);
      const { nodes, edges, positions } = workspace.graph();
      const added = nodes.find(({ kind }) => kind === 'mediaTool');
      const view = deriveGraphView(workspace.history().images, workspace.graph());
      expect(edges).toEqual([expect.objectContaining({ from: { nodeId: view.nodeIdByItemId.get('thing') }, to: expect.objectContaining({ nodeId: added?.id, port: 'source' }) })]);
      expect(positions[added?.id ?? ''].x).toBeGreaterThanOrEqual(source.position.x + (source.width ?? 0));
      act(() => workspace.history().undo());
      expect(workspace.graph().edges).toEqual([]);
      expect(workspace.graph().nodes.some(({ kind }) => kind === 'mediaTool')).toBe(false);
    });

    it('stays on the chosen result of a node that made several', async () => {
      const images = ['one', 'two'].map(id => made(id, imageRecipe(), { addedAt: 1 }));
      const workspace = openNodeWorkspace({
        images, nodeGraph: graphOf({ nodes: [generateNode('gen', { pickedItemId: 'two' })], runs: { gen: [{ runId: 'r', itemIds: ['one', 'two'], signature: 's', at: 1 }] } }),
      });
      act(() => workspace.current().changeMode('nodes'));
      fireEvent.click(listNodeTools(await openItem('gen'))[1]);
      expect(workspace.graph().edges.map(({ from }) => from)).toEqual([{ nodeId: 'gen', itemId: 'two' }]);
    });

    it('follows a free tool instead of one result of it', async () => {
      const workspace = openNodeWorkspace({
        images: [item('photo'), item('cropped', { metadata: { source: 'derived', revision: 'rev-1' } })],
        nodeGraph: graphOf({ nodes: [toolNode('crop', 'crop', {}, { pickedItemId: 'cropped' })], runs: { crop: [{ runId: 'r', itemIds: ['cropped'], signature: 's', at: 1, resultRevision: 'rev-1' }] } }),
      });
      act(() => workspace.current().changeMode('nodes'));
      fireEvent.click(listNodeTools(await openItem('crop'))[1]);
      expect(workspace.graph().edges.map(({ from }) => from)).toEqual([{ nodeId: 'crop' }]);
    });

    it('captures where the video stands', async () => {
      const clip = item('clip', { mediaType: 'video', addedAt: 1 });
      const workspace = openNodeWorkspace({ images: [clip] });
      act(() => workspace.current().changeMode('nodes'));
      (clip.element as HTMLVideoElement).currentTime = 2.345;
      fireEvent.click(listNodeTools(await openItem('media:clip'))[0]);
      await waitFor(() => expect(workspace.graph().nodes.find(({ kind }) => kind === 'mediaTool')).toMatchObject({ settings: { tool: 'captureFrame', at: 'time', seconds: 2.35 } }));
    });
  });
});
