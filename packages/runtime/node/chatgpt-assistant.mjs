import { randomUUID } from 'node:crypto';
import { OPENAI_MODELS } from '@earendil-works/pi-ai/providers/openai.models';
import { streamSimple } from '@earendil-works/pi-ai/api/openai-responses';
import { normalizeCanvasAgentContext, normalizeSessionId, toProxyEvent } from './canvas-agent-stream.mjs';
import { ChatGPTError, createChatGPTAuth } from './chatgpt-auth.mjs';

const TIMEOUT = 120_000;
const failure = error => error instanceof ChatGPTError ? error.message : 'failed';
const responseError = (code, status) => {
  if (code === 'subscription_sharing_usage_limit_exceeded' ||
      code === 'subscription_sharing_workplace_individual_usage_limit_exceeded') return 'limit';
  if (code === 'subscription_sharing_user_not_eligible') return 'restricted';
  if (status === 401) return 'reconnect';
  if (!code && status === 403) return 'restricted';
  if (!code && status === 429) return 'limit';
  return 'failed';
};

const httpError = async response => {
  const body = await response.json().catch(() => null);
  return responseError(body?.error?.code ?? body?.code, response.status);
};

const modelFromEntry = entry => ({
  type: 'chat', id: entry.slug, name: entry.display_name || entry.slug,
  provider: 'openai', api: 'openai-responses', baseUrl: 'https://api.openai.com/v1',
  input: ['text', 'image'], reasoning: true, thinkingLevelMap: { off: null },
  contextWindow: entry.context_window, maxTokens: 4096,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  compat: { supportsAdditionalTools: true, supportsMidConvoSystemMessages: true, supportsMaxOutputTokens: false },
});

