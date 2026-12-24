import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { SeparateStemsActionResult } from '../../hooks/useCanvasItemActions';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import type { StemSeparationProgress } from '../../hooks/useStemSeparation';
import { useLocale } from '../../localization/LocaleProvider';
import { localizeModelStatus } from '../../localization/modelUiCopy';
import { renderUiMessage } from '../../localization/uiMessage';
import type { ModelOptionMapper } from '../../services/nodeGraph/nodePresentation';
import {
  applyStemControl,
  createDefaultStemSettings,
  describeStemSeparationCost,
  isStemPromptRequired,
  isStemSeparationModelId,
  listStemControls,
  SEED_AUDIO_15_MAX_DURATION_SECONDS,
  SEED_AUDIO_15_MAX_PROMPT_CHARS,
  SEED_AUDIO_15_MIN_DURATION_SECONDS,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
  STEM_SEPARATION_MODELS,
  type StemSeparationSettings,
} from '../../services/stemSeparationConfig';
import type { CanvasImage } from '../../types';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { CancelIcon, ChevronDownIcon, SeparateStemsNodeIcon } from '../Icons';

type StemSeparationPopoverProps = {
  item: CanvasImage;
  isRunning: boolean;
  progress?: StemSeparationProgress;
  mapModels?: ModelOptionMapper;
  scrub?: (text: string) => string;
  onRun: (settings: StemSeparationSettings) => void | Promise<SeparateStemsActionResult>;
  onClose: () => void;
};

const identityMap: ModelOptionMapper = options => options;

const SELECT_CLASS_NAME = 'h-9 w-full cursor-pointer appearance-none rounded-lg border border-white/10 bg-transparent py-1 pl-2.5 pr-8 text-[13px] text-gray-100 outline-none transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40 [&>option]:bg-(--stem-surface)';
const BUTTON_BASE_CLASS = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium text-gray-300 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40';
const SECONDARY_BUTTON_CLASS = `${BUTTON_BASE_CLASS} hover:bg-white/8`;
const PRIMARY_BUTTON_CLASS = `${BUTTON_BASE_CLASS} bg-(--stem-accent) px-3.5 text-white hover:brightness-110`;

