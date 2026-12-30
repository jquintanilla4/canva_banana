import type { Translate } from '../../../localization/index.mjs';
import { useLocale } from '../localization/LocaleProvider';
import { useEffect, useState } from 'react';
import {
  formatSeedanceFinalResolution,
  isSeedanceTaskId,
  type SeedanceDraft,
  type SeedanceFinalResolution,
} from '../services/seedanceDraft/draft';
import { getSeedanceDraftFinalizer } from '../services/seedanceDraft/finalizers';
import { getSavedDraftFinalization, hasSeedanceFinalVideo } from '../services/seedanceDraft/journal';
import type { CanvasImage } from '../types';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../utils/canvasInteractionBoundary';

const LOWERCASE_PROVIDER = /\bfal\b/g;

export const SeedanceDraftActions = ({ draft, modelId, images, onRender, onClearPending, scrub }: {
  draft: SeedanceDraft;
  modelId?: string;
  images: readonly CanvasImage[];
  onRender: (resolution: SeedanceFinalResolution, recoveryId?: string) => void;
  onClearPending?: (resolution: SeedanceFinalResolution) => void;
  scrub?: (text: string) => string;
}) => {
  const { t: translate } = useLocale();
  const t: Translate = (key, values) => {
    const text = translate(key, values);
    return scrub ? scrub(text.replace(LOWERCASE_PROVIDER, 'FAL')) : text;
  };
  const { providerLabel, resolutions } = getSeedanceDraftFinalizer(draft.provider, modelId);
  const taskIdLabel = t(draft.provider === 'volcengine' ? 'draft.arkTaskId' : 'draft.falRequestId');
  const [recovery, setRecovery] = useState<{ resolution: SeedanceFinalResolution; taskId: string; confirmClear?: boolean }>();
  const [now, updateTime] = useState(Date.now);
  const { expiresAt } = draft;
  useEffect(() => {
    if (now >= expiresAt) return;
    const delay = Math.min(2 ** 31 - 1, Math.max(0, expiresAt - Date.now()));
    const timer = window.setTimeout(() => updateTime(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [expiresAt, now]);

  return (
    <div {...CANVAS_INTERACTION_BOUNDARY_PROPS} className="relative">
      <div role="group" aria-label={t('draft.render')} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-gray-800 px-2 py-1 text-xs text-white shadow-lg ring-1 ring-yellow-400/60">
        <span className="pr-1">{t('draft.final')}</span>
        {resolutions.map(resolution => {
          const task = getSavedDraftFinalization(draft, resolution);
          const displayResolution = formatSeedanceFinalResolution(resolution);
          const expired = !task && now >= expiresAt;
          const onCanvas = hasSeedanceFinalVideo(images, draft.requestId, resolution);
          const disabled = onCanvas || expired;
          const values = { resolution: displayResolution, provider: providerLabel };
          const label = onCanvas ? displayResolution
            : task?.kind === 'submitting' ? t('draft.recoverAt', values)
            : task?.kind === 'completed' ? t('draft.restoreAt', values)
            : task?.kind === 'submitted' ? t('draft.resumeAt', values)
            : displayResolution;
          const title = onCanvas ? t('draft.finalAlreadyPlaced', values)
            : expired ? t('draft.expired')
            : task?.kind === 'submitting' ? t('draft.recoverWithId', values)
            : task?.kind === 'completed' ? t('draft.restoreVideo', values)
            : task?.kind === 'submitted' ? t('draft.resumeRender', values)
            : t('draft.renderAt', values);
          return (
            <button key={resolution} type="button" aria-label={title} title={title} disabled={disabled} onClick={() => {
              if (task?.kind === 'submitting') setRecovery({ resolution, taskId: task.restoredRequestId ?? '' });
              else onRender(resolution);
            }}
              className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50">
              {label}
            </button>
          );
        })}
      </div>
      {recovery?.confirmClear && onClearPending ? (
        <div className="absolute bottom-full left-1/2 z-10 mb-2 w-72 -translate-x-1/2 rounded-md bg-gray-800 p-3 text-xs text-white shadow-lg">
          <p>{t('draft.chargeWarning', { provider: providerLabel })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => {
              onClearPending(recovery.resolution);
              setRecovery(undefined);
            }} className="rounded bg-white/10 px-2 py-1">{t('draft.clear')}</button>
            <button type="button" onClick={() => setRecovery({ ...recovery, confirmClear: false })} className="rounded px-2 py-1">{t('common.back')}</button>
          </div>
        </div>
      ) : recovery && (
        <form onSubmit={event => {
          event.preventDefault();
          const taskId = recovery.taskId.trim();
          if (!isSeedanceTaskId(taskId)) return;
          onRender(recovery.resolution, taskId);
          setRecovery(undefined);
        }} className="absolute bottom-full left-1/2 z-10 mb-2 flex -translate-x-1/2 items-center gap-2 rounded-md bg-gray-800 p-2 text-xs text-white shadow-lg">
          <input aria-label={taskIdLabel} placeholder={taskIdLabel} value={recovery.taskId}
            onChange={event => setRecovery({ ...recovery, taskId: event.target.value })}
            className="rounded bg-black/25 px-2 py-1" />
          <button type="submit" disabled={!isSeedanceTaskId(recovery.taskId.trim())} className="rounded bg-white/10 px-2 py-1 disabled:opacity-50">{t('draft.resume')}</button>
          {onClearPending && <button type="button" onClick={() => setRecovery({ ...recovery, confirmClear: true })} className="whitespace-nowrap rounded px-2 py-1">{t('draft.clearPending')}</button>}
          <button type="button" onClick={() => setRecovery(undefined)} className="rounded px-2 py-1">{t('common.cancel')}</button>
        </form>
      )}
    </div>
  );
};
