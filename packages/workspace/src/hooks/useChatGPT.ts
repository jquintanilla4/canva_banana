import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getDesktopBridge, type ChatGPTAction, type ChatGPTBridge, type ChatGPTIssue, type ChatGPTStatus } from '../services/runtimeConfig';
import type { CanvasAgentModelsState } from './useCanvasAgentModels';
import { isChatGPTModel } from '../services/openRouterChatService';

type AccountState = ChatGPTStatus & { pending?: ChatGPTAction; issue?: ChatGPTIssue };
const empty: AccountState = { active: null, accounts: [] };

const accountStore = (bridge?: ChatGPTBridge) => {
  let state = empty;
  const listeners = new Set<() => void>();
  const publish = (next: AccountState) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  const run = async (action: ChatGPTAction, id?: string) => {
    if (!bridge || (state.pending && action !== 'cancel')) return;
    publish({ ...state, pending: action, issue: undefined });
    try {
      const result = await bridge.account(action, id);
      if ('error' in result) publish({ ...state, ...result, pending: undefined, issue: result.error });
      else publish({ ...result, issue: result.warning });
    } catch {
      publish({ ...state, pending: undefined, issue: 'failed' });
    }
  };
  return {
    get: () => state,
    dismiss: () => publish({ ...state, firstLogin: false }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    run,
  };
};

const stores = new WeakMap<ChatGPTBridge, ReturnType<typeof accountStore>>();
const unavailable = accountStore();

export const useChatGPT = (enabled: boolean) => {
  const bridge = getDesktopBridge()?.chatGPT;
  if (bridge && !stores.has(bridge)) stores.set(bridge, accountStore(bridge));
  const store = (bridge && stores.get(bridge)) || unavailable;
  const state = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => {
    if (enabled && store.get() === empty) void store.run('status');
  }, [enabled, store]);
  return { ...state, bridge, run: store.run, dismiss: store.dismiss };
};

export const useChatGPTModels = (enabled: boolean, account: ReturnType<typeof useChatGPT>) => {
  const { active, bridge, pending, run } = account;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ account: string; models: CanvasAgentModelsState; issue?: ChatGPTIssue }>();
  const retry = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!enabled || !active || !bridge || pending) {
      setResult(undefined);
      return;
    }
    let current = true;
    const fail = (issue: ChatGPTIssue) => {
      if (current) setResult({ account: active, models: { status: 'error', list: null }, issue });
    };
    setResult(undefined);
    void bridge.models().then(response => {
      if ('error' in response) {
        if (response.error === 'revoked') return void run('status');
        return fail(response.error);
      }
      if (!current) return;
      const models = response.models.filter(item => isChatGPTModel(item.id)).map(item => ({
        ...item, inputPrice: null, outputPrice: null, contextLength: null, recommended: false,
      }));
      if (!models.length) return fail('noModels');
      setResult({ account: active, models: { status: 'ready', list: { models, defaultModelId: models[0].id } } });
    }).catch(() => fail('failed'));
    return () => { current = false; };
  }, [active, bridge, enabled, pending, revision, run]);
  const match = result?.account === active ? result : undefined;
  const models: CanvasAgentModelsState = match?.models ?? { status: 'loading', list: null };
  return { ...models, retry, issue: match?.issue, refreshIfStale: () => {} };
};
