import { Agent, type AgentMessage, type AgentTool, type PrepareNextTurnContext, type StreamFn } from '@earendil-works/pi-agent-core';
import { toToolDeclaration, type Api, type AssistantMessage, type Model, type UserMessage } from '@earendil-works/pi-ai';
import { addReplyLanguage } from './replyLanguage';
import { applyInvokedPromptSkills, buildPromptSkillsSystemNote, isPromptSkillNamed, type PromptSkill } from './promptSkills';
import { CANVAS_AGENT_SYSTEM_PROMPT } from './systemPrompt';
import type { ChatTextMessage } from './transcriptTypes';
import { groupOfTool, LOAD_TOOLS_NAME, TOOL_GROUP_NAMES } from './tools/toolGroups';
import { createLoadToolsSpec } from './tools/loadTools';
import { createLoadPromptSkillSpec } from './tools/loadPromptSkill';
import { toAgentTool, type AgentToolContext } from './tools/defineTool';

export const MAX_TOOL_CALLS_PER_MESSAGE = 24;
export const MAX_TOOL_LOADS_PER_MESSAGE = 6;
export const MAX_CONTEXT_MESSAGES = 60;
export const TRIM_HIGH_WATER_MESSAGES = 80;
export const TRIM_TARGET_MESSAGES = 50;
export const MAX_CONTEXT_IMAGES = 4;
export const MAX_CONTEXT_TEXT_CHARS = 15_000;
export const CUT_TEXT_MARK = ' [cut: too long]';
export const REMOVED_IMAGE_TEXT = '[An earlier picture was removed. Call view_items to look again.]';

export type CanvasAgentRuntime = {
  agent: Agent;
  resetToolBudget: () => void;
  getLoadedGroups: () => string[];
  setSkillsEnabled: (enabled: boolean) => void;
};

export type CanvasAgentToolLoadout = {
  coreTools: AgentTool[];
  groupTools: Readonly<Record<string, AgentTool[]>>;
  loadedGroups?: readonly string[];
};

const calledToolNames = (turn: PrepareNextTurnContext): string[] => turn.message.content.flatMap(part => (part.type === 'toolCall' ? [part.name] : []));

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

const countConversational = (messages: readonly AgentMessage[], start = 0): number => {
  let count = 0;
  for (let index = start; index < messages.length; index += 1) {
    if (messages[index].role !== 'system') count += 1;
  }
  return count;
};

const findTrimCut = (messages: readonly AgentMessage[], targetMessages: number, minCut = 0): number => {
  let cut = messages.length;
  let kept = 0;
  while (cut > minCut && kept < targetMessages) {
    cut -= 1;
    if (messages[cut].role !== 'system') kept += 1;
  }
  let forward = cut;
  while (forward < messages.length && messages[forward].role !== 'user') forward += 1;
  if (forward < messages.length) return forward;
  let backward = cut;
  while (backward > minCut && messages[backward].role !== 'user') backward -= 1;
  return messages[backward]?.role === 'user' ? backward : minCut;
};

const sliceFromCut = (messages: AgentMessage[], cut: number): AgentMessage[] => (
  cut <= 0 ? messages : [...messages.slice(0, cut).filter(message => message.role === 'system'), ...messages.slice(cut)]
);

export const trimAgentContext = (messages: AgentMessage[], maxMessages = MAX_CONTEXT_MESSAGES): AgentMessage[] => (
  countConversational(messages) <= maxMessages ? messages : sliceFromCut(messages, findTrimCut(messages, maxMessages))
);

export const createContextTrimmer = (highWater = TRIM_HIGH_WATER_MESSAGES, target = TRIM_TARGET_MESSAGES) => {
  let cut = 0;
  return (messages: AgentMessage[]): AgentMessage[] => {
    if (messages.length < cut) cut = 0;
    if (countConversational(messages, cut) > highWater) {
      cut = findTrimCut(messages, target, cut);
    }
    return sliceFromCut(messages, cut);
  };
};

type ContentPart = { type: string };

const contentOf = (message: AgentMessage): readonly ContentPart[] | null => (
  'content' in message && Array.isArray(message.content) ? message.content as readonly ContentPart[] : null
);

const countImages = (content: readonly ContentPart[]) => content.filter(part => part.type === 'image').length;

