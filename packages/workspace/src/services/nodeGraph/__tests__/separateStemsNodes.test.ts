import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { normalizeSnapshotImageMetadata } from '../../snapshotService';
import {
  createDefaultStemSettings,
  SAM_AUDIO_SEPARATE_MODEL_ID,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
} from '../../stemSeparationConfig';
import { planChain, runsFreeInputsFirst } from '../chainPlan';
import { canConnect, getOutputType } from '../connections';
import { deriveGraphView } from '../deriveGraph';
import { normalizeNodeGraph } from '../guards';
import { measureNodes } from '../nodeMetrics';
import { buildNodeRunInputs } from '../recipe';
import { findStaleNodeIds, signPlan } from '../runSignature';
import { createTemplate, parseTemplate } from '../templates';
import type { NodeGraphState, SeparateStemsNode } from '../types';
import { graphOf, item, wire } from './fixtures';

const audioClip = (id = 'song', duration = 30, name = 'song.mp3'): CanvasImage => ({
  ...item(id, { mediaType: 'audio', metadata: { source: 'imported' } }),
  audioDuration: duration,
  file: new File(['audio'], name, { type: 'audio/mpeg' }),
});

const stemsNode = (overrides: Partial<SeparateStemsNode['settings']> = {}, id = 'split'): SeparateStemsNode => ({
  id,
  kind: 'separateStems',
  settings: { ...createDefaultStemSettings(), ...overrides },
});

const read = (graph: NodeGraphState, images: CanvasImage[]) => ({ view: deriveGraphView(images, graph), graph, images });

