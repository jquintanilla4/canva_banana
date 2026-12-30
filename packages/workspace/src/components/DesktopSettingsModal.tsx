import { useEffect, useState } from 'react';
import { LuKeyRound, LuRefreshCw, LuSlidersHorizontal, LuX } from 'react-icons/lu';
import { RiOpenaiFill } from 'react-icons/ri';
import { useChatGPT } from '../hooks/useChatGPT';
import { useLocale } from '../localization/LocaleProvider';
import { getDesktopBridge, type DesktopSettingsKey, type DesktopSettingsStatus, type DesktopSettingValues } from '../services/runtimeConfig';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';
import { getSecretStorageNotices } from '../utils/secretStorageNotices';
import { ChatGPTAccount } from './chat/ChatGPTAccount';
import { AdvancedSettings } from './desktopSettings/AdvancedSettings';
import { KeyEditor, cancelClass, primaryClass } from './desktopSettings/KeyEditor';
import { ServiceKeys, ServiceMark } from './desktopSettings/ServiceKeys';
import { defaultKeyName, savedGroup, serviceName, settingsPayload, type KeyAction, type KeyDrafts } from './desktopSettings/keyProfiles';

type DesktopSettingsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialStatus: DesktopSettingsStatus | null;
  onStatusChange: (status: DesktopSettingsStatus) => void;
  mode?: 'onboarding' | 'manage';
};

type Section = 'keys' | 'advanced' | 'chat';
type Notice = 'settings.notApplied' | 'settings.applied' | 'settings.offline' | 'settings.saveFailed';

export const DesktopSettingsModal = (props: DesktopSettingsModalProps) =>
  props.isOpen ? <SettingsDialog {...props} /> : null;

