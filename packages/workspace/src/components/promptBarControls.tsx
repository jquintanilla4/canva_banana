import React from 'react';
import type { MessageKey } from '../../../localization/index.mjs';
import type { Flux3KeyframeTiming } from '../types';
import type { VolcengineAssetMention, VolcengineSettings } from '../services/volcengineSettings';
import { VolcengineSettingsPopover } from './VolcengineSettingsPopover';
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
  tooltip?: string;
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
}

export type PromptBarControl = PromptBarSelectControl | PromptBarColorControl | PromptBarActionControl | PromptBarKeyframesControl | PromptBarVolcengineControl;

const scrubText = <T,>(value: T, scrub: (text: string) => string): T => (typeof value === 'string' ? scrub(value) as T : value);

export const scrubPromptBarControl = (control: PromptBarControl, scrub: (text: string) => string): PromptBarControl => {
  const errorMessage = scrubText(control.kind === 'volcengine-settings' ? undefined : control.errorMessage, scrub);
  switch (control.kind) {
    case 'volcengine-settings': return { ...control, ariaLabel: scrubText(control.ariaLabel, scrub) };
    case 'color': return { ...control, prefixLabel: scrub(control.prefixLabel), ariaLabel: scrub(control.ariaLabel), errorMessage };
    case 'action':
    case 'keyframes': return { ...control, label: scrub(control.label), ariaLabel: scrub(control.ariaLabel), errorMessage };
    default: return {
      ...control,
      prefixLabel: scrubText(control.prefixLabel, scrub),
      ariaLabel: scrubText(control.ariaLabel, scrub),
      tooltip: scrubText(control.tooltip, scrub),
      errorMessage,
      options: control.options.map(option => ({ ...option, label: scrub(option.label), tooltip: scrubText(option.tooltip, scrub) })),
    };
  }
};

export const getPromptBarControlSignature = (control: PromptBarControl): string => {
  if (control.kind === 'volcengine-settings') return `${control.id}-${JSON.stringify(control.settings)}-${control.supportsDraft}-${control.disabled}`;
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

const getControlTooltip = (control: PromptBarSelectControl): string | undefined =>
  control.tooltip ?? control.options.find(option => option.value === control.value)?.tooltip; // Prefer selected option guidance.

export const PromptBarModelControlList: React.FC<{ controls?: ReadonlyArray<PromptBarControl> }> = ({ controls }) => {
  const { t, locale } = useLocale();
  const modelText = (source: string) => locale === 'en' ? source : localizeModelText(source, t);
  return (
  <>
    {controls?.map(control => {
      if (control.kind === 'volcengine-settings') {
        return <VolcengineSettingsPopover key={control.id} {...control} />;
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

      const tooltip = getControlTooltip(control);
      const controlTooltip = tooltip ? modelText(tooltip) : undefined;
      const ariaLabel = typeof control.ariaLabel === 'string' ? modelText(control.ariaLabel) : renderUiMessage(control.ariaLabel, t);
      const prefixLabel = typeof control.prefixLabel === 'string' ? modelText(control.prefixLabel)
        : control.prefixLabel ? renderUiMessage(control.prefixLabel, t) : undefined;
      const options = control.options.map(option => ({
        ...option,
        label: option.labelKey ? t(option.labelKey) : locale === 'en' ? option.label : localizeModelOption(option.label, t),
        tooltip: option.tooltip ? modelText(option.tooltip) : undefined,
      }));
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

export const PromptBarModelControlErrors: React.FC<{ controls?: ReadonlyArray<PromptBarControl> }> = ({ controls }) => {
  const { locale, t } = useLocale();
  return (
    <>
      {controls?.map(control => 'errorMessage' in control && control.errorMessage ? (
        <p key={`${control.id}-error`} className="text-xs text-red-400">
          {locale === 'en' ? control.errorMessage : localizeModelStatus(control.errorMessage, t)}
        </p>
      ) : null)}
    </>
  );
};
