import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyBlindTestMode } from '../../../services/blindTestService';
import { createDefaultStemSettings, SAM_AUDIO_SEPARATE_MODEL_ID, SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID } from '../../../services/stemSeparationConfig';
import { graphOf, item, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { SeparateStemsNode } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage } from '../../../types';

const audioMocks = vi.hoisted(() => ({
  loadCanvasAudio: vi.fn(async (file: File): Promise<CanvasImage> => ({
    ...item(crypto.randomUUID(), { mediaType: 'audio', metadata: { source: 'imported' } }),
    width: 400,
    height: 80,
    naturalWidth: 400,
    naturalHeight: 80,
    audioDuration: 18,
    file,
  })),
}));

vi.mock('../../../services/canvasMediaItems', async () => ({
  ...await vi.importActual<typeof import('../../../services/canvasMediaItems')>('../../../services/canvasMediaItems'),
  loadCanvasAudio: audioMocks.loadCanvasAudio,
}));

const song = (): CanvasImage => ({
  ...item('song', { mediaType: 'audio', addedAt: 1, metadata: { source: 'imported' } }),
  audioDuration: 30,
  file: new File(['song'], 'song.mp3', { type: 'audio/mpeg' }),
});

const SPLIT_NODE: SeparateStemsNode = { id: 'split', kind: 'separateStems', settings: createDefaultStemSettings() };
const GRAPH = graphOf({
  nodes: [SPLIT_NODE],
  edges: [wire('in', { nodeId: 'media:song' }, 'split', 'media')],
  positions: { 'media:song': { x: 0, y: 0 }, split: { x: 400, y: 0 } },
});

const open = (options: Parameters<typeof openNodeWorkspace>[0] = {}) => {
  const workspace = openNodeWorkspace({ nodeGraph: GRAPH, images: [song()], ...options });
  act(() => workspace.current().changeMode('nodes'));
  const nodeOf = (id: string) => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!element) throw new Error(`No node ${id}`);
    return within(element);
  };
  return { ...workspace, nodeOf };
};

describe('SeparateStemsNode', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 4000, height: 3000 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:x'); static revokeObjectURL = vi.fn(); });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('switches between Seed Audio 1.5 and SAM Audio, edits settings in one undo step, and runs to place labeled stems', async () => {
    const { nodeOf, handlers, graph, history } = open();
    handlers.separateStems.mockResolvedValue({
      modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
      modelLabel: 'Seed Audio 1.5',
      requestId: 'req-1',
      stems: [
        { file: new File(['v'], 'song-vocals.mp3', { type: 'audio/mpeg' }), label: 'Vocals', type: 'vocals', description: 'Lead voice', url: 'https://v3b.fal.media/v.mp3' },
        { file: new File(['b'], 'song-bgm.mp3', { type: 'audio/mpeg' }), label: 'BGM', type: 'bgm', description: 'Guitar', url: 'https://v3b.fal.media/b.mp3' },
      ],
    });

    const node = nodeOf('split');
    expect(node.getByText(/\$0\.05\/min per stem/)).toBeTruthy();

    fireEvent.click(node.getByRole('combobox', { name: 'Model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'SAM Audio' }));
    expect(graph().nodes[0]).toMatchObject({ kind: 'separateStems', settings: { modelId: SAM_AUDIO_SEPARATE_MODEL_ID } });
    expect(node.getByRole<HTMLButtonElement>('button', { name: 'Separate' }).disabled).toBe(true);

    act(() => history().undo());
    expect(graph().nodes[0]).toMatchObject({ kind: 'separateStems', settings: { modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID } });

    fireEvent.click(node.getByRole('button', { name: 'Separate' }));
    await waitFor(() => expect(handlers.separateStems).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(history().getCanvasDocument().images).toHaveLength(3));

    const placedStems = history().getCanvasDocument().images.filter(image => image.id !== 'song');
    expect(placedStems.map(image => image.metadata?.audioStem?.label)).toEqual(['Vocals', 'BGM']);
    expect(node.getByRole('button', { name: /Vocals/ })).toBeTruthy();
    expect(node.getByRole('button', { name: /BGM/ })).toBeTruthy();
  });

  it('hides real stem model names during a blind test', () => {
    const mapping = new Map([
      [SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, 'Swift Falcon'],
      [SAM_AUDIO_SEPARATE_MODEL_ID, 'Quiet Otter'],
    ]);
    const { nodeOf } = open({
      blindTestMapping: mapping,
      mapModelOptions: options => applyBlindTestMode(options, mapping, true),
    });
    const text = nodeOf('split').getByRole('combobox', { name: 'Model' }).textContent ?? '';
    expect(text).toContain('Swift Falcon');
    expect(text).not.toMatch(/Seed Audio|SAM Audio/i);
  });

  it('renders the wired prompt source name and enables SAM Audio Separate while typing before blur', async () => {
    const wiredGraph = graphOf({
      nodes: [
        { id: 'note', kind: 'text', text: 'isolate snare' },
        { id: 'split', kind: 'separateStems', settings: createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID) },
      ],
      edges: [
        wire('in', { nodeId: 'media:song' }, 'split', 'media'),
        wire('txt', { nodeId: 'note' }, 'split', 'prompt'),
      ],
      positions: { 'media:song': { x: 0, y: 0 }, note: { x: 0, y: 200 }, split: { x: 400, y: 0 } },
    });
    const wiredWorkspace = open({ nodeGraph: wiredGraph });
    expect(wiredWorkspace.nodeOf('split').getByText('From Text')).toBeTruthy();
    expect(wiredWorkspace.nodeOf('split').queryByText(/\{name\}/)).toBeNull();
    cleanup();

    const samGraph = graphOf({
      nodes: [{ id: 'split', kind: 'separateStems', settings: createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID) }],
      edges: [wire('in', { nodeId: 'media:song' }, 'split', 'media')],
      positions: { 'media:song': { x: 0, y: 0 }, split: { x: 400, y: 0 } },
    });
    const { nodeOf } = open({ nodeGraph: samGraph });
    const node = nodeOf('split');
    const button = () => node.getByRole<HTMLButtonElement>('button', { name: 'Separate' });
    const textarea = node.getByLabelText('Separation instructions');

    expect(button().disabled).toBe(true);
    fireEvent.change(textarea, { target: { value: 'vocals' } });
    expect(button().disabled).toBe(false);
    fireEvent.change(textarea, { target: { value: '' } });
    expect(button().disabled).toBe(true);
  });
});
