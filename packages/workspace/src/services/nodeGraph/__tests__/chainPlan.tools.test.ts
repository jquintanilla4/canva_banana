import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { findRunBlock, planChain, runsFreeInputsFirst, signChainStep, toPendingItemId, type ChainScope } from '../chainPlan';
import { deriveGraphView } from '../deriveGraph';
import { buildNodeRunInputs, type RunItem } from '../recipe';
import { signPlan } from '../runSignature';
import type { NodeGraphState } from '../types';
import { generateNode, graphOf, item, toolNode, videoNode, wire } from './fixtures';

const photo: CanvasImage = { ...item('photo'), naturalWidth: 1600, naturalHeight: 900 };
const clip = item('clip', { mediaType: 'video' });
const sound = item('sound', { mediaType: 'audio' });
const film = videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } });

const read = (graph: NodeGraphState, images: readonly CanvasImage[] = []) => ({ graph, images, view: deriveGraphView(images, graph) });
const idsOf = ({ steps }: ReturnType<typeof planChain>) => steps.map(({ nodeId }) => nodeId);
const free = (nodeId: string): ChainScope => ({ kind: 'freeUpstream', nodeId });

const MIXED = graphOf({
  nodes: [generateNode('draw'), toolNode('crop', 'crop', { rect: { x: 0, y: 0, width: 0.5, height: 1 } }), toolNode('resize', 'resize', { percent: 50 }), film],
  edges: [wire('w1', { nodeId: 'draw' }, 'crop', 'source'), wire('w2', { nodeId: 'crop' }, 'resize', 'source'), wire('w3', { nodeId: 'resize' }, 'film', 'start')],
});
const FREE_FIRST: NodeGraphState = { ...MIXED, edges: [wire('w1', { nodeId: 'media:photo' }, 'crop', 'source'), ...MIXED.edges.slice(1)] };

const readPending = (graph: NodeGraphState, images: readonly CanvasImage[]): Map<string, RunItem> => {
  const seen = new Map<string, RunItem>();
  planChain(read(graph, images), { kind: 'all' }, pending => {
    pending.images.forEach(image => seen.set(image.id, image));
    return undefined;
  });
  return seen;
};

const finish = (graph: NodeGraphState, images: readonly CanvasImage[], nodeId: string, size: { naturalWidth: number; naturalHeight: number }) => {
  const reading = read(graph, images);
  const plan = buildNodeRunInputs(reading.view, nodeId, images);
  if (plan.ok === false) throw new Error(plan.reason.code);
  return {
    graph: { ...graph, runs: { ...graph.runs, [nodeId]: [{ runId: `run-${nodeId}`, itemIds: [`${nodeId}-1`], signature: signPlan(plan, images), at: 1 }] } },
    images: [...images, { ...item(`${nodeId}-1`), ...size }],
  };
};

