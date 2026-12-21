import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptChatPanel } from '../PromptChatPanel';
import { agentScript, reply } from '../../test/scriptedAgentStream';
import { createFakeAgentHost } from '../../test/fakeAgentHost';
import { resetCanvasAgentModels } from '../../hooks/useCanvasAgentModels';

vi.mock('../../services/canvasAgent/defaultStream', async () => {
  const { agentScript: script } = await import('../../test/scriptedAgentStream');
  return { createDefaultCanvasAgentStreamFn: () => script.streamFn };
});

const modelService = vi.hoisted(() => ({ fetchCanvasAgentModels: vi.fn() }));
vi.mock('../../services/canvasAgent/agentModels', () => modelService);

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
});
