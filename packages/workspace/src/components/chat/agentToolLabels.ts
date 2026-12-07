import type { Translate } from '../../../../localization/index.mjs';

type TranslationKey = Parameters<Translate>[0];

const TOOL_LABEL_KEYS: Record<string, TranslationKey> = {
  inspect_canvas: 'agent.tool.inspect_canvas',
  list_items: 'agent.tool.list_items',
  list_models: 'agent.tool.list_models',
  list_jobs: 'agent.tool.list_jobs',
  select_items: 'agent.tool.select_items',
  set_prompt: 'agent.tool.set_prompt',
  get_generation_settings: 'agent.tool.get_generation_settings',
  set_generation_settings: 'agent.tool.set_generation_settings',
};

export const getToolLabel = (name: string, t: Translate): string => {
  const key = TOOL_LABEL_KEYS[name];
  return key ? t(key) : t('agent.tool.generic', { name });
};
