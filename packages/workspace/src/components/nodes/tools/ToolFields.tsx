import type { KeyboardEvent, ReactNode } from 'react';
import { useToolDraft } from '../../../hooks/useToolDraft';
import { useLocale } from '../../../localization/LocaleProvider';
import { NODE_PARTS } from '../../../services/nodeGraph/nodeMetrics';
import { clamp } from '../../../services/nodeGraph/toolGeometry';
import { applyToolControl, getToolInput, listToolControls, parseToolNumber, type NumberToolControl, type ToolControl } from '../../../services/nodeGraph/toolSettings';
import type { MediaToolKind, MediaToolSettings, MediaToolSettingsOf } from '../../../services/nodeGraph/types';
import type { CanvasImage } from '../../../types';
import { PromptBarPicker } from '../../PromptBarPicker';
import { FIELD_CLASS_NAME, FieldLabel, FOCUS_CLASS_NAME, SwitchField } from '../NodeField';
import { MENU_FIELD_CLASS_NAME } from '../NodeSettings';
import { useNodeActions } from '../NodeViewContext';

export type ToolEditorProps<Tool extends MediaToolKind = MediaToolKind> = { id: string; settings: MediaToolSettingsOf<Tool>; item?: CanvasImage };

const ARROW_DIRECTIONS: Partial<Record<string, number>> = { ArrowUp: 1, ArrowDown: -1 };
const LARGE_STEP = 10;
const SWITCH_ON = 'on';

export const ToolRow = ({ children }: { children: ReactNode }) => (
  <div className="flex shrink-0 items-center gap-[6px] px-[10px]" style={{ height: NODE_PARTS.row }}>{children}</div>
);

export const ToolLine = ({ children, isNote = false }: { children: string; isNote?: boolean }) => (
  <p
    className={`shrink-0 truncate px-[10px] text-[11.5px] ${isNote ? 'text-amber-200/90' : 'tabular-nums text-[#98a1ae]'}`}
    style={{ height: NODE_PARTS.toolLine, lineHeight: `${NODE_PARTS.toolLine}px` }}
    title={children}
    data-testid={isNote ? 'node-tool-note' : undefined}
  >
    {children}
  </p>
);

const toShownNumber = (value: number): string => String(Number(value.toFixed(2)));

const readNumber = (text: string, { value, min, max, emptyLabelKey }: NumberToolControl): string => {
  if (text.trim() === '' && emptyLabelKey) return '';
  const number = parseToolNumber(text);
  return number === undefined ? value : toShownNumber(clamp(number, min, Math.max(min, max ?? number)));
};

const NumberField = ({ nodeId, control, isFirst, onChange }: { nodeId: string; control: NumberToolControl; isFirst: boolean; onChange: (value: string) => void }) => {
  const { t } = useLocale();
  const { editors } = useNodeActions();
  const { value, unit, min, max, step, isReadOnly = false, emptyLabelKey } = control;
  const draft = useToolDraft({
    nodeId, editors, value,
    onCommit: text => {
      const next = readNumber(text, control);
      if (next !== value) onChange(next);
    },
  });
  const unitLabel = unit === 'seconds' ? t('nodes.tool.unit.seconds') : { px: 'px', percent: '%', degrees: '°' }[unit];
  const label = t(control.labelKey);
  const shownNumber = parseToolNumber(draft.shown);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const direction = ARROW_DIRECTIONS[event.key];
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) draft.commit();
    else if (event.key === 'Escape' && draft.isDrafting) {
      event.stopPropagation();
      draft.cancel();
    } else if (direction && !isReadOnly) {
      event.preventDefault();
      const start = shownNumber ?? max ?? min;
      draft.set(readNumber(String(start + direction * step * (event.shiftKey ? LARGE_STEP : 1)), control));
    }
  };

  return (
    <label className={`${FIELD_CLASS_NAME} ${FOCUS_CLASS_NAME} ${isReadOnly ? 'opacity-60' : 'cursor-text'}`}>
      <FieldLabel>{label}</FieldLabel>
      <input
        id={`${nodeId}-${control.id}`}
        type="text"
        inputMode="decimal"
        role="spinbutton"
        autoComplete="off"
        spellCheck={false}
        value={draft.shown}
        placeholder={emptyLabelKey && t(emptyLabelKey)}
        readOnly={isReadOnly}
        aria-label={label}
        aria-valuenow={shownNumber}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={shownNumber === undefined ? emptyLabelKey && t(emptyLabelKey) : `${draft.shown} ${unitLabel}`}
        data-autofocus={isFirst || undefined}
        onChange={event => draft.set(event.target.value)}
        onFocus={event => { if (!isReadOnly) event.target.select(); }}
        onBlur={draft.commit}
        onKeyDown={handleKeyDown}
        onKeyUp={event => { if (ARROW_DIRECTIONS[event.key]) draft.commit(); }}
        className="w-0 min-w-[44px] flex-1 bg-transparent text-right font-medium tabular-nums text-gray-100 outline-none placeholder:font-normal placeholder:text-gray-400"
      />
      {draft.shown !== '' && <span className="ml-[3px] shrink-0 text-[11px] text-gray-500" aria-hidden="true">{unitLabel}</span>}
    </label>
  );
};

const ToolControlField = ({ nodeId, control, isFirst, onChange }: { nodeId: string; control: ToolControl; isFirst: boolean; onChange: (value: string) => void }) => {
  const { t } = useLocale();
  const label = t(control.labelKey);
  const id = `${nodeId}-${control.id}`;
  if (control.kind === 'number') return <NumberField nodeId={nodeId} control={control} isFirst={isFirst} onChange={onChange} />;
  if (control.kind === 'switch') {
    return <SwitchField id={id} label={label} ariaLabel={label} disabled={false} isOn={control.value === SWITCH_ON} onChange={isOn => onChange(isOn ? SWITCH_ON : 'off')} />;
  }
  return (
    <PromptBarPicker
      id={id}
      ariaLabel={label}
      options={control.options.map(({ value, labelKey }) => ({ value, label: labelKey ? t(labelKey) : value }))}
      value={control.value}
      onChange={value => { if (value !== control.value) onChange(value); }}
      disabled={false}
      leadingLabel={<FieldLabel>{label}</FieldLabel>}
      triggerClassName={MENU_FIELD_CLASS_NAME}
    />
  );
};

type ToolFieldsProps = { id: string; settings: MediaToolSettings; item?: CanvasImage; names: readonly string[]; children?: ReactNode };

export const ToolFieldRow = ({ id, settings, item, names, children }: ToolFieldsProps) => {
  const { edits } = useNodeActions();
  const input = getToolInput(item);
  const controls = listToolControls(settings, input);
  const change = (controlId: string, value: string) => edits.updateTool(id, current => {
    const result = applyToolControl(current, controlId, value, input);
    return result.ok ? result.settings : current;
  });
  return (
    <ToolRow>
      {names.flatMap(name => controls.find(control => control.id === name) ?? []).map(control => (
        <div key={control.id} className="min-w-0 flex-1" data-autofocus-within={(control === controls[0] && control.kind === 'select') || undefined}>
          <ToolControlField nodeId={id} control={control} isFirst={control === controls[0]} onChange={value => change(control.id, value)} />
        </div>
      ))}
      {children}
    </ToolRow>
  );
};
