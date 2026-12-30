import type { AgentTool, AgentToolParams, AgentToolResult } from '@earendil-works/pi-agent-core';
import type { ImageContent } from '@earendil-works/pi-ai';
import type { Schema } from '@earendil-works/pi-schema';
import type { AgentToolClass, ApprovalSummary, ResultCard } from '../transcriptTypes';
import type { ApprovalDecision } from '../approvals';
import type { CanvasAgentHost } from '../types';
import type { CsvAttachmentStore } from '../csvAttachment';
import { unwrapQuotedArguments } from './unwrapQuotedArguments';

export type AgentToolContext = {
  host: CanvasAgentHost;
  toolCallId: string;
  signal?: AbortSignal;
  requestApproval: (summary: ApprovalSummary) => Promise<ApprovalDecision>;
  csv: CsvAttachmentStore;
};

export type AgentToolOutcome = {
  result: unknown;
  card?: ResultCard;
  images?: ImageContent[];
  denied?: true;
};

export type AgentToolDetails = { card?: ResultCard; denied?: true };

export class AgentToolError extends Error {
  readonly code: string;
  readonly extra?: Record<string, unknown>;

  constructor(code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

export type CanvasAgentToolSpec<T = unknown> = {
  name: string;
  toolClass: AgentToolClass;
  description: string;
  parameters: Schema<T>;
  run: (params: NoInfer<T>, context: AgentToolContext) => Promise<AgentToolOutcome> | AgentToolOutcome;
};

export const defineTool = <T>(spec: CanvasAgentToolSpec<T>): CanvasAgentToolSpec<T> => spec;

const textResult = (value: unknown, isError: boolean, details: AgentToolDetails = {}, images: ImageContent[] = []): AgentToolResult<AgentToolDetails> => ({
  content: [{ type: 'text', text: JSON.stringify(value) }, ...images],
  details,
  ...(isError ? { isError: true } : {}),
});

export const toAgentToolError = (error: unknown) => error instanceof AgentToolError
  ? { error: error.code, message: error.message, ...error.extra }
  : { error: 'failed', message: error instanceof Error ? error.message : String(error) };

export const toAgentTool = <T>(
  spec: CanvasAgentToolSpec<T>,
  createContext: (toolCallId: string, signal?: AbortSignal) => AgentToolContext,
): AgentTool<Schema<T>, AgentToolDetails> => ({
  name: spec.name,
  label: spec.name,
  description: spec.description,
  parameters: spec.parameters,
  prepareArguments: args => unwrapQuotedArguments(args) as AgentToolParams<Schema<T>>,
  executionMode: 'sequential',
  execute: async (toolCallId, params, signal) => {
    try {
      const outcome = await spec.run(params as T, createContext(toolCallId, signal));
      const details: AgentToolDetails = { ...(outcome.card ? { card: outcome.card } : {}), ...(outcome.denied ? { denied: true as const } : {}) };
      return textResult(outcome.result, Boolean(outcome.denied), details, outcome.images);
    } catch (error) {
      if (signal?.aborted) throw error;
      return textResult(toAgentToolError(error), true);
    }
  },
});
