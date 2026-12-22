import { useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { DesktopSettingsKey, DesktopSettingValues } from '../../services/runtimeConfig';
import { defaultKeyName, removeKey, serviceName, updateKey, type KeyAction, type KeyGroup } from './keyProfiles';
import { inputClass, SettingField } from './SettingField';

export const primaryClass = 'rounded-lg bg-cyan-300 px-4 py-2 text-[13px] font-semibold text-gray-950 hover:bg-cyan-200 disabled:opacity-50';
export const cancelClass = 'rounded-lg px-3 py-2 text-[13px] font-medium text-gray-300 hover:bg-white/10';

interface KeyEditorProps {
  action: KeyAction;
  group: KeyGroup;
  onCancel: () => void;
  onChange: (group: KeyGroup) => void;
}

export const KeyEditor = ({ action, group, onCancel, onChange }: KeyEditorProps) => {
  const { t } = useLocale();
  const previous = 'entry' in action ? action.entry : undefined;
  const service = serviceName(action.service, t);
  const fallback = defaultKeyName(group, t);
  const displayName = previous?.name || fallback;
  const [name, setName] = useState(previous ? displayName : '');
  const [values, setValues] = useState<DesktopSettingValues>({});
  const [cleared, setCleared] = useState<DesktopSettingsKey[]>(previous?.clearFields ?? []);
  const duplicate = group.entries.some(entry => entry.id !== previous?.id &&
    (entry.name || fallback).toLowerCase() === name.trim().toLowerCase());
  const cancel = <button type="button" className={cancelClass} onClick={onCancel}>{t('common.cancel')}</button>;

  if (action.kind === 'reset') {
    return (
      <div className="mx-auto max-w-md space-y-4 px-6 py-8 text-sm text-gray-300">
        <p>{t('settings.resetNotice', { service })}</p>
        <div className="flex justify-end gap-2">
          {cancel}
          <button type="button" className="rounded-lg bg-red-400/15 px-4 py-2 font-semibold text-red-200"
            onClick={() => onChange({ ...group, reset: true })}>{t('settings.resetKeys')}</button>
        </div>
      </div>
    );
  }

  if (action.kind === 'remove') {
    const next = removeKey(group, action.entry.id);
    const replacement = next.entries.find(entry => entry.id === next.activeId);
    return (
      <div className="mx-auto max-w-md space-y-4 px-6 py-8 text-sm text-gray-300">
        <h3 className="break-words text-lg font-semibold text-white">{t('settings.removeKey', { name: displayName })}</h3>
        <p className="break-words">{t('settings.removeNotice', { name: displayName, service })}</p>
        {replacement && group.activeId === action.entry.id && (
          <p className="break-words">{t('settings.nextKey', { name: replacement.name || fallback })}</p>
        )}
        <div className="flex justify-end gap-2">
          {cancel}
          <button type="button" className="rounded-lg bg-red-400/15 px-4 py-2 font-semibold text-red-200 hover:bg-red-400/25" onClick={() => onChange(next)}>
            {t('settings.remove')}
          </button>
        </div>
      </div>
    );
  }

  const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()]));
  const valid = name.trim() && !duplicate && (previous?.fields.some(field => !cleared.includes(field)) || Object.keys(filled).length);
  return (
    <form className="mx-auto max-w-lg space-y-4 px-6 py-7 text-sm" onSubmit={event => {
      event.preventDefault();
      const savedName = previous?.name === '' && name === displayName ? '' : name.trim();
      if (valid) onChange(updateKey(group, savedName, filled, cleared, previous));
    }}>
      <h3 className="break-words text-lg font-semibold">
        {previous ? t('settings.editKey', { name: displayName }) : t('settings.addServiceKey', { service })}
      </h3>
      <label className="block space-y-2">
        <span className="block">{t('settings.keyName')}</span>
        <input className={inputClass} maxLength={64} autoComplete="off" value={name} onChange={event => setName(event.target.value)} />
      </label>
      {duplicate && <p role="alert" className="text-xs text-amber-200">{t('settings.duplicateName')}</p>}
      {group.mode && <p className="text-xs text-amber-200">{t('settings.temporaryNotice')}</p>}
      {action.service === 'ARK_API_KEY' && <p className="text-xs text-gray-400">{t('settings.volcHelp')}</p>}
      {group.fields.map(field => (
        <SettingField key={field} field={field} secret values={values} clears={cleared}
          saved={previous?.fields.includes(field)}
          clearable={group.fields.length > 1 && !!previous?.fields.includes(field)}
          onChange={(next, removed) => { setValues(next); setCleared(removed); }} />
      ))}
      <div className="flex justify-end gap-2 pt-2">
        {cancel}
        <button type="submit" className={primaryClass} disabled={!valid}>{t(previous ? 'settings.done' : 'settings.addKey')}</button>
      </div>
    </form>
  );
};
