import type { KeyboardEvent } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { NotePin } from '../../services/nodeGraph/notePins';
import { MapPinIcon } from '../Icons';
import { useNodeActions } from './NodeViewContext';

type NotePinBadgesProps = { pins: readonly NotePin[]; max: number; onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void };

const BADGE_CLASS_NAME = 'nodrag flex h-[20px] shrink-0 items-center gap-[4px] rounded-full bg-amber-300 pl-[6px] pr-[7px] text-[11px] font-semibold leading-[14px] tabular-nums text-gray-950 shadow-md shadow-black/40 hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300/70 group-data-[lod=compact]/nodes:h-[36px] group-data-[lod=compact]/nodes:gap-[6px] group-data-[lod=compact]/nodes:px-[12px] group-data-[lod=compact]/nodes:text-[22px] group-data-[lod=compact]/nodes:leading-[28px]';

export const NotePinBadges = ({ pins, max, onKeyDown }: NotePinBadgesProps) => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const hidden = pins.slice(max);
  return (
    <>
      {pins.slice(0, max).map(({ id, label = '' }) => (
        <button key={id} type="button" aria-label={t('nodes.notes.open', { label })} title={t('nodes.notes.open', { label })} onClick={() => items.openNote(id)} onKeyDown={onKeyDown} className={BADGE_CLASS_NAME}>
          <MapPinIcon className="size-[9px] group-data-[lod=compact]/nodes:size-[18px]" aria-hidden="true" />
          {label}
        </button>
      ))}
      {hidden.length > 0 && (
        <button type="button" aria-label={t('nodes.notes.more', { count: hidden.length })} title={t('nodes.notes.more', { count: hidden.length })} onClick={() => items.openNote(hidden[0].id)} onKeyDown={onKeyDown} className={BADGE_CLASS_NAME}>
          +{hidden.length}
        </button>
      )}
    </>
  );
};
