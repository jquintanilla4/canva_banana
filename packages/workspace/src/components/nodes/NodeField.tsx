import { useState, type ReactNode } from 'react';
import { useLocale } from '../../localization/LocaleProvider';

export const FIELD_CLASS_NAME = 'nodrag relative flex h-[25px] w-full min-w-0 items-center overflow-hidden rounded-[6px] border border-[#2b313b] bg-[#0c0e12] px-[9px] text-[12px] leading-[16px] text-[#98a1ae] transition-colors hover:border-[#46505f]';
const FIELD_VALUE_CLASS_NAME = 'font-medium text-gray-100';
export const FOCUS_CLASS_NAME = 'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-300/70';

export const FieldLabel = ({ children }: { children: ReactNode }) => (
  <span className="relative mr-auto min-w-0 shrink-[2] truncate pr-[8px] text-[#98a1ae]">{children}</span>
);

type ValueField = { id: string; label: string; ariaLabel: string; title?: string; disabled: boolean };

export const PlainField = ({ label, title, children }: { label?: string; title?: string; children: ReactNode }) => (
  <div className={FIELD_CLASS_NAME} title={title}>
    {label && <FieldLabel>{label}</FieldLabel>}
    {children}
  </div>
);

export const SwitchField = ({ id, label, ariaLabel, title, disabled, isOn, onChange }: ValueField & { isOn: boolean; onChange: (isOn: boolean) => void }) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={isOn}
    aria-label={ariaLabel}
    title={title}
    disabled={disabled}
    onClick={() => onChange(!isOn)}
    className={`${FIELD_CLASS_NAME} text-left focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-50`}
  >
    <FieldLabel>{label}</FieldLabel>
    <span className={`relative h-[14px] w-[26px] shrink-0 rounded-full transition-colors motion-reduce:transition-none ${isOn ? 'bg-blue-500' : 'bg-[#3f4754]'}`} aria-hidden="true">
      <span className={`absolute left-[2px] top-[2px] size-[10px] rounded-full bg-white transition-transform motion-reduce:transition-none ${isOn ? 'translate-x-[12px]' : ''}`} />
    </span>
  </button>
);

type StepsField = ValueField & { stops: readonly string[]; index: number; onChange: (index: number) => void };

export const SliderField = ({ id, label, ariaLabel, title, disabled, stops, index, onChange }: StepsField) => {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? index;
  const commit = () => {
    if (draft === null) return;
    if (draft !== index) onChange(draft);
    setDraft(null);
  };
  return (
    <div className={`${FIELD_CLASS_NAME} ${FOCUS_CLASS_NAME} ${disabled ? 'opacity-50' : ''}`} title={title}>
      <span className="absolute inset-y-0 left-0 bg-[#1e3a5f]" style={{ width: `max(6px, ${(shown / Math.max(1, stops.length - 1)) * 100}%)` }} aria-hidden="true" />
      <FieldLabel>{label}</FieldLabel>
      <span className={`relative shrink-0 tabular-nums ${FIELD_VALUE_CLASS_NAME}`}>{stops[shown]}</span>
      <input
        id={id}
        type="range"
        min={0}
        max={stops.length - 1}
        step={1}
        value={shown}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-valuetext={stops[shown]}
        onChange={event => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="nopan absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  );
};

const StepButton = ({ label, sign, disabled, onClick }: { label: string; sign: string; disabled: boolean; onClick: () => void }) => (
  <button
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="relative flex h-full w-[20px] shrink-0 items-center justify-center text-[14px] text-gray-400 transition-colors before:absolute before:-inset-y-[2px] before:inset-x-0 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70 disabled:opacity-35 disabled:hover:text-gray-400"
  >
    {sign}
  </button>
);

export const StepperField = ({ id, label, ariaLabel, title, disabled, stops, index, onChange }: StepsField) => {
  const { t } = useLocale();
  return (
    <div id={id} role="group" aria-label={ariaLabel} className={`${FIELD_CLASS_NAME} px-0!`} title={title}>
      <StepButton label={t('nodes.setting.decrease', { name: label })} sign="‹" disabled={disabled || index <= 0} onClick={() => onChange(index - 1)} />
      <FieldLabel>{label}</FieldLabel>
      <span className={`shrink-0 tabular-nums ${FIELD_VALUE_CLASS_NAME}`} aria-live="polite">{stops[index]}</span>
      <StepButton label={t('nodes.setting.increase', { name: label })} sign="›" disabled={disabled || index >= stops.length - 1} onClick={() => onChange(index + 1)} />
    </div>
  );
};
