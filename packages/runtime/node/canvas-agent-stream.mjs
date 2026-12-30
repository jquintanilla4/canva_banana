import { createModels } from '@earendil-works/pi-ai/models';
import { deepseekProvider } from '@earendil-works/pi-ai/providers/deepseek';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { MAX_JSON_BODY_BYTES, RequestBodyTooLargeError, readJsonBody } from './http-request-body.mjs';
import { CanvasAgentModelsUnavailableError, toGenericPiModel } from './canvas-agent-models.mjs';

export const CANVAS_AGENT_STREAM_PATH = '/api/canvas-agent/stream';

const MAX_BODY_BYTES = 6 * MAX_JSON_BODY_BYTES;
const MAX_MESSAGES = 120;
const MAX_TOOLS = 80;
const MAX_SYSTEM_CHARS = 24_000;
const MAX_TEXT_CHARS = 16_000;
const MAX_IMAGE_PARTS = 4;
const MAX_OUTPUT_TOKENS = 4096;
const REQUEST_TIMEOUT_MS = 120_000;
const SESSION_ID_PATTERN = /^[\w.:-]{1,128}$/;
const MAX_CONNECTION_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 10_000;
const GENERIC_ERROR = 'The assistant could not complete this response.';
const PROVIDER_UNREACHABLE = 'provider_unreachable';
const CONNECTION_FAILURE_PATTERN = /^(Request timed out|Connection error)\b/;
const EMPTY_USAGE = Object.freeze({
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }),
});

const REASONING_OUTPUT_TOKENS = 16_384;

const withResolvedApi = (context, model) => ({
  ...context,
  messages: context.messages.map(message => (message.role === 'assistant' && message.provider === model.provider && message.model === model.id
    ? { ...message, api: model.api }
    : message)),
});

const forcesReasoning = (model) => Boolean(model.reasoning) && model.thinkingLevelMap?.off === null;

let agentModels;
const getAgentModels = () => {
  if (!agentModels) {
    agentModels = createModels();
    agentModels.setProvider(openrouterProvider());
    agentModels.setProvider(deepseekProvider());
  }
  return agentModels;
};

class CanvasAgentRequestError extends Error {
  constructor(status, detail, code) {
    super(detail);
    this.status = status;
    this.code = code;
  }
}

const reject = (detail) => { throw new CanvasAgentRequestError(400, detail); };
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const textLength = (content) => typeof content === 'string'
  ? content.length
  : Array.isArray(content) ? content.reduce((total, part) => total + (typeof part?.text === 'string' ? part.text.length : 0), 0) : 0;

const countImages = (content) => Array.isArray(content) ? content.filter(part => part?.type === 'image').length : 0;

const validateParts = (content, allowImages) => {
  if (typeof content === 'string') return;
  if (!Array.isArray(content)) reject('Message content must be text or a list of parts.');
  for (const part of content) {
    if (!isRecord(part)) reject('Message parts must be objects.');
    if (part.type === 'text' && typeof part.text === 'string') continue;
    if (allowImages && part.type === 'image' && typeof part.data === 'string' && /^image\/(png|jpeg|webp)$/.test(part.mimeType)) continue;
    reject('Unsupported message part.');
  }
};

const validateSystemMessage = (message) => {
  if (textLength(message.content) > MAX_SYSTEM_CHARS) reject('System prompt is too long.');
  validateParts(message.content, false);
  if (message.toolsAdded !== undefined && (!Array.isArray(message.toolsAdded) || message.toolsAdded.length > MAX_TOOLS
    || !message.toolsAdded.every(tool => isRecord(tool) && typeof tool.name === 'string' && typeof tool.description === 'string' && isRecord(tool.parameters)))) {
    reject('Tool declarations are invalid.');
  }
  if (message.toolsRemoved !== undefined && (!Array.isArray(message.toolsRemoved)
    || !message.toolsRemoved.every(tool => isRecord(tool) && typeof tool.name === 'string'))) {
    reject('Tool removals are invalid.');
  }
  if (message.sections !== undefined && (!isRecord(message.sections)
    || Object.values(message.sections).some(value => value !== null && (typeof value !== 'string' || value.length > MAX_SYSTEM_CHARS)))) {
    reject('System sections are invalid.');
  }
};

