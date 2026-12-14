import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale } from '../localization/LocaleProvider';
import { renderUiMessage, type UiMessage } from '../localization/uiMessage';
import { getWorkspacePortal } from '../services/runtimeConfig';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../utils/canvasInteractionBoundary';
import { getIntrinsicElementSize, getViewportMenuPosition, type VerticalMenuPlacement } from '../utils/viewportMenuPosition';
import type { PromptBarSettingsPopoverControl } from './promptBarControls';

export type PromptBarSettingsPopoverProps = Omit<PromptBarSettingsPopoverControl, 'kind'>;

const fieldClass = 'mt-1 w-full rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs text-white placeholder:text-gray-500 focus:border-blue-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50';

export const PromptBarSettingsPopover: React.FC<PromptBarSettingsPopoverProps> = ({
  id,
  label,
  ariaLabel,
  fields,
  onReset,
  disabled,
  errorMessage,
}) => {
  const { t } = useLocale();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number; maxHeight: number; placement: VerticalMenuPlacement }>({
    left: 8,
    top: 8,
    maxHeight: 0,
    placement: 'top',
  });

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!rect || !panel) return;
      const intrinsicSize = getIntrinsicElementSize(panel);
      const next = getViewportMenuPosition({
        anchorRect: rect,
        menuWidth: intrinsicSize.width,
        menuHeight: intrinsicSize.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        gapPx: 12,
        marginPx: 8,
        preferredPlacement: 'top',
      });
      setPosition({ left: next.left, top: next.top, maxHeight: next.maxHeight, placement: next.placement });
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    if (panelRef.current) observer?.observe(panelRef.current);
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !buttonRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const msg = (value: UiMessage) => renderUiMessage(value, t);
  const activeCount = fields.filter(field => !field.disabled && field.value.trim() !== field.defaultValue).length;
  const hasError = Boolean(errorMessage) || fields.some(field => Boolean(field.error));

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={msg(ariaLabel)}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen(current => !current)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:cursor-not-allowed disabled:opacity-50 ${
          hasError
            ? 'border border-red-400/70 bg-red-600/80 hover:bg-red-500/80'
            : open
              ? 'bg-blue-700 hover:bg-blue-600 active:bg-blue-800'
              : activeCount > 0
                ? 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700'
                : 'border border-white/15 bg-white/10 hover:bg-white/15'
        }`}
      >
        <span>{msg(label)}</span>
        {activeCount > 0 && (
          <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px] leading-tight">
            {activeCount}
          </span>
        )}
      </button>
      {open ? createPortal(
        <div
          {...CANVAS_INTERACTION_BOUNDARY_PROPS}
          ref={panelRef}
          id={`${id}-panel`}
          role="dialog"
          aria-label={msg(ariaLabel)}
          data-placement={position.placement}
          className="fixed z-[10000] w-80 max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-white/10 bg-gray-900/95 p-3 text-white shadow-2xl shadow-black/50 backdrop-blur-xl scheme-dark"
          style={{ left: position.left, top: position.top, maxHeight: position.maxHeight || undefined }}
        >
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
            <h2 className="text-sm font-semibold">{msg(ariaLabel)}</h2>
            <div className="flex items-center gap-1">
              {onReset && activeCount > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onReset}
                  className="rounded px-1.5 py-0.5 text-xs text-gray-300 hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {t('model.label.reset')}
                </button>
              )}
              <button
                type="button"
                aria-label={t('model.access.closeAdvanced')}
                onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
                className="rounded px-1.5 text-lg leading-5 text-gray-300 hover:bg-white/10 hover:text-white focus-visible:outline-blue-400"
              >
                ×
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {fields.map(field => {
              const fieldDisabled = disabled || Boolean(field.disabled);
              if (field.kind === 'toggle') {
                return (
                  <label key={field.id} className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.045]">
                    <input
                      type="checkbox"
                      checked={field.value === 'true'}
                      disabled={fieldDisabled}
                      onChange={event => field.onChange(event.target.checked ? 'true' : 'false')}
                      className="mt-px h-3.5 w-3.5 shrink-0 accent-blue-500 focus-visible:outline-blue-400 disabled:opacity-50"
                    />
                    <span>
                      <span className="block text-xs text-white">{msg(field.label)}</span>
                      {field.hint ? <span className="mt-0.5 block text-[11px] leading-4 text-gray-400">{msg(field.hint)}</span> : null}
                    </span>
                  </label>
                );
              }
              if (field.kind === 'segmented') {
                const labelId = `${field.id}-label`;
                return (
                  <div key={field.id} className="px-1">
                    <span id={labelId} className="block text-xs font-medium text-gray-200">{msg(field.label)}</span>
                    <div id={field.id} role="group" aria-labelledby={labelId} className="mt-1 flex gap-1.5">
                      {field.options?.map(option => {
                        const selected = field.value === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            disabled={fieldDisabled || Boolean(option.disabled)}
                            aria-pressed={selected}
                            onClick={() => field.onChange(option.value)}
                            className={`flex-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                              selected
                                ? 'border-blue-400 bg-blue-600/30 text-white'
                                : 'border-white/15 bg-white/5 text-gray-300 hover:bg-white/10'
                            }`}
                          >
                            {option.labelKey ? t(option.labelKey) : option.label}
                          </button>
                        );
                      })}
                    </div>
                    {field.hint ? <p className="mt-1 text-[11px] leading-4 text-gray-400">{msg(field.hint)}</p> : null}
                  </div>
                );
              }
              if (field.kind === 'textarea') {
                return (
                  <div key={field.id} className="px-1">
                    <label htmlFor={field.id} className="block text-xs font-medium text-gray-200">{msg(field.label)}</label>
                    {field.hint ? <p className="mt-0.5 text-[11px] leading-4 text-gray-400">{msg(field.hint)}</p> : null}
                    <textarea
                      id={field.id}
                      rows={field.rows ?? 3}
                      disabled={fieldDisabled}
                      value={field.value}
                      placeholder={field.placeholder ? msg(field.placeholder) : undefined}
                      onChange={event => field.onChange(event.target.value)}
                      className={fieldClass}
                    />
                    {field.error ? <p className="mt-1 text-[11px] text-red-400">{msg(field.error)}</p> : null}
                  </div>
                );
              }
              return (
                <div key={field.id} className="px-1">
                  <label htmlFor={field.id} className="block text-xs font-medium text-gray-200">{msg(field.label)}</label>
                  {field.hint ? <p className="mt-0.5 text-[11px] leading-4 text-gray-400">{msg(field.hint)}</p> : null}
                  <input
                    id={field.id}
                    type={field.inputType ?? 'text'}
                    disabled={fieldDisabled}
                    value={field.value}
                    placeholder={field.placeholder ? msg(field.placeholder) : undefined}
                    onChange={event => field.onChange(event.target.value)}
                    className={fieldClass}
                  />
                  {field.error ? <p className="mt-1 text-[11px] text-red-400">{msg(field.error)}</p> : null}
                </div>
              );
            })}
          </div>
        </div>,
        getWorkspacePortal(),
      ) : null}
    </>
  );
};
