import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCanvasAgentModels } from '../../../hooks/useCanvasAgentModels';
import { toChainRequest } from '../../../hooks/useNodeChains';
import type { GenerationRunObserver } from '../../../hooks/useGeneration';
import { graphOf, item, klingNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { addDraft, createAiTextNode } from '../../../services/nodeGraph/textDrafts';
import { EMPTY_NODE_GRAPH, type AiTextNode, type NodeGraphState } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import { createTextStreams } from '../../../test/textStream';

const writer = (id = 'writer', instruction = 'Write a video prompt'): AiTextNode => createAiTextNode(id, { instruction });
const graphWith = (node: AiTextNode): NodeGraphState => graphOf({ nodes: [node], positions: { [node.id]: { x: 0, y: 0 } } });
const CHAIN = graphOf({
  nodes: [writer(), klingNode('film')],
  edges: [wire('w', { nodeId: 'writer' }, 'film', 'prompt')],
  positions: { writer: { x: 0, y: 0 }, film: { x: 500, y: 0 } },
});

const open = (nodeGraph: NodeGraphState = graphWith(writer())) => {
  const text = createTextStreams();
  const fetchMock = vi.fn<typeof fetch>(text.fetchImpl);
  vi.stubGlobal('fetch', fetchMock);
  const workspace = openNodeWorkspace({ nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  const node = (id = 'writer') => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!element) throw new Error(`No node ${id}`);
    return within(element);
  };
  const stored = (): AiTextNode => {
    const found = workspace.graph().nodes.find(({ kind }) => kind === 'aiText');
    if (found?.kind !== 'aiText') throw new Error('No writing node');
    return found;
  };
  const clickRun = () => fireEvent.click(node().getByRole('button', { name: 'Run' }));
  const waitForStream = (count = 1) => waitFor(() => expect(text.streams).toHaveLength(count));
  const statusOf = (id = 'writer') => workspace.current().graph.nodes.find(candidate => candidate.id === id)?.data.run?.status;
  return { ...workspace, ...text, fetchMock, node, stored, clickRun, waitForStream, statusOf };
};

describe('the Write with AI node', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    resetCanvasAgentModels();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the text as it arrives and keeps the finished draft as one undo step', async () => {
    const { node, clickRun, streams, waitForStream, stored, history } = open();
    clickRun();
    await waitForStream();
    act(() => streams[0].write('A fox '));
    const draft = node().getByRole<HTMLTextAreaElement>('textbox', { name: 'Draft' });
    await waitFor(() => expect(draft.value).toBe('A fox '));
    expect(draft.readOnly).toBe(true);
    expect(stored().drafts).toEqual([]);
    act(() => { streams[0].write('runs.'); streams[0].finish(); });
    await waitFor(() => expect(stored().drafts).toEqual(['A fox runs.']));
    expect(node().getByText('Draft 1 of 1')).toBeTruthy();
    act(() => history().undo());
    expect(stored().drafts).toEqual([]);
    expect(history().canUndo).toBe(false);
  });

  it('stops the request and keeps nothing', async () => {
    const { node, clickRun, streams, waitForStream, stored, statusOf } = open();
    clickRun();
    await waitForStream();
    act(() => streams[0].write('Half'));
    fireEvent.click(node().getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(node().getByRole<HTMLButtonElement>('button', { name: 'Run' }).disabled).toBe(false));
    expect([streams[0].signal?.aborted, stored().drafts.length, statusOf()]).toEqual([true, 0, undefined]);
  });

  it('sends one request for a double click', async () => {
    const { clickRun, current, streams, waitForStream } = open();
    clickRun();
    await waitForStream();
    await act(async () => expect(await current().nodeViewProps.runNode('writer')).toEqual({ status: 'already_running' }));
    expect(streams).toHaveLength(1);
  });

  it('stops when another project opens, and puts nothing in it', async () => {
    const { clickRun, streams, waitForStream, history, graph } = open();
    clickRun();
    await waitForStream();
    act(() => history().resetHistory({ ...history().getCanvasDocument().state, nodeGraph: EMPTY_NODE_GRAPH }));
    await waitFor(() => expect(streams[0].signal?.aborted).toBe(true));
    expect(graph().nodes).toEqual([]);
  });

  it('says how to add a key and opens the settings for it', async () => {
    const { node, clickRun, fetchMock, handlers, stored } = open();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ code: 'missing_key' }), { status: 503 }));
    clickRun();
    expect(await node().findByText('The writing model is not set up.')).toBeTruthy();
    fireEvent.click(node().getByRole('button', { name: 'Manage Keys' }));
    expect(handlers.openKeys).toHaveBeenCalledTimes(1);
    expect(stored().drafts).toEqual([]);
  });

  it('blocks a run without an instruction', () => {
    const { node } = open(graphWith(writer('writer', '')));
    expect(node().getByRole<HTMLButtonElement>('button', { name: 'Run' }).disabled).toBe(true);
    expect(node().getByText('Write an instruction first')).toBeTruthy();
  });

  it('picks and edits drafts', async () => {
    const { node, stored } = open(graphWith(addDraft(addDraft(writer(), 'One', {}), 'Two', {})));
    fireEvent.click(node().getByRole('button', { name: 'Show draft 1 of 2' }));
    const draft = node().getByRole<HTMLTextAreaElement>('textbox', { name: 'Draft' });
    expect(draft.value).toBe('One');
    fireEvent.change(draft, { target: { value: 'One, longer' } });
    fireEvent.blur(draft);
    expect(stored().drafts).toEqual(['One', 'Two', 'One, longer']);
    expect(node().getByText('Draft, edited')).toBeTruthy();
  });

  it('marks a draft when its instruction changed since', async () => {
    const { node, clickRun, streams, waitForStream, stored, current } = open();
    const isStale = () => current().graph.nodes[0].data.isStale;
    clickRun();
    await waitForStream();
    act(() => { streams[0].write('A fox'); streams[0].finish(); });
    await waitFor(() => expect(stored().drafts).toHaveLength(1));
    expect(isStale()).toBe(false);
    const instruction = node().getByRole('textbox', { name: 'Instruction' });
    fireEvent.change(instruction, { target: { value: 'Write about a cat' } });
    fireEvent.blur(instruction);
    expect(isStale()).toBe(true);
  });

  it('chooses a writing model from the list', async () => {
    const { node, stored } = open();
    fireEvent.click(await node().findByRole('button', { name: /^Writing model/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Second Writer/ }));
    expect(stored().llmModelId).toBe('vendor/second');
  });

  it('adds one from a text node with the text connected', async () => {
    const { node, graph } = open(graphOf({ nodes: [{ id: 'words', kind: 'text', text: 'A fox' }], positions: { words: { x: 0, y: 0 } } }));
    fireEvent.click(node('words').getByRole('button', { name: 'Write with AI' }));
    expect(graph().edges).toMatchObject([{ from: { nodeId: 'words' }, to: { port: 'text' } }]);
  });

  describe('in a chain', () => {
    const start = (workspace: ReturnType<typeof open>) => {
      const observers: { prompt: string; observer: GenerationRunObserver; finish: () => void }[] = [];
      workspace.handlers.handleGenerate.mockImplementation(({ prompt }, { runObserver }) => new Promise<void>(finish => {
        observers.push({ prompt, observer: runObserver ?? {}, finish });
      }));
      const { chains } = workspace.current().nodeViewProps;
      let prepared = { status: 'busy' } as ReturnType<typeof chains.prepare>;
      act(() => { prepared = chains.prepare({ kind: 'all' }); });
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      const { review } = prepared;
      let outcome: ReturnType<typeof chains.start> | undefined;
      act(() => { outcome = chains.start(toChainRequest(review)); });
      return { observers, review, outcome: () => outcome };
    };

    it('lists the writing step and sends its text as the video prompt', async () => {
      const workspace = open(CHAIN);
      const { observers, review, outcome } = start(workspace);
      expect(review.steps.map(({ writesText }) => writesText)).toEqual([true, false]);
      await workspace.waitForStream();
      expect(observers).toHaveLength(0);
      act(() => { workspace.streams[0].write('The fox runs'); workspace.streams[0].finish(); });
      await waitFor(() => expect(observers).toHaveLength(1));
      expect(observers[0].prompt).toBe('The fox runs');
      workspace.place(item('clip', { mediaType: 'video', addedAt: 5 }));
      act(() => observers[0].observer.onPlaced?.({ mediaIds: ['clip'], mediaType: 'video' }));
      await act(async () => observers[0].finish());
      expect(await outcome()).toMatchObject({ status: 'finished' });
    });

    it('pays for nothing after a failed writing step, and resumes from it', async () => {
      const workspace = open(CHAIN);
      const first = start(workspace);
      await workspace.waitForStream();
      act(() => workspace.streams[0].fail());
      await act(async () => { await first.outcome(); });
      expect(await first.outcome()).toMatchObject({ status: 'failed' });
      expect(workspace.handlers.handleGenerate).not.toHaveBeenCalled();
      const second = start(workspace);
      await workspace.waitForStream(2);
      act(() => { workspace.streams[1].write('Again'); workspace.streams[1].finish(); });
      await waitFor(() => expect(second.observers).toHaveLength(1));
      expect(second.observers[0].prompt).toBe('Again');
    });

    it('stops the writing step when the chain is stopped', async () => {
      const workspace = open(CHAIN);
      const { outcome } = start(workspace);
      await workspace.waitForStream();
      act(() => workspace.current().nodeViewProps.chains.stop());
      await act(async () => { await outcome(); });
      expect(await outcome()).toMatchObject({ status: 'stopped' });
      expect(workspace.streams[0].signal?.aborted).toBe(true);
      expect(workspace.stored().drafts).toEqual([]);
      expect(workspace.handlers.handleGenerate).not.toHaveBeenCalled();
    });
  });
});
