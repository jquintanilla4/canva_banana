import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createLocalJWKSet, jwtVerify } from 'jose';

const ISSUER = 'https://auth.openai.com';
const RESOURCE = 'https://api.openai.com/v1';
const REGISTRATION = 'dynamic_agent_client';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const INVALID_REFRESH_CODES = new Set([
  'invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused',
]);
const random = () => randomBytes(32).toString('base64url');

export class ChatGPTError extends Error {}

const endpoint = value => {
  const url = new URL(value);
  if (url.origin !== ISSUER) throw new ChatGPTError('failed');
  return url.href;
};

const receiveCode = async ({ params, openBrowser, signal, returnText }) => {
  const server = createServer();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening', { signal });
    signal.throwIfAborted();
    const redirect = `http://127.0.0.1:${server.address().port}/auth/callback`;
    params.set('redirect_uri', redirect);
    const callback = new Promise((resolve, reject) => {
      server.on('request', (req, res) => {
        let url;
        try { url = new URL(req.url, redirect); } catch { url = null; }
        if (req.method !== 'GET' || url?.pathname !== '/auth/callback' || url.searchParams.get('state') !== params.get('state')) {
          res.writeHead(400).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }).end(returnText);
        const code = url.searchParams.get('code');
        const issued = url.searchParams.get('client_id');
        const prior = params.get('client_id');
        const clientId = prior === REGISTRATION ? issued : prior;
        if (url.searchParams.has('error') || !code || !clientId || clientId === REGISTRATION || (issued && issued !== clientId)) {
          reject(new ChatGPTError('denied'));
          return;
        }
        resolve({ code, clientId, redirect });
      });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const [result] = await Promise.all([callback, openBrowser(`${ISSUER}/api/accounts/authorize?${params}`)]);
    return result;
  } finally {
    server.close();
    server.closeAllConnections();
  }
};

const parseGrant = (data, prior) => {
  const scopes = typeof data.scope === 'string' ? data.scope.split(/\s+/) : prior?.scopes;
  if (!scopes?.includes(PLAN_SCOPE)) throw new ChatGPTError('denied');
  const refresh = data.refresh_token ?? prior?.refresh;
  if (typeof data.access_token !== 'string' || !data.access_token || typeof refresh !== 'string' || !refresh ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new ChatGPTError('failed');
  return { access: data.access_token, refresh, scopes, expires: Date.now() + data.expires_in * 1000 };
};

export const createChatGPTAuth = ({ fetchImpl = fetch, openBrowser, appName, returnText }) => {
  const request = async (url, signal, form) => {
    const response = await fetchImpl(endpoint(url), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      redirect: 'error',
      ...(form && { method: 'POST', body: new URLSearchParams(form) }),
    });
    if (!response.ok) {
      if (form?.grant_type === 'refresh_token') {
        const body = await response.json().catch(() => null);
        if (INVALID_REFRESH_CODES.has(body?.error?.code ?? body?.error)) throw new ChatGPTError('revoked');
      }
      throw new ChatGPTError(response.status === 400 || response.status === 401 ? 'reconnect' : 'failed');
    }
    return response;
  };
  const discover = async signal => {
    const configuration = await (await request(`${ISSUER}/.well-known/openid-configuration`, signal)).json();
    if (configuration.issuer !== ISSUER) throw new ChatGPTError('failed');
    return configuration;
  };
  const exchange = async (signal, form) => (await request(`${ISSUER}/api/accounts/oauth/token`, signal, { ...form, resource: RESOURCE })).json();

  const login = async (hostId, prior, signal) => {
    const verifier = random();
    const nonce = random();
    const params = new URLSearchParams({
      client_id: prior?.clientId ?? REGISTRATION,
      ...(prior ? { login_hint: prior.email } : { agent_name_hint: appName }),
      ext_agent_host_id: hostId,
      response_type: 'code',
      resource: RESOURCE,
      scope: `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`,
      state: random(), nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    const { code, clientId, redirect } = await receiveCode({ params, signal, openBrowser, returnText: returnText() });
    const data = await exchange(signal, {
      grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier, redirect_uri: redirect,
    });
    const grant = parseGrant(data);
    const config = await discover(signal);
    const keys = await (await request(config.jwks_uri, signal)).json();
    const { payload } = await jwtVerify(data.id_token, createLocalJWKSet(keys), {
      issuer: ISSUER, audience: clientId, requiredClaims: ['exp', 'sub', 'nonce'],
    });
    if (payload.nonce !== nonce || typeof payload.sub !== 'string' || !payload.sub || (prior && payload.sub !== prior.subject)) {
      throw new ChatGPTError('denied');
    }
    const email = typeof payload.email === 'string' ? payload.email : '';
    return { clientId, subject: payload.sub, email, grant };
  };

  const refresh = async (profile, signal) => parseGrant(await exchange(signal, {
    grant_type: 'refresh_token', client_id: profile.clientId, refresh_token: profile.grant.refresh,
  }), profile.grant);

  const revoke = async profile => {
    const signal = AbortSignal.timeout(10_000);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config = await discover(signal);
        const response = await request(config.revocation_endpoint, signal, {
          client_id: profile.clientId, token: profile.grant.refresh, token_type_hint: 'refresh_token',
        });
        return response.status === 200;
      } catch (error) {
        if (signal.aborted || error.message === 'reconnect') break;
        if (!attempt) await delay(400);
      }
    }
    return false;
  };

  return { login, refresh, revoke };
};