describe('free steps in a chain', () => {
  it('marks what each step costs', () => {
    expect(planChain(read(MIXED), { kind: 'all' }).steps.map(({ nodeId, cost }) => [nodeId, cost])).toEqual([['draw', 'paid'], ['crop', 'free'], ['resize', 'free'], ['film', 'paid']]);
  });

  it('runs the free steps before a node, and never a paid one behind them', () => {
    expect(idsOf(planChain(read(FREE_FIRST, [photo]), free('film')))).toEqual(['crop', 'resize', 'film']);
    expect(runsFreeInputsFirst(read(FREE_FIRST, [photo]), 'film')).toBe(true);
    expect(idsOf(planChain(read(MIXED), free('film')))).toEqual([]);
    expect(runsFreeInputsFirst(read(MIXED), 'film')).toBe(false);
    const drawn = finish(MIXED, [], 'draw', { naturalWidth: 800, naturalHeight: 800 });
    const changed = { ...drawn.graph, nodes: [generateNode('draw', { recipe: { ...generateNode('draw').recipe, prompt: 'Other' } }), ...MIXED.nodes.slice(1)] };
    expect(idsOf(planChain(read(changed, drawn.images), free('film')))).toEqual(['crop', 'resize', 'film']);
    expect(idsOf(planChain(read(changed, drawn.images), { kind: 'upstream', nodeId: 'film' }))).toEqual(['draw', 'crop', 'resize', 'film']);
  });

  it('runs a node alone when the free steps before it are up to date', () => {
    const cropped = finish(FREE_FIRST, [photo], 'crop', { naturalWidth: 800, naturalHeight: 900 });
    const resized = finish(cropped.graph, cropped.images, 'resize', { naturalWidth: 400, naturalHeight: 450 });
    expect(idsOf(planChain(read(resized.graph, resized.images), free('film')))).toEqual(['film']);
    expect(runsFreeInputsFirst(read(resized.graph, resized.images), 'film')).toBe(false);
  });

  it('lets a node run whose only missing inputs are free steps', () => {
    const blockOf = (graph: NodeGraphState, images: readonly CanvasImage[]) => {
      const reading = read(graph, images);
      return findRunBlock(buildNodeRunInputs(reading.view, 'film', images), reading, 'film')?.code;
    };
    expect(blockOf(FREE_FIRST, [photo])).toBeUndefined();
    expect(blockOf(MIXED, [])).toBe('input_waiting');
    expect(blockOf({ ...FREE_FIRST, edges: FREE_FIRST.edges.slice(1) }, [photo])).toBe('input_waiting');
  });

  it('gives a pending image the size its tool will make', () => {
    const pending = readPending(FREE_FIRST, [photo]);
    expect(pending.get(toPendingItemId('crop'))).toMatchObject({ mediaType: 'image', naturalWidth: 800, naturalHeight: 900 });
    expect(pending.get(toPendingItemId('resize'))).toMatchObject({ naturalWidth: 400, naturalHeight: 450 });
    expect(readPending(MIXED, []).get(toPendingItemId('draw'))).toMatchObject({ naturalWidth: 1024, naturalHeight: 1024 });
    expect(readPending(MIXED, []).get(toPendingItemId('resize'))).toMatchObject({ naturalWidth: 256, naturalHeight: 512 });
  });

  it('gives a pending trim the type of its input', () => {
    const graphFor = (inputId: string) => graphOf({
      nodes: [toolNode('trim', 'trim', { end: 2 }), toolNode('again', 'trim', { end: 1 })],
      edges: [wire('w1', { nodeId: `media:${inputId}` }, 'trim', 'media'), wire('w2', { nodeId: 'trim' }, 'again', 'media')],
    });
    expect(readPending(graphFor('clip'), [clip]).get(toPendingItemId('trim'))?.mediaType).toBe('video');
    expect(readPending(graphFor('sound'), [sound]).get(toPendingItemId('trim'))?.mediaType).toBe('audio');
  });

  it('signs a step the same in any order of the chain', () => {
    const ids = ['crop', 'resize', 'film'];
    const reading = read(FREE_FIRST, [photo]);
    const planned = planChain(reading, { kind: 'all' }).steps.filter(({ nodeId }) => ids.includes(nodeId)).map(({ signature }) => signature);
    expect(ids.map(id => signChainStep(reading, id, new Set(ids)))).toEqual(planned);
    expect(ids.map(id => signChainStep(reading, id, new Set([...ids].reverse())))).toEqual(planned);
  });

  it('changes the signature of a step when a free step changes', () => {
    const ids = new Set(['crop', 'resize', 'film']);
    const changed = { ...FREE_FIRST, nodes: [toolNode('crop', 'crop', { rect: { x: 0, y: 0, width: 0.25, height: 1 } }), ...FREE_FIRST.nodes.slice(2)] };
    expect(signChainStep(read(changed, [photo]), 'crop', ids)).not.toBe(signChainStep(read(FREE_FIRST, [photo]), 'crop', ids));
  });

  it('runs a stale trim before the Transcribe node wired to its result, though that result already has text', () => {
    const trimmed: CanvasImage = item('trimmed', { mediaType: 'video', metadata: { source: 'derived', transcript: { text: 'Old words', segments: [], modelId: 'm', createdAt: 1 } } });
    const graph = graphOf({
      nodes: [toolNode('trim', 'trim', { end: 2 }), { id: 'say', kind: 'transcribe' }],
      edges: [wire('w1', { nodeId: 'media:clip' }, 'trim', 'media'), wire('w2', { nodeId: 'trim', itemId: 'trimmed' }, 'say', 'media')],
      runs: { trim: [{ runId: 'r', itemIds: ['trimmed'], signature: 'older settings', at: 1 }] },
    });
    const plan = planChain(read(graph, [clip, trimmed]), { kind: 'all' });
    expect(plan.steps.map(({ nodeId, cost, needs }) => [nodeId, cost, needs])).toEqual([['trim', 'free', []], ['say', 'paid', ['trim']]]);
  });
});
