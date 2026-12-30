import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createConversationId,
  deriveConversationTitle,
  loadChatHistory,
  markChatHistorySnapshotAdopted,
  saveChatHistory,
  subscribeToHistoryCleared,
  type ChatConversation,
  type ChatFolder,
} from '../services/chatHistoryService';
import type { OpenRouterChatMessage, CanvasAgentModelId } from '../services/openRouterChatService';
import type { ChatTranscriptEntry } from '../services/canvasAgent/transcriptTypes';

export type ConversationUpdate = {
  messages: OpenRouterChatMessage[];
  model: CanvasAgentModelId;
  entries?: ChatTranscriptEntry[];
  autoApprove?: boolean;
  skillsEnabled?: boolean;
  blindTestKey: string | null;
};

export type ChatHistoryGroups = {
  pinned: ChatConversation[];
  folderGroups: { folder: ChatFolder; items: ChatConversation[] }[];
  unfiled: ChatConversation[];
};

const byRecency = (a: ChatConversation, b: ChatConversation) => b.updatedAt - a.updatedAt;
const byPinnedThenRecency = (a: ChatConversation, b: ChatConversation) => (
  Boolean(a.pinned) !== Boolean(b.pinned) ? (a.pinned ? -1 : 1) : b.updatedAt - a.updatedAt
);

export const groupChatHistory = (conversations: ChatConversation[], folders: ChatFolder[]): ChatHistoryGroups => {
  const buckets = new Map<string | null, ChatConversation[]>();
  folders.forEach(folder => buckets.set(folder.id, []));
  conversations.forEach(conversation => {
    const key = conversation.folderId != null && buckets.has(conversation.folderId) ? conversation.folderId : null;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(conversation);
    else buckets.set(key, [conversation]);
  });
  const loose = buckets.get(null) ?? [];
  return {
    pinned: loose.filter(conversation => conversation.pinned).sort(byRecency),
    unfiled: loose.filter(conversation => !conversation.pinned).sort(byRecency),
    folderGroups: [...folders]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(folder => ({ folder, items: (buckets.get(folder.id) ?? []).sort(byPinnedThenRecency) })),
  };
};

const applyConversationUpdate = (
  previous: ChatConversation[],
  conversationId: string,
  update: ConversationUpdate,
): ChatConversation[] => {
  const now = Date.now();
  const existingIndex = previous.findIndex(conversation => conversation.id === conversationId);
  const entries = update.entries ? { entries: update.entries } : {};
  if (existingIndex < 0) {
    return [{
      id: conversationId,
      title: deriveConversationTitle(update.messages),
      model: update.model,
      messages: update.messages,
      createdAt: now,
      updatedAt: now,
      ...entries,
      ...(update.autoApprove ? { autoApprove: true } : {}),
      ...(update.skillsEnabled ? { skillsEnabled: true } : {}),
      ...(update.blindTestKey ? { blindTestKey: update.blindTestKey } : {}),
    }, ...previous];
  }
  const prev = previous[existingIndex];
  const { entries: _staleEntries, autoApprove: previousAutoApprove, skillsEnabled: previousSkillsEnabled, blindTestKey: _previousBlindTestKey, ...rest } = prev;
  const autoApprove = update.autoApprove ?? previousAutoApprove;
  const skillsEnabled = update.skillsEnabled ?? previousSkillsEnabled;
  const updated: ChatConversation = {
    ...rest,
    title: prev.titleCustomized ? prev.title : deriveConversationTitle(update.messages),
    model: update.model,
    messages: update.messages,
    updatedAt: now,
    ...entries,
    ...(autoApprove ? { autoApprove: true } : {}),
    ...(skillsEnabled ? { skillsEnabled: true } : {}),
    ...(update.blindTestKey ? { blindTestKey: update.blindTestKey } : {}),
  };
  return [updated, ...previous.filter((_, index) => index !== existingIndex)];
};

