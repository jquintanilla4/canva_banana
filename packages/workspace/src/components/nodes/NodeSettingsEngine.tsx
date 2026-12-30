import { memo, useLayoutEffect } from 'react';
import { useNodeFalSettings, type UseNodeFalSettingsArgs, type UseNodeFalSettingsResult } from '../../hooks/useNodeFalSettings';

type NodeSettingsEngineProps = UseNodeFalSettingsArgs & { onUpdate: (settings: UseNodeFalSettingsResult | null) => void };

export const NodeSettingsEngine = memo(({ onUpdate, ...args }: NodeSettingsEngineProps) => {
  const settings = useNodeFalSettings(args);
  useLayoutEffect(() => onUpdate(settings));
  useLayoutEffect(() => () => onUpdate(null), [onUpdate]);
  return null;
});
NodeSettingsEngine.displayName = 'NodeSettingsEngine';