const fetchModels = async (fetchImpl, access, signal) => {
  const response = await fetchImpl('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${access}` }, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new ChatGPTError(await httpError(response));
  const { models } = await response.json();
  const available = models.filter(entry => entry?.visibility === 'list' && typeof entry.slug === 'string'
    && /^[\w.-]{1,150}$/.test(entry.slug) && (!entry.input_modalities || entry.input_modalities.includes('image'))
    && OPENAI_MODELS[entry.slug]?.compat?.supportsAdditionalTools
    && OPENAI_MODELS[entry.slug].compat.supportsMidConvoSystemMessages);
  if (!available.length) throw new ChatGPTError('noModels');
  return available.map(modelFromEntry);
};

export const createChatGPTAssistant = ({ storage, fetchImpl = fetch, ...options }) => {
  const auth = createChatGPTAuth({ fetchImpl, ...options });
  let state;
  let needsSave = false;
  let logoutWarning;
  let login;
  let catalog;
  let queue = Promise.resolve();
  const streams = new Map();
  const cancelStreams = () => streams.forEach(controller => controller.abort());

  const serialize = (task, action) => {
    const result = queue.then(async () => {
      if (!state) {
        const empty = { hostId: `urn:uuid:${randomUUID()}`, profiles: [], active: null };
        try {
          state = await storage.read() ?? empty;
        } catch (error) {
          if (error.code !== 'CHATGPT_UNREADABLE') throw new ChatGPTError('storage');
          if (action !== 'reset') throw new ChatGPTError('unreadable');
          await save(empty);
        }
      }
      if (needsSave && (action !== 'logout' || !current())) await save(state);
      return task();
    });
    queue = result.catch(() => {});
    return result;
  };
  const save = async next => {
    try {
      await storage.write(next);
    } catch {
      throw new ChatGPTError('storage');
    }
    state = next;
    needsSave = false;
  };
  const updateGrant = async (profile, grant) => {
    const profiles = state.profiles.map(item => item.id === profile.id ? { ...item, grant } : item);
    state = { ...state, profiles, active: grant ? profile.id : null };
    needsSave = true;
    await save(state);
  };
  const current = () => state.profiles.find(item => item.id === state.active);
  const status = () => ({
    active: state.active,
    accounts: state.profiles.map(({ id, email }) => ({ id, label: `${email || 'ChatGPT'} · ${id.slice(0, 6)}` })),
  });

  const authorize = async (id, signal) => {
    const prior = state.profiles.find(item => item.id === id);
    if (id && !prior) throw new ChatGPTError('failed');
    await save(state);
    signal.throwIfAborted();
    const profile = await auth.login(state.hostId, prior, signal);
    signal.throwIfAborted();
    if (!prior && state.profiles.some(item => item.clientId === profile.clientId)) throw new ChatGPTError('denied');
    const nextId = prior?.id ?? randomUUID();
    const previous = current();
    const firstLogin = !state.profiles.length;
    const profiles = state.profiles.filter(item => item.id !== nextId).map(({ id, email, subject, clientId }) => ({ id, email, subject, clientId }));
    cancelStreams();
    await save({ ...state, profiles: [...profiles, { ...profile, id: nextId }], active: nextId });
    catalog = null;
    const switched = previous?.grant && previous.id !== nextId;
    const warning = switched && !await auth.revoke(previous) ? 'localOnly' : undefined;
    return { firstLogin, warning };
  };

  const access = async signal => {
    const profile = current();
    if (!profile?.grant) throw new ChatGPTError('reconnect');
    if (profile.grant.expires > Date.now() + 180_000) return profile.grant.access;
    const grant = await auth.refresh(profile, signal).catch(async error => {
      if (failure(error) === 'revoked') {
        catalog = null;
        await updateGrant(profile, undefined);
      }
      throw error;
    });
    await updateGrant(profile, grant);
    return grant.access;
  };

  const account = async (action, id) => {
    const controller = action === 'login' ? new AbortController() : null;
    if (controller) login = controller;
    if (action === 'cancel') login?.abort();
    if (action === 'logout') cancelStreams();
    try {
      return await serialize(async () => {
        if (controller) {
          try {
            controller.signal.throwIfAborted();
            const result = await authorize(id, AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)]));
            return { ...status(), ...result };
          } catch (error) {
            if (!controller.signal.aborted) throw error;
          }
        } else if (action === 'logout' && current()) {
          const profile = current();
          logoutWarning = await auth.revoke(profile) ? undefined : 'localOnly';
          catalog = null;
          await updateGrant(profile, undefined);
        }
        const warning = logoutWarning;
        logoutWarning = undefined;
        return { ...status(), warning };
      }, action);
    } catch (error) {
      return { ...(state && status()), error: failure(error) };
    } finally {
      if (controller === login) login = null;
    }
  };

  const models = async () => {
    try {
      return await serialize(async () => {
        const signal = AbortSignal.timeout(30_000);
        const token = await access(signal);
        catalog = await fetchModels(fetchImpl, token, signal);
        return { models: catalog.map(({ id, name }) => ({ id: `chatgpt:${id}`, name })) };
      });
    } catch (error) {
      return { error: failure(error) };
    }
  };

  const stream = async ({ requestId, accountId, modelId, context, sessionId }, send) => {
    if (login) return 'aborted';
    if (streams.has(requestId) || typeof requestId !== 'string') return 'failed';
    const controller = new AbortController();
    streams.set(requestId, controller);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT)]);
    try {
      const normalizedSessionId = normalizeSessionId(sessionId);
      const transcript = normalizeCanvasAgentContext(context);
      signal.throwIfAborted();
      const { apiKey, model } = await serialize(async () => {
        signal.throwIfAborted();
        if (!accountId || accountId !== state.active) throw new ChatGPTError('reconnect');
        const apiKey = await access(signal);
        catalog ??= await fetchModels(fetchImpl, apiKey, signal);
        const model = catalog.find(item => item.id === modelId);
        if (!model) throw new ChatGPTError('noModels');
        return { model, apiKey };
      });
      signal.throwIfAborted();
      let issue;
      const events = streamSimple(model, transcript, {
        apiKey, signal, maxRetries: 0,
        ...(normalizedSessionId ? { sessionId: normalizedSessionId } : {}),
        fetch: async (...args) => {
          const response = await fetchImpl(...args);
          if (!response.ok) issue = await httpError(response.clone());
          return response;
        },
        onProviderStreamEvent: event => {
          if (event.type === 'response.failed') issue = responseError(event.response?.error?.code);
          if (event.type === 'error') issue = responseError(event.code);
          if (event.type === 'response.incomplete') issue = 'incomplete';
        },
      });
      for await (const event of events) {
        if (event.type === 'error' || (event.type === 'done' && issue)) {
          if (controller.signal.aborted) return 'aborted';
          if (issue === 'incomplete') send({ type: 'incomplete' });
          return issue ?? 'failed';
        }
        const proxy = toProxyEvent(event);
        if (proxy) send(proxy);
        if (event.type === 'done') return 'done';
      }
      return 'failed';
    } catch (error) {
      return controller.signal.aborted ? 'aborted' : failure(error);
    } finally {
      streams.delete(requestId);
    }
  };
  return { account, models, stream, stop: id => streams.get(id)?.abort(), close: () => { login?.abort(); cancelStreams(); } };
};
