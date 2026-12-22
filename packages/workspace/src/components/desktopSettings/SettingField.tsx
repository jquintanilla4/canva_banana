import { LuTrash2, LuUndo2 } from 'react-icons/lu';
import { useLocale } from '../../localization/LocaleProvider';
import type { DesktopSettingsKey, DesktopSettingValues } from '../../services/runtimeConfig';
import { keyLabel } from './keyProfiles';

export const inputClass = 'h-10 w-full min-w-0 rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-white placeholder:text-gray-400 focus:border-cyan-300/70 focus:outline-none';

interface SettingFieldProps {
  field: DesktopSettingsKey;
  values: DesktopSettingValues;
  clears: DesktopSettingsKey[];
  onChange: (values: DesktopSettingValues, clears: DesktopSettingsKey[]) => void;
  saved?: boolean;
  required?: boolean;
  example?: string;
  secret?: boolean;
  clearable?: boolean;
}

export const SettingField = ({ field: key, values, clears, onChange, saved, required, example, secret, clearable = saved }: SettingFieldProps) => {
  const { t } = useLocale();
  const label = keyLabel(key, t);
  const cleared = clears.includes(key);
  const undo = clears.filter(item => item !== key);
  const action = t(cleared ? 'settings.undoClear' : 'settings.clearField', { label });
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={key} className="flex flex-wrap justify-between gap-1 font-medium">
        {label}
        {required && !values[key]?.trim() && (!saved || cleared) && (
          <span className="text-xs text-amber-200">{t('settings.required')}</span>
        )}
      </label>
      <div className="flex items-center gap-1">
        <input id={key} aria-label={label} className={inputClass} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'} spellCheck={false} value={values[key] ?? ''}
          placeholder={cleared ? t('settings.willClear') : saved ? t(secret ? 'settings.keepKey' : 'common.saved') : example}
          onChange={event => onChange({ ...values, [key]: event.target.value }, undo)} />
        {clearable && (
          <button type="button" className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white" title={action} aria-label={action}
            onClick={() => onChange({ ...values, [key]: '' }, cleared ? undo : [...clears, key])}>
            {cleared ? <LuUndo2 size={16} /> : <LuTrash2 size={16} />}
          </button>
        )}
      </div>
    </div>
  );
};
