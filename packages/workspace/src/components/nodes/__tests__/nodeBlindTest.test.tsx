import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyBlindTestMode, type BlindTestMapping } from '../../../services/blindTestService';
import { PROVIDER_WORDS } from '../../../services/canvasAgent/modelNames';
import { GPT_IMAGE_26_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID } from '../../../services/modelConfig';
import { SEEDREAM_55_MODEL_ID } from '../../../services/seedream55Config';
import { generateNode, graphOf, imageRecipe, item, made, toolNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { captureStrokes } from '../../../services/nodeGraph/drawings';
import { getRecipeProvider } from '../../../services/nodeGraph/providerInput';
import { BASE_RECIPE_OPTIONS } from '../../../services/nodeGraph/recipeOptions';
import type { NodeRecipe } from '../../../services/nodeGraph/types';
import { getPromptBarModelOptions } from '../../../services/promptBarConfig';
import { resolveSeedanceVideoPickerSelection } from '../../../services/seedanceVideoPicker';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import { Tool } from '../../../types';

const MODELS = (['image', 'video'] as const).flatMap(mode => getPromptBarModelOptions(mode, true).map(({ value, label }) => ({ mode, value, label })));
const BRANDS = ['FLUX', 'Flux', 'GPT', 'Grok', 'Ideogram', 'Krea', 'NanoBanana', 'Recraft', 'Seedream', 'SeedVR2', 'HappyWan', 'HeyGen', 'Kling', 'MiniMax', 'Seedance', 'Wan', 'Google'];
const HIDDEN_WORDS = new RegExp(`(?<![A-Za-z0-9])(?:${[...new Set([...MODELS.map(({ label }) => label), ...PROVIDER_WORDS, ...BRANDS])]
  .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z])`);
const READ_ATTRIBUTES = ['aria-label', 'aria-description', 'aria-valuetext', 'title', 'alt', 'placeholder'];

const readEverything = (): string[] => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const texts: string[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode.textContent ?? '');
  const attributes = [...document.body.querySelectorAll('*')].flatMap(element => READ_ATTRIBUTES.map(name => element.getAttribute(name) ?? ''));
  return [...texts, ...attributes];
};
const readLeaks = (): string[] => [...new Set(readEverything().filter(text => HIDDEN_WORDS.test(text)))];

const recipeOf = (pickerId: string, modelMode: NodeRecipe['modelMode']): NodeRecipe => {
  const seedance = resolveSeedanceVideoPickerSelection(pickerId);
  const modelId = seedance?.modelId ?? pickerId;
  return {
    provider: getRecipeProvider({ provider: 'fal', modelId }), modelId, modelMode, prompt: 'A red fox',
    options: seedance ? { ...BASE_RECIPE_OPTIONS, seedance2VolcengineModel: seedance.model } : BASE_RECIPE_OPTIONS,
  };
};

const openBlind = (options: HarnessOptions) => {
  const blindTestMapping: BlindTestMapping = new Map([...MODELS.map(({ value }) => value), 'google'].map((value, index) => [value, `Codename ${index + 1}`]));
  const workspace = openNodeWorkspace({
    ...options, blindTestMapping, mapModelOptions: modelOptions => [...applyBlindTestMode(modelOptions, blindTestMapping, true)],
  });
  act(() => workspace.current().changeMode('nodes'));
  return workspace;
};

const openNode = (recipe: NodeRecipe) => {
  const workspace = openBlind({ nodeGraph: graphOf({ nodes: [generateNode('draft', { recipe })], positions: { draft: { x: 0, y: 0 } } }) });
  const node = document.querySelector<HTMLElement>('.react-flow__node[data-id="draft"]');
  if (!node) throw new Error('The node is not on screen');
  return { ...workspace, node };
};

