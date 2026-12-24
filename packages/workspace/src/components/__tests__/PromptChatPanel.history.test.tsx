import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, lastUserText, never, reply } from '../../test/scriptedAgentStream';
import type { CanvasAgentHost } from '../../services/canvasAgent/types';
import { createFakeAgentHost } from '../../test/fakeAgentHost';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const STORAGE_KEY = 'prompt-chat-history-v1';
const MESSAGE_LABEL = 'Message to the canvas assistant';
const INTRO = 'Ask me to find, arrange, generate, or edit things on your canvas.';

type SeedConversation = Record<string, unknown> & { id: string; title: string };

const seedConversation = (id: string, title: string, extra: Record<string, unknown> = {}): SeedConversation => ({
  id,
  title,
  model: 'google/gemini-3.5-flash',
  messages: [{ role: 'user', content: `seed-${id}` }],
  createdAt: 1000,
  updatedAt: 1000,
  ...extra,
});

const seedHistory = (conversations: SeedConversation[], folders: Array<Record<string, unknown>> = []) => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, conversations, folders }));
};

const getStored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
const storedConversation = (id: string) => getStored().conversations?.find((conversation: { id: string }) => conversation.id === id);
const storedTexts = (id: string): string[] => (storedConversation(id)?.messages ?? []).map((message: { content: string }) => message.content);

const agentHost: CanvasAgentHost = createFakeAgentHost({ prompt: '' }).host;

const renderPanel = () =>
  render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={agentHost} />);

const openHistory = () => fireEvent.click(screen.getByRole('button', { name: 'History' }));

const rowFor = (title: string) => screen.getByText(title).closest('li') as HTMLElement;
const openConversationMenu = (title: string) =>
  fireEvent.click(within(rowFor(title)).getByRole('button', { name: 'Conversation actions' }));