export const useChatHistory = ({ onCleared, defaultFolderName }: { onCleared: () => void; defaultFolderName: string }) => {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const conversationsRef = useRef<ChatConversation[]>([]);
  const foldersRef = useRef<ChatFolder[]>([]);
  const deletedConversationIdsRef = useRef<Set<string>>(new Set());
  const mutationGenerationRef = useRef(0);
  const clearGenerationRef = useRef(0);
  const mountedRef = useRef(false);
  const onClearedRef = useRef(onCleared);
  useLayoutEffect(() => { onClearedRef.current = onCleared; });

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mutationGenerationRef.current += 1;
    };
  }, []);

  const adopt = useCallback((nextConversations: ChatConversation[], nextFolders: ChatFolder[]) => {
    conversationsRef.current = nextConversations;
    foldersRef.current = nextFolders;
    setConversations(nextConversations);
    setFolders(nextFolders);
  }, []);

  const persistSnapshot = useCallback((nextConversations: ChatConversation[], nextFolders: ChatFolder[]) => {
    const mutationGeneration = mutationGenerationRef.current + 1;
    mutationGenerationRef.current = mutationGeneration;
    adopt(nextConversations, nextFolders);
    void saveChatHistory({ conversations: nextConversations, folders: nextFolders }).then(saved => {
      if (!mountedRef.current || mutationGenerationRef.current !== mutationGeneration) return;
      adopt(saved.conversations, saved.folders);
      markChatHistorySnapshotAdopted(saved);
    });
  }, [adopt]);

  const commitConversations = useCallback((next: ChatConversation[]) => persistSnapshot(next, foldersRef.current), [persistSnapshot]);
  const commitFolders = useCallback((next: ChatFolder[]) => persistSnapshot(conversationsRef.current, next), [persistSnapshot]);

  useEffect(() => {
    let cancelled = false;
    const loadGeneration = mutationGenerationRef.current;
    void loadChatHistory().then(loaded => {
      if (cancelled || loadGeneration !== mutationGenerationRef.current) return;
      adopt(loaded.conversations, loaded.folders);
      markChatHistorySnapshotAdopted(loaded);
    });
    return () => { cancelled = true; };
  }, [adopt]);

  useEffect(() => subscribeToHistoryCleared(() => {
    mutationGenerationRef.current += 1;
    clearGenerationRef.current += 1;
    deletedConversationIdsRef.current.clear();
    adopt([], []);
    onClearedRef.current();
  }), [adopt]);

  const persistConversation = useCallback((conversationId: string, update: ConversationUpdate) => {
    if (update.messages.length === 0 && !update.entries?.length) return;
    if (deletedConversationIdsRef.current.has(conversationId)) return;
    commitConversations(applyConversationUpdate(conversationsRef.current, conversationId, update));
  }, [commitConversations]);

  const deleteConversation = useCallback((conversationId: string) => {
    deletedConversationIdsRef.current.add(conversationId);
    commitConversations(conversationsRef.current.filter(conversation => conversation.id !== conversationId));
  }, [commitConversations]);

  const mapConversation = useCallback((id: string, update: (conversation: ChatConversation) => ChatConversation) => {
    commitConversations(conversationsRef.current.map(conversation => conversation.id === id ? update(conversation) : conversation));
  }, [commitConversations]);

  const renameConversation = useCallback((id: string, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (trimmed) mapConversation(id, conversation => ({ ...conversation, title: trimmed, titleCustomized: true }));
  }, [mapConversation]);

  const togglePin = useCallback((id: string) => {
    mapConversation(id, conversation => ({ ...conversation, pinned: !conversation.pinned }));
  }, [mapConversation]);

  const moveToFolder = useCallback((id: string, folderId: string | null) => {
    mapConversation(id, conversation => ({ ...conversation, folderId }));
  }, [mapConversation]);

  const createFolder = useCallback((name: string, moveConversationId?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const folder: ChatFolder = { id: createConversationId(), name: trimmed, createdAt: Date.now() };
    const nextConversations = moveConversationId
      ? conversationsRef.current.map(conversation => conversation.id === moveConversationId ? { ...conversation, folderId: folder.id } : conversation)
      : conversationsRef.current;
    persistSnapshot(nextConversations, [...foldersRef.current, folder]);
    return folder.id;
  }, [persistSnapshot]);

  const createDefaultFolder = useCallback(() => createFolder(defaultFolderName), [createFolder, defaultFolderName]);

  const renameFolder = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    commitFolders(foldersRef.current.map(folder => folder.id === id ? { ...folder, name: trimmed, updatedAt: Date.now() } : folder));
  }, [commitFolders]);

  const deleteFolder = useCallback((id: string) => {
    persistSnapshot(
      conversationsRef.current.map(conversation => conversation.folderId === id ? { ...conversation, folderId: null } : conversation),
      foldersRef.current.filter(folder => folder.id !== id),
    );
  }, [persistSnapshot]);

  const historyGroups = useMemo(() => groupChatHistory(conversations, folders), [conversations, folders]);

  const isDeleted = useCallback((id: string) => deletedConversationIdsRef.current.has(id), []);
  const restoreDeleted = useCallback((id: string) => { deletedConversationIdsRef.current.delete(id); }, []);
  const getClearGeneration = useCallback(() => clearGenerationRef.current, []);
  const getConversation = useCallback((id: string) => conversationsRef.current.find(conversation => conversation.id === id), []);

  return {
    conversations,
    folders,
    historyGroups,
    persistConversation,
    deleteConversation,
    renameConversation,
    togglePin,
    moveToFolder,
    createFolder,
    createDefaultFolder,
    renameFolder,
    deleteFolder,
    isDeleted,
    restoreDeleted,
    getClearGeneration,
    getConversation,
  };
};

export type ChatHistory = ReturnType<typeof useChatHistory>;
