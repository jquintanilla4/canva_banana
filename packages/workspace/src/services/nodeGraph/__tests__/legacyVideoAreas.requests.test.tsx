import { act, renderHook } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../../hooks/useFalSettings';
import { useGeneration } from '../../../hooks/useGeneration';
import { useSelectionState } from '../../../hooks/useSelectionState';
import { Tool, type CanvasImage, type CanvasMediaType, type GenerationInputs } from '../../../types';
import { getJimengCanvasVideoModel } from '../../jimengCanvasVideoModels';
import { deriveGraphView } from '../deriveGraph';
import { normalizeNodeGraph } from '../guards';
import { migrateVideoAreas } from '../legacyVideoAreas';
import { buildNodeRunInputs, resolveNodeInputs } from '../recipe';
import type { NodeRunInputIds } from '../runRules';
import { EMPTY_NODE_GRAPH } from '../types';

const { outbound, stop, upload } = vi.hoisted(() => {
  const calls: { service: string; args: unknown[] }[] = [];
  return {
    outbound: calls,
    stop: (service: string) => (...args: unknown[]) => {
      calls.push({ service, args });
      return Promise.reject(new Error('Stopped before the network'));
    },
    upload: (...args: unknown[]) => {
      calls.push({ service: 'upload', args });
      return Promise.resolve('https://example.com/uploaded.mp4');
    },
  };
});

vi.mock('../../falService', async importOriginal => ({
  ...await importOriginal<typeof import('../../falService')>(), generateImageToVideo: stop('fal video'), uploadVideoToFal: upload,
}));
vi.mock('../../volcengineService', async importOriginal => ({
  ...await importOriginal<typeof import('../../volcengineService')>(), generateSeedanceVideo: stop('volcengine video'),
}));
vi.mock('../../jimengCanvasGeneration', async importOriginal => ({
  ...await importOriginal<typeof import('../../jimengCanvasGeneration')>(), runJimengCanvasGeneration: stop('jimeng'),
}));
vi.mock('../../qianwenHappyWan', async importOriginal => ({
  ...await importOriginal<typeof import('../../qianwenHappyWan')>(), generateQianwenHappyWan: stop('qianwen'),
}));
vi.mock('../../moonshotIntentService', async importOriginal => ({
  ...await importOriginal<typeof import('../../moonshotIntentService')>(), extractHeygenClipIntent: async () => ({ startTime: 1, endTime: 4 }),
}));

type SavedArea = { label: string; orderedMediaIds: string[] };
type SavedCase = {
  name: string;
  area?: SavedArea;
  bar?: { prompt?: string; negativePrompt?: string };
  missing?: string[];
  expected: { ids: Partial<NodeRunInputIds> | null; unused: string[]; requests: unknown[] };
};
type Fixture = { footer: unknown; cases: SavedCase[] };

const FIXTURE_PATH = process.env.LEGACY_AREA_CASES ?? resolve(import.meta.dirname, 'legacyVideoAreas.fixture.json');
const { footer, cases } = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;

const MEDIA: Record<string, { mediaType: CanvasMediaType; extension: string; type: string }> = {
  i: { mediaType: 'image', extension: 'png', type: 'image/png' },
  v: { mediaType: 'video', extension: 'mp4', type: 'video/mp4' },
  a: { mediaType: 'audio', extension: 'mp3', type: 'audio/mpeg' },
};

const mediaItem = (id: string): CanvasImage => {
  const { mediaType, extension, type } = MEDIA[id[0]];
  const element = document.createElement(mediaType === 'video' ? 'video' : 'img') as HTMLImageElement | HTMLVideoElement;
  element.id = id;
  if (mediaType === 'video') Object.defineProperty(element, 'duration', { value: 6 });
  return {
    id, element, mediaType, x: 10, y: 20, width: 320, height: 180, rotation: 0, naturalWidth: 1280, naturalHeight: 720,
    file: new File(['bytes'], `${id}.${extension}`, { type }),
    ...(mediaType === 'audio' ? { audioDuration: 5 } : {}),
    ...(mediaType === 'video' ? { videoDuration: 6 } : {}),
  };
};

