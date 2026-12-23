import type { StreamFn } from '@earendil-works/pi-agent-core';
import {
  createAssistantMessageEventStream,
  fauxAssistantMessage,
  fauxToolCall,
  type AssistantMessage,
  type TranscriptContext,
} from '@earendil-works/pi-ai';

export type ScriptedReply = AssistantMessage | ((context: TranscriptContext, signal?: AbortSignal) => Promise<AssistantMessage>);

const abortable = (promise: Promise<AssistantMessage>, signal?: AbortSignal) => new Promise<AssistantMessage>((resolve, reject) => {
  if (signal?.aborted) {
    reject(new Error('aborted'));
    return;
  }
  signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  promise.then(resolve, reject);
});

export const never = () => new Promise<AssistantMessage>(() => {});

export const reply = (text: string) => fauxAssistantMessage(text);

export const loadGroups = (...groups: string[]) => fauxAssistantMessage([fauxToolCall('load_tools', { groups }, { id: `call-load-${groups.join('-')}` })], { stopReason: 'toolUse' });

export const createScriptedAgentStream = () => {
  const replies: ScriptedReply[] = [];
  const calls: TranscriptContext[] = [];
  const modelIds: string[] = [];
  const sessionIds: Array<string | undefined> = [];
  const streamFn: StreamFn = (model, context, options) => {
    const stream = createAssistantMessageEventStream();
    calls.push(context);
    modelIds.push(model.id);
    sessionIds.push(options?.sessionId);
    const step = replies.shift() ?? fauxAssistantMessage('');
    void (async () => {
      try {
        const scripted = typeof step === 'function' ? await abortable(step(context, options?.signal), options?.signal) : step;
        const message: AssistantMessage = { ...scripted, api: model.api, provider: model.provider, model: model.id };
        stream.push({ type: 'start', partial: message });
        if (message.stopReason === 'error' || message.stopReason === 'aborted') {
          stream.push({ type: 'error', reason: message.stopReason, error: message });
        } else {
          stream.push({ type: 'done', reason: message.stopReason === 'pending' ? 'stop' : message.stopReason, message });
        }
      } catch (error) {
        const aborted = options?.signal?.aborted === true;
        const message: AssistantMessage = {
          ...fauxAssistantMessage(''),
          api: model.api,
          provider: model.provider,
          model: model.id,
          stopReason: aborted ? 'aborted' : 'error',
          errorMessage: error instanceof Error ? error.message : String(error),
        };
        stream.push({ type: 'error', reason: aborted ? 'aborted' : 'error', error: message });
      } finally {
        stream.end();
      }
    })();
    return stream;
  };
  return {
    streamFn,
    calls,
    modelIds,
    sessionIds,
    replies,
    queue: (...steps: ScriptedReply[]) => { replies.push(...steps); },
    reset: () => { replies.length = 0; calls.length = 0; modelIds.length = 0; sessionIds.length = 0; },
  };
};

export const agentScript = createScriptedAgentStream();

export const lastUserText = (context: TranscriptContext | undefined) => {
  const user = [...(context?.messages ?? [])].reverse().find(message => message.role === 'user');
  if (!user || user.role !== 'user') return undefined;
  return typeof user.content === 'string' ? user.content : user.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('');
};
