import React, { useEffect, useRef, useState } from 'react';
import { useChatGPT } from '../../hooks/useChatGPT';
import { useLocale } from '../../localization/LocaleProvider';

const link = 'rounded py-1 text-xs font-medium text-cyan-200 hover:underline disabled:opacity-50';
const action = 'rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-gray-200 disabled:opacity-50';

export const ChatGPTWelcome: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal?.(); }, []);
  return (
    <dialog ref={dialog} aria-labelledby="chatgpt-welcome" onClose={onDismiss}
      onKeyDown={event => event.stopPropagation()}
      className="m-auto w-96 max-w-[90vw] rounded-xl border border-white/10 bg-gray-950 p-5 text-gray-100 backdrop:bg-black/60">
      <h3 id="chatgpt-welcome" className="text-base font-semibold">{t('chatGPT.connected')}</h3>
      <p className="my-3 text-sm leading-6 text-gray-300">{t('chatGPT.welcome')}</p>
      <button type="button" className={action} onClick={onDismiss}>{t('chatGPT.gotIt')}</button>
    </dialog>
  );
};

export const ChatGPTAccount: React.FC<{ settings?: boolean; disabled?: boolean }> = ({ settings = false, disabled }) => {
  const { t } = useLocale();
  const { bridge, active, accounts, issue, pending, run } = useChatGPT(true);
  const [selected, setSelected] = useState<string>();
  const [confirmReset, setConfirmReset] = useState(false);
  const [switching, setSwitching] = useState(false);
  if (!bridge) return null;
  const id = selected ?? active ?? accounts[0]?.id ?? '';
  const account = accounts.find(item => item.id === active);
  const busy = disabled || Boolean(pending);
  return (
    <section className={settings ? 'mb-4 rounded-md border border-white/10 bg-white/[0.03] p-3' : 'border-b border-white/10 px-3 pb-2'}>
      {settings && <h3 className="mb-1 text-sm font-semibold text-gray-100">{t('chatGPT.heading')}</h3>}
      {account && (
        <div className="flex flex-wrap items-center gap-x-3 text-xs text-gray-300">
          <span className="min-w-0 truncate" title={account.label}>{t(settings ? 'chatGPT.connected' : 'chatGPT.using')} · {account.label}</span>
          <button type="button" className={link} onClick={() => bridge.usage()}>{t('chatGPT.usage')}</button>
          {settings && <button type="button" className={link} disabled={busy} onClick={() => setSwitching(!switching)}>{t(switching ? 'common.cancel' : 'chatGPT.switch')}</button>}
          {settings && <button type="button" className={link} disabled={busy} onClick={() => void run('logout')}>{t('chatGPT.logout')}</button>}
        </div>
      )}
      {issue === 'unreadable' || issue === 'storage' ? (
        <div className="flex flex-wrap gap-3 text-xs text-gray-300">
          {issue === 'unreadable' && confirmReset ? (
            <>
              <p>{t('chatGPT.resetWarning')}</p>
              <button type="button" className={link} onClick={() => { setConfirmReset(false); void run('reset'); }}>{t('chatGPT.reset')}</button>
              <button type="button" className={link} onClick={() => setConfirmReset(false)}>{t('common.cancel')}</button>
            </>
          ) : (
            <>
              <button type="button" className={link} onClick={() => void run('status')}>{t('common.retry')}</button>
              {issue === 'unreadable' && <button type="button" className={link} onClick={() => setConfirmReset(true)}>{t('chatGPT.reset')}</button>}
            </>
          )}
        </div>
      ) : pending === 'login' || pending === 'cancel' ? (
        <div role="status" className="flex flex-wrap items-center gap-3 text-xs text-gray-300">
          {t('chatGPT.waiting')}
          <button type="button" className={link} disabled={pending === 'cancel'} onClick={() => void run('cancel')}>{t('common.cancel')}</button>
        </div>
      ) : (!account || switching) && pending !== 'status' && (
        <div className="flex flex-wrap items-center gap-2 py-1">
          {!account && <p className="w-full text-xs leading-5 text-gray-300">{t('chatGPT.intro')}</p>}
          {accounts.length > 0 && (
            <select aria-label={t('chatGPT.account')} className="max-w-full rounded-md border border-white/15 bg-gray-950 px-2 py-2 text-xs text-gray-100" value={id} disabled={busy} onChange={event => setSelected(event.target.value)}>
              {accounts.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              <option value="">{t('chatGPT.add')}</option>
            </select>
          )}
          <button type="button" className={action} disabled={busy} onClick={() => {
            setSwitching(false);
            setSelected(undefined);
            void run('login', id || undefined);
          }}>
            {t('chatGPT.continue')}
          </button>
        </div>
      )}
      {issue && <p className="mt-1 text-xs text-amber-200" role="alert">{t(`chatGPT.${issue}`)}</p>}
    </section>
  );
};
