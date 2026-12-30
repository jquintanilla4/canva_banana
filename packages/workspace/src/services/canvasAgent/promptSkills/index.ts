import { contentText } from '@earendil-works/pi-ai';
import { appendUserNote } from '../appendUserNote';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { HAPPYWAN_SKILL_CONTENT } from './happyWanSkill';
import { KLING_45_SKILL_CONTENT } from './kling45Skill';
import { SEEDANCE_25_SKILL_CONTENT } from './seedance25Skill';
import { SEEDANCE_26_SKILL_CONTENT } from './seedance26Skill';

export type PromptSkillId = 'kling-4.5' | 'seedance-2.5' | 'seedance-2.6' | 'happywan';

export type PromptSkill = {
  id: PromptSkillId;
  command: `$${PromptSkillId}`;
  label: string;
  summary: string;
  aliases: readonly string[];
  content: string;
};

export const PROMPT_SKILLS: readonly PromptSkill[] = [
  {
    id: 'kling-4.5',
    command: '$kling-4.5',
    label: 'Kling 4.5',
    summary: 'Kling 4.5 Preview timed beats, @image_1/@image_2 frames, native audio, and 480p draft to 1080p prompting.',
    aliases: ['kling-4.5', 'kling4.5', 'kling-45', 'kling45', 'kling_4_5', 'kling_4.5'],
    content: KLING_45_SKILL_CONTENT,
  },
  {
    id: 'seedance-2.5',
    command: '$seedance-2.5',
    label: 'Seedance 2.5',
    summary: 'Official ByteDance Seedance 2.5 prompt optimizer (sd25-pe) for generation, multimodal references, editing, and extension.',
    aliases: ['seedance-2.5', 'seedance2.5', 'seedance-25', 'seedance25', 'sd-2.5', 'sd2.5', 'sd-25', 'sd25', 'sd25-pe'],
    content: SEEDANCE_25_SKILL_CONTENT,
  },
  {
    id: 'seedance-2.6',
    command: '$seedance-2.6',
    label: 'Seedance 2.6',
    summary: 'Seedance 2.6 shot-list prompting for fast motion, timed cuts, references, dialogue, editing, and extension.',
    aliases: ['seedance-2.6', 'seedance2.6', 'seedance-26', 'seedance26', 'sd-2.6', 'sd2.6', 'sd-26', 'sd26', 'sd26-pe'],
    content: SEEDANCE_26_SKILL_CONTENT,
  },
  {
    id: 'happywan',
    command: '$happywan',
    label: 'HappyWan',
    summary: 'HappyWan and HappyWan Prime prompting for 2–45s text, frames, multimodal references, edits, and extensions.',
    aliases: ['happywan', 'happy-wan', 'happy_wan'],
    content: HAPPYWAN_SKILL_CONTENT,
  },
];

const aliasMap = new Map<string, PromptSkill>();
PROMPT_SKILLS.forEach(skill => {
  aliasMap.set(skill.id.toLowerCase(), skill);
  aliasMap.set(skill.label.toLowerCase(), skill);
  skill.aliases.forEach(alias => aliasMap.set(alias.toLowerCase(), skill));
});

