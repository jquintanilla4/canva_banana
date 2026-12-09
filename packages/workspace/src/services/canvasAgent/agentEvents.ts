import type { AgentEvent, AgentMessage } from '@earendil-works/pi-agent-core';
import { TRANSCRIPT_LIMITS } from './transcript';
import type { ChatTranscriptEntry, ResultCard, ToolEntry } from './transcriptTypes';
import { groupOfTool } from './tools/toolGroups';

export type AgentEventState = {
  entries: ChatTranscriptEntry[];
  turnId: string | null;
  streamingText: string;
};

type ToolResultLike = { content?: unknown; details?: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';

const assistantText = (message: AgentMessage): string => (
  message.role === 'assistant'
    ? message.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('')
    : ''
);

const resultText = (result: unknown): string => {
  const content = isRecord(result) && Array.isArray((result as ToolResultLike).content) ? (result as { content: unknown[] }).content : [];
  return content.flatMap(part => isRecord(part) && part.type === 'text' && typeof part.text === 'string' ? [part.text] : []).join('\n');
};

const resultDetails = (result: unknown): { card?: ResultCard; denied?: boolean } => {
  const details = isRecord(result) ? (result as ToolResultLike).details : undefined;
  return isRecord(details) ? details as { card?: ResultCard; denied?: boolean } : {};
};

const stringifyArgs = (args: unknown): string => {
  try {
    return JSON.stringify(args ?? {}).slice(0, TRANSCRIPT_LIMITS.argsChars);
  } catch {
    return '{}';
  }
};

const isGroupLoadMiss = (toolName: string, isError: boolean, text: string) => isError && groupOfTool(toolName) !== undefined && text === `Tool ${toolName} not found`;

const updateTool = (entries: ChatTranscriptEntry[], id: string, update: (entry: ToolEntry) => ToolEntry) => entries.map(entry => (
  entry.kind === 'tool' && entry.id === id ? update(entry) : entry
));

export const applyAgentEvent = (state: AgentEventState, event: AgentEvent, createId: () => string): AgentEventState => {
  switch (event.type) {
    case 'message_start':
      return event.message.role === 'assistant' ? { ...state, turnId: createId(), streamingText: '' } : state;
    case 'message_update':
      return event.message.role === 'assistant' ? { ...state, streamingText: assistantText(event.message) } : state;
    case 'message_end': {
      if (event.message.role !== 'assistant') return state;
      const text = assistantText(event.message).trim();
      if (!text) return { ...state, streamingText: '' };
      const entry: ChatTranscriptEntry = {
        kind: 'assistant',
        id: createId(),
        text: text.slice(0, TRANSCRIPT_LIMITS.textChars),
        ...(state.turnId ? { turnId: state.turnId } : {}),
      };
      return { ...state, streamingText: '', entries: [...state.entries, entry] };
    }
    case 'tool_execution_start': {
      if (state.entries.some(entry => entry.kind === 'tool' && entry.id === event.toolCallId)) return state;
      const entry: ToolEntry = {
        kind: 'tool',
        id: event.toolCallId,
        turnId: state.turnId ?? createId(),
        name: event.toolName,
        args: stringifyArgs(event.args),
        status: 'running',
      };
      return { ...state, entries: [...state.entries, entry] };
    }
    case 'tool_execution_end': {
      if (isGroupLoadMiss(event.toolName, event.isError, resultText(event.result))) {
        return { ...state, entries: state.entries.filter(entry => !(entry.kind === 'tool' && entry.id === event.toolCallId)) };
      }
      const details = resultDetails(event.result);
      const status: ToolEntry['status'] = details.denied ? 'denied' : event.isError ? 'error' : 'done';
      return {
        ...state,
        entries: updateTool(state.entries, event.toolCallId, entry => ({
          ...entry,
          status,
          result: resultText(event.result).slice(0, TRANSCRIPT_LIMITS.resultChars),
          ...(details.card ? { card: details.card } : {}),
        })),
      };
    }
    default:
      return state;
  }
};

export const interruptRunningTools = (entries: ChatTranscriptEntry[]): ChatTranscriptEntry[] => entries.map(entry => (
  entry.kind === 'tool' && entry.status === 'running' ? { ...entry, status: 'interrupted' } : entry
));
