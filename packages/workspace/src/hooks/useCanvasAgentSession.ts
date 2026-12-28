import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AgentTool, StreamFn } from '@earendil-works/pi-agent-core';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { createConversationId, type ChatConversation } from '../services/chatHistoryService';
import type { CanvasAgentModelId } from '../services/openRouterChatService';
import { readAssistantModel } from '../services/canvasAgent/assistantPreference';
import { getCanvasAgentModel } from '../services/canvasAgent/agentModel';
import { applyAgentEvent, interruptRunningTools, type AgentEventState } from '../services/canvasAgent/agentEvents';
import { createCsvAttachmentStore } from '../services/canvasAgent/csvAttachment';
import { createApprovalRegistry, type ApprovalDecision, type ApprovalRegistry } from '../services/canvasAgent/approvals';
import { PROVIDER_UNREACHABLE } from '../services/canvasAgent/proxyStream';
import { createCanvasAgent, replayMessages, type CanvasAgentRuntime } from '../services/canvasAgent/createCanvasAgent';
import {
  capTranscriptEntries,
  entriesFromLegacyMessages,
  entriesToLegacyMessages,
  entriesToReplayTurns,
} from '../services/canvasAgent/transcript';
import type { ApprovalEntry, ApprovalSummary, ChatTranscriptEntry } from '../services/canvasAgent/transcriptTypes';
import type { CanvasAgentHost } from '../services/canvasAgent/types';
import { toAgentTool, type CanvasAgentToolSpec } from '../services/canvasAgent/tools/defineTool';
import { groupsFromEntries, partitionTools } from '../services/canvasAgent/tools/toolGroups';
import { useChatGPT } from './useChatGPT';
import type { ChatHistory } from './useChatHistory';

const MAX_CACHED_RUNTIMES = 8;

export type CanvasAgentSessionMessages = {
  stopped: string;
  unreachable: (provider: string) => string;
  failed: (detail: string) => string;
};

type SessionArgs = {
  host: CanvasAgentHost;
  history: ChatHistory;
  toolSpecs: readonly CanvasAgentToolSpec[];
  createStreamFn: () => StreamFn;
  messages: CanvasAgentSessionMessages;
  blindTestKey: string | null;
};

type EntriesUpdate = (entries: ChatTranscriptEntry[]) => ChatTranscriptEntry[];

type ActiveRun = {
  conversationId: string;
  runtime: CanvasAgentRuntime;
  done: Promise<void>;
  approvals: ApprovalRegistry;
  update: (change: EntriesUpdate) => void;
  stopped: boolean;
};

type ConversationPreferences = { model: CanvasAgentModelId; autoApprove: boolean; skillsEnabled: boolean };
type ConversationSettings = ConversationPreferences & { blindTestKey: string | null };

const preferencesFor = (model: CanvasAgentModelId, conversation?: ChatConversation): ConversationPreferences => ({
  model,
  autoApprove: conversation?.autoApprove === true,
  skillsEnabled: conversation?.skillsEnabled === true,
});

export const isHiddenByBlindTest = (conversation: ChatConversation, blindTestKey: string | null) => (
  blindTestKey !== null && conversation.blindTestKey !== blindTestKey
);

const lastAssistant = (runtime: CanvasAgentRuntime): AssistantMessage | undefined => {
  const message = [...runtime.agent.state.messages].reverse().find(candidate => candidate.role === 'assistant');
  return message?.role === 'assistant' ? message : undefined;
};

const describeFailure = (messages: CanvasAgentSessionMessages, { errorMessage = '', provider }: AssistantMessage) => (
  errorMessage === PROVIDER_UNREACHABLE ? messages.unreachable(provider) : messages.failed(errorMessage)
);

const setApprovalStatus = (requestId: string, status: ApprovalEntry['status']): EntriesUpdate => entries => entries.map(entry => (
  entry.kind === 'approval' && entry.requestId === requestId ? { ...entry, status } : entry
));

const expirePendingApprovals: EntriesUpdate = entries => entries.map(entry => (
  entry.kind === 'approval' && entry.status === 'pending' ? { ...entry, status: 'expired' } : entry
));