const DOLLAR_TOKEN = /(?:^|[\s([{"'.,;:!?，。！？：；、（「『【\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])\$([A-Za-z][A-Za-z0-9._-]*)?/gu;
const CARET_DOLLAR_TOKEN = new RegExp(DOLLAR_TOKEN.source + '$', 'u');

const normalizeToken = (raw: string): string => raw.trim().replace(/^\$/, '').replace(/[.,;:!?]+$/, '').toLowerCase();

export const findPromptSkill = (query: string): PromptSkill | undefined => aliasMap.get(normalizeToken(query));

export type PromptSkillTrigger = {
  start: number;
  end: number;
  query: string;
};

export const findPromptSkillTrigger = (text: string, caret: number): PromptSkillTrigger | null => {
  const safeCaret = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, safeCaret);
  const match = CARET_DOLLAR_TOKEN.exec(before);
  if (!match || /[A-Za-z0-9._-]/.test(text[safeCaret] ?? '')) return null;
  const query = match[1] ?? '';
  const start = safeCaret - query.length - 1;
  return { start, end: safeCaret, query };
};

export const filterPromptSkills = (query: string): PromptSkill[] => {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...PROMPT_SKILLS];
  return PROMPT_SKILLS.filter(skill => (
    skill.id.toLowerCase().includes(normalized)
    || skill.label.toLowerCase().includes(normalized)
    || skill.aliases.some(alias => alias.toLowerCase().includes(normalized))
  ));
};

export const applyPromptSkillSuggestion = (
  text: string,
  trigger: PromptSkillTrigger,
  skill: PromptSkill,
): { nextDraft: string; nextCaret: number } => {
  const before = text.slice(0, trigger.start);
  const after = text.slice(trigger.end);
  const needsSpace = after.length === 0 || !/^\s/.test(after);
  const insertion = needsSpace ? `${skill.command} ` : skill.command;
  return {
    nextDraft: `${before}${insertion}${after}`,
    nextCaret: before.length + skill.command.length + 1,
  };
};

export const extractInvokedPromptSkills = (text: string): PromptSkill[] => {
  const seen = new Set<PromptSkillId>();
  const matched: PromptSkill[] = [];
  for (const match of text.matchAll(DOLLAR_TOKEN)) {
    const token = match[1];
    if (!token) continue;
    const skill = findPromptSkill(token);
    if (!skill || seen.has(skill.id)) continue;
    seen.add(skill.id);
    matched.push(skill);
  }
  return matched;
};

export const buildPromptSkillsSystemNote = (): string => [
  'Prompting skills are enabled for this chat, but they are strictly opt-in and never automatic.',
  `Available prompting skills: ${PROMPT_SKILLS.map(skill => `${skill.command} (${skill.label}: ${skill.summary})`).join(' | ')}`,
  'Never load or apply a prompting skill on your own. Use a prompting skill only when the user explicitly invokes its $ command (such as $kling-4.5, $seedance-2.5, $seedance-2.6, or $happywan) or explicitly asks by name to use that prompting skill.',
  'When the user explicitly asks to use a prompting skill by name without a $ command, call load_prompt_skill first. When a $ command already attached the skill guide to the user message, follow it directly without needing to call load_prompt_skill again.',
].join('\n');

const latestUserIndex = (messages: AgentMessage[]) => {
  let index = messages.length - 1;
  while (index >= 0 && messages[index].role !== 'user') index -= 1;
  return index;
};

export const isPromptSkillNamed = (messages: AgentMessage[], skill: PromptSkill): boolean => {
  const user = messages[latestUserIndex(messages)];
  if (user?.role !== 'user') return false;
  const text = contentText(user.content);
  return [skill.label, ...skill.aliases].some(name => new RegExp('\\b' + name.replaceAll('.', '\\.') + '\\b', 'i').test(text));
};

export const applyInvokedPromptSkills = (
  messages: AgentMessage[],
  loaded: ReadonlySet<PromptSkill>,
  maxChars: number,
): AgentMessage[] => {
  const index = latestUserIndex(messages);
  const user = messages[index];
  if (user?.role !== 'user') return messages;
  const text = contentText(user.content);
  const skills = new Set([...extractInvokedPromptSkills(text), ...loaded]);
  if (skills.size === 0) return messages;

  const guides = Array.from(skills, skill =>
    `[Activated prompting skill ${skill.command} (${skill.label}) — follow these instructions for this request:]\n${skill.content}`);
  const note = guides.join('\n\n');
  const result = messages.slice();
  if (text.length + 2 + note.length <= maxChars) {
    result[index] = appendUserNote(user, note);
  } else {
    result.splice(index, 0, ...guides.map(content => ({ role: 'user' as const, content, timestamp: user.timestamp })));
  }
  return result;
};
