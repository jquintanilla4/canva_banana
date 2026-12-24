import type { ReactNode } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { CancelIcon } from '../Icons';
import { useNodeActions } from './NodeViewContext';

export const NODE_BUTTON_CLASS_NAME = 'nodrag flex h-[28px] shrink-0 items-center justify-center gap-[7px] rounded-[6px] bg-[#252a33] px-[12px] text-[12px] text-gray-100 transition-colors hover:bg-[#313845] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300/70';

export const NodeFooter = ({ note, children }: { note: ReactNode; children?: ReactNode }) => (
  <footer className="mt-auto flex h-[45px] shrink-0 items-center gap-[8px] border-t border-[#262b34] px-[10px] text-[11.5px] leading-[14px] text-[#98a1ae]">
    <div className="line-clamp-2 min-w-0 flex-1 break-words group-data-[node-bypassed]/node:relative group-data-[node-bypassed]/node:z-20 group-data-[node-bypassed]/node:text-slate-300">{note}</div>
    {children}
  </footer>
);

export const BlockedNote = ({ id, reason, short }: { id: string; reason: string; short?: string }) => (
  short
    ? <span title={reason}><span aria-hidden="true">{short}</span><span id={id} className="sr-only">{reason}</span></span>
    : <span id={id} title={reason}>{reason}</span>
);

export const InterruptedNote = ({ id }: { id: string }) => {
  const { t } = useLocale();
  const { dismissInterrupted } = useNodeActions();
  const note = t('nodes.run.interrupted');
  const dismissLabel = t('nodes.run.dismissInterrupted');
  return (
    <span className="flex items-center gap-[4px] text-amber-200" data-testid="node-interrupted">
      <span className="line-clamp-2 min-w-0" title={note}>{note}</span>
      <button
        type="button"
        aria-label={dismissLabel}
        title={dismissLabel}
        onClick={() => dismissInterrupted(id)}
        className="nodrag flex size-[24px] shrink-0 items-center justify-center rounded-[5px] text-gray-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70"
      >
        <CancelIcon className="size-[10px]" aria-hidden="true" />
      </button>
    </span>
  );
};
