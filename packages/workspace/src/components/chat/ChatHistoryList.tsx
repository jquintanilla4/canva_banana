import React, { useCallback, useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { Locale, Translate } from '../../../../localization/index.mjs';
import { ChevronDownIcon, FolderIcon, NewFolderIcon, PinIcon } from '../Icons';
import type { ChatConversation } from '../../services/chatHistoryService';
import type { ChatHistory } from '../../hooks/useChatHistory';
import { InlineRenameInput } from './InlineRenameInput';
import { ChatRowMenu, FolderHeaderMenu } from './ConversationMenus';
import { isHiddenByBlindTest } from '../../hooks/useCanvasAgentSession';

const RENAME_INPUT_CLASS = 'rounded border border-cyan-300/40 bg-black/40 px-1.5 py-0.5 text-sm font-semibold text-gray-100 outline-none focus:border-cyan-300/70';

export const formatRelativeTime = (timestamp: number, locale: Locale, t: Translate) => {
  const date = new Date(timestamp);
  const now = new Date();
  const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return t('chat.yesterday', { time });
  return `${date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time}`;
};

type ChatHistoryListProps = {
  history: ChatHistory;
  activeConversationId: string | null;
  onSelect: (conversation: ChatConversation) => void;
  onDelete: (conversationId: string) => void;
  blindTestKey?: string | null;
  style?: React.CSSProperties;
};

type EditingTarget = { type: 'chat' | 'folder'; id: string } | null;

export const ChatHistoryList: React.FC<ChatHistoryListProps> = ({ history, activeConversationId, onSelect, onDelete, blindTestKey = null, style }) => {
  const { locale, t } = useLocale();
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<EditingTarget>(null);
  const { conversations, folders, historyGroups } = history;

  const toggleFolderCollapsed = useCallback((id: string) => {
    setCollapsedFolderIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleNewFolder = () => {
    const folderId = history.createDefaultFolder();
    if (folderId) setEditing({ type: 'folder', id: folderId });
  };

  const renderConversationRow = (conversation: ChatConversation) => {
    const hidden = isHiddenByBlindTest(conversation, blindTestKey);
    const isEditingChat = !hidden && editing?.type === 'chat' && editing.id === conversation.id;
    const time = <span className="text-xs text-gray-400">{formatRelativeTime(conversation.updatedAt, locale, t)}</span>;
    return (
      <li key={conversation.id}>
        <div className={`group flex items-center gap-2 rounded-md border px-3 py-2 transition-colors ${conversation.id === activeConversationId ? 'border-cyan-300/40 bg-cyan-300/10' : 'border-white/10 bg-[#080A16] hover:bg-white/10'}`}>
          {isEditingChat ? (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <InlineRenameInput
                initialValue={conversation.title}
                ariaLabel={t('chat.conversationTitle')}
                onCommit={value => { history.renameConversation(conversation.id, value); setEditing(null); }}
                onCancel={() => setEditing(null)}
                className={`w-full ${RENAME_INPUT_CLASS}`}
              />
              {time}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onSelect(conversation)}
              disabled={hidden}
              title={hidden ? t('chat.blindTestLocked') : undefined}
              className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left disabled:cursor-not-allowed"
            >
              <span className="flex w-full min-w-0 items-center gap-1.5">
                {conversation.pinned && <PinIcon className="h-3 w-3 shrink-0 text-cyan-200/80" aria-hidden="true" />}
                <span className={`truncate text-sm font-semibold ${hidden ? 'italic text-gray-500' : 'text-gray-100'}`}>{hidden ? t('chat.blindTestHiddenTitle') : conversation.title}</span>
              </span>
              {time}
            </button>
          )}
          <ChatRowMenu
            conversation={conversation}
            folders={folders}
            onStartRename={hidden ? undefined : () => setEditing({ type: 'chat', id: conversation.id })}
            onTogglePin={() => history.togglePin(conversation.id)}
            onMove={folderId => history.moveToFolder(conversation.id, folderId)}
            onCreateFolderAndMove={name => history.createFolder(name, conversation.id)}
            onDelete={() => onDelete(conversation.id)}
          />
        </div>
      </li>
    );
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#01030a]/96 px-3 pb-4" style={style}>
      {conversations.length === 0 && folders.length === 0 ? (
        <p className="text-sm leading-6 text-gray-400">{t('chat.noConversations')}</p>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('chat.history')}</span>
            <button
              type="button"
              onClick={handleNewFolder}
              title={t('chat.createFolder')}
              className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-transparent px-2 text-xs font-semibold text-gray-400 transition-colors hover:border-cyan-300/30 hover:bg-cyan-300/10 hover:text-cyan-100"
            >
              <NewFolderIcon className="h-3 w-3" />
              {t('chat.newFolder')}
            </button>
          </div>

          {historyGroups.pinned.length > 0 && (
            <section className="mb-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                <PinIcon className="h-3 w-3" />
                {t('chat.pinned')}
              </div>
              <ul className="space-y-2">{historyGroups.pinned.map(renderConversationRow)}</ul>
            </section>
          )}

          {historyGroups.folderGroups.map(({ folder, items }) => {
            const collapsed = collapsedFolderIds.has(folder.id);
            const isEditingFolder = editing?.type === 'folder' && editing.id === folder.id;
            const chevron = <ChevronDownIcon className={`h-2.5 w-2.5 shrink-0 text-gray-500 transition-transform ${collapsed ? '-rotate-90' : ''}`} />;
            return (
              <section key={folder.id} className="mb-3">
                <div className="flex items-center gap-1 rounded-md px-1 py-1 hover:bg-white/5">
                  {isEditingFolder ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      {chevron}
                      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <InlineRenameInput
                        initialValue={folder.name}
                        ariaLabel={t('chat.folderName')}
                        onCommit={value => { history.renameFolder(folder.id, value); setEditing(null); }}
                        onCancel={() => setEditing(null)}
                        className={`min-w-0 flex-1 ${RENAME_INPUT_CLASS}`}
                      />
                    </div>
                  ) : (
                    <button type="button" onClick={() => toggleFolderCollapsed(folder.id)} aria-expanded={!collapsed} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      {chevron}
                      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span className="truncate text-sm font-semibold text-gray-200">{folder.name}</span>
                      <span className="shrink-0 text-xs text-gray-500">{items.length}</span>
                    </button>
                  )}
                  <FolderHeaderMenu onStartRename={() => setEditing({ type: 'folder', id: folder.id })} onDelete={() => history.deleteFolder(folder.id)} />
                </div>
                {!collapsed && (items.length > 0
                  ? <ul className="mt-2 space-y-2 pl-3">{items.map(renderConversationRow)}</ul>
                  : <p className="mt-1 pl-3 text-xs text-gray-500">{t('chat.emptyFolder')}</p>)}
              </section>
            );
          })}

          {historyGroups.unfiled.length > 0 && (
            <section>
              {folders.length > 0 && <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('chat.other')}</div>}
              <ul className="space-y-2">{historyGroups.unfiled.map(renderConversationRow)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
};
