import React from 'react';
import type { Locale, MessageKey, Translate } from '../../../localization/index.mjs';
import type { Flux3KeyframeTiming } from '../types';
import type { VolcengineAssetMention, VolcengineSettings } from '../services/volcengineSettings';
import { VolcengineSettingsPopover } from './VolcengineSettingsPopover';
import { PromptBarSettingsPopover } from './PromptBarSettingsPopover';
import { Flux3KeyframesPopover } from './Flux3KeyframesPopover';
import { PromptBarPicker } from './PromptBarPicker';
import { useLocale } from '../localization/LocaleProvider';
import { renderUiMessage, type UiMessage } from '../localization/uiMessage';
import { localizeModelOption, localizeModelText, localizeModelStatus } from '../localization/modelUiCopy';

export interface PromptBarControlOption {
  value: string;
  label: string;
  labelKey?: MessageKey;
  highlightColor?: string;
  tooltip?: string;
  disabled?: boolean;
}

export interface PromptBarSelectControl {
  kind?: 'select';
  id: string;
  prefixLabel?: UiMessage;
  hideSelectedValue?: boolean;
  ariaLabel: UiMessage;
  options: ReadonlyArray<PromptBarControlOption>;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  errorMessage?: string;
  tooltip?: UiMessage;
  draftModeActive?: boolean;
}

export interface PromptBarColorList {
  id: string;
  label: UiMessage;
  values: ReadonlyArray<string>;
  max: number;
  onChange: (values: string[]) => void;
}

export interface PromptBarColorControl {
  kind: 'color';
  id: string;
  prefixLabel: string;
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  errorMessage?: string;
  colorList?: PromptBarColorList;
}

export interface PromptBarActionControl {
  kind: 'action';
  id: string;
  label: string;
  ariaLabel: string;
  onClick: () => void;
  disabled: boolean;
  errorMessage?: string;
  colorList: PromptBarColorList;
}

export interface PromptBarKeyframesControl {
  kind: 'keyframes';
  id: string;
  label: string;
  ariaLabel: string;
  entries: ReadonlyArray<Flux3KeyframeTiming>;
  durationSeconds: number;
  onTimingChange: (imageId: string, timestampSeconds: number) => void;
  disabled: boolean;
  errorMessage?: string;
}

export interface PromptBarVolcengineControl {
  kind: 'volcengine-settings';
  id: string;
  ariaLabel?: string;
  settings: VolcengineSettings;
  supportsDraft: boolean;
  assetMentions?: readonly VolcengineAssetMention[];
  onSettingsChange: (settings: VolcengineSettings) => void;
  disabled: boolean;
  nameText?: (text: string) => string;
}

export interface PromptBarRegionControl {
  kind: 'region';
  id: string;
  prefixLabel: UiMessage;
  ariaLabel: UiMessage;
  value: string;
  displayLabel: UiMessage;
  accepts: string;
  parse: (value: string) => string | null;
  onChange: (value: string) => void;
  onReset?: () => void;
  resetLabel?: UiMessage;
  disabled: boolean;
  tooltip?: UiMessage;
  errorMessage?: string;
}

export type PromptBarPopoverField = {
  kind: 'segmented' | 'toggle' | 'text' | 'textarea';
  id: string;
  label: UiMessage;
  hint?: UiMessage;
  placeholder?: UiMessage;
  value: string;
  defaultValue: string;
  options?: ReadonlyArray<PromptBarControlOption>;
  disabled?: boolean;
  error?: UiMessage;
  accepts?: string;
  rows?: number;
  inputType?: 'text' | 'url';
  parse: (value: string) => string | null;
  onChange: (value: string) => void;
};

export interface PromptBarSettingsPopoverControl {
  kind: 'settings-popover';
  id: string;
  label: UiMessage;
  ariaLabel: UiMessage;
  fields: ReadonlyArray<PromptBarPopoverField>;
  onReset?: () => void;
  disabled: boolean;
  errorMessage?: string;
}

export type PromptBarControl = PromptBarSelectControl | PromptBarColorControl | PromptBarActionControl | PromptBarKeyframesControl | PromptBarVolcengineControl | PromptBarRegionControl | PromptBarSettingsPopoverControl;

type TextScrubber = { scrub: (text: string) => string; t: Translate };

const scrubText = <Text extends UiMessage | undefined>(value: Text, { scrub, t }: TextScrubber): Text | string => {
  if (typeof value === 'string') return scrub(value);
  if (!value) return value;
  const text = renderUiMessage(value, t);
  const scrubbed = scrub(text);
  return scrubbed === text ? value : scrubbed;
};

const scrubOption = <Option extends { label: string; labelKey?: MessageKey; tooltip?: string }>(option: Option, scrubber: TextScrubber): Option => {
  const { scrub, t } = scrubber;
  const hidesName = option.labelKey !== undefined && scrub(t(option.labelKey)) !== t(option.labelKey);
  return {
    ...option,
    label: hidesName && option.labelKey ? scrub(t(option.labelKey)) : scrub(option.label),
    labelKey: hidesName ? undefined : option.labelKey,
    tooltip: scrubText(option.tooltip, scrubber),
  };
};

