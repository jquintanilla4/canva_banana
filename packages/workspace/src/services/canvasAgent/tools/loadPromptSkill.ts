import { obj, str } from '@earendil-works/pi-schema';
import { AgentToolError, defineTool } from './defineTool';
import { findPromptSkill, PROMPT_SKILLS, type PromptSkill } from '../promptSkills';

export const LOAD_PROMPT_SKILL_NAME = 'load_prompt_skill';

export const createLoadPromptSkillSpec = (activate: (skill: PromptSkill) => boolean) => defineTool({
  name: LOAD_PROMPT_SKILL_NAME,
  toolClass: 'free',
  description: `Load a bundled prompting skill guide by name. Only call this when the user explicitly asks to use a prompting skill by name or $ command; never load a skill automatically. Available skills: ${PROMPT_SKILLS.map(skill => `${skill.id} (${skill.command})`).join(', ')}.`,
  parameters: obj({
    skill: str({ maxLength: 40, description: 'Skill id or $ command, such as kling-4.5, seedance-2.5, seedance-2.6, or happywan.' }),
  }),
  run: ({ skill }) => {
    const found = findPromptSkill(skill);
    if (!found) {
      throw new AgentToolError('unknown_skill', 'That prompting skill does not exist.', {
        requested: skill,
        availableSkills: PROMPT_SKILLS.map(entry => ({ id: entry.id, command: entry.command, label: entry.label })),
      });
    }
    if (!activate(found)) {
      throw new AgentToolError('skill_not_requested', 'Only load a skill explicitly named in the current user request.');
    }
    return { result: { id: found.id, command: found.command, label: found.label } };
  },
});