export const limitContextImages = (messages: AgentMessage[], maxImages = MAX_CONTEXT_IMAGES): AgentMessage[] => {
  let remaining = Math.max(0, maxImages);
  const allowed = new Array<number>(messages.length).fill(0);
  let needsChange = false;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const content = contentOf(messages[index]);
    if (!content) continue;
    const count = countImages(content);
    if (count === 0) continue;
    const keep = Math.min(count, remaining);
    allowed[index] = keep;
    remaining -= keep;
    if (keep < count) needsChange = true;
  }
  if (!needsChange) return messages;
  return messages.map((message, index) => {
    const content = contentOf(message);
    if (!content) return message;
    const count = countImages(content);
    const keep = allowed[index];
    if (count === 0 || keep >= count) return message;
    let kept = 0;
    const limited = content.map(part => {
      if (part.type !== 'image') return part;
      if (kept < keep) {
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

export const prepareAgentContext = (
  messages: AgentMessage[],
  trim: (messages: AgentMessage[]) => AgentMessage[] = trimAgentContext,
  skills?: ReadonlySet<PromptSkill>,
) => {
  const prepared = addReplyLanguage(clampContextText(limitContextImages(trim(messages))));
  return skills ? applyInvokedPromptSkills(prepared, skills, MAX_CONTEXT_TEXT_CHARS) : prepared;
};

export const createCanvasAgent = ({ model, streamFn, coreTools, groupTools, loadedGroups = [], history = [], sessionId }: CanvasAgentToolLoadout & {
  model: Model<Api>;
  streamFn: StreamFn;
  history?: AgentMessage[];
  sessionId?: string;
}): CanvasAgentRuntime => {
  let calls = 0;
  let loads = 0;
  let promptSkills: Set<PromptSkill> | undefined;
  const trimContext = createContextTrimmer();
  const loaded = new Set(loadedGroups.filter(group => TOOL_GROUP_NAMES.includes(group)));
  const loadedInOrder = () => TOOL_GROUP_NAMES.filter(group => loaded.has(group));
  const loadGroups = (groups: readonly string[]) => {
    const fresh = groups.filter(group => TOOL_GROUP_NAMES.includes(group) && !loaded.has(group));
    fresh.forEach(group => loaded.add(group));
    if (fresh.length > 0) agent.state.tools = activeTools();
    return fresh;
  };
  const loadTool = toAgentTool(createLoadToolsSpec(groups => {
    const fresh = loadGroups(groups);
    return {
      loaded: fresh,
      alreadyLoaded: groups.filter(group => !fresh.includes(group)),
      tools: groups.flatMap(group => (groupTools[group] ?? []).map(tool => tool.name)),
    };
  }), () => ({}) as AgentToolContext) as unknown as AgentTool;
  const promptSkillTool = toAgentTool(createLoadPromptSkillSpec(skill => {
    if (!promptSkills || !isPromptSkillNamed(agent.state.messages, skill)) return false;
    promptSkills.add(skill);
    return true;
  }), () => ({}) as AgentToolContext) as unknown as AgentTool;
  const activeTools = (): AgentTool[] => [
    ...coreTools,
    loadTool,
    ...(promptSkills ? [promptSkillTool] : []),
    ...loadedInOrder().flatMap(group => groupTools[group] ?? []),
  ];
  const agent = new Agent({
    initialState: { model, systemPrompt: CANVAS_AGENT_SYSTEM_PROMPT, tools: activeTools(), messages: history, thinkingLevel: 'off' },
    streamFn,
    sessionId,
    toolExecution: 'sequential',
    transformContext: async messages => prepareAgentContext(messages, trimContext, promptSkills),
    finishTurn: turn => {
      calls += turn.toolResults.filter(result => result.isError && !turn.context.tools?.some(tool => tool.name === result.toolName)).length;
      return calls > MAX_TOOL_CALLS_PER_MESSAGE + 1 ? { action: 'end' } : undefined;
    },
    prepareNextTurnWithContext: turn => {
      loadGroups(calledToolNames(turn).flatMap(name => groupOfTool(name) ?? []));
      const tools = activeTools();
      if (turn.context.tools?.length === tools.length) return undefined;
      turn.context.tools = tools;
      return { context: turn.context };
    },
    beforeToolCall: async ({ toolCall }) => {
      if (toolCall.name === LOAD_TOOLS_NAME) {
        loads += 1;
        if (loads <= MAX_TOOL_LOADS_PER_MESSAGE) return undefined;
        return { block: true, reason: 'tool_limit: stop loading tool groups; the groups you need are already loaded.' };
      }
      calls += 1;
      if (calls <= MAX_TOOL_CALLS_PER_MESSAGE) return undefined;
      return {
        block: true,
        terminate: calls > MAX_TOOL_CALLS_PER_MESSAGE + 1,
        reason: 'tool_limit: stop calling tools and tell the user what is done and what is left.',
      };
    },
  });
  agent.subscribe(event => {
    if (event.type === 'agent_start') promptSkills?.clear();
  });
  const setSkillsEnabled = (enabled: boolean) => {
    if (Boolean(promptSkills) === enabled) return;
    promptSkills = enabled ? new Set() : undefined;
    agent.state.tools = activeTools();
    const [system, ...history] = agent.state.messages;
    if (system.role !== 'system') return;
    const toolsAdded = (system.toolsAdded ?? []).filter(tool => tool.name !== promptSkillTool.name);
    if (enabled) toolsAdded.push(toToolDeclaration(promptSkillTool));
    const content = enabled ? `${CANVAS_AGENT_SYSTEM_PROMPT}\n\n${buildPromptSkillsSystemNote()}` : CANVAS_AGENT_SYSTEM_PROMPT;
    agent.state.messages = [{ ...system, content, toolsAdded }, ...history];
  };
  return {
    agent,
    resetToolBudget: () => { calls = 0; loads = 0; },
    getLoadedGroups: loadedInOrder,
    setSkillsEnabled,
  };
};