export const scrubPromptBarControl = (control: PromptBarControl, scrub: (text: string) => string, t: Translate): PromptBarControl => {
  const scrubber: TextScrubber = { scrub, t };
  const errorMessage = scrubText(control.kind === 'volcengine-settings' ? undefined : control.errorMessage, scrubber);
  switch (control.kind) {
    case 'volcengine-settings': return { ...control, ariaLabel: scrubText(control.ariaLabel, scrubber), nameText: scrub };
    case 'settings-popover': return {
      ...control,
      label: scrubText(control.label, scrubber),
      ariaLabel: scrubText(control.ariaLabel, scrubber),
      errorMessage,
      fields: control.fields.map(field => ({
        ...field,
        label: scrubText(field.label, scrubber),
        hint: scrubText(field.hint, scrubber),
        placeholder: scrubText(field.placeholder, scrubber),
        accepts: scrubText(field.accepts, scrubber),
        ...(field.options ? {
          options: field.options.map(option => scrubOption(option, scrubber)),
        } : {}),
      })),
    };
    case 'region': return {
      ...control,
      prefixLabel: scrubText(control.prefixLabel, scrubber),
      ariaLabel: scrubText(control.ariaLabel, scrubber),
      displayLabel: scrubText(control.displayLabel, scrubber),
      tooltip: scrubText(control.tooltip, scrubber),
      errorMessage,
    };
    case 'color': return { ...control, prefixLabel: scrub(control.prefixLabel), ariaLabel: scrub(control.ariaLabel), errorMessage };
    case 'action':
    case 'keyframes': return { ...control, label: scrub(control.label), ariaLabel: scrub(control.ariaLabel), errorMessage };
    default: return {
      ...control,
      prefixLabel: scrubText(control.prefixLabel, scrubber),
      ariaLabel: scrubText(control.ariaLabel, scrubber),
      tooltip: scrubText(control.tooltip, scrubber),
      errorMessage,
      options: control.options.map(option => scrubOption(option, scrubber)),
    };
  }
};

export const getPromptBarControlSignature = (control: PromptBarControl): string => {
  if (control.kind === 'volcengine-settings') return `${control.id}-${JSON.stringify(control.settings)}-${control.supportsDraft}-${control.disabled}`;
  if (control.kind === 'settings-popover') {
    const fieldSig = control.fields.map(field => `${field.id}:${field.value}:${field.disabled ? 1 : 0}`).join('~');
    return `${control.id}-${fieldSig}-${control.disabled}-${control.errorMessage ?? ''}`;
  }
  if (control.kind === 'region') return `${control.id}-${control.value}-${control.disabled}-${control.errorMessage ?? ''}`;
  if (control.kind === 'action') return `${control.id}-${control.disabled}-${control.label}`;
  if (control.kind === 'color') return `${control.id}-${control.value}-${control.disabled}`;
  if (control.kind === 'keyframes') {
    return `${control.id}-${control.entries.map(entry => `${entry.imageId}:${entry.timestampSeconds}`).join('~')}-${control.disabled}-${control.errorMessage ?? ''}`;
  }
  return `${control.id}-${control.value}-${control.options.map(option => option.label).join('~')}`;
};

export const isDraftModePromptBarControl = (control: PromptBarControl): boolean => {
  if (control.kind === 'volcengine-settings') return control.supportsDraft && control.settings.draft === true;
  return 'draftModeActive' in control && control.draftModeActive === true;
};

const getControlTooltip = (control: PromptBarSelectControl): UiMessage | undefined =>
  control.tooltip ?? control.options.find(option => option.value === control.value)?.tooltip;

export const describeSelectControl = (control: PromptBarSelectControl, locale: Locale, t: Translate) => {
  const modelText = (source: string) => locale === 'en' ? source : localizeModelText(source, t);
  const describe = (message: UiMessage) => typeof message === 'string' ? modelText(message) : renderUiMessage(message, t);
  const tooltip = getControlTooltip(control);
  return {
    ariaLabel: describe(control.ariaLabel),
    prefixLabel: control.prefixLabel ? describe(control.prefixLabel) : undefined,
    tooltip: tooltip ? describe(tooltip) : undefined,
    options: control.options.map(option => ({
      ...option,
      label: option.labelKey ? t(option.labelKey) : locale === 'en' ? option.label : localizeModelOption(option.label, t),
      tooltip: option.tooltip ? modelText(option.tooltip) : undefined,
    })),
  };
};

