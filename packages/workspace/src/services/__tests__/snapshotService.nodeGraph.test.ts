import { describe, expect, it } from 'vitest';
import { buildSnapshotBinaryFromState, materializeSnapshotBinary, restoreSnapshotFromFile, type SnapshotMetaState } from '../snapshotService';
import { EMPTY_NODE_GRAPH, type NodeGraphState, type TextNode } from '../nodeGraph/types';
import { generateNode, graphOf, wire } from '../nodeGraph/__tests__/fixtures';

const OPTIONS = { brushSize: 10, eraserSize: 10, brushColor: '#000000' };
const prompt: TextNode = { id: 'prompt', kind: 'text', text: 'A fox', title: 'Idea', createdAt: 5 };
const graph = graphOf({
  nodes: [prompt, generateNode('image', { adoptedGroupKey: 'abc', pickedItemId: 'result' })],
  edges: [wire('wire', { nodeId: 'prompt' }, 'image', 'prompt'), wire('pinned', { nodeId: 'media:photo', itemId: 'photo' }, 'image', 'references', 2)],
  positions: { prompt: { x: -10.5, y: 4 }, 'media:photo': { x: 1, y: 2 } },
  runs: { image: [{ runId: 'run', itemIds: ['result'], signature: 'sig', at: 12 }] },
});

const buildBinary = (nodeGraph: NodeGraphState) => buildSnapshotBinaryFromState({
  images: [], notes: [{ id: 'note', text: 'Kept' }], paths: [], nodeGraph, meta: {} as SnapshotMetaState,
});
const openBinary = async (nodeGraph?: unknown) => {
  const binary = await buildBinary(EMPTY_NODE_GRAPH);
  const state = { ...binary.manifest.state, nodeGraph } as typeof binary.manifest.state;
  const blob = await materializeSnapshotBinary({ ...binary, manifest: { ...binary.manifest, state } });
  return restoreSnapshotFromFile(new File([blob], 'scene.bcsnap'), OPTIONS);
};
const openJson = (nodeGraph?: unknown) => {
  const json = JSON.stringify({ version: 1, createdAt: '', state: { images: [], notes: [{ id: 'note', text: 'Kept' }], paths: [], nodeGraph } });
  return restoreSnapshotFromFile(new File([json], 'scene.json'), OPTIONS);
};

describe('snapshotService node graph', () => {
  it('writes the graph into a version 2 manifest and reads it back unchanged', async () => {
    const binary = await buildBinary(graph);
    expect(binary.manifest.version).toBe(2);
    const restored = await restoreSnapshotFromFile(new File([await materializeSnapshotBinary(binary)], 'scene.bcsnap'), OPTIONS);
    expect(restored.sourceFormat).toBe('binary-v2');
    expect(restored.nodeGraph).toEqual(graph);
  });

  it('keeps AI text nodes with their drafts through a file', async () => {
    const written = graphOf({
      nodes: [
        { id: 'writer', kind: 'aiText', instruction: 'Describe a storm', llmModelId: 'vendor/writer', drafts: ['one', 'two'], pickedDraft: 1, draftInfo: [{ signature: 's1' }, { signature: 's1', isEdited: true }] },
        generateNode('image'),
      ],
      edges: [wire('w1', { nodeId: 'writer' }, 'image', 'prompt'), wire('w2', { nodeId: 'media:photo' }, 'writer', 'pictures')],
    });
    const restored = await restoreSnapshotFromFile(new File([await materializeSnapshotBinary(await buildBinary(written))], 'scene.bcsnap'), OPTIONS);
    expect(restored.nodeGraph).toEqual(written);
    expect((await openJson(written)).nodeGraph).toEqual(written);
  });

  it('keeps groups and tool nodes through a file', async () => {
    const tools: NodeGraphState = {
      ...graphOf({
        nodes: [
          generateNode('image'), { id: 'cut', kind: 'imageTool', tool: 'removeBackground' },
          { id: 'sharpen', kind: 'imageTool', tool: 'upscale', recipe: generateNode('x').recipe }, { id: 'split', kind: 'imageTool', tool: 'layerize', recipe: generateNode('y').recipe },
        ],
        edges: [wire('w1', { nodeId: 'image' }, 'cut', 'source'), wire('w2', { nodeId: 'cut' }, 'sharpen', 'source')],
      }),
      groups: [{ id: 'g1', title: 'Opening', color: 'video', nodeIds: ['image', 'cut'] }, { id: 'g2', title: '', color: 'audio', nodeIds: ['split'] }],
    };
    const restored = await restoreSnapshotFromFile(new File([await materializeSnapshotBinary(await buildBinary(tools))], 'scene.bcsnap'), OPTIONS);
    expect(restored.nodeGraph).toEqual(tools);
    expect((await openJson(tools)).nodeGraph).toEqual(tools);
  });

  describe.each([['binary', openBinary, 'binary-v2'], ['JSON', openJson, 'legacy-json']] as const)('%s files', (_label, open, sourceFormat) => {
    it('restore a valid graph', async () => {
      expect(await open(graph)).toMatchObject({ sourceFormat, nodeGraph: graph });
    });

    it('without a graph open as an empty graph', async () => {
      const restored = await open();
      expect(restored.sourceFormat).toBe(sourceFormat);
      expect(restored.nodeGraph).toEqual(EMPTY_NODE_GRAPH);
    });

    it.each([
      null, 'graph', 7, [], {}, { version: 2, nodes: [prompt] }, { version: 1 },
      { version: 1, nodes: 'none', edges: { a: 1 }, positions: [], runs: 'x' },
      { version: 1, nodes: [null, { id: 'x', kind: 'future' }, { kind: 'text' }], edges: [null, { id: 'e' }], positions: { x: null }, runs: { x: null } },
    ])('with the malformed graph %j still open with an empty graph', async malformed => {
      const restored = await open(malformed);
      expect(restored.nodeGraph).toEqual(EMPTY_NODE_GRAPH);
      expect(restored.notes).toEqual([{ id: 'note', text: 'Kept' }]);
    });

    it('keep the valid parts of a damaged graph', async () => {
      const damaged = {
        ...graph,
        nodes: [...graph.nodes, { id: 'x', kind: 'future' }, { id: 'broken', kind: 'generate', recipe: null }],
        edges: [...graph.edges, wire('dangling', { nodeId: 'prompt' }, 'broken', 'prompt')],
        runs: { ...graph.runs, prompt: [{ runId: 'run', itemIds: ['result'] }] },
      };
      expect((await open(damaged)).nodeGraph).toEqual(graph);
    });
  });
});
