import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { PROVIDER_UNREACHABLE } from '../../services/canvasAgent/proxyStream';
import { agentScript, lastUserText, never, reply } from '../../test/scriptedAgentStream';
import type { CanvasAgentHost } from '../../services/canvasAgent/types';
import { createFakeAgentHost, fakeCanvasItem } from '../../test/fakeAgentHost';
import type { CanvasImage } from '../../types';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const createHost = (items: CanvasImage[] = []): CanvasAgentHost => createFakeAgentHost({ items }).host;

const renderHarness = ({ isSuppressed = false, initialOpen = false, host = createHost() } = {}) => {
  const Harness = () => {
    const [isOpen, setIsOpen] = useState(initialOpen);
    return <PromptChatPanel isOpen={isOpen} isSuppressed={isSuppressed} onToggle={() => setIsOpen(open => !open)} agentHost={host} />;
  };
  return render(<Harness />);
};

const MESSAGE_LABEL = 'Message to the canvas assistant';
const INTRO = 'Ask me to find, arrange, generate, or edit things on your canvas.';

const sendMessage = (text: string) => {
  fireEvent.change(screen.getByLabelText(MESSAGE_LABEL), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

describe('PromptChatPanel', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
    delete (window as unknown as { canvaBananaDesktop?: unknown }).canvaBananaDesktop;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens and closes from the robot button', () => {
    renderHarness();
    const toggleButton = screen.getByRole('button', { name: 'Open canvas assistant' });

    expect(toggleButton.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByLabelText(MESSAGE_LABEL)).toBeNull();
    fireEvent.click(toggleButton);
    expect(screen.getByRole('button', { name: 'Close canvas assistant' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close canvas assistant' }));
    expect(screen.queryByLabelText(MESSAGE_LABEL)).toBeNull();
  });

  it('hides the toggle and panel while a blocking overlay is active', () => {
    renderHarness({ isSuppressed: true, initialOpen: true });

    expect(screen.queryByRole('button', { name: 'Open canvas assistant' })).toBeNull();
    expect(screen.queryByRole('complementary', { hidden: true })).toBeNull();
    expect(screen.getByRole('log')).toBeTruthy();
  });

  it('keeps the open toggle position clamped to the viewport', () => {
    renderHarness({ initialOpen: true });

    expect(screen.getByRole('button', { name: 'Close canvas assistant' }).style.left).toContain('min(');
  });

  it('centers the intro in an empty transcript', () => {
    renderHarness({ initialOpen: true });

    const intro = screen.getByText(INTRO);
    expect(intro.parentElement?.classList.contains('justify-center')).toBe(true);
  });

  it('runs tools across several steps in one reply and renders markdown', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('inspect_canvas', {}, { id: 'call-1' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('list_items', { limit: 5 }, { id: 'call-2' })], { stopReason: 'toolUse' }),
      reply('You have **one** image:\n\n- a red chair'),
    );
    renderHarness({ initialOpen: true, host: createHost([fakeCanvasItem('img-1', { prompt: 'a red chair' })]) });

    sendMessage('What is on my canvas?');

    expect(await screen.findByText('one')).toBeTruthy();
    expect(screen.getByText('a red chair')).toBeTruthy();
    expect(screen.getByText('Checked the canvas')).toBeTruthy();
    expect(screen.getByText('Looked through canvas items')).toBeTruthy();
    expect(agentScript.calls).toHaveLength(3);
    const toolResult = agentScript.calls[2].messages.find(message => message.role === 'toolResult' && message.toolName === 'list_items');
    expect(JSON.stringify(toolResult)).toContain('img-1');
  });

  it('blocks tools past the per-message cap and lets the model wrap up', async () => {
    const toolTurn = (index: number) => fauxAssistantMessage([fauxToolCall('inspect_canvas', {}, { id: `call-${index}` })], { stopReason: 'toolUse' });
    agentScript.queue(...Array.from({ length: 25 }, (_, index) => toolTurn(index)), reply('I checked 24 times and stopped there.'));
    renderHarness({ initialOpen: true });

    sendMessage('Loop forever');

    expect(await screen.findByText('I checked 24 times and stopped there.')).toBeTruthy();
    expect(agentScript.calls).toHaveLength(26);
    expect(JSON.stringify(agentScript.calls[25].messages.at(-1))).toContain('tool_limit');
  });

  it('ends the run when the model keeps calling tools past the cap', async () => {
    const toolTurn = (index: number) => fauxAssistantMessage([fauxToolCall('inspect_canvas', {}, { id: `call-${index}` })], { stopReason: 'toolUse' });
    agentScript.queue(...Array.from({ length: 40 }, (_, index) => toolTurn(index)));
    renderHarness({ initialOpen: true });

    sendMessage('Loop forever');

    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy());
    expect(agentScript.calls).toHaveLength(26);
  });

  it('writes a prompt and lets the user restore the previous text', async () => {
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('set_prompt', { text: 'a lighthouse at dusk, long exposure' }, { id: 'call-1' })], { stopReason: 'toolUse' }),
      reply('Done.'),
    );
    const fake = createFakeAgentHost({ prompt: 'a lighthouse' });
    renderHarness({ initialOpen: true, host: fake.host });

    sendMessage('Make my prompt better');

    expect(await screen.findByText('a lighthouse at dusk, long exposure')).toBeTruthy();
    expect(fake.state.prompt).toBe('a lighthouse at dusk, long exposure');
    fireEvent.click(screen.getByRole('button', { name: 'Restore previous' }));
    expect(fake.state.prompt).toBe('a lighthouse');
    expect(screen.getByText('Previous prompt restored')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use prompt' }));
    expect(fake.state.prompt).toBe('a lighthouse at dusk, long exposure');
  });

  it('stops a running reply and lets the user send again', async () => {
    agentScript.queue(() => never(), reply('Second reply'));
    renderHarness({ initialOpen: true });

    sendMessage('First');
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));

    expect(await screen.findByText('Stopped.')).toBeTruthy();
    sendMessage('Second');
    expect(await screen.findByText('Second reply')).toBeTruthy();
  });

  it('lets a new chat send right after abandoning a pending reply', async () => {
    agentScript.queue(() => never(), reply('Fresh reply'));
    renderHarness({ initialOpen: true });

    sendMessage('First pending request');
    await waitFor(() => expect(agentScript.calls).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    fireEvent.change(screen.getByLabelText(MESSAGE_LABEL), { target: { value: 'Fresh request' } });
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Fresh reply')).toBeTruthy();
    expect(lastUserText(agentScript.calls[1])).toBe('Fresh request');
    expect(agentScript.calls[1].messages.some(message => message.role === 'user' && JSON.stringify(message).includes('First pending request'))).toBe(false);
  });

  it('says when the assistant could not connect, without the raw code', async () => {
    agentScript.queue(fauxAssistantMessage('', { stopReason: 'error', errorMessage: PROVIDER_UNREACHABLE }));
    renderHarness({ initialOpen: true });
    sendMessage('Hello');
    await waitFor(() => expect(screen.getByText(/couldn't connect to OpenRouter after several tries/)).toBeTruthy());
    expect(screen.queryByText(new RegExp(PROVIDER_UNREACHABLE))).toBeNull();
  });

  it('shows the error when the assistant cannot answer', async () => {
    agentScript.queue(fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'OpenRouter is not configured.' }));
    renderHarness({ initialOpen: true });

    sendMessage('Hello');

    expect(await screen.findByText("The assistant couldn't finish: OpenRouter is not configured.")).toBeTruthy();
  });

  it('does not render markdown images from assistant replies', async () => {
    agentScript.queue(reply('Useful text\n\n![hidden beacon](http://127.0.0.1/private.png)'));
    renderHarness({ initialOpen: true });

    sendMessage('Improve this prompt');

    expect(await screen.findByText('Useful text')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('opens assistant markdown links outside the app window', async () => {
    agentScript.queue(reply('[Reference](https://example.com/prompt-guide)'));
    renderHarness({ initialOpen: true });

    sendMessage('Improve this prompt');

    const link = await screen.findByRole('link', { name: 'Reference' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('copies an assistant reply', async () => {
    agentScript.queue(reply('Improved prompt text'));
    renderHarness({ initialOpen: true });

    sendMessage('Improve this prompt');
    await screen.findByText('Improved prompt text');
    fireEvent.click(screen.getByRole('button', { name: 'Copy reply' }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith('Improved prompt text'));
  });

  it('rejects oversized drafts before adding them to the transcript', async () => {
    renderHarness({ initialOpen: true });

    const textarea = screen.getByLabelText(MESSAGE_LABEL) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'x'.repeat(12001) } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(/12,000 characters or fewer/)).toBeTruthy();
    expect(agentScript.calls).toHaveLength(0);
    expect(textarea.value).toHaveLength(12001);
  });

  it('does not submit while IME composition is active', () => {
    renderHarness({ initialOpen: true });

    const textarea = screen.getByLabelText(MESSAGE_LABEL);
    fireEvent.change(textarea, { target: { value: '入力中' } });
    const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    Object.defineProperty(composingEnter, 'isComposing', { value: true });
    fireEvent(textarea, composingEnter);

    expect(agentScript.calls).toHaveLength(0);
  });
});
