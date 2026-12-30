import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeaders } from '../secureBackendService';
import { workspaceFetch } from '../workspaceSession';
import { isCanvasAgentModelId, type CanvasAgentModelId } from '../openRouterChatService';

export const CANVAS_AGENT_MODELS_PATH = '/api/canvas-agent/models';
export const MODEL_LIST_TTL_MS = 60 * 60 * 1000;

export type CanvasAgentModelSummary = {
  id: CanvasAgentModelId;
  name: string;
  recommended: boolean;
  inputPrice: number | null;
  outputPrice: number | null;
  contextLength: number | null;
};

export type CanvasAgentModelList = { defaultModelId: CanvasAgentModelId | null; models: CanvasAgentModelSummary[] };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const priceOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

const normalizeSummary = (value: unknown): CanvasAgentModelSummary | null => {
  if (!isRecord(value) || !isCanvasAgentModelId(value.id)) return null;
  return {
    id: value.id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim() : value.id,
    recommended: value.recommended === true,
    inputPrice: priceOrNull(value.inputPrice),
    outputPrice: priceOrNull(value.outputPrice),
    contextLength: priceOrNull(value.contextLength),
  };
};

export const normalizeModelList = (value: unknown): CanvasAgentModelList => {
  const models = isRecord(value) && Array.isArray(value.models)
    ? value.models.map(normalizeSummary).filter((model): model is CanvasAgentModelSummary => model !== null)
    : [];
  const requested = isRecord(value) && isCanvasAgentModelId(value.defaultModelId) ? value.defaultModelId : null;
  const defaultModelId = requested && models.some(model => model.id === requested) ? requested : models[0]?.id ?? null;
  return { defaultModelId, models };
};

export const fetchCanvasAgentModels = async (signal?: AbortSignal): Promise<CanvasAgentModelList> => {
  const response = await workspaceFetch(`${getSecureBackendApiBaseUrl()}${CANVAS_AGENT_MODELS_PATH}`, {
    headers: getSecureBackendAuthHeaders(),
    signal,
  });
  if (!response.ok) throw new Error(`Model list request failed with HTTP ${response.status}`);
  return normalizeModelList(await response.json());
};
