import React from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { PromptSkill } from '../../services/canvasAgent/promptSkills';

export const SkillsCheckbox: React.FC<{ checked: boolean; onChange: (value: boolean) => void }> = ({ checked, onChange }) => {
  const { t } = useLocale();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      title={t('chat.skillsHint')}
      className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${checked ? 'text-cyan-100' : 'text-gray-400 hover:text-gray-200'}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors ${checked ? 'border-cyan-300/80 bg-cyan-400/25 text-cyan-100' : 'border-white/25 bg-white/5 text-transparent'}`}
      >
        <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5">
          <path d="M2.5 6.2 4.8 8.5 9.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {t('chat.skills')}
    </button>
  );
};

export const PromptSkillsMenu: React.FC<{
  listId: string;
  skills: readonly PromptSkill[];
  activeIndex: number;
  onHover: (index: number) => void;
  onSelect: (skill: PromptSkill) => void;
}> = ({ listId, skills, activeIndex, onHover, onSelect }) => {
  const { t } = useLocale();
  return (
    <div
      id={listId}
      role="listbox"
      aria-label={t('chat.skillsBarLabel')}
      className="absolute bottom-full left-0 right-0 z-20 mb-1.5 overflow-hidden rounded-lg border border-white/15 bg-[#091024]/98 py-1 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {skills.map((skill, index) => {
        const selected = index === activeIndex;
        return (
          <button
            key={skill.id}
            type="button"
            id={`${listId}-${index}`}
            role="option"
            tabIndex={-1}
            aria-selected={selected}
            onMouseEnter={() => onHover(index)}
            onMouseDown={event => event.preventDefault()}
            onClick={() => onSelect(skill)}
            className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors ${
              selected ? 'bg-cyan-300/15 text-cyan-100' : 'text-gray-200 hover:bg-white/5'
            }`}
          >
            <span className="font-mono font-semibold text-cyan-200">{skill.command}</span>
            <span className="truncate text-[11px] text-gray-400">{skill.label}</span>
          </button>
        );
      })}
    </div>
  );
};
