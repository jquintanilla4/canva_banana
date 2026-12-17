import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, never, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost, fakeCanvasItem } from '../../test/fakeAgentHost';
import type { CanvasImage } from '../../types';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const STORAGE_KEY = 'prompt-chat-history-v1';
const MESSAGE_LABEL = 'Message to the canvas assistant';

const generateCall = (prompt = 'a red kite') => fauxAssistantMessage(
  [fauxToolCall('generate_image', { prompt }, { id: 'call-gen' })],
  { stopReason: 'toolUse' },
);

const renderPanel = (fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')] })) => {
  render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} />);
  return fake;
};

const sendMessage = (text: string) => {
  fireEvent.change(screen.getByLabelText(MESSAGE_LABEL), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

const lastToolResult = (callIndex: number) => JSON.stringify(agentScript.calls[callIndex]?.messages.at(-1));

describe('PromptChatPanel approvals', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
    delete (window as unknown as { canvaBananaDesktop?: unknown }).canvaBananaDesktop;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('waits for approval, then generates and offers Remove', async () => {
    agentScript.queue(generateCall(), reply('Here is your kite.'));
    const fake = renderPanel();

    sendMessage('Make a red kite');
    const card = await screen.findByRole('region', { name: 'Generate image' });
    expect(within(card).getByText('a red kite')).toBeTruthy();
    expect(within(card).getByText('Image A')).toBeTruthy();
    expect(within(card).getByText('Aspect Ratio')).toBeTruthy();
    expect(screen.getByText('Generating an image')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(0);

    fireEvent.click(within(card).getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('Here is your kite.')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(1);
    expect(screen.getByText('Approved')).toBeTruthy();
    expect(screen.getByText('Added 1 with Image A')).toBeTruthy();
    const approvedLine = screen.getByText('Approved');
    const mediaCard = screen.getByText('Added 1 with Image A');
    expect(approvedLine.compareDocumentPosition(mediaCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(fake.state.removed).toEqual(['gen-1']);
    expect(screen.getByText('No longer on the canvas.')).toBeTruthy();
  });

  it('keeps a turn and its pending approval while the panel is hidden', async () => {
    agentScript.queue(generateCall(), reply('Here is your kite.'));
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')] });
    const panel = (isSuppressed: boolean) => <PromptChatPanel isOpen isSuppressed={isSuppressed} onToggle={() => {}} agentHost={fake.host} />;
    const { rerender } = render(panel(false));

    sendMessage('Make a red kite');
    await screen.findByRole('region', { name: 'Generate image' });
    rerender(panel(true));
    expect(screen.queryByRole('region', { name: 'Generate image' })).toBeNull();
    rerender(panel(false));

    fireEvent.click(within(await screen.findByRole('region', { name: 'Generate image' })).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Here is your kite.')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(1);
  });

  it('tells the model when the user declines and spends nothing', async () => {
    agentScript.queue(generateCall(), reply('Okay, I will not generate it.'));
    const fake = renderPanel();

    sendMessage('Make a red kite');
    fireEvent.click(within(await screen.findByRole('region', { name: 'Generate image' })).getByRole('button', { name: 'Decline' }));

    expect(await screen.findByText('Okay, I will not generate it.')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(0);
    expect(lastToolResult(1)).toContain('declined');
    expect(screen.getAllByText('Declined').length).toBeGreaterThan(0);
    expect(screen.queryByText('Generated an image')).toBeNull();
  });

  it('runs once when Approve is clicked twice', async () => {
    agentScript.queue(generateCall(), reply('Done.'));
    const fake = renderPanel();

    sendMessage('Make a red kite');
    const approve = within(await screen.findByRole('region', { name: 'Generate image' })).getByRole('button', { name: 'Approve' });
    fireEvent.click(approve);
    fireEvent.click(approve);

    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(1);
  });

  it('expires a pending approval on Stop without generating', async () => {
    agentScript.queue(generateCall());
    const fake = renderPanel();

    sendMessage('Make a red kite');
    await screen.findByRole('region', { name: 'Generate image' });
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));

    expect(await screen.findByText('Stopped.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(0);
  });

  it('skips the card with auto-approve on and saves the switch with the chat', async () => {
    agentScript.queue(generateCall(), reply('Generated.'));
    const fake = renderPanel();

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-approve' }));
    sendMessage('Make a red kite');

    expect(await screen.findByText('Generated.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText('Auto-approved')).toBeTruthy();
    expect(fake.state.runs).toHaveLength(1);
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(stored.conversations[0].autoApprove).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.getByRole('switch', { name: 'Auto-approve' }).getAttribute('aria-checked')).toBe('false');
  });

  it('still asks before rendering a Seedance draft with auto-approve on', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('load_tools', { groups: ['jobs'] }, { id: 'call-load' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('render_seedance_draft', { id: 'draft', resolution: '4k' }, { id: 'call-render' })], { stopReason: 'toolUse' }),
      reply('Rendering.'),
    );
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('draft', {
      mediaType: 'video',
      metadata: { source: 'generated', generation: { kind: 'video', prompt: 'surf', provider: 'volcengine', modelId: 'volcengine/seedance-2', seedanceDraft: { provider: 'volcengine', requestId: 'cgt-panel', expiresAt: Date.now() + 86400000 } } },
    } as Partial<CanvasImage>)] });
    const rendered: string[] = [];
    fake.host.renderSeedanceDraft = async (id, _resolution, observer) => {
      rendered.push(id);
      observer.onJobQueued?.('final-job');
    };
    renderPanel(fake);

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-approve' }));
    sendMessage('Render the draft in 4K');

    const approve = await screen.findByRole('button', { name: 'Approve' });
    expect(screen.getByText('Starts a new 4K final render. This is charged.')).toBeTruthy();
    expect(rendered).toEqual([]);
    fireEvent.click(approve);
    expect(await screen.findByText('Rendering.')).toBeTruthy();
    expect(rendered).toEqual(['draft']);
  });

  it('keeps the auto-approve setting of a chat left mid-run', async () => {
    agentScript.queue(never);
    renderPanel();

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-approve' }));
    sendMessage('Make a red kite');
    await screen.findByRole('button', { name: 'Stop' });
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull());
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
      const chat = stored.conversations.find((conversation: { title: string }) => conversation.title.includes('red kite'));
      expect(JSON.stringify(chat.entries)).toContain('Stopped.');
      expect(chat.autoApprove).toBe(true);
    });
  });

  it('shows a live job card for a submitted video', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('generate_video', { prompt: 'the kite flies', firstFrameId: 'existing' }, { id: 'call-video' })], { stopReason: 'toolUse' }),
      reply('The video is on its way.'),
    );
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')], nextGeneration: 'hang' });
    renderPanel(fake);

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-approve' }));
    sendMessage('Animate it');

    expect(await screen.findByText('The video is on its way.')).toBeTruthy();
    expect(screen.getByText('Started a video')).toBeTruthy();
    expect(screen.getByRole('status', { name: '' }).textContent).toBe('Processing');

    fake.state.items = [...fake.state.items, fakeCanvasItem('video-1', { mediaType: 'video' } as Partial<ReturnType<typeof fakeCanvasItem>>)];
    await act(async () => {
      fake.finishJob('job-1', ['video-1']);
    });

    expect(await screen.findByText('Done')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Select on canvas' })).toBeTruthy();
  });

  it('asks before deleting even with auto-approve on, and disables Undo after an unrelated edit', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('delete_items', { ids: ['a', 'b'] }, { id: 'call-delete' })], { stopReason: 'toolUse' }),
      reply('Deleted them.'),
    );
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('a'), fakeCanvasItem('b'), fakeCanvasItem('c')] });
    renderPanel(fake);

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-approve' }));
    sendMessage('Delete the first two');
    const card = await screen.findByRole('region', { name: 'Delete items' });
    expect(within(card).getByText('Inputs (2)')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Deleted them.')).toBeTruthy();
    expect(fake.state.items.map(item => item.id)).toEqual(['c']);
    expect(screen.getByText('Deleted 2 items')).toBeTruthy();
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect((undo as HTMLButtonElement).disabled).toBe(false);

    await act(async () => {
      fake.editCanvas([...fake.state.items, fakeCanvasItem('d')]);
    });
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('undoes a deletion from the card', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('delete_items', { ids: ['a'] }, { id: 'call-delete' })], { stopReason: 'toolUse' }),
      reply('Deleted it.'),
    );
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('a'), fakeCanvasItem('b')] });
    renderPanel(fake);

    sendMessage('Delete a');
    fireEvent.click(within(await screen.findByRole('region', { name: 'Delete items' })).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Deleted it.');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(fake.state.items.map(item => item.id)).toEqual(['a', 'b']);
    expect(screen.getByText('Undone')).toBeTruthy();
  });
});
