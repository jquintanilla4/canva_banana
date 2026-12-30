import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeRunOutcome } from '../../../hooks/useNodeRunner';
import { REPEAT_CLICK_WINDOW_MS } from '../../../hooks/useRepeatClickGuard';
import { listUnfinishedRuns } from '../../../services/nodeGraph/runJournal';
import { generateNode, graphOf, item, toolNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { GraphNode, NodeGraphState } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage, CanvasTranscript } from '../../../types';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../../services/mediaToolOperations')>('../../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));

const speech = (text: string): CanvasTranscript => ({ text, segments: [], modelId: 'fal-ai/wizper', createdAt: 1 });
const clip = (transcript?: CanvasTranscript): CanvasImage => ({
  ...item('clip', { mediaType: 'video', addedAt: 1, metadata: { source: 'imported', ...(transcript ? { transcript } : {}) } }), videoDuration: 65, file: new File(['clip'], 'clip.mp4', { type: 'video/mp4' }),
});
const WORDS: GraphNode = { id: 'words', kind: 'transcribe' };
const draw = generateNode('draw', { recipe: { ...generateNode('draw').recipe, prompt: 'In ink' } });
const CHAIN = graphOf({
  nodes: [WORDS, draw], edges: [wire('in', { nodeId: 'media:clip' }, 'words', 'media'), wire('out', { nodeId: 'words' }, 'draw', 'prompt')],
  positions: { 'media:clip': { x: 0, y: 0 }, words: { x: 400, y: 0 }, draw: { x: 800, y: 0 } },
});
const CUT_FIRST = graphOf({
  nodes: [toolNode('cut', 'trim', { start: 0, end: 2 }), WORDS, draw],
  edges: [wire('a', { nodeId: 'media:clip' }, 'cut', 'media'), wire('b', { nodeId: 'cut' }, 'words', 'media'), wire('c', { nodeId: 'words' }, 'draw', 'prompt')],
  positions: { 'media:clip': { x: 0, y: 0 }, cut: { x: 400, y: 0 }, words: { x: 800, y: 0 }, draw: { x: 1200, y: 0 } },
});

const passRepeatGuard = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, REPEAT_CLICK_WINDOW_MS + 50); }); });

const open = (nodeGraph: NodeGraphState = CHAIN, images: CanvasImage[] = [clip()]) => {
  const workspace = openNodeWorkspace({ nodeGraph, images });
  act(() => workspace.current().changeMode('nodes'));
  const nodeOf = (id: string) => {
    const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!node) throw new Error(`No node ${id}`);
    return within(node);
  };
  const runButton = () => nodeOf('words').getByRole<HTMLButtonElement>('button', { name: 'Transcribe' });
  const held: { finish: (value: CanvasTranscript) => void; fail: (error: Error) => void }[] = [];
  const hold = () => workspace.handlers.transcribe.mockImplementation((_file, { abortSignal }) => new Promise((finish, fail) => {
    abortSignal?.addEventListener('abort', () => fail(abortSignal.reason));
    held.push({ finish, fail });
  }));
  const itemOf = (id: string) => workspace.history().getCanvasDocument().images.find(image => image.id === id);
  const start = () => {
    const settled: { outcome?: NodeRunOutcome } = {};
    act(() => { void workspace.current().nodeViewProps.runNode('words').then(outcome => { settled.outcome = outcome; }); });
    return settled;
  };
  return { ...workspace, nodeOf, runButton, held, hold, itemOf, start };
};

