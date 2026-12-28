import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost, fakeCanvasItem } from '../../test/fakeAgentHost';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const STORAGE_KEY = 'prompt-chat-history-v1';
const MESSAGE_LABEL = 'Message to the canvas assistant';

const typeInComposer = (text: string) => {
  const input = screen.getByLabelText(MESSAGE_LABEL) as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: text, selectionStart: text.length } });
  return input;
};

const sendMessage = (text: string) => {
  typeInComposer(text);
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

const lastUserContent = (callIndex: number) => {
  const users = (agentScript.calls[callIndex]?.messages ?? []).filter(message => message.role === 'user');
  return JSON.stringify(users.at(-1)?.content ?? '');
};

describe('PromptChatPanel prompting skills', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
    delete (window as unknown as { canvaBananaDesktop?: unknown }).canvaBananaDesktop;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('starts unchecked, does not open the $ menu, and ignores $ skills until ticked', async () => {
    agentScript.queue(reply('Plain answer.'));
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')] });
    render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} />);

    const checkbox = screen.getByRole('checkbox', { name: 'Skills' });
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    expect(checkbox.getAttribute('title')).toContain('$');

    typeInComposer('$');
    expect(screen.queryByRole('listbox', { name: 'Prompting skill commands' })).toBeNull();

    sendMessage('$kling-4.5 A lantern in the rain');
    expect(await screen.findByText('Plain answer.')).toBeTruthy();
    expect(lastUserContent(0)).not.toContain('Kling 4.5 Preview Prompting Skill');
  });

  it('opens an upward $ menu only when typing $, supports click and keyboard pick, injects invoked skills, and persists per chat', async () => {
    agentScript.queue(
      reply('Kling prompt ready.'),
      fauxAssistantMessage([fauxToolCall('load_prompt_skill', { skill: 'happywan' }, { id: 'call-hw' })], { stopReason: 'toolUse' }),
      reply('HappyWan prompt ready.'),
    );
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')] });
    render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Skills' }));
    expect(screen.getByRole('checkbox', { name: 'Skills' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByRole('listbox', { name: 'Prompting skill commands' })).toBeNull();

    const input = typeInComposer('$');
    expect(screen.getByRole('listbox', { name: 'Prompting skill commands' })).toBeTruthy();
    expect(screen.getByRole('option', { name: /\$kling-4\.5/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /\$seedance-2\.5/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /\$seedance-2\.6/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /\$happywan/ })).toBeTruthy();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Prompting skill commands' })).toBeNull();

    typeInComposer('$k');
    fireEvent.blur(input);
    expect(screen.queryByRole('listbox')).toBeNull();
    typeInComposer('$kl');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.click(screen.getByRole('option', { name: /\$kling-4\.5/ }));
    expect(input.value).toBe('$kling-4.5 ');
    expect(screen.queryByRole('listbox', { name: 'Prompting skill commands' })).toBeNull();

    typeInComposer('$kling-4.5 Rooftop chase at dawn');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Kling prompt ready.')).toBeTruthy();
    expect(lastUserContent(0)).toContain('Kling 4.5 Preview Prompting Skill');

    sendMessage('Use the HappyWan prompting skill');
    expect(await screen.findByText('HappyWan prompt ready.')).toBeTruthy();
    expect(screen.getByText('Loaded prompting skill')).toBeTruthy();

    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(stored.conversations[0].skillsEnabled).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.getByRole('checkbox', { name: 'Skills' }).getAttribute('aria-checked')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(await screen.findByText(/Rooftop chase at dawn/));
    expect(screen.getByRole('checkbox', { name: 'Skills' }).getAttribute('aria-checked')).toBe('true');
  });

  it('keeps prices literal and closes keyboard completion before a space', async () => {
    agentScript.queue(reply('Received.'));
    const fake = createFakeAgentHost();
    render(<PromptChatPanel isOpen onToggle={() => {}} agentHost={fake.host} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Skills' }));
    const input = typeInComposer('$');
    expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1].id);
    fireEvent.change(input, { target: { value: 'Try $ha for this', selectionStart: 7 } });
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(input.value).toBe('Try $happywan for this');
    expect(screen.queryByRole('listbox')).toBeNull();
    typeInComposer('budget $5');
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Received.')).toBeTruthy();
    expect(lastUserContent(0)).toContain('budget $5');
  });

  it('applies a toggle on the next send without changing a running request', async () => {
    const fake = createFakeAgentHost();
    render(<PromptChatPanel isOpen onToggle={() => {}} agentHost={fake.host} />);
    const toggle = screen.getByRole('checkbox', { name: 'Skills' });
    fireEvent.click(toggle);
    agentScript.queue(async () => {
      fireEvent.click(toggle);
      return fauxAssistantMessage([fauxToolCall('inspect_canvas', {}, { id: 'inspect' })], { stopReason: 'toolUse' });
    }, reply('First done.'), reply('Second done.'));
    sendMessage('$happywan describe the canvas');
    expect(await screen.findByText('First done.')).toBeTruthy();
    expect(lastUserContent(1)).toContain('HappyWan and HappyWan Prime Prompting Skill');
    sendMessage('$happywan again');
    expect(await screen.findByText('Second done.')).toBeTruthy();
    expect(lastUserContent(2)).not.toContain('HappyWan and HappyWan Prime Prompting Skill');
  });

  it('keeps an unsent skill command out of a new blind chat', async () => {
    const fake = createFakeAgentHost();
    const panel = (blindTestKey: string | null) => (
      <PromptChatPanel isOpen onToggle={() => {}} agentHost={fake.host} blindTestKey={blindTestKey} />
    );
    const view = render(panel(null));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Skills' }));
    const input = typeInComposer('$kl');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('$kling-4.5 ');
    view.rerender(panel('blind'));
    expect(input.value).toBe('');
    expect(screen.queryByRole('listbox')).toBeNull();
    view.rerender(panel(null));
    expect(input.value).toBe('$kling-4.5 ');
    view.rerender(panel('blind-send'));
    agentScript.queue(reply('Blind message sent.'));
    sendMessage('Only send this');
    expect(await screen.findByText('Blind message sent.')).toBeTruthy();
    view.rerender(panel(null));
    expect(input.value).toBe('$kling-4.5 ');
    view.rerender(panel('blind-again'));
    typeInComposer('Continue this draft');
    view.rerender(panel(null));
    expect(input.value).toBe('Continue this draft');
  });

  it('hides Skills and ignores $ commands during a blind test', async () => {
    agentScript.queue(reply('Blind reply.'));
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('existing')] });
    render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={fake.host} blindTestKey="blind-1" />);

    expect(screen.queryByRole('checkbox', { name: 'Skills' })).toBeNull();
    typeInComposer('$');
    expect(screen.queryByRole('listbox', { name: 'Prompting skill commands' })).toBeNull();

    sendMessage('$seedance-2.5 A runner in the rain');
    expect(await screen.findByText('Blind reply.')).toBeTruthy();
    expect(lastUserContent(0)).not.toContain('Seedance 2.5 Prompt Optimizer');
  });
});
