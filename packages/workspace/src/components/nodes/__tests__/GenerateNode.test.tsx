import { act, cleanup, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNodeFalSettings } from '../../../hooks/useNodeFalSettings';
import { GPT_IMAGE_26_MODEL_ID, WAN_VISION_ENHANCER_MODEL_ID } from '../../../services/modelConfig';
import { KLING_V4_VIDEO_MODEL_ID } from '../../../services/klingV4Config';
import { generateNode, graphOf, item, made, imageRecipe, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { getRecipeProvider } from '../../../services/nodeGraph/providerInput';
import { BASE_RECIPE_OPTIONS } from '../../../services/nodeGraph/recipeOptions';
import { arrangeSettings } from '../../../services/nodeGraph/settingRows';
import type { NodeRecipe } from '../../../services/nodeGraph/types';
import { buildPromptBarModelControls, getPromptBarModelOptions } from '../../../services/promptBarConfig';
import { resolveSeedanceVideoPickerSelection } from '../../../services/seedanceVideoPicker';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const MODELS = (['image', 'video'] as const).flatMap(mode => getPromptBarModelOptions(mode, true).map(({ value, label }) => ({ mode, value, label })));

const recipeOf = (pickerId: string, modelMode: NodeRecipe['modelMode'], prompt = 'A red fox'): NodeRecipe => {
  const seedance = resolveSeedanceVideoPickerSelection(pickerId);
  const modelId = seedance?.modelId ?? pickerId;
  return {
    provider: getRecipeProvider({ provider: 'fal', modelId }), modelId, modelMode, prompt,
    options: seedance ? { ...BASE_RECIPE_OPTIONS, seedance2VolcengineModel: seedance.model } : BASE_RECIPE_OPTIONS,
  };
};

const draftOf = (recipe: NodeRecipe) => graphOf({ nodes: [generateNode('draft', { recipe })], positions: { draft: { x: 0, y: 0 } } });

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  const node = () => {
    const element = document.querySelector<HTMLElement>('.react-flow__node[data-id="draft"]');
    if (!element) throw new Error('The node is not on screen');
    return element;
  };
  const recipe = (): NodeRecipe => {
    const stored = workspace.graph().nodes.find(({ id }) => id === 'draft');
    if (stored?.kind !== 'generate') throw new Error('The node is not stored');
    return stored.recipe;
  };
  return { ...workspace, node, recipe };
};

const readControlIds = (node: HTMLElement) => [...node.querySelectorAll('[data-control-id]')].map(element => element.getAttribute('data-control-id'));

const footerControlIds = (recipe: NodeRecipe): string[] => {
  const { result, unmount } = renderHook(() => useNodeFalSettings({
    recipe, prompt: recipe.prompt, ids: {}, onChange: () => undefined, tokenHubSeedanceEnabled: true,
  }));
  const { controlsInput } = result.current;
  unmount();
  return (controlsInput ? buildPromptBarModelControls(controlsInput) ?? [] : []).map(({ id }) => id);
};

