import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { dropReviewSteps } from '../../hooks/useNodeChains';
import { useNodeThumbnail } from '../../hooks/useNodeThumbnail';
import { useLocale } from '../../localization/LocaleProvider';
import { getChainNote, hasParallelSteps } from '../../services/nodeGraph/chainSchedule';
import type { ChainReview, ChainReviewInput, ChainReviewStep } from '../../services/nodeGraph/chainReview';
import { getWorkspacePortal } from '../../services/runtimeConfig';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { isRepeatClick, shieldFromRepeatPress } from '../../utils/repeatClicks';
import { OVERLAY_LAYER_CLASS_NAMES } from '../../utils/overlayLayers';
import { BypassIcon, PlayIcon } from '../Icons';
import { NodeKindIcon } from './NodeKindIcon';

const MAX_INPUTS = 4;

const InputThumbnail = ({ input }: { input: ChainReviewInput }) => {
  const { t } = useLocale();
  const url = useNodeThumbnail(input.item);
  const className = 'flex size-[30px] shrink-0 items-center justify-center overflow-hidden rounded-[5px] bg-[#252a33] text-[11px] font-semibold tabular-nums text-gray-300';
  if (input.fromStep !== undefined) {
    const label = t('nodes.chain.fromStep', { step: input.fromStep });
    return <span className={className} title={label}><span aria-hidden="true">{input.fromStep}</span><span className="sr-only">{label}</span></span>;
  }
  return <span className={className} aria-hidden="true">{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <NodeKindIcon kind="nodes.kind.picture" className="size-[13px]" />}</span>;
};

const StepRow = ({ step, position, isKept, onToggle }: { step: ChainReviewStep; position: number; isKept: boolean; onToggle: () => void }) => {
  const { name, modelName, details, inputs, kindLabel, wasInterrupted, cost } = step;
  const { t } = useLocale();
  const shownInputs = inputs.slice(0, MAX_INPUTS);
  return (
    <li>
      <label className={`flex cursor-pointer items-center gap-[11px] rounded-[8px] px-[10px] py-[8px] transition-colors hover:bg-white/5 ${isKept ? '' : 'opacity-50'}`}>
        <input type="checkbox" checked={isKept} onChange={onToggle} className="size-[15px] shrink-0 accent-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70" />
        <span className="w-[16px] shrink-0 text-right text-[12px] tabular-nums text-gray-500">{position}</span>
        <NodeKindIcon kind={kindLabel} className="size-[16px] shrink-0 text-gray-400" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium leading-[18px] text-gray-100">{name}</span>
          <span className="block truncate text-[12px] leading-[16px] text-gray-400">{[modelName, ...details].filter(Boolean).join(' · ')}</span>
          {wasInterrupted && <span className="block text-[12px] leading-[16px] text-amber-200/90">{t('nodes.run.interrupted')}</span>}
        </span>
        {cost === 'free' && <span className="shrink-0 rounded-[4px] bg-emerald-400/10 px-[6px] text-[11px] font-medium leading-[18px] text-emerald-200">{t('nodes.chain.free')}</span>}
        <span className="flex shrink-0 items-center gap-[4px]">
          {shownInputs.map((input, index) => <InputThumbnail key={index} input={input} />)}
          {inputs.length > MAX_INPUTS && <span className="text-[11px] tabular-nums text-gray-400">+{inputs.length - MAX_INPUTS}</span>}
        </span>
      </label>
    </li>
  );
};

type NodeChainDialogProps = {
  review: ChainReview;
  title: string;
  onConfirm: (steps: ChainReviewStep[]) => void;
  onClose: () => void;
};

