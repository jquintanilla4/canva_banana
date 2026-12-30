import { useRef, useState } from 'react';
import { LuBox, LuCheck, LuChevronDown, LuLayers, LuPencil, LuPlus, LuTrash2 } from 'react-icons/lu';
import { SiDeepseek, SiGooglegemini, SiMoonshotai, SiOpenrouter, SiQwen } from 'react-icons/si';
import { useLocale } from '../../localization/LocaleProvider';
import type { DesktopKeyService, DesktopSettingsStatus } from '../../services/runtimeConfig';
import { getFieldStateLabel, getStoredKeyIssue } from '../../utils/secretStorageNotices';
import { defaultKeyName, savedGroup, serviceName, services, type KeyAction, type KeyDrafts, type KeyGroup } from './keyProfiles';

const marks = {
  GEMINI_API_KEY: <SiGooglegemini className="text-blue-400" />,
  FAL_API_KEY: <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-pink-300">
    <path d="M2 12.5a10 10 0 0 1 20 0v4a5.5 5.5 0 0 1-11 0v-3.2a2.8 2.8 0 0 0-5.6 0V18H2z" transform="rotate(-32 12 12)" />
    <circle cx="16.4" cy="13.7" r="1.35" fill="currentColor" stroke="none" />
  </svg>,
  QIANWEN_API_KEY: <SiQwen className="text-violet-400" />,
  MOONSHOT_API_KEY: <SiMoonshotai />,
  OPENROUTER_API_KEY: <SiOpenrouter className="text-slate-300" />,
  DEEPSEEK_API_KEY: <SiDeepseek className="text-blue-400" />,
  TOKENHUB_API_KEY: <LuBox className="text-emerald-300" />,
  ARK_API_KEY: <LuLayers className="text-blue-400" />,
};

export const ServiceMark = ({ service }: { service: DesktopKeyService }) => (
  <span aria-hidden className="shrink-0 text-[20px]">{marks[service]}</span>
);

const row = 'grid grid-cols-[46%_54%] items-center sm:grid-cols-[34%_20%_46%]';
const add = 'flex items-center gap-1.5 rounded-md py-2 text-[13px] font-medium text-cyan-200 hover:text-white';
const tool = 'shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-white/10 hover:text-white';

interface ServiceProps {
  status: DesktopSettingsStatus | null;
  drafts: KeyDrafts;
  onChange: (service: DesktopKeyService, group: KeyGroup) => void;
  onEdit: (action: KeyAction) => void;
}