export function StemSeparationPopover({ item, isRunning, progress, mapModels = identityMap, scrub, onRun, onClose }: StemSeparationPopoverProps) {
  const { locale, t } = useLocale();
  const idPrefix = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPressRef = useRef(false);
  const isMountedRef = useRef(true);
  const [settings, setSettings] = useState<StemSeparationSettings>(() => createDefaultStemSettings());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const active = isRunning || isSubmitting;
  const duration = getMediaDurationSeconds(item);
  const modelOptions = mapModels(STEM_SEPARATION_MODELS);
  const controls = listStemControls(settings);
  const requiresPrompt = isStemPromptRequired(settings.modelId);
  const trimmedPrompt = settings.prompt.trim();
  const durationOutOfRange = settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
    && duration !== undefined
    && (duration < SEED_AUDIO_15_MIN_DURATION_SECONDS || duration > SEED_AUDIO_15_MAX_DURATION_SECONDS);
  const blockReason = durationOutOfRange
    ? t('nodes.blocked.stem_duration_range', { min: SEED_AUDIO_15_MIN_DURATION_SECONDS, max: SEED_AUDIO_15_MAX_DURATION_SECONDS })
    : requiresPrompt && !trimmedPrompt
      ? t('nodes.blocked.prompt_required')
      : undefined;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
      return () => {
        if (dialog.open) dialog.close();
      };
    }
    dialog.setAttribute('open', '');
    return () => {
      dialog.removeAttribute('open');
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const stopPropagation = (event: Event) => {
      event.stopPropagation();
    };
    const handlePointerDown = (event: PointerEvent) => {
      backdropPressRef.current = event.target === dialog;
      event.stopPropagation();
    };
    const handleClick = (event: MouseEvent) => {
      const clickedBackdrop = backdropPressRef.current && event.target === dialog;
      backdropPressRef.current = false;
      if (clickedBackdrop) onClose();
    };
    const handlePointerCancel = () => {
      backdropPressRef.current = false;
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        onClose();
      }
    };
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('click', handleClick);
    dialog.addEventListener('pointercancel', handlePointerCancel);
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('mousedown', stopPropagation);
    dialog.addEventListener('dblclick', stopPropagation);
    dialog.addEventListener('keydown', handleKeyDown);
    dialog.addEventListener('wheel', stopPropagation);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('click', handleClick);
      dialog.removeEventListener('pointercancel', handlePointerCancel);
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('mousedown', stopPropagation);
      dialog.removeEventListener('dblclick', stopPropagation);
      dialog.removeEventListener('keydown', handleKeyDown);
      dialog.removeEventListener('wheel', stopPropagation);
    };
  }, [onClose]);

  const updateControl = (id: string, value: string) => {
    setSettings(current => {
      const result = applyStemControl(current, id, value);
      return result.ok ? result.settings : current;
    });
  };

  const handleSubmit = () => {
    if (active || blockReason !== undefined) return;
    setRunError(null);
    const pending = onRun(settings);
    if (pending && typeof (pending as Promise<SeparateStemsActionResult>).then === 'function') {
      setIsSubmitting(true);
      void (pending as Promise<SeparateStemsActionResult>).then(result => {
        if (!isMountedRef.current) return;
        setIsSubmitting(false);
        if (result.ok || !('error' in result)) {
          onClose();
          return;
        }
        const resolved = typeof result.error === 'string' && locale !== 'en'
          ? localizeModelStatus(result.error, t)
          : renderUiMessage(result.error, t);
        setRunError(scrub ? scrub(resolved) : resolved);
      }, () => {
        if (!isMountedRef.current) return;
        setIsSubmitting(false);
        setRunError(t('nodes.stems.failed'));
      });
      return;
    }
    onClose();
  };

  const progressPercent = progress ? Math.min(100, Math.max(0, Math.round(progress.progress))) : 5;
  const progressLabel = progress?.message
    ? (locale === 'en' ? progress.message : localizeModelStatus(progress.message, t))
    : t('canvas.separatingStems');

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

  const selectControls = controls.filter(control => control.kind === 'select');
  const switchControls = controls.filter(control => control.kind === 'switch');

  return (
    <dialog
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      ref={dialogRef}
      aria-modal="true"
      aria-label={t('nodes.kind.separateStems')}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-32px)] w-[min(460px,calc(100%-32px))] max-w-none overflow-y-auto rounded-2xl border border-white/10 bg-(--stem-surface) p-0 text-left text-gray-200 shadow-2xl backdrop:bg-black/40 [--stem-accent:#145dfb] [--stem-surface:#04060b]"
    >
      <div className="px-4.5 pb-3 pt-3">
        <div className="relative mb-3 flex min-h-8 items-center justify-between pr-9">
          <div className="flex items-center gap-2">
            <SeparateStemsNodeIcon className="h-4 w-4 text-gray-300" aria-hidden="true" />
            <span className="text-[14px] font-semibold text-gray-100">{t('nodes.kind.separateStems')}</span>
          </div>
          <button
            type="button"
            className={`${SECONDARY_BUTTON_CLASS} absolute right-0 top-1/2 h-8 w-8 -translate-y-1/2 px-0 text-gray-400`}
            onClick={onClose}
            aria-label={t('common.cancel')}
          >
            <CancelIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-model`} className="block text-xs font-medium text-gray-400">
              {t('nodes.stems.model')}
            </label>
            <div className="relative">
              <select
                id={`${idPrefix}-model`}
                aria-label={t('nodes.stems.model')}
                value={settings.modelId}
                disabled={active}
                onChange={event => {
                  const next = event.target.value;
                  if (isStemSeparationModelId(next) && next !== settings.modelId) {
                    setRunError(null);
                    setSettings(current => ({ ...current, modelId: next }));
                  }
                }}
                className={SELECT_CLASS_NAME}
              >
                {modelOptions.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-prompt`} className="block text-xs font-medium text-gray-400">
              {t('nodes.stems.promptLabel')}
            </label>
            <textarea
              id={`${idPrefix}-prompt`}
              value={settings.prompt}
              maxLength={SEED_AUDIO_15_MAX_PROMPT_CHARS}
              rows={3}
              disabled={active}
              aria-label={t('nodes.stems.promptLabel')}
              placeholder={t(requiresPrompt ? 'nodes.stems.prompt.samAudio' : 'nodes.stems.prompt.seedAudio')}
              onChange={event => {
                setRunError(null);
                setSettings(current => ({ ...current, prompt: event.target.value }));
              }}
              onKeyDown={handlePromptKeyDown}
              className="block w-full resize-none rounded-lg border border-white/10 bg-white/[0.025] px-2.5 py-2 text-[13px] leading-5 text-gray-100 placeholder-gray-500 outline-none transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40"
            />
          </div>

          {selectControls.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {selectControls.map(control => {
                const label = t(control.labelKey);
                const controlId = `${idPrefix}-${control.id}`;
                return (
                  <div key={control.id} className="space-y-1">
                    <label htmlFor={controlId} className="block text-xs font-medium text-gray-400">
                      {label}
                    </label>
                    <div className="relative">
                      <select
                        id={controlId}
                        aria-label={label}
                        value={control.value}
                        disabled={active}
                        onChange={event => {
                          const value = event.target.value;
                          if (value !== control.value) updateControl(control.id, value);
                        }}
                        className={SELECT_CLASS_NAME}
                      >
                        {control.options.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.labelKey ? t(option.labelKey) : option.value}
                          </option>
                        ))}
                      </select>
                      <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {switchControls.length > 0 && (
            <div className="space-y-2">
              {switchControls.map(control => {
                const label = t(control.labelKey);
                const controlId = `${idPrefix}-${control.id}`;
                const isOn = control.value === 'on';
                return (
                  <div key={control.id} className="flex h-9 items-center justify-between gap-3 rounded-lg border border-white/10 px-2.5 text-[13px] text-gray-100 transition hover:bg-white/5">
                    <label htmlFor={controlId} className="cursor-pointer select-none text-[13px] text-gray-200">
                      {label}
                    </label>
                    <button
                      id={controlId}
                      type="button"
                      role="switch"
                      aria-checked={isOn}
                      aria-label={label}
                      disabled={active}
                      onClick={() => updateControl(control.id, isOn ? 'off' : 'on')}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40 ${isOn ? 'bg-(--stem-accent)' : 'bg-white/15'}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${isOn ? 'translate-x-4.5' : 'translate-x-0.5'}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {active && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2 text-gray-100">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-white/25 border-t-(--stem-accent)"
                  />
                  <span className="truncate font-medium">{progressLabel}</span>
                </div>
                <span className="shrink-0 tabular-nums text-gray-400">{progressPercent}%</span>
              </div>
              <div
                role="progressbar"
                aria-label={t('nodes.kind.separateStems')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className="h-full rounded-full bg-(--stem-accent) transition-[width] duration-300 ease-out animate-pulse"
                  style={{ width: `${Math.max(4, progressPercent)}%` }}
                />
              </div>
              <p className="text-[11px] leading-4 text-gray-400">
                {t('nodes.stems.backgroundHint')}
              </p>
            </div>
          )}

          {runError && !active && (
            <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-snug text-red-200">
              {runError}
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={onClose}>
              {t(active ? 'nodes.stems.runInBackground' : 'common.cancel')}
            </button>
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              disabled={active || blockReason !== undefined}
              onClick={handleSubmit}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
              )}
              {t(active ? 'canvas.separatingStems' : 'nodes.stems.run')}
            </button>
          </div>

          <div role="status" aria-live="polite" className="mt-0.5 flex min-h-4 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums text-gray-400">
            <span>{describeStemSeparationCost(settings, duration, t)}</span>
            {blockReason && <span className="text-amber-300">{blockReason}</span>}
          </div>
        </div>
      </div>
    </dialog>
  );
}
