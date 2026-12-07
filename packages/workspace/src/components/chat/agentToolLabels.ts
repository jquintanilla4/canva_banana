import type { Translate } from '../../../../localization/index.mjs';

import type { ToolEntry } from '../../services/canvasAgent/transcriptTypes';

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
  generate_image: 'agent.tool.generate_image',
  edit_image: 'agent.tool.edit_image',
};

const RUNNING_LABEL_KEYS: Record<string, TranslationKey> = {
  generate_image: 'agent.tool.running.generate_image',
  edit_image: 'agent.tool.running.edit_image',
};

const APPROVAL_TITLE_KEYS: Record<string, TranslationKey> = {
  generate_image: 'agent.approval.title.generate_image',
  edit_image: 'agent.approval.title.edit_image',
};

export const getApprovalTitle = (name: string, t: Translate): string => {
  const key = APPROVAL_TITLE_KEYS[name];
  return key ? t(key) : t('agent.approval.title.generic', { name });
};

export const getToolLabel = (name: string, t: Translate, status: ToolEntry['status'] = 'done'): string => {
  const runningKey = RUNNING_LABEL_KEYS[name];
  if (status === 'running' && runningKey) return t(runningKey);
  if (status !== 'done' && status !== 'running' && APPROVAL_TITLE_KEYS[name]) return getApprovalTitle(name, t);
  const key = TOOL_LABEL_KEYS[name];
  return key ? t(key) : t('agent.tool.generic', { name });
};