export const NodeChainDialog = ({ review: { steps, blocked, bypassed }, title, onConfirm, onClose }: NodeChainDialogProps) => {
  const { t } = useLocale();
  const [droppedIds, setDroppedIds] = useState<ReadonlySet<string>>(new Set());
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const hasAnswered = useRef(false);
  const titleId = useId();
  const noteId = useId();
  const kept = useMemo(() => dropReviewSteps(steps, droppedIds), [droppedIds, steps]);
  const noted = kept.length > 0 ? kept : steps;
  const keptIds = new Set(kept.map(({ nodeId }) => nodeId));

  useEffect(() => {
    const previous = document.activeElement;
    (confirmRef.current?.disabled ? panelRef.current : confirmRef.current)?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => shieldFromRepeatPress(OVERLAY_LAYER_CLASS_NAMES.blockingModal), []);

  const answer = (respond: () => void) => {
    if (hasAnswered.current) return;
    hasAnswered.current = true;
    shieldFromRepeatPress(OVERLAY_LAYER_CLASS_NAMES.blockingModal);
    respond();
  };

  const toggle = (nodeId: string) => {
    if (!keptIds.has(nodeId)) {
      const needed = new Set([nodeId]);
      [...steps].reverse().forEach(step => {
        if (needed.has(step.nodeId)) step.needs.forEach(sourceId => needed.add(sourceId));
      });
      setDroppedIds(current => new Set([...current].filter(id => !needed.has(id))));
      return;
    }
    const remaining = new Set(dropReviewSteps(kept, new Set([nodeId])).map(step => step.nodeId));
    setDroppedIds(new Set(steps.map(step => step.nodeId).filter(id => !remaining.has(id))));
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.repeat && event.key === 'Enter') event.preventDefault();
    if (event.key === 'Escape') {
      event.preventDefault();
      answer(onClose);
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [...panelRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? []];
    const edge = event.shiftKey ? controls[0] : controls[controls.length - 1];
    if (document.activeElement !== edge && document.activeElement !== panelRef.current) return;
    event.preventDefault();
    controls.at(event.shiftKey ? -1 : 0)?.focus();
  };
  const latestKeyDown = useRef(handleKeyDown);
  useLayoutEffect(() => { latestKeyDown.current = handleKeyDown; });
  useEffect(() => {
    const panel = panelRef.current;
    const listen = (event: KeyboardEvent) => latestKeyDown.current(event);
    panel?.addEventListener('keydown', listen);
    return () => panel?.removeEventListener('keydown', listen);
  }, []);

  return createPortal(
    <div
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      className={`fixed inset-0 ${OVERLAY_LAYER_CLASS_NAMES.blockingModal} flex items-center justify-center bg-black/60 p-[16px]`}
    >
      <button type="button" aria-hidden="true" tabIndex={-1} onClick={event => { if (!isRepeatClick(event)) answer(onClose); }} className="absolute inset-0 cursor-default" data-testid="node-chain-backdrop" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={noteId}
        tabIndex={-1}
        className="relative flex max-h-full w-full max-w-[500px] flex-col rounded-[12px] border border-[#343a44] bg-[#15181e] text-gray-100 shadow-2xl shadow-black/60 outline-none"
        data-testid="node-chain-dialog"
      >
        <header className="shrink-0 px-[20px] pb-[12px] pt-[18px]">
          <h2 id={titleId} className="text-[15px] font-semibold leading-[20px]">{title}</h2>
          <p id={noteId} className="mt-[4px] text-[13px] leading-[18px] text-gray-400">{t(steps.length === 0 ? 'nodes.chain.allBlocked' : getChainNote(noted.map(({ cost }) => cost === 'free'), hasParallelSteps(noted)))}</p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[10px]">
          {steps.length > 0 && (
            <ol aria-label={t('nodes.chain.steps')}>
              {steps.map((step, index) => <StepRow key={step.nodeId} step={step} position={index + 1} isKept={keptIds.has(step.nodeId)} onToggle={() => toggle(step.nodeId)} />)}
            </ol>
          )}
          {blocked.length > 0 && (
            <section className={steps.length > 0 ? 'mt-[10px] border-t border-[#262b34] pt-[12px]' : ''}>
              <h3 className="px-[10px] text-[12px] leading-[16px] text-gray-400">{t('nodes.chain.blocked', { count: blocked.length })}</h3>
              <ul className="pb-[6px] pt-[2px]">
                {blocked.map(({ nodeId, name, modelName, reason }) => (
                  <li key={nodeId} className="px-[10px] py-[6px]">
                    <span className="block truncate text-[13px] leading-[18px] text-gray-200">{[name, modelName].filter(Boolean).join(' · ')}</span>
                    <span className="block text-[12px] leading-[16px] text-amber-200/90">{reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {bypassed.length > 0 && (
            <section className="mt-[10px] border-t border-[#262b34] pb-[6px] pt-[12px]" data-testid="node-chain-bypassed">
              <h3 className="px-[10px] text-[12px] leading-[16px] text-gray-400">{t('nodes.chain.bypassed', { count: bypassed.length })}</h3>
              <ul className="pt-[2px]">
                {bypassed.map(({ nodeId, name, modelName }) => (
                  <li key={nodeId} className="flex items-center gap-[8px] px-[10px] py-[6px] text-[13px] leading-[18px] text-gray-300">
                    <BypassIcon className="size-[13px] shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="min-w-0 truncate">{[name, modelName].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <footer className="mt-[8px] flex shrink-0 items-center justify-end gap-[8px] border-t border-[#262b34] px-[20px] py-[14px]">
          <button type="button" onClick={() => answer(onClose)} className="h-[32px] rounded-[7px] px-[14px] text-[13px] text-gray-200 transition-colors hover:bg-[#252a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70">
            {t(steps.length > 0 ? 'common.cancel' : 'menu.close')}
          </button>
          {steps.length > 0 && (
            <button
              ref={confirmRef}
              type="button"
              disabled={kept.length === 0}
              onClick={event => { if (!isRepeatClick(event)) answer(() => onConfirm(kept)); }}
              className="flex h-[32px] items-center gap-[8px] rounded-[7px] bg-blue-600 px-[16px] text-[13px] font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:bg-[#252a33] disabled:text-gray-400"
            >
              <PlayIcon className="size-[10px]" aria-hidden="true" />
              {t(kept.length === 1 ? 'nodes.chain.confirm.one' : 'nodes.chain.confirm', { count: kept.length })}
            </button>
          )}
        </footer>
      </div>
    </div>,
    getWorkspacePortal(),
  );
};