describe('the Transcribe node', () => {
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

  it('shows the cost before it runs, and runs once with the language it is set to', async () => {
    const { nodeOf, runButton, handlers, graph, itemOf, history, start } = open();
    handlers.transcribe.mockResolvedValue(speech('A red fox'));
    expect(nodeOf('words').getByText(/\$0\.00111 per compute second, clip length 01:05/)).toBeTruthy();
    fireEvent.click(nodeOf('words').getByRole('combobox', { name: /Language/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Japanese' }));
    expect(graph().nodes[0]).toEqual({ id: 'words', kind: 'transcribe', language: 'ja' });
    fireEvent.click(runButton());
    const second = start();
    await waitFor(() => expect(second.outcome).toEqual({ status: 'already_running' }));
    await waitFor(() => expect(itemOf('clip')?.metadata?.transcript?.text).toBe('A red fox'));
    expect(handlers.transcribe).toHaveBeenCalledTimes(1);
    expect(handlers.transcribe).toHaveBeenCalledWith(clip().file, expect.objectContaining({ language: 'ja', abortSignal: expect.any(AbortSignal) }));
    expect(nodeOf('words').getByRole<HTMLTextAreaElement>('textbox', { name: 'Transcript' }).value).toBe('A red fox');
    expect(nodeOf('words').queryByText(/per compute second/)).toBeNull();
    expect(runButton().disabled).toBe(true);
    act(() => history().undo());
    expect(graph().nodes[0]).toEqual(WORDS);
    expect(itemOf('clip')?.metadata?.transcript?.text).toBe('A red fox');
  });

  it('copies the transcript, and says when no speech was found', () => {
    const { nodeOf, handlers } = open(CHAIN, [clip(speech('A red fox'))]);
    fireEvent.click(nodeOf('words').getByRole('button', { name: 'Copy transcript' }));
    expect(handlers.copyText).toHaveBeenCalledWith('A red fox');
    cleanup();
    const silent = open(CHAIN, [clip(speech(''))]);
    expect(silent.nodeOf('words').getByRole<HTMLTextAreaElement>('textbox', { name: 'Transcript' }).placeholder).toBe('No speech found.');
    expect(silent.runButton().disabled).toBe(true);
  });

  it('is never started by running the node after it', async () => {
    const { nodeOf, handlers, current } = open();
    const run = nodeOf('draw').getByRole<HTMLButtonElement>('button', { name: 'Run' });
    expect(run.disabled).toBe(true);
    await act(async () => { await current().nodeViewProps.runNode('draw'); });
    fireEvent.keyDown(run, { key: 'Enter', metaKey: true });
    expect(handlers.transcribe).not.toHaveBeenCalled();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('is never started by running the node after it when only a free step before it is missing', async () => {
    const { handlers, current } = open(CUT_FIRST);
    expect(current().nodeViewProps.chains.hasFreeInputsToRun('draw')).toBe(false);
    await act(async () => { await current().nodeViewProps.runNode('draw'); });
    expect(mocks.runMediaTool).not.toHaveBeenCalled();
    expect(handlers.transcribe).not.toHaveBeenCalled();
  });

  it('is listed as a paid step with its cost before Run all starts, and its text is what the next node sends', async () => {
    const { handlers } = open();
    handlers.transcribe.mockResolvedValue(speech('A red fox'));
    fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Run all' }));
    const dialog = await screen.findByTestId('node-chain-dialog');
    expect(dialog.textContent).toContain('$0.00111 per compute second, clip length 01:05');
    expect(dialog.textContent).toContain('Detect automatically');
    expect(within(dialog).queryByText('Free')).toBeNull();
    expect(handlers.transcribe).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Run/ }));
    await waitFor(() => expect(handlers.handleGenerate).toHaveBeenCalledTimes(1));
    expect(handlers.transcribe).toHaveBeenCalledTimes(1);
    expect(handlers.handleGenerate.mock.calls[0][0].prompt).toBe('A red fox\n\nIn ink');
  });

  it('transcribes the new clip after a free step before it has replaced the old one', async () => {
    const cutting = { count: 0 };
    mocks.runMediaTool.mockImplementation(async () => {
      cutting.count += 1;
      return { ...item(`cut-${cutting.count}`, { mediaType: 'video', metadata: { source: 'derived', revision: `r${cutting.count}` } }), file: new File([`${cutting.count}`], 'cut.mp4') };
    });
    const { handlers, current, itemOf, runButton, start } = open(CUT_FIRST);
    handlers.transcribe.mockImplementation(async file => speech(`Text of ${await file.text()}`));
    fireEvent.click(runButton());
    await waitFor(() => expect(itemOf('cut-1')?.metadata?.transcript?.text).toBe('Text of 1'));
    await waitFor(() => expect(current().nodeViewProps.chains.store.get()).toMatchObject({ ending: 'finished' }));
    act(() => current().nodeViewProps.edits.update('cut', { tool: { tool: 'trim', start: 0, end: 3 } }));
    act(() => { void current().nodeViewProps.runNode('cut'); });
    await waitFor(() => expect(itemOf('cut-1')?.metadata).toEqual({ source: 'derived', revision: 'r2' }));
    await waitFor(() => expect(current().nodeViewProps.runs.get('cut')?.status).not.toBe('running'));
    await passRepeatGuard();
    start();
    await waitFor(() => expect(itemOf('cut-1')?.metadata?.transcript?.text).toBe('Text of 2'));
    expect(handlers.transcribe).toHaveBeenCalledTimes(2);
  });

  it('stops, keeps no text and can run again', async () => {
    const { nodeOf, held, hold, start, itemOf, handlers } = open();
    hold();
    const first = start();
    const stop = await nodeOf('words').findByRole('button', { name: 'Stop' });
    expect(listUnfinishedRuns(null).length).toBe(1);
    fireEvent.click(stop);
    await waitFor(() => expect(first.outcome).toEqual({ status: 'cancelled' }));
    expect(itemOf('clip')?.metadata?.transcript).toBeUndefined();
    await waitFor(() => expect(listUnfinishedRuns(null).length).toBe(0));
    await passRepeatGuard();
    const second = start();
    await waitFor(() => expect(held).toHaveLength(2));
    act(() => held[1].finish(speech('Again')));
    await waitFor(() => expect(second.outcome).toEqual({ status: 'written', text: 'Again' }));
    expect(handlers.transcribe).toHaveBeenCalledTimes(2);
  });

  it('says why it failed, in the words the canvas uses', async () => {
    const { nodeOf, handlers, start } = open();
    handlers.transcribe.mockRejectedValue(Object.assign(new Error('Unprocessable'), { body: { detail: [{ msg: 'The file has no audio track.', type: 'no_audio' }] } }));
    const failed = start();
    await waitFor(() => expect(failed.outcome).toMatchObject({ status: 'failed' }));
    expect(nodeOf('words').getByText('The file has no audio track.')).toBeTruthy();
    expect(nodeOf('words').getByRole<HTMLButtonElement>('button', { name: 'Transcribe' }).disabled).toBe(false);
  });

  it('says that the transcript was not kept when the clip was deleted while it ran', async () => {
    const { held, hold, start, setImages } = open();
    hold();
    const lost = start();
    await waitFor(() => expect(held).toHaveLength(1));
    setImages([]);
    act(() => held[0].finish(speech('Lost')));
    await waitFor(() => expect(lost.outcome).toEqual({ status: 'failed', message: { key: 'nodes.transcribe.notStored' }, itemIds: [] }));
  });

  it('keeps its language when it is duplicated', () => {
    const { current, graph } = open(graphOf({ ...CHAIN, nodes: [{ ...WORDS, language: 'ko' }, draw] }));
    act(() => { current().nodeViewProps.edits.duplicate('words', { x: 30, y: 30 }); });
    expect(graph().nodes.filter(({ kind }) => kind === 'transcribe')).toEqual([expect.objectContaining({ language: 'ko' }), expect.objectContaining({ language: 'ko' })]);
    expect(graph().edges.filter(({ to }) => to.port === 'media')).toHaveLength(2);
  });
});
