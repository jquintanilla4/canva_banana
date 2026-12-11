import { describe, expect, it } from 'vitest';
import type { AgentEvent } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { applyAgentEvent, interruptRunningTools, type AgentEventState } from '../agentEvents';
import { groupTranscript } from '../../../components/chat/ChatTranscript';

const ids = () => {
  let next = 0;
  return () => `id-${(next += 1)}`;
};

const run = (events: AgentEvent[]) => {
  const createId = ids();
  return events.reduce<AgentEventState>((state, event) => applyAgentEvent(state, event, createId), { entries: [], turnId: null, streamingText: '' });
};

const toolResult = (text: string, details: Record<string, unknown> = {}) => ({ content: [{ type: 'text', text }], details });

describe('applyAgentEvent', () => {
  it('streams assistant text and commits it on message end', () => {
    const partial = fauxAssistantMessage('Hel');
    const final = fauxAssistantMessage('Hello there');
    const streaming = run([
      { type: 'message_start', message: partial },
      { type: 'message_update', message: partial, assistantMessageEvent: { type: 'start', partial } },
    ] as AgentEvent[]);
    expect(streaming.streamingText).toBe('Hel');
    expect(streaming.entries).toEqual([]);

    const done = run([
      { type: 'message_start', message: partial },
      { type: 'message_end', message: final },
    ] as AgentEvent[]);
    expect(done.streamingText).toBe('');
    expect(done.entries).toEqual([{ kind: 'assistant', id: 'id-2', text: 'Hello there', turnId: 'id-1' }]);
  });

  it('records tool steps with status, result text, and card', () => {
    const card = { kind: 'canvasEdit', action: 'arranged', itemIds: ['a'] };
    const state = run([
      { type: 'message_start', message: fauxAssistantMessage('') },
      { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'list_items', args: { limit: 5 } },
      { type: 'tool_execution_end', toolCallId: 'call-1', toolName: 'list_items', result: toolResult('{"total":0}', { card }), isError: false },
      { type: 'tool_execution_start', toolCallId: 'call-2', toolName: 'inspect_canvas', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-2', toolName: 'inspect_canvas', result: toolResult('{"error":"x"}'), isError: true },
    ] as AgentEvent[]);

    expect(state.entries).toEqual([
      { kind: 'tool', id: 'call-1', turnId: 'id-1', name: 'list_items', args: '{"limit":5}', status: 'done', result: '{"total":0}', card },
      { kind: 'tool', id: 'call-2', turnId: 'id-1', name: 'inspect_canvas', args: '{}', status: 'error', result: '{"error":"x"}' },
    ]);
  });

  it('marks denied tool results as denied', () => {
    const state = run([
      { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'delete_items', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-1', toolName: 'delete_items', result: toolResult('{"error":"denied"}', { denied: true }), isError: true },
    ] as AgentEvent[]);

    expect(state.entries[0]).toMatchObject({ status: 'denied' });
  });

  it('hides a call to a grouped tool that failed only because its group was not loaded yet', () => {
    const state = run([
      { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'read_debug_log', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-1', toolName: 'read_debug_log', result: toolResult('Tool read_debug_log not found'), isError: true },
      { type: 'tool_execution_start', toolCallId: 'call-2', toolName: 'read_debug_log', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-2', toolName: 'read_debug_log', result: toolResult('{"total":0}'), isError: false },
      { type: 'tool_execution_start', toolCallId: 'call-3', toolName: 'made_up_tool', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-3', toolName: 'made_up_tool', result: toolResult('Tool made_up_tool not found'), isError: true },
    ] as AgentEvent[]);

    expect(state.entries.map(entry => entry.kind === 'tool' ? [entry.id, entry.status] : null)).toEqual([['call-2', 'done'], ['call-3', 'error']]);
  });

  it('shows a hidden miss as an error when the run ends without a retry', () => {
    const state = run([
      { type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'get_view', args: {} },
      { type: 'tool_execution_end', toolCallId: 'call-1', toolName: 'get_view', result: toolResult('Tool get_view not found'), isError: true },
    ] as AgentEvent[]);
    expect(state.entries[0]).toMatchObject({ status: 'error', retrying: true });
    expect(groupTranscript(state.entries)).toEqual([]);
    const settled = interruptRunningTools(state.entries);
    expect(settled[0]).toMatchObject({ status: 'error' });
    expect(settled[0]).not.toHaveProperty('retrying');
    expect(groupTranscript(settled)).toHaveLength(1);
  });

  it('marks unfinished tools as interrupted', () => {
    const state = run([{ type: 'tool_execution_start', toolCallId: 'call-1', toolName: 'list_items', args: {} }] as AgentEvent[]);

    expect(interruptRunningTools(state.entries)[0]).toMatchObject({ status: 'interrupted' });
  });
});
