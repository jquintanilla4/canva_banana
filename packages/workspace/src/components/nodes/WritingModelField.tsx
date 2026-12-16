import { useState } from 'react';
import { useCanvasAgentModels } from '../../hooks/useCanvasAgentModels';
import { useLocale } from '../../localization/LocaleProvider';
import { ModelChoices, shortModelName } from '../chat/ModelPicker';
import { ChevronDownIcon } from '../Icons';
import { FieldLabel } from './NodeField';
import { NodePopover } from './NodePopover';
import { MENU_FIELD_CLASS_NAME } from './NodeSettings';

export const WritingModelField = ({ modelId, disabled, onChange }: { modelId: string; disabled: boolean; onChange: (modelId: string) => void }) => {
  const { t } = useLocale();
  const models = useCanvasAgentModels(true);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const name = models.list?.models.find(({ id }) => id === modelId)?.name ?? modelId;
  const close = (restoreFocus: boolean) => {
    if (restoreFocus) anchor?.focus({ preventScroll: true });
    setAnchor(null);
  };
  return (
    <div className="flex h-[28px] shrink-0 items-center px-[10px]">
      <button
        type="button"
        aria-label={`${t('nodes.write.model')}: ${name}`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        title={name}
        disabled={disabled}
        onClick={event => {
          const { currentTarget } = event;
          if (anchor) close(false);
          else {
            if (models.status === 'error') models.retry();
            else models.refreshIfStale();
            setAnchor(currentTarget);
          }
        }}
        className={MENU_FIELD_CLASS_NAME}
      >
        <FieldLabel>{t('nodes.write.model')}</FieldLabel>
        <span className="min-w-0 truncate">{shortModelName(name)}</span>
        <ChevronDownIcon className="shrink-0" aria-hidden="true" />
      </button>
      {anchor && (
        <NodePopover anchor={anchor} label={t('nodes.write.model')} className="flex w-[336px] max-w-[calc(100vw-16px)] flex-col p-0!" onClose={close}>
          <div className="flex max-h-[340px] min-h-0 flex-col">
            <ModelChoices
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
