import { useCallback, useId, useMemo, useState, type RefObject, type TextareaHTMLAttributes } from 'react';
import {
  applyPromptSkillSuggestion,
  filterPromptSkills,
  findPromptSkillTrigger,
  type PromptSkill,
} from '../../services/canvasAgent/promptSkills';

export const usePromptSkillAutocomplete = (
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  draft: string,
  onDraftChange: (value: string) => void,
  enabled: boolean,
) => {
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  const effectiveCaret = Math.min(caret, draft.length);
  const trigger = useMemo(
    () => (enabled ? findPromptSkillTrigger(draft, effectiveCaret) : null),
    [draft, effectiveCaret, enabled],
  );
  const triggerKey = trigger ? `${trigger.start}:${trigger.query}` : null;
  const matches = useMemo(() => (trigger ? filterPromptSkills(trigger.query) : []), [trigger]);
  const menuOpen = trigger !== null && matches.length > 0 && dismissedKey !== triggerKey;
  const clampedIndex = matches.length > 0 ? activeIndex % matches.length : 0;

  const selectSkill = useCallback((skill: PromptSkill) => {
    if (!trigger) return;
    const { nextDraft, nextCaret } = applyPromptSkillSuggestion(draft, trigger, skill);
    onDraftChange(nextDraft);
    setCaret(nextCaret);
    setActiveIndex(0);
    setDismissedKey(null);
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea || textarea.value !== nextDraft) return;
      textarea.focus();
      textarea.setSelectionRange(nextCaret, nextCaret);
    });
  }, [draft, onDraftChange, textareaRef, trigger]);

  const input = {
    'aria-autocomplete': enabled ? 'list' : undefined,
    'aria-haspopup': enabled ? 'listbox' : undefined,
    'aria-controls': menuOpen ? listId : undefined,
    'aria-activedescendant': menuOpen ? `${listId}-${clampedIndex}` : undefined,
    onChange: event => {
      onDraftChange(event.target.value);
      setCaret(event.target.selectionStart ?? event.target.value.length);
      setActiveIndex(0);
      setDismissedKey(null);
    },
    onBlur: () => setDismissedKey(triggerKey),
    onSelect: event => setCaret(event.currentTarget.selectionStart),
    onKeyDown: event => {
      if (!menuOpen) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex(current => (current + step + matches.length) % matches.length);
      } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
        event.preventDefault();
        selectSkill(matches[clampedIndex]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setDismissedKey(triggerKey);
      }
    },
  } satisfies TextareaHTMLAttributes<HTMLTextAreaElement>;
  const menu = menuOpen ? { listId, skills: matches, activeIndex: clampedIndex, onHover: setActiveIndex, onSelect: selectSkill } : null;
  return { input, menu };
};
