import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { getCanvasAgentModels, loadCanvasAgentModels, resetCanvasAgentModels, subscribeToModels } from '../services/canvasAgent/openRouterCatalog';

export { resetCanvasAgentModels, type CanvasAgentModelsState } from '../services/canvasAgent/openRouterCatalog';

export const useCanvasAgentModels = (enabled: boolean) => {
  const current = useSyncExternalStore(subscribeToModels, getCanvasAgentModels);
  useEffect(() => {
    if (enabled) void loadCanvasAgentModels();
  }, [enabled]);
  const retry = useCallback(() => {
    if (getCanvasAgentModels().status === 'error') resetCanvasAgentModels();
    void loadCanvasAgentModels();
  }, []);
  const refreshIfStale = useCallback(() => { void loadCanvasAgentModels(); }, []);
  return { ...current, retry, refreshIfStale };
};