export const useCanvasAgentSession = ({ host, history, toolSpecs, createStreamFn, messages, blindTestKey }: SessionArgs) => {
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatTranscriptEntry[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [preferences, setPreferences] = useState(() => preferencesFor(readAssistantModel()));
  const preferencesRef = useRef(preferences);
  const [runningConversationId, setRunningConversationId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const entriesRef = useRef<ChatTranscriptEntry[]>([]);
  const runtimesRef = useRef(new Map<string, CanvasAgentRuntime>());
  const runRef = useRef<ActiveRun | null>(null);
  const runSettingsRef = useRef<ConversationSettings>({ ...preferences, blindTestKey });
  const blindTestKeyRef = useRef(blindTestKey);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const latest = useRef({ host, history, toolSpecs, createStreamFn, messages });
  const [csv] = useState(createCsvAttachmentStore);
  useLayoutEffect(() => {
    latest.current = { host, history, toolSpecs, createStreamFn, messages };
  });

  const showEntries = useCallback((next: ChatTranscriptEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const persist = useCallback((conversationId: string, nextEntries: ChatTranscriptEntry[], settings: ConversationSettings) => {
    const capped = capTranscriptEntries(nextEntries);
    latest.current.history.persistConversation(conversationId, {
      messages: entriesToLegacyMessages(capped),
      model: settings.model,
      entries: capped,
      autoApprove: settings.autoApprove,
      skillsEnabled: settings.skillsEnabled,
      blindTestKey: settings.blindTestKey,
    });
  }, []);

  const requestApproval = useCallback(async (toolCallId: string, summary: ApprovalSummary, signal?: AbortSignal): Promise<ApprovalDecision> => {
    const run = runRef.current;
    if (!run || signal?.aborted) return 'expired';
    const requestId = createConversationId();
    const auto = runSettingsRef.current.autoApprove && summary.toolClass === 'paid' && !summary.alwaysAsk;
    const entry: ApprovalEntry = {
      kind: 'approval', id: requestId, toolCallId, requestId, status: auto ? 'approved' : 'pending', summary,
      ...(auto ? { auto: true as const } : {}),
    };
    run.update(current => [...current, entry]);
    if (auto) return 'approved';
    const decision = await run.approvals.wait(requestId, signal);
    run.update(setApprovalStatus(requestId, decision));
    return decision;
  }, []);

  const buildTools = useCallback(() => partitionTools(latest.current.toolSpecs.map(spec => toAgentTool(spec, (toolCallId, signal) => ({
    host: latest.current.host,
    toolCallId,
    signal,
    requestApproval: summary => requestApproval(toolCallId, summary, signal),
    csv,
  })) as unknown as AgentTool)), [csv, requestApproval]);

  const getRuntime = useCallback((conversationId: string, priorEntries: ChatTranscriptEntry[]) => {
    const cached = runtimesRef.current.get(conversationId);
    if (cached) {
      runtimesRef.current.delete(conversationId);
      runtimesRef.current.set(conversationId, cached);
      return cached;
    }
    const agentModel = getCanvasAgentModel(preferencesRef.current.model);
    const runtime = createCanvasAgent({
      model: agentModel,
      streamFn: latest.current.createStreamFn(),
      ...buildTools(),
      loadedGroups: groupsFromEntries(priorEntries),
      history: replayMessages(entriesToReplayTurns(priorEntries), agentModel),
      sessionId: conversationId,
    });
    runtimesRef.current.set(conversationId, runtime);
    while (runtimesRef.current.size > MAX_CACHED_RUNTIMES) {
      const oldest = runtimesRef.current.keys().next().value;
      if (oldest === undefined || oldest === conversationId) break;
      runtimesRef.current.delete(oldest);
    }
    return runtime;
  }, [buildTools]);

  const stop = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    run.stopped = true;
    run.runtime.agent.abort();
    run.approvals.expireAll();
  }, []);

  const { active: accountId, pending, run: updateAccount } = useChatGPT(false);
  useLayoutEffect(() => {
    const model = runRef.current?.runtime.agent.state.model;
    if (model && 'accountId' in model && (model.accountId !== accountId || pending === 'login' || pending === 'logout')) stop();
  }, [accountId, pending, stop]);

  const send = useCallback(async (text: string) => {
    const content = text.trim();
    if (!content || startingRef.current) return false;
    if (runRef.current?.conversationId === activeIdRef.current) return false;
    startingRef.current = true;
    try {
      while (runRef.current) {
        const previous = runRef.current;
        previous.stopped = true;
        previous.runtime.agent.abort();
        previous.approvals.expireAll();
        await previous.done;
      }
    } finally {
      startingRef.current = false;
    }
    const conversationId = activeIdRef.current ?? createConversationId();
    const clearGeneration = latest.current.history.getClearGeneration();
    runSettingsRef.current = { ...preferencesRef.current, blindTestKey: blindTestKeyRef.current };
    const persistRun = (nextEntries: ChatTranscriptEntry[]) => {
      if (mountedRef.current && latest.current.history.getClearGeneration() === clearGeneration) persist(conversationId, nextEntries, runSettingsRef.current);
    };
    latest.current.history.restoreDeleted(conversationId);
    if (activeIdRef.current !== conversationId) {
      activeIdRef.current = conversationId;
      setActiveConversationId(conversationId);
    }
    const runtime = getRuntime(conversationId, entriesRef.current);
    runtime.agent.state.model = getCanvasAgentModel(preferencesRef.current.model, accountId);
    runtime.setSkillsEnabled(runSettingsRef.current.skillsEnabled);
    runtime.resetToolBudget();
    let state: AgentEventState = {
      entries: [...entriesRef.current, { kind: 'user', id: createConversationId(), text: content }],
      turnId: null,
      streamingText: '',
    };
    const isVisible = () => activeIdRef.current === conversationId;
    const render = () => {
      if (!isVisible()) return;
      showEntries(state.entries);
      setStreamingText(state.streamingText);
    };
    const update = (change: EntriesUpdate) => {
      state = { ...state, entries: change(state.entries) };
      render();
      persistRun(state.entries);
    };
    render();
    persistRun(state.entries);
    let finishRun: () => void = () => {};
    const approvals = createApprovalRegistry();
    const activeRun: ActiveRun = { conversationId, runtime, approvals, update, stopped: false, done: new Promise(resolve => { finishRun = resolve; }) };
    runRef.current = activeRun;
    setRunningConversationId(conversationId);
    const unsubscribe = runtime.agent.subscribe(event => {
      state = applyAgentEvent(state, event, createConversationId);
      render();
      if (event.type === 'turn_end') persistRun(state.entries);
    });
    try {
      await runtime.agent.prompt(content);
    } catch (error) {
      state = { ...state, entries: [...state.entries, { kind: 'notice', id: createConversationId(), tone: 'error', text: latest.current.messages.failed(error instanceof Error ? error.message : String(error)) }] };
    } finally {
      unsubscribe();
      approvals.expireAll();
      const final = lastAssistant(runtime);
      const notice: ChatTranscriptEntry | null = activeRun.stopped || final?.stopReason === 'aborted'
        ? { kind: 'notice', id: createConversationId(), tone: 'info', text: latest.current.messages.stopped }
        : final?.stopReason === 'error'
          ? { kind: 'notice', id: createConversationId(), tone: 'error', text: describeFailure(latest.current.messages, final) }
          : null;
      const settled = expirePendingApprovals(interruptRunningTools(state.entries));
      state = { ...state, streamingText: '', entries: notice ? [...settled, notice] : settled };
      persistRun(state.entries);
      render();
      runRef.current = null;
      setRunningConversationId(null);
      finishRun();
      if (final?.errorMessage === 'chatgpt:revoked') void updateAccount('status');
    }
    return true;
  }, [accountId, getRuntime, persist, showEntries, updateAccount]);

  const decideApproval = useCallback((requestId: string, decision: 'approved' | 'denied') => (
    runRef.current?.approvals.decide(requestId, decision) ?? false
  ), []);

  const applyPreferences = useCallback((next: ConversationPreferences) => {
    const value = blindTestKeyRef.current === null ? next : { ...next, skillsEnabled: false };
    preferencesRef.current = value;
    setPreferences(value);
    return value;
  }, []);

  const updatePreferences = useCallback((change: Partial<ConversationPreferences>) => {
    const next = applyPreferences({ ...preferencesRef.current, ...change });
    const conversationId = activeIdRef.current;
    if (!conversationId) return;
    const settings = { ...next, blindTestKey: blindTestKeyRef.current };
    if (runRef.current?.conversationId === conversationId) runSettingsRef.current = settings;
    if (!('model' in change) && entriesRef.current.length > 0) persist(conversationId, entriesRef.current, settings);
  }, [applyPreferences, persist]);

  const setAutoApprove = useCallback((autoApprove: boolean) => updatePreferences({ autoApprove }), [updatePreferences]);
  const setSkillsEnabled = useCallback((skillsEnabled: boolean) => updatePreferences({ skillsEnabled }), [updatePreferences]);
  const chooseModel = useCallback((model: CanvasAgentModelId) => updatePreferences({ model }), [updatePreferences]);

  const leaveConversation = useCallback(() => {
    stop();
    setStreamingText('');
    latest.current.host.forgetRedo();
  }, [stop]);

  const startNewChat = useCallback(() => {
    leaveConversation();
    csv.set(null);
    activeIdRef.current = null;
    setActiveConversationId(null);
    applyPreferences(preferencesFor(preferencesRef.current.model));
    showEntries([]);
  }, [applyPreferences, csv, leaveConversation, showEntries]);

  const openConversation = useCallback((conversation: ChatConversation) => {
    if (conversation.id === activeIdRef.current || isHiddenByBlindTest(conversation, blindTestKeyRef.current)) return;
    leaveConversation();
    csv.set(null);
    latest.current.history.restoreDeleted(conversation.id);
    activeIdRef.current = conversation.id;
    setActiveConversationId(conversation.id);
    applyPreferences(preferencesFor(conversation.model, conversation));
    showEntries(conversation.entries ?? entriesFromLegacyMessages(conversation.messages, createConversationId));
  }, [applyPreferences, csv, leaveConversation, showEntries]);

  useLayoutEffect(() => {
    const previous = blindTestKeyRef.current;
    blindTestKeyRef.current = blindTestKey;
    if (blindTestKey === previous) return;
    if (blindTestKey !== null) {
      startNewChat();
      return;
    }
    runSettingsRef.current = { ...runSettingsRef.current, blindTestKey: null };
  }, [blindTestKey, startNewChat]);

  const deleteConversation = useCallback((conversationId: string) => {
    latest.current.history.deleteConversation(conversationId);
    runtimesRef.current.delete(conversationId);
    if (activeIdRef.current === conversationId) startNewChat();
  }, [startNewChat]);

  const resetAll = useCallback(() => {
    stop();
    csv.set(null);
    runtimesRef.current.clear();
    activeIdRef.current = null;
    setActiveConversationId(null);
    applyPreferences(preferencesFor(preferencesRef.current.model));
    setStreamingText('');
    showEntries([]);
  }, [applyPreferences, csv, showEntries, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runRef.current?.runtime.agent.abort();
      runRef.current?.approvals.expireAll();
    };
  }, []);

  const isRunning = runningConversationId !== null;
  return useMemo(() => ({
    activeConversationId,
    entries,
    streamingText,
    ...preferences,
    setModel: chooseModel,
    setAutoApprove,
    setSkillsEnabled,
    isRunning,
    isActiveRunning: isRunning && runningConversationId === activeConversationId,
    send,
    stop,
    decideApproval,
    csv,
    startNewChat,
    openConversation,
    deleteConversation,
    resetAll,
  }), [activeConversationId, chooseModel, csv, decideApproval, deleteConversation, entries, isRunning, openConversation, preferences, resetAll, runningConversationId, send, setAutoApprove, setSkillsEnabled, startNewChat, stop, streamingText]);
};

export type CanvasAgentSession = ReturnType<typeof useCanvasAgentSession>;
