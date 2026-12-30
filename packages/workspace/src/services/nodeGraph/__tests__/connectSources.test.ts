import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { HAPPY_WAN_VIDEO_MODEL_ID } from '../../happyWanConfig';
import { GROK_IMAGINE_VIDEO_MODEL_ID } from '../../modelConfig';
import { connectSources } from '../connectSources';
import { deriveGraphView } from '../deriveGraph';
import { buildNodeRunInputs } from '../recipe';
import type { GraphEdge, GraphNode, NodeRecipe } from '../types';
import { generateNode, graphOf, item, klingNode, sequentialIds, videoNode, wire } from './fixtures';
import { IMAGE_CASES, VIDEO_CASES } from './modelCases';

const pictures = (count: number): CanvasImage[] => Array.from({ length: count }, (_, index) => item(`p${index + 1}`, { addedAt: index + 1 }));

const connectAll = (node: GraphNode, images: CanvasImage[], options: { edges?: GraphEdge[]; port?: GraphEdge['to']['port']; keepsExisting?: boolean; sources?: string[] } = {}) => {
  const { edges = [], sources = images.map(({ id }) => id), ...request } = options;
  const result = connectSources(
    graphOf({ nodes: [node], edges }), graph => deriveGraphView(images, graph),
    { sources: sources.map(id => ({ nodeId: `media:${id}` })), nodeId: node.id, ...request }, sequentialIds(),
  );
  return {
    ...result,
    wires: result.graph.edges.map(({ from, to }) => `${from.nodeId.replace('media:', '')} > ${to.port}`),
    reasons: result.skipped.map(({ source, refusal }) => [source.nodeId.replace('media:', ''), refusal.reason]),
  };
};

const google = generateNode('n', { recipe: { provider: 'google', modelId: 'gemini', modelMode: 'image', prompt: '', options: {} } });

describe('connecting several inputs at once', () => {
  it('makes the first picture the source and the rest references, in order', () => {
    expect(connectAll(generateNode('n'), pictures(3)).wires).toEqual(['p1 > source', 'p2 > references', 'p3 > references']);
  });

  it('says which pictures were left out when the model takes fewer', () => {
    const { wires, reasons } = connectAll(google, pictures(3));
    expect(wires).toEqual(['p1 > source']);
    expect(reasons).toEqual([['p2', 'port_full'], ['p3', 'port_full']]);
  });

  it('uses the frames of a model for two pictures and its references for more, never both', () => {
    expect(connectAll(klingNode('n'), pictures(1)).wires).toEqual(['p1 > start']);
    expect(connectAll(klingNode('n'), pictures(2)).wires).toEqual(['p1 > start', 'p2 > end']);
    expect(connectAll(klingNode('n'), pictures(3)).wires).toEqual(['p1 > references', 'p2 > references', 'p3 > references']);
  });

  it('does not add references beside a frame that is there already', () => {
    const { wires, reasons } = connectAll(klingNode('n'), pictures(3), { edges: [wire('w', { nodeId: 'media:p1' }, 'n', 'start')], sources: ['p2', 'p3'], keepsExisting: true });
    expect(wires).toEqual(['p1 > start', 'p2 > end']);
    expect(reasons).toEqual([['p3', 'input_conflict']]);
  });

  it('keeps to the named input when it takes several, and fills the others when it takes one', () => {
    expect(connectAll(generateNode('n'), pictures(2), { port: 'references' }).wires).toEqual(['p1 > references', 'p2 > references']);
    expect(connectAll(generateNode('n'), pictures(2), { port: 'source' }).wires).toEqual(['p1 > source', 'p2 > references']);
    expect(connectAll(klingNode('n'), pictures(2), { port: 'end' }).wires).toEqual(['p1 > end', 'p2 > start']);
  });

  it('replaces a wire only for the first one, and not at all when asked to keep them', () => {
    const edges = [wire('w', { nodeId: 'media:p1' }, 'n', 'source')];
    expect(connectAll(google, pictures(3), { edges, sources: ['p2', 'p3'] }).wires).toEqual(['p2 > source']);
    expect(connectAll(google, pictures(2), { edges, sources: ['p2'], keepsExisting: true })).toMatchObject({ wires: ['p1 > source'], reasons: [['p2', 'port_full']] });
  });

  it('skips what is wired already and what does not fit', () => {
    const images = [...pictures(2), item('voice', { mediaType: 'audio', addedAt: 9 })];
    const { wires, reasons } = connectAll(generateNode('n'), images, { edges: [wire('w', { nodeId: 'media:p1' }, 'n', 'source')] });
    expect(wires).toEqual(['p1 > source', 'p2 > references']);
    expect(reasons).toEqual([['p1', 'already_connected'], ['voice', 'type_mismatch']]);
  });

  it('puts the dragged picture where it was dropped, also when it is wired to another input already', () => {
    const { wires, reasons } = connectAll(klingNode('n'), pictures(2), { edges: [wire('w', { nodeId: 'media:p1' }, 'n', 'start')], port: 'end' });
    expect(wires).toEqual(['p1 > start', 'p1 > end']);
    expect(reasons).toEqual([['p2', expect.any(String)]]);
  });

  it('keeps a picture and a video apart when a model takes only one of them', () => {
    const images = [...pictures(1), item('clip', { mediaType: 'video', addedAt: 9 })];
    [GROK_IMAGINE_VIDEO_MODEL_ID, HAPPY_WAN_VIDEO_MODEL_ID].forEach(modelId => {
      const { wires } = connectAll(videoNode('n', { recipe: { provider: 'fal', modelId, modelMode: 'video', prompt: 'Run', options: {} } }), images);
      expect(wires).toHaveLength(1);
    });
  });

  const cases = ([['image', IMAGE_CASES], ['video', VIDEO_CASES]] as const).flatMap(([modelMode, models]) => (
    models.map(({ name, modelId, options }) => [name, { provider: 'fal', modelId, modelMode, prompt: 'Run', options } satisfies NodeRecipe] as const)
  ));
  it.each(cases)('never gives %s inputs that cannot run together', (_name, recipe) => {
    [1, 2, 3, 6, 20].forEach(count => {
      const images = pictures(count);
      const { graph } = connectAll(generateNode('n', { recipe }), images);
      const plan = buildNodeRunInputs(deriveGraphView(images, graph), 'n', images);
      expect(['input_conflict', 'too_many_inputs']).not.toContain(plan.ok === false ? plan.reason.code : undefined);
    });
  });
});
