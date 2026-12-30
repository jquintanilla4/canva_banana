import { useEffect, useSyncExternalStore } from 'react';
import type { NodeChains } from '../../hooks/useNodeChains';
import { useLocale } from '../../localization/LocaleProvider';
import { describeChainEnding, describeChainProgress } from '../../services/nodeGraph/chainState';
import { CancelIcon, ConfirmIcon, StopIcon } from '../Icons';

const FINISHED_MS = 6000;
const BUTTON_CLASS_NAME = 'flex h-[26px] shrink-0 items-center gap-[6px] whitespace-nowrap rounded-full bg-[#252a33] px-[11px] text-[12px] font-medium text-gray-100 transition-colors hover:bg-[#313845] focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:opacity-50';

export const NodeChainStatus = ({ chains, scrub, onShowNode }: { chains: NodeChains; scrub: (text: string) => string; onShowNode: (nodeId: string) => void }) => {
  const { t } = useLocale();
  const { store, stop, dismiss } = chains;
  const state = useSyncExternalStore(store.subscribe, store.get);
  const isFinished = state?.ending === 'finished';
  useEffect(() => {
    if (!isFinished) return undefined;
    const timer = setTimeout(dismiss, FINISHED_MS);
    return () => clearTimeout(timer);
  }, [dismiss, isFinished]);
  if (!state) return null;
  const { steps, ending, isStopping } = state;
  const failedId = steps.find(({ status }) => status === 'failed')?.nodeId;
  const text = ending ? describeChainEnding(state, scrub, t) : describeChainProgress(state, t);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[78px] z-20 flex justify-center px-[40px]">
      <div className="pointer-events-auto flex min-h-[38px] max-w-full items-center gap-[10px] rounded-[19px] border border-[#343a44] bg-[#15181e]/95 py-[5px] pl-[14px] pr-[6px] text-[12.5px] leading-[17px] text-gray-100 shadow-xl shadow-black/40" data-testid="node-chain-status" data-chain-ending={ending}>
        {!ending && <span className="size-[12px] shrink-0 animate-spin rounded-full border-2 border-gray-600 border-t-sky-300 motion-reduce:animate-none" aria-hidden="true" />}
        {isFinished && <ConfirmIcon className="size-[11px] shrink-0 text-emerald-300" aria-hidden="true" />}
        <span className="min-w-0 max-w-[520px] break-words tabular-nums">{text}</span>
        {!ending && (
          <button type="button" disabled={isStopping} onClick={stop} title={t('nodes.chain.stopHint')} className={BUTTON_CLASS_NAME}>
            <StopIcon className="size-[8px]" aria-hidden="true" />
            {t('nodes.chain.stop')}
          </button>
        )}
        {failedId !== undefined && <button type="button" onClick={() => onShowNode(failedId)} className={BUTTON_CLASS_NAME}>{t('nodes.chain.showFailed')}</button>}
        {ending && (
          <button type="button" aria-label={t('menu.close')} onClick={dismiss} className="flex size-[26px] shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-[#252a33] hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-sky-300/70">
            <CancelIcon className="size-[10px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