const describeArgument = (key: string, value: unknown): unknown => {
  if (typeof value === 'function') return 'function';
  if (value instanceof Element) return `element ${value.id}`;
  if (value instanceof File) return `file ${value.name} ${value.size}`;
  if (value instanceof AbortSignal) return 'signal';
  return ['jobId', 'requestId', 'createdAt', 'updatedAt', 'phaseStartedAt'].includes(key) ? undefined : value;
};
const toPlain = (value: unknown): unknown => JSON.parse(JSON.stringify(value, describeArgument));

const modes = ['t2v', 'm2v', 'first_last_frame'].map(name => ({ name, flags: [] }));
const JIMENG_CATALOG: Parameters<typeof getJimengCanvasVideoModel>[1] = [
  ['seedance_2.0', 'seedance2.0'], ['seedance_2.0_fast', 'seedance2.0fast'], ['seedance_2.5', 'seedance2.5'],
].map(([model, alias]) => ({ model, aliases: [alias], type: 'video', displayName: model, modes }));

const sendInputs = async (inputs: GenerationInputs, images: CanvasImage[]): Promise<unknown[]> => {
  const { result, unmount } = renderHook(() => {
    const fal = useFalSettings({ apiProvider: 'fal' });
    const selection = useSelectionState({ images, apiProvider: 'fal', fal, onError: () => {}, onReferenceLimit: () => {} });
    return useGeneration({
      appMode: 'ANNOTATE', tool: Tool.ANNOTATE, prompt: 'LIVE PROMPT', promptPrefix: 'LIVE CAMERA ', apiProvider: 'fal', tokenHubSeedanceEnabled: true, fal, selection, images, paths: [],
      videoNegativePrompt: 'LIVE NEGATIVE', setError: () => {}, setIsLoading: () => {}, setFalJobs: () => {}, setState: () => {}, setToastMessage: () => {}, setTool: () => {},
      resolveJimengCanvasVideoModel: version => getJimengCanvasVideoModel(version, JIMENG_CATALOG),
      requestJimengCanvasApproval: async () => 'approve',
    });
  });
  outbound.length = 0;
  await act(() => result.current.handleGenerate(inputs));
  unmount();
  return outbound.map(toPlain);
};

const openCase = ({ area, bar, missing = [] }: SavedCase) => {
  const memberIds = [...new Set(area?.orderedMediaIds ?? [])].filter(id => typeof id === 'string' && !missing.includes(id));
  const images = memberIds.map(mediaItem);
  const { graph } = migrateVideoAreas(EMPTY_NODE_GRAPH, images, { areas: area ? [area] : [], bars: bar ? [bar] : [], footer });
  const restored = normalizeNodeGraph(JSON.parse(JSON.stringify(graph)));
  const view = deriveGraphView(images, restored);
  return { memberIds, images, graph, restored, view, plan: buildNodeRunInputs(view, graph.nodes[0].id, images) };
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const NO_IDS = { referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [] };

const isSavedWithoutSettings = ({ name }: SavedCase) => /Seedance 2\.5 fal (bare|draft)/.test(name);

describe('requests from migrated video prompt areas', () => {
  it.each(cases)('$name', async saved => {
    const { memberIds, images, graph, restored, view, plan } = openCase(saved);
    expect(restored).toEqual(graph);
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0]).toMatchObject({ recipe: { prompt: saved.bar?.prompt ?? '', options: { negativePrompt: saved.bar?.negativePrompt ?? '' } } });
    const wires = view.edges.filter(({ to }) => to.nodeId === graph.nodes[0].id);
    expect(wires.map(({ from }) => from.itemId).sort()).toEqual([...memberIds].sort());
    expect(wires.filter(({ active }) => !active).map(({ from }) => from.itemId)).toEqual(expect.arrayContaining(saved.expected.unused.filter(id => memberIds.includes(id))));
    if (saved.expected.ids) expect(resolveNodeInputs(view, graph.nodes[0].id, images).ids).toEqual({ ...NO_IDS, ...saved.expected.ids });
    if (isSavedWithoutSettings(saved)) return;
    expect(plan.ok ? await sendInputs(plan.inputs, images) : []).toEqual(saved.expected.requests);
  });
});
