import { useLocale } from '../../localization/LocaleProvider';
import { KEYBOARD_SHORTCUT_LABELS } from '../../utils/keyboardShortcutLabels';
import { PlayIcon, StopIcon } from '../Icons';
import { Tooltip } from '../Tooltip';
import { NODE_BUTTON_CLASS_NAME } from './NodeFooter';

const RUN_BUTTON_CLASS_NAME = 'relative flex h-[28px] shrink-0 items-center justify-center gap-[7px] whitespace-nowrap rounded-[6px] text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:bg-[#252a33] disabled:text-gray-400';

type NodeRunButtonProps = {
  label: string;
  reasonId?: string;
  isRunning: boolean;
  isDraftMode?: boolean;
  isStale?: boolean;
  disabled: boolean;
  onRun: () => void;
};

export const NodeRunButton = ({ label, reasonId, isRunning, isDraftMode = false, isStale = false, disabled, onRun }: NodeRunButtonProps) => {
  const { t } = useLocale();
  const accentClassName = isDraftMode ? 'bg-yellow-400 text-gray-900 hover:bg-yellow-300' : 'bg-blue-600 text-white hover:bg-blue-500';
  const showsStale = isStale && !isRunning;
  return (
    <Tooltip label={showsStale ? t('nodes.run.stale') : label} shortcut={KEYBOARD_SHORTCUT_LABELS.generate}>
      <button
        type="button"
        aria-label={showsStale ? t('nodes.run.staleLabel', { action: label }) : undefined}
        aria-describedby={reasonId}
        disabled={disabled}
        onClick={onRun}
        className={`${RUN_BUTTON_CLASS_NAME} px-[14px] ${accentClassName}`}
      >
        {isRunning
          ? <span className="size-[11px] animate-spin rounded-full border-2 border-gray-600 border-t-gray-200 motion-reduce:animate-none" aria-hidden="true" />
          : <PlayIcon className="size-[9px]" aria-hidden="true" />}
        {isRunning ? t('nodes.run.running') : label}
        {showsStale && <span className="absolute -right-[5px] -top-[5px] size-[12px] rounded-full border-2 border-[#15181e] bg-amber-400" aria-hidden="true" data-testid="node-stale" />}
      </button>
    </Tooltip>
  );
};

export const StopWritingButton = ({ onStop }: { onStop: () => void }) => {
  const { t } = useLocale();
  return (
    <Tooltip label={t('nodes.write.stopHint')}>
      <button type="button" onClick={onStop} className={`${NODE_BUTTON_CLASS_NAME} whitespace-nowrap`}>
        <StopIcon className="size-[8px]" aria-hidden="true" />
        {t('nodes.write.stop')}
      </button>
    </Tooltip>
  );
};

export const RunWithInputsButton = ({ onRun, disabled }: { onRun: () => void; disabled: boolean }) => {
  const { t } = useLocale();
  return (
    <Tooltip label={t('nodes.run.withInputsHint')}>
      <button type="button" disabled={disabled} onClick={onRun} className={`${NODE_BUTTON_CLASS_NAME} whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#252a33]`}>
        {t('nodes.run.withInputs')}
      </button>
    </Tooltip>
  );
};
