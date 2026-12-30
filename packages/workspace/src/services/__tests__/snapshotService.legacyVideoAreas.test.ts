import { describe, expect, it } from 'vitest';
import { generateNode, graphOf } from '../nodeGraph/__tests__/fixtures';
import { EMPTY_NODE_GRAPH } from '../nodeGraph/types';
import { buildSnapshotBinaryFromState, materializeSnapshotBinary, restoreSnapshotFromFile, type SnapshotMetaState } from '../snapshotService';

const OPTIONS = { brushSize: 10, eraserSize: 10, brushColor: '#000000' };
const FOOTER = { grokImagineVideoDuration: '9', grokImagineVideoResolution: '480p', grokImagineVideoAspectRatio: '4:3' } as unknown as SnapshotMetaState;
const NOTE = { id: 'note', text: 'Kept' };
const AREAS = [{ id: 'area', sequence: 3, label: 'Video prompt area 03', borderColor: '#22c55e', x: 0, y: 0, width: 600, height: 400, orderedMediaIds: ['gone'], promptBarId: 'bar' }];
const BARS = [{ id: 'bar', assignedAreaId: 'area', x: 0, y: 0, width: 400, height: 190, modelId: 'xai/grok-imagine-video/image-to-video', prompt: 'A fox', negativePrompt: 'blur' }];

const openBinary = async (legacy: object) => {
  const binary = await buildSnapshotBinaryFromState({ images: [], notes: [NOTE], paths: [], nodeGraph: EMPTY_NODE_GRAPH, meta: FOOTER });
  const state = { ...binary.manifest.state, nodeGraph: undefined, ...legacy } as typeof binary.manifest.state;
  return new File([await materializeSnapshotBinary({ ...binary, manifest: { ...binary.manifest, state } })], 'scene.bcsnap');
};
const openJson = async (legacy: object) => (
  new File([JSON.stringify({ version: 1, createdAt: '', state: { images: [], notes: [NOTE], paths: [], meta: FOOTER, ...legacy } })], 'scene.json')
);
const openDesktopRange = async (legacy: object) => {
  const file = await openBinary(legacy);
  return { fileName: file.name, size: file.size, type: file.type, readRange: (offset: number, length: number) => file.slice(offset, offset + length).arrayBuffer() };
};

describe.each([['binary', openBinary], ['JSON', openJson], ['desktop', openDesktopRange]] as const)('%s files with video prompt areas', (_format, build) => {
  it('open each area as a node with the settings the bar took from the footer', async () => {
    const file = await build({ videoPromptAreas: AREAS, videoPromptBars: BARS });
    const restored = await restoreSnapshotFromFile(file, OPTIONS);
    expect(restored.migratedVideoAreaCount).toBe(1);
    expect(restored.notes).toEqual([NOTE]);
    expect(restored.nodeGraph.nodes).toMatchObject([{
      id: 'video-area-0001-area', title: 'Video prompt area 03', recipe: { prompt: 'A fox', options: { negativePrompt: 'blur', ...FOOTER } },
    }]);
    expect((await restoreSnapshotFromFile(file, OPTIONS)).nodeGraph).toEqual(restored.nodeGraph);
    expect(Object.keys(restored).join(' ')).not.toMatch(/videoPrompt/);
  });

  it('are saved as nodes only, and open again without another change', async () => {
    const first = await restoreSnapshotFromFile(await build({ videoPromptAreas: AREAS, videoPromptBars: BARS }), OPTIONS);
    const binary = await buildSnapshotBinaryFromState({ images: [], notes: [], paths: [], nodeGraph: first.nodeGraph, meta: FOOTER });
    expect(Object.keys(binary.manifest.state)).not.toEqual(expect.arrayContaining([expect.stringContaining('videoPrompt')]));
    const again = await restoreSnapshotFromFile(new File([await materializeSnapshotBinary(binary)], 'scene.bcsnap'), OPTIONS);
    expect(again.nodeGraph).toEqual(first.nodeGraph);
    expect(again.migratedVideoAreaCount).toBe(0);
  });

  it('keep the nodes that are already in the file', async () => {
    const nodeGraph = graphOf({ nodes: [generateNode('mine')], positions: { mine: { x: 4, y: 5 } } });
    const restored = await restoreSnapshotFromFile(await build({ videoPromptAreas: AREAS, videoPromptBars: BARS, nodeGraph }), OPTIONS);
    expect(restored.nodeGraph.nodes.map(({ id }) => id)).toEqual(['mine', 'video-area-0001-area']);
    expect(restored.nodeGraph.positions).toEqual(nodeGraph.positions);
  });

  it.each([null, 'areas', 7, {}, [null], [[]], [{ id: {} }], [{ orderedMediaIds: 4, mediaRoles: [] }]])('open with the rest of the project when the areas are %j', async broken => {
    const restored = await restoreSnapshotFromFile(await build({ videoPromptAreas: broken, videoPromptBars: broken }), OPTIONS);
    expect(restored.notes).toEqual([NOTE]);
    expect(restored.nodeGraph.nodes).toHaveLength(restored.migratedVideoAreaCount);
  });

  it('without areas change nothing', async () => {
    const restored = await restoreSnapshotFromFile(await build({ videoPromptAreas: [], videoPromptBars: [] }), OPTIONS);
    expect(restored).toMatchObject({ migratedVideoAreaCount: 0, nodeGraph: EMPTY_NODE_GRAPH });
  });
});
