import { act, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HAPPY_WAN_VIDEO_MODEL_ID } from '../../../services/happyWanConfig';
import { KLING_V3_VIDEO_MODEL_ID } from '../../../services/modelConfig';
import { item } from '../../../services/nodeGraph/__tests__/fixtures';
import { migrateVideoAreas } from '../../../services/nodeGraph/legacyVideoAreas';
import { EMPTY_NODE_GRAPH } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const FIRST = item('first', { addedAt: 1 });
const CLIP = item('clip', { mediaType: 'video', addedAt: 2 });

const openArea = (bar: object, images = [FIRST, CLIP]) => {
  const { graph } = migrateVideoAreas(EMPTY_NODE_GRAPH, images, {
    areas: [{ id: 'area', label: 'Video prompt area 07', orderedMediaIds: images.map(({ id }) => id) }], bars: [{ id: 'bar', assignedAreaId: 'area', ...bar }], footer: {},
  });
  const workspace = openNodeWorkspace({ images, nodeGraph: graph });
  act(() => workspace.current().changeMode('nodes'));
  const node = within(document.querySelector<HTMLElement>(`.react-flow__node[data-id="${graph.nodes[0].id}"]`) ?? document.body);
  return { ...workspace, node };
};

beforeEach(() => {
  installReactFlowDom({ width: 1400, height: 800 });
  vi.stubGlobal('innerWidth', 1440);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows everything an area with a retired model had, and why it cannot run', () => {
  const { node } = openArea({
    modelId: KLING_V3_VIDEO_MODEL_ID, prompt: 'A fox wakes', negativePrompt: 'blur', klingV3MultiPromptEnabled: true, klingV3MultiPrompt: 'It jumps',
  });
  ['A fox wakes', 'blur', 'It jumps'].forEach(text => expect(node.getByDisplayValue(text)).toBeTruthy());
  expect(node.getByText('Video prompt area 07')).toBeTruthy();
  expect(node.getByRole('button', { name: 'Run' })).toHaveProperty('disabled', true);
  expect(node.getByText('This model is no longer available. Choose another one.')).toBeTruthy();
});

it('keeps a saved HappyWan extension until its prompt changes', async () => {
  const { node, handlers, graph } = openArea({ modelId: HAPPY_WAN_VIDEO_MODEL_ID, prompt: 'Keep panning', falOptions: { happyWan: { action: 'extend' } } }, [CLIP]);
  await act(async () => { fireEvent.click(node.getByRole('button', { name: 'Extend video' })); });
  expect(handlers.handleGenerate.mock.lastCall?.[0].falOptions?.happyWan?.action).toBe('extend');
  fireEvent.change(node.getByDisplayValue('Keep panning'), { target: { value: 'Make the fox blue' } });
  expect(node.getByRole('button', { name: 'Edit video' })).toBeTruthy();
  fireEvent.blur(node.getByDisplayValue('Make the fox blue'));
  expect(graph().nodes).toMatchObject([{ recipe: { prompt: 'Make the fox blue', options: { happyWan: { action: 'generate' } } } }]);
});
