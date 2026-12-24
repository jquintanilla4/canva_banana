import { useState } from 'react';
import { useWritingProvider } from '../../hooks/useWritingProvider';
import { useLocale } from '../../localization/LocaleProvider';
import { WRITING_PROVIDERS, writingProvider, writingProviderLabel, type WritingProvider } from '../../services/canvasAgent/writingModels';
import { ChatGPTAccount } from '../chat/ChatGPTAccount';
import { useNodeViewData } from './NodeViewContext';
import { ModelChoices, shortModelName } from '../chat/ModelPicker';
import { ChevronDownIcon } from '../Icons';
import { FieldLabel } from './NodeField';
import { NodePopover } from './NodePopover';
import { MENU_FIELD_CLASS_NAME } from './NodeSettings';

export const WritingModelField = ({ modelId, disabled, onChange }: { modelId: string; disabled: boolean; onChange: (modelId: string) => void }) => {
  const { t } = useLocale();
  const [menu, setMenu] = useState<{ anchor: HTMLButtonElement; provider: WritingProvider } | null>(null);
  const selected = writingProvider(modelId);
  const { models: { writing } } = useNodeViewData();
  const { chatGPTUnavailable: unavailable } = writing;
  const tab = menu?.provider === 'chatgpt' && unavailable ? 'openrouter' : menu?.provider ?? selected;
  const { models, issue } = useWritingProvider(tab, Boolean(menu) || selected === 'openrouter', Boolean(menu));
  const { provider, name, label } = writing.describe(modelId);
  const close = (restoreFocus: boolean) => {
    if (restoreFocus) menu?.anchor.focus({ preventScroll: true });
    setMenu(null);
  };
  return (
    <div className="flex h-[28px] shrink-0 items-center px-[10px]">
      <button
        type="button"
        aria-label={`${t('nodes.write.model')}: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={menu !== null}
        title={label}
        disabled={disabled}
        onClick={event => {
          if (menu) return close(false);
          models.refreshIfStale();
          setMenu({ anchor: event.currentTarget, provider: selected });
        }}
        className={`${MENU_FIELD_CLASS_NAME} ${selected === 'chatgpt' && unavailable ? 'opacity-60' : ''}`}
      >
        <FieldLabel>{provider}</FieldLabel>
        <span className="min-w-0 truncate">{shortModelName(name)}</span>
        <ChevronDownIcon className="shrink-0" aria-hidden="true" />
      </button>
      {menu && !disabled && (
        <NodePopover anchor={menu.anchor} label={t('nodes.write.model')} className="flex w-[336px] max-w-[calc(100vw-16px)] flex-col p-0!" onClose={close}>
          <div className="flex max-h-[340px] min-h-0 flex-col">
            <div role="group" aria-label={t('nodes.write.provider')} className="flex gap-1 border-b border-white/10 p-2">
              {WRITING_PROVIDERS.map(id => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  disabled={id === 'chatgpt' && Boolean(unavailable)}
                  title={id === 'chatgpt' ? unavailable : undefined}
                  onClick={() => setMenu({ ...menu, provider: id })}
                  className={`flex-1 rounded px-2 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${tab === id ? 'bg-cyan-300/15 text-cyan-100' : 'text-gray-400 enabled:hover:bg-white/5 enabled:hover:text-white'}`}
                >
                  {writingProviderLabel(id, t)}
                </button>
              ))}
            </div>
            {tab === 'chatgpt' && <div className="pt-2"><ChatGPTAccount /></div>}
            <ModelChoices
              key={tab}
              loadError={issue ? t(`chatGPT.${issue}`) : undefined}
              model={modelId}
              models={models}
              onCancel={() => close(true)}
              onChoose={next => {
                onChange(next);
                close(true);
              }}
            />
          </div>
        </NodePopover>
      )}
    </div>
  );
};
