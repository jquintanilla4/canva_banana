import { describe, expect, it } from 'vitest';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage, fauxToolCall, type TranscriptContext } from '@earendil-works/pi-ai';
import { obj } from '@earendil-works/pi-schema';
import { createCanvasAgent } from '../createCanvasAgent';
import { getCanvasAgentModel } from '../agentModel';
import { DEFAULT_CANVAS_AGENT_MODEL_ID } from '../../openRouterChatService';
import { createScriptedAgentStream, loadGroups, reply } from '../../../test/scriptedAgentStream';

const executed: string[] = [];

const fakeTool = (name: string): AgentTool => ({
  name,
  label: name,
  description: `Fake ${name}`,
  parameters: obj({}),
  execute: async () => {
    executed.push(name);
    return { content: [{ type: 'text', text: `${name} ok` }], details: {} };
  },
}) as unknown as AgentTool;

const declaredTools = (context: TranscriptContext | undefined) => {
  const names = new Set<string>();
  context?.messages.forEach(message => {
    if (message.role !== 'system') return;
    const changes = message as { toolsAdded?: Array<{ name: string }>; toolsRemoved?: Array<{ name: string }> };
    changes.toolsRemoved?.forEach(tool => names.delete(tool.name));
    changes.toolsAdded?.forEach(tool => names.add(tool.name));
  });
  return [...names].sort();
};

const call = (name: string) => fauxAssistantMessage([fauxToolCall(name, {}, { id: `call-${name}-${Math.random()}` })], { stopReason: 'toolUse' });

const setup = (loadedGroups: string[] = [], sessionId?: string) => {
  executed.length = 0;
  const script = createScriptedAgentStream();
  const runtime = createCanvasAgent({
    model: getCanvasAgentModel(DEFAULT_CANVAS_AGENT_MODEL_ID),
    streamFn: script.streamFn,
    coreTools: [fakeTool('inspect_canvas')],
    groupTools: { csv: [fakeTool('start_csv_batch')], debug_log: [fakeTool('read_debug_log')] },
    loadedGroups,
    sessionId,
  });
  return { script, runtime };
};

const toolResultText = (context: TranscriptContext | undefined, name: string) => context?.messages
  .filter(message => message.role === 'toolResult' && message.toolName === name)
  .map(message => (message.role === 'toolResult' ? message.content.map(part => (part.type === 'text' ? part.text : '')).join('') : ''));

describe('createCanvasAgent tool groups', () => {
  it('declares only core tools until a group is loaded, then uses it in the same reply', async () => {
    const { script, runtime } = setup();
    script.queue(loadGroups('csv'), call('start_csv_batch'), reply('Started.'));
    await runtime.agent.prompt('batch this csv');
    expect(declaredTools(script.calls[0])).toEqual(['inspect_canvas', 'load_tools']);
    expect(declaredTools(script.calls[1])).toEqual(['inspect_canvas', 'load_tools', 'start_csv_batch']);
    expect(executed).toEqual(['start_csv_batch']);
    expect(runtime.getLoadedGroups()).toEqual(['csv']);

    script.queue(reply('Still here.'));
    await runtime.agent.prompt('again');
    expect(declaredTools(script.calls.at(-1))).toEqual(['inspect_canvas', 'load_tools', 'start_csv_batch']);
  });

  it('is idempotent and rejects unknown groups without loading anything', async () => {
    const { script, runtime } = setup(['csv']);
    script.queue(loadGroups('csv'), loadGroups('bogus'), reply('ok'));
    await runtime.agent.prompt('load');
    expect(toolResultText(script.calls[1], 'load_tools')?.[0]).toContain('"alreadyLoaded":["csv"]');
    expect(toolResultText(script.calls[2], 'load_tools')?.[1]).toContain('unknown_group');
    expect(runtime.getLoadedGroups()).toEqual(['csv']);
  });

  it('loads a group automatically when the model calls one of its tools early', async () => {
    const { script, runtime } = setup();
    script.queue(call('read_debug_log'), call('read_debug_log'), reply('Here is the log.'));
    await runtime.agent.prompt('show the log');
    expect(toolResultText(script.calls[1], 'read_debug_log')?.[0]).toContain('not found');
    expect(declaredTools(script.calls[1])).toContain('read_debug_log');
    expect(executed).toEqual(['read_debug_log']);
  });

  it('seeds groups from a restored conversation in the first request', async () => {
    const { script, runtime } = setup(['debug_log', 'nope']);
    script.queue(reply('hi'));
    await runtime.agent.prompt('hello');
    expect(declaredTools(script.calls[0])).toEqual(['inspect_canvas', 'load_tools', 'read_debug_log']);
  });

  it('limits repeated loads and stops a run that keeps calling tools that do not exist', async () => {
    const looping = setup();
    looping.script.queue(...Array.from({ length: 8 }, () => loadGroups('csv')), reply('done'));
    await looping.runtime.agent.prompt('go');
    expect(toolResultText(looping.script.calls.at(-1), 'load_tools')?.at(-1)).toContain('tool_limit');

    const lost = setup();
    lost.script.queue(...Array.from({ length: 40 }, () => call('made_up_tool')));
    await lost.runtime.agent.prompt('go');
    expect(lost.script.calls.length).toBeLessThanOrEqual(27);
  });

  it('does not count load_tools against the per-message tool budget', async () => {
    const { script, runtime } = setup();
    const loads = Array.from({ length: 6 }, () => loadGroups('csv'));
    script.queue(...loads, ...Array.from({ length: 24 }, () => call('inspect_canvas')), reply('done'));
    await runtime.agent.prompt('go');
    expect(executed).toHaveLength(24);
  });

  it('forwards the stable sessionId to streamFn on every turn', async () => {
    const { script, runtime } = setup([], 'conv-session-42');
    script.queue(loadGroups('csv'), reply('first'));
    await runtime.agent.prompt('load csv');
    script.queue(reply('second'));
    await runtime.agent.prompt('next');
    expect(script.sessionIds).toEqual(['conv-session-42', 'conv-session-42', 'conv-session-42']);
  });
});
