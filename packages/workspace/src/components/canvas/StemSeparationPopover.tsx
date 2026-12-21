import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import { useLocale } from '../../localization/LocaleProvider';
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
  mapModels?: ModelOptionMapper;
  onRun: (settings: StemSeparationSettings) => void;
  onClose: () => void;
};

const identityMap: ModelOptionMapper = options => options;

const SELECT_CLASS_NAME = 'h-9 w-full cursor-pointer appearance-none rounded-lg border border-white/10 bg-transparent py-1 pl-2.5 pr-8 text-[13px] text-gray-100 outline-none transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40 [&>option]:bg-(--stem-surface)';
const BUTTON_BASE_CLASS = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium text-gray-300 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--stem-accent) disabled:cursor-not-allowed disabled:opacity-40';
const SECONDARY_BUTTON_CLASS = `${BUTTON_BASE_CLASS} hover:bg-white/8`;
const PRIMARY_BUTTON_CLASS = `${BUTTON_BASE_CLASS} bg-(--stem-accent) px-3.5 text-white hover:brightness-110`;

export function StemSeparationPopover({ item, isRunning, mapModels = identityMap, onRun, onClose }: StemSeparationPopoverProps) {
  const { t } = useLocale();
  const idPrefix = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropPressRef = useRef(false);
  const [settings, setSettings] = useState<StemSeparationSettings>(() => createDefaultStemSettings());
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
    if (isRunning || blockReason !== undefined) return;
    onRun(settings);
    onClose();
  };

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
                disabled={isRunning}
                onChange={event => {
                  const next = event.target.value;
                  if (isStemSeparationModelId(next) && next !== settings.modelId) {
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
              disabled={isRunning}
              aria-label={t('nodes.stems.promptLabel')}
              placeholder={t(requiresPrompt ? 'nodes.stems.prompt.samAudio' : 'nodes.stems.prompt.seedAudio')}
              onChange={event => setSettings(current => ({ ...current, prompt: event.target.value }))}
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
                        disabled={isRunning}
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
                      disabled={isRunning}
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

          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              disabled={isRunning || blockReason !== undefined}
              onClick={handleSubmit}
            >
              {t(isRunning ? 'canvas.separatingStems' : 'nodes.stems.run')}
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
