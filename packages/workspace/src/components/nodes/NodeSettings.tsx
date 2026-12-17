import { memo } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { describeSettingValue, TIME_LABELS } from '../../services/nodeGraph/nodeSettings';
import { getSwitchValues, hasSectionTitle, isSelectControl, type SettingItem, type SettingSection, type SettingSectionId } from '../../services/nodeGraph/settingRows';
import { describeSelectControl, PromptBarModelControlList, type PromptBarControl } from '../promptBarControls';
import { PromptBarPicker } from '../PromptBarPicker';
import { ChevronDownIcon } from '../Icons';
import { FIELD_CLASS_NAME, FieldLabel, PlainField, SliderField, StepperField, SwitchField } from './NodeField';

export const MENU_FIELD_CLASS_NAME = `${FIELD_CLASS_NAME} text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-60 [&>svg]:ml-[7px] [&>svg]:size-[8px] [&>svg]:text-gray-500 [&>span:not(:first-child)]:font-medium [&>span:not(:first-child)]:text-gray-100`;
const NESTED_BUTTON_CLASS_NAME = '[&_button]:-mx-[9px] [&_button]:w-[calc(100%+18px)] [&_button]:rounded-none! [&_button]:bg-transparent! [&_button]:px-[9px] [&_button]:text-left [&_button]:text-[12px]! [&_button]:text-[#98a1ae]! [&_button:hover]:text-gray-100!';

const withoutPrefix = (control: PromptBarControl): PromptBarControl => (
  control.kind === 'region' || control.kind === 'color' ? { ...control, prefixLabel: '' } : control
);

const CustomField = ({ item: { control }, label, idPrefix }: { item: SettingItem; label: string; idPrefix: string }) => {
  const scoped = { ...withoutPrefix(control), id: `${idPrefix}${control.id}` };
  const hasOwnButton = control.kind !== 'region' && control.kind !== 'color';
  const opensPanel = hasOwnButton && control.kind !== 'action';
  return (
    <PlainField label={hasOwnButton ? undefined : label}>
      <div className={hasOwnButton ? `w-full ${NESTED_BUTTON_CLASS_NAME}` : 'shrink-0 [&_button]:text-[11px] [&_input]:h-[15px] [&_input]:w-[28px] [&_span]:text-[11px]'}>
        <PromptBarModelControlList controls={[scoped]} />
      </div>
      {opensPanel && <ChevronDownIcon className="pointer-events-none absolute right-[9px] size-[8px] text-gray-500" aria-hidden="true" />}
    </PlainField>
  );
};

const SettingField = ({ item, idPrefix }: { item: SettingItem; idPrefix: string }) => {
  const { locale, t } = useLocale();
  const { control, form, labelKey } = item;
  if (!isSelectControl(control)) return <CustomField item={item} label={labelKey ? t(labelKey) : control.id} idPrefix={idPrefix} />;
  const { ariaLabel, prefixLabel, options, tooltip } = describeSelectControl(control, locale, t);
  const label = labelKey ? t(labelKey) : prefixLabel ?? ariaLabel;
  const isTime = labelKey !== undefined && TIME_LABELS.has(labelKey);
  const describe = (index: number): string => describeSettingValue(control.options[index], options[index].label, isTime, t);
  const index = control.options.findIndex(({ value }) => value === control.value);
  const common = { id: `${idPrefix}${control.id}`, label, ariaLabel, title: tooltip, disabled: control.disabled };
  const switchValues = getSwitchValues(control);
  if (form === 'switch' && switchValues) {
    return <SwitchField {...common} isOn={control.value === switchValues.on} onChange={isOn => control.onChange(isOn ? switchValues.on : switchValues.off)} />;
  }
  if (form === 'slider' || form === 'stepper') {
    const Field = form === 'slider' ? SliderField : StepperField;
    return <Field {...common} stops={options.map((_option, stop) => describe(stop))} index={index} onChange={next => control.onChange(control.options[next].value)} />;
  }
  return (
    <PromptBarPicker
      id={common.id}
      ariaLabel={ariaLabel}
      options={options}
      value={control.value}
      onChange={control.onChange}
      disabled={control.disabled}
      displayLabel={index < 0 ? undefined : describe(index)}
      title={tooltip}
      leadingLabel={<FieldLabel>{label}</FieldLabel>}
      triggerClassName={MENU_FIELD_CLASS_NAME}
    />
  );
};

export const SectionTitle = ({ children }: { children: string }) => (
  <div className="flex h-[24px] shrink-0 items-end gap-[8px] px-[10px] pb-[3px] text-[11px] leading-[15px] text-[#8a93a1]">
    <h3 className="shrink-0 font-normal">{children}</h3>
    <span className="mb-[7px] h-px flex-1 bg-[#2a2f38]" aria-hidden="true" />
  </div>
);

const SECTION_LABELS = {
  output: 'nodes.section.output', quality: 'nodes.section.quality', edit: 'nodes.section.edit', motion: 'nodes.section.motion', more: 'nodes.section.more',
} as const satisfies Record<Exclude<SettingSectionId, 'setup'>, string>;

export const NodeSettings = memo(({ section, idPrefix }: { section: SettingSection; idPrefix: string }) => {
  const { t } = useLocale();
  return (
    <section className="shrink-0" data-setting-section={section.id}>
      {section.id !== 'setup' && hasSectionTitle(section) && <SectionTitle>{t(SECTION_LABELS[section.id])}</SectionTitle>}
      {section.rows.map(row => (
        <div key={row.map(({ control }) => control.id).join()} className="flex h-[28px] items-center gap-[6px] px-[10px]">
          {row.map(item => (
            <div key={item.control.id} className="min-w-0 flex-1" data-control-id={item.control.id}><SettingField item={item} idPrefix={idPrefix} /></div>
          ))}
        </div>
      ))}
    </section>
  );
});
NodeSettings.displayName = 'NodeSettings';
