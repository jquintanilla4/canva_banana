import { useLocale } from '../localization/LocaleProvider';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChevronDownIcon, CopyIcon, HistoryIcon, LayerUpIcon, PlusIcon, RobotIcon } from './Icons';
import {
  OPENROUTER_CHAT_MODELS,
  OPENROUTER_MAX_CHAT_MESSAGES,
  OPENROUTER_MAX_MESSAGE_CHARS,
  sendOpenRouterChat,
  type CanvasAgentProgress,
  type OpenRouterChatMessage,
  type OpenRouterChatModelId,
} from '../services/openRouterChatService';
import { ChatCsvAction, type ChatCsvAttachment, type ChatCsvProposal } from './ChatCsvAction';
import { ChatCanvasPromptAction } from './ChatCanvasPromptAction';
import { parseCanvasPromptProposal, type CanvasPromptAgent, type CanvasPromptProposal, type CanvasPromptSnapshot } from '../services/canvasPromptAgent';
import { pickAgentCsv, previewFluxBatchCsv, type CsvFile } from '../services/fluxBatchCsv';
import { isCanvasCsvPickerRequest, parseCanvasBatchAction, type FluxBatchResultRow } from '../services/fluxBatchService';
import { getDesktopBridge } from '../services/runtimeConfig';
import { writeClipboardText } from '../services/clipboardService';
import { createConversationId, type ChatConversation } from '../services/chatHistoryService';
import { useChatHistory } from '../hooks/useChatHistory';
import { ChatHistoryList } from './chat/ChatHistoryList';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';
import {
  SIDE_PANEL_BOTTOM_OFFSET,
  SIDE_PANEL_EDGE_INSET,
  SIDE_PANEL_TOGGLE_SIZE_REM,
  SIDE_PANEL_TOGGLE_VIEWPORT_GAP,
  SIDE_PANEL_TOP_OFFSET,
  SIDE_PANEL_WIDTH,
} from '../utils/floatingPanelLayout';
import { resizeTextareaToContent } from '../utils/textareaAutosize';

type PromptChatPanelProps = {
  isOpen: boolean;
  isSuppressed?: boolean;
  currentPrompt: string;
  onToggle: () => void;
  onPlaceCsvImage?: (id: string, row: FluxBatchResultRow) => Promise<boolean>;
  canvasPromptAgent?: CanvasPromptAgent;
};

type ChatPromptProposal = {
  id: string;
  conversationId: string;
  snapshot: CanvasPromptSnapshot;
  proposal: CanvasPromptProposal;
};

// Panel geometry is shared with the notes panel via utils/floatingPanelLayout.ts.
const PANEL_WIDTH = SIDE_PANEL_WIDTH;
const PANEL_LEFT_INSET = SIDE_PANEL_EDGE_INSET;
const PANEL_TOP_OFFSET = SIDE_PANEL_TOP_OFFSET;
const PANEL_BOTTOM_OFFSET = SIDE_PANEL_BOTTOM_OFFSET;
const CHAT_ACTION_BUTTON_SIZE_REM = SIDE_PANEL_TOGGLE_SIZE_REM;
const TOGGLE_VIEWPORT_RIGHT_GAP = SIDE_PANEL_TOGGLE_VIEWPORT_GAP;
const COPY_STATUS_TIMEOUT_MS = 1600;
const HEADER_TOP_OFFSET_PX = 12; // Mirrors the absolute header's top-3 offset.
const HEADER_BODY_GAP_PX = 12; // Keeps scroll content clear of the floating header shadow.
const DEFAULT_HEADER_CLEARANCE_PX = 56; // One 32px header row plus top/gap spacing before measurement.
const HEADER_ACTION_BUTTON_CLASS = 'pointer-events-auto flex h-8 items-center gap-2 rounded-md border border-white/10 bg-[#080A16] px-2.5 text-xs font-semibold text-gray-200 shadow-[5px_0_12px_rgba(0,0,0,0.12),0_6px_10px_rgba(0,0,0,0.14)] backdrop-blur-md transition-colors hover:bg-white/10'; // Shared pill style for the panel header buttons.

