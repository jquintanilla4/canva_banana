import { useId, useMemo, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import { localizeModelStatus } from '../localization/modelUiCopy';
import { getExtraPromptHeight } from '../services/nodeGraph/nodeMetrics';
import { arrangeSettings } from '../services/nodeGraph/settingRows';
import { BlockedNote, NodeFooter } from './nodes/NodeFooter';
import { NodeRunButton } from './nodes/NodeRunButton';
import { NodeSettings } from './nodes/NodeSettings';
import type { PromptBarControl } from './promptBarControls';

export const NODE_TEXTAREA_CLASS_NAME = 'nodrag nopan nowheel nokey block w-full min-h-0 cursor-text appearance-none resize-none overflow-y-auto border-0 bg-transparent px-[9px] py-[8px] text-[12px] leading-[18px] text-gray-100 shadow-none placeholder-gray-500 focus:outline-none disabled:cursor-default disabled:text-gray-200';
export const NODE_TEXT_FRAME_CLASS_NAME = 'nodrag flex min-h-0 flex-col overflow-hidden rounded-[6px] border border-[#2b313b] bg-[#0c0e12] transition-colors hover:border-[#46505f] focus-within:border-sky-300/60!';
export const NODE_TEXTAREA_STYLE: CSSProperties = { colorScheme: 'dark' };

type TextField = { value: string; onChange?: (value: string) => void; placeholder: string };

export type PromptBarNodeParts = { promptNote?: ReactNode; drawings?: ReactNode; results?: ReactNode; runNote?: ReactNode; isReasonShown?: boolean; runWithInputs?: ReactNode; shortReason?: string; isStale?: boolean };

type PromptBarNodeBodyProps = {
  promptField?: ReactNode;
  secondShot?: TextField;
  negative?: TextField;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  idPrefix: string;
  modelPicker: ReactNode;
  controls?: ReadonlyArray<PromptBarControl>;
  parts?: PromptBarNodeParts;
  isRunning: boolean;
  submitDisabled: boolean;
  submitLabel: string;
  submitDisabledReason?: string | null;
  isDraftMode: boolean;
  onSubmit: () => void;
};

const ExtraPrompt = ({ field, label, ariaLabel, onKeyDown }: {
  field: TextField;
  label: string;
  ariaLabel: string;
  onKeyDown: PromptBarNodeBodyProps['onKeyDown'];
}) => (
  <div className="shrink-0 px-[10px] pb-[6px] pt-[6px]">
    <span className="block h-[18px] text-[11px] leading-[15px] text-[#8a93a1]">{label}</span>
    <div className={NODE_TEXT_FRAME_CLASS_NAME} style={{ height: getExtraPromptHeight(field.value) }}>
      <textarea
        value={field.value}
        onChange={event => field.onChange?.(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={field.placeholder}
        disabled={!field.onChange}
        aria-label={ariaLabel}
        className={`${NODE_TEXTAREA_CLASS_NAME} flex-1`}
        style={NODE_TEXTAREA_STYLE}
      />
    </div>
  </div>
);

export const PromptBarNodeBody = ({
  promptField, secondShot, negative, onKeyDown, idPrefix, modelPicker, controls = [], parts = {},
  isRunning, submitDisabled, submitLabel, submitDisabledReason, isDraftMode, onSubmit,
}: PromptBarNodeBodyProps) => {
  const { locale, t } = useLocale();
  const reasonId = useId();
  const sections = useMemo(() => arrangeSettings(controls), [controls]);
  const reason = submitDisabledReason && !isRunning ? (locale === 'en' ? submitDisabledReason : localizeModelStatus(submitDisabledReason, t)) : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="prompt-bar-node">
      <div className="flex h-[28px] shrink-0 items-center px-[10px]">{modelPicker}</div>
      {sections.filter(({ id }) => id === 'setup').map(section => <NodeSettings key={section.id} section={section} idPrefix={idPrefix} />)}
      {promptField && (
        <div className="flex min-h-0 flex-1 flex-col px-[10px] py-[6px]">
          <div className={`group/prompt relative flex-1 ${NODE_TEXT_FRAME_CLASS_NAME}`}>
            {parts.promptNote}
            {promptField}
          </div>
        </div>
      )}
      {parts.drawings}
      {secondShot && <ExtraPrompt field={secondShot} label={t('prompt.multi')} ariaLabel={t('prompt.multiInput')} onKeyDown={onKeyDown} />}
      {negative && <ExtraPrompt field={negative} label={t('prompt.negative')} ariaLabel={t('prompt.negativeInput')} onKeyDown={onKeyDown} />}
      {sections.filter(({ id }) => id !== 'setup').map(section => <NodeSettings key={section.id} section={section} idPrefix={idPrefix} />)}
      {parts.results}
      <NodeFooter note={reason && !parts.isReasonShown ? <BlockedNote id={reasonId} reason={reason} short={parts.shortReason} /> : <>{parts.runNote}{reason && <span id={reasonId} className="sr-only">{reason}</span>}</>}>
        {parts.runWithInputs}
        <NodeRunButton
          label={submitLabel}
          reasonId={reason ? reasonId : undefined}
          isRunning={isRunning}
          isDraftMode={isDraftMode}
          isStale={parts.isStale}
          disabled={isRunning || submitDisabled}
          onRun={onSubmit}
        />
      </NodeFooter>
    </div>
  );
};
