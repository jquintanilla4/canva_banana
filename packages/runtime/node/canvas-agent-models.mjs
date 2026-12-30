export const CANVAS_AGENT_MODELS_PATH = '/api/canvas-agent/models';
export const DEFAULT_CANVAS_AGENT_MODEL_ID = 'deepseek/deepseek-v4.1-flash-1214';
export const RECOMMENDED_CANVAS_AGENT_MODEL_IDS = Object.freeze([
  DEFAULT_CANVAS_AGENT_MODEL_ID,
  'z-ai/glm-5.3-flash',
  'tencent/hy4-flash',
  'anthropic/claude-sonnet-5.5',
  'google/gemini-4-hydrogen',
]);

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1';
const CATALOG_TTL_MS = 60 * 60 * 1000;
const FAILED_RETRY_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const CHAT_ENDPOINT = '/api/v1/chat/completions';
const MAX_MODEL_ID_CHARS = 160;
const MAX_NAME_CHARS = 120;
const FALLBACK_CONTEXT_WINDOW = 128_000;
const FALLBACK_MAX_TOKENS = 16_384;
const TOKENS_PER_MILLION = 1_000_000;
const MODEL_ID_PATTERN = /^~?[a-z0-9][\w.-]*\/[\w.:-]+$/i;
const REASONING_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const OPEN_ENDED_LEVELS = new Set(['xhigh', 'max']);

export class CanvasAgentModelsUnavailableError extends Error {}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const stringList = (value) => (Array.isArray(value) ? value.filter(item => typeof item === 'string') : []);

export const isCanvasAgentModelId = (value) => typeof value === 'string'
  && value.length <= MAX_MODEL_ID_CHARS
  && MODEL_ID_PATTERN.test(value);

export const isAgentCapableModel = (entry) => {
  if (!isRecord(entry) || !isCanvasAgentModelId(entry.id) || !isRecord(entry.architecture)) return false;
  const inputs = stringList(entry.architecture.input_modalities);
  const outputs = stringList(entry.architecture.output_modalities);
  const endpoints = Array.isArray(entry.endpoints) ? stringList(entry.endpoints) : [CHAT_ENDPOINT];
  return inputs.includes('text')
    && inputs.includes('image')
    && outputs.includes('text')
    && stringList(entry.supported_parameters).includes('tools')
    && endpoints.includes(CHAT_ENDPOINT);
};

const pricePerMillion = (value) => {
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? Math.round(price * TOKENS_PER_MILLION * 10_000) / 10_000 : null;
};

const displayName = (entry) => (typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : entry.id).slice(0, MAX_NAME_CHARS);

export const toModelSummary = (entry) => ({
  id: entry.id,
  recommended: RECOMMENDED_CANVAS_AGENT_MODEL_IDS.includes(entry.id),
  name: displayName(entry),
  inputPrice: pricePerMillion(entry.pricing?.prompt),
  outputPrice: pricePerMillion(entry.pricing?.completion),
  contextLength: Number(entry.top_provider?.context_length || entry.context_length) || null,
});

const reasoningInfo = (entry) => (isRecord(entry.reasoning) ? entry.reasoning : {});

export const toThinkingLevelMap = (entry) => {
  const info = reasoningInfo(entry);
  const efforts = stringList(info.supported_efforts);
  const canTurnOff = info.mandatory !== true && (efforts.length === 0 || efforts.includes('none'));
  const levels = REASONING_LEVELS.map(level => {
    if (efforts.length > 0) return [level, efforts.includes(level) ? level : null];
    return OPEN_ENDED_LEVELS.has(level) ? [level, undefined] : [level, level];
  }).filter(([, value]) => value !== undefined);
  return { off: canTurnOff ? 'none' : null, ...Object.fromEntries(levels) };
};

const supportsReasoning = (entry) => stringList(entry.supported_parameters).includes('reasoning') || reasoningInfo(entry).mandatory === true;

const requiresReasoningContent = (entry) => supportsReasoning(entry) && /^~?deepseek\//.test(entry.id);

