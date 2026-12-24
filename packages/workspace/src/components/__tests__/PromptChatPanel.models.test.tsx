import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { ChatGPTAccount } from '../chat/ChatGPTAccount';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost } from '../../test/fakeAgentHost';
import { resetCanvasAgentModels } from '../../hooks/useCanvasAgentModels';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const modelService = vi.hoisted(() => ({ fetchCanvasAgentModels: vi.fn() }));
vi.mock(import('../../services/canvasAgent/agentModels'), async original => ({ ...await original(), ...modelService }));

const MODEL_LIST = {
  defaultModelId: 'deepseek/deepseek-v4.1-flash-1214',
  models: [
    { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek: DeepSeek V4.1 Flash 1214', recommended: true, inputPrice: 0.05, outputPrice: 0.48, contextLength: 1048576 },
    { id: 'anthropic/claude-haiku-5.5', name: 'Anthropic: Claude Haiku 5.5', recommended: false, inputPrice: 0.1, outputPrice: 0.5, contextLength: 1000000 },
    { id: 'vendor/free-vision', name: 'Vendor: Free Vision', recommended: false, inputPrice: 0, outputPrice: 0, contextLength: 32000 },
  ],
};

const renderPanel = () => render(<PromptChatPanel isOpen isSuppressed={false} onToggle={() => {}} agentHost={createFakeAgentHost().host} />);

const sendMessage = (text: string) => {
  fireEvent.change(screen.getByLabelText('Message to the canvas assistant'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

describe('PromptChatPanel model picker', () => {
  beforeEach(() => {
    agentScript.reset();
    window.localStorage.clear();
    resetCanvasAgentModels();
    modelService.fetchCanvasAgentModels.mockReset();
  });

  afterEach(() => {
    cleanup();
    delete window.canvaBananaDesktop;
  });

  it('defaults to DeepSeek V4.1 Flash 1214 and sends with a model found by search', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    agentScript.queue(reply('first'), reply('second'));
    renderPanel();

    const picker = await screen.findByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(picker.textContent).toBe('DeepSeek V4.1 Flash 1214'));
    sendMessage('Hello');
    expect(await screen.findByText('first')).toBeTruthy();

    fireEvent.click(picker);
    const dialog = screen.getByRole('dialog', { name: 'Assistant model' });
    expect(within(dialog).getByText('$0.05 / $0.48')).toBeTruthy();
    expect(within(dialog).getByText('Free')).toBeTruthy();
    expect(within(dialog).getByText('$0.10 / $0.50')).toBeTruthy();
    const options = within(dialog).getAllByRole('option');
    expect(within(options[0]).getByText('Recommended')).toBeTruthy();
    expect(within(options[1]).queryByText('Recommended')).toBeNull();
    const search = within(dialog).getByRole('combobox', { name: 'Search models' });
    fireEvent.change(search, { target: { value: 'haiku' } });
    expect(within(dialog).getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(picker.textContent).toBe('Claude Haiku 5.5');
    sendMessage('Again');
    expect(await screen.findByText('second')).toBeTruthy();
    expect(agentScript.modelIds).toEqual(['deepseek/deepseek-v4.1-flash-1214', 'anthropic/claude-haiku-5.5']);
  });

  it('keeps direct DeepSeek separate from OpenRouter DeepSeek and restores it in saved chats on the web', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    agentScript.queue(reply('Direct reply'), reply('Routed reply'));
    const panel = renderPanel();
    const provider = (name: string) => screen.getByRole('button', { name });
    expect(provider('OpenRouter').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'ChatGPT' })).toBeNull();
    fireEvent.click(provider('DeepSeek'));
    expect(provider('Assistant model').textContent).toBe('DeepSeek V4.1 Flash');
    sendMessage('Show my canvas');
    expect(await screen.findByText('Direct reply')).toBeTruthy();
    panel.unmount();
    renderPanel();
    expect(provider('DeepSeek').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(provider('OpenRouter'));
    fireEvent.click(provider('History'));
    fireEvent.click(await screen.findByText('Show my canvas'));
    expect(provider('DeepSeek').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Direct reply')).toBeTruthy();
    fireEvent.click(provider('OpenRouter'));
    sendMessage('Continue');
    expect(await screen.findByText('Routed reply')).toBeTruthy();
    expect(agentScript.modelIds).toEqual(['deepseek-flash', MODEL_LIST.defaultModelId]);
  });

  it('can start directly without loading OpenRouter and stays on DeepSeek when its key is missing', async () => {
    window.localStorage.setItem('assistant-model', 'deepseek:deepseek-flash');
    agentScript.queue(fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'deepseek:missing_key' }));
    renderPanel();
    sendMessage('Hello');
    expect(await screen.findByText(/Add a DeepSeek API key/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'DeepSeek' }).getAttribute('aria-pressed')).toBe('true');
    expect(modelService.fetchCanvasAgentModels).not.toHaveBeenCalled();
    expect(agentScript.modelIds).toEqual(['deepseek-flash']);
  });

  it('moves a chat off a model that is no longer offered', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    window.localStorage.setItem('prompt-chat-history-v1', JSON.stringify({
      conversations: [{ id: 'old', title: 'Old chat', model: 'google/gemini-3.5-flash', messages: [{ role: 'user', content: 'hi' }], createdAt: 1, updatedAt: 1 }],
      folders: [],
    }));
    agentScript.queue(reply('ok'));
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(await screen.findByText('Old chat'));
    const picker = screen.getByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(picker.textContent).toBe('DeepSeek V4.1 Flash 1214'));
    sendMessage('Continue');
    expect(await screen.findByText('ok')).toBeTruthy();
    expect(agentScript.modelIds).toEqual(['deepseek/deepseek-v4.1-flash-1214']);
  });

  it('ignores Enter while an input method is composing and returns focus on Escape', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    renderPanel();
    const picker = await screen.findByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(picker.textContent).toBe('DeepSeek V4.1 Flash 1214'));

    fireEvent.click(picker);
    const search = screen.getByRole('combobox', { name: 'Search models' });
    await waitFor(() => expect(document.activeElement).toBe(search));
    fireEvent.change(search, { target: { value: 'haiku' } });
    fireEvent.keyDown(search, { key: 'Enter', isComposing: true });
    expect(screen.getByRole('dialog', { name: 'Assistant model' })).toBeTruthy();
    expect(picker.textContent).toBe('DeepSeek V4.1 Flash 1214');

    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(picker);
  });

  it('refreshes the model list after an hour while keeping the current one', async () => {
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    modelService.fetchCanvasAgentModels
      .mockResolvedValueOnce(MODEL_LIST)
      .mockResolvedValueOnce({ ...MODEL_LIST, models: [...MODEL_LIST.models, { id: 'vendor/new-model', name: 'Vendor: New Model', recommended: false, inputPrice: 1, outputPrice: 2, contextLength: 1000 }] });
    renderPanel();
    const picker = await screen.findByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(picker.textContent).toBe('DeepSeek V4.1 Flash 1214'));

    fireEvent.click(picker);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    fireEvent.click(picker);
    expect(modelService.fetchCanvasAgentModels).toHaveBeenCalledTimes(1);

    now.mockReturnValue(start + 60 * 60 * 1000 + 1);
    fireEvent.click(picker);
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(4));
    expect(modelService.fetchCanvasAgentModels).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it('offers a retry when the model list cannot load', async () => {
    modelService.fetchCanvasAgentModels.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(MODEL_LIST);
    renderPanel();

    const picker = await screen.findByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(modelService.fetchCanvasAgentModels).toHaveBeenCalledTimes(1));
    fireEvent.click(picker);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Search models' })).toBeTruthy());
    expect(modelService.fetchCanvasAgentModels).toHaveBeenCalledTimes(2);
  });

  it('remembers each provider’s selected model when switching back and forth', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    const account = vi.fn(async (action: string) => action === 'login'
      ? { active: 'acct', accounts: [{ id: 'acct', label: 'Example' }] }
      : { active: null, accounts: [] });
    const models = vi.fn(async () => ({ models: [
      { id: 'chatgpt:example', name: 'Example GPT' },
      { id: 'chatgpt:small', name: 'Example Mini' },
    ] }));
    window.canvaBananaDesktop = { chatGPT: { account, models, usage: vi.fn(), stream: vi.fn(), stop: vi.fn() } };
    agentScript.queue(reply('From ChatGPT'), reply('From OpenRouter'));
    renderPanel();
    const select = () => screen.getByRole('button', { name: 'Assistant model' });
    await waitFor(() => expect(select().textContent).toContain('DeepSeek V4'));
    fireEvent.click(select());
    fireEvent.click(screen.getByText('Anthropic: Claude Haiku 5.5'));
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    fireEvent.click(await screen.findByText('Continue with ChatGPT'));
    await waitFor(() => expect(select().textContent).toBe('Example GPT'));
    expect(account).toHaveBeenCalledWith('login', undefined);
    expect(screen.getByText('Manage usage')).toBeTruthy();
    fireEvent.click(select());
    fireEvent.click(screen.getByText('Example Mini'));
    sendMessage('Hello');
    expect(await screen.findByText('From ChatGPT')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'OpenRouter' }));
    expect(select().textContent).toBe('Claude Haiku 5.5');
    sendMessage('Hi');
    expect(await screen.findByText('From OpenRouter')).toBeTruthy();
    expect(agentScript.modelIds).toEqual(['small', 'anthropic/claude-haiku-5.5']);
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    await waitFor(() => expect(select().textContent).toBe('Example Mini'));
  });

  it('expires pending approvals as soon as account switching starts in settings', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    const account = vi.fn(async (action: string) => action === 'login'
      ? new Promise<never>(() => {})
      : { active: 'acct', accounts: [{ id: 'acct', label: 'Example' }] });
    const models = vi.fn(async () => ({ models: [{ id: 'chatgpt:example', name: 'Example GPT' }] }));
    window.canvaBananaDesktop = { chatGPT: { account, models, usage: vi.fn(), stream: vi.fn(), stop: vi.fn() } };
    const continuation = vi.fn(async () => reply('Unexpected continuation'));
    agentScript.queue(
      fauxAssistantMessage([fauxToolCall('generate_image', { prompt: 'a kite' })], { stopReason: 'toolUse' }),
      async (_, signal) => signal?.aborted ? reply('') : continuation(),
    );
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    await screen.findByText('Example GPT');
    sendMessage('Make a kite');
    await screen.findByRole('button', { name: 'Approve' });
    render(<ChatGPTAccount settings />);
    fireEvent.click(screen.getByText('Switch account'));
    fireEvent.click(screen.getByText('Continue with ChatGPT'));
    expect(await screen.findByText('Stopped.')).toBeTruthy();
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(continuation).not.toHaveBeenCalled();
  });

  it.each(['models', 'stream'])('returns to sign-in when the session is revoked during %s', async phase => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    const accounts = [{ id: 'acct', label: 'Example' }];
    const account = vi.fn().mockResolvedValueOnce({ active: 'acct', accounts }).mockResolvedValue({ active: null, accounts });
    const models = vi.fn().mockResolvedValue(phase === 'models'
      ? { error: 'revoked' }
      : { models: [{ id: 'chatgpt:example', name: 'Example GPT' }] });
    window.canvaBananaDesktop = { chatGPT: { account, models, usage: vi.fn(), stream: vi.fn(), stop: vi.fn() } };
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    if (phase === 'stream') {
      await screen.findByText('Example GPT');
      agentScript.queue(fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'chatgpt:revoked' }));
      sendMessage('Hello');
      expect(await screen.findByText(/ChatGPT session has ended/)).toBeTruthy();
    }
    expect(await screen.findByText('Continue with ChatGPT')).toBeTruthy();
    expect(screen.queryByText('Manage usage')).toBeNull();
    expect(models).toHaveBeenCalledTimes(1);
  });

  it('updates account status even if the user switches providers during refresh', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    const accounts = [{ id: 'acct', label: 'Example' }];
    const account = vi.fn().mockResolvedValueOnce({ active: 'acct', accounts }).mockResolvedValue({ active: null, accounts });
    let revoke!: () => void;
    const models = vi.fn(() => new Promise<{ error: 'revoked' }>(resolve => {
      revoke = () => resolve({ error: 'revoked' });
    }));
    window.canvaBananaDesktop = { chatGPT: { account, models, usage: vi.fn(), stream: vi.fn(), stop: vi.fn() } };
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    await waitFor(() => expect(models).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'OpenRouter' }));
    revoke();
    await waitFor(() => expect(account).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    expect(await screen.findByText('Continue with ChatGPT')).toBeTruthy();
    expect(models).toHaveBeenCalledTimes(1);
  });

  it('keeps ChatGPT selected and refuses to send through OpenRouter on failed login', async () => {
    modelService.fetchCanvasAgentModels.mockResolvedValue(MODEL_LIST);
    const account = vi.fn(async (action: string) => action === 'login'
      ? { error: 'denied' as const }
      : { active: null, accounts: [] });
    window.canvaBananaDesktop = { chatGPT: { account, models: vi.fn(), usage: vi.fn(), stream: vi.fn(), stop: vi.fn() } };
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }));
    fireEvent.click(await screen.findByText('Continue with ChatGPT'));
    expect((await screen.findByRole('alert')).textContent).toContain('plan access');
    const input = screen.getByLabelText('Message to the canvas assistant');
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(agentScript.modelIds).toEqual([]);
    expect(screen.getByRole('button', { name: 'ChatGPT' }).getAttribute('aria-pressed')).toBe('true');
  });
});
