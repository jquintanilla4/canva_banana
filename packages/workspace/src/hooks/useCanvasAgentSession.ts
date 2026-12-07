import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AgentTool, StreamFn } from '@earendil-works/pi-agent-core';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { createConversationId, type ChatConversation } from '../services/chatHistoryService';
import type { OpenRouterChatModelId } from '../services/openRouterChatService';
import { getCanvasAgentModel } from '../services/canvasAgent/agentModel';
import { applyAgentEvent, interruptRunningTools, type AgentEventState } from '../services/canvasAgent/agentEvents';
import { createCanvasAgent, replayMessages, type CanvasAgentRuntime } from '../services/canvasAgent/createCanvasAgent';
import {
  capTranscriptEntries,
  entriesFromLegacyMessages,
  entriesToLegacyMessages,
  entriesToReplayTurns,
} from '../services/canvasAgent/transcript';
import type { ChatTranscriptEntry } from '../services/canvasAgent/transcriptTypes';
import type { CanvasAgentHost } from '../services/canvasAgent/types';
import { toAgentTool, type CanvasAgentToolSpec } from '../services/canvasAgent/tools/defineTool';
import type { ChatHistory } from './useChatHistory';

const MAX_CACHED_RUNTIMES = 8;
const DEFAULT_MODEL: OpenRouterChatModelId = 'google/gemini-3.5-flash';

export type CanvasAgentSessionMessages = {
  stopped: string;
  failed: (detail: string) => string;
};

type SessionArgs = {
  host: CanvasAgentHost;
  history: ChatHistory;
  toolSpecs: readonly CanvasAgentToolSpec[];
  createStreamFn: () => StreamFn;
  messages: CanvasAgentSessionMessages;
};

type ActiveRun = { conversationId: string; runtime: CanvasAgentRuntime; done: Promise<void> };

const lastAssistant = (runtime: CanvasAgentRuntime): AssistantMessage | undefined => {
  const message = [...runtime.agent.state.messages].reverse().find(candidate => candidate.role === 'assistant');
  return message?.role === 'assistant' ? message : undefined;
};

