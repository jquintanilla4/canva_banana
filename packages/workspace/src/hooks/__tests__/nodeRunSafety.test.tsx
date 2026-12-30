import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf } from '../../services/nodeGraph/__tests__/fixtures';
import { listUnfinishedRuns, noteRunFinished, noteRunStarted } from '../../services/nodeGraph/runJournal';
import { createNodeRunStore } from '../../services/nodeGraph/runStore';
import { openNodeWorkspace } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';

const GRAPH = graphOf({ nodes: [generateNode('draft')], positions: { draft: { x: 0, y: 0 } } });
const NOTE = 'The last run was cut off. It may still have been charged.';

const markedNodes = (project: string | null = null) => listUnfinishedRuns(project).map(({ nodeId }) => nodeId);
const DAY_MS = 24 * 60 * 60 * 1000;

const open = (projectName: string | null = null) => {
  const workspace = openNodeWorkspace({ nodeGraph: GRAPH, projectName });
  act(() => workspace.current().changeMode('nodes'));
  const node = document.querySelector<HTMLElement>('.react-flow__node[data-id="draft"]');
  if (!node) throw new Error('The node is not on screen');
  return { ...workspace, node };
};
const tryToLeave = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('a paid step and a closing app', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('warns before leaving only while a step runs, and leaves no mark when it ends', async () => {
    const { node, handlers } = open();
    const held: { finish?: () => void } = {};
    handlers.handleGenerate.mockImplementation(() => new Promise(resolve => { held.finish = () => resolve(undefined); }));
    expect(tryToLeave()).toBe(false);
    await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
    expect(tryToLeave()).toBe(true);
    expect(markedNodes()).toEqual(['draft']);
    await act(async () => { held.finish?.(); });
    await waitFor(() => expect(tryToLeave()).toBe(false));
    expect(markedNodes()).toEqual([]);
  });

  it('keeps the mark when the page goes away and its requests are cut', async () => {
    const { node, handlers } = open();
    const held: { fail?: () => void } = {};
    handlers.handleGenerate.mockImplementation((_inputs, { runObserver }) => new Promise(resolve => { held.fail = () => { runObserver?.onError?.('Aborted'); resolve(undefined); }; }));
    await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); held.fail?.(); });
    expect(markedNodes()).toEqual(['draft']);
  });

  it('says after opening again that the run was cut off, until it is run once more', async () => {
    noteRunStarted({ nodeId: 'draft', runId: 'lost', project: null });
    const { node } = open();
    expect(node.textContent).toContain(NOTE);
    expect(node.getAttribute('aria-label')).toContain(NOTE);
    expect(tryToLeave()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    expect(screen.getByTestId('node-chain-dialog').textContent).toContain(NOTE);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
    await waitFor(() => expect(node.textContent).not.toContain(NOTE));
    expect(markedNodes()).toEqual([]);
  });

  it('reads only its own marks, and survives a broken one', () => {
    window.localStorage.setItem('node-runs-in-progress', JSON.stringify({ a: 'soon', b: Date.now() }));
    expect(markedNodes()).toEqual(['b']);
    window.localStorage.setItem('node-runs-in-progress', 'nonsense');
    expect(markedNodes()).toEqual([]);
    noteRunFinished('unknown');
    expect(window.localStorage.getItem('node-runs-in-progress')).toBe('nonsense');
  });

  it('drops marks older than 30 days, in both formats', () => {
    const store = (value: unknown) => window.localStorage.setItem('node-runs-in-progress', JSON.stringify(value));
    store({ old: Date.now() - 31 * DAY_MS, recent: Date.now() - 29 * DAY_MS });
    expect(markedNodes()).toEqual(['recent']);
    store([31, 29].map(age => ({ runId: `run-${age}`, nodeId: `node-${age}`, project: null, startedAt: Date.now() - age * DAY_MS })));
    expect(markedNodes()).toEqual(['node-29']);
    noteRunFinished('run-29');
    expect(window.localStorage.getItem('node-runs-in-progress')).toBeNull();
  });

  it('shows a mark only in the project it belongs to, or when that project was never saved', () => {
    noteRunStarted({ nodeId: 'draft', runId: 'lost', project: 'film.bcsnap' });
    expect([markedNodes('film.bcsnap'), markedNodes('other.bcsnap'), markedNodes()]).toEqual([['draft'], [], []]);
    expect(open('other.bcsnap').node.textContent).not.toContain(NOTE);
    cleanup();
    expect(open('film.bcsnap').node.textContent).toContain(NOTE);
    cleanup();
    noteRunStarted({ nodeId: 'draft', runId: 'unsaved', project: null });
    expect(open('other.bcsnap').node.textContent).toContain(NOTE);
  });

  it('looks at the marks again when another project is opened', () => {
    noteRunStarted({ nodeId: 'draft', runId: 'lost', project: 'film.bcsnap' });
    const { node, history, update } = open('film.bcsnap');
    expect(node.textContent).toContain(NOTE);
    const openProject = (projectName: string) => act(() => {
      history().resetHistory({ images: [], paths: [], notes: [], nodeGraph: GRAPH });
      update({ projectName });
    });
    openProject('other.bcsnap');
    expect(document.body.textContent).not.toContain(NOTE);
    openProject('film.bcsnap');
    expect(document.body.textContent).toContain(NOTE);
  });

  it('stores the open project with a run, and clears only that run when it ends', async () => {
    noteRunStarted({ nodeId: 'draft', runId: 'elsewhere', project: 'other.bcsnap' });
    const { node, handlers } = open('film.bcsnap');
    const held: { finish?: () => void } = {};
    handlers.handleGenerate.mockImplementation(() => new Promise(resolve => { held.finish = () => resolve(undefined); }));
    await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
    expect(markedNodes('film.bcsnap')).toEqual(['draft']);
    await act(async () => { held.finish?.(); });
    await waitFor(() => expect(markedNodes('film.bcsnap')).toEqual([]));
    expect(markedNodes('other.bcsnap')).toEqual(['draft']);
  });

  it('dismisses the note for good with a named button, and keeps the focus on the node', () => {
    noteRunStarted({ nodeId: 'draft', runId: 'lost', project: 'film.bcsnap' });
    const { node } = open('film.bcsnap');
    const dismiss = within(node).getByRole('button', { name: 'Dismiss this note' });
    dismiss.focus();
    expect(document.activeElement).toBe(dismiss);
    fireEvent.click(dismiss);
    expect(node.textContent).not.toContain(NOTE);
    expect(document.activeElement).toBe(node);
    expect(markedNodes('film.bcsnap')).toEqual([]);
  });

  describe('in the desktop app, where the services stop before the page goes', () => {
    const runUntilCut = async (isLeaving: () => Promise<boolean>) => {
      vi.stubGlobal('canvaBananaDesktop', { nodeRuns: { setRunning: vi.fn(), isLeaving } });
      const { node, handlers } = open();
      handlers.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => { runObserver?.onError?.('Connection lost'); });
      await act(async () => { fireEvent.click(within(node).getByRole('button', { name: 'Run' })); });
      await waitFor(() => expect(node.textContent).toContain('Connection lost'));
    };

    it.each([
      ['a confirmed quit', async () => true],
      ['a quit that gives no answer any more', async () => { throw new Error('The app is gone'); }],
    ])('keeps the mark when %s cut the run', async (_label, isLeaving) => {
      await runUntilCut(isLeaving);
      expect(markedNodes()).toEqual(['draft']);
    });

    it('clears the mark when the run failed by itself', async () => {
      await runUntilCut(async () => false);
      await waitFor(() => expect(markedNodes()).toEqual([]));
    });
  });

  it('never marks a run of this session as cut off', () => {
    const store = createNodeRunStore();
    store.start('draft', 'one');
    expect(store.hasUnfinishedWork()).toBe(true);
    store.changeProject();
    store.showInterrupted([{ nodeId: 'draft', runId: 'one' }, { nodeId: 'lost', runId: 'two' }]);
    expect([...store.getSnapshot()].map(([nodeId, { status }]) => [nodeId, status])).toEqual([['draft', 'running'], ['lost', 'interrupted']]);
    store.finish('draft', 'one', { resultCount: 1 });
    expect(store.hasUnfinishedWork()).toBe(false);
    expect([store.dismissInterrupted('lost'), store.dismissInterrupted('lost')]).toEqual([true, false]);
  });
});