describe('nodes in a blind test', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    Element.prototype.scrollIntoView ??= () => undefined;
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('finds a name when one is shown', () => {
    const workspace = openNodeWorkspace({ images: [made('a', imageRecipe(), { addedAt: 1 })] });
    act(() => workspace.current().changeMode('nodes'));
    expect(readLeaks().length).toBeGreaterThan(0);
  });

  it.each(MODELS)('$label stays hidden in the node, its menus and its settings', async ({ value, mode }) => {
    const { node } = openNode(recipeOf(value, mode));
    expect(readLeaks()).toEqual([]);
    expect(node.textContent).toMatch(/Codename \d+/);
    const triggers = [...node.querySelectorAll<HTMLElement>('[role="combobox"], [aria-haspopup], [aria-expanded]')];
    expect(triggers.length).toBeGreaterThan(1);
    for (const trigger of triggers) {
      await act(async () => { fireEvent.click(trigger); });
      expect(readLeaks()).toEqual([]);
      await act(async () => { fireEvent.click(trigger); });
    }
  });

  it('stays hidden in My workflows, in the messages about one and in its nodes', async () => {
    const { current, graph } = openBlind({ nodeGraph: graphOf({ nodes: [generateNode('draft'), generateNode('old', { recipe: { ...generateNode('x').recipe, modelId: 'openai/gpt-image-2' } })] }) });
    await act(async () => { await current().nodeViewProps.templates.save(['draft', 'old'], 'GPT Image 2.6 look'); });
    fireEvent.click(screen.getByRole('button', { name: 'My workflows' }));
    const add = await screen.findByRole('button', { name: /^Add .* to the project$/ });
    expect(readLeaks()).toEqual([]);
    fireEvent.click(add);
    await waitFor(() => expect(graph().nodes).toHaveLength(4));
    expect(readLeaks()).toEqual([]);
  });

  it('drops a message that was shown before the blind test began', async () => {
    const { current, graph, update } = openNodeWorkspace({ nodeGraph: graphOf({ nodes: [generateNode('old', { recipe: { ...generateNode('x').recipe, modelId: 'openai/gpt-image-2' } })] }) });
    act(() => current().changeMode('nodes'));
    await act(async () => { await current().nodeViewProps.templates.save(['old'], 'GPT Image 2.6 look'); });
    fireEvent.click(screen.getByRole('button', { name: 'My workflows' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Add .* to the project$/ }));
    await waitFor(() => expect(graph().nodes).toHaveLength(2));
    const readMessages = () => screen.queryAllByText(/Nodes with a model that is no longer available: 1/);
    expect(readMessages()).toHaveLength(2);
    update({ blindTestMapping: new Map([['openai/gpt-image-2', 'Codename 1']]) });
    expect(readMessages()).toHaveLength(0);
  });

  it('stays hidden in wires, results, the add menu and the connect menu', async () => {
    const photo = made('a', imageRecipe(), { addedAt: 1 });
    const { graph } = openBlind({
      images: [photo, made('b', imageRecipe({ kind: 'image_edit', primaryImageId: 'a' }), { addedAt: 2 }), item('c', { addedAt: 3 })],
      nodeGraph: graphOf({ nodes: [generateNode('draft')], edges: [wire('w', { nodeId: 'media:c' }, 'draft', 'source')], positions: { draft: { x: 900, y: 900 } } }),
    });
    await waitFor(() => expect(document.querySelectorAll('.react-flow__edge').length).toBeGreaterThan(1));
    expect(readLeaks()).toEqual([]);
    const node = document.querySelector<HTMLElement>('.react-flow__node[data-id="draft"]');
    if (!node) throw new Error('The node is not on screen');
    node.focus();
    fireEvent.keyDown(node, { key: 'c' });
    await screen.findByRole('menu', { name: 'Connect to' });
    expect(readLeaks()).toEqual([]);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    node.focus();
    fireEvent.keyDown(node, { key: 'a' });
    expect(within(await screen.findByRole('menu', { name: 'Add node' })).getAllByRole('menuitem')).toHaveLength(18);
    expect(readLeaks()).toEqual([]);
    expect(graph().nodes).toHaveLength(1);
  });

  it('stays hidden in a misplaced drawing, the item menu and the edit chip', async () => {
    const photo = item('c', { addedAt: 1 });
    const recipe = captureStrokes(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image'), [{ points: [{ x: 1, y: 1 }], color: '#f00', size: 4, tool: Tool.BRUSH }], item('gone'));
    const { session, current } = openBlind({
      images: [photo, made('b', imageRecipe({ kind: 'image_edit', primaryImageId: 'c' }), { addedAt: 2 })],
      nodeGraph: graphOf({ nodes: [generateNode('draft', { recipe })], edges: [wire('w', { nodeId: 'media:c' }, 'draft', 'source')], positions: { draft: { x: 900, y: 900 } } }),
    });
    expect(screen.getByTestId('node-drawing-notice')).not.toBeNull();
    expect(readLeaks()).toEqual([]);
    for (const trigger of screen.getAllByRole('button', { name: 'More actions' })) {
      await act(async () => { fireEvent.click(trigger); });
      expect(readLeaks()).toEqual([]);
      await act(async () => { fireEvent.click(trigger); });
    }
    act(() => session().start({ flowId: current().graph.nodes.find(({ data }) => data.view.origin === 'derived' && data.view.kind === 'generate')?.id ?? '', purpose: 'mask' }));
    expect(screen.getByRole('button', { name: 'Done' })).not.toBeNull();
    expect(readLeaks()).toEqual([]);
  });

  it('stays hidden in tool nodes fed by a generated image and the nodes added from it', async () => {
    const photo = made('a', imageRecipe(), { addedAt: 1 });
    const { current } = openBlind({
      images: [photo],
      nodeGraph: graphOf({
        nodes: [toolNode('crop', 'crop'), toolNode('rotate', 'rotate')],
        edges: [wire('w', { nodeId: 'missing' }, 'rotate', 'source')], positions: { crop: { x: 900, y: 0 }, rotate: { x: 900, y: 900 } },
      }),
    });
    const source = current().graph.nodes.find(({ data }) => data.pickedItem?.id === 'a')?.id ?? '';
    act(() => { current().nodeViewProps.edits.connect({ nodeId: source }, { nodeId: 'crop', port: 'source' }); });
    expect(current().graph.view?.edges.some(({ to, missing }) => to.nodeId === 'crop' && !missing)).toBe(true);
    expect(readLeaks()).toEqual([]);
    const [trigger] = screen.getAllByRole('button', { name: 'More actions' });
    await act(async () => { fireEvent.click(trigger); });
    expect(screen.getByText('Add as node')).not.toBeNull();
    expect(readLeaks()).toEqual([]);
  });

  it.each(['volcengine', 'fal'] as const)('stays hidden in the actions of a %s draft', async provider => {
    const seedanceDraft = { provider, requestId: 'cgt-1', expiresAt: Date.now() + 86_400_000, finalizations: { '4k': { kind: 'submitting' } } } as const;
    const clip = item('clip', { mediaType: 'video', metadata: { source: 'generated', generation: { kind: 'video', prompt: '', provider, seedanceDraft } } });
    openBlind({ images: [clip] });
    const work = within(screen.getByTestId('node-unfinished-work'));
    expect(readLeaks()).toEqual([]);
    await act(async () => { fireEvent.click(work.getAllByRole('button')[1]); });
    expect(work.getByRole('textbox')).not.toBeNull();
    expect(readEverything().filter(text => /\bfal\b/i.test(text))).toEqual([]);
    expect(readLeaks()).toEqual([]);
    await act(async () => { fireEvent.click(work.getByRole('button', { name: 'Clear pending…' })); });
    expect(readLeaks()).toEqual([]);
    expect(readEverything().filter(text => /\bfal\b/i.test(text))).toEqual([]);
  });

  it('shows a name a person gave as it was typed, and nothing else', () => {
    const { node } = openNode(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image'));
    node.focus();
    fireEvent.keyDown(node, { key: 'F2' });
    const field = screen.getByRole('textbox', { name: 'Node name' });
    fireEvent.change(field, { target: { value: 'Seedream look' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(node.textContent).toContain('Seedream look');
    expect(readLeaks().filter(text => !text.includes('Seedream look'))).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    expect(screen.getByTestId('node-chain-dialog').textContent).toContain('Seedream look');
    expect(readEverything().filter(text => HIDDEN_WORDS.test(text.replaceAll('Seedream look', '')))).toEqual([]);
  });

  it('shows the codename and the prompt over a result, never the model', () => {
    openBlind({ images: [made('a', imageRecipe(), { addedAt: 1 })], showsDetails: true });
    expect(screen.getByTestId('node-details').textContent).toMatch(/^Codename \d+A red fox$/);
    expect(readLeaks()).toEqual([]);
  });

  it('hides names in a failed run and in what is read aloud', async () => {
    const { handlers, node } = openNode(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image'));
    handlers.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => {
      runObserver?.onError?.('GPT Image 2.6 Sunburst refused this prompt. FAL said: Seedream 5.5 is busy.');
    });
    await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
    await waitFor(() => expect(node.textContent).toContain('refused this prompt'));
    expect(readLeaks()).toEqual([]);
  });

  it('hides every name while several steps are confirmed, run and fail', async () => {
    const nodes = [
      generateNode('draw', { recipe: recipeOf(GPT_IMAGE_26_MODEL_ID, 'image') }),
      ...(['upscale', 'layerize'] as const).map(tool => ({ id: tool, kind: 'imageTool' as const, tool, recipe: { ...recipeOf(SEEDVR_UPSCALER_MODEL_ID, 'image'), modelId: tool === 'upscale' ? SEEDVR_UPSCALER_MODEL_ID : SEEDREAM_55_MODEL_ID } })),
    ];
    const { handlers } = openBlind({ nodeGraph: {
      ...graphOf({ nodes, edges: [wire('w', { nodeId: 'draw' }, 'upscale', 'source')], positions: { draw: { x: 0, y: 0 }, upscale: { x: 360, y: 0 }, layerize: { x: 720, y: 0 } } }),
      groups: [{ id: 'g', title: 'Opening', color: 'image', nodeIds: ['draw'] }],
    } });
    handlers.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => { runObserver?.onError?.('GPT Image 2.6 Sunburst is down'); });
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    const dialog = screen.getByTestId('node-chain-dialog');
    expect(dialog.textContent).toContain('Codename');
    expect(readLeaks()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: /^Run/ }));
    await waitFor(() => expect(screen.getByTestId('node-chain-status').dataset.chainEnding).toBe('failed'));
    expect(readLeaks()).toEqual([]);
  });
});
