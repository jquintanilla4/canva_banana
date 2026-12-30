import { useLocale } from '../../localization/LocaleProvider';
import type { DesktopServiceStatus, DesktopSettingsKey, DesktopSettingsStatus, DesktopSettingValues } from '../../services/runtimeConfig';
import { SettingField } from './SettingField';

interface AdvancedProps {
  status: DesktopSettingsStatus | null;
  values: DesktopSettingValues;
  clears: DesktopSettingsKey[];
  onChange: (values: DesktopSettingValues, clears: DesktopSettingsKey[]) => void;
}

export const AdvancedSettings = ({ status, values, clears, onChange }: AdvancedProps) => {
  const { t } = useLocale();
  const formatService = (service?: DesktopServiceStatus['pythonBackend']) => {
    const state = t(`settings.${service?.state ?? 'unknown'}`);
    return service?.error ? state + ' · ' + service.error : state;
  };
  const field = (key: DesktopSettingsKey, example: string) => (
    <SettingField field={key} example={example} values={values} clears={clears} onChange={onChange}
      saved={status?.fields[key]?.present} required={status?.fields[key]?.required} />
  );

  return (
    <div className="space-y-5 px-6 py-5 text-[13px] text-gray-200">
      <section className="space-y-4">
        <h3 className="text-base font-semibold">{t('settings.volcStorage')}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('TOS_BUCKET_NAME', 'seedance-assets')}
          {field('TOS_REGION', 'cn-beijing')}
        </div>
      </section>
      <div className="space-y-5 border-t border-white/10 pt-5">
        {field('TOKENHUB_BASE_URL', 'https://tokenhub.ctclouds.com/v1')}
        {field('JIMENG_CANVAS_CLI_PATH', '/usr/local/bin/dreamina-canvas')}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/10 pt-4 text-xs text-gray-400">
        <span>{t('settings.nodeStatus', { state: formatService(status?.serviceStatus.secureBackend) })}</span>
        <span>{t('settings.pythonStatus', { state: formatService(status?.serviceStatus.pythonBackend) })}</span>
        <span className="w-full break-all">{status?.configPath}</span>
      </div>
    </div>
  );
};
