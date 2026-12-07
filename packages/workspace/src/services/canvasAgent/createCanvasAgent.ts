import { Agent, type AgentMessage, type AgentTool, type StreamFn } from '@earendil-works/pi-agent-core';
import type { Api, AssistantMessage, Model, UserMessage } from '@earendil-works/pi-ai';
import { CANVAS_AGENT_SYSTEM_PROMPT } from './systemPrompt';
import type { ChatTextMessage } from './transcriptTypes';

export const MAX_TOOL_CALLS_PER_MESSAGE = 24;
export const MAX_CONTEXT_MESSAGES = 60;
export const MAX_CONTEXT_IMAGES = 4;
export const MAX_CONTEXT_TEXT_CHARS = 15_000;
export const CUT_TEXT_MARK = ' [cut: too long]';
export const REMOVED_IMAGE_TEXT = '[An earlier picture was removed. Call view_items to look again.]';

export type CanvasAgentRuntime = {
  agent: Agent;
  resetToolBudget: () => void;
};

const ZERO_USAGE: AssistantMessage['usage'] = {
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

export const replayMessages = (turns: readonly ChatTextMessage[], model: Model<Api>): AgentMessage[] => turns.map((turn, index) => {
  const timestamp = index;
  if (turn.role === 'user') {
    const message: UserMessage = { role: 'user', content: turn.content, timestamp };
    return message;
  }
  const message: AssistantMessage = {
    role: 'assistant',
    content: [{ type: 'text', text: turn.content }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: ZERO_USAGE,
    stopReason: 'stop',
    timestamp,
  };
  return message;
});

export const trimAgentContext = (messages: AgentMessage[], maxMessages = MAX_CONTEXT_MESSAGES): AgentMessage[] => {
  const conversational = messages.filter(message => message.role !== 'system');
  if (conversational.length <= maxMessages) return messages;
  let cut = messages.length;
  let kept = 0;
  while (cut > 0 && kept < maxMessages) {
    cut -= 1;
    if (messages[cut].role !== 'system') kept += 1;
  }
  while (cut < messages.length && messages[cut].role !== 'user') cut += 1;
  return [...messages.slice(0, cut).filter(message => message.role === 'system'), ...messages.slice(cut)];
};

type ContentPart = { type: string };

const contentOf = (message: AgentMessage): readonly ContentPart[] | null => (
  'content' in message && Array.isArray(message.content) ? message.content as readonly ContentPart[] : null
);

const hasImage = (message: AgentMessage) => contentOf(message)?.some(part => part.type === 'image') ?? false;

const lastIndexWithImage = (messages: readonly AgentMessage[]) => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (hasImage(messages[index])) return index;
  }
  return -1;
};

export const limitContextImages = (messages: AgentMessage[], maxImages = MAX_CONTEXT_IMAGES): AgentMessage[] => {
  const latest = lastIndexWithImage(messages);
  if (latest === -1) return messages;
  return messages.map((message, index) => {
    const content = contentOf(message);
    if (!content || !hasImage(message)) return message;
    let kept = 0;
    const limited = content.map(part => {
      if (part.type !== 'image') return part;
      if (index === latest && kept < maxImages) {
        kept += 1;
        return part;
      }
      return { type: 'text', text: REMOVED_IMAGE_TEXT };
    });
    return { ...message, content: limited } as AgentMessage;
  });
};

const clampText = (text: string, max: number) => {
  if (text.length <= max) return text;
  if (max <= CUT_TEXT_MARK.length) return '';
  return `${text.slice(0, max - CUT_TEXT_MARK.length)}${CUT_TEXT_MARK}`;
};

const clampParts = (parts: readonly ContentPart[], budget: number, perPart: boolean) => {
  let remaining = budget;
  let changed = false;
  const clamped = parts.map(part => {
    if (part.type !== 'text' || !('text' in part) || typeof part.text !== 'string') return part;
    const limit = perPart ? budget : remaining;
    const text = clampText(part.text, Math.max(0, limit));
    if (!perPart) remaining -= text.length;
    if (text === part.text) return part;
    changed = true;
    return { ...part, text };
  });
  return changed ? clamped : parts;
};

const clampMessageText = (message: AgentMessage, maxChars: number): AgentMessage => {
  if (!('role' in message) || message.role === 'system') return message;
  if (!('content' in message)) return message;
  if (typeof message.content === 'string') {
    return message.content.length > maxChars ? { ...message, content: clampText(message.content, maxChars) } as AgentMessage : message;
  }
  const content = contentOf(message);
  if (!content) return message;
  const clamped = clampParts(content, maxChars, message.role === 'assistant');
  return clamped === content ? message : { ...message, content: clamped } as AgentMessage;
};

export const clampContextText = (messages: AgentMessage[], maxChars = MAX_CONTEXT_TEXT_CHARS): AgentMessage[] => {
  const clamped = messages.map(message => clampMessageText(message, maxChars));
  return clamped.every((message, index) => message === messages[index]) ? messages : clamped;
};

export const prepareAgentContext = (messages: AgentMessage[]) => clampContextText(limitContextImages(trimAgentContext(messages)));

export const createCanvasAgent = ({ model, streamFn, tools, history = [] }: {
  model: Model<Api>;
  streamFn: StreamFn;
  tools: AgentTool[];
  history?: AgentMessage[];
}): CanvasAgentRuntime => {
  let calls = 0;
  const agent = new Agent({
    initialState: { model, systemPrompt: CANVAS_AGENT_SYSTEM_PROMPT, tools, messages: history, thinkingLevel: 'off' },
    streamFn,
    toolExecution: 'sequential',
    transformContext: async messages => prepareAgentContext(messages),
    beforeToolCall: async () => {
      calls += 1;
      if (calls <= MAX_TOOL_CALLS_PER_MESSAGE) return undefined;
      return {
        block: true,
        terminate: calls > MAX_TOOL_CALLS_PER_MESSAGE + 1,
        reason: 'tool_limit: stop calling tools and tell the user what is done and what is left.',
      };
    },
  });
  return { agent, resetToolBudget: () => { calls = 0; } };
};
