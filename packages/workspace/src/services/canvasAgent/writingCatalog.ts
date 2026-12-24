import type { Translate } from '../../../../localization/index.mjs';
import { englishMessage } from '../../localization/uiMessage';
import { getDesktopBridge } from '../runtimeConfig';
import type { CanvasAgentModelList } from './agentModels';
import { getChatGPTAccount, type AccountState } from './chatGPTAccount';
import { deepSeekModels } from './deepSeek';
import { getCanvasAgentModels, loadCanvasAgentModels } from './openRouterCatalog';
import { describeWritingModel, isWritingModelId, writingProvider, type WritingProvider } from './writingModels';

export const createWritingCatalog = (openrouter: CanvasAgentModelList | null, account: Pick<AccountState, 'active' | 'pending' | 'catalog'>, t: Translate) => {
  const accountId = account.pending ? null : account.active;
  const lists = { openrouter, deepseek: deepSeekModels.list, chatgpt: account.catalog?.list ?? null };
  const chatGPTUnavailable = !getDesktopBridge()?.chatGPT ? t('chatGPT.desktop')
    : account.pending ? t('agent.model.loading')
      : !accountId ? t('nodes.write.chatGPTSignIn') : undefined;
  const chatGPTProblem = chatGPTUnavailable ?? (account.catalog?.issue ? t(`chatGPT.${account.catalog.issue}`)
    : !lists.chatgpt ? t('agent.model.loading') : undefined);
  const isMissing = (id: string) => {
    if (!isWritingModelId(id)) return true;
    const list = lists[writingProvider(id)];
    return list !== null && !list.models.some(model => model.id === id);
  };
  const problem = (id: string) => {
    if (isMissing(id)) return t('nodes.write.unknownModel');
    return writingProvider(id) === 'chatgpt' ? chatGPTProblem : undefined;
  };
  const describe = (id: string) => describeWritingModel(id, lists[writingProvider(id)], t);
  return { accountId, lists, chatGPTUnavailable, chatGPTProblem, isMissing, problem, describe, label: (id: string) => describe(id).label };
};

const currentCatalog = () => createWritingCatalog(getCanvasAgentModels().list, getChatGPTAccount().get(), englishMessage);

const loadWritingCatalog = async (provider: WritingProvider) => {
  if (provider === 'chatgpt') await getChatGPTAccount().ensureModels();
  if (provider === 'openrouter') await loadCanvasAgentModels();
  return currentCatalog();
};

type WritingSelection = { ok: true; id: string } | { ok: false; message: string; allowed: string[] };

export const resolveWritingModel = async (modelId: string): Promise<WritingSelection> => {
  const useDefault = modelId === 'chatgpt';
  const provider = useDefault ? 'chatgpt' : writingProvider(modelId);
  if (!useDefault && !isWritingModelId(modelId)) {
    return { ok: false, message: 'An aiText node uses language models, not image or video models. Use list_models for the writing provider.', allowed: [] };
  }
  const catalog = await loadWritingCatalog(provider);
  const list = catalog.lists[provider];
  const id = useDefault ? list?.defaultModelId : modelId;
  const issue = id ? catalog.problem(id) : catalog.chatGPTProblem;
  if (id && !issue) return { ok: true, id };
  return { ok: false, message: issue ?? englishMessage('nodes.write.unknownModel'), allowed: list?.models.map(model => model.id) ?? [] };
};

export const listWritingModels = async (provider: WritingProvider) => {
  const catalog = await loadWritingCatalog(provider);
  const list = catalog.lists[provider];
  if (!list) return { models: [], message: provider === 'chatgpt' ? catalog.chatGPTProblem : englishMessage('agent.model.loadFailed') };
  return { models: list.models.map(({ id, name }) => ({ id, label: name, ...(id === list.defaultModelId ? { default: true } : {}) })) };
};
