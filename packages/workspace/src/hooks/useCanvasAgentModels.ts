import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { fetchCanvasAgentModels, type CanvasAgentModelList } from '../services/canvasAgent/agentModels';

const MODEL_LIST_TTL_MS = 60 * 60 * 1000;

export type CanvasAgentModelsState =
  | { status: 'idle' | 'loading' | 'error'; list: null }
  | { status: 'ready'; list: CanvasAgentModelList };

let state: CanvasAgentModelsState = { status: 'idle', list: null };
let loadedAt = 0;
let refreshing = false;
const listeners = new Set<() => void>();

const setState = (next: CanvasAgentModelsState) => {
  state = next;
  listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const getState = () => state;

const refreshReadyList = async () => {
  if (refreshing) return;
  refreshing = true;
  try {
    const list = await fetchCanvasAgentModels();
    loadedAt = Date.now();
    if (list.models.length > 0) setState({ status: 'ready', list });
  } catch {
    loadedAt = Date.now();
  } finally {
    refreshing = false;
  }
};

export const loadCanvasAgentModels = async () => {
  if (state.status === 'loading') return;
  if (state.status === 'ready') {
    if (Date.now() - loadedAt >= MODEL_LIST_TTL_MS) await refreshReadyList();
    return;
  }
  setState({ status: 'loading', list: null });
  try {
    const list = await fetchCanvasAgentModels();
    loadedAt = Date.now();
    setState(list.models.length > 0 ? { status: 'ready', list } : { status: 'error', list: null });
  } catch {
    setState({ status: 'error', list: null });
  }
};

export const resetCanvasAgentModels = () => {
  loadedAt = 0;
  refreshing = false;
  setState({ status: 'idle', list: null });
};

export const useCanvasAgentModels = (enabled: boolean) => {
  const current = useSyncExternalStore(subscribe, getState);
  useEffect(() => {
    if (enabled) void loadCanvasAgentModels();
  }, [enabled]);
  const retry = useCallback(() => {
    if (getState().status === 'error') resetCanvasAgentModels();
    void loadCanvasAgentModels();
  }, []);
  const refreshIfStale = useCallback(() => { void loadCanvasAgentModels(); }, []);
  return { ...current, retry, refreshIfStale };
};
