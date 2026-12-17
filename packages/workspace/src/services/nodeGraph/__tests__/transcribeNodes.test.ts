import { describe, expect, it } from 'vitest';
import type { CanvasImage, CanvasTranscript } from '../../../types';
import { planChain, runsFreeInputsFirst } from '../chainPlan';
import { deriveGraphView } from '../deriveGraph';
import { measureNodes } from '../nodeMetrics';
import { buildNodeRunInputs } from '../recipe';
import { findStaleNodeIds, signPlan } from '../runSignature';
import { createAiTextNode } from '../textDrafts';
import type { GraphNode, NodeGraphState, TranscribeNode } from '../types';
import { generateNode, graphOf, item, toolNode, wire } from './fixtures';

const speech = (text: string): CanvasTranscript => ({ text, segments: [], modelId: 'fal-ai/wizper', createdAt: 1 });
const clip = (transcript?: CanvasTranscript, name = 'clip.mp4'): CanvasImage => ({
  ...item('clip', { mediaType: 'video', metadata: { source: 'imported', ...(transcript ? { transcript } : {}) } }), file: new File(['clip'], name),
});
const WORDS: TranscribeNode = { id: 'words', kind: 'transcribe', language: 'ja' };
const draw = generateNode('draw', { recipe: { ...generateNode('draw').recipe, prompt: '' } });
const write: GraphNode = { ...createAiTextNode('write'), instruction: 'Sum this up' };
const INTO_PROMPT = graphOf({ nodes: [WORDS, draw], edges: [wire('in', { nodeId: 'media:clip' }, 'words', 'media'), wire('out', { nodeId: 'words' }, 'draw', 'prompt')] });
const read = (graph: NodeGraphState, images: CanvasImage[]) => ({ view: deriveGraphView(images, graph), graph, images });
const planOf = (graph: NodeGraphState, images: CanvasImage[], nodeId: string) => buildNodeRunInputs(deriveGraphView(images, graph), nodeId, images);

