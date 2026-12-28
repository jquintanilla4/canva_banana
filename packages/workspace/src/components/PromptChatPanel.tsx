import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import { HistoryIcon, PlusIcon, RobotIcon } from './Icons';
import { chatGPTErrorKey } from '../services/canvasAgent/chatGPTError';
import { ChatGPTAccount, ChatGPTWelcome } from './chat/ChatGPTAccount';
import { useAssistantProvider } from '../hooks/useAssistantProvider';
import { OPENROUTER_MAX_MESSAGE_CHARS } from '../services/openRouterChatService';
import { ModelPicker } from './chat/ModelPicker';
import type { ChatConversation } from '../services/chatHistoryService';
import type { CanvasAgentHost } from '../services/canvasAgent/types';
import { canvasAgentToolSpecs } from '../services/canvasAgent/tools';
import { createDefaultCanvasAgentStreamFn } from '../services/canvasAgent/defaultStream';
import { useChatHistory } from '../hooks/useChatHistory';
import { useCanvasAgentSession, type CanvasAgentSessionMessages } from '../hooks/useCanvasAgentSession';
import { ChatHistoryList } from './chat/ChatHistoryList';
import { ChatAnnouncer } from './chat/ChatAnnouncer';
import { ChatTranscript, type TranscriptActions } from './chat/ChatTranscript';
import { ChatComposer } from './chat/ChatComposer';
import { CsvAttachButton, CsvChip, useCsvAttachment } from './chat/CsvAttachment';
import { SkillsCheckbox } from './chat/PromptSkillsBar';
import { createBatchCardActions } from './chat/batchCardActions';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';
import {
  SIDE_PANEL_BOTTOM_OFFSET,
  SIDE_PANEL_EDGE_INSET,
  SIDE_PANEL_TOGGLE_SIZE_REM,
  SIDE_PANEL_TOGGLE_VIEWPORT_GAP,
  SIDE_PANEL_TOP_OFFSET,
  SIDE_PANEL_WIDTH,
} from '../utils/floatingPanelLayout';

type PromptChatPanelProps = {
  isOpen: boolean;
  isSuppressed?: boolean;
  onToggle: () => void;
  agentHost: CanvasAgentHost;
  blindTestKey?: string | null;
};

const HEADER_BUTTON_CLASS = 'flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors';
const PANEL_STYLE_VARS = {
  ['--prompt-chat-panel-width' as string]: SIDE_PANEL_WIDTH,
  ['--prompt-chat-panel-left-inset' as string]: SIDE_PANEL_EDGE_INSET,
};