const capPromptChatMessages = (messages: OpenRouterChatMessage[]) => {
  const cappedMessages = messages.slice(-OPENROUTER_MAX_CHAT_MESSAGES); // Keep within backend transcript limit.
  const firstUserIndex = cappedMessages.findIndex(message => message.role === 'user'); // Drop orphaned assistant replies.
  return firstUserIndex === -1 ? [] : cappedMessages.slice(firstUserIndex); // OpenRouter context should start with user intent.
};

const resizeDraftTextarea = (textarea: HTMLTextAreaElement, panelHeight: number) => {
  resizeTextareaToContent(textarea, Math.max(96, Math.floor(panelHeight / 3))); // Composer grows until it uses one third of the panel.
};

export const PromptChatPanel: React.FC<PromptChatPanelProps> = ({
  isOpen,
  isSuppressed = false,
  currentPrompt,
  onToggle,
  onPlaceCsvImage,
  canvasPromptAgent,
}) => {
  const { t } = useLocale();
  const [model, setModel] = useState<OpenRouterChatModelId>('google/gemini-3.5-flash');
  const [messages, setMessages] = useState<OpenRouterChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [pendingConversationId, setPendingConversationId] = useState<string | null>(null);
  const [agentProgress, setAgentProgress] = useState<CanvasAgentProgress | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [headerClearancePx, setHeaderClearancePx] = useState(DEFAULT_HEADER_CLEARANCE_PX);
  const [csvAttachment, setCsvAttachment] = useState<(ChatCsvAttachment & { owner: string | null }) | null>(null);
  const csvFile = csvAttachment?.file;
  useEffect(() => () => { void csvFile?.close?.().catch(() => {}); }, [csvFile]);
  const [readingCsv, setReadingCsv] = useState(false);
  const [csvActionWorking, setCsvActionWorking] = useState(false);
  const [csvProposal, setCsvProposal] = useState<ChatCsvProposal | null>(null);
  const [promptProposal, setPromptProposal] = useState<ChatPromptProposal | null>(null);
  const csvRead = useRef<AbortController | null>(null);
  const chatAbort = useRef<AbortController | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const draftTextareaRef = useRef<HTMLTextAreaElement>(null);
  const copyStatusTimeoutRef = useRef<number | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const sendRequestIdRef = useRef(0);
  const mountedRef = useRef(false);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sendRequestIdRef.current += 1;
      csvRead.current?.abort();
      chatAbort.current?.abort();
    };
  }, []);

  const resetActiveConversationState = useCallback(() => {
    csvRead.current?.abort();
    setReadingCsv(false);
    setCsvAttachment(null);
    setCsvProposal(null);
    setPromptProposal(null);
    setMessages([]);
    setDraft('');
    setError(null);
    activeConversationIdRef.current = null;
    setActiveConversationId(null);
  }, []);

  const abandonPendingChatRequest = useCallback(() => {
    chatAbort.current?.abort();
    chatAbort.current = null;
    sendRequestIdRef.current += 1; // Invalidate any pending reply before it can update state.
    setIsSending(false);
    setPendingConversationId(null);
    setAgentProgress(null);
  }, []);

  const handleHistoryCleared = useCallback(() => {
    sendRequestIdRef.current += 1;
    setIsSending(false);
    setPendingConversationId(null);
    resetActiveConversationState();
  }, [resetActiveConversationState]);
  const history = useChatHistory({ onCleared: handleHistoryCleared, defaultFolderName: t('chat.newFolder') });
  const { persistConversation: persistHistoryConversation } = history;
  const persistConversation = useCallback((conversationId: string, turnMessages: OpenRouterChatMessage[], turnModel: OpenRouterChatModelId) => {
    persistHistoryConversation(conversationId, { messages: turnMessages, model: turnModel });
  }, [persistHistoryConversation]);

  const latestAssistantMessage = useMemo(
    () => [...messages].reverse().find(message => message.role === 'assistant') ?? null,
    [messages],
  );
  const activeConversationIsSending = isSending && pendingConversationId === activeConversationId;
  const hasPendingChatRequest = isSending;
  const selectedModelLabel = OPENROUTER_CHAT_MODELS.find(option => option.id === model)?.label ?? model;

  const handleNewChat = useCallback(() => {
    abandonPendingChatRequest();
    resetActiveConversationState();
    setIsHistoryOpen(false);
  }, [abandonPendingChatRequest, resetActiveConversationState]);

  const handleSelectConversation = useCallback((conversation: ChatConversation) => {
    if (conversation.id === activeConversationIdRef.current) {
      setIsHistoryOpen(false); // Keep the live transcript; saved history may lag behind an in-flight turn.
      return;
    }
    history.restoreDeleted(conversation.id);
    setMessages(conversation.messages);
    setModel(conversation.model);
    setDraft('');
    setError(null);
    activeConversationIdRef.current = conversation.id;
    setActiveConversationId(conversation.id);
    setIsHistoryOpen(false); // Reopen the live chat to continue the selected conversation.
  }, [history]);

  const handleDeleteConversation = useCallback((conversationId: string) => {
    history.deleteConversation(conversationId);
    if (activeConversationIdRef.current === conversationId) {
      abandonPendingChatRequest();
      resetActiveConversationState();
    }
  }, [abandonPendingChatRequest, history, resetActiveConversationState]);

  useLayoutEffect(() => {
    if (!isOpen || !headerRef.current) {
      setHeaderClearancePx(DEFAULT_HEADER_CLEARANCE_PX);
      return; // Header is unmounted while the panel is closed.
    }
    const measureHeader = () => {
      const measuredHeight = Math.ceil(headerRef.current?.getBoundingClientRect().height ?? 0);
      const nextClearance = Math.max(DEFAULT_HEADER_CLEARANCE_PX, HEADER_TOP_OFFSET_PX + measuredHeight + HEADER_BODY_GAP_PX);
      setHeaderClearancePx(prev => (prev === nextClearance ? prev : nextClearance)); // Avoid rerenders when ResizeObserver reports the same size.
    };
    measureHeader();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measureHeader) : null;
    observer?.observe(headerRef.current);
    window.addEventListener('resize', measureHeader);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measureHeader);
    };
  }, [isHistoryOpen, isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || isHistoryOpen || !transcriptRef.current) {
      return; // Transcript is absent while History is mounted.
    }
    transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight; // Keep the latest turn visible after remounts.
  }, [isOpen, isHistoryOpen, messages, isSending, agentProgress]);

  useEffect(() => () => {
    if (copyStatusTimeoutRef.current !== null) {
      window.clearTimeout(copyStatusTimeoutRef.current);
    }
  }, []);

  const resizeDraftComposer = useCallback(() => {
    const textarea = draftTextareaRef.current;
    if (!textarea) {
      return;
    }
    const panelHeight = panelRef.current?.clientHeight ?? window.innerHeight;
    resizeDraftTextarea(textarea, panelHeight);
  }, []);

  useLayoutEffect(() => {
    if (!isOpen || isHistoryOpen) {
      return;
    }
    resizeDraftComposer(); // Re-apply sizing after draft edits and after History remounts the composer.
  }, [draft, isOpen, isHistoryOpen, resizeDraftComposer]);

  useEffect(() => {
    if (!isOpen || isHistoryOpen) {
      return undefined;
    }
    const handleResize = () => resizeDraftComposer();
    window.addEventListener('resize', handleResize);
    const observer = typeof ResizeObserver === 'function' && panelRef.current ? new ResizeObserver(handleResize) : null;
    observer?.observe(panelRef.current);
    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [isOpen, isHistoryOpen, resizeDraftComposer]);

  const showCopyStatus = (status: string) => {
    setCopyStatus(status);
    if (copyStatusTimeoutRef.current !== null) {
      window.clearTimeout(copyStatusTimeoutRef.current);
    }
    copyStatusTimeoutRef.current = window.setTimeout(() => setCopyStatus(null), COPY_STATUS_TIMEOUT_MS);
  };

  const copyText = async (text: string, emptyMessage: string, successMessage: string) => {
    const trimmedText = text.trim();
    if (!trimmedText) {
      showCopyStatus(emptyMessage);
      return;
    }
    try {
      await writeClipboardText(trimmedText);
      showCopyStatus(successMessage);
    } catch {
      showCopyStatus(t('chat.copyFailed'));
    }
  };

  const visibleCsv = csvAttachment?.owner === activeConversationId ? csvAttachment : null;
  const visibleCsvProposal = csvProposal?.conversationId === activeConversationId ? csvProposal : null;
  const visiblePromptProposal = promptProposal?.conversationId === activeConversationId ? promptProposal : null;
  const readCsvAttachment = async (file: CsvFile, signal: AbortSignal): Promise<ChatCsvAttachment> => {
    try {
      const preview = await previewFluxBatchCsv(file, signal);
      if (!preview.columns.some(column => column.count > 0)) throw new Error('CSV has no prompt rows.');
      return { file, preview };
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(t('batch.csvInvalid'));
    }
  };
  const attachCsv = async (file: File) => {
    csvRead.current?.abort();
    const controller = new AbortController();
    csvRead.current = controller;
    const owner = activeConversationIdRef.current;
    setReadingCsv(true);
    setCsvAttachment(null);
    setCsvProposal(null);
    setError(null);
    try {
      const attachment = await readCsvAttachment(file, controller.signal);
      if (!controller.signal.aborted && activeConversationIdRef.current === owner) {
        setCsvAttachment({ ...attachment, owner });
      }
    } catch {
      if (!controller.signal.aborted && activeConversationIdRef.current === owner) setError(t('batch.csvInvalid'));
    } finally {
      if (csvRead.current === controller) {
        csvRead.current = null;
        setReadingCsv(false);
      }
    }
  };

  const handleChatDrop = (event: React.DragEvent<HTMLElement>) => {
    if (!onPlaceCsvImage || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    if (hasPendingChatRequest || csvActionWorking) return;
    const file = event.dataTransfer.files[0];
    if (event.dataTransfer.files.length === 1 && file?.name.toLowerCase().endsWith('.csv')) void attachCsv(file);
    else setError(t('batch.dropOneCsv'));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || hasPendingChatRequest || readingCsv || csvActionWorking) {
      return;
    }
    if (content.length > OPENROUTER_MAX_MESSAGE_CHARS) {
      setError(t('chat.messageTooLong', { count: OPENROUTER_MAX_MESSAGE_CHARS.toLocaleString() }));
      return;
    }
    const conversationId = activeConversationIdRef.current ?? createConversationId();
    const requestGeneration = history.getClearGeneration();
    const requestId = sendRequestIdRef.current + 1;
    sendRequestIdRef.current = requestId;
    history.restoreDeleted(conversationId);
    activeConversationIdRef.current = conversationId;
    setActiveConversationId(conversationId);
    if (visibleCsv && visibleCsv.owner === null) setCsvAttachment({ ...visibleCsv, owner: conversationId });
    setCsvProposal(null);
    setPromptProposal(null);
    const userMessage: OpenRouterChatMessage = { role: 'user', content };
    const nextMessages = capPromptChatMessages([...messages, userMessage]); // Keep whole turns after capping.
    setMessages(nextMessages);
    setDraft('');
    setError(null);
    setIsSending(true);
    setPendingConversationId(conversationId);
    setAgentProgress(null);
    persistConversation(conversationId, nextMessages, model); // Save the visible user turn before the network reply returns.
    const canCommitRequest = () => (
      mountedRef.current &&
      sendRequestIdRef.current === requestId &&
      history.getClearGeneration() === requestGeneration &&
      !history.isDeleted(conversationId)
    );
    try {
      const capturedCanvas = canvasPromptAgent?.capture();
      const controller = onPlaceCsvImage || capturedCanvas ? new AbortController() : null;
      chatAbort.current = controller;
      const canPickCsv = Boolean(onPlaceCsvImage && getDesktopBridge()?.canvasAgent?.openCsv);
      const runAgentTurn = (attachment: ChatCsvAttachment | null) => controller ? sendOpenRouterChat({
        model, messages: nextMessages, batchTools: true,
        ...(canPickCsv && !attachment ? { canPickCsv: true } : {}),
        ...(capturedCanvas ? { canvas: capturedCanvas.context } : {}),
        ...(attachment ? { csvAttachment: {
          name: attachment.file.name.slice(0, 240), rowCount: attachment.preview.rowCount,
          columns: attachment.preview.columns.slice(0, 500).map(({ name, count }) => ({ name: name.slice(0, 160), count })),
        } } : {}),
      }, controller.signal, step => { if (canCommitRequest()) setAgentProgress(step); }) : sendOpenRouterChat({ model, messages: nextMessages });
      let attachment = visibleCsv;
      let response = await runAgentTurn(attachment);
      if (isCanvasCsvPickerRequest(response.action)) {
        if (!canPickCsv || !controller || attachment || !canCommitRequest() || activeConversationIdRef.current !== conversationId) return;
        const file = await pickAgentCsv();
        if (file) {
          let adopted = false;
          try {
            if (!canCommitRequest() || activeConversationIdRef.current !== conversationId) return;
            const preview = await readCsvAttachment(file, controller.signal);
            if (!canCommitRequest() || activeConversationIdRef.current !== conversationId) return;
            attachment = { ...preview, owner: conversationId };
            setCsvAttachment(attachment);
            adopted = true;
            response = await runAgentTurn(attachment);
          } finally {
            if (!adopted) await file.close?.().catch(() => {});
          }
        } else {
          response = { ...response, action: null, message: { role: 'assistant', content: t('batch.pickerCanceled') } };
        }
      }
      const action = parseCanvasBatchAction(response.action);
      const rewrite = capturedCanvas ? parseCanvasPromptProposal(response.action) : null;
      const message = (action || rewrite) && !response.message.content
        ? { role: 'assistant' as const, content: t(action ? 'batch.prepared' : 'agent.promptPrepared') }
        : response.message;
      const finalMessages = capPromptChatMessages([...nextMessages, message]); // Keep whole turns after capping.
      if (canCommitRequest()) {
        persistConversation(conversationId, finalMessages, model); // Save to the chat that started this request.
        if (activeConversationIdRef.current === conversationId) {
          setMessages(finalMessages);
          if (action) setCsvProposal({ id: crypto.randomUUID(), conversationId, action, attachment });
          if (rewrite && capturedCanvas) setPromptProposal({ id: crypto.randomUUID(), conversationId, snapshot: capturedCanvas, proposal: rewrite });
        }
      }
    } catch (chatError) {
      if (canCommitRequest()) {
        persistConversation(conversationId, nextMessages, model); // Keep the user's message even when the reply fails.
        if (activeConversationIdRef.current === conversationId) {
          setError(chatError instanceof Error ? chatError.message : String(chatError));
        }
      }
    } finally {
      if (sendRequestIdRef.current === requestId) {
        chatAbort.current = null;
        setIsSending(false);
        setPendingConversationId(null);
        setAgentProgress(null);
      }
    }
  };

  const handleDraftKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return; // IME Enter confirms text before it should submit.
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const panelTransform = isOpen ? 'translateX(0)' : 'translateX(calc(-1 * (var(--prompt-chat-panel-width) + var(--prompt-chat-panel-left-inset))))';
  const toggleLeft = isOpen
    ? `min(calc(var(--prompt-chat-panel-left-inset) + var(--prompt-chat-panel-width) + 0.75rem), calc(100vw - ${CHAT_ACTION_BUTTON_SIZE_REM}rem - ${TOGGLE_VIEWPORT_RIGHT_GAP}))`
    : '1rem';
  const headerAwareBodyStyle: React.CSSProperties = { paddingTop: `${headerClearancePx}px` };
  const modelPicker = (
    <div className="flex min-w-0 items-center gap-2">
      <span className="text-sm font-bold text-white">{t('common.model')}</span>
      <div className="relative inline-flex min-w-0 items-center gap-1.5 py-1">
        <span className="truncate text-sm font-semibold text-white">{selectedModelLabel}</span>
        <ChevronDownIcon className="h-3 w-3 shrink-0 text-white/80" aria-hidden="true" />
        <select
          id="prompt-chat-model"
          value={model}
          onChange={event => setModel(event.target.value as OpenRouterChatModelId)}
          disabled={activeConversationIsSending}
          aria-label={t('chat.model')}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent text-transparent opacity-0 outline-none disabled:cursor-not-allowed"
          style={{ colorScheme: 'dark' }}
        >
          {OPENROUTER_CHAT_MODELS.map(option => (
            <option key={option.id} value={option.id} className="bg-gray-950 text-white">{option.label}</option>
          ))}
        </select>
      </div>
    </div>
  );

  if (isSuppressed) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={isOpen}
        aria-label={isOpen ? t('chat.close') : t('chat.open')}
        title={isOpen ? t('chat.close') : t('chat.open')}
        className={`fixed top-1/2 ${OVERLAY_LAYER_CLASS_NAMES.floatingPanel} flex -translate-y-1/2 items-center justify-center rounded-full border border-cyan-300/25 bg-gray-950/92 text-cyan-100 shadow-2xl shadow-black/40 backdrop-blur-md transition-[background-color,border-color,left] duration-200 hover:border-cyan-200/60 hover:bg-cyan-300/12`}
        style={{
          left: toggleLeft,
          height: `${CHAT_ACTION_BUTTON_SIZE_REM}rem`,
          width: `${CHAT_ACTION_BUTTON_SIZE_REM}rem`,
          ['--prompt-chat-panel-width' as string]: PANEL_WIDTH,
          ['--prompt-chat-panel-left-inset' as string]: PANEL_LEFT_INSET,
        }}
      >
        <span className="flex h-full w-full items-center justify-center leading-none [&>svg]:block">
          <RobotIcon className="h-5 w-5" />
        </span>
      </button>
      <aside
        ref={panelRef}
        aria-label={t('chat.heading')}
        aria-hidden={!isOpen}
        onDragOverCapture={event => {
          if (!onPlaceCsvImage || !event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = hasPendingChatRequest || csvActionWorking ? 'none' : 'copy';
        }}
        onDropCapture={handleChatDrop}
        className={`fixed ${OVERLAY_LAYER_CLASS_NAMES.floatingPanel} flex max-w-[calc(100vw-4.75rem)] flex-col overflow-hidden rounded-lg border border-white/10 bg-[#050917]/96 text-gray-100 shadow-[10px_0_24px_rgba(0,0,0,0.18),0_10px_18px_rgba(0,0,0,0.16)] backdrop-blur-xl transition-transform duration-200`}
        style={{
          left: PANEL_LEFT_INSET,
          top: PANEL_TOP_OFFSET,
          bottom: PANEL_BOTTOM_OFFSET,
          width: PANEL_WIDTH,
          transform: panelTransform,
          ['--prompt-chat-panel-width' as string]: PANEL_WIDTH,
          ['--prompt-chat-panel-left-inset' as string]: PANEL_LEFT_INSET,
        }}
      >
        {isOpen && (
          <>
            <div ref={headerRef} className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsHistoryOpen(prev => !prev)}
                aria-pressed={isHistoryOpen}
                title={isHistoryOpen ? t('chat.back') : t('chat.history')}
                className={`pointer-events-auto flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-semibold shadow-[5px_0_12px_rgba(0,0,0,0.12),0_6px_10px_rgba(0,0,0,0.14)] backdrop-blur-md transition-colors ${isHistoryOpen ? 'border-cyan-300/50 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25' : 'border-white/10 bg-[#080A16] text-gray-200 hover:bg-white/10'}`}
              >
                <HistoryIcon className="h-3.5 w-3.5" />
                {isHistoryOpen ? t('chat.back') : t('menu.history')}
              </button>
              {!isHistoryOpen && (
                <>
                  <button
                    type="button"
                    onClick={handleNewChat}
                    title={t('chat.startNew')}
                    className={HEADER_ACTION_BUTTON_CLASS}
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    {t('chat.newChat')}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(currentPrompt, t('chat.noPrompt'), t('chat.promptCopied'))}
                    className={HEADER_ACTION_BUTTON_CLASS}
                  >
                    <CopyIcon className="h-3.5 w-3.5" />
                    {t('chat.copyPrompt')}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(latestAssistantMessage?.content ?? '', t('chat.noReply'), t('chat.replyCopied'))}
                    disabled={!latestAssistantMessage}
                    className={`${HEADER_ACTION_BUTTON_CLASS} disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    <CopyIcon className="h-3.5 w-3.5" />
                    {t('chat.copyReply')}
                  </button>
                </>
              )}
            </div>

            {isHistoryOpen && (
              <ChatHistoryList
                history={history}
                activeConversationId={activeConversationId}
                onSelect={handleSelectConversation}
                onDelete={handleDeleteConversation}
                style={headerAwareBodyStyle}
              />
            )}

            {!isHistoryOpen && (
            <>
            <div
              ref={transcriptRef}
              className={`min-h-0 flex-1 overflow-y-auto bg-[#01030a]/96 ${messages.length === 0 ? 'flex items-center justify-center px-8 pb-14 text-center' : 'px-3 pb-4'}`}
              style={headerAwareBodyStyle}
            >
              {messages.length === 0 ? (
                <p className="max-w-[18rem] break-words text-wrap text-sm leading-6 text-gray-400">{t('chat.intro')}</p>
              ) : (
                <div className="space-y-4">
                  {messages.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={message.role === 'user' ? 'flex justify-end' : 'block'}>
                      {message.role === 'user' ? (
                        <div className="max-w-[86%] rounded-md bg-cyan-500/18 px-3 py-2 text-sm leading-6 text-cyan-50">
                          {message.content}
                        </div>
                      ) : (
                        <div className="prompt-chat-markdown text-sm leading-6 text-gray-100">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            disallowedElements={['img']}
                            components={{
                              a: ({ children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-cyan-200 underline decoration-cyan-200/40 underline-offset-2">{children}</a>,
                              code: ({ children, className, ...props }) => (
                                <code {...props} className={`${className ?? ''} rounded bg-black/35 px-1 py-0.5 text-[0.85em] text-cyan-100`}>
                                  {children}
                                </code>
                              ),
                              pre: ({ children }) => <pre className="my-3 overflow-x-auto rounded-md border border-white/10 bg-black/35 p-3 text-xs">{children}</pre>,
                              ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
                              ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
                              p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                            }}
                          >
                            {message.content}
                          </ReactMarkdown>
                        </div>
                      )}
                    </div>
                  ))}
                  {activeConversationIsSending && <p role="status" className="text-sm text-gray-400">{t(agentProgress === 'canvas' ? 'agent.checkingCanvas' : agentProgress === 'csv' ? 'agent.checkingBatch' : 'chat.thinking')}</p>}
                </div>
              )}
            </div>

            <footer className="shrink-0 border-t border-white/10 p-3">
              {error && <p className="mb-2 rounded-md border border-red-300/25 bg-red-400/10 px-3 py-2 text-xs text-red-100">{error}</p>}
              {copyStatus && <p className="mb-2 text-xs font-semibold text-cyan-100">{copyStatus}</p>}
              <div className="mb-2 px-3">{modelPicker}</div>
              {(visibleCsv || readingCsv || ((onPlaceCsvImage || canvasPromptAgent) && activeConversationIsSending)) && (
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-gray-300">
                  {readingCsv && <span role="status">{t('batch.reading')}</span>}
                  {visibleCsv && <><span className="max-w-[55%] truncate" title={visibleCsv.file.name}>{visibleCsv.file.name}</span><button type="button" className="underline" disabled={hasPendingChatRequest || csvActionWorking} onClick={() => { setCsvAttachment(null); setCsvProposal(null); }}>{t('batch.remove')}</button></>}
                  {(onPlaceCsvImage || canvasPromptAgent) && activeConversationIsSending && <button type="button" className="underline" onClick={abandonPendingChatRequest}>{t('batch.stop')}</button>}
                </div>
              )}
              {onPlaceCsvImage && visibleCsvProposal && (
                <ChatCsvAction key={visibleCsvProposal.id} proposal={visibleCsvProposal} onPlace={onPlaceCsvImage} onWorkingChange={setCsvActionWorking} onDismiss={() => setCsvProposal(null)} onDone={content => {
                  if (activeConversationIdRef.current !== visibleCsvProposal.conversationId) return;
                  const updated = capPromptChatMessages([...messages, { role: 'assistant', content }]);
                  setCsvProposal(null);
                  setMessages(updated);
                  persistConversation(visibleCsvProposal.conversationId, updated, model);
                }} />
              )}
              {canvasPromptAgent && visiblePromptProposal && (
                <ChatCanvasPromptAction key={visiblePromptProposal.id} snapshot={visiblePromptProposal.snapshot} proposal={visiblePromptProposal.proposal}
                  agent={canvasPromptAgent} onDismiss={() => setPromptProposal(null)} onDone={content => {
                    if (activeConversationIdRef.current !== visiblePromptProposal.conversationId) return;
                    const updated = capPromptChatMessages([...messages, { role: 'assistant', content }]);
                    setPromptProposal(null);
                    setMessages(updated);
                    persistConversation(visiblePromptProposal.conversationId, updated, model);
                  }} />
              )}
              <form onSubmit={handleSubmit} className="relative">
                <textarea
                  ref={draftTextareaRef}
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                  onKeyDown={handleDraftKeyDown}
                  disabled={activeConversationIsSending}
                  aria-label={t('chat.message')}
                  placeholder={t('chat.placeholder')}
                  rows={3}
                  className="min-h-20 w-full resize-none rounded-md border border-white/10 bg-black/35 py-2 pl-3 pr-16 text-sm leading-5 text-white outline-none transition-colors placeholder:text-gray-500 focus:border-cyan-300/60 disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="submit"
                  aria-label={t('common.send')}
                  disabled={hasPendingChatRequest || readingCsv || csvActionWorking || !draft.trim()}
                  className="absolute bottom-[0.875rem] right-3 flex items-center justify-center rounded-full bg-green-600 text-sm font-semibold text-white transition-colors hover:bg-green-500 disabled:cursor-not-allowed disabled:bg-gray-500"
                  style={{ height: `${CHAT_ACTION_BUTTON_SIZE_REM}rem`, width: `${CHAT_ACTION_BUTTON_SIZE_REM}rem` }}
                >
                  {activeConversationIsSending ? (
                    <span className="flex h-full w-full items-center justify-center leading-none [&>svg]:block">
                      <svg className="h-[1.1rem] w-[1.1rem] animate-spin text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                    </span>
                  ) : (
                    <span className="flex h-full w-full items-center justify-center leading-none [&>svg]:block">
                      <LayerUpIcon className="h-[1.1rem] w-[1.1rem] text-white" aria-hidden="true" />
                    </span>
                  )}
                </button>
              </form>
            </footer>
            </>
            )}
          </>
        )}
      </aside>
    </>
  );
};