const validateAssistantMessage = (message) => {
  if (!Array.isArray(message.content)) reject('Assistant content must be a list.');
  for (const part of message.content) {
    if (!isRecord(part)) reject('Assistant parts must be objects.');
    if (part.type === 'text' && typeof part.text === 'string' && part.text.length <= MAX_TEXT_CHARS) continue;
    if (part.type === 'thinking' && typeof part.thinking === 'string') continue;
    if (part.type === 'toolCall' && typeof part.id === 'string' && typeof part.name === 'string' && isRecord(part.arguments)) continue;
    reject('Unsupported assistant part.');
  }
};

export const normalizeSessionId = (value) => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !SESSION_ID_PATTERN.test(value)) reject('Session id is invalid.');
  return value;
};

export const normalizeCanvasAgentContext = (context) => {
  if (!isRecord(context) || !Array.isArray(context.messages)) reject('Context must contain messages.');
  const { messages } = context;
  if (messages.length === 0 || messages.length > MAX_MESSAGES) reject('Context has too many or too few messages.');
  let images = 0;
  const activeTools = new Set();
  for (const message of messages) {
    if (!isRecord(message)) reject('Messages must be objects.');
    if (message.role === 'system') {
      validateSystemMessage(message);
      message.toolsRemoved?.forEach(tool => activeTools.delete(tool.name));
      message.toolsAdded?.forEach(tool => activeTools.add(tool.name));
      if (activeTools.size > MAX_TOOLS) reject('Too many tools are declared.');
      continue;
    }
    if (message.role === 'assistant') {
      validateAssistantMessage(message);
      continue;
    }
    if (message.role !== 'user' && message.role !== 'toolResult') reject('Unsupported message role.');
    if (message.role === 'toolResult' && (typeof message.toolCallId !== 'string' || typeof message.toolName !== 'string')) {
      reject('Tool results need a call id and tool name.');
    }
    validateParts(message.content, true);
    if (textLength(message.content) > MAX_TEXT_CHARS) reject('A message is too long.');
    images += countImages(message.content);
  }
  if (images > MAX_IMAGE_PARTS) reject('Too many images in the context.');
  if (messages[0].role !== 'system') reject('The context must start with the system prompt.');
  return { messages };
};

const publicErrorMessage = (event) => {
  if (event.reason === 'aborted') return 'aborted';
  return CONNECTION_FAILURE_PATTERN.test(event.error?.errorMessage ?? '') ? PROVIDER_UNREACHABLE : GENERIC_ERROR;
};

const contentAt = (event) => event.partial?.content?.[event.contentIndex];

export const toProxyEvent = (event) => {
  switch (event.type) {
    case 'start':
      return { type: 'start' };
    case 'text_start':
    case 'thinking_start':
      return { type: event.type, contentIndex: event.contentIndex };
    case 'text_delta':
    case 'thinking_delta':
    case 'toolcall_delta':
      return { type: event.type, contentIndex: event.contentIndex, delta: event.delta };
    case 'text_end':
      return { type: 'text_end', contentIndex: event.contentIndex, contentSignature: contentAt(event)?.textSignature };
    case 'thinking_end':
      return { type: 'thinking_end', contentIndex: event.contentIndex, contentSignature: contentAt(event)?.thinkingSignature };
    case 'toolcall_start': {
      const call = contentAt(event);
      return { type: 'toolcall_start', contentIndex: event.contentIndex, id: call?.id ?? '', toolName: call?.name ?? '' };
    }
    case 'toolcall_end':
      return { type: 'toolcall_end', contentIndex: event.contentIndex, toolCall: event.toolCall };
    case 'done':
      return { type: 'done', reason: event.reason, usage: event.message.usage };
    case 'error':
      return {
        type: 'error',
        reason: event.reason === 'aborted' ? 'aborted' : 'error',
        errorMessage: publicErrorMessage(event),
        usage: event.error?.usage ?? EMPTY_USAGE,
      };
    default:
      return null;
  }
};