const sendMessage = (text: string) => {
  fireEvent.change(screen.getByLabelText(MESSAGE_LABEL), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

const deferredReply = () => {
  let resolve: (message: AssistantMessage) => void = () => {};
  const promise = new Promise<AssistantMessage>(done => { resolve = done; });
  return { step: () => promise, resolve };
};

describe('PromptChatPanel history management', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
    delete (window as unknown as { canvaBananaDesktop?: unknown }).canvaBananaDesktop;
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renames a conversation inline and persists the custom title', async () => {
    seedHistory([seedConversation('c1', 'Original chat')]);
    renderPanel();
    openHistory();
    await screen.findByText('Original chat');

    openConversationMenu('Original chat');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));

    const input = screen.getByLabelText('Conversation title') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Renamed chat' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Renamed chat')).toBeTruthy();
    expect(screen.queryByText('Original chat')).toBeNull();
    await waitFor(() => {
      const stored = storedConversation('c1');
      expect(stored.title).toBe('Renamed chat');
      expect(stored.titleCustomized).toBe(true);
    });
  });

  it('cancels an inline rename on Escape without persisting', async () => {
    seedHistory([seedConversation('c1', 'Keep me')]);
    renderPanel();
    openHistory();
    await screen.findByText('Keep me');

    openConversationMenu('Keep me');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));

    const input = screen.getByLabelText('Conversation title') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Discarded' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(await screen.findByText('Keep me')).toBeTruthy();
    expect(screen.queryByText('Discarded')).toBeNull();
    expect(storedConversation('c1').title).toBe('Keep me');
  });

  it('preserves a renamed title when a later message is sent', async () => {
    agentScript.queue(reply('assistant reply'));
    seedHistory([
      seedConversation('c1', 'My Custom Title', {
        titleCustomized: true,
        messages: [{ role: 'user', content: 'derive-me' }],
      }),
    ]);
    renderPanel();
    openHistory();
    await screen.findByText('My Custom Title');

    fireEvent.click(screen.getByText('My Custom Title'));
    sendMessage('follow up question');
    expect(await screen.findByText('assistant reply')).toBeTruthy();

    openHistory();
    expect(await screen.findByText('My Custom Title')).toBeTruthy();
    expect(screen.queryByText('derive-me')).toBeNull();
    await waitFor(() => {
      const stored = storedConversation('c1');
      expect(stored.title).toBe('My Custom Title');
      expect(stored.titleCustomized).toBe(true);
    });
  });

  it('replays an older conversation to the agent when continuing it', async () => {
    agentScript.queue(reply('continued'));
    seedHistory([
      seedConversation('c1', 'Old chat', {
        messages: [{ role: 'user', content: 'earlier question' }, { role: 'assistant', content: 'earlier answer' }],
      }),
    ]);
    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('Old chat'));
    sendMessage('next question');

    expect(await screen.findByText('continued')).toBeTruthy();
    const replayed = JSON.stringify(agentScript.calls[0].messages);
    expect(replayed).toContain('earlier question');
    expect(replayed).toContain('earlier answer');
    expect(lastUserText(agentScript.calls[0])).toBe('next question');
  });

  it('persists the submitted user turn before the reply settles', async () => {
    agentScript.queue(() => never());
    renderPanel();

    sendMessage('save me before reply');

    await waitFor(() => {
      const conversations = getStored().conversations as Array<{ messages: Array<{ content: string }> }>;
      expect(conversations[0].messages.map(message => message.content)).toEqual(['save me before reply']);
    });
    expect(agentScript.calls).toHaveLength(1);
    expect(screen.getByText('Working…')).toBeTruthy();
  });

  it('stops an in-flight reply when the user switches chats and records it in the original chat', async () => {
    agentScript.queue(() => never());
    seedHistory([
      seedConversation('c1', 'First chat', { messages: [{ role: 'user', content: 'first seed' }] }),
      seedConversation('c2', 'Second chat', { messages: [{ role: 'user', content: 'second seed' }] }),
    ]);
    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('First chat'));
    sendMessage('follow up for first');
    await waitFor(() => expect(agentScript.calls).toHaveLength(1));

    openHistory();
    fireEvent.click(screen.getByText('Second chat'));
    expect(screen.getByText('second seed')).toBeTruthy();
    expect(screen.queryByText('Working…')).toBeNull();
    expect((screen.getByLabelText(MESSAGE_LABEL) as HTMLTextAreaElement).disabled).toBe(false);

    await waitFor(() => expect(storedConversation('c1').entries.some((entry: { text?: string }) => entry.text === 'Stopped.')).toBe(true));
    expect(storedTexts('c1')).toContain('follow up for first');
    expect(storedTexts('c2')).not.toContain('follow up for first');
    expect(screen.queryByText('Stopped.')).toBeNull();
  });

  it('lets a new chat send right after deleting the active pending conversation', async () => {
    const pending = deferredReply();
    agentScript.queue(pending.step, reply('fresh reply'));
    seedHistory([
      seedConversation('c1', 'Delete me', { messages: [{ role: 'user', content: 'old prompt' }], titleCustomized: true }),
    ]);
    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('Delete me'));
    sendMessage('pending delete follow up');
    await waitFor(() => expect(agentScript.calls).toHaveLength(1));

    openHistory();
    openConversationMenu('Delete me');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to chat' }));

    expect(screen.getByText(INTRO)).toBeTruthy();
    sendMessage('fresh prompt');

    expect(await screen.findByText('fresh reply')).toBeTruthy();
    await act(async () => { pending.resolve(reply('late deleted reply')); });
    expect(screen.queryByText('late deleted reply')).toBeNull();
    expect(storedConversation('c1')).toBeUndefined();
  });

  it('keeps the live transcript when selecting the running chat from history', async () => {
    const pending = deferredReply();
    agentScript.queue(pending.step);
    seedHistory([
      seedConversation('c1', 'Active chat', { messages: [{ role: 'user', content: 'original prompt' }], titleCustomized: true }),
    ]);
    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('Active chat'));
    sendMessage('pending follow up');
    await waitFor(() => expect(agentScript.calls).toHaveLength(1));

    openHistory();
    fireEvent.click(screen.getByText('Active chat'));

    expect(screen.getByText('pending follow up')).toBeTruthy();
    await act(async () => { pending.resolve(reply('the answer')); });
    expect(screen.getByText('pending follow up')).toBeTruthy();
    expect(await screen.findByText('the answer')).toBeTruthy();
  });

  it('adopts merged desktop history after saving before hydration finishes', async () => {
    let resolveLoad: (value: unknown) => void = () => {};
    let desktopLoadResolved = false;
    const saveBeforeDesktopLoad = vi.fn();
    const save = vi.fn(async (_snapshot: unknown) => {
      if (!desktopLoadResolved) saveBeforeDesktopLoad();
      return { saved: true, revision: 1 };
    });
    window.canvaBananaDesktop = {
      chatHistory: {
        load: vi.fn(() => new Promise(resolve => { resolveLoad = resolve; })),
        save,
      },
    };
    agentScript.queue(reply('local reply'));

    renderPanel();
    sendMessage('local prompt');
    expect(await screen.findByText('local reply')).toBeTruthy();
    await act(async () => { await Promise.resolve(); });
    expect(saveBeforeDesktopLoad).not.toHaveBeenCalled();

    await act(async () => {
      desktopLoadResolved = true;
      resolveLoad({ conversations: [seedConversation('disk', 'Disk history')], folders: [], revision: 0 });
    });

    await waitFor(() => expect(save).toHaveBeenCalled());
    openHistory();

    expect(await screen.findByText('Disk history')).toBeTruthy();
    expect(screen.getByText('local prompt')).toBeTruthy();
    expect((save.mock.calls[0][0] as { conversations: SeedConversation[] }).conversations.map(item => item.id)).toContain('disk');
  });

  it('scrolls back to the latest message after returning from history', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2400);
    seedHistory([
      seedConversation('c1', 'Long chat', {
        messages: Array.from({ length: 18 }, (_, index) => ({
          role: index % 2 === 0 ? 'user' : 'assistant',
          content: `message-${index}`,
        })),
      }),
    ]);
    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('Long chat'));
    const footer = screen.getByLabelText(MESSAGE_LABEL).closest('footer') as HTMLElement;
    const transcript = footer.previousElementSibling as HTMLElement;
    await waitFor(() => expect(transcript.scrollTop).toBe(2400));

    transcript.scrollTop = 0;
    openHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Back to chat' }));

    const remountedFooter = screen.getByLabelText(MESSAGE_LABEL).closest('footer') as HTMLElement;
    const remountedTranscript = remountedFooter.previousElementSibling as HTMLElement;
    expect(remountedTranscript).not.toBe(transcript);
    await waitFor(() => expect(remountedTranscript.scrollTop).toBe(2400));
  });

  it('keeps the draft composer autosized after returning from history', async () => {
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(220);
    renderPanel();

    const textarea = screen.getByLabelText(MESSAGE_LABEL) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'line one\nline two\nline three\nline four\nline five' } });
    await waitFor(() => expect(textarea.style.height).toBe('96px'));

    openHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Back to chat' }));

    const remountedTextarea = screen.getByLabelText(MESSAGE_LABEL) as HTMLTextAreaElement;
    expect(remountedTextarea).not.toBe(textarea);
    await waitFor(() => expect(remountedTextarea.style.height).toBe('96px'));
    expect(remountedTextarea.style.overflowY).toBe('auto');
  });

  it('native clear resets the active transcript and ignores a pending response', async () => {
    let clearCallback: ((payload?: { revision?: number }) => void) | null = null;
    let desktopStore = {
      conversations: [seedConversation('c1', 'Old chat', { messages: [{ role: 'user', content: 'old prompt' }], titleCustomized: true })],
      folders: [] as Array<Record<string, unknown>>,
    };
    const save = vi.fn(async (snapshot: unknown) => {
      const next = snapshot as typeof desktopStore;
      desktopStore = { conversations: next.conversations, folders: next.folders };
      return { saved: true, revision: 2 };
    });
    window.canvaBananaDesktop = {
      chatHistory: {
        load: vi.fn(async () => ({ ...desktopStore, revision: 0 })),
        save,
        onCleared: vi.fn(callback => {
          clearCallback = callback;
          return vi.fn();
        }),
      },
    };
    const pending = deferredReply();
    agentScript.queue(pending.step, reply('new reply'));

    renderPanel();
    openHistory();
    fireEvent.click(await screen.findByText('Old chat'));
    expect(screen.getByText('old prompt')).toBeTruthy();

    sendMessage('pending old follow up');
    await waitFor(() => expect(agentScript.calls).toHaveLength(1));
    const savesBeforeClear = save.mock.calls.length;

    desktopStore = { conversations: [], folders: [] };
    act(() => clearCallback?.({ revision: 1 }));

    expect(screen.queryByText('old prompt')).toBeNull();
    expect(screen.getByText(INTRO)).toBeTruthy();

    await act(async () => { pending.resolve(reply('late old reply')); });

    expect(save).toHaveBeenCalledTimes(savesBeforeClear);
    expect(screen.queryByText('late old reply')).toBeNull();

    sendMessage('new prompt after clear');
    expect(await screen.findByText('new reply')).toBeTruthy();

    await waitFor(() => {
      const saved = desktopStore.conversations[0] as SeedConversation & { messages: Array<{ content: string }> };
      expect(saved.messages.map(message => message.content)).toEqual(['new prompt after clear', 'new reply']);
    });
    expect(desktopStore.conversations).toHaveLength(1);
  });

  it('ignores stale desktop history load results after native clear', async () => {
    let clearCallback: ((payload?: { revision?: number }) => void) | null = null;
    let resolveLoad: (value: unknown) => void = () => {};
    const onCleared = vi.fn(callback => {
      clearCallback = callback; // Store the native clear callback for the race.
      return vi.fn();
    });
    window.canvaBananaDesktop = {
      chatHistory: {
        load: vi.fn(() => new Promise(resolve => {
          resolveLoad = resolve; // Keep initial load pending until after clear.
        })),
        save: vi.fn(),
        onCleared,
      },
    };

    renderPanel();
    openHistory();
    await waitFor(() => expect(onCleared).toHaveBeenCalledTimes(1));

    act(() => clearCallback?.({ revision: 1 }));

    await act(async () => {
      resolveLoad({
        conversations: [seedConversation('stale', 'Stale chat')],
        folders: [],
        revision: 0,
      });
    });

    expect(screen.queryByText('Stale chat')).toBeNull();
    expect(screen.getByText('No saved conversations yet. Your prompt chats are saved here automatically.')).toBeTruthy();
  });

  it('pins a conversation to a global Pinned section and persists it', async () => {
    seedHistory([
      seedConversation('c1', 'Chat One', { updatedAt: 1000 }),
      seedConversation('c2', 'Chat Two', { updatedAt: 2000 }),
    ]);
    renderPanel();
    openHistory();
    await screen.findByText('Chat One');
    expect(screen.queryByText('Pinned')).toBeNull(); // No pinned section before pinning.

    openConversationMenu('Chat One');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pin to top' }));

    const pinnedSection = (await screen.findByText('Pinned')).closest('section') as HTMLElement;
    expect(within(pinnedSection).getByText('Chat One')).toBeTruthy();
    await waitFor(() => expect(storedConversation('c1').pinned).toBe(true));
  });

  it('creates a folder from the header button and persists it', async () => {
    seedHistory([seedConversation('c1', 'Loose chat')]);
    renderPanel();
    openHistory();
    await screen.findByText('Loose chat');

    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    const input = screen.getByLabelText('Folder name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Work' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Work')).toBeTruthy();
    await waitFor(() => {
      const folders = getStored().folders;
      expect(folders).toHaveLength(1);
      expect(folders[0].name).toBe('Work');
    });
  });

  it('moves a conversation into a folder and back out', async () => {
    seedHistory([seedConversation('c1', 'First chat')], [{ id: 'f1', name: 'Work', createdAt: 100 }]);
    renderPanel();
    openHistory();
    await screen.findByText('First chat');

    // Move in.
    openConversationMenu('First chat');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to folder' }));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Work' }));
    await waitFor(() => expect(storedConversation('c1').folderId).toBe('f1'));

    // Move back out via "Remove from folder".
    openConversationMenu('First chat');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move to folder' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from folder' }));
    await waitFor(() => expect(storedConversation('c1').folderId).toBeNull());
  });

  it('deletes a folder and reparents its chats to unfiled', async () => {
    seedHistory(
      [seedConversation('c1', 'Filed chat', { folderId: 'f1' })],
      [{ id: 'f1', name: 'Work', createdAt: 100 }],
    );
    renderPanel();
    openHistory();
    await screen.findByText('Work');

    fireEvent.click(screen.getByRole('button', { name: 'Folder actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete folder' }));

    await waitFor(() => {
      expect(getStored().folders).toHaveLength(0);
      expect(storedConversation('c1').folderId).toBeNull(); // Chat reparented, not deleted.
    });
    expect(screen.queryByText('Work')).toBeNull();
    expect(screen.getByText('Filed chat')).toBeTruthy();
  });

  it('does not collapse a folder when editing its name', async () => {
    seedHistory(
      [seedConversation('c1', 'Filed chat', { folderId: 'f1' })],
      [{ id: 'f1', name: 'Work', createdAt: 100 }],
    );
    renderPanel();
    openHistory();
    await screen.findByText('Filed chat');

    const folderSection = screen.getByText('Work').closest('section') as HTMLElement;
    fireEvent.click(within(folderSection).getByRole('button', { name: 'Folder actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename folder' }));

    fireEvent.click(screen.getByLabelText('Folder name'));

    expect(screen.getByText('Filed chat')).toBeTruthy();
  });

  it('keeps a pinned chat inside its folder while lifting a loose pinned chat to the top', async () => {
    seedHistory(
      [
        seedConversation('c1', 'Filed Pinned', { pinned: true, folderId: 'f1', updatedAt: 3000 }),
        seedConversation('c2', 'Loose Pinned', { pinned: true, folderId: null, updatedAt: 2000 }),
      ],
      [{ id: 'f1', name: 'Work', createdAt: 100 }],
    );
    renderPanel();
    openHistory();
    await screen.findByText('Loose Pinned');

    const pinnedSection = screen.getByText('Pinned').closest('section') as HTMLElement;
    expect(within(pinnedSection).getByText('Loose Pinned')).toBeTruthy();
    expect(within(pinnedSection).queryByText('Filed Pinned')).toBeNull(); // Folder-pinned chat is NOT lifted out.

    const folderSection = screen.getByText('Work').closest('section') as HTMLElement;
    expect(within(folderSection).getByText('Filed Pinned')).toBeTruthy(); // It stays inside its folder.
  });

  it('loads legacy bare-array history for backward compatibility', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: 'legacy',
          title: 'Legacy chat',
          model: 'google/gemini-3.5-flash',
          messages: [{ role: 'user', content: 'hi' }],
          createdAt: 1000,
          updatedAt: 1000,
        },
      ]),
    );
    renderPanel();
    openHistory();

    expect(await screen.findByText('Legacy chat')).toBeTruthy();
  });
  it('does not persist a late reply after its panel closes', async () => {
    const pending = deferredReply();
    agentScript.queue(pending.step);
    const oldSave = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 1 }));
    window.canvaBananaDesktop = { chatHistory: {
      load: vi.fn(async () => ({ conversations: [], folders: [], revision: 0 })), save: oldSave,
    } };
    const panel = renderPanel();
    sendMessage('workspace A prompt');
    await waitFor(() => expect(oldSave).toHaveBeenCalledTimes(1));
    panel.unmount();
    const nextSave = vi.fn(async (_snapshot: unknown) => ({ saved: true, revision: 1 }));
    window.canvaBananaDesktop = { chatHistory: {
      load: vi.fn(async () => ({ conversations: [], folders: [], revision: 0 })), save: nextSave,
    } };
    renderPanel();
    await act(async () => { pending.resolve(reply('late A reply')); });
    expect(oldSave).toHaveBeenCalledTimes(1);
    expect(nextSave).not.toHaveBeenCalled();
    expect(screen.queryByText('late A reply')).toBeNull();
  });

  describe('blind test', () => {
    const renderWithKey = (blindTestKey: string | null) => {
      const view = render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={agentHost} blindTestKey={blindTestKey} />);
      return (next: string | null) => view.rerender(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={agentHost} blindTestKey={next} />);
    };

    it('starts a fresh chat when blind test turns on and keeps the earlier one', async () => {
      agentScript.queue(reply('Model A is Kling'), reply('codename answer'));
      const setKey = renderWithKey(null);
      sendMessage('which model?');
      expect(await screen.findByText('Model A is Kling')).toBeTruthy();

      act(() => setKey('blind-1'));
      expect(screen.queryByText('Model A is Kling')).toBeNull();
      expect(screen.getByText(INTRO)).toBeTruthy();
      sendMessage('try again');
      expect(await screen.findByText('codename answer')).toBeTruthy();
      expect(JSON.stringify(agentScript.calls[1].messages)).not.toContain('Kling');

      await waitFor(() => expect(getStored().conversations).toHaveLength(2));
      const [blind, earlier] = getStored().conversations;
      expect(blind.blindTestKey).toBe('blind-1');
      expect(earlier.blindTestKey).toBeUndefined();
      expect(earlier.messages.map((message: { content: string }) => message.content)).toContain('which model?');
    });

    it('hides and locks chats from outside the current blind test', async () => {
      seedHistory([
        seedConversation('plain', 'Compare Kling and Veo'),
        seedConversation('same', 'Blind chat', { blindTestKey: 'blind-1' }),
        seedConversation('other', 'Older blind chat', { blindTestKey: 'blind-0' }),
      ]);
      const setKey = renderWithKey('blind-1');
      openHistory();
      await screen.findByText('Blind chat');
      expect(screen.queryByText('Compare Kling and Veo')).toBeNull();
      expect(screen.queryByText('Older blind chat')).toBeNull();
      const hidden = screen.getAllByText('Hidden during blind test');
      expect(hidden).toHaveLength(2);
      const lockedRow = hidden[0].closest('li') as HTMLElement;
      expect((within(lockedRow).getAllByRole('button')[0] as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(within(lockedRow).getByRole('button', { name: 'Conversation actions' }));
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull();

      fireEvent.click(screen.getByText('Blind chat'));
      expect(screen.getByText('seed-same')).toBeTruthy();

      act(() => setKey(null));
      openHistory();
      fireEvent.click(await screen.findByText('Compare Kling and Veo'));
      expect(screen.getByText('seed-plain')).toBeTruthy();
    });

    it('stops marking a blind chat once blind test is off', async () => {
      agentScript.queue(reply('first'), reply('second'));
      const setKey = renderWithKey('blind-1');
      sendMessage('blind question');
      expect(await screen.findByText('first')).toBeTruthy();
      await waitFor(() => expect(getStored().conversations[0].blindTestKey).toBe('blind-1'));

      act(() => setKey(null));
      expect(screen.getByText('first')).toBeTruthy();
      sendMessage('plain question');
      expect(await screen.findByText('second')).toBeTruthy();
      await waitFor(() => expect(getStored().conversations[0].messages.map((message: { content: string }) => message.content)).toContain('plain question'));
      expect(getStored().conversations[0].blindTestKey).toBeUndefined();
    });
  });
});
