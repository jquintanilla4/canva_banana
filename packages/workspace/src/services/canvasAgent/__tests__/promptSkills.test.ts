import { describe, expect, it } from 'vitest';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage, fauxToolCall, type TranscriptContext, type UserMessage } from '@earendil-works/pi-ai';
import { obj } from '@earendil-works/pi-schema';
import { createCanvasAgent, MAX_CONTEXT_TEXT_CHARS, prepareAgentContext } from '../createCanvasAgent';
import { getCanvasAgentModel } from '../agentModel';
import { DEFAULT_CANVAS_AGENT_MODEL_ID } from '../../openRouterChatService';
import { getHappyWanAction } from '../../happyWanConfig';
import { createScriptedAgentStream, loadGroups, reply } from '../../../test/scriptedAgentStream';
import {
  applyPromptSkillSuggestion,
  extractInvokedPromptSkills,
  filterPromptSkills,
  findPromptSkill,
  findPromptSkillTrigger,
  isPromptSkillNamed,
  PROMPT_SKILLS,
} from '../promptSkills';

const fakeTool = (name: string): AgentTool => ({
  name,
  label: name,
  description: `Fake ${name}`,
  parameters: obj({}),
  execute: async () => ({ content: [{ type: 'text', text: `${name} ok` }], details: {} }),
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

const userMessageText = (context: TranscriptContext | undefined) => context?.messages
  .filter(message => message.role === 'user')
  .map(message => (typeof message.content === 'string'
    ? message.content
    : message.content.map(part => ('text' in part ? part.text : '')).join('\n')));

const toolResultText = (context: TranscriptContext | undefined, name: string) => context?.messages
  .filter(message => message.role === 'toolResult' && message.toolName === name)
  .map(message => (message.role === 'toolResult' ? message.content.map(part => (part.type === 'text' ? part.text : '')).join('') : ''));

const userMsg = (content: string): UserMessage => ({ role: 'user', content, timestamp: 1 });

describe('promptSkills', () => {
  it('bundles all four sanitized skills under the context text cap', () => {
    expect(PROMPT_SKILLS.map(skill => skill.id)).toEqual(['kling-4.5', 'seedance-2.5', 'seedance-2.6', 'happywan']);
    PROMPT_SKILLS.forEach(skill => {
      expect(skill.content.length).toBeGreaterThan(1000);
      expect(skill.content.length).toBeLessThan(MAX_CONTEXT_TEXT_CHARS);
      expect(skill.content).not.toMatch(/npx skills|kling-plugin|EvoLink|Timed director shot list for this video\./i);
    });
  });

  it('extracts $ commands and aliases while ignoring prices and unknown tokens', () => {
    expect(extractInvokedPromptSkills('Use $kling-4.5 for this $100 scene and $happywan, not $unknown').map(skill => skill.id))
      .toEqual(['kling-4.5', 'happywan']);
    expect(extractInvokedPromptSkills('$sd-2.5 and $sd26. plus $sd25-pe and $happy-wan').map(skill => skill.id))
      .toEqual(['seedance-2.5', 'seedance-2.6', 'happywan']);
    expect(findPromptSkill('$seedance-2.5')?.id).toBe('seedance-2.5');
    expect(findPromptSkill('SD 2.6')).toBeUndefined();
    expect(findPromptSkill('Seedance 2.6')?.id).toBe('seedance-2.6');
  });

  it.each(['Use:', '请用：', 'この動画に', '다음：'])('matches commands after %s in both the menu and request', prefix => {
    expect(findPromptSkillTrigger(prefix + '$', prefix.length + 1)?.start).toBe(prefix.length);
    expect(extractInvokedPromptSkills(prefix + '$happywan')[0]?.id).toBe('happywan');
  });

  it('checks the full skill name or alias in the latest request', () => {
    const seedance = findPromptSkill('sd25');
    expect(isPromptSkillNamed([userMsg('请用SD25技能')], seedance)).toBe(true);
    expect(isPromptSkillNamed([userMsg('Use Seedance 2.5'), userMsg('Budget USD250')], seedance)).toBe(false);
  });

  it('detects $ autocomplete triggers, filters candidates, and inserts selections', () => {
    expect(findPromptSkillTrigger('$', 1)).toEqual({ start: 0, end: 1, query: '' });
    expect(findPromptSkillTrigger('Use $ha', 7)).toEqual({ start: 4, end: 7, query: 'ha' });
    expect(findPromptSkillTrigger('foo$ha', 6)).toBeNull();
    expect(findPromptSkillTrigger('$seedance-2.6', 11)).toBeNull();
    expect(findPromptSkillTrigger('Use $happywan now', 17)).toBeNull();
    expect(filterPromptSkills('').map(skill => skill.id)).toEqual(['kling-4.5', 'seedance-2.5', 'seedance-2.6', 'happywan']);
    expect(filterPromptSkills('sd').map(skill => skill.id)).toEqual(['seedance-2.5', 'seedance-2.6']);
    expect(filterPromptSkills('hap').map(skill => skill.id)).toEqual(['happywan']);

    const trigger = findPromptSkillTrigger('Try $ha for this', 7);
    expect(trigger).not.toBeNull();
    const applied = applyPromptSkillSuggestion('Try $ha for this', trigger!, PROMPT_SKILLS[3]);
    expect(applied).toEqual({ nextDraft: 'Try $happywan for this', nextCaret: 14 });
    const atEnd = applyPromptSkillSuggestion('$kl', { start: 0, end: 3, query: 'kl' }, PROMPT_SKILLS[0]);
    expect(atEnd).toEqual({ nextDraft: '$kling-4.5 ', nextCaret: 11 });
  });

  it('routes the HappyWan extension example to the extension action', () => {
    const example = findPromptSkill('happywan')?.content.split('### Extension\n\n> ')[1].split('\n\n')[0];
    expect(example).toContain('Shot 2.');
    expect(getHappyWanAction(example, true)).toBe('extend');
  });

  it('keeps long briefs and multiple guides complete within the per-message budget', () => {
    const brief = '$seedance-2.5 $seedance-2.6 ' + '雨'.repeat(11_900);
    const messages = prepareAgentContext([userMsg(brief)], undefined, new Set());
    const texts = messages.map(message => String(message.content));
    expect(texts.at(-1)).toContain(brief);
    expect(texts.at(-1)).toContain('都请用中文');
    for (const skill of PROMPT_SKILLS.slice(1, 3)) expect(texts).toContainEqual(expect.stringContaining(skill.content));
    for (const text of texts) expect(text.length).toBeLessThanOrEqual(MAX_CONTEXT_TEXT_CHARS);
  });

  it('keeps tool declarations bounded across toggles and retains loaded groups', async () => {
    const script = createScriptedAgentStream();
    const runtime = createCanvasAgent({
      model: getCanvasAgentModel(DEFAULT_CANVAS_AGENT_MODEL_ID),
      streamFn: script.streamFn,
      coreTools: [],
      groupTools: { csv: [fakeTool('start_csv_batch')] },
    });
    script.queue(loadGroups('csv'));
    for (let index = 0; index < 55; index += 1) {
      const enabled = index % 2 === 0;
      runtime.setSkillsEnabled(enabled);
      script.queue(reply('ok'));
      await runtime.agent.prompt('hello');
      const context = script.calls.at(-1);
      expect(context.messages.length).toBeLessThanOrEqual(120);
      expect(declaredTools(context)).toContain('start_csv_batch');
      expect(declaredTools(context).includes('load_prompt_skill')).toBe(enabled);
    }
  });

  it('only attaches invoked skills to the latest user turn when enabled', () => {
    const messages = [userMsg('$kling-4.5 old turn'), userMsg('new turn without command')];
    expect(prepareAgentContext(messages)).toBe(messages);
    expect(prepareAgentContext(messages, undefined, new Set())).toBe(messages);

    const invoked = prepareAgentContext([userMsg('$kling-4.5 old turn'), userMsg('Write with $happywan')], undefined, new Set());
    expect(String(invoked[0].content)).toBe('$kling-4.5 old turn');
    expect(String(invoked[1].content)).toContain('Activated prompting skill $happywan');
    expect(String(invoked[1].content)).toContain('HappyWan and HappyWan Prime Prompting Skill');
  });

  it('exposes load_prompt_skill and $ skill injection only when skillsEnabled is true', async () => {
    const script = createScriptedAgentStream();
    const runtime = createCanvasAgent({
      model: getCanvasAgentModel(DEFAULT_CANVAS_AGENT_MODEL_ID),
      streamFn: script.streamFn,
      coreTools: [fakeTool('inspect_canvas')],
      groupTools: {},
    });

    script.queue(reply('Normal reply.'));
    await runtime.agent.prompt('$kling-4.5 Make a scene');
    expect(declaredTools(script.calls[0])).toEqual(['inspect_canvas', 'load_tools']);
    expect(userMessageText(script.calls[0])?.[0]).toBe('$kling-4.5 Make a scene');
    expect(runtime.agent.state.systemPrompt).not.toContain('load_prompt_skill');

    runtime.setSkillsEnabled(true);
    script.queue(reply('With Kling 4.5 skill.'));
    await runtime.agent.prompt('$kling-4.5 Make a rain duel');
    expect(declaredTools(script.calls[1])).toEqual(['inspect_canvas', 'load_prompt_skill', 'load_tools']);
    expect(runtime.agent.state.systemPrompt).toContain('never automatic');
    expect(userMessageText(script.calls[1])?.[1]).toContain('Kling 4.5 Preview Prompting Skill');

    script.queue(
      fauxAssistantMessage([fauxToolCall('load_prompt_skill', { skill: 'seedance-2.5' }, { id: 'call-skill-ok' })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxToolCall('load_prompt_skill', { skill: 'bogus-skill' }, { id: 'call-skill-bad' })], { stopReason: 'toolUse' }),
      reply('Loaded.'),
    );
    await runtime.agent.prompt('Use the Seedance 2.5 prompting skill');
    expect(userMessageText(script.calls[3])?.at(-1)).toContain('Seedance 2.5 Prompt Optimizer');
    expect(userMessageText(script.calls[4])?.at(-1)).toContain('Seedance 2.5 Prompt Optimizer');
    expect(toolResultText(script.calls[3], 'load_prompt_skill')?.[0]).not.toContain('instructions');
    expect(toolResultText(script.calls[4], 'load_prompt_skill')?.[1]).toContain('unknown_skill');

    script.queue(
      fauxAssistantMessage([fauxToolCall('load_prompt_skill', { skill: 'seedance-2.5' }, { id: 'unrequested' })], { stopReason: 'toolUse' }),
      reply('Next.'),
    );
    await runtime.agent.prompt('Something else');
    expect(toolResultText(script.calls.at(-1), 'load_prompt_skill')?.at(-1)).toContain('skill_not_requested');
    expect(JSON.stringify(script.calls.at(-1))).not.toContain('Seedance 2.5 Prompt Optimizer');
    runtime.setSkillsEnabled(false);
    script.queue(reply('Off again.'));
    await runtime.agent.prompt('$happywan test');
    expect(JSON.stringify(script.calls.at(-1))).not.toContain('Seedance 2.5 Prompt Optimizer');
    expect(declaredTools(script.calls.at(-1))).toEqual(['inspect_canvas', 'load_tools']);
    expect(userMessageText(script.calls.at(-1))?.at(-1)).toBe('$happywan test');
  });
});
