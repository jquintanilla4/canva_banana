import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { describeRunFailure } from '../nodeMessages';
import { planChain } from '../chainPlan';
import { getRunLane } from '../chainSchedule';
import { buildNodeRunInputs } from '../recipe';
import { findStaleNodeIds, signPlan } from '../runSignature';
import type { GraphNode, MediaToolSettings, NodeGraphState } from '../types';
import { generateNode, graphOf, item, toolNode, wire } from './fixtures';

const photo = { ...item('photo'), file: new File(['photo'], 'photo.png', { type: 'image/png' }) };
const result = item('cropped', { metadata: { source: 'derived', revision: 'first' } });
const clipOf = (duration: number): CanvasImage => ({ ...item('clip', { mediaType: 'video' }), videoDuration: duration });

const planOf = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId: string) => buildNodeRunInputs(deriveGraphView(images, graph), nodeId, images);
const sign = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId: string): string => {
  const plan = planOf(graph, images, nodeId);
  if (plan.ok === false) throw new Error(plan.reason.code);
  return signPlan(plan, images);
};
const staleIds = (graph: NodeGraphState, images: readonly CanvasImage[]) => [...findStaleNodeIds({ view: deriveGraphView(images, graph), graph, images })].sort();

const chain = graphOf({
  nodes: [toolNode('crop', 'crop'), toolNode('small', 'resize')],
  edges: [wire('a', { nodeId: 'media:photo' }, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'small', 'source')],
});
const images = [photo, result, item('tiny', { metadata: { source: 'derived', revision: 'tiny' } })];
const placed: NodeGraphState = { ...chain, runs: { crop: [{ runId: 'r1', itemIds: ['cropped'], signature: '', at: 1 }], small: [{ runId: 'r2', itemIds: ['tiny'], signature: '', at: 2 }] } };
const ran: NodeGraphState = {
  ...placed,
  runs: { crop: [{ ...placed.runs.crop[0], signature: sign(placed, images, 'crop') }], small: [{ ...placed.runs.small[0], signature: sign(placed, images, 'small') }] },
};
const change = (id: string, update: Partial<CanvasImage>) => images.map(image => (image.id === id ? { ...image, ...update } : image));
const withSettings = (graph: NodeGraphState, id: string, settings: MediaToolSettings): NodeGraphState => ({
  ...graph, nodes: graph.nodes.map((node): GraphNode => (node.id === id && node.kind === 'mediaTool' ? { ...node, settings } : node)),
});

describe('when a tool node is out of date', () => {
  it('is up to date after its run, and after its input is moved, turned or resized on the canvas', () => {
    expect(staleIds(ran, images)).toEqual([]);
    expect(staleIds(ran, change('photo', { x: 900, rotation: 1.2, width: 33, height: 44 }))).toEqual([]);
  });

  it('is out of date after its input is edited in place', () => {
    expect(staleIds(ran, change('photo', { metadata: { source: 'imported', revision: 'cropped-by-hand' } }))).toEqual(['crop']);
  });

  it('is out of date after a setting changes, and again up to date when it is put back', () => {
    const turned = withSettings(ran, 'crop', { tool: 'crop', rect: { x: 0, y: 0, width: 0.5, height: 1 }, aspect: 'free' });
    expect(staleIds(turned, images)).toEqual(['crop']);
    const before = ran.nodes[0];
    expect(staleIds(withSettings(turned, 'crop', before.kind === 'mediaTool' ? before.settings : { tool: 'extractAudio' }), images)).toEqual([]);
  });

  it('puts the node after it out of date when its result is replaced under the same id', () => {
    expect(staleIds(ran, change('cropped', { metadata: { source: 'derived', revision: 'second' } }))).toEqual(['small']);
  });

  it('still notices a turned input for a node that sends the image as it is drawn', () => {
    const graph = graphOf({ nodes: [generateNode('still')], edges: [wire('a', { nodeId: 'media:photo' }, 'still', 'source')] });
    expect(sign(graph, change('photo', { rotation: 1 }), 'still')).not.toBe(sign(graph, images, 'still'));
    expect(sign(chain, change('photo', { rotation: 1 }), 'crop')).toBe(sign(chain, images, 'crop'));
  });
});

describe('what a tool node needs to run', () => {
  const t = (key: string, values?: Record<string, unknown>) => `${key}${values ? JSON.stringify(values) : ''}`;
  const failureOf = (node: GraphNode, from: CanvasImage | undefined, port: Parameters<typeof wire>[3]) => {
    const items = from ? [from] : [];
    const plan = planOf(graphOf({ nodes: [node], edges: from ? [wire('a', { nodeId: `media:${from.id}` }, node.id, port)] : [] }), items, node.id);
    return plan.ok !== false ? undefined : { ...plan.reason, shown: describeRunFailure(plan.reason, t as Parameters<typeof describeRunFailure>[1]) };
  };

  it('asks for its input', () => {
    expect(failureOf(toolNode('crop', 'crop'), undefined, 'source')).toMatchObject({ code: 'input_required', port: 'source' });
    expect(failureOf(toolNode('trim', 'trim'), undefined, 'media')).toMatchObject({ code: 'input_required', port: 'media' });
    expect(planOf(chain, [photo], 'small')).toMatchObject({ ok: false, reason: { code: 'input_waiting', port: 'source' } });
  });

  it('refuses a result that is too large, with the limit', () => {
    const large = toolNode('resize', 'resize', { percent: 400 });
    expect(failureOf(large, { ...photo, naturalWidth: 2048, naturalHeight: 10 }, 'source')).toBeUndefined();
    expect(failureOf(large, { ...photo, naturalWidth: 2049, naturalHeight: 10 }, 'source')).toMatchObject({ code: 'tool_size', limit: 8192, shown: 'nodes.blocked.tool_size{"limit":8192}' });
  });

  it('refuses a start after the end of the clip, and leaves an unknown length to the run', () => {
    const trim = toolNode('trim', 'trim', { start: 4 });
    expect(failureOf(trim, clipOf(3), 'media')).toMatchObject({ code: 'tool_range', shown: 'nodes.blocked.tool_range' });
    expect(failureOf(trim, clipOf(5), 'media')).toBeUndefined();
    expect(failureOf(trim, item('clip', { mediaType: 'video' }), 'media')).toBeUndefined();
  });

  it('plans one local run with its settings and input', () => {
    const plan = planOf(chain, images, 'crop');
    expect(plan).toMatchObject({ ok: true, inputItemIds: ['photo'], toolRun: { sourceId: 'photo', settings: { tool: 'crop' } } });
    expect(plan.ok && getRunLane(plan)).toBe('local');
  });

  it('joins a chain, where the second step waits for the first', () => {
    const { steps, blocked } = planChain({ view: deriveGraphView([photo], chain), graph: chain, images: [photo] }, { kind: 'all' });
    expect(steps.map(({ nodeId, needs }) => [nodeId, needs])).toEqual([['crop', []], ['small', ['crop']]]);
    expect(blocked).toEqual([]);
  });
});
