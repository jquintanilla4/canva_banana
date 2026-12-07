import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatConversation, ChatHistorySnapshot } from '../chatHistoryService';

const conversation = (id: string, title = `Chat ${id}`): ChatConversation => ({
  id,
  title,
  model: 'google/gemini-3.5-flash',
  messages: [{ role: 'user', content: `prompt ${id}` }],
  createdAt: 1000,
  updatedAt: 1000,
});

const resetService = async () => {
  vi.resetModules();
  return import('../chatHistoryService');
};

afterEach(() => {
  delete window.canvaBananaDesktop;
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('chatHistoryService', () => {
  it('keeps conversations with any well-formed model id, drops malformed ones, and filters malformed messages', async () => {
    window.localStorage.setItem('prompt-chat-history-v1', JSON.stringify({
      conversations: [
        {
          id: 'valid',
          title: 'Valid chat',
          model: 'google/gemini-3.5-flash',
          messages: [
            { role: 'system', content: 'discard me' },
            { role: 'user', content: 'keep me' },
            { role: 'assistant', content: 123 },
            { role: 'assistant', content: 'keep reply' },
          ],
          createdAt: 1000,
          updatedAt: 1000,
        },
        {
          id: 'removed-model',
          title: 'Removed model chat',
          model: 'provider/removed-model',
          messages: [{ role: 'user', content: 'still load me' }],
          createdAt: 900,
          updatedAt: 900,
        },
        {
          id: 'malformed-model',
          title: 'Malformed chat',
          model: 'not a model id',
          messages: [{ role: 'user', content: 'do not load' }],
          createdAt: 1000,
          updatedAt: 1000,
        },
      ],
      folders: [],
    }));
    const { loadChatHistory } = await resetService();

    const snapshot = await loadChatHistory();

    expect(snapshot.conversations.map(item => [item.id, item.model])).toEqual([['valid', 'google/gemini-3.5-flash'], ['removed-model', 'provider/removed-model']]);
    expect(snapshot.conversations[0].messages).toEqual([
      { role: 'user', content: 'keep me' },
      { role: 'assistant', content: 'keep reply' },
    ]);
  });

  it('merges a desktop save with the initial load before writing', async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    const load = vi.fn(() => new Promise(resolve => {
      resolveLoad = resolve; // Keep hydration pending until after the save request.
    }));
    const save = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 1 }));
    window.canvaBananaDesktop = { chatHistory: { load, save } };
    const { saveChatHistory } = await resetService();

    const savePromise = saveChatHistory({ conversations: [conversation('local', 'Local draft')], folders: [] });
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(save).not.toHaveBeenCalled();

    resolveLoad({ conversations: [conversation('disk', 'Disk history')], folders: [], revision: 0 });
    const returnedSnapshot = await savePromise;

    const savedSnapshot = save.mock.calls[0][0] as ChatHistorySnapshot & { revision: number };
    expect(savedSnapshot.revision).toBe(0);
    expect(savedSnapshot.conversations.map(item => item.id)).toEqual(['local', 'disk']);
    expect(returnedSnapshot.conversations.map(item => item.id)).toEqual(['local', 'disk']);
  });

  it('keeps merging unadopted desktop history across queued saves', async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    const saveResolvers: Array<(value: unknown) => void> = [];
    const load = vi.fn(() => new Promise(resolve => {
      resolveLoad = resolve; // Hold the disk read until the first local save is queued.
    }));
    const save = vi.fn((_snapshot: unknown) => new Promise(resolve => {
      saveResolvers.push(resolve); // Keep each write pending so a later save queues behind it.
    }));
    window.canvaBananaDesktop = { chatHistory: { load, save } };
    const { saveChatHistory } = await resetService();

    const firstSave = saveChatHistory({ conversations: [conversation('local-1')], folders: [] });
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    resolveLoad({ conversations: [conversation('disk')], folders: [], revision: 0 });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    const secondSave = saveChatHistory({ conversations: [conversation('local-2')], folders: [] });
    saveResolvers[0]({ saved: true, revision: 1 });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));

    expect((save.mock.calls[0][0] as ChatHistorySnapshot).conversations.map(item => item.id)).toEqual(['local-1', 'disk']);
    expect((save.mock.calls[1][0] as ChatHistorySnapshot).conversations.map(item => item.id)).toEqual(['local-2', 'disk']);

    saveResolvers[1]({ saved: true, revision: 2 });
    expect((await firstSave).conversations.map(item => item.id)).toEqual(['local-1', 'disk']);
    expect((await secondSave).conversations.map(item => item.id)).toEqual(['local-2', 'disk']);
  });

  it('reloads and retries once while preserving local updates and external additions', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ conversations: [conversation('disk')], folders: [], revision: 4 })
      .mockResolvedValueOnce({ conversations: [conversation('disk'), conversation('newer')], folders: [], revision: 5 });
    const save = vi
      .fn(async (_snapshot: unknown) => ({ saved: false, revision: 5 }))
      .mockResolvedValueOnce({ saved: false, revision: 5 })
      .mockResolvedValueOnce({ saved: true, revision: 6 });
    window.canvaBananaDesktop = { chatHistory: { load, save } };
    const { loadChatHistory, saveChatHistory } = await resetService();

    await loadChatHistory();
    await saveChatHistory({ conversations: [conversation('local'), conversation('disk')], folders: [] });

    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[0][0]).toMatchObject({ revision: 4 });
    expect(save.mock.calls[1][0]).toMatchObject({ revision: 5 });
    expect((save.mock.calls[1][0] as ChatHistorySnapshot).conversations.map(item => item.id)).toEqual(['local', 'disk', 'newer']);
  });

  it('preserves local deletions when retrying a stale desktop save', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ conversations: [conversation('disk')], folders: [], revision: 4 })
      .mockResolvedValueOnce({ conversations: [conversation('disk'), conversation('newer')], folders: [], revision: 5 });
    const save = vi
      .fn(async (_snapshot: unknown) => ({ saved: false, revision: 5 }))
      .mockResolvedValueOnce({ saved: false, revision: 5 })
      .mockResolvedValueOnce({ saved: true, revision: 6 });
    window.canvaBananaDesktop = { chatHistory: { load, save } };
    const { loadChatHistory, markChatHistorySnapshotAdopted, saveChatHistory } = await resetService();

    markChatHistorySnapshotAdopted(await loadChatHistory());
    const returnedSnapshot = await saveChatHistory({ conversations: [], folders: [] });

    expect(save).toHaveBeenCalledTimes(2);
    expect((save.mock.calls[1][0] as ChatHistorySnapshot).conversations.map(item => item.id)).toEqual(['newer']);
    expect(returnedSnapshot.conversations.map(item => item.id)).toEqual(['newer']);
  });

  it('invalidates the cached desktop load after native clear', async () => {
    let clearCallback: ((payload?: { revision?: number }) => void) | null = null;
    const load = vi
      .fn()
      .mockResolvedValueOnce({ conversations: [conversation('old')], folders: [], revision: 0 })
      .mockResolvedValueOnce({ conversations: [], folders: [], revision: 1 });
    window.canvaBananaDesktop = {
      chatHistory: {
        load,
        save: vi.fn(),
        onCleared: vi.fn(callback => {
          clearCallback = callback; // Keep the native event hook for this test.
          return vi.fn();
        }),
      },
    };
    const { loadChatHistory, subscribeToHistoryCleared } = await resetService();

    expect((await loadChatHistory()).conversations.map(item => item.id)).toEqual(['old']);
    const unsubscribe = subscribeToHistoryCleared(vi.fn());
    clearCallback?.({ revision: 1 });

    expect((await loadChatHistory()).conversations).toEqual([]);
    expect(load).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('does not merge stale pending desktop loads into saves after native clear', async () => {
    let clearCallback: ((payload?: { revision?: number }) => void) | null = null;
    let resolveLoad: (value: unknown) => void = () => {};
    const load = vi.fn(() => new Promise(resolve => {
      resolveLoad = resolve; // Keep the first disk read pending across the clear event.
    }));
    const save = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 2 }));
    window.canvaBananaDesktop = {
      chatHistory: {
        load,
        save,
        onCleared: vi.fn(callback => {
          clearCallback = callback; // Keep the native clear callback for the race.
          return vi.fn();
        }),
      },
    };
    const { loadChatHistory, saveChatHistory, subscribeToHistoryCleared } = await resetService();

    const unsubscribe = subscribeToHistoryCleared(vi.fn());
    const pendingLoad = loadChatHistory();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));

    clearCallback?.({ revision: 1 });
    resolveLoad({ conversations: [conversation('stale')], folders: [], revision: 0 });

    expect((await pendingLoad).conversations).toEqual([]);
    await saveChatHistory({ conversations: [conversation('fresh')], folders: [] });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({ revision: 1 });
    expect((save.mock.calls[0][0] as ChatHistorySnapshot).conversations.map(item => item.id)).toEqual(['fresh']);
    unsubscribe();
  });

  it('does not adopt an old load when the same native bridge is reused by a new workspace', async () => {
    let resolveOldLoad: (value: unknown) => void = () => {};
    const load = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveOldLoad = resolve; }))
      .mockResolvedValue({ conversations: [conversation('b')], folders: [], revision: 0 });
    const save = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 1 }));
    const bridge = { chatHistory: { load, save } };
    const service = await resetService();
    const { mountWorkspaceRuntime } = await import('../runtimeConfig');
    const root = document.createElement('div');
    const portal = document.createElement('div');
    const closeA = mountWorkspaceRuntime({ desktopBridge: bridge }, root, portal);
    const oldLoad = service.loadChatHistory();
    closeA();
    const closeB = mountWorkspaceRuntime({ desktopBridge: bridge }, root, portal);
    try {
      expect((await service.loadChatHistory()).conversations.map(item => item.id)).toEqual(['b']);
      resolveOldLoad({ conversations: [conversation('a')], folders: [], revision: 9 });
      expect((await oldLoad).conversations).toEqual([]);
      await service.saveChatHistory({ conversations: [conversation('b-local')], folders: [] });
      expect(save).toHaveBeenCalledWith(expect.objectContaining({
        conversations: [conversation('b-local'), conversation('b')], revision: 0,
      }));
    } finally { closeB(); }
  });

  it('does not reload an old bridge after a stale save finishes in a new workspace', async () => {
    let resolveOldSave: (value: unknown) => void = () => {};
    const oldLoad = vi.fn(async () => ({ conversations: [conversation('a')], folders: [], revision: 0 }));
    const oldSave = vi.fn(() => new Promise(resolve => { resolveOldSave = resolve; }));
    window.canvaBananaDesktop = { chatHistory: { load: oldLoad, save: oldSave } };
    const service = await resetService();
    await service.loadChatHistory();
    const pending = service.saveChatHistory({ conversations: [conversation('a-local')], folders: [] });
    await vi.waitFor(() => expect(oldSave).toHaveBeenCalledTimes(1));
    const newSave = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 2 }));
    window.canvaBananaDesktop = { chatHistory: {
      load: vi.fn(async () => ({ conversations: [conversation('b')], folders: [], revision: 1 })),
      save: newSave,
    } };
    await service.loadChatHistory();
    resolveOldSave({ saved: false, revision: 50 });
    await pending;
    await service.saveChatHistory({ conversations: [conversation('b-local')], folders: [] });
    expect(oldLoad).toHaveBeenCalledTimes(1);
    expect(oldSave).toHaveBeenCalledTimes(1);
    expect(newSave).toHaveBeenCalledWith(expect.objectContaining({
      conversations: [conversation('b-local'), conversation('b')], revision: 1,
    }));
  });

  it('keeps agent transcript entries and auto-approve, and still loads legacy-only conversations', async () => {
    const entries = [
      { kind: 'user', id: 'u1', text: 'arrange by prompt' },
      { kind: 'tool', id: 'c1', turnId: 't1', name: 'arrange_items', args: '{"by":"prompt"}', status: 'running' },
      { kind: 'assistant', id: 'a1', text: 'Grouped 4 items.', turnId: 't1' },
    ];
    window.localStorage.setItem('prompt-chat-history-v1', JSON.stringify({
      conversations: [
        { ...conversation('agent'), entries, autoApprove: true },
        { ...conversation('legacy'), entries: 'not-a-list', autoApprove: 'yes' },
      ],
      folders: [],
    }));
    const { loadChatHistory, saveChatHistory } = await resetService();

    const snapshot = await loadChatHistory();
    const [agent, legacy] = snapshot.conversations;
    expect(agent.autoApprove).toBe(true);
    expect(agent.entries?.map(entry => entry.kind)).toEqual(['user', 'tool', 'assistant']);
    expect(agent.entries?.[1]).toMatchObject({ status: 'interrupted' });
    expect(legacy.entries).toBeUndefined();
    expect(legacy.autoApprove).toBeUndefined();
    expect(legacy.messages).toEqual([{ role: 'user', content: 'prompt legacy' }]);

    await saveChatHistory(snapshot);
    const saved = JSON.parse(window.localStorage.getItem('prompt-chat-history-v1') ?? '{}');
    expect(saved.conversations[0].entries).toHaveLength(3);
    expect(saved.conversations[0].messages).toEqual([{ role: 'user', content: 'prompt agent' }]);
  });

});
