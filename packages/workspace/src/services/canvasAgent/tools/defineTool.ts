import type { AgentTool, AgentToolResult } from '@earendil-works/pi-agent-core';
import type { ImageContent } from '@earendil-works/pi-ai';
import type { Static, TSchema } from 'typebox';
import type { AgentToolClass, ResultCard } from '../transcriptTypes';
import type { CanvasAgentHost } from '../types';

export type AgentToolContext = {
  host: CanvasAgentHost;
  toolCallId: string;
  signal?: AbortSignal;
};

export type AgentToolOutcome = {
  result: unknown;
  card?: ResultCard;
  images?: ImageContent[];
};

export type AgentToolDetails = { card?: ResultCard };

export class AgentToolError extends Error {
  readonly code: string;
  readonly extra?: Record<string, unknown>;

  constructor(code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

export type CanvasAgentToolSpec<P extends TSchema = TSchema> = {
  name: string;
  toolClass: AgentToolClass;
  description: string;
  parameters: P;
  run: (params: Static<P>, context: AgentToolContext) => Promise<AgentToolOutcome> | AgentToolOutcome;
};

export const defineTool = <P extends TSchema>(spec: CanvasAgentToolSpec<P>): CanvasAgentToolSpec<P> => spec;

const textResult = (value: unknown, isError: boolean, card?: ResultCard, images: ImageContent[] = []): AgentToolResult<AgentToolDetails> => ({
  content: [{ type: 'text', text: JSON.stringify(value) }, ...images],
  details: card ? { card } : {},
  ...(isError ? { isError: true } : {}),
});

export const toAgentToolError = (error: unknown) => error instanceof AgentToolError
  ? { error: error.code, message: error.message, ...error.extra }
  : { error: 'failed', message: error instanceof Error ? error.message : String(error) };

export const toAgentTool = <P extends TSchema>(
  spec: CanvasAgentToolSpec<P>,
  createContext: (toolCallId: string, signal?: AbortSignal) => AgentToolContext,
): AgentTool<P, AgentToolDetails> => ({
  name: spec.name,
  label: spec.name,
  description: spec.description,
  parameters: spec.parameters,
  executionMode: 'sequential',
  execute: async (toolCallId, params, signal) => {
    try {
      const outcome = await spec.run(params, createContext(toolCallId, signal));
      return textResult(outcome.result, false, outcome.card, outcome.images);
    } catch (error) {
      if (signal?.aborted) throw error;
      return textResult(toAgentToolError(error), true);
    }
  },
});
