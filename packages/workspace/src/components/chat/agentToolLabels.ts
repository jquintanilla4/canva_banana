import type { Translate } from '../../../../localization/index.mjs';

type TranslationKey = Parameters<Translate>[0];

const TOOL_LABEL_KEYS: Record<string, TranslationKey> = {
  inspect_canvas: 'agent.tool.inspect_canvas',
  list_items: 'agent.tool.list_items',
  list_models: 'agent.tool.list_models',
  list_jobs: 'agent.tool.list_jobs',
};

export const getToolLabel = (name: string, t: Translate): string => {
  const key = TOOL_LABEL_KEYS[name];
  return key ? t(key) : t('agent.tool.generic', { name });
};