describe('a generation node', () => {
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

  it.each(MODELS)('$label shows every control of the footer once', async ({ value, mode }) => {
    const recipe = recipeOf(value, mode);
    const { node, graph, history } = open({ nodeGraph: draftOf(recipe) });
    await waitFor(() => expect(node().querySelector('[data-testid="prompt-bar-node"]')).not.toBeNull());
    const shown = readControlIds(node());
    const expected = footerControlIds(recipe);
    expect([...shown].sort()).toEqual([...expected].sort());
    expect(new Set(shown).size).toBe(shown.length);
    expect(graph().nodes[0]).toMatchObject({ recipe });
    expect(history().canUndo).toBe(false);
  });

  it.each(MODELS)('$label gives every setting a name of its own', ({ value, mode }) => {
    const { result } = renderHook(() => useNodeFalSettings({
      recipe: recipeOf(value, mode), prompt: '', ids: {}, onChange: () => undefined, tokenHubSeedanceEnabled: true,
    }));
    const { controlsInput } = result.current;
    const items = arrangeSettings(controlsInput ? buildPromptBarModelControls(controlsInput) ?? [] : []).flatMap(({ rows }) => rows.flat());
    expect(items.filter(({ labelKey }) => labelKey === undefined).map(({ control }) => control.id)).toEqual([]);
    const labels = items.map(({ labelKey }) => labelKey);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('keeps wires that a new model cannot use and takes them back later', async () => {
    const photo = item('photo', { addedAt: 1 });
    const frame = item('frame', { addedAt: 2 });
    const { node, graph, recipe, current, history } = open({
      images: [photo, frame],
      nodeGraph: graphOf({
        nodes: [generateNode('draft', { recipe: recipeOf(KLING_V4_VIDEO_MODEL_ID, 'video') })],
        edges: [wire('start', { nodeId: 'media:photo' }, 'draft', 'start'), wire('end', { nodeId: 'media:frame' }, 'draft', 'end')],
        positions: { draft: { x: 900, y: 0 } },
      }),
    });
    const before = graph().edges;
    const portOf = (id: string) => current().graph.nodes.find(candidate => candidate.id === 'draft')?.data.inputs.find(port => port.id === id);
    expect([portOf('start')?.isParked, portOf('end')?.isParked]).toEqual([false, false]);

    const pick = async (from: RegExp, to: string) => {
      fireEvent.click(within(node()).getByRole('combobox', { name: from }));
      fireEvent.click(await screen.findByRole('option', { name: to }));
    };
    const { label: klingLabel } = MODELS.find(({ value }) => value === KLING_V4_VIDEO_MODEL_ID) ?? { label: '' };
    await pick(/select video model/i, 'HeyGen V3 Lipsync');
    await waitFor(() => expect(recipe().modelId).not.toBe(KLING_V4_VIDEO_MODEL_ID));
    expect(graph().edges).toEqual(before);
    expect([portOf('start')?.isParked, portOf('end')?.isParked]).toEqual([true, true]);
    expect(within(node()).getAllByRole('button', { name: /not used by this model/i })).toHaveLength(2);

    await pick(/select video model/i, klingLabel);
    await waitFor(() => expect(recipe().modelId).toBe(KLING_V4_VIDEO_MODEL_ID));
    expect([portOf('start')?.isParked, portOf('end')?.isParked]).toEqual([false, false]);
    expect(graph().edges).toEqual(before);
    act(() => history().undo());
    act(() => history().undo());
    expect(recipe()).toEqual(recipeOf(KLING_V4_VIDEO_MODEL_ID, 'video'));
    expect(history().canUndo).toBe(false);
  });

  it('applies the first click on a setting and shows the same rows before and after', async () => {
    const { node, recipe, history } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    const rows = readControlIds(node());
    fireEvent.click(within(node()).getByRole('button', { name: 'More: Images' }));
    await waitFor(() => expect(recipe().options.numImages).toBe(2));
    expect(readControlIds(node())).toEqual(rows);
    fireEvent.click(within(node()).getByRole('button', { name: 'More: Images' }));
    await waitFor(() => expect(recipe().options.numImages).toBe(3));
    act(() => history().undo());
    expect(recipe().options.numImages).toBe(2);
  });

  it('saves typing as one step when the field is left', () => {
    const { node, recipe, history } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    const prompt = within(node()).getByPlaceholderText('Describe the image');
    prompt.focus();
    ['A b', 'A bl', 'A blue whale'].forEach(value => fireEvent.change(prompt, { target: { value } }));
    expect(recipe().prompt).toBe('A red fox');
    fireEvent.blur(prompt);
    expect(recipe().prompt).toBe('A blue whale');
    act(() => history().undo());
    expect(recipe().prompt).toBe('A red fox');
    expect(within(node()).getByPlaceholderText<HTMLTextAreaElement>('Describe the image').value).toBe('A red fox');
    expect(history().canUndo).toBe(false);
  });

  it('keeps a negative prompt apart from the prompt and sends both', () => {
    const clip = item('clip', { mediaType: 'video', addedAt: 1 });
    const recipe = { ...recipeOf(WAN_VISION_ENHANCER_MODEL_ID, 'video'), prompt: 'Sharper' };
    const nodeGraph = graphOf({
      nodes: [generateNode('draft', { recipe })], positions: { draft: { x: 400, y: 0 } },
      edges: [{ id: 'wire', from: { nodeId: 'media:clip' }, to: { nodeId: 'draft', port: 'sourceVideo', order: 0 } }],
    });
    const { node, handlers, recipe: stored } = open({ images: [clip], nodeGraph });
    const negative = within(node()).getByRole('textbox', { name: 'Negative prompt input' });
    fireEvent.change(negative, { target: { value: 'grain' } });
    fireEvent.click(within(node()).getByRole('button', { name: 'Run' }));
    expect(stored()).toMatchObject({ prompt: 'Sharper', options: { negativePrompt: 'grain' } });
    expect(handlers.handleGenerate.mock.calls[0][0]).toMatchObject({ prompt: 'Sharper', sourceVideoId: 'clip', falOptions: { negativePrompt: 'grain' } });
  });

  it('sends typed text and one job when Run is double clicked', () => {
    const { node, handlers } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    handlers.handleGenerate.mockReturnValue(new Promise(() => undefined));
    fireEvent.change(within(node()).getByPlaceholderText('Describe the image'), { target: { value: 'A blue whale' } });
    const run = within(node()).getByRole('button', { name: 'Run' });
    fireEvent.click(run);
    fireEvent.click(run);
    fireEvent.doubleClick(run);
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    expect(handlers.handleGenerate.mock.calls[0][0].prompt).toBe('A blue whale');
    expect(within(node()).getByRole('button', { name: 'Running' })).toHaveProperty('disabled', true);
  });

  it('says what is missing instead of running', () => {
    const { node } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image', '')) });
    expect(within(node()).getByRole('button', { name: 'Run' })).toHaveProperty('disabled', true);
    expect(within(node()).getByText('Write a prompt first')).toBeTruthy();
  });

  it('shows connected text above the prompt typed on the node, which stays editable', async () => {
    const { node, recipe, handlers } = open({
      nodeGraph: graphOf({
        nodes: [{ id: 'words', kind: 'text', text: 'A green owl' }, generateNode('draft', { recipe: recipeOf(GPT_IMAGE_26_MODEL_ID, 'image') })],
        edges: [wire('w', { nodeId: 'words' }, 'draft', 'prompt')], positions: { words: { x: 0, y: 0 }, draft: { x: 600, y: 0 } },
      }),
    });
    expect(within(node()).getByText('From Text')).toBeTruthy();
    expect(within(node()).getByTestId('node-wired-text').textContent).toContain('A green owl');
    const prompt = within(node()).getByPlaceholderText('Add to this prompt (optional)');
    expect(prompt).toHaveProperty('value', 'A red fox');
    fireEvent.change(prompt, { target: { value: 'Watercolor' } });
    fireEvent.blur(prompt);
    expect(recipe().prompt).toBe('Watercolor');
    fireEvent.click(within(node()).getByRole('button', { name: /copy/i }));
    expect(handlers.copyText).toHaveBeenCalledWith('A green owl\n\nWatercolor');
  });

  it('turns a node made from canvas items into a stored one only when it is edited', () => {
    const { current, graph, history } = open({ images: [made('old', imageRecipe(), { addedAt: 1 })] });
    const [before] = current().graph.nodes;
    const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${before.id}"]`);
    if (!node) throw new Error('The node is not on screen');
    const prompt = within(node).getByPlaceholderText('Describe the image');
    prompt.focus();
    fireEvent.blur(prompt);
    expect(graph().nodes).toEqual([]);
    fireEvent.change(prompt, { target: { value: 'A red fox at night' } });
    fireEvent.blur(prompt);
    const [after] = current().graph.nodes;
    expect([after.id, after.position, after.data.items.map(({ id }) => id)]).toEqual([before.id, before.position, ['old']]);
    expect(graph().nodes).toHaveLength(1);
    act(() => history().undo());
    expect(graph().nodes).toEqual([]);
    expect(history().canUndo).toBe(false);
  });

  it('changes nothing when a setting is opened and its current value is chosen', async () => {
    const { current, graph, history } = open({ images: [made('old', imageRecipe(), { addedAt: 1 })] });
    const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${current().graph.nodes[0].id}"]`);
    if (!node) throw new Error('The node is not on screen');
    const pickers = readControlIds(node).filter(id => id !== null && node.querySelector(`[data-control-id="${id}"] [role="combobox"]`));
    expect(pickers.length).toBeGreaterThan(2);
    for (const controlId of pickers) {
      const row = () => within(node.querySelector<HTMLElement>(`[data-control-id="${controlId}"]`) ?? node).getByRole('combobox');
      fireEvent.click(row());
      const chosen = await screen.findByRole('option', { selected: true });
      fireEvent.click(chosen);
      await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
    }
    act(() => current().nodeViewProps.edits.updateRecipe(current().graph.nodes[0].id, recipe => recipe));
    expect(graph().nodes).toEqual([]);
    expect(history().canUndo).toBe(false);
  });

  it('changes between picture and video from the node menu in one step', async () => {
    const { node, recipe, history } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    fireEvent.click(within(node()).getByRole('button', { name: 'Node options' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Change to video' }));
    expect(recipe()).toMatchObject({ modelMode: 'video', prompt: 'A red fox' });
    act(() => history().undo());
    expect(recipe().modelMode).toBe('image');
    expect(history().canUndo).toBe(false);
  });

  it('folds and opens from the menu, and keeps it in the project', async () => {
    const { node, graph } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    const choose = async (name: string) => {
      fireEvent.click(within(node()).getByRole('button', { name: 'Node options' }));
      fireEvent.click(await screen.findByRole('menuitem', { name }));
    };
    await choose('Fold');
    expect(graph().folded).toEqual({ draft: true });
    expect(node().querySelector('[data-testid="prompt-bar-node"]')).toBeNull();
    await choose('Unfold');
    expect(Object.keys(graph().folded ?? {})).toEqual([]);
    expect(node().querySelector('[data-testid="prompt-bar-node"]')).not.toBeNull();
  });

  it('folds every node with the Show settings switch and remembers it', async () => {
    const { node, graph, current } = open({ nodeGraph: draftOf(recipeOf(GPT_IMAGE_26_MODEL_ID, 'image')) });
    const toggle = screen.getByRole('switch', { name: 'Show settings' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    await waitFor(() => expect(node().querySelector('[data-testid="prompt-bar-node"]')).toBeNull());
    expect(graph().folded ?? {}).toEqual({});
    act(() => current().nodeViewProps.toggleFold('draft'));
    expect(node().querySelector('[data-testid="prompt-bar-node"]')).not.toBeNull();
    cleanup();
    expect(openNodeWorkspace().current().view.showSettings).toBe(false);
  });

  it('shows several results, picks one in a single step and passes it on', async () => {
    const images = [item('a', { addedAt: 2 }), item('b', { addedAt: 1 })];
    const { node, graph, current, history } = open({
      images,
      nodeGraph: graphOf({
        nodes: [generateNode('draft'), generateNode('next')],
        edges: [wire('w', { nodeId: 'draft' }, 'next', 'source')],
        positions: { draft: { x: 0, y: 0 }, next: { x: 600, y: 0 } },
        runs: { draft: [{ runId: 'two', itemIds: ['a'], signature: 's', at: 2 }, { runId: 'one', itemIds: ['b'], signature: 's', at: 1 }] },
      }),
    });
    const wiredItem = () => current().graph.nodes.find(({ id }) => id === 'next')?.data.inputs.find(({ id }) => id === 'source')?.wires[0]?.item?.id;
    expect(wiredItem()).toBe('a');
    fireEvent.click(within(node()).getByRole('button', { name: 'Show result 2 of 2' }));
    expect(graph().nodes.find(({ id }) => id === 'draft')).toMatchObject({ pickedItemId: 'b' });
    expect(wiredItem()).toBe('b');
    act(() => history().undo());
    expect(wiredItem()).toBe('a');
    expect(history().canUndo).toBe(false);
  });
});