export const PromptBarModelControlList: React.FC<{ controls?: ReadonlyArray<PromptBarControl> }> = ({ controls }) => {
  const { t, locale } = useLocale();
  const modelText = (source: string) => locale === 'en' ? source : localizeModelText(source, t);
  return (
  <>
    {controls?.map(control => {
      if (control.kind === 'volcengine-settings') {
        return <VolcengineSettingsPopover key={control.id} {...control} />;
      }
      if (control.kind === 'settings-popover') {
        return <PromptBarSettingsPopover key={control.id} {...control} />;
      }
      if (control.kind === 'region') {
        const prefixLabel = typeof control.prefixLabel === 'string' ? modelText(control.prefixLabel) : renderUiMessage(control.prefixLabel, t);
        const ariaLabel = typeof control.ariaLabel === 'string' ? modelText(control.ariaLabel) : renderUiMessage(control.ariaLabel, t);
        const displayLabel = typeof control.displayLabel === 'string' ? modelText(control.displayLabel) : renderUiMessage(control.displayLabel, t);
        const tooltip = control.tooltip
          ? (typeof control.tooltip === 'string' ? modelText(control.tooltip) : renderUiMessage(control.tooltip, t))
          : undefined;
        const resetText = control.resetLabel
          ? (typeof control.resetLabel === 'string' ? modelText(control.resetLabel) : renderUiMessage(control.resetLabel, t))
          : t('model.label.reset');
        return (
          <div className="relative flex shrink-0 items-center gap-1.5 whitespace-nowrap" key={control.id} title={tooltip}>
            <span className="text-sm text-gray-200">{prefixLabel}</span>
            <span
              id={control.id}
              role="status"
              aria-label={ariaLabel}
              className={`rounded-md border px-2 py-0.5 font-mono text-xs whitespace-nowrap ${control.errorMessage ? 'border-red-400/60 bg-red-500/15 text-red-200' : 'border-sky-400/40 bg-sky-500/15 text-sky-100'} ${control.disabled ? 'opacity-60' : ''}`}
            >
              {displayLabel}
            </span>
            {control.onReset && (
              <button
                type="button"
                onClick={control.onReset}
                disabled={control.disabled}
                className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-xs text-gray-200 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resetText}
              </button>
            )}
          </div>
        );
      }
      if (control.kind === 'keyframes') {
        return <Flux3KeyframesPopover key={control.id} {...control} label={modelText(control.label)}
          ariaLabel={modelText(control.ariaLabel)} onChange={control.onTimingChange} />;
      }
      if (control.kind === 'action') {
        return (
          <button
            key={control.id}
            id={control.id}
            type="button"
            onClick={control.onClick}
            disabled={control.disabled}
            className="text-sm text-white px-[0.4rem] py-[0.34rem] focus:outline-none focus:ring-0 disabled:text-gray-400 disabled:cursor-not-allowed"
            aria-label={modelText(control.ariaLabel)}
          >
            {modelText(control.label)}
          </button>
        );
      }
      if (control.kind === 'color') {
        return (
          <div className="relative flex items-center gap-2" key={control.id}>
            <span className="text-sm text-gray-200">{modelText(control.prefixLabel)}</span>
            <label className="sr-only" htmlFor={control.id}>{modelText(control.ariaLabel)}</label>
            <input
              id={control.id}
              type="color"
              value={control.value}
              onChange={event => control.onChange(event.target.value)}
              disabled={control.disabled}
              className="h-7 w-7 cursor-pointer appearance-none rounded-md border border-white/20 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-60"
              style={{ colorScheme: 'light dark' }}
              aria-label={modelText(control.ariaLabel)}
            />
          </div>
        );
      }

      const { ariaLabel, prefixLabel, options, tooltip: controlTooltip } = describeSelectControl(control, locale, t);
      return (
        <div className="relative flex items-center gap-1" key={control.id} title={controlTooltip}>
          {control.hideSelectedValue ? (
            <div className={`inline-flex items-center focus-within:outline-none ${control.disabled ? 'opacity-60' : ''}`} title={controlTooltip}>
              <PromptBarPicker
                id={control.id}
                ariaLabel={ariaLabel}
                options={options}
                value={control.value}
                onChange={control.onChange}
                disabled={control.disabled}
                displayLabel={prefixLabel ?? ''}
                title={controlTooltip}
              />
            </div>
          ) : (
            <>
              {prefixLabel && <span className="text-sm text-gray-200">{prefixLabel}</span>}
              <PromptBarPicker
                id={control.id}
                ariaLabel={ariaLabel}
                options={options}
                value={control.value}
                onChange={control.onChange}
                disabled={control.disabled}
                title={controlTooltip}
              />
            </>
          )}
        </div>
      );
    })}
  </>
  );
};

export const PromptBarModelControlErrors: React.FC<{
  controls?: ReadonlyArray<PromptBarControl>;
  ignoredMessage?: string | null;
}> = ({ controls, ignoredMessage }) => {
  const { locale, t } = useLocale();
  const normalizedIgnored = ignoredMessage
    ? (locale === 'en' ? ignoredMessage : localizeModelStatus(ignoredMessage, t))
    : null;
  return (
    <>
      {controls?.map(control => {
        if (!('errorMessage' in control) || !control.errorMessage) return null;
        const rendered = locale === 'en' ? control.errorMessage : localizeModelStatus(control.errorMessage, t);
        if (normalizedIgnored && rendered === normalizedIgnored) return null;
        return (
          <p key={`${control.id}-error`} className="text-xs text-red-400">
            {rendered}
          </p>
        );
      })}
    </>
  );
};
