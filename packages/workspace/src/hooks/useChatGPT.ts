import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { getDesktopBridge } from '../services/runtimeConfig';
import { getChatGPTAccount } from '../services/canvasAgent/chatGPTAccount';

export const useChatGPT = (enabled: boolean) => {
  const bridge = getDesktopBridge()?.chatGPT;
  const store = getChatGPTAccount(bridge);
  const state = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => {
    if (enabled) void store.ensureStatus();
  }, [enabled, store]);
  return { ...state, bridge, ensureModels: store.ensureModels, run: store.run, dismiss: store.dismiss };
};

export const useChatGPTModels = (enabled: boolean, account: ReturnType<typeof useChatGPT>) => {
  const { active, pending, catalog, ensureModels } = account;
  useEffect(() => {
    if (enabled && active && !pending) void ensureModels();
  }, [active, enabled, pending, ensureModels]);
  return useMemo(() => ({
    ...(catalog ?? { status: 'loading' as const, list: null }),
    issue: catalog?.issue,
    retry: () => { void ensureModels(); },
    refreshIfStale: () => { if (catalog?.status === 'ready') void ensureModels(); },
  }), [catalog, ensureModels]);
};
