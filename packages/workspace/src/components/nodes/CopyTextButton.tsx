import { useLocale } from '../../localization/LocaleProvider';
import { CopyIcon } from '../Icons';
import { Tooltip } from '../Tooltip';
import { useNodeActions } from './NodeViewContext';

export const CopyTextButton = ({ text, label }: { text: string; label?: string }) => {
  const { t } = useLocale();
  const { copyText } = useNodeActions();
  if (!text.trim()) return null;
  const shownLabel = label ?? t('chat.copyPrompt');
  return (
    <span className="absolute right-[4px] top-[4px] opacity-0 transition-opacity focus-within:opacity-100 group-hover/prompt:opacity-100 motion-reduce:transition-none">
      <Tooltip label={shownLabel}>
        <button
          type="button"
          aria-label={shownLabel}
          onClick={() => copyText(text)}
          className="flex size-[24px] items-center justify-center rounded-[5px] bg-[#252a33] text-gray-300 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300/70"
        >
          <CopyIcon className="size-[11px]" aria-hidden="true" />
        </button>
      </Tooltip>
    </span>
  );
};
