import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { LayerUpIcon, StopIcon } from '../Icons';
import { resizeTextareaToContent } from '../../utils/textareaAutosize';
import { usePromptSkillAutocomplete } from './usePromptSkillAutocomplete';
import { PromptSkillsMenu } from './PromptSkillsBar';

type ChatComposerProps = {
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isRunning: boolean;
  disabled?: boolean;
  skillsEnabled?: boolean;
  maxHeight: number;
  children?: React.ReactNode;
  accessory?: React.ReactNode;
  onDropFiles?: (files: File[]) => void;
};

const ACTION_BUTTON_CLASS = 'absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-600';

export const ChatComposer: React.FC<ChatComposerProps> = ({
  draft,
  onDraftChange,
  onSubmit,
  onStop,
  isRunning,
  disabled = false,
  skillsEnabled = false,
  maxHeight,
  children,
  accessory,
  onDropFiles,
}) => {
  const { t } = useLocale();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { input, menu } = usePromptSkillAutocomplete(textareaRef, draft, onDraftChange, skillsEnabled && !disabled && !isRunning);

  const resize = useCallback(() => {
    if (textareaRef.current) resizeTextareaToContent(textareaRef.current, maxHeight);
  }, [maxHeight]);
  useLayoutEffect(resize, [draft, resize]);

  return (
    <form
      className="relative"
      onDragOver={onDropFiles ? event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      } : undefined}
      onDrop={onDropFiles ? event => {
        if (event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        onDropFiles(Array.from(event.dataTransfer.files));
      } : undefined}
      onSubmit={event => {
        event.preventDefault();
        if (!isRunning) onSubmit();
      }}
    >
      {children}
      {menu && <PromptSkillsMenu {...menu} />}
      <textarea
        ref={textareaRef}
        value={draft}
        {...input}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          input.onKeyDown(event);
          if (event.defaultPrevented) return;
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        aria-label={t('chat.message')}
        placeholder={t('agent.placeholder')}
        rows={3}
        className={`min-h-20 w-full resize-none rounded-lg border border-white/10 bg-black/35 py-2 pl-3 ${accessory ? 'pr-20' : 'pr-12'} text-sm leading-5 text-white outline-none transition-colors placeholder:text-gray-500 focus:border-cyan-300/60`}
      />
      {accessory}
      {isRunning ? (
        <button type="button" onClick={onStop} aria-label={t('agent.stop')} title={t('agent.stop')} className={`${ACTION_BUTTON_CLASS} bg-gray-700 hover:bg-gray-600`}>
          <StopIcon className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button type="submit" aria-label={t('common.send')} disabled={disabled || !draft.trim()} className={`${ACTION_BUTTON_CLASS} bg-green-600 hover:bg-green-500`}>
          <LayerUpIcon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
        </button>
      )}
    </form>
  );
};
