import { fetchCanvasAgentModels, MODEL_LIST_TTL_MS, type CanvasAgentModelList } from './agentModels';

export type CanvasAgentModelsState =
  | { status: 'idle' | 'loading' | 'error'; list: null }
  | { status: 'ready'; list: CanvasAgentModelList };

let state: CanvasAgentModelsState = { status: 'idle', list: null };
let loadedAt = 0;
let pending: Promise<CanvasAgentModelsState> | undefined;
const listeners = new Set<() => void>();

const setState = (next: CanvasAgentModelsState) => {
  state = next;
  listeners.forEach(listener => listener());
};

export const subscribeToModels = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getCanvasAgentModels = () => state;

export const loadCanvasAgentModels = (): Promise<CanvasAgentModelsState> => {
  if (pending) return pending;
  if (state.status === 'ready' && Date.now() - loadedAt < MODEL_LIST_TTL_MS) return Promise.resolve(state);
  if (state.status !== 'ready') setState({ status: 'loading', list: null });
  const request = fetchCanvasAgentModels().then(list => list.models.length ? list : null).catch(() => null).then(list => {
    if (request === pending) {
      pending = undefined;
      loadedAt = Date.now();
      if (list) setState({ status: 'ready', list });
      else if (state.status !== 'ready') setState({ status: 'error', list: null });
    }
    return state;
  });
  pending = request;
  return request;
};

export const resetCanvasAgentModels = () => {
  loadedAt = 0;
  pending = undefined;
  setState({ status: 'idle', list: null });
};