export const useCanvasAgentSession = ({ host, history, toolSpecs, createStreamFn, messages }: SessionArgs) => {
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatTranscriptEntry[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [model, setModel] = useState<OpenRouterChatModelId>(DEFAULT_MODEL);
  const [runningConversationId, setRunningConversationId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const entriesRef = useRef<ChatTranscriptEntry[]>([]);
  const modelRef = useRef(model);
  const runtimesRef = useRef(new Map<string, CanvasAgentRuntime>());
  const runRef = useRef<ActiveRun | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const latest = useRef({ host, history, toolSpecs, createStreamFn, messages });
  useLayoutEffect(() => {
    latest.current = { host, history, toolSpecs, createStreamFn, messages };
    modelRef.current = model;
  });

  const showEntries = useCallback((next: ChatTranscriptEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const persist = useCallback((conversationId: string, nextEntries: ChatTranscriptEntry[]) => {
    const capped = capTranscriptEntries(nextEntries);
    latest.current.history.persistConversation(conversationId, {
      messages: entriesToLegacyMessages(capped),
      model: modelRef.current,
      entries: capped,
    });
  }, []);

  const buildTools = useCallback((): AgentTool[] => latest.current.toolSpecs.map(spec => toAgentTool(spec, (toolCallId, signal) => ({
    host: latest.current.host,
    toolCallId,
    signal,
  })) as unknown as AgentTool), []);

  const getRuntime = useCallback((conversationId: string, priorEntries: ChatTranscriptEntry[]) => {
    const cached = runtimesRef.current.get(conversationId);
    if (cached) {
      runtimesRef.current.delete(conversationId);
      runtimesRef.current.set(conversationId, cached);
      return cached;
    }
    const agentModel = getCanvasAgentModel(modelRef.current);
    const runtime = createCanvasAgent({
      model: agentModel,
      streamFn: latest.current.createStreamFn(),
      tools: buildTools(),
      history: replayMessages(entriesToReplayTurns(priorEntries), agentModel),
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
    runRef.current?.runtime.agent.abort();
  }, []);

  const send = useCallback(async (text: string) => {
    const content = text.trim();
    if (!content || startingRef.current) return false;
    if (runRef.current?.conversationId === activeIdRef.current) return false;
    startingRef.current = true;
    try {
      while (runRef.current) {
        runRef.current.runtime.agent.abort();
        await runRef.current.done;
      }
    } finally {
      startingRef.current = false;
    }
    const conversationId = activeIdRef.current ?? createConversationId();
    const clearGeneration = latest.current.history.getClearGeneration();
    const persistRun = (nextEntries: ChatTranscriptEntry[]) => {
      if (mountedRef.current && latest.current.history.getClearGeneration() === clearGeneration) persist(conversationId, nextEntries);
    };
    latest.current.history.restoreDeleted(conversationId);
    if (activeIdRef.current !== conversationId) {
      activeIdRef.current = conversationId;
      setActiveConversationId(conversationId);
    }
    const runtime = getRuntime(conversationId, entriesRef.current);
    runtime.agent.state.model = getCanvasAgentModel(modelRef.current);
    runtime.resetToolBudget();
    let state: AgentEventState = {
      entries: [...entriesRef.current, { kind: 'user', id: createConversationId(), text: content }],
      turnId: null,
      streamingText: '',
    };
    const isVisible = () => activeIdRef.current === conversationId;
    showEntries(state.entries);
    persistRun(state.entries);
    let finishRun: () => void = () => {};
    runRef.current = { conversationId, runtime, done: new Promise(resolve => { finishRun = resolve; }) };
    setRunningConversationId(conversationId);
    const unsubscribe = runtime.agent.subscribe(event => {
      state = applyAgentEvent(state, event, createConversationId);
      if (isVisible()) {
        showEntries(state.entries);
        setStreamingText(state.streamingText);
      }
      if (event.type === 'turn_end') persistRun(state.entries);
    });
    try {
      await runtime.agent.prompt(content);
    } catch (error) {
      state = { ...state, entries: [...state.entries, { kind: 'notice', id: createConversationId(), tone: 'error', text: latest.current.messages.failed(error instanceof Error ? error.message : String(error)) }] };
    } finally {
      unsubscribe();
      const final = lastAssistant(runtime);
      const notice: ChatTranscriptEntry | null = final?.stopReason === 'aborted'
        ? { kind: 'notice', id: createConversationId(), tone: 'info', text: latest.current.messages.stopped }
        : final?.stopReason === 'error'
          ? { kind: 'notice', id: createConversationId(), tone: 'error', text: latest.current.messages.failed(final.errorMessage ?? '') }
          : null;
      state = { ...state, streamingText: '', entries: interruptRunningTools(notice ? [...state.entries, notice] : state.entries) };
      persistRun(state.entries);
      if (isVisible()) {
        showEntries(state.entries);
        setStreamingText('');
      }
      runRef.current = null;
      setRunningConversationId(null);
      finishRun();
    }
    return true;
  }, [getRuntime, persist, showEntries]);

  const leaveConversation = useCallback(() => {
    stop();
    setStreamingText('');
  }, [stop]);

  const startNewChat = useCallback(() => {
    leaveConversation();
    activeIdRef.current = null;
    setActiveConversationId(null);
    showEntries([]);
  }, [leaveConversation, showEntries]);

  const openConversation = useCallback((conversation: ChatConversation) => {
    if (conversation.id === activeIdRef.current) return;
    leaveConversation();
    latest.current.history.restoreDeleted(conversation.id);
    activeIdRef.current = conversation.id;
    setActiveConversationId(conversation.id);
    setModel(conversation.model);
    showEntries(conversation.entries ?? entriesFromLegacyMessages(conversation.messages, createConversationId));
  }, [leaveConversation, showEntries]);

  const deleteConversation = useCallback((conversationId: string) => {
    latest.current.history.deleteConversation(conversationId);
    runtimesRef.current.delete(conversationId);
    if (activeIdRef.current === conversationId) startNewChat();
  }, [startNewChat]);

  const resetAll = useCallback(() => {
    stop();
    runtimesRef.current.clear();
    activeIdRef.current = null;
    setActiveConversationId(null);
    setStreamingText('');
    showEntries([]);
  }, [showEntries, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runRef.current?.runtime.agent.abort();
    };
  }, []);

  const isRunning = runningConversationId !== null;
  return useMemo(() => ({
    activeConversationId,
    entries,
    streamingText,
    model,
    setModel,
    isRunning,
    isActiveRunning: isRunning && runningConversationId === activeConversationId,
    send,
    stop,
    startNewChat,
    openConversation,
    deleteConversation,
    resetAll,
  }), [activeConversationId, deleteConversation, entries, isRunning, model, openConversation, resetAll, runningConversationId, send, startNewChat, stop, streamingText]);
};

export type CanvasAgentSession = ReturnType<typeof useCanvasAgentSession>;
