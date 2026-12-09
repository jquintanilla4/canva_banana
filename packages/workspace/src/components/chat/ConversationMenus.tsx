import React, { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { ChevronDownIcon, DeleteIcon, FolderIcon, NewFolderIcon, PinIcon, RenameIcon } from '../Icons';
import type { ChatConversation, ChatFolder } from '../../services/chatHistoryService';
import { DANGER_MENU_ITEM_CLASS, KebabMenu, MENU_ITEM_CLASS } from './KebabMenu';

type ConversationMenuProps = {
  conversation: ChatConversation;
  folders: ChatFolder[];
  onStartRename?: () => void;
  onTogglePin: () => void;
  onMove: (folderId: string | null) => void;
  onCreateFolderAndMove: (name: string) => void;
  onDelete: () => void;
};

const ConversationMenuItems: React.FC<ConversationMenuProps & { close: () => void }> = ({
  conversation, folders, onStartRename, onTogglePin, onMove, onCreateFolderAndMove, onDelete, close,
}) => {
  const { t } = useLocale();
  const [view, setView] = useState<'main' | 'move' | 'create'>('main');
  const [newFolderName, setNewFolderName] = useState('');
  const newFolderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (view === 'create') newFolderInputRef.current?.focus();
  }, [view]);

  const submitNewFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolderAndMove(trimmed);
    close();
  };

  if (view === 'main') {
    return (
      <>
        {onStartRename && (
          <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => { onStartRename(); close(); }}>
            <RenameIcon className="h-3 w-3 text-gray-400" /> {t('common.rename')}
          </button>
        )}
        <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => { onTogglePin(); close(); }}>
          <PinIcon className="h-3 w-3 text-gray-400" /> {conversation.pinned ? t('chat.unpin') : t('chat.pinToTop')}
        </button>
        <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => setView('move')}>
          <FolderIcon className="h-3 w-3 text-gray-400" /> {t('chat.move')}
          <ChevronDownIcon className="ml-auto h-2.5 w-2.5 -rotate-90 text-gray-500" />
        </button>
        <button type="button" role="menuitem" className={DANGER_MENU_ITEM_CLASS} onClick={() => { onDelete(); close(); }}>
          <DeleteIcon className="h-3 w-3" /> {t('menu.delete')}
        </button>
      </>
    );
  }

  return (
    <>
      <button type="button" className={`${MENU_ITEM_CLASS} text-gray-400`} onClick={() => setView('main')}>
        <ChevronDownIcon className="h-2.5 w-2.5 rotate-90" /> {t('common.back')}
      </button>
      <div className="my-1 border-t border-white/10" />
      {folders.length === 0 && view !== 'create' && (
        <p className="px-3 py-1.5 text-xs text-gray-500">{t('chat.noFolders')}</p>
      )}
      {folders.map(folder => (
        <button key={folder.id} type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => { onMove(folder.id); close(); }}>
          <FolderIcon className="h-3 w-3 shrink-0 text-gray-400" />
          <span className="min-w-0 truncate">{folder.name}</span>
          {conversation.folderId === folder.id && <span className="ml-auto text-cyan-200">✓</span>}
        </button>
      ))}
      {conversation.folderId != null && (
        <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => { onMove(null); close(); }}>
          <span className="h-3 w-3" /> {t('chat.removeFromFolder')}
        </button>
      )}
      <div className="my-1 border-t border-white/10" />
      {view === 'create' ? (
        <div className="px-2 py-1">
          <input
            ref={newFolderInputRef}
            value={newFolderName}
            onChange={event => setNewFolderName(event.target.value)}
            onKeyDown={event => {
              event.stopPropagation();
              if (event.key === 'Enter') {
                event.preventDefault();
                submitNewFolder();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setView('move');
                setNewFolderName('');
              }
            }}
            placeholder={t('chat.folderName')}
            className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-gray-100 outline-none focus:border-cyan-300/60"
          />
        </div>
      ) : (
        <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => setView('create')}>
          <NewFolderIcon className="h-3 w-3 text-gray-400" /> {t('chat.newFolderEllipsis')}
        </button>
      )}
    </>
  );
};

export const ChatRowMenu: React.FC<ConversationMenuProps> = props => {
  const { t } = useLocale();
  return (
    <KebabMenu ariaLabel={t('chat.conversationActions')} menuClassName="max-h-[60vh] min-w-[12rem] overflow-y-auto">
      {close => <ConversationMenuItems {...props} close={close} />}
    </KebabMenu>
  );
};

export const FolderHeaderMenu: React.FC<{ onStartRename: () => void; onDelete: () => void }> = ({ onStartRename, onDelete }) => {
  const { t } = useLocale();
  return (
    <KebabMenu ariaLabel={t('chat.folderActions')} menuClassName="min-w-[10rem]">
      {close => (
        <>
          <button type="button" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => { onStartRename(); close(); }}>
            <RenameIcon className="h-3 w-3 text-gray-400" /> {t('chat.renameFolder')}
          </button>
          <button type="button" role="menuitem" className={DANGER_MENU_ITEM_CLASS} onClick={() => { onDelete(); close(); }}>
            <DeleteIcon className="h-3 w-3" /> {t('chat.deleteFolder')}
          </button>
        </>
      )}
    </KebabMenu>
  );
};