const ServiceRow = ({ service, status, drafts, onChange, onEdit }: ServiceProps & { service: DesktopKeyService }) => {
  const { t } = useLocale();
  const [menu, setMenu] = useState<{ above: boolean; height: number }>();
  const trigger = useRef<HTMLButtonElement>(null);
  const provider = serviceName(service, t);
  const label = service === 'ARK_API_KEY' ? t('settings.arkGroup') : provider;
  const group = drafts[service] ?? savedGroup(status, service);
  const active = group.entries.find(item => item.id === group.activeId);
  const fields = group.fields;
  const fallback = defaultKeyName(group, t);
  const missing = fields.some(key => status?.fields[key]?.required &&
    !(group.mode === 'shell' ? status.fields[key].present : active?.fields.includes(key) && !active.clearFields?.includes(key)));
  const issue = fields.map(key => getStoredKeyIssue(status, key)).find(Boolean);
  const session = group.mode === 'session' || fields.some(key => status?.secretStorage?.sessionOnlyKeys?.includes(key));
  const open = () => {
    if (menu) return setMenu(undefined);
    const button = trigger.current;
    const parent = button?.closest('fieldset')?.getBoundingClientRect();
    if (!parent || !button) return;
    const rect = button.getBoundingClientRect();
    const above = rect.top - parent.top;
    const below = parent.bottom - rect.bottom;
    const useTop = above > below && below < group.entries.length * 38 + 60;
    setMenu({ above: useTop, height: Math.max(100, (useTop ? above : below) - 10) });
  };
  const close = () => {
    setMenu(undefined);
    trigger.current?.focus();
  };
  const newKey = (
    <button type="button" className={add} aria-label={t('settings.addServiceKey', { service: provider })}
      onClick={() => onEdit({ service, kind: 'add' })}>
      <LuPlus size={16} />{t('settings.addKey')}
    </button>
  );

  return (
    <div className={`${row} min-h-[52px] border-t border-white/10 py-2`}>
      <div className="flex items-center gap-3 pr-2 text-[14px] font-medium">
        <ServiceMark service={service} />
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span>{label}</span>
          {session || issue || missing ? (
            <span className="text-[12px] text-amber-200">
              {session ? t('settings.session') : getFieldStateLabel(false, issue ?? null, missing, t)}
            </span>
          ) : null}
        </div>
      </div>
      <span className="hidden pl-6 text-[13px] tabular-nums text-gray-400 sm:block">{group.entries.length || '–'}</span>
      {group.mode === 'shell' ? <span className="text-xs text-gray-400">{t('settings.shellKey')}</span>
        : group.reset ? <span className="text-xs text-amber-200">{t('settings.willClear')}</span>
        : !active ? (
        <div className="flex items-center gap-2">
          {group.mode && !status?.isPackaged ? <span className="text-xs text-amber-200">{t('settings.profileError')}</span> : newKey}
          {group.mode === 'unreadable' && (
            <button type="button" aria-label={t('settings.resetService', { service: provider })}
              title={t('settings.resetKeys')} className={tool} onClick={() => onEdit({ service, kind: 'reset' })}>
              <LuTrash2 size={16} />
            </button>
          )}
        </div>
      ) : (
        <div className="relative min-w-0" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined);
        }} onKeyDown={event => {
          if (event.key === 'Escape' && menu) {
            event.stopPropagation();
            close();
          }
        }}>
          <button ref={trigger} type="button" aria-expanded={!!menu} onClick={open}
            aria-label={t('settings.selectKey', { service: provider }) + ' · ' + (active.name || fallback)}
            className={`flex h-[34px] w-full items-center gap-2.5 rounded-lg border px-2.5 text-[13px] font-medium ${menu ? 'border-cyan-300 bg-cyan-300/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${missing ? 'bg-amber-300' : 'bg-emerald-300'}`} />
            <span className="truncate">{active.name || fallback}</span>
            <LuChevronDown size={16} className={`ml-auto shrink-0 text-gray-400 ${menu ? 'rotate-180' : ''}`} />
          </button>
          {menu && (
            <div className={`absolute right-0 z-10 w-full min-w-[min(260px,75vw)] overflow-y-auto overscroll-contain rounded-xl border border-white/20 bg-gray-900 p-1 shadow-xl shadow-black/50 ${menu.above ? 'bottom-full mb-1' : 'top-full mt-1'}`}
              style={{ maxHeight: menu.height }}>
              {group.entries.map(entry => {
                const name = entry.name || fallback;
                const selected = entry.id === active.id;
                const edit = t('settings.editKey', { name });
                const remove = t('settings.removeKey', { name });
                return (
                  <div key={entry.id} className={`flex min-h-9 items-center rounded-md pr-1 text-[13px] ${selected ? 'bg-cyan-300/10' : 'hover:bg-white/5'}`}>
                    <button type="button" aria-pressed={selected} aria-label={name} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left"
                      onClick={() => { onChange(service, { ...group, activeId: entry.id }); close(); }}>
                      <LuCheck size={15} className={`shrink-0 text-cyan-200 ${selected ? '' : 'invisible'}`} />
                      <span className="min-w-0 flex-1 break-words">{name}</span>
                      {entry.suffix && <span aria-hidden className="shrink-0 font-mono text-[12px] text-gray-400">•••• {entry.suffix}</span>}
                    </button>
                    <button type="button" className={tool} aria-label={edit} title={edit} onClick={() => onEdit({ service, kind: 'edit', entry })}><LuPencil size={15} /></button>
                    <button type="button" className={`${tool} hover:text-red-300`} aria-label={remove} title={remove} onClick={() => onEdit({ service, kind: 'remove', entry })}><LuTrash2 size={16} /></button>
                  </div>
                );
              })}
              <div className="mt-1 border-t border-white/10 px-2 pt-0.5">{newKey}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ServiceKeys = (props: ServiceProps) => {
  const { t } = useLocale();
  return (
    <div className="px-4 pb-4 pt-3 sm:px-[26px]">
      <div className={`${row} min-h-[36px] text-[12px] font-medium text-gray-400`}>
        <span>{t('settings.service')}</span>
        <span className="hidden sm:block">{t('settings.savedKeys')}</span>
        <span>{t('settings.activeKey')}</span>
      </div>
      {services.filter(service => props.status?.profiles?.[service]).map(service => <ServiceRow key={service} service={service} {...props} />)}
    </div>
  );
};