export const toGenericPiModel = (entry) => ({
  type: 'chat',
  id: entry.id,
  name: displayName(entry),
  api: 'openai-completions',
  baseUrl: OPENROUTER_API_URL,
  provider: 'openrouter',
  reasoning: supportsReasoning(entry),
  ...(supportsReasoning(entry) ? { thinkingLevelMap: toThinkingLevelMap(entry) } : {}),
  input: ['text', 'image'],
  cost: {
    input: pricePerMillion(entry.pricing?.prompt) ?? 0,
    output: pricePerMillion(entry.pricing?.completion) ?? 0,
    cacheRead: 0,
    cacheWrite: 0,
  },
  contextWindow: Number(entry.top_provider?.context_length || entry.context_length) || FALLBACK_CONTEXT_WINDOW,
  maxTokens: Number(entry.top_provider?.max_completion_tokens) || FALLBACK_MAX_TOKENS,
  compat: {
    supportsDeveloperRole: false,
    thinkingFormat: 'openrouter',
    supportsStrictMode: true,
    sendSessionAffinityHeaders: true,
    ...(requiresReasoningContent(entry) ? { requiresReasoningContentOnAssistantMessages: true } : {}),
  },
});

const fetchUserModels = async (fetchImpl, apiKey) => {
  const response = await fetchImpl(`${OPENROUTER_API_URL}/models/user`, {
    headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new CanvasAgentModelsUnavailableError(`OpenRouter model list failed with HTTP ${response.status}`);
  const body = await response.json();
  if (!isRecord(body) || !Array.isArray(body.data)) throw new CanvasAgentModelsUnavailableError('OpenRouter model list was malformed');
  const entries = new Map(body.data.filter(isAgentCapableModel).map(entry => [entry.id, entry]));
  if (entries.size === 0) throw new CanvasAgentModelsUnavailableError('OpenRouter listed no vision tool-calling models');
  return entries;
};

const recommendedRank = (id) => {
  const rank = RECOMMENDED_CANVAS_AGENT_MODEL_IDS.indexOf(id);
  return rank === -1 ? RECOMMENDED_CANVAS_AGENT_MODEL_IDS.length : rank;
};

const compareSummaries = (a, b) => recommendedRank(a.id) - recommendedRank(b.id) || a.name.localeCompare(b.name);

export const createCanvasAgentModelCatalog = ({ fetchImpl = fetch, now = Date.now } = {}) => {
  let cache = null;
  let pending = null;
  let latestKey = null;
  const failures = new Map();
  const recentlyFailed = (apiKey) => now() - (failures.get(apiKey) ?? -Infinity) < FAILED_RETRY_MS;
  const refresh = (apiKey) => {
    if (pending?.apiKey === apiKey) return pending.promise;
    const promise = fetchUserModels(fetchImpl, apiKey)
      .then(entries => {
        failures.delete(apiKey);
        if (apiKey === latestKey) cache = { apiKey, entries, loadedAt: now() };
        return entries;
      }, error => {
        failures.set(apiKey, now());
        throw error;
      })
      .finally(() => {
        if (pending?.promise === promise) pending = null;
      });
    pending = { apiKey, promise };
    return promise;
  };
  const entries = async (apiKey) => {
    latestKey = apiKey;
    const current = cache?.apiKey === apiKey ? cache : null;
    if (current) {
      if (now() - current.loadedAt >= CATALOG_TTL_MS && !recentlyFailed(apiKey)) refresh(apiKey).catch(() => {});
      return current.entries;
    }
    if (recentlyFailed(apiKey)) throw new CanvasAgentModelsUnavailableError('OpenRouter model list is unavailable');
    try {
      return await refresh(apiKey);
    } catch (error) {
      throw error instanceof CanvasAgentModelsUnavailableError ? error : new CanvasAgentModelsUnavailableError('OpenRouter model list is unavailable');
    }
  };
  return {
    list: async (apiKey) => {
      const models = [...(await entries(apiKey)).values()].map(toModelSummary).sort(compareSummaries);
      const defaultModelId = models.some(model => model.id === DEFAULT_CANVAS_AGENT_MODEL_ID) ? DEFAULT_CANVAS_AGENT_MODEL_ID : models[0]?.id ?? null;
      return { defaultModelId, models };
    },
    find: async (apiKey, modelId) => (isCanvasAgentModelId(modelId) ? (await entries(apiKey)).get(modelId) ?? null : null),
  };
};

export const handleCanvasAgentModels = async ({ response, env, corsHeaders, sendJson, catalog }) => {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    sendJson(response, 503, { detail: 'OPENROUTER_API_KEY must be set on the Node backend.' }, corsHeaders);
    return;
  }
  try {
    sendJson(response, 200, await catalog.list(apiKey), corsHeaders);
  } catch (error) {
    if (!(error instanceof CanvasAgentModelsUnavailableError)) throw error;
    sendJson(response, 503, { detail: 'The assistant model list is unavailable. Try again shortly.' }, corsHeaders);
  }
};
