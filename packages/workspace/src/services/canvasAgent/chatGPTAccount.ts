import { getDesktopBridge, type ChatGPTAction, type ChatGPTBridge, type ChatGPTIssue, type ChatGPTStatus } from '../runtimeConfig';
import type { CanvasAgentModelsState } from './openRouterCatalog';
import { isChatGPTModel } from '../openRouterChatService';
import { MODEL_LIST_TTL_MS } from './agentModels';

type Catalog = CanvasAgentModelsState & { issue?: ChatGPTIssue };
export type AccountState = ChatGPTStatus & { catalog?: Catalog; pending?: ChatGPTAction; issue?: ChatGPTIssue };
const empty: AccountState = { active: null, accounts: [] };

const accountStore = (bridge?: ChatGPTBridge) => {
  let state = empty;
  const listeners = new Set<() => void>();
  const publish = (next: AccountState) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  let loading: Promise<void> | undefined;
  let loadedAt = 0;
  let checking: Promise<void> | undefined;
  const run = async (action: ChatGPTAction, id?: string) => {
    if (!bridge || (state.pending && action !== 'cancel')) return;
    loading = undefined;
    publish({ ...state, catalog: undefined, pending: action, issue: undefined });
    try {
      const result = await bridge.account(action, id);
      if ('error' in result) publish({ ...state, ...result, pending: undefined, issue: result.error });
      else publish({ ...result, issue: result.warning });
    } catch {
      publish({ ...state, pending: undefined, issue: 'failed' });
    }
  };
  const ensureStatus = () => {
    if (state === empty && bridge) checking = run('status').finally(() => { checking = undefined; });
    return checking;
  };
  const fetchModels = async (bridge: ChatGPTBridge) => {
    const request: Catalog = state.catalog?.status === 'ready' ? state.catalog : { status: 'loading', list: null };
    if (request !== state.catalog) publish({ ...state, catalog: request });
    const fail = (issue: ChatGPTIssue) => {
      if (request.status === 'ready' && issue === 'failed') return;
      if (state.catalog === request) publish({ ...state, catalog: { status: 'error', list: null, issue } });
    };
    try {
      const response = await bridge.models();
      if (state.catalog !== request) return;
      if ('error' in response) {
        if (response.error === 'revoked') return run('status');
        return fail(response.error);
      }
      const models = response.models.filter(item => isChatGPTModel(item.id)).map(item => ({
        ...item, inputPrice: null, outputPrice: null, contextLength: null, recommended: false,
      }));
      if (!models.length) return fail('noModels');
      loadedAt = Date.now();
      publish({ ...state, catalog: { status: 'ready', list: { models, defaultModelId: models[0].id } } });
    } catch {
      fail('failed');
    }
  };
  const ensureModels = async () => {
    await ensureStatus();
    const stale = state.catalog?.status !== 'ready' || Date.now() - loadedAt >= MODEL_LIST_TTL_MS;
    if (bridge && state.active && !state.pending && stale) {
      loading ??= fetchModels(bridge);
      const request = loading;
      await request;
      if (request === loading) loading = undefined;
    }
    return state;
  };
  return {
    ensureStatus,
    ensureModels,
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

export const getChatGPTAccount = (bridge = getDesktopBridge()?.chatGPT) => {
  if (bridge && !stores.has(bridge)) stores.set(bridge, accountStore(bridge));
  return (bridge && stores.get(bridge)) || unavailable;
};