const AutoApproveSwitch: React.FC<{ checked: boolean; onChange: (value: boolean) => void }> = ({ checked, onChange }) => {
  const { t } = useLocale();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      title={t('chat.autoApproveHint')}
      className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${checked ? 'text-amber-100' : 'text-gray-400 hover:text-gray-200'}`}
    >
      <span aria-hidden="true" className={`relative h-3.5 w-6 rounded-full transition-colors ${checked ? 'bg-amber-400/80' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-[left] ${checked ? 'left-3' : 'left-0.5'}`} />
      </span>
      {t('chat.autoApprove')}
    </button>
  );
};

export const PromptChatPanel: React.FC<PromptChatPanelProps> = ({ isOpen, isSuppressed = false, onToggle, agentHost, blindTestKey = null }) => {
  const { t } = useLocale();
  const [regularDraft, setRegularDraft] = useState('');
  const [blindDraft, setBlindDraft] = useState('');
  const draft = blindTestKey === null ? regularDraft : blindDraft;
  const setDraft = blindTestKey === null ? setRegularDraft : setBlindDraft;
  const [error, setError] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const resetSessionRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    if (blindTestKey === null && blindDraft.trim()) setRegularDraft(blindDraft);
    setBlindDraft('');
    setError(null);
  }, [blindTestKey]);

  const handleHistoryCleared = useCallback(() => {
    resetSessionRef.current();
    setRegularDraft('');
    setBlindDraft('');
    setError(null);
  }, []);
  const history = useChatHistory({ onCleared: handleHistoryCleared, defaultFolderName: t('chat.newFolder') });
  const messages = useMemo<CanvasAgentSessionMessages>(() => ({
    stopped: t('agent.status.stopped'),
    unreachable: provider => t('agent.error.unreachable', { provider: provider === 'deepseek' ? 'DeepSeek' : 'OpenRouter' }),
    failed: detail => {
      if (detail === 'deepseek:missing_key') return t('agent.error.deepseekKey');
      if (detail.startsWith('chatgpt:')) return t(chatGPTErrorKey(detail));
      return t('agent.error.response', { detail });
    },
  }), [t]);
  const session = useCanvasAgentSession({
    host: agentHost,
    history,
    toolSpecs: canvasAgentToolSpecs,
    createStreamFn: createDefaultCanvasAgentStreamFn,
    messages,
    blindTestKey,
  });
  const assistant = useAssistantProvider(isOpen, session);
  const { account, models, modelIssue } = assistant;
  useLayoutEffect(() => { resetSessionRef.current = session.resetAll; });
  const batchCapabilities = agentHost.getBatchCapabilities();
  const csvEnabled = batchCapabilities.batches;
  const csv = useCsvAttachment(session.csv, batchCapabilities.pickCsv);
  const transcriptActions = useMemo<TranscriptActions>(() => ({
    usePrompt: text => agentHost.setPrompt(text),
    getPreview: id => agentHost.getItemPreview(id),
    select: ids => agentHost.select(ids),
    remove: ids => agentHost.removeItems(ids),
    getJob: jobId => agentHost.getJob(jobId),
    getPlacedMediaIds: jobId => agentHost.getPlacedMediaIds(jobId),
    subscribeJobs: listener => agentHost.subscribeJobs(listener),
    canUndoEdit: editId => agentHost.canUndoEdit(editId),
    undoEdit: editId => agentHost.undoEdit(editId),
    subscribeCanvas: listener => agentHost.subscribeCanvas(listener),
    batch: createBatchCardActions(agentHost),
    decide: session.decideApproval,
  }), [agentHost, session.decideApproval]);

  useLayoutEffect(() => {
    if (!isOpen || isHistoryOpen || !transcriptRef.current) return;
    transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [isOpen, isHistoryOpen, session.entries, session.streamingText, session.isActiveRunning]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const measure = () => setPanelHeight(panel.clientHeight);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(panel);
    return () => observer?.disconnect();
  }, [isOpen]);

  const handleSubmit = () => {
    const content = draft.trim();
    if (!content || !assistant.canSend) return;
    if (content.length > OPENROUTER_MAX_MESSAGE_CHARS) {
      setError(t('chat.messageTooLong', { count: OPENROUTER_MAX_MESSAGE_CHARS.toLocaleString() }));
      return;
    }
    setError(null);
    setDraft('');
    void session.send(content);
  };

  const handleNewChat = () => {
    session.startNewChat();
    setDraft('');
    setError(null);
    setIsHistoryOpen(false);
  };

  const handleSelectConversation = (conversation: ChatConversation) => {
    session.openConversation(conversation);
    setDraft('');
    setError(null);
    setIsHistoryOpen(false);
  };

  const announcer = <ChatAnnouncer key="announcer" conversationId={session.activeConversationId} entries={session.entries} isActiveRunning={session.isActiveRunning} />;
  const welcome = account.firstLogin && <ChatGPTWelcome onDismiss={account.dismiss} />;
  if (isSuppressed) return <>{announcer}{welcome}</>;

  const toggleLeft = isOpen
    ? `min(calc(var(--prompt-chat-panel-left-inset) + var(--prompt-chat-panel-width) + 0.75rem), calc(100vw - ${SIDE_PANEL_TOGGLE_SIZE_REM}rem - ${SIDE_PANEL_TOGGLE_VIEWPORT_GAP}))`
    : '1rem';
  const picker = <ModelPicker key={assistant.provider} model={assistant.model} onChange={assistant.selectModel} disabled={session.isActiveRunning} models={models} />;
  const isEmpty = session.entries.length === 0 && !session.streamingText;

  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={isOpen}
        aria-label={isOpen ? t('chat.close') : t('chat.open')}
        title={isOpen ? t('chat.close') : t('chat.open')}
        className={`fixed top-1/2 ${OVERLAY_LAYER_CLASS_NAMES.floatingPanel} flex -translate-y-1/2 items-center justify-center rounded-full border border-cyan-300/25 bg-gray-950/92 text-cyan-100 shadow-2xl shadow-black/40 backdrop-blur-md transition-[background-color,border-color,left] duration-200 hover:border-cyan-200/60 hover:bg-cyan-300/12`}
        style={{ left: toggleLeft, height: `${SIDE_PANEL_TOGGLE_SIZE_REM}rem`, width: `${SIDE_PANEL_TOGGLE_SIZE_REM}rem`, ...PANEL_STYLE_VARS }}
      >
        <RobotIcon className="h-5 w-5" />
        {session.isRunning && !isOpen && <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-2 w-2 animate-pulse rounded-full bg-cyan-300" />}
      </button>
      {announcer}
      {welcome}
      <aside
        ref={panelRef}
        aria-label={t('chat.heading')}
        aria-hidden={!isOpen}
        className={`fixed ${OVERLAY_LAYER_CLASS_NAMES.floatingPanel} flex max-w-[calc(100vw-4.75rem)] flex-col overflow-hidden rounded-lg border border-white/10 bg-[#050917]/96 text-gray-100 shadow-[10px_0_24px_rgba(0,0,0,0.18),0_10px_18px_rgba(0,0,0,0.16)] backdrop-blur-xl transition-transform duration-200`}
        style={{
          left: SIDE_PANEL_EDGE_INSET,
          top: SIDE_PANEL_TOP_OFFSET,
          bottom: SIDE_PANEL_BOTTOM_OFFSET,
          width: SIDE_PANEL_WIDTH,
          transform: isOpen ? 'translateX(0)' : 'translateX(calc(-1 * (var(--prompt-chat-panel-width) + var(--prompt-chat-panel-left-inset))))',
          ...PANEL_STYLE_VARS,
        }}
      >
        {isOpen && (
          <>
            <header className="flex shrink-0 items-center gap-1 border-b border-white/10 px-2 py-2">
              <button
                type="button"
                onClick={() => setIsHistoryOpen(prev => !prev)}
                aria-pressed={isHistoryOpen}
                title={isHistoryOpen ? t('chat.back') : t('chat.history')}
                className={`${HEADER_BUTTON_CLASS} ${isHistoryOpen ? 'bg-cyan-300/15 text-cyan-100' : 'text-gray-300 hover:bg-white/5'}`}
              >
                <HistoryIcon className="h-3.5 w-3.5" />
                {isHistoryOpen ? t('chat.back') : t('menu.history')}
                {isHistoryOpen && session.isRunning && <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" />}
              </button>
              <button type="button" onClick={handleNewChat} title={t('chat.startNew')} className={`${HEADER_BUTTON_CLASS} text-gray-300 hover:bg-white/5`}>
                <PlusIcon className="h-3.5 w-3.5" />
                {t('chat.newChat')}
              </button>
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                {blindTestKey === null && (
                  <SkillsCheckbox checked={session.skillsEnabled} onChange={session.setSkillsEnabled} />
                )}
                <AutoApproveSwitch checked={session.autoApprove} onChange={session.setAutoApprove} />
              </div>
            </header>
            {!isHistoryOpen && (
              <>
                <div className="flex shrink-0 items-center justify-between gap-1 px-2 py-2">
                  <div role="group" aria-label={t('chatGPT.provider')} className="inline-flex shrink-0 rounded-md bg-black/40 p-0.5">
                    {assistant.providers.map(provider => {
                      const selected = provider === assistant.provider;
                      return (
                        <button key={provider} type="button" disabled={!assistant.canSelectProvider(provider)}
                          aria-pressed={selected} onClick={() => assistant.selectProvider(provider)}
                          className={`rounded px-2 py-1 text-xs font-semibold disabled:opacity-50 ${selected ? 'bg-cyan-300/15 text-cyan-100' : 'text-gray-400 hover:text-white'}`}>
                          {t(`chatGPT.${provider}`)}
                        </button>
                      );
                    })}
                  </div>
                  {assistant.showModels && picker}
                </div>
                {assistant.provider === 'chatgpt' && (
                  <>
                    <ChatGPTAccount disabled={session.isActiveRunning} />
                    {!account.bridge && <p role="alert" className="px-3 py-2 text-xs text-amber-200">{t('chatGPT.desktop')}</p>}
                    {modelIssue && (
                      <div role="alert" className="px-3 py-2 text-xs text-amber-200">
                        {t(`chatGPT.${modelIssue}`)}
                        <button type="button" className="ml-2 text-cyan-200 underline" onClick={models.retry}>{t('agent.model.retry')}</button>
                      </div>
                    )}
                    {account.active && models.status === 'loading' && <p role="status" className="px-3 py-1 text-xs text-gray-300">{t('agent.model.loading')}</p>}
                  </>
                )}
              </>
            )}

            {isHistoryOpen ? (
              <ChatHistoryList
                history={history}
                activeConversationId={session.activeConversationId}
                blindTestKey={blindTestKey}
                onSelect={handleSelectConversation}
                onDelete={session.deleteConversation}
                style={{ paddingTop: '0.75rem' }}
              />
            ) : (
              <>
                <div
                  ref={transcriptRef}
                  className={`min-h-0 flex-1 overflow-y-auto bg-[#01030a]/96 px-3 py-3 ${isEmpty ? 'flex items-center justify-center' : ''}`}
                >
                  {isEmpty
                    ? <p className="max-w-[18rem] text-center text-sm leading-6 text-gray-400">{t('agent.intro')}</p>
                    : <ChatTranscript entries={session.entries} streamingText={session.streamingText} isRunning={session.isActiveRunning} actions={transcriptActions} />}
                </div>
                <footer className="shrink-0 border-t border-white/10 p-3">
                  {error && <p className="mb-2 rounded-md border border-red-300/25 bg-red-400/10 px-3 py-2 text-xs text-red-100">{error}</p>}
                  <ChatComposer
                    disabled={!assistant.canSend}
                    skillsEnabled={blindTestKey === null && session.skillsEnabled}
                    accessory={csvEnabled ? <CsvAttachButton csv={csv} disabled={session.isActiveRunning} /> : undefined}
                    onDropFiles={csvEnabled ? csv.attachFiles : undefined}
                    draft={draft}
                    onDraftChange={setDraft}
                    onSubmit={handleSubmit}
                    onStop={session.stop}
                    isRunning={session.isActiveRunning}
                    maxHeight={Math.max(96, Math.floor(panelHeight / 3))}
                  >
                    {csvEnabled && <CsvChip csv={csv} />}
                  </ChatComposer>
                </footer>
              </>
            )}
          </>
        )}
      </aside>
    </>
  );
};