const SettingsDialog = ({ onClose, initialStatus, onStatusChange, mode }: DesktopSettingsModalProps) => {
  const { t } = useLocale();
  const chat = useChatGPT(true);
  const [section, setSection] = useState<Section>('keys');
  const [editor, setEditor] = useState<KeyAction>();
  const [drafts, setDrafts] = useState<KeyDrafts>({});
  const [values, setValues] = useState<DesktopSettingValues>({});
  const [clears, setClears] = useState<DesktopSettingsKey[]>([]);
  const [isApplying, setIsApplying] = useState(false);
  const [message, setMessage] = useState<Notice>();
  const editorGroup = editor && (drafts[editor.service] ?? savedGroup(initialStatus, editor.service));
  const keyForm = editor?.kind === 'add' || editor?.kind === 'edit';
  const payload = settingsPayload(drafts, values, clears);
  const pending = Object.keys(payload).length > 0;
  const advancedMissing = initialStatus?.missingKeys.filter(key => !initialStatus.fields[key]?.secret && !values[key]?.trim()).length ?? 0;

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isApplying) return;
      if (editor) setEditor(undefined);
      else onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [editor, isApplying, onClose]);

  const apply = async (restart: boolean) => {
    const bridge = getDesktopBridge();
    if (restart ? !bridge?.restartServices : !bridge?.saveSettings) {
      setMessage('settings.offline');
      return;
    }
    setIsApplying(true);
    setMessage(undefined);
    try {
      const result = restart ? await bridge.restartServices() : await bridge.saveSettings(payload);
      if (result.notApplied) {
        setMessage('settings.notApplied');
        return;
      }
      onStatusChange(result);
      if (!restart) {
        setDrafts({});
        setValues({});
        setClears([]);
        setMessage('settings.applied');
      }
    } catch {
      setMessage('settings.saveFailed');
    } finally {
      setIsApplying(false);
    }
  };

  const tabClass = (id: Section) => `flex min-h-11 items-center gap-2 border-b-2 px-0.5 font-medium hover:text-white ${section === id ? 'border-cyan-300 text-cyan-200' : 'border-transparent text-gray-400'}`;
  const canSignIn = !chat.active && !chat.accounts.length && !chat.issue && !chat.pending;
  return (
    <div className={`fixed inset-0 ${OVERLAY_LAYER_CLASS_NAMES.blockingModal} flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-6`}>
      <div role="dialog" aria-modal="true" aria-labelledby="desktop-settings-title"
        className={`flex max-h-full w-full flex-col overflow-hidden border border-white/10 bg-gray-950 text-gray-100 shadow-2xl ${keyForm ? 'max-w-[460px] rounded-2xl' : 'max-w-[732px] rounded-[20px]'}`}>
        <header className={`flex items-center justify-between gap-4 ${keyForm ? 'px-[20px] pt-5' : 'px-4 pb-2 pt-5 sm:px-[26px]'}`}>
          {keyForm && editorGroup ? (
            <h2 id="desktop-settings-title" className="flex min-w-0 items-center gap-3 text-[18px] font-semibold tracking-tight">
              <ServiceMark service={editor.service} />
              <span className="break-words">
                {editor.kind === 'edit'
                  ? t('settings.editKey', { name: editor.entry.name || defaultKeyName(editorGroup, t) })
                  : t('settings.addServiceKey', { service: serviceName(editor.service, t) })}
              </span>
            </h2>
          ) : (
            <h2 id="desktop-settings-title" className="text-[23px] font-semibold tracking-tight">{t('menu.manageKeys')}</h2>
          )}
          <button type="button" aria-label={t('settings.closeKeys')} disabled={isApplying} onClick={onClose}
            className="rounded-full bg-white/5 p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"><LuX size={17} /></button>
        </header>
        {!editor && (
          <div className="mx-4 flex flex-wrap items-center gap-x-5 border-b border-white/10 text-[14px] sm:mx-[26px]">
            <button type="button" className={tabClass('keys')} aria-pressed={section === 'keys'} onClick={() => setSection('keys')}>
              <LuKeyRound size={16} />{t('settings.keys')}
            </button>
            {mode !== 'onboarding' && (
              <button type="button" className={tabClass('advanced')} aria-label={t('common.advanced')} aria-pressed={section === 'advanced'} onClick={() => setSection('advanced')}>
                <LuSlidersHorizontal size={16} />{t('common.advanced')}
                {advancedMissing > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" title={t('settings.missing', { count: advancedMissing })} />}
              </button>
            )}
            {chat.bridge && (
              <button type="button" className={`${tabClass('chat')} ml-auto text-[13px] text-gray-200`} disabled={isApplying} title={t('chatGPT.intro')}
                onClick={() => {
                  setSection('chat');
                  if (canSignIn) void chat.run('login');
                }}>
                <RiOpenaiFill size={20} />{t(canSignIn ? 'chatGPT.continue' : 'settings.chatAccount')}
              </button>
            )}
          </div>
        )}
        <fieldset className="min-h-0 min-w-0 overflow-y-auto overscroll-contain" disabled={isApplying}>
          {getSecretStorageNotices(initialStatus, t).map(notice => (
            <p key={notice} role="status" className="mx-5 mt-3 rounded-lg bg-amber-300/10 px-3 py-2 text-xs text-amber-100">{notice}</p>
          ))}
          {editor && editorGroup ? (
            <KeyEditor action={editor} group={editorGroup}
              onCancel={() => setEditor(undefined)}
              onChange={group => {
                setDrafts({ ...drafts, [editor.service]: group });
                setEditor(undefined);
              }} />
          ) : section === 'keys' && !initialStatus?.profiles ? (
            <p role="status" className="p-6">{t('settings.offline')}</p>
          ) : section === 'keys' ? (
            <ServiceKeys status={initialStatus} drafts={drafts}
              onChange={(service, group) => setDrafts({ ...drafts, [service]: group })} onEdit={setEditor} />
          ) : section === 'advanced' ? (
            <AdvancedSettings status={initialStatus} values={values} clears={clears}
              onChange={(next, removed) => { setValues(next); setClears(removed); }} />
          ) : (
            <div className="p-6"><ChatGPTAccount settings /></div>
          )}
        </fieldset>
        {!editor && (
          <>
            {message && <p role="status" className="px-6 pb-3 text-xs text-cyan-100">{t(message)}</p>}
            <footer className="flex flex-wrap items-center gap-2 border-t border-white/10 px-4 py-4 text-[13px] sm:px-[26px]">
              <button type="button" disabled={isApplying} onClick={() => void apply(true)}
                className="mr-auto flex items-center gap-2 rounded-lg py-2 text-gray-400 hover:text-white disabled:opacity-50">
                <LuRefreshCw size={14} />{t('settings.restart')}
              </button>
              {pending && <span className="hidden text-xs text-cyan-200 sm:block">{t('settings.keyChanged')}</span>}
              <button type="button" className={cancelClass} disabled={isApplying} onClick={onClose}>{t('common.cancel')}</button>
              <button type="button" className={primaryClass} disabled={isApplying || !initialStatus?.profiles} onClick={() => void apply(false)}>
                {t(isApplying ? 'settings.applying' : 'settings.apply')}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
};