const readPayload = async (request) => {
  try {
    return await readJsonBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) throw new CanvasAgentRequestError(413, 'The assistant request is too large.');
    throw new CanvasAgentRequestError(400, 'Request body must be valid JSON.');
  }
};

const resolveOpenRouterModel = async (modelId, apiKey, catalog) => {
  let entry;
  try {
    entry = await catalog.find(apiKey, modelId);
  } catch (error) {
    if (error instanceof CanvasAgentModelsUnavailableError) throw new CanvasAgentRequestError(503, 'The assistant model list is unavailable. Try again shortly.', 'models_unavailable');
    throw error;
  }
  if (!entry) throw new CanvasAgentRequestError(400, 'This assistant model is not available. Choose another model.', 'unknown_model');
  return getAgentModels().getModel('openrouter', modelId) ?? toGenericPiModel(entry);
};

export const handleCanvasAgentStream = async ({ request, response, env, corsHeaders, sendJson, streamImpl, catalog }) => {
  let apiKey;
  let model;
  let context;
  let sessionId;
  try {
    const payload = await readPayload(request);
    if (!isRecord(payload)) reject('Request body must be a JSON object.');
    const { modelId } = payload;
    sessionId = normalizeSessionId(payload.sessionId);
    const direct = typeof modelId === 'string' && modelId.startsWith('deepseek:');
    const key = direct ? 'DEEPSEEK_API_KEY' : 'OPENROUTER_API_KEY';
    apiKey = env[key]?.trim();
    if (!apiKey) throw new CanvasAgentRequestError(503, `${key} must be set on the Node backend.`, 'missing_key');
    if (direct) {
      model = getAgentModels().getModel('deepseek', modelId.slice('deepseek:'.length));
      if (!model?.input.includes('image')) throw new CanvasAgentRequestError(400, 'Choose a supported DeepSeek vision model.', 'unknown_model');
    } else {
      model = await resolveOpenRouterModel(modelId, apiKey, catalog);
    }
    context = withResolvedApi(normalizeCanvasAgentContext(payload.context), model);
  } catch (error) {
    if (!(error instanceof CanvasAgentRequestError)) throw error;
    sendJson(response, error.status, { detail: error.message, ...(error.code && { code: error.code }) }, corsHeaders);
    return;
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  response.once('close', abort);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  response.writeHead(200, {
    ...corsHeaders,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no',
  });
  const write = (event) => {
    if (!response.destroyed && event) response.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    const requestOptions = {
      apiKey,
      signal,
      maxRetries: MAX_CONNECTION_RETRIES,
      maxRetryDelayMs: MAX_RETRY_DELAY_MS,
      ...(sessionId ? { sessionId } : {}),
    };
    const options = forcesReasoning(model)
      ? { ...requestOptions, maxTokens: Math.min(model.maxTokens || REASONING_OUTPUT_TOKENS, REASONING_OUTPUT_TOKENS), reasoning: 'low' }
      : { ...requestOptions, maxTokens: MAX_OUTPUT_TOKENS };
    const stream = streamImpl
      ? streamImpl(model, context, options)
      : getAgentModels().streamSimple(model, context, options);
    for await (const event of stream) {
      write(toProxyEvent(event));
      if (event.type === 'done' || event.type === 'error') break;
    }
  } catch {
    write({ type: 'error', reason: signal.aborted ? 'aborted' : 'error', errorMessage: GENERIC_ERROR, usage: EMPTY_USAGE });
  } finally {
    response.off('close', abort);
    if (!response.destroyed) response.end();
  }
};