describe('a Transcribe node', () => {
  it('asks for the item and the language until the item has a transcript', () => {
    expect(planOf(INTO_PROMPT, [clip()], 'words')).toMatchObject({ ok: true, transcription: { itemId: 'clip', language: 'ja' }, inputItemIds: ['clip'] });
    expect(planOf(INTO_PROMPT, [clip(speech('Hello'))], 'words')).toEqual({ ok: false, reason: { code: 'already_transcribed' } });
    expect(planOf(INTO_PROMPT, [clip(speech(''))], 'words')).toEqual({ ok: false, reason: { code: 'already_transcribed' } });
    expect(planOf(graphOf({ nodes: [WORDS] }), [clip()], 'words')).toEqual({ ok: false, reason: { code: 'input_required', port: 'media' }, blockedPort: 'media' });
  });

  it('gives the transcript to a prompt and to Write with AI', () => {
    const images = [clip(speech('A red fox runs'))];
    expect(planOf(INTO_PROMPT, images, 'draw')).toMatchObject({ ok: true, inputs: { prompt: 'A red fox runs' } });
    const intoText = graphOf({ nodes: [WORDS, write], edges: [wire('in', { nodeId: 'media:clip' }, 'words', 'media'), wire('out', { nodeId: 'words' }, 'write', 'text')] });
    expect(planOf(intoText, images, 'write')).toMatchObject({ ok: true, textRequest: { instruction: 'Sum this up', text: 'A red fox runs' } });
    expect(planOf(INTO_PROMPT, [clip()], 'draw')).toMatchObject({ ok: false, reason: { code: 'input_waiting', port: 'prompt' } });
    expect(planOf(INTO_PROMPT, [clip(speech(''))], 'draw')).toMatchObject({ ok: false, reason: { code: 'prompt_required' } });
  });

  it('changes its signature with the language and the file, but not when the clip is turned or moved', () => {
    const signatureOf = (graph: NodeGraphState, image: CanvasImage) => {
      const plan = planOf(graph, [image], 'words');
      if (plan.ok === false) throw new Error(plan.reason.code);
      return signPlan(plan, [image]);
    };
    const signature = signatureOf(INTO_PROMPT, clip());
    expect(signatureOf(INTO_PROMPT, { ...clip(), rotation: 1, x: 900 })).toBe(signature);
    expect(signatureOf(INTO_PROMPT, clip(undefined, 'other.mp4'))).not.toBe(signature);
    expect(signatureOf(graphOf({ ...INTO_PROMPT, nodes: [{ id: 'words', kind: 'transcribe' }, draw] }), clip())).not.toBe(signature);
  });

  it('is a paid step of a chain and never a free step before another node', () => {
    const reading = read(INTO_PROMPT, [clip()]);
    const { steps } = planChain(reading, { kind: 'all' });
    expect(steps.map(({ nodeId, cost, needs }) => [nodeId, cost, needs])).toEqual([['words', 'paid', []], ['draw', 'paid', ['words']]]);
    expect(runsFreeInputsFirst(reading, 'draw')).toBe(false);
    expect(planChain(reading, { kind: 'freeUpstream', nodeId: 'draw' })).toMatchObject({ steps: [], blocked: [{ nodeId: 'draw', reason: { code: 'input_waiting' } }] });
  });

  it('is left out when the clip has a transcript, and comes back when a step before it replaces the clip', () => {
    const graph = graphOf({
      nodes: [toolNode('cut', 'trim', { start: 0, end: 2 }), WORDS, draw],
      edges: [wire('a', { nodeId: 'media:clip' }, 'cut', 'media'), wire('b', { nodeId: 'cut' }, 'words', 'media'), wire('c', { nodeId: 'words' }, 'draw', 'prompt')],
    });
    const stepsFor = (images: CanvasImage[], state = graph) => planChain(read(state, images), { kind: 'upstream', nodeId: 'draw' }).steps.map(({ nodeId }) => nodeId);
    expect(stepsFor([clip()])).toEqual(['cut', 'words', 'draw']);
    const cutItem = { ...item('cut-1', { mediaType: 'video', metadata: { source: 'derived', revision: 'r1', transcript: speech('Short') } }), file: new File(['cut'], 'cut.mp4') };
    const plan = planOf(graph, [clip()], 'cut');
    if (plan.ok === false) throw new Error(plan.reason.code);
    const done = graphOf({ ...graph, runs: { cut: [{ runId: 'r', itemIds: ['cut-1'], signature: signPlan(plan, [clip()]), at: 1, resultRevision: 'r1' }] } });
    expect(stepsFor([clip(), cutItem], done)).toEqual(['draw']);
    const changed = graphOf({ ...done, nodes: [toolNode('cut', 'trim', { start: 0, end: 3 }), WORDS, draw] });
    expect(findStaleNodeIds(read(changed, [clip(), cutItem]))).toEqual(new Set(['cut']));
    expect(stepsFor([clip(), cutItem], changed)).toEqual(['cut', 'words', 'draw']);
  });

  it('marks the node that used the text as out of date when the text is another one', () => {
    const before = [clip(speech('A red fox')), item('made')];
    const plan = planOf(INTO_PROMPT, before, 'draw');
    if (plan.ok === false) throw new Error(plan.reason.code);
    const graph = graphOf({ ...INTO_PROMPT, runs: { draw: [{ runId: 'r', itemIds: ['made'], signature: signPlan(plan, before), at: 1 }] } });
    expect(findStaleNodeIds(read(graph, before))).toEqual(new Set());
    expect(findStaleNodeIds(read(graph, [clip(speech('A blue fox')), item('made')]))).toEqual(new Set(['draw']));
  });

  it('makes room for a long transcript', () => {
    const heightFor = (transcript?: CanvasTranscript) => {
      const images = [clip(transcript)];
      const view = deriveGraphView(images, INTO_PROMPT);
      return measureNodes({ nodes: view.nodes, edges: view.edges, itemsById: new Map(images.map(image => [image.id, image])), openNodeIds: new Set(['words']) }).words.height;
    };
    expect(heightFor(speech('Long line. '.repeat(60)))).toBeGreaterThan(heightFor());
  });
});