describe('SeparateStemsNode in the node graph', () => {
  it('survives normalizeNodeGraph with multi-stem runs and recovers damaged settings', () => {
    const raw = {
      version: 1,
      nodes: [
        { id: 'split', kind: 'separateStems', settings: { modelId: SAM_AUDIO_SEPARATE_MODEL_ID, prompt: 'vocals', outputFormat: 'wav', rerankingCandidates: 4, predictSpans: true }, pickedItemId: 's2' },
        { id: 'bad', kind: 'separateStems', settings: { modelId: 'unknown', outputFormat: 'ogg', rerankingCandidates: -5 } },
      ],
      edges: [wire('w1', { nodeId: 'media:song' }, 'split', 'media')],
      positions: { split: { x: 100, y: 50 } },
      runs: { split: [{ runId: 'r1', itemIds: ['s1', 's2'], signature: 'sig', at: 10 }] },
    };
    const normalized = normalizeNodeGraph(raw);
    expect(normalized.nodes).toEqual([
      {
        id: 'split',
        kind: 'separateStems',
        pickedItemId: 's2',
        settings: {
          modelId: SAM_AUDIO_SEPARATE_MODEL_ID,
          prompt: 'vocals',
          outputFormat: 'wav',
          sampleRate: 'auto',
          acceleration: 'balanced',
          rerankingCandidates: 4,
          predictSpans: true,
        },
      },
      { id: 'bad', kind: 'separateStems', settings: createDefaultStemSettings() },
    ]);
    expect(normalized.runs.split).toEqual([{ runId: 'r1', itemIds: ['s1', 's2'], signature: 'sig', at: 10 }]);
  });

  it('accepts audio, video, and text prompt wires and outputs audio to downstream nodes', () => {
    const graph = graphOf({
      nodes: [
        stemsNode(),
        { id: 'note', kind: 'text', text: 'Isolate vocals and drums' },
        { id: 'words', kind: 'transcribe' },
      ],
    });
    const images = [audioClip(), { ...item('vid', { mediaType: 'video' }), file: new File(['v'], 'v.mp4') }];
    const view = deriveGraphView(images, graph);
    const splitView = view.nodes.find(node => node.id === 'split');
    expect(splitView && getOutputType(splitView)).toBe('audio');
    expect(canConnect(view, { nodeId: 'media:song' }, { nodeId: 'split', port: 'media' })).toMatchObject({ ok: true });
    expect(canConnect(view, { nodeId: 'media:vid' }, { nodeId: 'split', port: 'media' })).toMatchObject({ ok: true });
    expect(canConnect(view, { nodeId: 'note' }, { nodeId: 'split', port: 'prompt' })).toMatchObject({ ok: true });
    expect(canConnect(view, { nodeId: 'split' }, { nodeId: 'words', port: 'media' })).toMatchObject({ ok: true });
  });

  it('builds plans, enforces SAM Audio prompt and Seed Audio duration bounds, and tracks staleness', () => {
    const graph = graphOf({
      nodes: [stemsNode({ prompt: 'Extract guitar' }), { id: 'p', kind: 'text', text: 'From chorus' }],
      edges: [wire('m', { nodeId: 'media:song' }, 'split', 'media'), wire('t', { nodeId: 'p' }, 'split', 'prompt')],
    });
    const song = audioClip('song', 30);
    const plan = buildNodeRunInputs(deriveGraphView([song], graph), 'split', [song]);
    expect(plan).toMatchObject({
      ok: true,
      stemSeparation: { sourceId: 'song', prompt: 'From chorus\n\nExtract guitar' },
      inputItemIds: ['song'],
    });
    if (!plan.ok) throw new Error('expected ready plan');

    const stemItem = audioClip('stem-1', 30, 'song-vocals.mp3');
    const withRun = graphOf({ ...graph, runs: { split: [{ runId: 'r1', itemIds: ['stem-1'], signature: signPlan(plan, [song]), at: 1 }] } });
    expect(findStaleNodeIds(read(withRun, [song, stemItem]))).toEqual(new Set());
    expect(findStaleNodeIds(read(withRun, [{ ...song, rotation: 1.5, x: 500 }, stemItem]))).toEqual(new Set());
    const editedSettings = graphOf({ ...withRun, nodes: [stemsNode({ prompt: 'Extract drums' }), { id: 'p', kind: 'text', text: 'From chorus' }] });
    expect(findStaleNodeIds(read(editedSettings, [song, stemItem]))).toEqual(new Set(['split']));

    const samWithoutPrompt = graphOf({
      nodes: [stemsNode({ modelId: SAM_AUDIO_SEPARATE_MODEL_ID, prompt: '' })],
      edges: [wire('m', { nodeId: 'media:song' }, 'split', 'media')],
    });
    expect(buildNodeRunInputs(deriveGraphView([song], samWithoutPrompt), 'split', [song])).toEqual({
      ok: false,
      reason: { code: 'prompt_required' },
    });

    const tooShort = audioClip('song', 1);
    const seedGraph = graphOf({ nodes: [stemsNode({ modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID })], edges: [wire('m', { nodeId: 'media:song' }, 'split', 'media')] });
    expect(buildNodeRunInputs(deriveGraphView([tooShort], seedGraph), 'split', [tooShort])).toEqual({
      ok: false,
      reason: { code: 'stem_duration_range', min: 2, max: 360 },
    });
  });

  it('is a paid chain step, round-trips in templates, measures cleanly, and preserves audioStem metadata', () => {
    const graph = graphOf({
      nodes: [stemsNode(), { id: 'words', kind: 'transcribe' }],
      edges: [wire('m', { nodeId: 'media:song' }, 'split', 'media'), wire('o', { nodeId: 'split' }, 'words', 'media')],
    });
    const song = audioClip();
    const reading = read(graph, [song]);
    const chain = planChain(reading, { kind: 'all' });
    expect(chain.steps.map(step => [step.nodeId, step.cost, step.needs])).toEqual([['split', 'paid', []], ['words', 'paid', ['split']]]);
    expect(runsFreeInputsFirst(reading, 'words')).toBe(false);

    const sizes = measureNodes({
      nodes: reading.view.nodes,
      edges: reading.view.edges,
      itemsById: new Map([[song.id, song]]),
      openNodeIds: new Set(['split']),
    });
    expect(sizes.split.width).toBe(336);
    expect(sizes.split.height).toBeGreaterThan(200);

    const template = createTemplate(reading.view, ['split'], { id: 't1', name: 'Split stems', createdAt: 1 });
    expect(template.ok).toBe(true);
    if (template.ok) {
      const parsed = parseTemplate(template.template);
      expect(parsed.ok).toBe(true);
    }

    const restored = normalizeSnapshotImageMetadata({
      source: 'derived',
      modelLabel: 'Seed Audio 1.5',
      audioStem: { label: 'Vocals', type: 'vocals', description: 'Lead voice' },
      revision: 'rev-1',
    });
    expect(restored?.audioStem).toEqual({ label: 'Vocals', type: 'vocals', description: 'Lead voice' });
  });
});
