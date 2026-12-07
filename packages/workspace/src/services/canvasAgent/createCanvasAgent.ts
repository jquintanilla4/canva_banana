import { Agent, type AgentMessage, type AgentTool, type StreamFn } from '@earendil-works/pi-agent-core';
import type { Api, AssistantMessage, Model, UserMessage } from '@earendil-works/pi-ai';
import { CANVAS_AGENT_SYSTEM_PROMPT } from './systemPrompt';
import type { ChatTextMessage } from './transcriptTypes';

export const MAX_TOOL_CALLS_PER_MESSAGE = 24;
export const MAX_CONTEXT_MESSAGES = 60;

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
    transformContext: async messages => trimAgentContext(messages),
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
