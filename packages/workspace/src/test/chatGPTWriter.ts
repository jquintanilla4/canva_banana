import { vi } from 'vitest';
import type { ChatGPTBridge } from '../services/runtimeConfig';

export const installChatGPTWriter = (initial: string | null = 'account-one') => {
  let active = initial;
  const account = vi.fn<ChatGPTBridge['account']>(async action => {
    if (action === 'logout') active = null;
    if (action === 'login') active = 'account-two';
    return { active, accounts: active ? [{ id: active, label: 'Sample account' }] : [] };
  });
  const models = vi.fn<ChatGPTBridge['models']>(async () => ({
    models: [{ id: 'chatgpt:example', name: 'Example GPT' }, { id: 'chatgpt:small', name: 'Example Mini' }],
  }));
  const stream = vi.fn<ChatGPTBridge['stream']>(async (_, send) => {
    send({ type: 'start' });
    send({ type: 'text_start', contentIndex: 0 });
    send({ type: 'text_delta', contentIndex: 0, delta: 'Rain at dusk' });
    send({ type: 'text_end', contentIndex: 0 });
    send({ type: 'done', reason: 'stop' });
    return 'done';
  });
  const chatGPT = { account, models, stream, usage: vi.fn(), stop: vi.fn() };
  window.canvaBananaDesktop = { chatGPT };
  return chatGPT;
};
