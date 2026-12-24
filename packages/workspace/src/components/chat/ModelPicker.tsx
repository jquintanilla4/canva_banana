import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { writingModelSlug, writingProvider } from '../../services/canvasAgent/writingModels';
import { useLocale } from '../../localization/LocaleProvider';
import { ChevronDownIcon, ConfirmIcon } from '../Icons';
import type { CanvasAgentModelSummary } from '../../services/canvasAgent/agentModels';
import type { CanvasAgentModelsState } from '../../hooks/useCanvasAgentModels';

export type LoadedModels = CanvasAgentModelsState & { retry: () => void; refreshIfStale: () => void };

type ModelPickerProps = {
  model: string;
  onChange: (modelId: string) => void;
  disabled: boolean;
  models: LoadedModels;
};

const SUB_DIME_PRICE = 0.1;
const IME_PROCESS_KEY_CODE = 229;

export const shortModelName = (name: string) => {
  const separator = name.indexOf(': ');
  return separator > 0 ? name.slice(separator + 2) : name;
};

const matches = (model: CanvasAgentModelSummary, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${model.name} ${model.id}`.toLowerCase();
  return words.every(word => haystack.includes(word));
};

const usePriceFormat = () => {
  const { t, locale } = useLocale();
  return useMemo(() => {
    const cents = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fractions = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumSignificantDigits: 2 });
    const format = (value: number) => (value < SUB_DIME_PRICE ? fractions : cents).format(value);
    return (model: CanvasAgentModelSummary) => {
      if (model.inputPrice === null || model.outputPrice === null) return '';
      if (model.inputPrice === 0 && model.outputPrice === 0) return t('agent.model.free');
      return t('agent.model.price', { input: format(model.inputPrice), output: format(model.outputPrice) });
    };
  }, [locale, t]);
};

type ModelChoicesProps = { loadError?: string; model: string; models: LoadedModels; onChoose: (modelId: string) => void; onCancel: () => void };

export const ModelChoices: React.FC<ModelChoicesProps> = ({ model, models, onChoose, onCancel, loadError }) => {
  const { t } = useLocale();
  const formatPrice = usePriceFormat();
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const all = useMemo(() => models.list?.models ?? [], [models.list]);
  const selectedIndex = Math.max(0, all.findIndex(candidate => candidate.id === model));
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const visible = useMemo(() => (query.trim() ? all.filter(candidate => matches(candidate, query)) : all), [all, query]);
  const isLoaded = models.status === 'ready';

  useEffect(() => {
    if (isLoaded) searchRef.current?.focus({ preventScroll: true });
  }, [isLoaded]);

  useEffect(() => {
    if (isLoaded) setActiveIndex(selectedIndex);
  }, [isLoaded, selectedIndex]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, isLoaded]);

  const choose = (candidate: CanvasAgentModelSummary | undefined) => {
    if (candidate) onChoose(candidate.id);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === IME_PROCESS_KEY_CODE) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => Math.min(visible.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(visible[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  };

  if (models.status === 'error') {
    return (
      <div className="flex items-center justify-between gap-3 px-3 py-3 text-xs text-gray-300">
        <span>{loadError ?? t('agent.model.loadFailed')}</span>
        <button type="button" onClick={models.retry} className="rounded-md px-2 py-1 font-semibold text-cyan-200 hover:bg-white/5">
          {t('agent.model.retry')}
        </button>
      </div>
    );
  }
  if (!isLoaded) return <p role="status" className="px-3 py-3 text-xs text-gray-400">{t('agent.model.loading')}</p>;
  return (
    <>
      <div className="border-b border-white/10 p-2">
        <input
          ref={searchRef}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={visible[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          aria-label={t('agent.model.search')}
          placeholder={t('agent.model.search')}
          className="w-full rounded-md border border-white/10 bg-black/40 px-2.5 py-1.5 text-sm text-white outline-none placeholder:text-gray-500 focus:border-cyan-300/60"
        />
        {writingProvider(all[0]?.id ?? model) !== 'chatgpt' && <p className="mt-1.5 px-0.5 text-[11px] text-gray-500">{t('agent.model.priceHeader')}</p>}
      </div>
      {visible.length === 0 ? (
        <p className="px-3 py-4 text-xs text-gray-400">{t('agent.model.noMatches')}</p>
      ) : (
        <ul ref={listRef} id={listId} role="listbox" aria-label={t('chat.model')} className="min-h-0 flex-1 overflow-y-auto py-1">
          {visible.map((candidate, index) => {
            const selected = candidate.id === model;
            const endsRecommended = candidate.recommended && visible[index + 1]?.recommended === false;
            return (
              <li
                key={candidate.id}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={selected}
                onPointerEnter={() => setActiveIndex(index)}
                onClick={() => choose(candidate)}
                onKeyDown={handleKeyDown}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs ${index === activeIndex ? 'bg-white/[0.07]' : ''} ${endsRecommended ? 'border-b border-white/10' : ''}`}
              >
                <ConfirmIcon className={`h-2.5 w-2.5 shrink-0 ${selected ? 'text-cyan-300' : 'invisible'}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-gray-100" title={candidate.name}>{candidate.name}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-gray-500">
                    {candidate.recommended && (
                      <span className="shrink-0 rounded-full bg-cyan-400/10 px-1.5 text-[10px] font-medium leading-4 text-cyan-200">{t('agent.model.recommended')}</span>
                    )}
                    <span className="truncate">{writingModelSlug(candidate.id)}</span>
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-[11px] text-gray-400">{formatPrice(candidate)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
};

export const ModelPicker: React.FC<ModelPickerProps> = ({ model, onChange, disabled, models }) => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = models.list?.models.find(candidate => candidate.id === model);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  const openPicker = () => {
    setOpen(true);
    if (models.status === 'error') models.retry();
    else models.refreshIfStale();
  };

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const choose = (modelId: string) => {
    onChange(modelId);
    close(true);
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? close(false) : openPicker())}
        disabled={disabled}
        aria-label={t('chat.model')}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={current?.name ?? model}
        className="inline-flex min-w-0 max-w-[min(11rem,100%)] items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-gray-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="truncate">{current ? shortModelName(current.name) : model}</span>
        <ChevronDownIcon className="h-2.5 w-2.5 shrink-0 text-gray-500" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('chat.model')}
          className="absolute right-0 top-full z-30 mt-1 flex max-h-[min(28rem,70vh)] w-[min(21rem,calc(100vw-6.5rem))] flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0b0f19] shadow-2xl"
        >
          <ModelChoices model={model} models={models} onChoose={choose} onCancel={() => close(true)} />
        </div>
      )}
    </div>
  );
};
